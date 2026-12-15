import assert from 'node:assert/strict';
import test from 'node:test';
import type { DailyBiometricLog, HevyWorkout } from '../types/fitness';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';
import { buildExternalGeminiPacket } from './liveAiCoach';
import {
  applyLocalFeedback,
  discoverStatisticalRulesLocally,
  learnFromChatMessageLocally,
  retrieveRelevantLocalMemory,
} from './localBrain';

test('learnFromChatMessageLocally extracts Bulgarian/English preferences and reinforces similar rules (0 API)', () => {
  const first = learnFromChatMessageLocally(
    'Запомни: искам да ми отговаряш по-кратко и без клишета.',
    [],
    'training',
  );
  assert.ok(first.learnedRule, 'Should extract a rule');
  assert.equal(first.reinforced, false);
  assert.equal(first.learnedRule?.source, 'chat_local');
  assert.equal(first.learnedRule?.category, 'style');
  assert.equal(first.nextRules.length, 1);
  const initialWeight = first.learnedRule!.weight;

  // Reinforce similar preference
  const second = learnFromChatMessageLocally(
    'Искам да ми отговаряш по-кратко и без клишета.',
    first.nextRules,
    'training',
  );
  assert.equal(second.reinforced, true);
  assert.equal(second.nextRules.length, 1);
  assert.ok(second.nextRules[0].weight > initialWeight);
  assert.equal(second.nextRules[0].hits, 2);
});

test('discoverStatisticalRulesLocally finds caffeine, sleep-tonnage, and codex correlations with >= 7 logs', () => {
  const logs: DailyBiometricLog[] = [
    { date: '2026-12-01', sleepHours: 7.8, hrv: 72, lastCaffeineTime: '11:00', codexFollowed: true, completedHabits: [] },
    { date: '2026-12-02', sleepHours: 8.0, hrv: 75, lastCaffeineTime: '12:00', codexFollowed: true, completedHabits: [] },
    { date: '2026-12-03', sleepHours: 7.7, hrv: 73, lastCaffeineTime: '17:30', codexFollowed: false, completedHabits: [] },
    { date: '2026-12-04', sleepHours: 5.9, hrv: 54, lastCaffeineTime: '18:00', codexFollowed: false, completedHabits: [] },
    { date: '2026-12-05', sleepHours: 6.0, hrv: 52, lastCaffeineTime: '11:30', codexFollowed: true, completedHabits: [] },
    { date: '2026-12-06', sleepHours: 7.9, hrv: 74, lastCaffeineTime: '11:00', codexFollowed: true, completedHabits: [] },
    { date: '2026-12-07', sleepHours: 6.1, hrv: 56, lastCaffeineTime: '17:00', codexFollowed: false, completedHabits: [] },
    { date: '2026-12-08', sleepHours: 6.0, hrv: 53, lastCaffeineTime: '11:00', codexFollowed: true, completedHabits: [] },
  ];

  const workouts: HevyWorkout[] = [
    { id: 'w1', title: 'Upper A', startTime: '2026-12-01T10:00:00Z', date: '2026-12-01', exercises: [], totalVolumeKg: 6200, maxWeightKg: 100, totalSets: 16, importedAt: '2026-12-01T12:00:00Z' },
    { id: 'w2', title: 'Lower A', startTime: '2026-12-02T10:00:00Z', date: '2026-12-02', exercises: [], totalVolumeKg: 6800, maxWeightKg: 130, totalSets: 18, importedAt: '2026-12-02T12:00:00Z' },
    { id: 'w3', title: 'Upper B', startTime: '2026-12-04T10:00:00Z', date: '2026-12-04', exercises: [], totalVolumeKg: 4100, maxWeightKg: 90, totalSets: 12, importedAt: '2026-12-04T12:00:00Z' },
    { id: 'w4', title: 'Lower B', startTime: '2026-12-05T10:00:00Z', date: '2026-12-05', exercises: [], totalVolumeKg: 4300, maxWeightKg: 110, totalSets: 12, importedAt: '2026-12-05T12:00:00Z' },
  ];

  const res = discoverStatisticalRulesLocally(logs, workouts, []);
  assert.ok(res.discoveredCount >= 3, `Expected >=3 statistical rules, got ${res.discoveredCount}`);
  assert.ok(res.discoveredRules.every((r) => r.source === 'stats_auto'));
});

test('applyLocalFeedback adjusts weights and adds feedback note, and retrieveRelevantLocalMemory injects into 0-API Gemini packet', () => {
  const learned = learnFromChatMessageLocally(
    'Запомни: при мен работи тежък клек само след 8 часа сън.',
    [],
    'training',
  );
  const ruleId = learned.nextRules[0].id;
  const beforeWeight = learned.nextRules[0].weight;

  const fb = applyLocalFeedback(
    'Препоръка за тренировка с клек и сън.',
    'down',
    'Не предлагай тежък клек при HRV под 55',
    learned.nextRules,
    { usedRuleIds: [ruleId], activeMode: 'training' },
  );

  assert.equal(fb.adjustedCount, 1);
  assert.ok(fb.addedRule, 'Should save feedback note as high-priority rule');
  const originalAdjusted = fb.nextRules.find((r) => r.id === ruleId)!;
  assert.ok(originalAdjusted.weight < beforeWeight);
  assert.ok(fb.addedRule!.weight >= 8);

  const retrieved = retrieveRelevantLocalMemory('Да правя ли клек днес при нисък HRV?', fb.nextRules, 6, 'training');
  assert.ok(retrieved.length >= 1);

  const packet = buildExternalGeminiPacket({
    type: 'coach',
    mode: 'update',
    dailyLogs: [],
    hevyWorkouts: [],
    userDraftText: 'Да правя ли клек днес при нисък HRV?',
    localBrainRules: fb.nextRules,
    coachMode: 'training',
  });
  assert.match(packet, /НАУЧЕНИ ЛИЧНИ ПРАВИЛА/);
  assert.match(packet, /Не предлагай тежък клек при HRV под 55/);
});

test('parseDiaryPayload stays backward-compatible and preserves localBrainRules', () => {
  const legacy = createInitialDiaryState();
  const parsedLegacy = parseDiaryPayload(JSON.stringify(legacy));
  assert.equal(parsedLegacy.ok, true);
  if (parsedLegacy.ok) {
    assert.equal(parsedLegacy.state.localBrainRules, undefined);
  }

  const withBrain = {
    ...legacy,
    localBrainRules: [
      {
        id: 'rule_1',
        text: 'Отговаряй кратко и с числа.',
        keywords: ['кратко', 'числа'],
        category: 'style' as const,
        weight: 8,
        hits: 3,
        updatedAt: '2026-12-15T10:00:00.000Z',
        source: 'manual' as const,
      },
    ],
  };
  const parsedWithBrain = parseDiaryPayload(JSON.stringify(withBrain));
  assert.equal(parsedWithBrain.ok, true);
  if (parsedWithBrain.ok) {
    assert.equal(parsedWithBrain.state.localBrainRules?.length, 1);
    assert.equal(parsedWithBrain.state.localBrainRules?.[0].weight, 8);
  }
});
