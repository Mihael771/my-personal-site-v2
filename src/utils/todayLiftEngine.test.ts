import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  DailyBiometricLog,
  HevyWorkout,
  IllnessEpisode,
  PainInjuryEntry,
} from '../types/fitness';
import {
  buildTodayLiftPlan,
  calculateBarbellPlates,
  computeTodayReadinessModifier,
  formatTodayLiftPlanClipboard,
} from './todayLiftEngine';

const SAMPLE_WORKOUTS: HevyWorkout[] = [
  {
    id: 'w1',
    title: 'Upper A',
    startTime: '2026-04-12 18:00',
    date: '2026-04-12',
    exercises: [
      {
        title: 'Bench Press (Barbell)',
        sets: [
          { setIndex: 0, setType: 'normal', weightKg: 80, reps: 9, rpe: 8 },
          { setIndex: 1, setType: 'normal', weightKg: 80, reps: 8, rpe: 8 },
          { setIndex: 2, setType: 'normal', weightKg: 80, reps: 8, rpe: 8.5 },
        ],
        totalVolumeKg: 2000,
        maxWeightKg: 80,
      },
      {
        title: 'Barbell Row',
        sets: [
          { setIndex: 0, setType: 'normal', weightKg: 70, reps: 8, rpe: 8 },
          { setIndex: 1, setType: 'normal', weightKg: 70, reps: 8, rpe: 8 },
          { setIndex: 2, setType: 'normal', weightKg: 70, reps: 8, rpe: 8 },
        ],
        totalVolumeKg: 1680,
        maxWeightKg: 70,
      },
    ],
    totalVolumeKg: 3680,
    maxWeightKg: 80,
    totalSets: 6,
    importedAt: '2026-04-12T18:00:00.000Z',
  },
];

function makeBaselineLogs(): DailyBiometricLog[] {
  const logs: DailyBiometricLog[] = [];
  for (let day = 1; day <= 14; day += 1) {
    const d = String(day).padStart(2, '0');
    logs.push({
      date: `2026-04-${d}`,
      hrv: 65,
      restingHr: 54,
      sleepHours: 7.8,
      completedHabits: [],
    });
  }
  return logs;
}

test('calculateBarbellPlates decomposes standard metric weights and handles edge cases', () => {
  const calc100 = calculateBarbellPlates({ targetWeightKg: 100, barWeightKg: 20 });
  assert.equal(calc100.achievedWeightKg, 100);
  assert.equal(calc100.isExact, true);
  assert.equal(calc100.perSideAchievedKg, 40);
  // 40 kg per side = 25 + 15
  assert.deepEqual(
    calc100.perSideCounts.map((p) => [p.weightKg, p.count]),
    [
      [25, 1],
      [15, 1],
    ],
  );

  // 82.5 kg on 20 kg bar -> 31.25 kg per side = 25 + 5 + 1.25
  const calc825 = calculateBarbellPlates({ targetWeightKg: 82.5, barWeightKg: 20 });
  assert.equal(calc825.achievedWeightKg, 82.5);
  assert.equal(calc825.isExact, true);
  assert.deepEqual(
    calc825.perSideCounts.map((p) => [p.weightKg, p.count]),
    [
      [25, 1],
      [5, 1],
      [1.25, 1],
    ],
  );

  // Below bar weight
  const emptyBar = calculateBarbellPlates({ targetWeightKg: 15, barWeightKg: 20 });
  assert.equal(emptyBar.achievedWeightKg, 20);
  assert.equal(emptyBar.isExact, false);
  assert.equal(emptyBar.perSideCounts.length, 0);
});

test('computeTodayReadinessModifier reacts to active illness, HRV drop, and peak readiness', () => {
  const baseline = makeBaselineLogs();

  // Active illness -> rest_illness
  const illness: IllnessEpisode[] = [
    {
      id: 'ill1',
      startDate: '2026-04-14',
      status: 'active',
      primaryClassification: 'illness',
      summary: 'Настинка с температура',
      symptoms: ['Гърло', 'Втрисане'],
      dailyCheckins: [],
      estimatedRecoveryDays: 4,
    },
  ];
  const illMod = computeTodayReadinessModifier({
    dailyLogs: baseline,
    illnessEpisodes: illness,
    todayKey: '2026-04-15',
  });
  assert.equal(illMod.tier, 'rest_illness');
  assert.equal(illMod.allowProgression, false);
  assert.equal(illMod.weightMultiplier, 0.7);

  // HRV drop + poor sleep (without viral fever/RHR spike) -> conservative
  const fatiguedLogs: DailyBiometricLog[] = [
    ...baseline,
    { date: '2026-04-15', hrv: 54, restingHr: 56, sleepHours: 5.5, completedHabits: [] },
  ];
  const fatMod = computeTodayReadinessModifier({
    dailyLogs: fatiguedLogs,
    todayKey: '2026-04-15',
  });
  assert.equal(fatMod.tier, 'conservative');
  assert.equal(fatMod.allowProgression, false);
  assert.ok(fatMod.weightMultiplier <= 0.9);

  // Peak readiness
  const peakLogs: DailyBiometricLog[] = [
    ...baseline,
    { date: '2026-04-15', hrv: 72, restingHr: 53, sleepHours: 8.2, completedHabits: [] },
  ];
  const peakMod = computeTodayReadinessModifier({
    dailyLogs: peakLogs,
    todayKey: '2026-04-15',
  });
  assert.equal(peakMod.tier, 'peak');
  assert.equal(peakMod.allowProgression, true);
  assert.equal(peakMod.weightMultiplier, 1);
});

test('buildTodayLiftPlan integrates BeatTheLog progression, Vitals readiness, and Injury Guard', () => {
  const baseline = makeBaselineLogs();
  const peakLogs: DailyBiometricLog[] = [
    ...baseline,
    { date: '2026-04-15', hrv: 70, restingHr: 53, sleepHours: 8.0, completedHabits: [] },
  ];
  const shoulderPain: PainInjuryEntry[] = [
    {
      id: 'p1',
      dateStarted: '2026-04-13',
      status: 'active',
      zone: 'shoulder',
      side: 'right',
      severity1to10: 7,
      painType: 'sharp',
      triggerExercises: ['Bench Press (Barbell)'],
      rehabOrWarmupNote: 'Band pull-aparts + външна ротация',
    },
  ];

  const plan = buildTodayLiftPlan({
    hevyWorkouts: SAMPLE_WORKOUTS,
    exerciseTitles: ['Bench Press (Barbell)', 'Barbell Row'],
    dailyLogs: peakLogs,
    painInjuries: shoulderPain,
    todayKey: '2026-04-15',
  });

  assert.equal(plan.readiness.tier, 'peak');
  assert.equal(plan.blockedCount, 1);
  assert.equal(plan.safeCount, 1);

  const bench = plan.items.find((i) => i.exerciseTitle === 'Bench Press (Barbell)');
  assert.ok(bench);
  assert.equal(bench.actionMode, 'injury_blocked');
  assert.equal(bench.todayWeightKg, null);
  assert.ok(bench.injuryEval.safeAlternatives.length > 0);

  const row = plan.items.find((i) => i.exerciseTitle === 'Barbell Row');
  assert.ok(row);
  assert.equal(row.actionMode, 'progress_weight');
  assert.equal(row.todayWeightKg, 72.5); // 70 + 2.5 kg auto-progression!
  assert.equal(row.canLoadPlates, true);

  const clip = formatTodayLiftPlanClipboard('Upper A', plan);
  assert.match(clip, /Какво да вдигам днес — Upper A/);
  assert.match(clip, /Barbell Row/);
});
