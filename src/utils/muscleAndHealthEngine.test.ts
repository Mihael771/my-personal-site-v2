import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  DailyBiometricLog,
  DiaryState,
  HevyWorkout,
  UserProfile,
} from '../types/fitness';
import { createDefaultGoals, shiftDateKey } from './fitnessMath';
import {
  MAX_DAILY_MUSCLE_GRAMS,
  MIN_DAILY_MUSCLE_GRAMS,
  computeMuscleAndHealthReport,
  evaluateGoalWithMuscleEngine,
} from './muscleAndHealthEngine';

const BASE_PROFILE: UserProfile = {
  name: 'Тест',
  heightCm: 180,
  weightKg: 80,
};

function makeWorkout(params: {
  id: string;
  date: string;
  weightKg: number;
  reps: number;
  setsCount: number;
}): HevyWorkout {
  const sets = Array.from({ length: params.setsCount }, (_, idx) => ({
    setIndex: idx,
    setType: 'normal',
    weightKg: params.weightKg,
    reps: params.reps,
  }));
  const vol = params.weightKg * params.reps * params.setsCount;
  return {
    id: params.id,
    title: 'Upper Strength',
    startTime: `${params.date}T18:00:00`,
    date: params.date,
    exercises: [
      {
        title: 'Bench Press (Barbell)',
        sets,
        totalVolumeKg: vol,
        maxWeightKg: params.weightKg,
      },
      {
        title: 'Barbell Row',
        sets,
        totalVolumeKg: vol,
        maxWeightKg: params.weightKg,
      },
    ],
    totalVolumeKg: vol * 2,
    maxWeightKg: params.weightKg,
    totalSets: params.setsCount * 2,
    importedAt: `${params.date}T19:00:00Z`,
  };
}

test('optimal hypertrophy day with recent stimulus, 2.0 g/kg protein, deep/REM sleep & HRV stays in [-15, +25] and yields high score', () => {
  const todayKey = '2026-12-01';
  const dailyLogs: DailyBiometricLog[] = [];

  for (let i = 14; i >= 1; i--) {
    const d = shiftDateKey(todayKey, -i);
    dailyLogs.push({
      date: d,
      weightKg: 80.0,
      sleepHours: 7.8,
      hrv: 60,
      restingHr: 56,
      proteinGrams: 155,
      caloriesKcal: 2650,
      activeCalories: 550,
      steps: 10500,
      completedHabits: ['Креатин', '2.5+ л вода', 'Разтягане / Мобилност', 'Без захар / джънк'],
    });
  }

  dailyLogs.push({
    date: todayKey,
    weightKg: 80.1,
    sleepHours: 8.3,
    deepSleepSecs: 95 * 60,
    remSleepSecs: 110 * 60,
    sleepQuality: 5,
    hrv: 68,
    restingHr: 54,
    proteinGrams: 162, // ~2.02 g/kg
    caloriesKcal: 2700, // lean surplus vs ~2350-2400 TDEE
    activeCalories: 600,
    steps: 11500,
    completedHabits: ['Креатин', '2.5+ л вода', 'Разтягане / Мобилност', 'Без захар / джънк'],
  });

  const hevyWorkouts: HevyWorkout[] = [
    makeWorkout({
      id: 'w-prev',
      date: shiftDateKey(todayKey, -5),
      weightKg: 85,
      reps: 8,
      setsCount: 6,
    }),
    makeWorkout({
      id: 'w-today',
      date: todayKey,
      weightKg: 90,
      reps: 8,
      setsCount: 8,
    }),
  ];

  const report = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts,
    habitItems: ['Креатин', '2.5+ л вода', 'Разтягане / Мобилност', 'Без захар / джънк'],
    profile: BASE_PROFILE,
    todayKey,
    dailyStepsGoal: 10000,
    trainingGoal: 'hypertrophy',
  });

  assert.ok(report.dailyMuscleChangeGrams >= 15 && report.dailyMuscleChangeGrams <= MAX_DAILY_MUSCLE_GRAMS);
  assert.ok(report.healthIndex >= 85 && report.healthIndex <= 100);
  assert.ok(report.todayPoint.progressionPct48h !== null && report.todayPoint.progressionPct48h > 0);
  assert.ok(report.helpingFactors.some((f) => f.category === 'stimulus'));
  assert.ok(report.helpingFactors.some((f) => f.category === 'protein'));
  assert.ok(report.cumulativeMuscleChangeGrams > 0);
});

test('without recent 48h strength stimulus, basal muscle synthesis is minimal', () => {
  const todayKey = '2026-12-01';
  const dailyLogs: DailyBiometricLog[] = [
    {
      date: todayKey,
      weightKg: 80,
      sleepHours: 8,
      hrv: 62,
      restingHr: 56,
      proteinGrams: 160,
      caloriesKcal: 2450,
      activeCalories: 500,
      completedHabits: ['Креатин', '2.5+ л вода'],
    },
  ];
  const oldWorkout = makeWorkout({
    id: 'w-old',
    date: shiftDateKey(todayKey, -6),
    weightKg: 90,
    reps: 8,
    setsCount: 8,
  });

  const report = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts: [oldWorkout],
    habitItems: ['Креатин', '2.5+ л вода'],
    profile: BASE_PROFILE,
    todayKey,
  });

  assert.equal(report.todayPoint.workingSets48h, 0);
  assert.equal(report.todayPoint.stimulusScore, 0);
  assert.ok(report.dailyMuscleChangeGrams <= 2.5);
  assert.ok(report.limitingFactors.some((f) => f.category === 'stimulus'));
});

test('steep deficit, low protein, poor sleep and harmful habits cause negative catabolic muscle change clamped to [-15, +25]', () => {
  const todayKey = '2026-12-01';
  const dailyLogs: DailyBiometricLog[] = [
    {
      date: todayKey,
      weightKg: 80,
      sleepHours: 4.5,
      deepSleepSecs: 25 * 60,
      remSleepSecs: 30 * 60,
      hrv: 32,
      restingHr: 74,
      proteinGrams: 60, // 0.75 g/kg
      caloriesKcal: 1300,
      activeCalories: 700, // ~2500 TDEE -> -1200 kcal deficit
      completedHabits: ['Алкохол', 'Късно лягане'],
    },
  ];

  const report = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts: [],
    habitItems: ['Креатин', '2.5+ л вода'],
    profile: BASE_PROFILE,
    todayKey,
  });

  assert.ok(report.dailyMuscleChangeGrams < 0);
  assert.ok(report.dailyMuscleChangeGrams >= MIN_DAILY_MUSCLE_GRAMS);
  assert.ok(report.healthIndex < 45);
  assert.equal(report.recompositionStatus, 'catabolic_risk');
  assert.ok(report.limitingFactors.some((f) => f.category === 'habits'));
  assert.ok(report.limitingFactors.some((f) => f.category === 'energy'));
});

test('7-day rolling weight separates sudden water spike from real trend and supports recomposition detection', () => {
  const todayKey = '2026-12-01';
  const dailyLogs: DailyBiometricLog[] = [];
  for (let i = 13; i >= 7; i--) {
    dailyLogs.push({
      date: shiftDateKey(todayKey, -i),
      weightKg: 80.5,
      sleepHours: 7.5,
      proteinGrams: 155,
      completedHabits: ['Креатин'],
    });
  }
  for (let i = 6; i >= 1; i--) {
    dailyLogs.push({
      date: shiftDateKey(todayKey, -i),
      weightKg: 80.0,
      sleepHours: 7.8,
      proteinGrams: 160,
      completedHabits: ['Креатин'],
    });
  }
  // Sudden 1.2 kg water spike on todayKey while 7d rolling average stays ~80.17 kg (below prev 7d 80.5 kg)
  dailyLogs.push({
    date: todayKey,
    weightKg: 81.2,
    sleepHours: 7.8,
    proteinGrams: 162,
    caloriesKcal: 2150,
    steps: 10000,
    completedHabits: ['Креатин', '2.5+ л вода'],
  });

  const report = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts: [
      makeWorkout({
        id: 'w-recomp',
        date: shiftDateKey(todayKey, -1), // 24-48h window!
        weightKg: 95,
        reps: 8,
        setsCount: 7,
      }),
    ],
    habitItems: ['Креатин', '2.5+ л вода'],
    profile: BASE_PROFILE,
    todayKey,
  });

  assert.ok(report.todayPoint.rolling7dWeightKg !== null);
  assert.ok(report.todayPoint.rolling7dWeightKg < 80.3);
  assert.ok(
    report.todayPoint.waterFluctuationKg !== null &&
      report.todayPoint.waterFluctuationKg > 0.8,
  );
  assert.ok(
    report.todayPoint.weightTrend7dDeltaKg !== null &&
      report.todayPoint.weightTrend7dDeltaKg < 0,
  );
  assert.equal(report.recompositionStatus, 'recomposition');
  assert.ok(report.helpingFactors.some((f) => f.id === 'water-filter'));
});

test('evaluateGoalWithMuscleEngine computes muscle_mass_gain progress dynamically from database data', () => {
  const todayKey = '2026-12-01';
  const startDate = shiftDateKey(todayKey, -6);
  const dailyLogs: DailyBiometricLog[] = [];
  for (let i = 6; i >= 0; i--) {
    dailyLogs.push({
      date: shiftDateKey(todayKey, -i),
      weightKg: 80,
      sleepHours: 8,
      hrv: 65,
      restingHr: 55,
      proteinGrams: 160,
      caloriesKcal: 2600,
      activeCalories: 500,
      completedHabits: ['Креатин', '2.5+ л вода'],
    });
  }
  const hevyWorkouts: HevyWorkout[] = [
    makeWorkout({ id: 'w1', date: shiftDateKey(todayKey, -5), weightKg: 90, reps: 8, setsCount: 7 }),
    makeWorkout({ id: 'w2', date: shiftDateKey(todayKey, -3), weightKg: 92.5, reps: 8, setsCount: 7 }),
    makeWorkout({ id: 'w3', date: shiftDateKey(todayKey, -1), weightKg: 95, reps: 8, setsCount: 7 }),
  ];

  const state: DiaryState = {
    profile: BASE_PROFILE,
    themeAccent: 'blue',
    logs: {},
    goals: createDefaultGoals(todayKey, 80),
    dailyLogs,
    hevyWorkouts,
    habitItems: ['Креатин', '2.5+ л вода'],
  };

  const report = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts,
    habitItems: ['Креатин', '2.5+ л вода'],
    profile: BASE_PROFILE,
    todayKey,
  });

  const muscleGoal = {
    ...state.goals[1],
    enabled: true,
    type: 'muscle_mass_gain' as const,
    timeMode: 'estimate_time' as const,
    startDate,
    targetValue: 500,
    muscleUnit: 'g' as const,
  };

  const evalRes = evaluateGoalWithMuscleEngine(muscleGoal, state, todayKey, report);
  assert.equal(evalRes.hasRequiredData, true);
  assert.ok(evalRes.progressPercent > 0);
  assert.ok(evalRes.estimatedDaysRemaining !== undefined && evalRes.estimatedDaysRemaining > 0);
  assert.ok(evalRes.estimationNote?.includes('индекс'));
});

test('trainingExperience caps realistic daily muscle growth (beginner 25g, intermediate 15g, advanced 8g)', () => {
  const todayKey = '2026-12-01';
  const dailyLogs: DailyBiometricLog[] = [
    {
      date: todayKey,
      weightKg: 80,
      sleepHours: 8.5,
      deepSleepSecs: 100 * 60,
      remSleepSecs: 110 * 60,
      sleepQuality: 5,
      hrv: 72,
      restingHr: 52,
      proteinGrams: 170,
      caloriesKcal: 2750,
      activeCalories: 600,
      steps: 11000,
      completedHabits: ['Креатин', '2.5+ л вода', 'Разтягане / Мобилност', 'Без захар / джънк'],
    },
  ];
  const workouts = [
    makeWorkout({ id: 'w-cap', date: todayKey, weightKg: 95, reps: 8, setsCount: 8 }),
  ];
  const baseInput = {
    dailyLogs,
    hevyWorkouts: workouts,
    habitItems: ['Креатин', '2.5+ л вода', 'Разтягане / Мобилност', 'Без захар / джънк'],
    profile: BASE_PROFILE,
    todayKey,
  };

  const beg = computeMuscleAndHealthReport({
    ...baseInput,
    muscleGrowthSettings: { trainingExperience: 'beginner' },
  });
  const inter = computeMuscleAndHealthReport({
    ...baseInput,
    muscleGrowthSettings: { trainingExperience: 'intermediate' },
  });
  const adv = computeMuscleAndHealthReport({
    ...baseInput,
    muscleGrowthSettings: { trainingExperience: 'advanced' },
  });

  assert.equal(beg.settingsUsed.maxDailyGainGrams, 25);
  assert.equal(inter.settingsUsed.maxDailyGainGrams, 15);
  assert.equal(adv.settingsUsed.maxDailyGainGrams, 8);
  assert.ok(beg.dailyMuscleChangeGrams > inter.dailyMuscleChangeGrams);
  assert.ok(inter.dailyMuscleChangeGrams > adv.dailyMuscleChangeGrams);
  assert.ok(beg.dailyMuscleChangeGrams <= 25);
  assert.ok(inter.dailyMuscleChangeGrams <= 15);
  assert.ok(adv.dailyMuscleChangeGrams <= 8);
});

test('severe illness (fever >= 38.0C / active episode) blocks synthesis and respects allowMildCatabolismOnIllness toggle', () => {
  const todayKey = '2026-12-01';
  const dailyLogs: DailyBiometricLog[] = [
    {
      date: todayKey,
      weightKg: 80,
      sleepHours: 7.5,
      hrv: 40,
      restingHr: 74,
      bodyTempC: 38.6,
      spo2Percent: 96,
      proteinGrams: 110,
      caloriesKcal: 1800,
      activeCalories: 200,
      completedHabits: [],
    },
  ];
  const workouts = [
    makeWorkout({ id: 'w-prev-ill', date: shiftDateKey(todayKey, -1), weightKg: 90, reps: 8, setsCount: 6 }),
  ];

  const withCatabolism = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts: workouts,
    habitItems: [],
    profile: BASE_PROFILE,
    todayKey,
    muscleGrowthSettings: {
      calculationMode: 'bio_realistic',
      trainingExperience: 'intermediate',
      allowMildCatabolismOnIllness: true,
      baseMuscleMassKg: 64.0,
    },
  });

  assert.equal(withCatabolism.vitalsHealthState, 'illness_severe');
  assert.ok(
    withCatabolism.dailyMuscleChangeGrams <= -3 &&
      withCatabolism.dailyMuscleChangeGrams >= -10,
    `Expected mild illness catabolism in [-10, -3], got ${withCatabolism.dailyMuscleChangeGrams}`,
  );
  assert.ok(withCatabolism.limitingFactors.some((f) => f.id === 'vitals-illness-severe'));
  assert.equal(withCatabolism.baseMuscleMassKg, 64.0);
  assert.ok(
    withCatabolism.estimatedCurrentMuscleMassKg !== null &&
      withCatabolism.estimatedCurrentMuscleMassKg < 64.0,
  );

  const withoutCatabolism = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts: workouts,
    habitItems: [],
    profile: BASE_PROFILE,
    todayKey,
    muscleGrowthSettings: {
      calculationMode: 'bio_realistic',
      trainingExperience: 'intermediate',
      allowMildCatabolismOnIllness: false,
    },
  });

  assert.equal(withoutCatabolism.vitalsHealthState, 'illness_severe');
  assert.equal(withoutCatabolism.dailyMuscleChangeGrams, 0);
});

test('early warning Vitals (elevated RHR + depressed HRV vs baseline) throttles muscle synthesis to illness_mild', () => {
  const todayKey = '2026-12-15';
  const dailyLogs: DailyBiometricLog[] = [];
  for (let i = 14; i >= 1; i--) {
    dailyLogs.push({
      date: shiftDateKey(todayKey, -i),
      weightKg: 80,
      sleepHours: 7.8,
      hrv: 68,
      restingHr: 54,
      proteinGrams: 160,
      caloriesKcal: 2600,
      activeCalories: 500,
      completedHabits: ['Креатин'],
    });
  }
  dailyLogs.push({
    date: todayKey,
    weightKg: 80,
    sleepHours: 7.8,
    hrv: 54, // -20.6% vs baseline (early warning band)
    restingHr: 60, // +6 bpm vs baseline (early warning band)
    proteinGrams: 160,
    caloriesKcal: 2600,
    activeCalories: 500,
    completedHabits: ['Креатин'],
  });

  const report = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts: [makeWorkout({ id: 'w-warn', date: todayKey, weightKg: 90, reps: 8, setsCount: 7 })],
    habitItems: ['Креатин'],
    profile: BASE_PROFILE,
    todayKey,
  });

  assert.equal(report.vitalsHealthState, 'illness_mild');
  assert.ok(report.dailyMuscleChangeGrams <= 4, `Expected throttled gain <= 4g, got ${report.dailyMuscleChangeGrams}`);
  assert.ok(report.limitingFactors.some((f) => f.id === 'vitals-illness-mild'));
});

test('baseMuscleMassKg falls back to earliest legacy log muscleMassKg and legacy_auto bypasses bio engine in evaluateGoalWithMuscleEngine', () => {
  const todayKey = '2026-12-01';
  const state: DiaryState = {
    profile: BASE_PROFILE,
    themeAccent: 'blue',
    dailyMuscleGainGrams: 20,
    muscleGrowthSettings: {
      calculationMode: 'legacy_auto',
    },
    logs: {
      '2026-11-28': {
        date: '2026-11-28',
        sleepHours: 8,
        trained: true,
        muscles: ['chest'],
        muscleMassKg: 61.5,
      },
      '2026-12-01': {
        date: '2026-12-01',
        sleepHours: 8,
        trained: true,
        muscles: ['back'],
      },
    },
    goals: createDefaultGoals(todayKey, 80),
  };

  const report = computeMuscleAndHealthReport({
    dailyLogs: [],
    hevyWorkouts: [],
    habitItems: [],
    profile: BASE_PROFILE,
    todayKey,
    legacyLogs: state.logs,
    muscleGrowthSettings: state.muscleGrowthSettings,
  });

  assert.equal(report.baseMuscleMassKg, 61.5);
  assert.equal(report.settingsUsed.calculationMode, 'legacy_auto');

  const muscleGoal = {
    ...state.goals[1],
    enabled: true,
    type: 'muscle_mass_gain' as const,
    timeMode: 'estimate_time' as const,
    startDate: '2026-11-28',
    targetValue: 500,
    muscleUnit: 'g' as const,
  };
  const legacyEval = evaluateGoalWithMuscleEngine(muscleGoal, state, todayKey, report);
  assert.equal(legacyEval.hasRequiredData, true);
  assert.ok(!legacyEval.estimationNote?.includes('индекс'));
});

