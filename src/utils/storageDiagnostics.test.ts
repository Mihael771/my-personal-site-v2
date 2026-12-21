import assert from 'node:assert/strict';
import test from 'node:test';
import type { DiaryState, LocalBrainRule, WebKnowledgeItem } from '../types/fitness';
import {
  clearWebKnowledgeForTests,
  getAllWebKnowledge,
  recordWebKnowledgeUsage,
  saveWebKnowledgeItems,
  togglePinWebKnowledgeItem,
} from './imageVault';
import { parseDiaryPayload } from './fitnessMath';
import { recordLocalBrainRulesUsage, retrieveRelevantRules } from './localBrain';
import { extractKeyTakeaways, retrieveWebKnowledge } from './freeWebResearcher';
import { parseGeminiMentorResponse } from './liveAiCoach';
import {
  computeStorageDiagnostics,
  estimateLoadPerformance,
  evaluatePruneCandidates,
  executeBrainPrune,
  getDaysUntilNextPrune,
  shouldRunScheduledAutoPrune,
} from './storageDiagnostics';

function makeStudy(
  id: string,
  overrides: Partial<WebKnowledgeItem> = {},
): WebKnowledgeItem {
  return {
    id,
    topic: 'hypertrophy volume',
    domain: 'sport',
    title: `Study ${id}: Resistance Training Volume and Hypertrophy`,
    summary:
      `[${id}] Higher weekly training volume up to 16 sets per muscle group increases muscle hypertrophy by 18% over 12 weeks.`,
    sourceName: 'OpenAlex',
    url: `https://openalex.org/W_${id}`,
    keywords: ['hypertrophy', 'volume', 'resistance', 'training'],
    learnedAt: '2026-01-01T10:00:00.000Z',
    citations: 10,
    ...overrides,
  };
}

test('Backward compatibility: legacy database.json & legacy WebKnowledgeItem/LocalBrainRule load cleanly', async () => {
  const legacyPayload = JSON.stringify({
    logs: [],
    dailyLogs: [],
    localBrainRules: [
      {
        id: 'r1',
        category: 'training',
        domain: 'sport',
        text: 'Тежкият лег върви по-добре след 8 часа сън.',
        source: 'manual',
        weight: 2,
        hits: 3,
        verified: false,
        keywords: ['лег', 'сън'],
        updatedAt: '2026-10-01T08:00:00.000Z',
      },
    ],
  });

  const parsed = parseDiaryPayload(legacyPayload);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.state.brainRetentionSettings, undefined);
    assert.equal(parsed.state.localBrainRules?.length, 1);
    assert.equal(parsed.state.localBrainRules?.[0].usedCount, undefined);
    assert.equal(parsed.state.localBrainRules?.[0].lastUsedAt, undefined);
  }

  await clearWebKnowledgeForTests();
  // Legacy item without detailedNotes, keyTakeaways, usedCount, lastUsedAt, pinned
  const legacyStudy: WebKnowledgeItem = {
    id: 'legacy-1',
    topic: 'deep sleep',
    domain: 'health',
    title: 'Deep Sleep Recovery Study',
    summary: 'Slow wave sleep supports growth hormone release.',
    sourceName: 'EuropePMC',
    url: 'https://europepmc.org/legacy-1',
    keywords: ['sleep', 'recovery'],
    learnedAt: '2026-01-10T10:00:00.000Z',
  };
  await saveWebKnowledgeItems([legacyStudy]);
  const loaded = await getAllWebKnowledge();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].usedCount, undefined);
  assert.equal(loaded[0].pinned, undefined);

  // Record usage and pin toggle on legacy record
  await recordWebKnowledgeUsage(['legacy-1']);
  await togglePinWebKnowledgeItem('legacy-1');
  const updated = await getAllWebKnowledge();
  assert.equal(updated[0].usedCount, 1);
  assert.ok(typeof updated[0].lastUsedAt === 'string' && updated[0].lastUsedAt.length > 10);
  assert.equal(updated[0].pinned, true);
});

test('Storage diagnostics: exact byte measurement and load-time health thresholds', async () => {
  const mockDb: Partial<DiaryState> = {
    dailyLogs: Array.from({ length: 10 }, (_, idx) => ({
      date: `2026-10-${String(idx + 1).padStart(2, '0')}`,
      sleepHours: 7.5,
      hrv: 68,
      restingHr: 52,
      sleepQuality: 4,
      completedHabits: [],
    })),
    hevyWorkouts: [],
  };

  const report = await computeStorageDiagnostics(mockDb, {
    actualStartupLoadMs: 180,
    vaultMetricsOverride: {
      webKnowledgeBytes: 256 * 1024,
      webKnowledgeCount: 120,
      imagesBytes: 1024 * 1024,
      imagesCount: 4,
    },
  });

  assert.ok(report.databaseJsonBytes > 100);
  assert.equal(report.webKnowledgeBytes, 256 * 1024);
  assert.equal(report.imagesBytes, 1024 * 1024);
  assert.equal(
    report.totalBrainBytes,
    report.databaseJsonBytes + report.webKnowledgeBytes + report.imagesBytes,
  );
  assert.equal(report.actualStartupLoadMs, 180);
  assert.equal(report.loadLevel, 'good');
  assert.match(report.sizeStatusText, /database\.json/);
  assert.match(report.loadStatusText, /180 ms/);

  const moderate = estimateLoadPerformance({
    databaseJsonBytes: 60 * 1024 * 1024,
    webKnowledgeBytes: 50 * 1024 * 1024,
    webKnowledgeCount: 2500,
    imagesBytes: 10 * 1024 * 1024,
    actualStartupLoadMs: null,
  });
  assert.equal(moderate.loadLevel, 'moderate');

  const heavy = estimateLoadPerformance({
    databaseJsonBytes: 180 * 1024 * 1024,
    webKnowledgeBytes: 100 * 1024 * 1024,
    webKnowledgeCount: 6000,
    imagesBytes: 50 * 1024 * 1024,
    actualStartupLoadMs: null,
  });
  assert.equal(heavy.loadLevel, 'heavy');
});

test('30-day pruning: skips <20 items, protects pinned, sorts least useful first, guarantees >=5%', async () => {
  const nowMs = Date.parse('2026-06-01T12:00:00.000Z');

  // 1. Fewer than 20 items -> skipped
  const smallLibrary = Array.from({ length: 19 }, (_, i) => makeStudy(`s-${i}`));
  const smallEval = evaluatePruneCandidates(smallLibrary, { minPrunePercent: 5 }, nowMs);
  assert.equal(smallEval.skippedTooSmall, true);
  assert.equal(smallEval.candidates.length, 0);

  // 2. 40 items: 5 pinned + 35 unpinned -> minTarget = ceil(35 * 0.05) = 2
  const items: WebKnowledgeItem[] = [];
  for (let i = 0; i < 5; i += 1) {
    items.push(
      makeStudy(`pinned-${i}`, {
        pinned: true,
        usedCount: 0,
        learnedAt: '2025-01-01T00:00:00.000Z',
        citations: 0,
      }),
    );
  }
  // 2 completely unused old studies with lowest citations -> must be picked first
  items.push(
    makeStudy('old-unused-low-cite', {
      usedCount: 0,
      learnedAt: '2025-02-01T00:00:00.000Z',
      citations: 1,
    }),
  );
  items.push(
    makeStudy('old-unused-mid-cite', {
      usedCount: 0,
      learnedAt: '2025-03-01T00:00:00.000Z',
      citations: 5,
    }),
  );
  // Remaining 33 recently used studies
  for (let i = 0; i < 33; i += 1) {
    items.push(
      makeStudy(`active-${i}`, {
        usedCount: 3 + i,
        lastUsedAt: '2026-05-28T10:00:00.000Z',
        learnedAt: '2026-04-01T10:00:00.000Z',
        citations: 50,
      }),
    );
  }

  const evaluation = evaluatePruneCandidates(
    items,
    { minPrunePercent: 5, unusedThresholdDays: 30 },
    nowMs,
  );
  assert.equal(evaluation.skippedTooSmall, false);
  assert.equal(evaluation.pinnedCount, 5);
  assert.equal(evaluation.minTargetCount, 2);
  assert.equal(evaluation.candidates.length, 2);
  assert.equal(evaluation.candidates[0].item.id, 'old-unused-low-cite');
  assert.equal(evaluation.candidates[1].item.id, 'old-unused-mid-cite');
  assert.ok(evaluation.candidates.every((c) => c.item.pinned !== true));

  // Execute prune against vault
  await clearWebKnowledgeForTests();
  await saveWebKnowledgeItems(items);
  const result = await executeBrainPrune(
    items,
    { autoPruneEnabled: true, pruneIntervalDays: 30, minPrunePercent: 5, unusedThresholdDays: 30 },
    nowMs,
  );
  assert.equal(result.removedCount, 2);
  assert.equal(result.remainingCount, 38);
  assert.equal(result.nextSettings.lastPruneDate, '2026-06-01');
  assert.equal(result.nextSettings.pruneHistory?.length, 1);

  const afterVault = await getAllWebKnowledge();
  assert.equal(afterVault.length, 38);
  assert.ok(afterVault.every((it) => it.id !== 'old-unused-low-cite'));
  assert.equal(
    shouldRunScheduledAutoPrune(result.nextSettings, '2026-06-15'),
    false,
  );
  assert.equal(
    shouldRunScheduledAutoPrune(result.nextSettings, '2026-07-02'),
    true,
  );
  assert.equal(getDaysUntilNextPrune(result.nextSettings, '2026-06-11'), 20);
});

test('Deep learning: takeaways extraction, 10 web / 12 rules retrieval, rule usage tracking & 5 Mentor lessons', async () => {
  const takeaways = extractKeyTakeaways(
    'Background text. Resistance training at 12-16 sets per week significantly increased hypertrophy by 22% compared to 6 sets. Protein intake of 1.8 g/kg improved lean mass retention. In conclusion, moderate-to-high weekly volume is recommended for experienced lifters.',
  );
  assert.ok(takeaways.length >= 2 && takeaways.length <= 5);

  const studies = Array.from({ length: 15 }, (_, i) =>
    makeStudy(`hypertrophy-${i}`, {
      usedCount: i === 0 ? 12 : 0,
      pinned: i === 1,
      citations: 5 + i,
    }),
  );
  const retrievedStudies = await retrieveWebKnowledge(
    'hypertrophy volume resistance training',
    'sport',
    undefined,
    studies,
  );
  assert.equal(retrievedStudies.length, 10);

  const rules: LocalBrainRule[] = Array.from({ length: 16 }, (_, i) => ({
    id: `rule-${i}`,
    category: 'training',
    domain: 'sport',
    text: `Тренировъчно правило ${i} за хипертрофия, тежък лег и възстановяване`,
    source: 'manual',
    weight: 2,
    hits: 2,
    verified: false,
    keywords: ['хипертрофия', 'тежък', 'лег', 'възстановяване'],
    updatedAt: '2026-05-01T10:00:00.000Z',
  }));
  const topRules = retrieveRelevantRules(
    'хипертрофия тежък лег възстановяване',
    'sport',
    rules,
  );
  assert.equal(topRules.length, 12);

  const bumped = recordLocalBrainRulesUsage(rules, ['rule-0', 'rule-1']);
  assert.equal(bumped.changed, true);
  assert.equal(bumped.nextRules.find((r) => r.id === 'rule-0')?.usedCount, 1);
  assert.ok(bumped.nextRules.find((r) => r.id === 'rule-0')?.lastUsedAt);
  assert.equal(bumped.nextRules.find((r) => r.id === 'rule-2')?.usedCount, undefined);

  const mentorJson = JSON.stringify({
    lessons: Array.from({ length: 6 }, (_, i) => ({
      title: `Lesson ${i + 1} on Sleep & Hypertrophy`,
      domain: 'health',
      summary: `Detailed actionable summary number ${i + 1} with protocol 8h sleep and 1.8 g/kg protein.`,
      detailedNotes: `Full mechanism and dosing notes for lesson ${i + 1}.`,
      keyTakeaways: ['Aim for 7.5-8.5h sleep', 'Keep caffeine before 14:00'],
      keywords: ['sleep', 'hypertrophy'],
    })),
  });
  const parsedMentor = parseGeminiMentorResponse(
    `Ето детайлния отговор.\n[[GEMINI_LEARNED_JSON]]\n${mentorJson}\n[[/GEMINI_LEARNED_JSON]]`,
    'health',
  );
  assert.equal(parsedMentor.cleanAnswer, 'Ето детайлния отговор.');
  assert.equal(parsedMentor.learnedLessons.length, 5);
  assert.ok(parsedMentor.learnedLessons[0].detailedNotes?.includes('Full mechanism'));
  assert.equal(parsedMentor.learnedLessons[0].keyTakeaways?.length, 2);
});
