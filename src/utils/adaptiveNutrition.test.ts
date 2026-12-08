import assert from 'node:assert/strict';
import test from 'node:test';
import type { DailyBiometricLog, HevyWorkout, UserProfile } from '../types/fitness';
import { computeAdaptiveNutritionPlan } from './adaptiveNutrition';
import {
  createInitialDiaryState,
  parseDiaryPayload,
  shiftDateKey,
} from './fitnessMath';

const PROFILE: UserProfile = {
  name: 'Тест',
  heightCm: 180,
  weightKg: 85,
};

function makeWorkout(id: string, date: string): HevyWorkout {
  return {
    id,
    title: 'Upper Strength',
    startTime: `${date}T10:00:00`,
    date,
    exercises: [
      {
        title: 'Bench Press (Barbell)',
        sets: [
          { setIndex: 0, setType: 'normal', weightKg: 90, reps: 8 },
          { setIndex: 1, setType: 'normal', weightKg: 90, reps: 8 },
        ],
        totalVolumeKg: 1440,
        maxWeightKg: 90,
      },
    ],
    totalVolumeKg: 1440,
    maxWeightKg: 90,
    totalSets: 2,
    importedAt: `${date}T12:00:00Z`,
  };
}

function make28DayWeightLogs(
  anchorDate: string,
  prev14Weight: number,
  curr14Weight: number,
  extra: Partial<DailyBiometricLog> = {},
): DailyBiometricLog[] {
  const logs: DailyBiometricLog[] = [];
  for (let offset = 27; offset >= 0; offset -= 1) {
    const date = shiftDateKey(anchorDate, -offset);
    const weightKg = offset >= 14 ? prev14Weight : curr14Weight;
    logs.push({
      date,
      weightKg,
      restingCalories: 1900,
      activeCalories: offset % 2 === 0 ? 700 : 420,
      steps: 9500,
      completedHabits: [],
      ...extra,
    });
  }
  return logs;
}

test('parseDiaryPayload persists nutritionGoal and targetProteinPerKg and sanitizes invalid inputs', () => {
  const base = createInitialDiaryState();
  const valid = parseDiaryPayload(
    JSON.stringify({
      ...base,
      userSettings: {
        goal: 'hypertrophy',
        nutritionGoal: 'lean_bulk',
        targetProteinPerKg: 2.2,
      },
    }),
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.state?.userSettings?.nutritionGoal, 'lean_bulk');
  assert.equal(valid.state?.userSettings?.targetProteinPerKg, 2.2);

  const clampedAndInvalid = parseDiaryPayload(
    JSON.stringify({
      ...base,
      userSettings: {
        goal: 'hypertrophy',
        nutritionGoal: 'unknown_mode',
        targetProteinPerKg: 4.5,
      },
    }),
  );
  assert.equal(clampedAndInvalid.ok, true);
  assert.equal(clampedAndInvalid.state?.userSettings?.nutritionGoal, undefined);
  assert.equal(clampedAndInvalid.state?.userSettings?.targetProteinPerKg, undefined);
});

test('computeAdaptiveNutritionPlan calculates separate Training Day and Rest Day macros with default 2.0 g/kg protein', () => {
  const todayKey = '2026-11-28';
  const yesterdayKey = shiftDateKey(todayKey, -1);
  // Stable weight (~85.0 kg across 28 days) -> on_track for recomp (0 kcal adjustment)
  const dailyLogs = make28DayWeightLogs(yesterdayKey, 85.0, 85.0);
  const hevyWorkouts: HevyWorkout[] = [
    makeWorkout('w1', shiftDateKey(yesterdayKey, -1)),
    makeWorkout('w2', shiftDateKey(yesterdayKey, -3)),
    makeWorkout('w3', shiftDateKey(yesterdayKey, -5)),
    makeWorkout('w4', shiftDateKey(yesterdayKey, -8)),
    makeWorkout('w5', shiftDateKey(yesterdayKey, -10)),
    makeWorkout('w6', shiftDateKey(yesterdayKey, -12)),
  ];

  const report = computeAdaptiveNutritionPlan({
    dailyLogs,
    hevyWorkouts,
    profile: PROFILE,
    todayKey,
  });

  assert.equal(report.hasWeightData, true);
  assert.equal(report.nutritionGoal, 'recomp');
  assert.equal(report.targetProteinPerKg, 2.0);
  assert.equal(report.latestWeightKg, 85.0);
  assert.equal(report.weightTrend.status, 'on_track');
  assert.equal(report.weightTrend.adjustmentKcal, 0);

  assert.ok(report.trainingDay);
  assert.ok(report.restDay);

  // Protein defaults to 2.0 g/kg * 85 kg = 170g on both days
  assert.equal(report.trainingDay.proteinGrams, 170);
  assert.equal(report.restDay.proteinGrams, 170);

  // Training day must have higher calories & carbs than Rest day
  assert.ok(report.trainingDay.caloriesKcal > report.restDay.caloriesKcal);
  assert.ok(report.trainingDay.carbsGrams > report.restDay.carbsGrams);
  // Reconciled calories match 4*P + 9*F + 4*C
  assert.equal(
    report.trainingDay.caloriesKcal,
    report.trainingDay.proteinGrams * 4 +
      report.trainingDay.fatGrams * 9 +
      report.trainingDay.carbsGrams * 4,
  );
  assert.equal(
    report.restDay.caloriesKcal,
    report.restDay.proteinGrams * 4 +
      report.restDay.fatGrams * 9 +
      report.restDay.carbsGrams * 4,
  );
});

test('computeAdaptiveNutritionPlan triggers -150 kcal and +150 kcal adjustments based on 14-day rolling weight trend', () => {
  const todayKey = '2026-11-28';
  const yesterdayKey = shiftDateKey(todayKey, -1);

  // 1) Cut goal with stalled weight (0.0 kg/week > maxWeeklyKg -0.2) -> adjust_down (-150 kcal)
  const stalledCutLogs = make28DayWeightLogs(yesterdayKey, 86.0, 86.0);
  const stalledCut = computeAdaptiveNutritionPlan({
    dailyLogs: stalledCutLogs,
    hevyWorkouts: [],
    profile: PROFILE,
    todayKey,
    nutritionGoal: 'cut',
    targetProteinPerKg: 2.2,
  });

  assert.equal(stalledCut.weightTrend.status, 'adjust_down');
  assert.equal(stalledCut.weightTrend.adjustmentKcal, -150);
  assert.equal(stalledCut.trainingDay?.adaptiveAdjustmentKcal, -150);
  assert.equal(stalledCut.restDay?.adaptiveAdjustmentKcal, -150);
  assert.equal(stalledCut.trainingDay?.proteinGrams, Math.round(86 * 2.2));

  // 2) Lean bulk goal with dropping weight (-0.5 kg/week < minWeeklyKg +0.1) -> adjust_up (+150 kcal)
  const droppingBulkLogs = make28DayWeightLogs(yesterdayKey, 86.0, 85.0);
  const droppingBulk = computeAdaptiveNutritionPlan({
    dailyLogs: droppingBulkLogs,
    hevyWorkouts: [],
    profile: PROFILE,
    todayKey,
    nutritionGoal: 'lean_bulk',
  });

  assert.equal(droppingBulk.weightTrend.status, 'adjust_up');
  assert.equal(droppingBulk.weightTrend.adjustmentKcal, 150);
  assert.equal(droppingBulk.trainingDay?.adaptiveAdjustmentKcal, 150);
  assert.equal(droppingBulk.restDay?.adaptiveAdjustmentKcal, 150);

  // 3) Recomp goal with rising weight (+0.5 kg/week > maxWeeklyKg +0.15) -> adjust_down (-150 kcal)
  const risingRecompLogs = make28DayWeightLogs(yesterdayKey, 84.0, 85.0);
  const risingRecomp = computeAdaptiveNutritionPlan({
    dailyLogs: risingRecompLogs,
    hevyWorkouts: [],
    profile: PROFILE,
    todayKey,
    nutritionGoal: 'recomp',
  });

  assert.equal(risingRecomp.weightTrend.status, 'adjust_down');
  assert.equal(risingRecomp.weightTrend.adjustmentKcal, -150);
});

test('computeAdaptiveNutritionPlan handles insufficient weight trend data gracefully', () => {
  const todayKey = '2026-11-28';
  const report = computeAdaptiveNutritionPlan({
    dailyLogs: [{ date: '2026-11-27', weightKg: 82.5, steps: 9000, completedHabits: [] }],
    hevyWorkouts: [],
    profile: PROFILE,
    todayKey,
    nutritionGoal: 'recomp',
  });

  assert.equal(report.hasWeightData, true);
  assert.equal(report.weightTrend.status, 'insufficient_data');
  assert.equal(report.weightTrend.adjustmentKcal, 0);
  assert.ok(report.trainingDay && report.restDay);
  assert.equal(report.trainingDay.proteinGrams, Math.round(82.5 * 2.0));
});
