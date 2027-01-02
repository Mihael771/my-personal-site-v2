import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  AutoProteinConfig,
  DailyBiometricLog,
  DiaryState,
  HevyWorkout,
  IllnessEpisode,
} from '../types/fitness';
import {
  applyAutoProteinRollover,
  createDefaultAutoProteinConfig,
  formatAutoProteinSummaryBg,
  sanitizeAutoProteinConfig,
} from './autoProteinEngine';
import { mergeUnifiedDailyLog } from './dailyLogs';
import { parseDiaryPayload } from './fitnessMath';

function makeBaseState(overrides?: Partial<DiaryState>): DiaryState {
  return {
    profile: { name: 'Тест', heightCm: 180, weightKg: 80 },
    themeAccent: 'blue',
    logs: {},
    goals: [],
    dailyLogs: [],
    hevyWorkouts: [],
    illnessEpisodes: [],
    ...overrides,
  };
}

function makeHevyWorkout(date: string, id = `w-${date}`): HevyWorkout {
  return {
    id,
    title: 'Upper Body',
    startTime: `${date}T18:00:00Z`,
    endTime: `${date}T19:00:00Z`,
    date,
    totalVolumeKg: 8000,
    maxWeightKg: 100,
    totalSets: 16,
    exercises: [],
    importedAt: `${date}T19:05:00Z`,
  };
}

test('parseDiaryPayload loads legacy database.json cleanly without autoProteinConfig and round-trips new config', () => {
  const legacyRaw = JSON.stringify({
    profile: { name: 'Георги', heightCm: 182, weightKg: 81 },
    themeAccent: 'blue',
    logs: {},
    goals: [],
    dailyLogs: [{ date: '2026-11-18', proteinGrams: 155, completedHabits: [] }],
  });

  const legacyRes = parseDiaryPayload(legacyRaw);
  assert.equal(legacyRes.ok, true);
  if (!legacyRes.ok) return;
  assert.equal(legacyRes.state.autoProteinConfig, undefined);
  assert.equal(legacyRes.state.dailyLogs?.[0]?.proteinGrams, 155);
  assert.equal(legacyRes.state.dailyLogs?.[0]?.proteinAutoFilled, undefined);

  const modernRaw = JSON.stringify({
    profile: { name: 'Георги', heightCm: 182, weightKg: 81 },
    themeAccent: 'blue',
    logs: {},
    goals: [],
    dailyLogs: [
      {
        date: '2026-11-18',
        proteinGrams: 160,
        proteinAutoFilled: true,
        completedHabits: [],
      },
      {
        date: '2026-11-17',
        proteinAutoSkipped: true,
        completedHabits: [],
      },
    ],
    autoProteinConfig: {
      enabled: true,
      defaultProteinGrams: 160,
      useSplitForWorkoutDays: true,
      workoutDayProteinGrams: 175,
      restDayProteinGrams: 150,
      applyTrigger: 'after_hour',
      applyAfterHour: 20,
      pauseOnActiveIllness: true,
      enabledSinceDate: '2026-11-15',
    },
  });

  const modernRes = parseDiaryPayload(modernRaw);
  assert.equal(modernRes.ok, true);
  if (!modernRes.ok) return;
  assert.equal(modernRes.state.autoProteinConfig?.enabled, true);
  assert.equal(modernRes.state.autoProteinConfig?.defaultProteinGrams, 160);
  assert.equal(modernRes.state.autoProteinConfig?.useSplitForWorkoutDays, true);
  assert.equal(modernRes.state.autoProteinConfig?.workoutDayProteinGrams, 175);
  assert.equal(modernRes.state.autoProteinConfig?.restDayProteinGrams, 150);
  assert.equal(modernRes.state.autoProteinConfig?.applyTrigger, 'after_hour');
  assert.equal(modernRes.state.autoProteinConfig?.applyAfterHour, 20);
  assert.equal(modernRes.state.autoProteinConfig?.pauseOnActiveIllness, true);
  assert.equal(modernRes.state.autoProteinConfig?.enabledSinceDate, '2026-11-15');
  assert.equal(modernRes.state.dailyLogs?.[0]?.proteinAutoFilled, true);
  assert.equal(modernRes.state.dailyLogs?.[1]?.proteinAutoSkipped, true);
});

test('sanitizeAutoProteinConfig clamps invalid inputs safely', () => {
  assert.equal(sanitizeAutoProteinConfig(null), undefined);
  assert.equal(sanitizeAutoProteinConfig([]), undefined);

  const sanitized = sanitizeAutoProteinConfig({
    enabled: true,
    defaultProteinGrams: 9999,
    applyTrigger: 'invalid_trigger' as AutoProteinConfig['applyTrigger'],
    applyAfterHour: 99,
    enabledSinceDate: 'not-a-date',
  });
  assert.ok(sanitized);
  assert.equal(sanitized.defaultProteinGrams, 160);
  assert.equal(sanitized.applyTrigger, 'immediately_today');
  assert.equal(sanitized.applyAfterHour, 20);
  assert.equal(sanitized.enabledSinceDate, undefined);
});

test('applyAutoProteinRollover does nothing when disabled', () => {
  const state = makeBaseState({
    autoProteinConfig: createDefaultAutoProteinConfig(160),
  });
  const res = applyAutoProteinRollover(state, '2026-11-20', { currentHour: 22 });
  assert.equal(res.changed, false);
  assert.equal(res.filledDates.length, 0);
  assert.equal(res.state.dailyLogs?.length, 0);
});

test('immediately_today fills today and missed days since enabledSinceDate without overwriting manual entries or skipped days', () => {
  const state = makeBaseState({
    dailyLogs: [
      { date: '2026-11-19', weightKg: 80.2, completedHabits: ['Креатин'] }, // missing protein -> fill
      { date: '2026-11-18', proteinGrams: 195, completedHabits: [] }, // manual -> keep!
      { date: '2026-11-17', proteinGrams: 0, completedHabits: [] }, // manual 0 -> keep!
      { date: '2026-11-16', proteinAutoSkipped: true, completedHabits: [] }, // skipped -> keep empty!
    ],
    autoProteinConfig: {
      enabled: true,
      defaultProteinGrams: 160,
      applyTrigger: 'immediately_today',
      enabledSinceDate: '2026-11-16',
    },
  });

  const res = applyAutoProteinRollover(state, '2026-11-20', { currentHour: 9 });
  assert.equal(res.changed, true);
  assert.deepEqual(res.filledDates, ['2026-11-19', '2026-11-20']);

  const byDate = new Map((res.state.dailyLogs ?? []).map((l) => [l.date, l]));
  assert.equal(byDate.get('2026-11-20')?.proteinGrams, 160);
  assert.equal(byDate.get('2026-11-20')?.proteinAutoFilled, true);

  // Preserves other fields on 2026-11-19
  assert.equal(byDate.get('2026-11-19')?.proteinGrams, 160);
  assert.equal(byDate.get('2026-11-19')?.proteinAutoFilled, true);
  assert.equal(byDate.get('2026-11-19')?.weightKg, 80.2);
  assert.deepEqual(byDate.get('2026-11-19')?.completedHabits, ['Креатин']);

  // Manual entries untouched
  assert.equal(byDate.get('2026-11-18')?.proteinGrams, 195);
  assert.equal(byDate.get('2026-11-18')?.proteinAutoFilled, undefined);
  assert.equal(byDate.get('2026-11-17')?.proteinGrams, 0);

  // Explicitly skipped day untouched
  assert.equal(byDate.get('2026-11-16')?.proteinGrams, undefined);
  assert.equal(byDate.get('2026-11-16')?.proteinAutoSkipped, true);
});

test('after_hour fills yesterday immediately, waits for target hour on today, and fills today at/after target hour', () => {
  const base = makeBaseState({
    autoProteinConfig: {
      enabled: true,
      defaultProteinGrams: 155,
      applyTrigger: 'after_hour',
      applyAfterHour: 20,
      enabledSinceDate: '2026-11-19',
    },
  });

  const afternoon = applyAutoProteinRollover(base, '2026-11-20', { currentHour: 14 });
  assert.equal(afternoon.changed, true);
  assert.deepEqual(afternoon.filledDates, ['2026-11-19']);
  assert.equal(
    afternoon.state.dailyLogs?.find((l) => l.date === '2026-11-20'),
    undefined,
  );

  const evening = applyAutoProteinRollover(afternoon.state, '2026-11-20', {
    currentHour: 20,
  });
  assert.equal(evening.changed, true);
  assert.deepEqual(evening.filledDates, ['2026-11-20']);
  assert.equal(
    evening.state.dailyLogs?.find((l) => l.date === '2026-11-20')?.proteinGrams,
    155,
  );
});

test('missed_days_only fills missed past days and never fills today', () => {
  const base = makeBaseState({
    autoProteinConfig: {
      enabled: true,
      defaultProteinGrams: 150,
      applyTrigger: 'missed_days_only',
      enabledSinceDate: '2026-11-18',
    },
  });

  const res = applyAutoProteinRollover(base, '2026-11-20', { currentHour: 23 });
  assert.equal(res.changed, true);
  assert.deepEqual(res.filledDates, ['2026-11-18', '2026-11-19']);
  assert.equal(res.state.dailyLogs?.find((l) => l.date === '2026-11-20'), undefined);
});

test('useSplitForWorkoutDays applies workout vs rest protein and refreshes auto-filled days when workout is added later', () => {
  const base = makeBaseState({
    hevyWorkouts: [makeHevyWorkout('2026-11-19')],
    logs: {
      '2026-11-18': {
        date: '2026-11-18',
        sleepHours: 7.5,
        trained: true,
        muscles: ['chest'],
      },
    },
    autoProteinConfig: {
      enabled: true,
      defaultProteinGrams: 160,
      useSplitForWorkoutDays: true,
      workoutDayProteinGrams: 175,
      restDayProteinGrams: 145,
      applyTrigger: 'immediately_today',
      enabledSinceDate: '2026-11-18',
    },
  });

  const firstPass = applyAutoProteinRollover(base, '2026-11-20', { currentHour: 10 });
  const byDate1 = new Map((firstPass.state.dailyLogs ?? []).map((l) => [l.date, l]));
  assert.equal(byDate1.get('2026-11-18')?.proteinGrams, 175); // legacy trained
  assert.equal(byDate1.get('2026-11-19')?.proteinGrams, 175); // Hevy workout
  assert.equal(byDate1.get('2026-11-20')?.proteinGrams, 145); // rest day so far

  // Later on 2026-11-20, user imports a Hevy workout -> auto-filled 145g upgrades to 175g
  const afterWorkoutImport: DiaryState = {
    ...firstPass.state,
    hevyWorkouts: [
      ...(firstPass.state.hevyWorkouts ?? []),
      makeHevyWorkout('2026-11-20'),
    ],
  };
  const secondPass = applyAutoProteinRollover(afterWorkoutImport, '2026-11-20', {
    currentHour: 19,
  });
  assert.equal(secondPass.changed, true);
  assert.deepEqual(secondPass.updatedDates, ['2026-11-20']);
  assert.equal(
    secondPass.state.dailyLogs?.find((l) => l.date === '2026-11-20')?.proteinGrams,
    175,
  );
});

test('pauseOnActiveIllness skips days covered by active illness episode or fever >= 37.5C', () => {
  const illness: IllnessEpisode = {
    id: 'ill-1',
    startDate: '2026-11-18',
    endDate: '2026-11-19',
    status: 'resolved',
    primaryClassification: 'illness',
    symptoms: ['температура'],
    dailyCheckins: [],
    estimatedRecoveryDays: 3,
  };

  const base = makeBaseState({
    illnessEpisodes: [illness],
    dailyLogs: [
      { date: '2026-11-20', bodyTempC: 37.8, completedHabits: [] }, // fever today
    ],
    autoProteinConfig: {
      enabled: true,
      defaultProteinGrams: 160,
      applyTrigger: 'immediately_today',
      pauseOnActiveIllness: true,
      enabledSinceDate: '2026-11-17',
    },
  });

  const res = applyAutoProteinRollover(base, '2026-11-20', { currentHour: 12 });
  assert.equal(res.changed, true);
  assert.deepEqual(res.filledDates, ['2026-11-17']);
  assert.equal(
    res.state.dailyLogs?.find((l) => l.date === '2026-11-18')?.proteinGrams,
    undefined,
  );
  assert.equal(
    res.state.dailyLogs?.find((l) => l.date === '2026-11-19')?.proteinGrams,
    undefined,
  );
  assert.equal(
    res.state.dailyLogs?.find((l) => l.date === '2026-11-20')?.proteinGrams,
    undefined,
  );
});

test('mergeUnifiedDailyLog preserves proteinAutoFilled on unrelated edits, clears it on manual edit, and sets proteinAutoSkipped on clear', () => {
  const initialEntry: DailyBiometricLog = {
    date: '2026-11-20',
    proteinGrams: 160,
    proteinAutoFilled: true,
    completedHabits: [],
  };

  // Unrelated edit (weightKg only) keeps proteinAutoFilled: true
  const afterWeight = mergeUnifiedDailyLog(
    initialEntry,
    {
      date: '2026-11-20',
      weightKg: 80.5,
      proteinGrams: 160,
      proteinAutoFilled: true,
      completedHabits: [],
    },
    new Set(),
  );
  assert.equal(afterWeight.proteinGrams, 160);
  assert.equal(afterWeight.proteinAutoFilled, true);
  assert.equal(afterWeight.weightKg, 80.5);

  // Manual edit of proteinGrams clears proteinAutoFilled
  const afterManualProtein = mergeUnifiedDailyLog(
    afterWeight,
    {
      date: '2026-11-20',
      proteinGrams: 185,
      proteinAutoFilled: false,
      completedHabits: [],
    },
    new Set(),
  );
  assert.equal(afterManualProtein.proteinGrams, 185);
  assert.equal(afterManualProtein.proteinAutoFilled, undefined);
  assert.equal(afterManualProtein.proteinAutoSkipped, undefined);

  // Clearing an auto-filled protein marks proteinAutoSkipped: true so rollover won't re-fill it
  const afterClearAuto = mergeUnifiedDailyLog(
    initialEntry,
    { date: '2026-11-20', completedHabits: [] },
    new Set(['proteinGrams']),
  );
  assert.equal(afterClearAuto.proteinGrams, undefined);
  assert.equal(afterClearAuto.proteinAutoFilled, undefined);
  assert.equal(afterClearAuto.proteinAutoSkipped, true);
});

test('formatAutoProteinSummaryBg produces clear Bulgarian summary text', () => {
  assert.equal(formatAutoProteinSummaryBg(undefined), 'Изключено');
  assert.equal(
    formatAutoProteinSummaryBg({
      enabled: true,
      defaultProteinGrams: 160,
      applyTrigger: 'immediately_today',
    }),
    '160 г/ден · веднага за днес',
  );
  assert.equal(
    formatAutoProteinSummaryBg({
      enabled: true,
      defaultProteinGrams: 160,
      useSplitForWorkoutDays: true,
      workoutDayProteinGrams: 175,
      restDayProteinGrams: 145,
      applyTrigger: 'after_hour',
      applyAfterHour: 20,
    }),
    '175 г трен. / 145 г поч. · след 20:00 ч.',
  );
});
