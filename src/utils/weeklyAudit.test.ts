import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  DailyBiometricLog,
  HevyWorkout,
  PersonalWinEntry,
} from '../types/fitness';
import { generateWeeklyAudit } from './weeklyAudit';

function makeWorkout(
  id: string,
  date: string,
  setsCount: number,
  weightKg: number,
  reps: number,
): HevyWorkout {
  const sets = Array.from({ length: setsCount }, (_, i) => ({
    setIndex: i,
    setType: 'normal',
    weightKg,
    reps,
  }));
  const vol = setsCount * weightKg * reps;
  return {
    id,
    title: 'Strength',
    startTime: `${date}T10:00:00`,
    date,
    exercises: [
      {
        title: 'Bench Press (Barbell)',
        sets,
        totalVolumeKg: vol,
        maxWeightKg: weightKg,
      },
    ],
    totalVolumeKg: vol,
    maxWeightKg: weightKg,
    totalSets: setsCount,
    importedAt: `${date}T12:00:00Z`,
  };
}

test('generateWeeklyAudit compares last 7 completed days vs previous 7 days across all required metrics and formats Gemini Pro clipboard text', () => {
  const todayKey = '2026-11-22'; // Current: Nov 15..21, Previous: Nov 8..14

  const dailyLogs: DailyBiometricLog[] = [
    // Today log should NOT pollute the completed 7-day biometric metrics
    {
      date: '2026-11-22',
      sleepHours: 3.0,
      hrv: 15,
      restingHr: 80,
      completedHabits: ['Алкохол'],
    },
    // Current 7 days (Nov 15..21): 5 vice-free days, 2 harmful days ('Алкохол' x2, plus 1 pornFree: false)
    ...[15, 16, 17, 18, 19, 20, 21].map((day) => ({
      date: `2026-11-${String(day).padStart(2, '0')}`,
      weightKg: 84.5,
      sleepHours: 7.6,
      hrv: 62,
      restingHr: 54,
      completedHabits:
        day === 18 || day === 20
          ? ['Креатин', 'Алкохол']
          : ['Креатин', '2.5+ л вода'],
      pornFree: day === 20 ? false : true,
    })),
    // Previous 7 days (Nov 8..14): 4 vice-free days, 3 harmful days
    ...[8, 9, 10, 11, 12, 13, 14].map((day) => ({
      date: `2026-11-${String(day).padStart(2, '0')}`,
      weightKg: 85.0,
      sleepHours: 6.8,
      hrv: 56,
      restingHr: 57,
      completedHabits:
        day === 9 || day === 11 || day === 13
          ? ['Креатин', 'Цигари / Никотин']
          : ['Креатин', '2.5+ л вода'],
    })),
  ];

  const hevyWorkouts: HevyWorkout[] = [
    // Today workout excluded from completed week
    makeWorkout('w-today', '2026-11-22', 10, 100, 10),
    // Current week: 3 workouts, volume = 3 * (4*80*10) = 9600 kg
    makeWorkout('w1', '2026-11-16', 4, 80, 10),
    makeWorkout('w2', '2026-11-18', 4, 80, 10),
    makeWorkout('w3', '2026-11-20', 4, 80, 10),
    // Previous week: 2 workouts, volume = 2 * (4*75*10) = 6000 kg
    makeWorkout('w0a', '2026-11-10', 4, 75, 10),
    makeWorkout('w0b', '2026-11-13', 4, 75, 10),
  ];

  const personalWins: PersonalWinEntry[] = [
    // Logged today -> included in current wins
    {
      id: 'win-today',
      date: '2026-11-22',
      category: 'mindset',
      text: 'Нов PR на лежанка 100 кг × 5',
    },
    {
      id: 'win-curr',
      date: '2026-11-19',
      category: 'discipline',
      text: '5 поредни чисти сутрини без телефон',
    },
    {
      id: 'win-prev',
      date: '2026-11-11',
      category: 'social',
      text: '5 км под 25 минути',
    },
  ];

  const audit = generateWeeklyAudit({
    dailyLogs,
    hevyWorkouts,
    personalWins,
    userSettings: { goal: 'hypertrophy', nutritionGoal: 'recomp' },
    todayKey,
  });

  assert.equal(audit.hasAnyData, true);
  assert.equal(audit.current.startDate, '2026-11-15');
  assert.equal(audit.current.endDate, '2026-11-21');
  assert.equal(audit.previous.startDate, '2026-11-08');
  assert.equal(audit.previous.endDate, '2026-11-14');

  // Workouts & volume
  assert.equal(audit.current.workoutsCount, 3);
  assert.equal(audit.previous.workoutsCount, 2);
  assert.equal(audit.deltas.workoutsDelta, 1);
  assert.equal(audit.current.totalVolumeKg, 9600);
  assert.equal(audit.previous.totalVolumeKg, 6000);
  assert.equal(audit.deltas.volumeDeltaKg, 3600);
  assert.equal(audit.deltas.volumeDeltaPct, 60);

  // Sleep, HRV, RHR
  assert.equal(audit.current.avgSleepHours, 7.6);
  assert.equal(audit.previous.avgSleepHours, 6.8);
  assert.equal(audit.deltas.sleepDeltaHours, 0.8);
  assert.equal(audit.current.avgHrvMs, 62);
  assert.equal(audit.previous.avgHrvMs, 56);
  assert.equal(audit.deltas.hrvDeltaMs, 6);
  assert.equal(audit.current.avgRhrBpm, 54);
  assert.equal(audit.previous.avgRhrBpm, 57);
  assert.equal(audit.deltas.rhrDeltaBpm, -3);

  // Vice-free % and top saboteur
  assert.equal(audit.current.viceFreeDays, 5);
  assert.equal(audit.current.viceFreePct, 71);
  assert.equal(audit.previous.viceFreeDays, 4);
  assert.equal(audit.previous.viceFreePct, 57);
  assert.equal(audit.deltas.viceFreePctDelta, 14);
  assert.equal(audit.current.topSaboteur?.label, 'Алкохол');
  assert.equal(audit.current.topSaboteur?.count, 2);

  // Personal wins
  assert.equal(audit.current.personalWins.length, 2);
  assert.equal(audit.previous.personalWins.length, 1);
  assert.equal(audit.deltas.personalWinsDelta, 1);

  // Concise Gemini Pro clipboard text
  assert.match(audit.clipboardText, /СЕДМИЧЕН АВТО-ОДИТ/);
  assert.match(audit.clipboardText, /Тренировки и обем/);
  assert.match(audit.clipboardText, /Среден сън/);
  assert.match(audit.clipboardText, /HRV 62\.0 ms/);
  assert.match(audit.clipboardText, /RHR 54\.0 bpm/);
  assert.match(audit.clipboardText, /Дни без пороци: 71%/);
  assert.match(audit.clipboardText, /Най-чест саботьор: Алкохол \(2×\)/);
  assert.match(audit.clipboardText, /Нов PR на лежанка 100 кг × 5/);
});

test('generateWeeklyAudit flags vascularStressors as saboteur when no explicit harmful habit is listed', () => {
  const audit = generateWeeklyAudit({
    dailyLogs: [
      { date: '2026-11-20', sleepHours: 7.0, vascularStressors: true, completedHabits: [] },
      { date: '2026-11-21', sleepHours: 7.5, vascularStressors: false, completedHabits: [] },
    ],
    todayKey: '2026-11-22',
  });

  assert.equal(audit.current.viceFreeDays, 1);
  assert.equal(audit.current.viceFreePct, 50);
  assert.equal(
    audit.current.topSaboteur?.label,
    'Съдови спирачки (алкохол/никотин/стрес)',
  );
  assert.equal(audit.current.topSaboteur?.count, 1);
});
