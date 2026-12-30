import assert from 'node:assert/strict';
import test from 'node:test';
import type { DailyBiometricLog, DiaryState, HevyWorkout, UserProfile } from '../types/fitness';
import {
  applyBiaDraftToDailyLog,
  clearBiaFieldsFromDailyLog,
  clearBiaFieldsFromLegacyLog,
  computeBiaTrends,
  extractBiaHistory,
} from './biaAnalytics';
import { computeMuscleAndHealthReport } from './muscleAndHealthEngine';
import {
  DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
  buildCustomGeminiExport,
} from './geminiFileExporter';
import { buildUserBiometricContext } from './liveAiCoach';
import { LEGEND_MODULES } from './moduleSearchIndex';
import {
  DEFAULT_FEATURE_TOGGLES,
  isLegendModuleEnabled,
} from './moduleToggleManager';
import { createDefaultGoals } from './fitnessMath';

const TEST_PROFILE: UserProfile = {
  name: 'Тест',
  heightCm: 180,
  weightKg: 78,
};

test('extractBiaHistory merges legacy logs, dailyLogs, and legacy aliases without data loss or duplicates', () => {
  const history = extractBiaHistory({
    logs: {
      '2026-11-01': {
        date: '2026-11-01',
        sleepHours: 8,
        muscles: [],
        weightKg: 78.0,
        muscleMassKg: 36.0,
        bodyFatPercent: 16.5,
      },
      '2026-11-10': {
        date: '2026-11-10',
        sleepHours: 8,
        muscles: [],
        weightKg: 78.2,
        muscleMassKg: 35.9,
        bodyFatPercent: 16.3,
      },
    },
    dailyLogs: [
      {
        date: '2026-11-10',
        completedHabits: [],
        weightKg: 78.4,
        muscleMassKg: 36.4,
        bodyFatPercent: 15.8,
        bodyWaterKg: 46.2,
        bmrKcal: 1840,
        biaMeasuredAt: 'Сутрин на гладно',
      },
    ],
    biaLogs: [
      {
        date: '2026-10-20',
        weight: 77.5,
        skeletalMuscle: 35.5,
        bodyFat: 17.0,
      },
    ],
  });

  assert.equal(history.length, 3);
  assert.equal(history[0].date, '2026-10-20');
  assert.equal(history[0].skeletalMuscleKg, 35.5);
  assert.equal(history[0].bodyFatPercent, 17.0);
  // Auto-calculated skeletalMusclePercent and fatMassKg
  assert.equal(history[0].skeletalMusclePercent, 45.8);
  assert.equal(history[0].fatMassKg, 13.18);

  // Legacy-only date preserved intact
  assert.equal(history[1].date, '2026-11-01');
  assert.equal(history[1].skeletalMuscleKg, 36.0);
  assert.equal(history[1].source, 'legacyLogs');

  // Overlapping date merged with dailyLogs taking precedence and no duplicates
  assert.equal(history[2].date, '2026-11-10');
  assert.equal(history[2].skeletalMuscleKg, 36.4);
  assert.equal(history[2].bodyFatPercent, 15.8);
  assert.equal(history[2].bodyWaterKg, 46.2);
  assert.equal(history[2].bmrKcal, 1840);
  assert.equal(history[2].source, 'merged');
});

test('computeBiaTrends computes 7d/14d smoothed averages, water-noise warnings, and recomposition status', () => {
  // Clean recomposition over 20 days: muscle up +0.4 kg, fat down -1.0%
  const recompHistory = extractBiaHistory({
    dailyLogs: [
      {
        date: '2026-11-01',
        completedHabits: [],
        weightKg: 78.5,
        muscleMassKg: 36.0,
        bodyFatPercent: 16.8,
        bodyWaterKg: 45.8,
      },
      {
        date: '2026-11-15',
        completedHabits: [],
        weightKg: 78.3,
        muscleMassKg: 36.3,
        bodyFatPercent: 16.0,
        bodyWaterKg: 46.0,
      },
      {
        date: '2026-11-21',
        completedHabits: [],
        weightKg: 78.2,
        muscleMassKg: 36.5,
        bodyFatPercent: 15.7,
        bodyWaterKg: 46.1,
      },
    ],
  });

  const recompReport = computeBiaTrends(recompHistory);
  assert.equal(recompReport.waterNoise.hasWarning, false);
  assert.equal(recompReport.recomposition.category, 'clean_recomp');
  assert.ok(recompReport.recomposition.headlineBg.includes('Чиста рекомпозиция'));
  assert.ok((recompReport.smoothed14d.changeMuscle14dKg ?? 0) > 0.2);
  assert.ok((recompReport.smoothed14d.changeFat14dPct ?? 0) < -0.5);

  // Sharp 1-day jump (> 0.6 kg muscle and > 1.2% fat) triggers water noise warning
  const noisyHistory = extractBiaHistory({
    dailyLogs: [
      {
        date: '2026-11-20',
        completedHabits: [],
        weightKg: 78.0,
        muscleMassKg: 36.2,
        bodyFatPercent: 15.8,
        bodyWaterKg: 46.0,
      },
      {
        date: '2026-11-21',
        completedHabits: [],
        weightKg: 79.1,
        muscleMassKg: 37.0,
        bodyFatPercent: 14.3,
        bodyWaterKg: 47.2,
      },
    ],
  });

  const noisyReport = computeBiaTrends(noisyHistory);
  assert.equal(noisyReport.waterNoise.hasWarning, true);
  assert.ok(
    noisyReport.waterNoise.messageBg?.includes('Вероятна водна флуктуация на BIA'),
  );
  assert.equal(noisyReport.latest?.isWaterNoiseJump, true);
});

test('applyBiaDraftToDailyLog and clearBiaFields preserve non-BIA biometrics cleanly', () => {
  const existing: DailyBiometricLog = {
    date: '2026-12-01',
    sleepHours: 8.1,
    hrv: 68,
    steps: 10500,
    completedHabits: ['Креатин'],
  };

  const saved = applyBiaDraftToDailyLog(existing, {
    date: '2026-12-01',
    weightKg: 78.4,
    skeletalMuscleKg: 36.4,
    bodyFatPercent: 15.8,
    bodyWaterKg: 46.2,
    bmrKcal: 1840,
    biaMeasuredAt: 'Сутрин на гладно',
  });

  assert.equal(saved.sleepHours, 8.1);
  assert.equal(saved.hrv, 68);
  assert.equal(saved.muscleMassKg, 36.4);
  assert.equal(saved.skeletalMusclePercent, 46.4);
  assert.equal(saved.bodyFatPercent, 15.8);
  assert.equal(saved.bodyFatKg, 12.39);
  assert.equal(saved.skeletalMuscleKg, undefined); // no duplicate alias written

  const cleared = clearBiaFieldsFromDailyLog(saved);
  assert.equal(cleared.muscleMassKg, undefined);
  assert.equal(cleared.bodyFatPercent, undefined);
  assert.equal(cleared.sleepHours, 8.1);
  assert.equal(cleared.steps, 10500);

  const clearedLegacy = clearBiaFieldsFromLegacyLog({
    date: '2026-12-01',
    sleepHours: 8,
    muscles: ['chest'],
    weightKg: 78.4,
    muscleMassKg: 36.4,
    bodyFatPercent: 15.8,
  });
  assert.equal(clearedLegacy.muscleMassKg, undefined);
  assert.equal(clearedLegacy.weightKg, 78.4);
  assert.deepEqual(clearedLegacy.muscles, ['chest']);
});

test('muscleAndHealthEngine uses real watch BIA as anchor and compares bio-model vs real BIA', () => {
  const dailyLogs: DailyBiometricLog[] = [
    {
      date: '2026-11-20',
      weightKg: 78.0,
      muscleMassKg: 36.2,
      bodyFatPercent: 16.0,
      sleepHours: 8.0,
      hrv: 65,
      restingHr: 54,
      proteinGrams: 165,
      caloriesKcal: 2700,
      steps: 9000,
      completedHabits: ['Креатин'],
    },
    {
      date: '2026-11-25',
      weightKg: 78.2,
      sleepHours: 8.1,
      hrv: 67,
      restingHr: 53,
      proteinGrams: 170,
      caloriesKcal: 2750,
      steps: 9500,
      completedHabits: ['Креатин'],
    },
    {
      date: '2026-11-29',
      weightKg: 78.3,
      sleepHours: 8.0,
      hrv: 66,
      restingHr: 53,
      proteinGrams: 168,
      caloriesKcal: 2750,
      steps: 9200,
      completedHabits: ['Креатин'],
    },
  ];

  const workouts: HevyWorkout[] = [
    {
      id: 'w1',
      title: 'Push',
      date: '2026-11-24',
      startTime: '2026-11-24T17:00:00Z',
      endTime: '2026-11-24T18:00:00Z',
      totalVolumeKg: 4500,
      totalSets: 9,
      maxWeightKg: 80,
      importedAt: '2026-11-24T18:05:00Z',
      exercises: [
        {
          title: 'Bench Press (Barbell)',
          totalVolumeKg: 5760,
          maxWeightKg: 80,
          sets: Array.from({ length: 9 }, (_, i) => ({
            setIndex: i,
            type: 'normal' as const,
            weightKg: 80,
            reps: 8,
          })),
        },
      ],
    },
    {
      id: 'w2',
      title: 'Pull',
      date: '2026-11-28',
      startTime: '2026-11-28T17:00:00Z',
      endTime: '2026-11-28T18:00:00Z',
      totalVolumeKg: 4800,
      totalSets: 9,
      maxWeightKg: 82.5,
      importedAt: '2026-11-28T18:05:00Z',
      exercises: [
        {
          title: 'Barbell Row',
          totalVolumeKg: 5940,
          maxWeightKg: 82.5,
          sets: Array.from({ length: 9 }, (_, i) => ({
            setIndex: i,
            type: 'normal' as const,
            weightKg: 82.5,
            reps: 8,
          })),
        },
      ],
    },
  ];

  const report = computeMuscleAndHealthReport({
    dailyLogs,
    hevyWorkouts: workouts,
    habitItems: ['Креатин'],
    profile: TEST_PROFILE,
    todayKey: '2026-11-29',
  });

  assert.equal(report.baseMuscleMassKg, 36.2);
  assert.ok(report.biaAnchorComparison !== null && report.biaAnchorComparison !== undefined);
  assert.equal(report.biaAnchorComparison.latestBiaDate, '2026-11-20');
  assert.equal(report.biaAnchorComparison.latestBiaMuscleKg, 36.2);
  assert.equal(report.biaAnchorComparison.daysSinceLatestBia, 9);
  assert.ok(report.biaAnchorComparison.bioModelDeltaSinceLatestBiaGrams > 0);
  assert.ok(report.biaAnchorComparison.bioProjectedCurrentMuscleKg > 36.2);
  assert.equal(
    report.estimatedCurrentMuscleMassKg,
    report.biaAnchorComparison.bioProjectedCurrentMuscleKg,
  );
  assert.ok(report.biaAnchorComparison.summaryBg.includes('Последен BIA (преди 9 дни): 36.2 кг'));
});

test('Gemini export, Live AI Coach context, and Feature Legend include BIA metrics and module registration', () => {
  const dailyLogs: DailyBiometricLog[] = [
    {
      date: '2026-11-10',
      weightKg: 78.5,
      muscleMassKg: 36.1,
      bodyFatPercent: 16.4,
      bodyWaterKg: 45.9,
      bmrKcal: 1830,
      biaMeasuredAt: 'Сутрин на гладно',
      steps: 8500,
      completedHabits: [],
    },
    {
      date: '2026-11-25',
      weightKg: 78.2,
      muscleMassKg: 36.5,
      bodyFatPercent: 15.6,
      bodyWaterKg: 46.2,
      bmrKcal: 1845,
      biaMeasuredAt: 'Сутрин на гладно',
      steps: 10200,
      completedHabits: [],
    },
  ];

  const state: DiaryState = {
    profile: TEST_PROFILE,
    themeAccent: 'blue',
    dailyMuscleGainGrams: 15,
    logs: {},
    dailyLogs,
    goals: createDefaultGoals('2026-11-25', 78.2),
  };

  const exported = buildCustomGeminiExport(
    state,
    {
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
      scopeMode: 'all',
      fileFormat: 'md',
    },
    { anchorDate: '2026-11-25' },
  );

  assert.ok(exported.content.includes('<daily_logs_and_vitals_csv>'));
  assert.ok(exported.content.includes('skeletal_muscle_kg'));
  assert.ok(exported.content.includes('body_fat_pct'));
  assert.ok(exported.content.includes('body_water_kg'));
  assert.ok(exported.content.includes('BIA Телесен състав (14д тренд)'));

  const coachContext = buildUserBiometricContext(dailyLogs, []);
  assert.ok(coachContext.includes('BIA часовник (2026-11-25)'));
  assert.ok(coachContext.includes('мускул 36.5кг'));
  assert.ok(coachContext.includes('мазнини 15.6%'));

  // Sidebar Legend & Toggle registration
  const biaLegendItem = LEGEND_MODULES.find((m) => m.id === 'bia-body-composition');
  assert.ok(biaLegendItem, 'Expected bia-body-composition in LEGEND_MODULES');
  assert.equal(biaLegendItem.groupId, 'training-body');
  assert.equal(biaLegendItem.location.page, 'muscles');
  assert.equal(isLegendModuleEnabled('bia-body-composition', DEFAULT_FEATURE_TOGGLES), true);
  assert.equal(
    isLegendModuleEnabled('bia-body-composition', {
      ...DEFAULT_FEATURE_TOGGLES,
      moduleBodyAndMuscles: false,
    }),
    false,
  );
});
