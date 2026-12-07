import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  DailyBiometricLog,
  HevyWorkout,
  PersonalWinEntry,
} from '../types/fitness';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';
import {
  computePersonalMomentumReport,
  createPersonalWinEntry,
  sanitizePersonalWins,
} from './personalMomentumEngine';

function makeWorkout(params: {
  id: string;
  date: string;
  title: string;
  exerciseTitle: string;
  weightKg: number;
  reps: number;
  setsCount?: number;
}): HevyWorkout {
  const count = params.setsCount ?? 3;
  const sets = Array.from({ length: count }, (_, idx) => ({
    setIndex: idx,
    setType: 'normal',
    weightKg: params.weightKg,
    reps: params.reps,
  }));
  const vol = count * params.weightKg * params.reps;
  return {
    id: params.id,
    title: params.title,
    startTime: `${params.date}T17:00:00`,
    date: params.date,
    exercises: [
      {
        title: params.exerciseTitle,
        sets,
        totalVolumeKg: vol,
        maxWeightKg: params.weightKg,
      },
    ],
    totalVolumeKg: vol,
    maxWeightKg: params.weightKg,
    totalSets: count,
    importedAt: `${params.date}T18:00:00Z`,
  };
}

test('sanitizePersonalWins and parseDiaryPayload preserve valid personalWins and stay backward compatible', () => {
  const base = createInitialDiaryState();
  const legacyParsed = parseDiaryPayload(JSON.stringify(base));
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.state.personalWins, undefined);
  }

  const win1 = createPersonalWinEntry({
    text: '  Спокоен разговор на важна среща  ',
    category: 'social',
    date: '2026-11-19',
  });
  assert.ok(win1);
  assert.equal(win1.text, 'Спокоен разговор на важна среща');

  const sanitized = sanitizePersonalWins([
    win1,
    { id: 'w2', date: '2026-11-20', text: 'Отказах захар целия ден', category: 'discipline' },
    { id: 'bad-empty', date: '2026-11-20', text: '   ', category: 'mindset' },
    { id: 'bad-date', date: 'invalid', text: 'Test', category: 'mindset' },
  ]);
  assert.ok(sanitized);
  assert.equal(sanitized.length, 2);
  assert.equal(sanitized[0].id, 'w2'); // newest first

  const withWinsPayload = JSON.stringify({ ...base, personalWins: sanitized });
  const parsed = parseDiaryPayload(withWinsPayload);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.state.personalWins?.length, 2);
    assert.equal(parsed.state.personalWins?.[0].category, 'discipline');
  }
});

test('computePersonalMomentumReport extracts Hevy PRs, vice-free streaks, high sleep/HRV days, and triggers resilience reminders on low HRV/energy days', () => {
  const todayKey = '2026-11-20';
  const workouts: HevyWorkout[] = [
    makeWorkout({
      id: 'w1',
      date: '2026-11-10',
      title: 'Upper A',
      exerciseTitle: 'Bench Press (Barbell)',
      weightKg: 90,
      reps: 8,
    }),
    makeWorkout({
      id: 'w2',
      date: '2026-11-18',
      title: 'Upper B',
      exerciseTitle: 'Bench Press (Barbell)',
      weightKg: 90,
      reps: 10, // Rep PR + Volume PR
    }),
  ];

  const wins: PersonalWinEntry[] = [
    {
      id: 'win-a',
      date: '2026-11-19',
      text: 'Уверен първи контакт без колебание',
      category: 'social',
    },
    {
      id: 'win-b',
      date: '2026-11-17',
      text: 'Завърших трудния проект без отлагане',
      category: 'discipline',
    },
  ];

  // 5 days of clean habits + strong HRV baseline (~62 ms), followed by a low HRV + low energy day today
  const logsLowToday: DailyBiometricLog[] = [
    { date: '2026-11-15', sleepHours: 7.8, sleepQuality: 4, hrv: 60, completedHabits: ['Алкохол'], pornFree: true },
    { date: '2026-11-16', sleepHours: 8.0, sleepQuality: 5, hrv: 64, completedHabits: ['Креатин'], pornFree: true },
    { date: '2026-11-17', sleepHours: 7.9, sleepQuality: 4, hrv: 62, completedHabits: ['Креатин'], pornFree: true },
    { date: '2026-11-18', sleepHours: 7.6, sleepQuality: 4, hrv: 65, completedHabits: ['Креатин'], pornFree: true },
    { date: '2026-11-19', sleepHours: 7.5, sleepQuality: 4, hrv: 61, completedHabits: ['Креатин'], pornFree: true },
    { date: '2026-11-20', sleepHours: 5.5, sleepQuality: 2, hrv: 46, completedHabits: ['Креатин'], pornFree: true },
  ];

  const lowReport = computePersonalMomentumReport({
    dailyLogs: logsLowToday,
    hevyWorkouts: workouts,
    personalWins: wins,
    todayKey,
    bodyWeightKg: 80,
    weeklyPrStartDate: '2026-11-13',
    weeklyPrEndDate: '2026-11-19',
  });

  // 5 clean days (Nov 16..20; Nov 15 had Алкохол)
  assert.equal(lowReport.viceFreeStreakDays, 5);
  assert.equal(lowReport.pornFreeStreakDays, 6);
  assert.equal(lowReport.weeklyPrs.length, 1);
  assert.equal(lowReport.recentPrs.length, 1);
  assert.ok(lowReport.highSleepHrvDays30d >= 4);

  // Low HRV (46 vs ~62.4 baseline) + low energy (2/5) + short sleep (5.5h) triggers reminder
  assert.equal(lowReport.isLowHrvToday, true);
  assert.equal(lowReport.isLowEnergyToday, true);
  assert.equal(lowReport.isLowDay, true);
  assert.ok(lowReport.resilienceReminders.length >= 2 && lowReport.resilienceReminders.length <= 3);
  assert.equal(
    lowReport.resilienceReminders.some((r) => r.source === 'win'),
    true,
  );
  assert.equal(
    lowReport.resilienceReminders.some((r) => r.source === 'pr'),
    true,
  );

  // High HRV & good energy today -> isLowDay is false and no low-day reminder banner
  const logsStrongToday: DailyBiometricLog[] = [
    ...logsLowToday.slice(0, 5),
    { date: '2026-11-20', sleepHours: 8.1, sleepQuality: 5, hrv: 66, completedHabits: ['Креатин'], pornFree: true },
  ];

  const strongReport = computePersonalMomentumReport({
    dailyLogs: logsStrongToday,
    hevyWorkouts: workouts,
    personalWins: wins,
    todayKey,
    bodyWeightKg: 80,
  });

  assert.equal(strongReport.isLowDay, false);
  assert.equal(strongReport.resilienceReminders.length, 0);
});
