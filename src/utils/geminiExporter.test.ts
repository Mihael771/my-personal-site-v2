import assert from 'node:assert/strict';
import test from 'node:test';
import type { DiaryState } from '../types/fitness';
import { createInitialDiaryState } from './fitnessMath';
import { buildGeminiExportPayload } from './geminiExporter';

function createSampleDiaryState(): DiaryState {
  const base = createInitialDiaryState();
  return {
    ...base,
    profile: { name: 'Иван', heightCm: 182, weightKg: 82 },
    geminiApiKey: 'AIzaSySUPER_SECRET_KEY_DO_NOT_LEAK',
    userSettings: {
      goal: 'hypertrophy',
      geminiApiKey: 'AIzaSySUPER_SECRET_KEY_DO_NOT_LEAK',
      intervalsApiKey: 'INTERVALS_SECRET_TOKEN',
    },
    dailyLogs: [
      { date: '2026-06-01', sleepHours: 6.5, hrv: 58, restingHr: 54, steps: 8000, completedHabits: [] },
      { date: '2026-06-10', sleepHours: 7.4, hrv: 64, restingHr: 51, steps: 10500, completedHabits: [] },
      { date: '2026-06-13', sleepHours: 7.8, hrv: 69, restingHr: 50, steps: 11200, completedHabits: [] },
      { date: '2026-06-14', sleepHours: 8.1, hrv: 73, restingHr: 49, steps: 12100, completedHabits: [] },
      { date: '2026-06-15', sleepHours: 7.6, hrv: 70, restingHr: 50, steps: 9800, completedHabits: [] },
    ],
    hevyWorkouts: [
      {
        id: 'w_old',
        title: 'Old Legs',
        startTime: '2026-06-01T10:00:00Z',
        date: '2026-06-01',
        exercises: [],
        totalVolumeKg: 5000,
        maxWeightKg: 120,
        totalSets: 16,
        importedAt: '2026-06-01T12:00:00Z',
      },
      {
        id: 'w_recent',
        title: 'Upper Power',
        startTime: '2026-06-14T10:00:00Z',
        date: '2026-06-14',
        exercises: [
          {
            title: 'Bench Press',
            sets: [{ setIndex: 1, weightKg: 100, reps: 5 }],
            totalVolumeKg: 500,
            maxWeightKg: 100,
          },
        ],
        totalVolumeKg: 4100,
        maxWeightKg: 100,
        totalSets: 15,
        importedAt: '2026-06-14T12:00:00Z',
      },
    ],
  };
}

test('buildGeminiExportPayload filters accurately for 1, 2, 3, 7, 14 days and full database', () => {
  const state = createSampleDiaryState();

  const d1 = buildGeminiExportPayload(state, '1', 'markdown', '2026-06-15');
  assert.equal(d1.stats.dailyLogsCount, 1);
  assert.equal(d1.stats.workoutsCount, 0);
  assert.match(d1.content, /2026-06-15/);
  assert.ok(!d1.content.includes('2026-06-14'));

  const d2 = buildGeminiExportPayload(state, '2', 'markdown', '2026-06-15');
  assert.equal(d2.stats.dailyLogsCount, 2);
  assert.equal(d2.stats.workoutsCount, 1);
  assert.match(d2.content, /Upper Power/);

  const d3 = buildGeminiExportPayload(state, '3', 'markdown', '2026-06-15');
  assert.equal(d3.stats.dailyLogsCount, 3);

  const d7 = buildGeminiExportPayload(state, '7', 'markdown', '2026-06-15');
  assert.equal(d7.stats.dailyLogsCount, 4);
  assert.ok(!d7.content.includes('Old Legs'));

  const d14 = buildGeminiExportPayload(state, '14', 'markdown', '2026-06-15');
  assert.equal(d14.stats.dailyLogsCount, 4); // 2026-06-02..2026-06-15

  const all = buildGeminiExportPayload(state, 'all', 'json', '2026-06-15');
  assert.equal(all.stats.dailyLogsCount, 5);
  assert.equal(all.stats.workoutsCount, 2);
  assert.ok(all.filename.endsWith('.json'));
  const parsed = JSON.parse(all.content);
  assert.equal(parsed.dailyLogs.length, 5);
  assert.equal(parsed.hevyWorkouts.length, 2);
});

test('buildGeminiExportPayload NEVER leaks API keys in markdown or json exports', () => {
  const state = createSampleDiaryState();

  for (const format of ['markdown', 'json'] as const) {
    const payload = buildGeminiExportPayload(state, 'all', format, '2026-06-15');
    assert.ok(!payload.content.includes('AIzaSySUPER_SECRET_KEY_DO_NOT_LEAK'));
    assert.ok(!payload.content.includes('INTERVALS_SECRET_TOKEN'));
    assert.ok(!payload.content.includes('HEVY_SECRET_TOKEN'));
  }
});
