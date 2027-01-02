import test from 'node:test';
import assert from 'node:assert/strict';
import type { HevyWorkout, PainInjuryEntry } from '../types/fitness';
import {
  compute21DayJointTendonMonitor,
  evaluateExerciseAgainstInjuries,
  formatActiveInjuriesContext,
  getEffectivePainSeverity,
  sanitizePainInjuries,
} from './injuryGuardEngine';

test('sanitizePainInjuries handles undefined/legacy payloads and cleans valid entries', () => {
  assert.equal(sanitizePainInjuries(undefined), undefined);
  assert.equal(sanitizePainInjuries([]), undefined);

  const sanitized = sanitizePainInjuries([
    {
      id: 'p1',
      dateStarted: '2026-04-01',
      status: 'active',
      zone: 'shoulder',
      side: 'right',
      severity1to10: 14, // clamped to 10
      painType: 'sharp',
      triggerExercises: ['  Incline Bench Press  ', 'incline bench press', 'Dips'],
      rehabOrWarmupNote: 'Band pull-aparts + външна ротация',
      checkins: [
        { date: '2026-04-03', severity1to10: 6, note: 'По-добре след загрявка' },
        { date: 'invalid-date', severity1to10: 4 },
      ],
    },
    {
      id: 'bad-entry',
      dateStarted: 'not-a-date',
      status: 'active',
      zone: 'knee',
    },
  ]);

  assert.ok(sanitized);
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].severity1to10, 10);
  assert.deepEqual(sanitized[0].triggerExercises, ['Incline Bench Press', 'Dips']);
  assert.equal(sanitized[0].checkins?.length, 1);
  assert.equal(getEffectivePainSeverity(sanitized[0]), 6);
});

test('evaluateExerciseAgainstInjuries blocks trigger exercises and high-stress zone lifts', () => {
  const entries: PainInjuryEntry[] = [
    {
      id: 'sh1',
      dateStarted: '2026-04-05',
      status: 'active',
      zone: 'shoulder',
      side: 'left',
      severity1to10: 7,
      painType: 'sharp',
      triggerExercises: ['Incline Bench Press'],
      rehabOrWarmupNote: 'Band pull-aparts + външна ротация',
    },
    {
      id: 'kn-old',
      dateStarted: '2026-02-01',
      dateResolved: '2026-02-20',
      status: 'resolved',
      zone: 'knee',
      side: 'right',
      severity1to10: 8,
      painType: 'sharp',
      triggerExercises: ['Squat (Barbell)'],
    },
  ];

  // Explicit trigger -> blocked
  const inclineEval = evaluateExerciseAgainstInjuries('Incline Bench Press (Barbell)', entries);
  assert.equal(inclineEval.risk, 'blocked');
  assert.equal(inclineEval.loadCapMultiplier, 0);
  assert.ok(inclineEval.safeAlternatives.length > 0);
  assert.ok(inclineEval.warmupNotes.includes('Band pull-aparts + външна ротация'));

  // High-stress shoulder lift (Overhead Press) -> blocked due to sharp 7/10 shoulder pain
  const ohpEval = evaluateExerciseAgainstInjuries('Overhead Press (Barbell)', entries);
  assert.equal(ohpEval.risk, 'blocked');

  // Resolved knee injury should NOT block or warn on Squat
  const squatEval = evaluateExerciseAgainstInjuries('Squat (Barbell)', entries);
  assert.equal(squatEval.risk, 'safe');
  assert.equal(squatEval.loadCapMultiplier, 1);
});

test('evaluateExerciseAgainstInjuries applies caution & load cap for improving/moderate pain', () => {
  const entries: PainInjuryEntry[] = [
    {
      id: 'lb1',
      dateStarted: '2026-04-01',
      status: 'active',
      zone: 'lower_back',
      side: 'center',
      severity1to10: 4,
      painType: 'stiffness',
      triggerExercises: [],
    },
  ];

  const dlEval = evaluateExerciseAgainstInjuries('Deadlift (Barbell)', entries);
  assert.equal(dlEval.risk, 'caution');
  assert.equal(dlEval.loadCapMultiplier, 0.8);
  assert.equal(dlEval.maxRpe, 7);
});

test('compute21DayJointTendonMonitor aggregates 21d heavy sets and active pain into stress score', () => {
  const workouts: HevyWorkout[] = [
    {
      id: 'w1',
      title: 'Push Heavy',
      startTime: '2026-04-10 18:00',
      date: '2026-04-10',
      exercises: [
        {
          title: 'Bench Press (Barbell)',
          sets: [
            { setIndex: 0, setType: 'normal', weightKg: 100, reps: 5, rpe: 9 },
            { setIndex: 1, setType: 'normal', weightKg: 100, reps: 5, rpe: 9 },
            { setIndex: 2, setType: 'normal', weightKg: 100, reps: 5, rpe: 9.5 },
          ],
          totalVolumeKg: 1500,
          maxWeightKg: 100,
        },
      ],
      totalVolumeKg: 1500,
      maxWeightKg: 100,
      totalSets: 3,
      importedAt: '2026-04-10T18:00:00.000Z',
    },
    {
      id: 'w-old',
      title: 'Old Workout Outside 21d Window',
      startTime: '2026-03-01 18:00',
      date: '2026-03-01',
      exercises: [
        {
          title: 'Squat (Barbell)',
          sets: [{ setIndex: 0, setType: 'normal', weightKg: 140, reps: 5, rpe: 9 }],
          totalVolumeKg: 700,
          maxWeightKg: 140,
        },
      ],
      totalVolumeKg: 700,
      maxWeightKg: 140,
      totalSets: 1,
      importedAt: '2026-03-01T18:00:00.000Z',
    },
  ];

  const activePain: PainInjuryEntry[] = [
    {
      id: 'p1',
      dateStarted: '2026-04-09',
      status: 'active',
      zone: 'shoulder',
      side: 'right',
      severity1to10: 7,
      painType: 'tendon_pull',
      triggerExercises: ['Bench Press (Barbell)'],
    },
  ];

  const report = compute21DayJointTendonMonitor({
    hevyWorkouts: workouts,
    painInjuries: activePain,
    todayKey: '2026-04-15',
  });

  assert.equal(report.workouts21d, 1);
  assert.equal(report.heavySets21d, 3);
  assert.equal(report.activePainCount, 1);
  assert.equal(report.status, 'overload');

  const shoulderCluster = report.clusters.find((c) => c.id === 'shoulders_chest');
  assert.ok(shoulderCluster);
  assert.equal(shoulderCluster.status, 'overload');
  assert.equal(shoulderCluster.activeInjuriesCount, 1);

  const ctx = formatActiveInjuriesContext(activePain);
  assert.match(ctx, /АКТИВНИ БОЛКИ/);
  assert.match(ctx, /Рамо/);
});
