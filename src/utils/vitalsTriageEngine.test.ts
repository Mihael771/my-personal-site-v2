import test from 'node:test';
import assert from 'node:assert/strict';
import type { DailyBiometricLog, HevyWorkout } from '../types/fitness';
import {
  computeVitalsBaselines,
  detectEarlyIllnessWarning,
  normalizeProbabilities,
  runLocalFallbackTriage,
  sanitizeIllnessEpisodes,
} from './vitalsTriageEngine';

function makeHealthyLogs(todayKey: string): DailyBiometricLog[] {
  const logs: DailyBiometricLog[] = [];
  const [y, m, d] = todayKey.split('-').map(Number);
  for (let i = 1; i <= 14; i += 1) {
    const dt = new Date(Date.UTC(y, m - 1, d - i));
    const key = dt.toISOString().slice(0, 10);
    logs.push({
      date: key,
      restingHr: 55,
      hrv: 68,
      sleepHours: 7.8,
      respiratoryRate: 14,
      bodyTempC: 36.5,
      spo2Percent: 98,
      bloodPressureSys: 118,
      bloodPressureDia: 76,
      completedHabits: [],
    });
  }
  return logs;
}

test('computeVitalsBaselines computes 14-day averages, exact deltas, sleep debt, and 3-day workout sets', () => {
  const today = '2026-05-20';
  const baseLogs = makeHealthyLogs(today);
  // Make last 2 days short sleep to create sleep debt
  baseLogs[0].sleepHours = 6.0;
  baseLogs[1].sleepHours = 6.3;

  const logs: DailyBiometricLog[] = [
    ...baseLogs,
    {
      date: today,
      restingHr: 63,
      hrv: 51,
      sleepHours: 5.5,
      respiratoryRate: 17,
      bodyTempC: 37.6,
      spo2Percent: 96,
      bloodPressureSys: 124,
      bloodPressureDia: 82,
      completedHabits: [],
    },
  ];

  const workouts: HevyWorkout[] = [
    {
      id: 'w1',
      title: 'Push Day',
      date: '2026-05-19',
      startTime: '2026-05-19T10:00:00Z',
      totalVolumeKg: 1600,
      maxWeightKg: 100,
      totalSets: 3,
      importedAt: '2026-05-19T12:00:00Z',
      exercises: [
        {
          title: 'Bench Press',
          totalVolumeKg: 1600,
          maxWeightKg: 100,
          sets: [
            { setIndex: 0, setType: 'warmup', weightKg: 60, reps: 10 },
            { setIndex: 1, setType: 'normal', weightKg: 100, reps: 8 },
            { setIndex: 2, setType: 'normal', weightKg: 100, reps: 8 },
          ],
        },
      ],
    },
  ];

  const report = computeVitalsBaselines(logs, workouts, today);
  assert.equal(report.rhr.avg14d, 55);
  assert.equal(report.rhrDeltaBpm, 8);
  assert.equal(report.hrv.avg14d, 68);
  assert.equal(report.hrvDropPercent, 25);
  assert.equal(report.respRateDelta, 3);
  assert.equal(report.tempDelta, 1.1);
  assert.equal(report.workoutsLast3DaysCount, 1);
  assert.equal(report.workoutsLast3DaysSets, 2); // warmup excluded
  assert.equal(report.workoutsLast3DaysVolumeKg, 1600);
  assert.ok(report.sleepDebt3DaysHours !== null && report.sleepDebt3DaysHours > 4);
});

test('detectEarlyIllnessWarning triggers on RHR+HRV combo, elevated temp, low SpO2, or elevated respiratory rate', () => {
  const today = '2026-05-20';
  const healthy = makeHealthyLogs(today);

  // Healthy day -> no warning
  const okRes = detectEarlyIllnessWarning(
    [...healthy, { date: today, restingHr: 56, hrv: 66, bodyTempC: 36.6, spo2Percent: 98, respiratoryRate: 14, completedHabits: [] }],
    today,
  );
  assert.equal(okRes.triggered, false);

  // RHR +6 & HRV -20% -> triggers
  const comboRes = detectEarlyIllnessWarning(
    [...healthy, { date: today, restingHr: 61, hrv: 54, completedHabits: [] }],
    today,
  );
  assert.equal(comboRes.triggered, true);
  assert.ok(comboRes.reasons.some((r) => r.includes('Пулс в покой')));

  // SpO2 < 95% -> triggers high severity if < 94%
  const spo2Res = detectEarlyIllnessWarning(
    [...healthy, { date: today, spo2Percent: 92, completedHabits: [] }],
    today,
  );
  assert.equal(spo2Res.triggered, true);
  assert.equal(spo2Res.severity, 'high');

  // Temp 37.5 -> triggers
  const tempRes = detectEarlyIllnessWarning(
    [...healthy, { date: today, bodyTempC: 37.5, completedHabits: [] }],
    today,
  );
  assert.equal(tempRes.triggered, true);
});

test('runLocalFallbackTriage classifies illness vs sleep debt accurately and enforces red flags', () => {
  const today = '2026-05-20';
  const healthy = makeHealthyLogs(today);
  const baselines = computeVitalsBaselines(healthy, [], today, {
    date: today,
    restingHr: 64,
    hrv: 48,
    bodyTempC: 39.1,
    spo2Percent: 93,
  });

  const illRes = runLocalFallbackTriage(
    { date: today, restingHr: 64, hrv: 48, bodyTempC: 39.1, spo2Percent: 93 },
    ['Гърло', 'Втрисане', 'Болки в стави/тяло'],
    [],
    baselines,
  );
  assert.equal(illRes.primaryClassification, 'illness');
  assert.equal(
    illRes.probabilities.illnessPct +
      illRes.probabilities.sleepDebtPct +
      illRes.probabilities.overtrainingPct,
    100,
  );
  assert.equal(illRes.redFlags.triggered, true);
  assert.equal(illRes.redFlags.urgency, 'urgent_now');
  assert.equal(illRes.gymRecommendation.status, 'full_rest');

  // Pure sleep debt case
  const sleepBaselines = computeVitalsBaselines(healthy, [], today, {
    date: today,
    sleepHours: 5.0,
    bodyTempC: 36.5,
  });
  const sleepRes = runLocalFallbackTriage(
    { date: today, sleepHours: 5.0, bodyTempC: 36.5, spo2Percent: 99 },
    ['Силна умора / тежка глава'],
    [
      {
        questionId: 'q_day_dynamics',
        question: 'Динамика',
        selectedOptions: ['Подобрява се осезаемо след вода/кафе и раздвижване'],
      },
    ],
    sleepBaselines,
  );
  assert.equal(sleepRes.primaryClassification, 'sleep_debt');
  assert.equal(sleepRes.otcMedicationGuidance.needed, false);
  assert.equal(sleepRes.redFlags.triggered, false);
});

test('normalizeProbabilities always sums strictly to 100', () => {
  const p1 = normalizeProbabilities({ illnessPct: 1, sleepDebtPct: 1, overtrainingPct: 1 });
  assert.equal(p1.illnessPct + p1.sleepDebtPct + p1.overtrainingPct, 100);

  const p2 = normalizeProbabilities({ illnessPct: 0, sleepDebtPct: 0, overtrainingPct: 0 });
  assert.equal(p2.illnessPct + p2.sleepDebtPct + p2.overtrainingPct, 100);
});

test('sanitizeIllnessEpisodes validates dates, clamps severity/temp, and ignores invalid entries', () => {
  const sanitized = sanitizeIllnessEpisodes([
    {
      id: 'ep1',
      startDate: '2026-05-20',
      status: 'active',
      primaryClassification: 'illness',
      peakTempC: 38.44,
      symptoms: ['Гърло', 'Гърло', 'Кашлица'],
      dailyCheckins: [
        { date: '2026-05-20', severity1to10: 15, tempC: 38.4 },
        { date: 'bad-date', severity1to10: 5 },
      ],
      estimatedRecoveryDays: 4,
    },
    { id: '', startDate: '2026-05-20' }, // invalid
  ]);

  assert.ok(sanitized);
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].peakTempC, 38.4);
  assert.deepEqual(sanitized[0].symptoms, ['Гърло', 'Кашлица']);
  assert.equal(sanitized[0].dailyCheckins.length, 1);
  assert.equal(sanitized[0].dailyCheckins[0].severity1to10, 10);
});
