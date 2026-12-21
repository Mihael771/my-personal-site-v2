import test from 'node:test';
import assert from 'node:assert/strict';

import type {
  DailyBiometricLog,
  LocalBrainRule,
  WebKnowledgeItem,
} from '../types/fitness';
import {
  clearWebKnowledgeForTests,
  computeWebKnowledgeStats,
  deleteImageFromVault,
  getAllWebKnowledge,
  getImageFromVault,
  saveImageToVault,
  saveWebKnowledgeItems,
} from './imageVault';
import {
  DEFAULT_BRAIN_TELEMETRY,
  applyMessageFeedback,
  calculateBotIQ,
  discoverPatternsFromDatabase,
  evaluateKnowledgeConfidence,
  learnFromUserMessage,
  recordDailyIqHistoryPoint,
  retrieveRelevantRules,
  upsertLocalBrainRuleUnlimited,
} from './localBrain';
import {
  buildExpertDomainSystemPrompt,
  detectDomains,
  resolveEffectiveDomains,
} from './expertDomains';
import {
  exportWebKnowledgeJson,
  extractLessonsFromPastedGeminiText,
  importWebKnowledgeJson,
  reconstructOpenAlexAbstract,
  retrieveWebKnowledge,
  translateBulgarianQueryToEnglish,
} from './freeWebResearcher';
import { parseGeminiMentorResponse } from './liveAiCoach';
import { parseDiaryPayload } from './fitnessMath';

function makeDailyLog(
  date: string,
  overrides: Partial<DailyBiometricLog> = {},
): DailyBiometricLog {
  return {
    date,
    sleepHours: 7.5,
    hrv: 65,
    restingHr: 54,
    sleepQuality: 4,
    completedHabits: [],
    ...overrides,
  };
}

test('Part 1: Image vault saves, retrieves, and deletes images in local store', async () => {
  const saved = await saveImageToVault({
    base64: 'aGVsbG8=',
    mimeType: 'image/jpeg',
    width: 640,
    height: 480,
    sizeKb: 18,
    label: 'Форма / Спорт',
  });
  assert.ok(saved.id);

  const loaded = await getImageFromVault(saved.id);
  assert.ok(loaded);
  assert.equal(loaded.base64, 'aGVsbG8=');
  assert.equal(loaded.width, 640);

  await deleteImageFromVault(saved.id);
  const afterDelete = await getImageFromVault(saved.id);
  assert.equal(afterDelete, null);
});

test('Part 2: Unlimited localBrainRules (no 80-rule cap) and Jaccard >= 0.80 near-duplicate merge', () => {
  let rules: LocalBrainRule[] = [];
  for (let i = 0; i < 95; i += 1) {
    const res = upsertLocalBrainRuleUnlimited(rules, {
      text: `Уникално лично правило номер ${i} за тренировка и възстановяване с индекс token${i}x`,
      category: 'training',
      domain: 'sport',
      source: 'manual',
      weight: 1.5,
      verified: false,
      hits: 1,
      keywords: [`token${i}x`, 'тренировка', `уникално${i}`],
    });
    rules = res.nextRules;
  }
  assert.equal(rules.length, 95, 'Must NOT delete rules past 80');

  // Near-duplicate merge (Jaccard >= 0.80) keeps richer text and sums weight/hits
  const baseRes = upsertLocalBrainRuleUnlimited([], {
    text: 'При мен креатин и магнезий вечер подобряват съня',
    category: 'biometrics',
    domain: 'health',
    source: 'chat_auto',
    weight: 2,
    hits: 2,
    verified: false,
    keywords: ['креатин', 'магнезий', 'вечер', 'подобряват', 'съня'],
  });
  const dupRes = upsertLocalBrainRuleUnlimited(baseRes.nextRules, {
    text: 'При мен креатин и магнезий вечер значително подобряват дълбокия сън',
    category: 'biometrics',
    domain: 'health',
    source: 'chat_auto',
    weight: 1.5,
    hits: 1,
    verified: false,
    keywords: ['креатин', 'магнезий', 'вечер', 'подобряват', 'съня'],
  });
  assert.equal(dupRes.nextRules.length, 1);
  assert.equal(dupRes.merged, true);
  assert.ok(dupRes.nextRules[0].weight >= 3.5);
  assert.equal(dupRes.nextRules[0].hits, 3);
  assert.ok(dupRes.nextRules[0].text.includes('значително'));
});

test('Part 2: learnFromUserMessage (BG & EN), discoverPatternsFromDatabase (>=5 logs), applyMessageFeedback, and TF-IDF retrieval', () => {
  const bgLearned = learnFromUserMessage(
    'Запомни, че при мен късното кафе след 15:00 винаги разваля съня ми.',
    [],
  );
  assert.ok(bgLearned.learnedRule);
  assert.equal(bgLearned.nextRules.length, 1);
  assert.equal(bgLearned.nextRules[0].domain, 'health');

  const enLearned = learnFromUserMessage(
    'Remember that my goal is to hit 120 kg bench press and hypertrophy.',
    bgLearned.nextRules,
  );
  assert.ok(enLearned.learnedRule);
  assert.equal(enLearned.nextRules.length, 2);
  assert.equal(enLearned.learnedRule.domain, 'sport');

  // Feedback 👍 / 👎 updates telemetry and saves verified correction on 👎
  const upRes = applyMessageFeedback(
    'Отговор за съня и кофеина',
    [bgLearned.nextRules[0].id],
    'up',
    '',
    enLearned.nextRules,
    DEFAULT_BRAIN_TELEMETRY,
  );
  assert.equal(upRes.nextTelemetry.thumbsUp, 1);
  const boostedRule = upRes.nextRules.find((r) => r.id === bgLearned.nextRules[0].id);
  assert.ok(boostedRule && boostedRule.weight > bgLearned.nextRules[0].weight);

  const downRes = applyMessageFeedback(
    'Твърде дълъг отговор',
    [bgLearned.nextRules[0].id],
    'down',
    'Искам отговорите да са по-кратки и структурирани в 3 точки',
    upRes.nextRules,
    upRes.nextTelemetry,
  );
  assert.equal(downRes.nextTelemetry.thumbsDown, 1);
  const correction = downRes.nextRules.find((r) => r.source === 'feedback');
  assert.ok(correction, 'Should save correction rule on thumbs down');
  assert.equal(correction.verified, true);

  // Statistical discovery requires >= 5 logs
  const tooFew = discoverPatternsFromDatabase({
    dailyLogs: [makeDailyLog('2026-01-01'), makeDailyLog('2026-01-02')],
    hevyWorkouts: [],
    localBrainRules: [],
  });
  assert.equal(tooFew.discoveredRules.length, 0);

  const logs: DailyBiometricLog[] = [
    makeDailyLog('2026-01-01', { sleepHours: 8.2, hrv: 78, sleepQuality: 5 }),
    makeDailyLog('2026-01-02', { sleepHours: 8.0, hrv: 74, sleepQuality: 4 }),
    makeDailyLog('2026-01-03', { sleepHours: 7.9, hrv: 76, sleepQuality: 5 }),
    makeDailyLog('2026-01-04', { sleepHours: 5.5, hrv: 46, sleepQuality: 2, lastCaffeineTime: '17:30' }),
    makeDailyLog('2026-01-05', { sleepHours: 5.2, hrv: 44, sleepQuality: 2, lastCaffeineTime: '18:00' }),
    makeDailyLog('2026-01-06', { sleepHours: 5.8, hrv: 48, sleepQuality: 2, lastCaffeineTime: '17:00' }),
  ];
  const statsRes = discoverPatternsFromDatabase({
    dailyLogs: logs,
    hevyWorkouts: [],
    localBrainRules: [],
  });
  assert.ok(statsRes.discoveredRules.length >= 1);
  assert.ok(statsRes.nextRules.some((r) => r.source === 'stats_auto'));

  // TF-IDF retrieval prioritizes matching domain & keywords
  const retrieved = retrieveRelevantRules(
    'кафе сън вечер',
    'health',
    downRes.nextRules,
    5,
  );
  assert.ok(retrieved.length >= 1);
  assert.equal(retrieved[0].id, bgLearned.nextRules[0].id);
});

test('Part 3: Expert domain auto-detection and system prompt builder', () => {
  const sportDet = detectDomains(
    'Колко серии за хипертрофия и прогресивно натоварване при набирания?',
    true,
  );
  assert.equal(sportDet.primary, 'sport');

  const loveDet = detectDomains(
    'Как да подобря ерекцията, либидото и сексуалната интимност на среща?',
    false,
  );
  assert.equal(loveDet.primary, 'sexology_love');

  const resolved = resolveEffectiveDomains('health', 'Колко серии лежанка?', false);
  assert.equal(resolved.primary, 'health');

  const built = buildExpertDomainSystemPrompt(
    'auto',
    'Хипертрофия и техника на клек',
    true,
  );
  assert.equal(built.primaryDomain, 'sport');
  assert.ok(built.promptBlock.includes('Спорт'));
  assert.ok(built.promptBlock.toLowerCase().includes('снимк'));
});

test('Part 4: BG->EN scientific translation, OpenAlex abstract reconstruction, unlimited IndexedDB knowledge, TF-IDF & Export/Import', async () => {
  await clearWebKnowledgeForTests();

  const en = translateBulgarianQueryToEnglish('хипертрофия креатин и тестостерон');
  assert.ok(en.toLowerCase().includes('hypertrophy'));
  assert.ok(en.toLowerCase().includes('creatine'));
  assert.ok(en.toLowerCase().includes('testosterone'));

  const abstract = reconstructOpenAlexAbstract({
    Resistance: [0],
    training: [1],
    increases: [2],
    muscle: [3],
    hypertrophy: [4],
  });
  assert.equal(abstract, 'Resistance training increases muscle hypertrophy');

  const items: WebKnowledgeItem[] = [
    {
      id: 'wk_1',
      topic: 'hypertrophy volume',
      title: 'Mechanical tension and hypertrophy volume',
      summary: '10 to 20 weekly sets near failure maximize hypertrophy.',
      domain: 'sport',
      sourceName: 'OpenAlex',
      url: 'https://openalex.org/W1',
      keywords: ['hypertrophy', 'volume', 'mechanical', 'tension', 'хипертрофия'],
      learnedAt: '2026-04-01T10:00:00Z',
    },
    {
      id: 'wk_2',
      topic: 'hypertrophy volume',
      title: 'Mechanical tension and hypertrophy volume', // duplicate URL
      summary: 'Duplicate entry should be deduped by URL.',
      domain: 'sport',
      sourceName: 'OpenAlex',
      url: 'https://openalex.org/W1',
      keywords: ['hypertrophy'],
      learnedAt: '2026-04-01T11:00:00Z',
    },
    {
      id: 'wk_3',
      topic: 'sleep hrv',
      title: 'Sleep duration and endothelial vascular function',
      summary: 'Deep sleep improves nitric oxide and morning HRV recovery.',
      domain: 'health',
      sourceName: 'EuropePMC',
      url: 'https://europepmc.org/article/MED/123',
      keywords: ['sleep', 'hrv', 'nitric', 'vascular', 'сън'],
      learnedAt: '2026-04-02T10:00:00Z',
    },
  ];

  const saveRes = await saveWebKnowledgeItems(items);
  assert.equal(saveRes.added.length, 2);
  assert.equal(saveRes.totalCount, 2);

  const all = await getAllWebKnowledge();
  const stats = computeWebKnowledgeStats(all);
  assert.equal(stats.total, 2);
  assert.equal(stats.byDomain.sport, 1);
  assert.equal(stats.byDomain.health, 1);

  const retrieved = await retrieveWebKnowledge('хипертрофия обем', 'sport', 3, all);
  assert.equal(retrieved.length, 1);
  assert.equal(retrieved[0].id, 'wk_1');

  const exported = await exportWebKnowledgeJson();
  await clearWebKnowledgeForTests();
  assert.equal((await getAllWebKnowledge()).length, 0);

  const imported = await importWebKnowledgeJson(exported);
  assert.equal(imported.addedCount, 2);
  assert.equal(imported.totalCount, 2);

  // Extract lessons from pasted Gemini Pro response (0 API)
  const pasted = extractLessonsFromPastedGeminiText(
    '1. Прогресивното натоварване с 1–2 RIR дава най-добро съотношение стимул/умора.\n2. Осигури 1.8–2.2 г протеин на кг телесно тегло дневно.',
    'sport',
  );
  assert.ok(pasted.length >= 2);
  assert.equal(pasted[0].sourceName, 'GeminiMentor');
});

test('Part 5: Knowledge confidence scoring and single-call Gemini Mentor JSON parsing/stripping', () => {
  const lowConf = evaluateKnowledgeConfidence(
    'Как влияе цитрулин малат върху азотния оксид преди тренировка?',
    [],
    [],
  );
  assert.ok(lowConf.score < 60);
  assert.equal(lowConf.isUnsure, true);

  const strongRules: LocalBrainRule[] = [
    {
      id: 'r1',
      text: 'Цитрулин малат 6г преди тренировка повишава напомпването и азотния оксид',
      category: 'biometrics',
      domain: 'health',
      source: 'gemini_mentor',
      weight: 3.5,
      hits: 4,
      verified: true,
      keywords: ['цитрулин', 'малат', 'азотния', 'оксид', 'тренировка'],
      updatedAt: '2026-04-01T00:00:00Z',
    },
  ];
  const strongWeb: WebKnowledgeItem[] = [
    {
      id: 'w1',
      topic: 'citrulline nitric oxide',
      title: 'Citrulline malate and nitric oxide vasodilation',
      summary: 'Improves nitric oxide bioavailability and blood flow.',
      domain: 'health',
      sourceName: 'OpenAlex',
      url: 'https://openalex.org/W999',
      keywords: ['цитрулин', 'малат', 'азотния', 'оксид', 'citrulline'],
      learnedAt: '2026-04-01T00:00:00Z',
    },
    {
      id: 'w2',
      topic: 'citrulline supplementation',
      title: 'L-Citrulline supplementation review',
      summary: 'Meta-analysis confirms endothelial support.',
      domain: 'health',
      sourceName: 'EuropePMC',
      url: 'https://europepmc.org/W998',
      keywords: ['цитрулин', 'малат', 'азотния', 'оксид'],
      learnedAt: '2026-04-02T00:00:00Z',
    },
  ];
  const highConf = evaluateKnowledgeConfidence(
    'Как влияе цитрулин малат върху азотния оксид преди тренировка?',
    strongRules,
    strongWeb,
  );
  assert.ok(highConf.score >= 60);
  assert.equal(highConf.isUnsure, false);

  // Valid Mentor block (both object {lessons: [...]} and array [...]) is stripped & parsed
  const rawMentorReply = `Ето точния експертен отговор за цитрулин малат: 6–8 г 45 мин преди тренировка.
[[GEMINI_LEARNED_JSON]]
{"lessons":[{"title":"Цитрулин малат и NO","summary":"6–8 г цитрулин малат 45 мин преди тренировка подпомагат азотния оксид.","domain":"health","keywords":["цитрулин","азотен оксид"],"isPersonal":false}]}
[[/GEMINI_LEARNED_JSON]]`;
  const parsed = parseGeminiMentorResponse(rawMentorReply, 'health');
  assert.ok(!parsed.cleanAnswer.includes('GEMINI_LEARNED_JSON'));
  assert.ok(parsed.cleanAnswer.includes('6–8 г'));
  assert.equal(parsed.learnedLessons.length, 1);
  assert.equal(parsed.learnedLessons[0].title, 'Цитрулин малат и NO');

  // Malformed JSON block is still stripped safely without throwing
  const malformed = `Чист отговор.\n[[GEMINI_LEARNED_JSON]]{not valid json[[/GEMINI_LEARNED_JSON]]`;
  const parsedBad = parseGeminiMentorResponse(malformed, 'sport');
  assert.equal(parsedBad.cleanAnswer, 'Чист отговор.');
  assert.equal(parsedBad.learnedLessons.length, 0);
});

test('Part 6: Bot IQ calculation, tier progression, daily IQ history, and legacy database.json backward compatibility', () => {
  const emptyStats = computeWebKnowledgeStats([]);
  const baseline = calculateBotIQ([], emptyStats, DEFAULT_BRAIN_TELEMETRY);
  assert.equal(baseline.totalIq, 100);
  assert.equal(baseline.tier, 'Базов');

  const expertRules: LocalBrainRule[] = Array.from({ length: 18 }, (_, i) => ({
    id: `rule_${i}`,
    text: `Проверено правило ${i}`,
    category: 'training',
    domain: i % 3 === 0 ? 'sport' : i % 3 === 1 ? 'health' : 'sexology_love',
    source: i < 4 ? 'gemini_mentor' : 'feedback',
    weight: 3,
    hits: 2,
    verified: true,
    keywords: [`kw${i}`],
    updatedAt: '2026-04-01T00:00:00Z',
  }));

  const richStats = {
    total: 120,
    byDomain: { sport: 40, health: 40, sexology_love: 40 },
    bySource: { OpenAlex: 40, EuropePMC: 35, Wikipedia: 20, GeminiMentor: 25 },
    lastLearnedAt: '2026-04-01T10:00:00Z',
  };

  const upgraded = calculateBotIQ(expertRules, richStats, {
    thumbsUp: 24,
    thumbsDown: 2,
    visualAnalysesCount: 12,
    geminiConsultationsCount: 8,
  });
  assert.ok(upgraded.totalIq > baseline.totalIq + 40);
  assert.ok(
    upgraded.tier === 'Мастър' || upgraded.tier === 'Елитен Интелект',
  );

  const hist1 = recordDailyIqHistoryPoint(DEFAULT_BRAIN_TELEMETRY, 112, '2026-04-01');
  const hist2 = recordDailyIqHistoryPoint(hist1, 118, '2026-04-01'); // updates same day
  const hist3 = recordDailyIqHistoryPoint(hist2, 124, '2026-04-02');
  assert.equal(hist3.iqHistory?.length, 2);
  assert.equal(hist3.iqHistory?.[0].iq, 118);
  assert.equal(hist3.iqHistory?.[1].iq, 124);

  // Legacy database.json without any new fields parses cleanly with undefined optionals
  const legacyParsed = parseDiaryPayload(
    JSON.stringify({
      logs: [],
      dailyLogs: [],
    }),
  );
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.state.brainTelemetry, undefined);
    assert.equal(legacyParsed.state.mediaGallery, undefined);
    assert.equal(legacyParsed.state.webAutoLearnSettings, undefined);
  }

  // Enriched database.json preserves new optional fields
  const enrichedParsed = parseDiaryPayload(
    JSON.stringify({
      logs: [],
      dailyLogs: [],
      brainTelemetry: {
        thumbsUp: 5,
        thumbsDown: 1,
        visualAnalysesCount: 2,
        geminiConsultationsCount: 3,
        iqHistory: [{ date: '2026-04-01', iq: 114 }],
      },
      mediaGallery: [
        {
          id: 'mg_1',
          date: '2026-04-01',
          tag: 'Форма / Спорт',
          note: 'Сутрешна форма',
          imageId: 'img_1',
        },
      ],
      webAutoLearnSettings: {
        enabled: true,
        autoResearchInChat: true,
        autoAskGeminiWhenUnsure: true,
        backgroundIntervalHours: 2,
      },
    }),
  );
  assert.equal(enrichedParsed.ok, true);
  if (enrichedParsed.ok) {
    assert.equal(enrichedParsed.state.brainTelemetry?.thumbsUp, 5);
    assert.equal(enrichedParsed.state.mediaGallery?.length, 1);
    assert.equal(enrichedParsed.state.webAutoLearnSettings?.enabled, true);
    assert.equal(enrichedParsed.state.webAutoLearnSettings?.autoAskGeminiWhenUnsure, true);
  }
});
