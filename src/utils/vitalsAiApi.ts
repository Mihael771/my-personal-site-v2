import type {
  AiModelSelection,
  ApiQuotaState,
  IllnessEpisode,
  IntradayHealthCheckin,
  LocalBrainRule,
  VitalsClassification,
} from '../types/fitness';
import {
  GeminiApiError,
  callGeminiWaterfallText,
  recordCoachQuotaRequest,
  setCoachQuotaCooldown,
} from './liveAiCoach';
import {
  formatIntradayHealthContextBlock,
  generateLocalBrowserHealthReply,
} from './vitalsChatSync';
import {
  type AdaptiveFollowUpQuestion,
  type AdaptiveFollowUpResponse,
  type FinalVitalsAssessment,
  type OtcMedicationItem,
  type RecoveryTimelineDay,
  type VitalsBaselinesReport,
  type VitalsChatTurn,
  type VitalsQaAnswer,
  type VitalsSnapshot,
  buildLocalFallbackFollowUpQuestions,
  normalizeProbabilities,
  runLocalFallbackTriage,
} from './vitalsTriageEngine';

export interface VitalsAiApiOptions {
  apiKey?: string;
  preferProModel?: boolean;
  modelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  onQuotaStateChange?: (next: ApiQuotaState) => void;
  intradayHealthCheckins?: IntradayHealthCheckin[];
  illnessEpisodes?: IllnessEpisode[];
  localBrainRules?: LocalBrainRule[];
  signal?: AbortSignal;
}

export interface VitalsFollowUpChatContext {
  vitalsSnapshot: VitalsSnapshot;
  baselines: VitalsBaselinesReport;
  initialSymptoms: string[];
  freeNote: string;
  qaAnswers: VitalsQaAnswer[];
  assessment: FinalVitalsAssessment;
}

export interface VitalsFollowUpChatReply {
  answerBg: string;
  modelName: string;
  source: 'gemini' | 'local_fallback';
  fallbackNoticeBg?: string;
}

/**
 * Strips markdown code fences (```json ... ```) and extracts the outer JSON object safely.
 */
export function extractJsonObjectFromText(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  // Remove leading/trailing markdown code fences
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // Fallback to slicing first '{' through last '}'
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  try {
    const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
      return sliced as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Parses and validates Gemini API Call #1 JSON response (3–5 dynamic follow-up questions).
 */
export function parseAdaptiveQuestionsJson(
  rawText: string,
  modelName: string,
): AdaptiveFollowUpResponse | null {
  const obj = extractJsonObjectFromText(rawText);
  if (!obj) return null;

  const initialObservationBg =
    typeof obj.initialObservationBg === 'string' && obj.initialObservationBg.trim()
      ? obj.initialObservationBg.trim()
      : 'Прегледах числата и оплакванията ти. Отговори на тези уточняващи въпроси за точна оценка.';

  if (!Array.isArray(obj.questions)) return null;

  const questions: AdaptiveFollowUpQuestion[] = [];
  for (let i = 0; i < obj.questions.length; i += 1) {
    const rawQ = obj.questions[i];
    if (!rawQ || typeof rawQ !== 'object' || Array.isArray(rawQ)) continue;
    const q = rawQ as Record<string, unknown>;
    const question = typeof q.question === 'string' ? q.question.trim() : '';
    if (!question) continue;

    const options = Array.isArray(q.options)
      ? q.options
          .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
          .map((o) => o.trim())
          .slice(0, 5)
      : [];

    if (options.length < 2) continue;

    const id =
      typeof q.id === 'string' && q.id.trim()
        ? q.id.trim().slice(0, 48)
        : `q_${i + 1}`;
    const whyAsking =
      typeof q.whyAsking === 'string' && q.whyAsking.trim()
        ? q.whyAsking.trim().slice(0, 120)
        : 'Уточнява причината за състоянието';

    questions.push({
      id,
      question,
      whyAsking,
      options,
      allowMultiSelect: Boolean(q.allowMultiSelect),
    });
  }

  if (questions.length < 2) return null;

  return {
    initialObservationBg,
    questions: questions.slice(0, 5),
    source: 'gemini',
    modelName,
  };
}

/**
 * Parses and validates Gemini API Call #2 JSON response (final structured Vitals assessment).
 */
export function parseFinalAssessmentJson(
  rawText: string,
  modelName: string,
): FinalVitalsAssessment | null {
  const obj = extractJsonObjectFromText(rawText);
  if (!obj) return null;

  const validClasses = new Set<VitalsClassification>([
    'illness',
    'sleep_debt',
    'overtraining',
    'mixed',
  ]);
  const primaryClassification: VitalsClassification = validClasses.has(
    obj.primaryClassification as VitalsClassification,
  )
    ? (obj.primaryClassification as VitalsClassification)
    : 'mixed';

  const rawProbs =
    obj.probabilities && typeof obj.probabilities === 'object'
      ? (obj.probabilities as Record<string, unknown>)
      : {};
  const probabilities = normalizeProbabilities({
    illnessPct: Number(rawProbs.illnessPct ?? 34),
    sleepDebtPct: Number(rawProbs.sleepDebtPct ?? 33),
    overtrainingPct: Number(rawProbs.overtrainingPct ?? 33),
  });

  const verdictTitleBg =
    typeof obj.verdictTitleBg === 'string' && obj.verdictTitleBg.trim()
      ? obj.verdictTitleBg.trim()
      : 'Оценка на състоянието';
  const whyExplanationBg =
    typeof obj.whyExplanationBg === 'string' && obj.whyExplanationBg.trim()
      ? obj.whyExplanationBg.trim()
      : '';
  if (!whyExplanationBg) return null;

  const rawRed =
    obj.redFlags && typeof obj.redFlags === 'object'
      ? (obj.redFlags as Record<string, unknown>)
      : {};
  const redWarnings = Array.isArray(rawRed.warnings)
    ? rawRed.warnings
        .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        .map((w) => w.trim())
    : [];
  const rawUrgency = rawRed.urgency;
  const urgency: 'none' | 'see_doctor_soon' | 'urgent_now' =
    rawUrgency === 'urgent_now' || rawUrgency === 'see_doctor_soon' || rawUrgency === 'none'
      ? rawUrgency
      : redWarnings.length > 0
        ? 'see_doctor_soon'
        : 'none';
  const redFlags: FinalVitalsAssessment['redFlags'] = {
    triggered: Boolean(rawRed.triggered) || redWarnings.length > 0,
    urgency:
      Boolean(rawRed.triggered) || redWarnings.length > 0
        ? urgency === 'none'
          ? 'see_doctor_soon'
          : urgency
        : 'none',
    warnings: redWarnings,
  };

  const nonMedicationPlan = Array.isArray(obj.nonMedicationPlan)
    ? obj.nonMedicationPlan
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim())
        .slice(0, 8)
    : [];

  const rawGym =
    obj.gymRecommendation && typeof obj.gymRecommendation === 'object'
      ? (obj.gymRecommendation as Record<string, unknown>)
      : {};
  const gymStatus: FinalVitalsAssessment['gymRecommendation']['status'] =
    rawGym.status === 'train_light' ||
    rawGym.status === 'walk_only' ||
    rawGym.status === 'full_rest'
      ? rawGym.status
      : 'walk_only';
  const gymRecommendation = {
    status: gymStatus,
    headline:
      typeof rawGym.headline === 'string' && rawGym.headline.trim()
        ? rawGym.headline.trim()
        : 'Щадящ режим днес до изясняване на симптомите.',
    returnCriteria:
      typeof rawGym.returnCriteria === 'string' && rawGym.returnCriteria.trim()
        ? rawGym.returnCriteria.trim()
        : 'Върни се към тежки тренировки при 24–48 ч без температура и нормализиране на RHR/HRV.',
  };

  const rawOtc =
    obj.otcMedicationGuidance && typeof obj.otcMedicationGuidance === 'object'
      ? (obj.otcMedicationGuidance as Record<string, unknown>)
      : {};
  const otcItems: OtcMedicationItem[] = Array.isArray(rawOtc.items)
    ? rawOtc.items
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const it = item as Record<string, unknown>;
          const symptom = typeof it.symptom === 'string' ? it.symptom.trim() : '';
          const optionsBg = typeof it.optionsBg === 'string' ? it.optionsBg.trim() : '';
          const cautionBg = typeof it.cautionBg === 'string' ? it.cautionBg.trim() : '';
          if (!symptom || !optionsBg) return null;
          return {
            symptom,
            optionsBg,
            cautionBg:
              cautionBg || 'Провери листовката и не превишавай дневната доза.',
          };
        })
        .filter((x): x is OtcMedicationItem => x !== null)
        .slice(0, 6)
    : [];
  const otcMedicationGuidance = {
    needed: Boolean(rawOtc.needed),
    summaryNote:
      typeof rawOtc.summaryNote === 'string' && rawOtc.summaryNote.trim()
        ? rawOtc.summaryNote.trim()
        : 'Без самолечение с рецептурни лекарства или антибиотици; винаги проверявай листовката.',
    items: otcItems,
  };

  const rawTimeline =
    obj.recoveryTimeline && typeof obj.recoveryTimeline === 'object'
      ? (obj.recoveryTimeline as Record<string, unknown>)
      : {};
  const estMinRaw = Number(rawTimeline.estimatedDaysMin);
  const estMaxRaw = Number(rawTimeline.estimatedDaysMax);
  const estimatedDaysMin = Number.isFinite(estMinRaw)
    ? Math.max(1, Math.min(14, Math.round(estMinRaw)))
    : 2;
  const estimatedDaysMax = Number.isFinite(estMaxRaw)
    ? Math.max(estimatedDaysMin, Math.min(21, Math.round(estMaxRaw)))
    : Math.max(estimatedDaysMin + 1, 3);
  const dayByDay: RecoveryTimelineDay[] = Array.isArray(rawTimeline.dayByDay)
    ? rawTimeline.dayByDay
        .map((d) => {
          if (!d || typeof d !== 'object') return null;
          const dd = d as Record<string, unknown>;
          const dayLabel = typeof dd.dayLabel === 'string' ? dd.dayLabel.trim() : '';
          const expectedBg = typeof dd.expectedBg === 'string' ? dd.expectedBg.trim() : '';
          if (!dayLabel || !expectedBg) return null;
          return { dayLabel, expectedBg };
        })
        .filter((x): x is RecoveryTimelineDay => x !== null)
        .slice(0, 6)
    : [];
  const recoveryTimeline = {
    estimatedDaysMin,
    estimatedDaysMax,
    summaryBg:
      typeof rawTimeline.summaryBg === 'string' && rawTimeline.summaryBg.trim()
        ? rawTimeline.summaryBg.trim()
        : `Очаквано възстановяване: ${estimatedDaysMin}–${estimatedDaysMax} дни.`,
    dayByDay,
  };

  const suggestedFollowUpPrompts = Array.isArray(obj.suggestedFollowUpPrompts)
    ? obj.suggestedFollowUpPrompts
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .map((p) => p.trim())
        .slice(0, 4)
    : [
        'Мога ли утре да направя лека тренировка?',
        'Какво точно да ям и пия днес за най-бързо възстановяване?',
        'Кои признаци означават, че трябва да отида на лекар?',
      ];

  return {
    primaryClassification,
    probabilities,
    verdictTitleBg,
    whyExplanationBg,
    redFlags,
    nonMedicationPlan:
      nonMedicationPlan.length > 0
        ? nonMedicationPlan
        : [
            'Сън 8–9 часа тази нощ и леко охладена стая.',
            '2.5–3 л вода с електролити и топли билкови чайове.',
            'Ограничи кофеина следобед и спри алкохол/никотин днес.',
          ],
    gymRecommendation,
    otcMedicationGuidance,
    recoveryTimeline,
    suggestedFollowUpPrompts,
    source: 'gemini',
    modelName,
  };
}

function formatVitalsContextForPrompt(
  vitals: VitalsSnapshot,
  baselines: VitalsBaselinesReport,
  initialSymptoms: string[],
  freeNote: string,
  intradayHealthCheckins: IntradayHealthCheckin[] = [],
): string {
  const lines: string[] = [
    `Дата: ${vitals.date}`,
    `ТЕКУЩИ VITALS И 14-ДНЕВНИ ОТКЛОНЕНИЯ:`,
    `- RHR: ${vitals.restingHr ?? 'няма'} bpm (14д база: ${baselines.rhr.avg14d ?? 'няма'}, делта: ${baselines.rhrDeltaBpm !== null ? `${baselines.rhrDeltaBpm > 0 ? '+' : ''}${baselines.rhrDeltaBpm} bpm` : 'няма'})`,
    `- HRV: ${vitals.hrv ?? 'няма'} ms (14д база: ${baselines.hrv.avg14d ?? 'няма'}, спад: ${baselines.hrvDropPercent !== null ? `${baselines.hrvDropPercent}%` : 'няма'})`,
    `- Сън: ${vitals.sleepHours ?? 'няма'} ч (14д база: ${baselines.sleepHours.avg14d ?? 'няма'} ч, 3д сънен дълг: ${baselines.sleepDebt3DaysHours ?? 'няма'} ч)`,
    `- Температура: ${vitals.bodyTempC ?? 'няма'} °C (14д база: ${baselines.bodyTempC.avg14d ?? '36.6 реф.'}, делта: ${baselines.tempDelta !== null ? `${baselines.tempDelta > 0 ? '+' : ''}${baselines.tempDelta}°C` : 'няма'})`,
    `- Кожна темп. отклонение (часовник): ${vitals.skinTempDeviationC !== undefined ? `${vitals.skinTempDeviationC > 0 ? '+' : ''}${vitals.skinTempDeviationC}°C` : 'няма'}`,
    `- SpO2: ${vitals.spo2Percent ?? 'няма'} %`,
    `- Дишане в покой/сън: ${vitals.respiratoryRate ?? 'няма'} /мин (14д база: ${baselines.respiratoryRate.avg14d ?? 'няма'}, делта: ${baselines.respRateDelta !== null ? `${baselines.respRateDelta > 0 ? '+' : ''}${baselines.respRateDelta}` : 'няма'})`,
    `- Кръвно налягане: ${vitals.bloodPressureSys && vitals.bloodPressureDia ? `${vitals.bloodPressureSys}/${vitals.bloodPressureDia} mmHg` : 'няма'}`,
    `- Тренировки последни 3 дни: ${baselines.workoutsLast3DaysCount} сесии, ${baselines.workoutsLast3DaysSets} работни серии${baselines.recentWorkoutSummaries.length > 0 ? ` (${baselines.recentWorkoutSummaries.join('; ')})` : ''}`,
    `- Стимуланти / стресори: ${baselines.recentStimulantsNote ?? 'няма отбелязани'}`,
    `НАЧАЛНИ СИМПТОМИ: ${initialSymptoms.length > 0 ? initialSymptoms.join(', ') : 'не са маркирани конкретни симптоми'}`,
    `БЕЛЕЖКА ОТ ПОТРЕБИТЕЛЯ: ${freeNote.trim() || vitals.vitalFeelingNote?.trim() || 'няма'}`,
  ];
  const intradayBlock = formatIntradayHealthContextBlock(
    intradayHealthCheckins,
    vitals.date,
    650,
  );
  if (intradayBlock) {
    lines.push('', intradayBlock);
  }
  return lines.join('\n');
}

function isRateLimitError(err: unknown): boolean {
  return (
    err instanceof GeminiApiError &&
    (err.httpStatus === 429 || err.apiStatus === 'RESOURCE_EXHAUSTED')
  );
}

function buildApiErrorNoticeBg(err: unknown): string {
  if (err instanceof GeminiApiError) {
    if (isRateLimitError(err)) {
      return 'Gemini API временно достигна безплатния лимит (429) — показана е локалната резервна оценка. Можеш да отвориш пълния преглед в Gemini Pro (0 API) с 1 клик.';
    }
    if (err.httpStatus === 503 || err.httpStatus === 502 || err.httpStatus === 500) {
      return 'Сървърите на Gemini са временно натоварени (503) — превключихме безопасно към локалния резервен режим.';
    }
    return `Gemini API върна грешка (${err.httpStatus ?? 'API'}) — показан е локалният резервен режим.`;
  }
  return 'Няма връзка с Gemini API в момента — показан е локалният резервен режим.';
}

/**
 * API Call #1: Requests 3–5 tailored Bulgarian follow-up questions from Gemini API
 * to differentiate illness/infection vs sleep debt/dehydration vs overtraining.
 * Falls back safely to local questions when no API key is set or on 429/503.
 */
export async function fetchAdaptiveFollowUpQuestions(
  vitalsSnapshot: VitalsSnapshot,
  baselines: VitalsBaselinesReport,
  initialSymptoms: string[],
  freeNote: string,
  options: VitalsAiApiOptions = {},
): Promise<AdaptiveFollowUpResponse> {
  const cleanKey = (options.apiKey ?? '').trim();
  if (!cleanKey) {
    return buildLocalFallbackFollowUpQuestions(
      vitalsSnapshot,
      baselines,
      initialSymptoms,
      freeNote,
      'Няма въведен Gemini API ключ — използваме локалния резервен режим. Добави ключ в „AI Коуч & Система“ за динамични AI въпроси или ползвай бутона за Gemini Pro (0 API).',
    );
  }

  const systemInstruction = [
    'Ти си опитен спортен лекар и триаж асистент. Пишеш на естествен, директен, човешки български език (без роботизиран тон).',
    'Задачата ти е да върнеш САМО валиден JSON обект (без markdown, без обяснения извън JSON) с 3 до 5 най-важни, конкретни доуточняващи въпроса, които най-бързо разграничават: (1) вирусна/бактериална болест, (2) недоспиване/дехидратация, (3) претренираност/ЦНС умора.',
    'ЗАДЪЛЖИТЕЛНО включи въпрос за динамиката през деня (подобрява ли се след вода/храна/раздвижване или се влошава към вечерта), въпрос за началото/давността, и специфични въпроси според оплакванията (гърло, суха vs влажна кашлица, втрисане, ставна болка vs тренирани мускули, задух/червени флагове).',
    'Точна JSON схема:',
    '{"initialObservationBg":"1-2 изречения какво веднага прави впечатление в числата","questions":[{"id":"q1","question":"Кратък, ясен въпрос на български","whyAsking":"4-8 думи защо питаш","options":["Опция 1","Опция 2","Опция 3","Опция 4"],"allowMultiSelect":false}]}',
  ].join('\n');

  const promptText = formatVitalsContextForPrompt(
    vitalsSnapshot,
    baselines,
    initialSymptoms,
    freeNote,
    options.intradayHealthCheckins,
  );

  try {
    const result = await callGeminiWaterfallText({
      apiKey: cleanKey,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      preferProModel: options.preferProModel,
      modelSelection: options.modelSelection,
      apiQuotaState: options.apiQuotaState,
      onQuotaStateChange: options.onQuotaStateChange,
      generationConfig: {
        temperature: 0.35,
        responseMimeType: 'application/json',
      },
      signal: options.signal,
    });
    recordCoachQuotaRequest();

    const parsed = parseAdaptiveQuestionsJson(result.text, result.modelName);
    if (parsed) {
      if (result.switchedFromModel) {
        parsed.fallbackNoticeBg = `Превключен модел при лимит: избран ${result.switchedFromModel} → превключен на ${result.modelName}.`;
      }
      return parsed;
    }

    return buildLocalFallbackFollowUpQuestions(
      vitalsSnapshot,
      baselines,
      initialSymptoms,
      freeNote,
      `Моделът (${result.modelName}) върна неструктуриран формат — превключихме към локалните уточняващи въпроси.`,
    );
  } catch (err) {
    if (err instanceof GeminiApiError && isRateLimitError(err)) {
      setCoachQuotaCooldown(err.retryAfterSeconds ?? 60);
    }
    return buildLocalFallbackFollowUpQuestions(
      vitalsSnapshot,
      baselines,
      initialSymptoms,
      freeNote,
      buildApiErrorNoticeBg(err),
    );
  }
}

/**
 * API Call #2: Sends Vitals + 14d baselines + symptoms + Q&A answers to Gemini API
 * and returns a strictly structured Bulgarian triage assessment.
 * Enforces hard medical safety guardrails (red flags, no antibiotics/Rx prescriptions).
 */
export async function fetchFinalVitalsAssessment(
  vitalsSnapshot: VitalsSnapshot,
  baselines: VitalsBaselinesReport,
  initialSymptoms: string[],
  freeNote: string,
  qaAnswers: VitalsQaAnswer[],
  options: VitalsAiApiOptions = {},
): Promise<FinalVitalsAssessment> {
  const cleanKey = (options.apiKey ?? '').trim();
  if (!cleanKey) {
    return runLocalFallbackTriage(
      vitalsSnapshot,
      initialSymptoms,
      qaAnswers,
      baselines,
      'Няма въведен Gemini API ключ — показана е локалната резервна оценка. Можеш да копираш целия преглед към Gemini Pro (0 API) с 1 клик.',
    );
  }

  const systemInstruction = [
    'Ти си опитен спортен лекар и триаж асистент. Пишеш на естествен, директен, човешки български език.',
    'Върни САМО валиден JSON обект (без markdown fences и без текст извън JSON).',
    'КРИТИЧНИ ПРАВИЛА ЗА МЕДИЦИНСКА БЕЗОПАСНОСТ:',
    '1. НИКОГА не изписвай антибиотици или рецептурни лекарства. За OTC лекарства давай само общоприети безрецептурни класове/варианти по симптом и напомняй да се провери листовката и да не се дублират активни съставки.',
    '2. ЗАДЪЛЖИТЕЛНО активирай redFlags.triggered = true при: температура >= 39°C, SpO2 < 94%, задух, болка/стягане в гърдите, скованост във врата, силен световъртеж/сърцебиене в покой, кръвно >= 160/100 или влошаване след 5-ия ден.',
    '3. Сборът probabilities.illnessPct + probabilities.sleepDebtPct + probabilities.overtrainingPct ТРЯБВА да е точно 100.',
    '4. За залата приложи „Правилото на врата“ (над врата леко -> walk_only/train_light; под врата, температура >= 37.3°C, втрисане, стави -> full_rest) и дай ясни обективни критерии за завръщане (24-48ч без температура + RHR/HRV в норма).',
    'Точна JSON схема:',
    '{"primaryClassification":"illness|sleep_debt|overtraining|mixed","probabilities":{"illnessPct":60,"sleepDebtPct":25,"overtrainingPct":15},"verdictTitleBg":"...","whyExplanationBg":"3-5 ясни изречения стъпвайки на точните числа и отговори","redFlags":{"triggered":false,"urgency":"none|see_doctor_soon|urgent_now","warnings":[]},"nonMedicationPlan":["5-7 конкретни стъпки без лекарства"],"gymRecommendation":{"status":"train_light|walk_only|full_rest","headline":"...","returnCriteria":"..."},"otcMedicationGuidance":{"needed":true,"summaryNote":"...","items":[{"symptom":"...","optionsBg":"...","cautionBg":"..."}]},"recoveryTimeline":{"estimatedDaysMin":2,"estimatedDaysMax":4,"summaryBg":"...","dayByDay":[{"dayLabel":"Ден 1-2","expectedBg":"..."}]},"suggestedFollowUpPrompts":["3 кратки въпроса за мини-чат"]}',
  ].join('\n');

  const qaLines = qaAnswers.map((qa, idx) => {
    const parts = [
      ...qa.selectedOptions,
      ...(qa.customDetail?.trim() ? [`Допълнение: ${qa.customDetail.trim()}`] : []),
    ];
    return `${idx + 1}. ${qa.question}\n   Отговор: ${parts.join(' | ') || 'без отговор'}`;
  });

  const userPrompt = [
    formatVitalsContextForPrompt(
      vitalsSnapshot,
      baselines,
      initialSymptoms,
      freeNote,
      options.intradayHealthCheckins,
    ),
    '',
    'ОТГОВОРИ НА ДОУТОЧНЯВАЩИТЕ ВЪПРОСИ:',
    qaLines.length > 0 ? qaLines.join('\n') : 'Няма допълнителни отговори.',
  ].join('\n');

  try {
    const result = await callGeminiWaterfallText({
      apiKey: cleanKey,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      preferProModel: options.preferProModel,
      modelSelection: options.modelSelection,
      apiQuotaState: options.apiQuotaState,
      onQuotaStateChange: options.onQuotaStateChange,
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json',
      },
      signal: options.signal,
    });
    recordCoachQuotaRequest();

    const parsed = parseFinalAssessmentJson(result.text, result.modelName);
    if (parsed) {
      if (result.switchedFromModel) {
        parsed.fallbackNoticeBg = `Превключен модел при лимит: избран ${result.switchedFromModel} → превключен на ${result.modelName}.`;
      }
      // Hard client-side safety guardrail reinforcement (never let red flags slip through)
      const localSafetyCheck = runLocalFallbackTriage(
        vitalsSnapshot,
        initialSymptoms,
        qaAnswers,
        baselines,
      );
      if (localSafetyCheck.redFlags.triggered && !parsed.redFlags.triggered) {
        parsed.redFlags = localSafetyCheck.redFlags;
      } else if (localSafetyCheck.redFlags.urgency === 'urgent_now') {
        parsed.redFlags.triggered = true;
        parsed.redFlags.urgency = 'urgent_now';
        for (const w of localSafetyCheck.redFlags.warnings) {
          if (!parsed.redFlags.warnings.includes(w)) {
            parsed.redFlags.warnings.unshift(w);
          }
        }
      }
      return parsed;
    }

    return runLocalFallbackTriage(
      vitalsSnapshot,
      initialSymptoms,
      qaAnswers,
      baselines,
      `Моделът (${result.modelName}) върна нестандартен JSON — показана е локалната резервна оценка.`,
    );
  } catch (err) {
    if (err instanceof GeminiApiError && isRateLimitError(err)) {
      setCoachQuotaCooldown(err.retryAfterSeconds ?? 60);
    }
    return runLocalFallbackTriage(
      vitalsSnapshot,
      initialSymptoms,
      qaAnswers,
      baselines,
      buildApiErrorNoticeBg(err),
    );
  }
}

/**
 * API Call #3+: Follow-up mini-chat directly under the Vitals assessment,
 * retaining full Vitals + baselines + assessment context.
 */
export async function askVitalsFollowUpChat(
  assessmentContext: VitalsFollowUpChatContext,
  chatHistory: VitalsChatTurn[],
  userMessage: string,
  options: VitalsAiApiOptions = {},
): Promise<VitalsFollowUpChatReply> {
  const cleanMsg = userMessage.trim();
  if (!cleanMsg) {
    return {
      answerBg: 'Напиши кратък въпрос по прегледа, за да ти отговоря конкретно.',
      modelName: 'Локален резервен режим',
      source: 'local_fallback',
    };
  }

  const cleanKey = (options.apiKey ?? '').trim();
  if (!cleanKey) {
    const fallbackAnswer = buildOfflineFollowUpReply(
      assessmentContext,
      cleanMsg,
      options,
    );
    return {
      answerBg: fallbackAnswer,
      modelName: 'Локален браузърен мозък (0 API)',
      source: 'local_fallback',
      fallbackNoticeBg: 'Няма въведен Gemini API ключ — отговорът е генериран 100% локално в браузъра.',
    };
  }

  const { vitalsSnapshot, baselines, initialSymptoms, freeNote, assessment } = assessmentContext;
  const systemInstruction = [
    'Ти си спортен лекар и здравен асистент. Отговаряй кратко (3–6 ясни изречения или кратки точки), директно и на естествен човешки български.',
    'НИКОГА не изписвай антибиотици или рецептурни лекарства. Внимателно проверявай дали потребителят вече не е приемал лекарство със същата активна съставка днес (напр. парацетамол + Тайлол Хот / Фервекс / Колдрекс). При червени флагове (задух, SpO2 < 94%, температура >= 39°C, болка в гърдите) насочвай към лекар.',
    'КОНТЕКСТ НА ТЕКУЩИЯ ПРЕГЛЕД:',
    formatVitalsContextForPrompt(
      vitalsSnapshot,
      baselines,
      initialSymptoms,
      freeNote,
      options.intradayHealthCheckins,
    ),
    `ЗАКЛЮЧЕНИЕ: ${assessment.verdictTitleBg} (Болест ${assessment.probabilities.illnessPct}%, Недоспиване ${assessment.probabilities.sleepDebtPct}%, Претренираност ${assessment.probabilities.overtrainingPct}%)`,
    `ЗАЛА: ${assessment.gymRecommendation.headline}`,
    `ПРОГНОЗА: ${assessment.recoveryTimeline.estimatedDaysMin}-${assessment.recoveryTimeline.estimatedDaysMax} дни`,
  ].join('\n');

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [
    ...chatHistory.slice(-8).map((turn) => ({
      role: (turn.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      parts: [{ text: turn.text }],
    })),
    { role: 'user', parts: [{ text: cleanMsg }] },
  ];

  try {
    const result = await callGeminiWaterfallText({
      apiKey: cleanKey,
      systemInstruction,
      contents,
      preferProModel: options.preferProModel,
      modelSelection: options.modelSelection,
      apiQuotaState: options.apiQuotaState,
      onQuotaStateChange: options.onQuotaStateChange,
      generationConfig: { temperature: 0.4 },
      signal: options.signal,
    });
    recordCoachQuotaRequest();
    return {
      answerBg: result.text,
      modelName: result.modelName,
      source: 'gemini',
      ...(result.switchedFromModel
        ? {
            fallbackNoticeBg: `Превключен модел при лимит: избран ${result.switchedFromModel} → превключен на ${result.modelName}.`,
          }
        : {}),
    };
  } catch (err) {
    if (err instanceof GeminiApiError && isRateLimitError(err)) {
      setCoachQuotaCooldown(err.retryAfterSeconds ?? 60);
    }
    return {
      answerBg: buildOfflineFollowUpReply(assessmentContext, cleanMsg, options),
      modelName: 'Локален браузърен мозък (0 API)',
      source: 'local_fallback',
      fallbackNoticeBg: buildApiErrorNoticeBg(err),
    };
  }
}

function buildOfflineFollowUpReply(
  ctx: VitalsFollowUpChatContext,
  question: string,
  options: VitalsAiApiOptions = {},
): string {
  const localReply = generateLocalBrowserHealthReply({
    userMessage: question,
    vitalsSnapshot: ctx.vitalsSnapshot,
    baselines: ctx.baselines,
    intradayCheckins: options.intradayHealthCheckins ?? [],
    illnessEpisodes: options.illnessEpisodes ?? [],
    localBrainRules: options.localBrainRules ?? [],
    todayKey: ctx.vitalsSnapshot.date,
  });

  if (
    localReply.safetyReport.alerts.length > 0 ||
    (options.intradayHealthCheckins && options.intradayHealthCheckins.length > 0)
  ) {
    return localReply.answerBg;
  }

  const q = question.toLowerCase();
  const { assessment } = ctx;
  if (q.includes('тренир') || q.includes('зала') || q.includes('бокс') || q.includes('тичан')) {
    return `${assessment.gymRecommendation.headline}. Критерий за връщане към тежки тренировки: ${assessment.gymRecommendation.returnCriteria}`;
  }
  if (q.includes('лекар') || q.includes('аптек') || q.includes('хапч') || q.includes('температ')) {
    return assessment.otcMedicationGuidance.needed
      ? `${assessment.otcMedicationGuidance.summaryNote} ${assessment.otcMedicationGuidance.items.map((i) => `${i.symptom}: ${i.optionsBg}`).join(' ')}`
      : assessment.otcMedicationGuidance.summaryNote;
  }
  if (q.includes('храна') || q.includes('ям') || q.includes('пия') || q.includes('вода')) {
    return `За най-бързо възстановяване днес: ${assessment.nonMedicationPlan.slice(0, 3).join(' ')}`;
  }
  return `Спрямо прегледа (${assessment.verdictTitleBg}) прогнозата е ${assessment.recoveryTimeline.estimatedDaysMin}–${assessment.recoveryTimeline.estimatedDaysMax} дни. ${assessment.gymRecommendation.returnCriteria} За по-детайлен разговор можеш да натиснеш „Отвори пълния преглед в Gemini Pro (0 API)“.`;
}
