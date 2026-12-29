import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractJsonObjectFromText,
  fetchAdaptiveFollowUpQuestions,
  fetchFinalVitalsAssessment,
  parseAdaptiveQuestionsJson,
  parseFinalAssessmentJson,
} from './vitalsAiApi';
import { computeVitalsBaselines } from './vitalsTriageEngine';

test('extractJsonObjectFromText strips markdown fences and leading prose safely', () => {
  const fenced = 'Ето резултата:\n```json\n{"initialObservationBg":"Тест","questions":[]}\n```';
  const obj = extractJsonObjectFromText(fenced);
  assert.ok(obj);
  assert.equal(obj.initialObservationBg, 'Тест');
});

test('parseAdaptiveQuestionsJson parses valid Gemini response and rejects malformed input', () => {
  const validRaw = '```json\n' + JSON.stringify({
    initialObservationBg: 'Пулсът ти е +7 bpm над базата.',
    questions: [
      {
        id: 'q1',
        question: 'Подобрява ли се умората след вода?',
        whyAsking: 'Различава вирус от дехидратация',
        options: ['Да, осезаемо', 'Не, стои тежко', 'Влошава се вечерта'],
      },
      {
        id: 'q2',
        question: 'От кога си така?',
        whyAsking: 'Определя давността',
        options: ['Днес', 'От 2-3 дни', 'От 5+ дни'],
      },
    ],
  }) + '\n```';

  const parsed = parseAdaptiveQuestionsJson(validRaw, 'gemini-2.5-flash-lite');
  assert.ok(parsed);
  assert.equal(parsed.source, 'gemini');
  assert.equal(parsed.modelName, 'gemini-2.5-flash-lite');
  assert.equal(parsed.questions.length, 2);

  assert.equal(parseAdaptiveQuestionsJson('not json at all', 'gemini-2.5-flash'), null);
});

test('parseFinalAssessmentJson normalizes probabilities to sum to 100 and validates fields', () => {
  const raw = JSON.stringify({
    primaryClassification: 'illness',
    probabilities: { illnessPct: 70, sleepDebtPct: 20, overtrainingPct: 20 }, // sum 110 -> normalized to 100
    verdictTitleBg: 'Начална вирусна инфекция',
    whyExplanationBg: 'Температурата и RHR са над личната ти 14-дневна база.',
    redFlags: { triggered: false, urgency: 'none', warnings: [] },
    nonMedicationPlan: ['Спи 9 часа', 'Пий 3 л вода'],
    gymRecommendation: {
      status: 'full_rest',
      headline: 'Пълна почивка днес',
      returnCriteria: '24-48ч без температура',
    },
    otcMedicationGuidance: {
      needed: true,
      summaryNote: 'Само симптоматично след справка с листовката.',
      items: [
        {
          symptom: 'Гърло',
          optionsBg: 'Пастили и солена гаргара',
          cautionBg: 'Не превишавай дозата.',
        },
      ],
    },
    recoveryTimeline: {
      estimatedDaysMin: 2,
      estimatedDaysMax: 4,
      summaryBg: '2 до 4 дни.',
      dayByDay: [{ dayLabel: 'Ден 1', expectedBg: 'Почивка' }],
    },
    suggestedFollowUpPrompts: ['Мога ли утре да тренирам?'],
  });

  const parsed = parseFinalAssessmentJson(raw, 'gemini-2.5-flash');
  assert.ok(parsed);
  assert.equal(
    parsed.probabilities.illnessPct +
      parsed.probabilities.sleepDebtPct +
      parsed.probabilities.overtrainingPct,
    100,
  );
  assert.equal(parsed.modelName, 'gemini-2.5-flash');
  assert.equal(parsed.gymRecommendation.status, 'full_rest');
});

test('fetchAdaptiveFollowUpQuestions and fetchFinalVitalsAssessment retry on HTTP 503/429 and fall back cleanly when all models fail', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  try {
    // 1. First model 503 -> second model 200 OK
    let callIdx = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      callIdx += 1;
      if (callIdx === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'Overloaded', status: 'UNAVAILABLE' } }),
          { status: 503, statusText: 'Service Unavailable' },
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      initialObservationBg: 'Тест наблюдение',
                      questions: [
                        { id: 'q1', question: 'Въпрос 1?', whyAsking: 'Тест', options: ['А', 'Б'] },
                        { id: 'q2', question: 'Въпрос 2?', whyAsking: 'Тест', options: ['В', 'Г'] },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const baselines = computeVitalsBaselines([], [], '2026-05-20');
    const qRes = await fetchAdaptiveFollowUpQuestions(
      { date: '2026-05-20', bodyTempC: 37.5 },
      baselines,
      ['Гърло'],
      'Драска ми гърлото',
      { apiKey: 'test-key' },
    );

    assert.equal(qRes.source, 'gemini');
    assert.equal(calledUrls.length, 2);
    assert.ok(calledUrls[1].includes('gemini-2.5-flash-lite'));
    assert.equal(qRes.modelName, 'gemini-2.5-flash-lite');

    // 2. All models return 429 -> graceful local fallback (never throws)
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: { message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } }),
        { status: 429, statusText: 'Too Many Requests' },
      )) as typeof fetch;

    const assessRes = await fetchFinalVitalsAssessment(
      { date: '2026-05-20', bodyTempC: 37.8, restingHr: 65 },
      baselines,
      ['Гърло', 'Втрисане'],
      '',
      [],
      { apiKey: 'test-key' },
    );

    assert.equal(assessRes.source, 'local_fallback');
    assert.equal(assessRes.modelName, 'Локален резервен режим');
    assert.ok(assessRes.fallbackNoticeBg?.includes('429'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
