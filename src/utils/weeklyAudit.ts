import type {
  DailyBiometricLog,
  DiaryState,
  HevySet,
  HevyWorkout,
  PersonalWinEntry,
  UserProfile,
} from '../types/fitness';
import {
  formatBgNumericDate,
  getLocalDateKey,
  isValidDateKey,
  shiftDateKey,
} from './fitnessMath';
import { classifyHabitPolarity, extractDayHabits } from './habitBodyImpact';
import { PERSONAL_WIN_CATEGORY_LABELS } from './personalMomentumEngine';

export interface WeeklyAuditInput {
  dailyLogs?: DailyBiometricLog[];
  hevyWorkouts?: HevyWorkout[];
  personalWins?: PersonalWinEntry[];
  profile?: UserProfile;
  userSettings?: DiaryState['userSettings'];
  todayKey?: string;
}

export interface WeeklyAuditSaboteurEntry {
  label: string;
  count: number;
}

export interface WeeklyAuditPeriodSummary {
  startDate: string;
  endDate: string;
  workoutsCount: number;
  totalVolumeKg: number;
  totalWorkingSets: number;
  avgSleepHours: number | null;
  sleepSamples: number;
  avgHrvMs: number | null;
  hrvSamples: number;
  avgRhrBpm: number | null;
  rhrSamples: number;
  loggedHabitDays: number;
  viceFreeDays: number;
  viceFreePct: number | null;
  topSaboteur: WeeklyAuditSaboteurEntry | null;
  saboteurs: WeeklyAuditSaboteurEntry[];
  personalWins: PersonalWinEntry[];
  avgWeightKg: number | null;
}

export interface WeeklyAuditDeltaSummary {
  workoutsDelta: number;
  volumeDeltaKg: number;
  volumeDeltaPct: number | null;
  sleepDeltaHours: number | null;
  hrvDeltaMs: number | null;
  rhrDeltaBpm: number | null;
  viceFreePctDelta: number | null;
  personalWinsDelta: number;
  weightDeltaKg: number | null;
}

export interface WeeklyAuditReport {
  todayKey: string;
  current: WeeklyAuditPeriodSummary;
  previous: WeeklyAuditPeriodSummary;
  deltas: WeeklyAuditDeltaSummary;
  hasAnyData: boolean;
  clipboardText: string;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function getWorkingSets(sets: HevySet[]): HevySet[] {
  const nonWarmup = sets.filter(
    (s) => (s.setType ?? '').trim().toLowerCase() !== 'warmup',
  );
  return nonWarmup.length > 0 ? nonWarmup : sets;
}

function extractDaySaboteurs(log: DailyBiometricLog): string[] {
  const { harmful } = extractDayHabits(log);
  const saboteurs: string[] = [];
  const seen = new Set<string>();

  for (const h of harmful) {
    const key = h.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    saboteurs.push(h.trim());
  }

  if (log.vascularStressors === true) {
    const hasAlcoholOrNicotineOrStress = saboteurs.some((s) => {
      const low = s.toLowerCase();
      return (
        low.includes('алкохол') ||
        low.includes('никотин') ||
        low.includes('цигар') ||
        low.includes('стрес')
      );
    });
    if (!hasAlcoholOrNicotineOrStress) {
      const label = 'Съдови спирачки (алкохол/никотин/стрес)';
      if (!seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        saboteurs.push(label);
      }
    }
  }

  if (log.pornFree === false) {
    const label = 'Порно / допаминов срив';
    if (!seen.has(label.toLowerCase())) {
      seen.add(label.toLowerCase());
      saboteurs.push(label);
    }
  }

  return saboteurs;
}

function isLogViceFree(log: DailyBiometricLog): boolean {
  const hasHarmfulHabit = (log.completedHabits ?? []).some(
    (h) => classifyHabitPolarity(h) === 'harmful',
  );
  if (hasHarmfulHabit) return false;
  if (log.vascularStressors === true) return false;
  if (log.pornFree === false) return false;
  return true;
}

function computeAuditPeriod(params: {
  startDate: string;
  endDate: string;
  winsEndDate: string;
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  personalWins: PersonalWinEntry[];
}): WeeklyAuditPeriodSummary {
  const {
    startDate,
    endDate,
    winsEndDate,
    dailyLogs,
    hevyWorkouts,
    personalWins,
  } = params;

  const periodLogs = dailyLogs.filter(
    (d) => isValidDateKey(d.date) && d.date >= startDate && d.date <= endDate,
  );
  const periodWorkouts = hevyWorkouts.filter(
    (w) => isValidDateKey(w.date) && w.date >= startDate && w.date <= endDate,
  );
  const periodWins = personalWins
    .filter(
      (w) =>
        isValidDateKey(w.date) && w.date >= startDate && w.date <= winsEndDate,
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  let totalVolumeKg = 0;
  let totalWorkingSets = 0;
  for (const w of periodWorkouts) {
    let workoutCalcVol = 0;
    for (const ex of w.exercises) {
      const working = getWorkingSets(ex.sets);
      totalWorkingSets += working.length;
      for (const s of working) {
        const wt = s.weightKg ?? 0;
        const reps = s.reps ?? 0;
        if (wt > 0 && reps > 0) {
          workoutCalcVol += wt * reps;
        }
      }
    }
    totalVolumeKg += workoutCalcVol > 0 ? workoutCalcVol : w.totalVolumeKg ?? 0;
  }

  const sleepVals: number[] = [];
  const hrvVals: number[] = [];
  const rhrVals: number[] = [];
  const weightVals: number[] = [];

  let loggedHabitDays = 0;
  let viceFreeDays = 0;
  const saboteurCounts = new Map<string, { label: string; count: number }>();

  for (const log of periodLogs) {
    if (typeof log.weightKg === 'number' && Number.isFinite(log.weightKg) && log.weightKg > 0) {
      weightVals.push(log.weightKg);
    }
    if (typeof log.sleepHours === 'number' && Number.isFinite(log.sleepHours) && log.sleepHours > 0) {
      sleepVals.push(log.sleepHours);
    }
    if (typeof log.hrv === 'number' && Number.isFinite(log.hrv) && log.hrv > 0) {
      hrvVals.push(log.hrv);
    }
    if (typeof log.restingHr === 'number' && Number.isFinite(log.restingHr) && log.restingHr > 0) {
      rhrVals.push(log.restingHr);
    }

    loggedHabitDays += 1;
    if (isLogViceFree(log)) {
      viceFreeDays += 1;
    }

    const daySaboteurs = extractDaySaboteurs(log);
    for (const label of daySaboteurs) {
      const key = label.toLowerCase();
      const existing = saboteurCounts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        saboteurCounts.set(key, { label, count: 1 });
      }
    }
  }

  const saboteurs: WeeklyAuditSaboteurEntry[] = Array.from(saboteurCounts.values()).sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'bg'),
  );

  const avgSleepRaw = mean(sleepVals);
  const avgHrvRaw = mean(hrvVals);
  const avgRhrRaw = mean(rhrVals);
  const avgWeightRaw = mean(weightVals);

  return {
    startDate,
    endDate,
    workoutsCount: periodWorkouts.length,
    totalVolumeKg: Math.round(totalVolumeKg),
    totalWorkingSets,
    avgSleepHours: avgSleepRaw !== null ? round1(avgSleepRaw) : null,
    sleepSamples: sleepVals.length,
    avgHrvMs: avgHrvRaw !== null ? round1(avgHrvRaw) : null,
    hrvSamples: hrvVals.length,
    avgRhrBpm: avgRhrRaw !== null ? round1(avgRhrRaw) : null,
    rhrSamples: rhrVals.length,
    loggedHabitDays,
    viceFreeDays,
    viceFreePct:
      loggedHabitDays > 0 ? Math.round((viceFreeDays / loggedHabitDays) * 100) : null,
    topSaboteur: saboteurs.length > 0 ? saboteurs[0] : null,
    saboteurs,
    personalWins: periodWins,
    avgWeightKg: avgWeightRaw !== null ? round1(avgWeightRaw) : null,
  };
}

function formatSigned(val: number, unit: string = '', decimals: number = 0): string {
  const formatted = decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
  return `${val > 0 ? '+' : ''}${formatted}${unit}`;
}

function buildClipboardAuditText(params: {
  current: WeeklyAuditPeriodSummary;
  previous: WeeklyAuditPeriodSummary;
  deltas: WeeklyAuditDeltaSummary;
  nutritionGoal?: string;
}): string {
  const { current, previous, deltas, nutritionGoal } = params;

  const lines: string[] = [];
  lines.push(
    `📊 СЕДМИЧЕН АВТО-ОДИТ (${formatBgNumericDate(current.startDate)} – ${formatBgNumericDate(current.endDate)} vs ${formatBgNumericDate(previous.startDate)} – ${formatBgNumericDate(previous.endDate)})`,
  );

  if (nutritionGoal) {
    const goalLabel =
      nutritionGoal === 'recomp'
        ? 'Рекомпозиция (Auto-Recomp)'
        : nutritionGoal === 'lean_bulk'
          ? 'Чисто качване (Lean Bulk)'
          : nutritionGoal === 'cut'
            ? 'Изчистване (Cut)'
            : nutritionGoal;
    lines.push(`• Хранителна цел: ${goalLabel}`);
  }

  // 1. Workouts & Volume
  const volDeltaText =
    deltas.volumeDeltaPct !== null
      ? `${formatSigned(deltas.volumeDeltaKg, ' кг')} / ${formatSigned(deltas.volumeDeltaPct, '%', 1)}`
      : formatSigned(deltas.volumeDeltaKg, ' кг');
  lines.push(
    `• Тренировки и обем: ${current.workoutsCount} тр. (${formatSigned(deltas.workoutsDelta)}) | ${current.totalVolumeKg.toLocaleString('bg-BG')} кг обем (${volDeltaText}, предх.: ${previous.workoutsCount} тр. / ${previous.totalVolumeKg.toLocaleString('bg-BG')} кг)`,
  );

  // 2. Weight (if logged)
  if (current.avgWeightKg !== null) {
    const wtDeltaStr =
      deltas.weightDeltaKg !== null
        ? ` (${formatSigned(deltas.weightDeltaKg, ' кг', 1)} спрямо ${previous.avgWeightKg?.toFixed(1)} кг)`
        : '';
    lines.push(`• Средно тегло: ${current.avgWeightKg.toFixed(1)} кг${wtDeltaStr}`);
  }

  // 3. Sleep
  if (current.avgSleepHours !== null) {
    const sleepDeltaStr =
      deltas.sleepDeltaHours !== null
        ? ` (${formatSigned(deltas.sleepDeltaHours, ' ч', 1)}, предх.: ${previous.avgSleepHours?.toFixed(1)} ч)`
        : '';
    lines.push(`• Среден сън: ${current.avgSleepHours.toFixed(1)} ч${sleepDeltaStr}`);
  } else {
    lines.push('• Среден сън: няма данни');
  }

  // 4. HRV & RHR
  const hrvPart =
    current.avgHrvMs !== null
      ? `HRV ${current.avgHrvMs.toFixed(1)} ms${
          deltas.hrvDeltaMs !== null
            ? ` (${formatSigned(deltas.hrvDeltaMs, ' ms', 1)})`
            : ''
        }`
      : 'HRV —';
  const rhrPart =
    current.avgRhrBpm !== null
      ? `RHR ${current.avgRhrBpm.toFixed(1)} bpm${
          deltas.rhrDeltaBpm !== null
            ? ` (${formatSigned(deltas.rhrDeltaBpm, ' bpm', 1)})`
            : ''
        }`
      : 'RHR —';
  lines.push(`• Автономно възстановяване: ${hrvPart} | ${rhrPart}`);

  // 5. Vice-free %
  if (current.viceFreePct !== null) {
    const viceDeltaStr =
      deltas.viceFreePctDelta !== null
        ? ` (${formatSigned(deltas.viceFreePctDelta, '%')} спрямо ${previous.viceFreePct}%)`
        : '';
    lines.push(
      `• Дни без пороци: ${current.viceFreePct}% (${current.viceFreeDays}/${current.loggedHabitDays} дни)${viceDeltaStr}`,
    );
  } else {
    lines.push('• Дни без пороци: няма записани дни');
  }

  // 6. Top Saboteur
  if (current.topSaboteur) {
    const others = current.saboteurs
      .slice(1, 3)
      .map((s) => `${s.label} (${s.count}×)`)
      .join(', ');
    lines.push(
      `• Най-чест саботьор: ${current.topSaboteur.label} (${current.topSaboteur.count}×)${
        others ? ` · др.: ${others}` : ''
      }`,
    );
  } else if (current.loggedHabitDays > 0) {
    lines.push('• Най-чест саботьор: Няма (100% чиста седмица)');
  } else {
    lines.push('• Най-чест саботьор: няма данни');
  }

  // 7. Personal Wins
  if (current.personalWins.length > 0) {
    const winSnippets = current.personalWins
      .slice(0, 5)
      .map(
        (w) =>
          `[${PERSONAL_WIN_CATEGORY_LABELS[w.category]}] ${w.text}`,
      )
      .join('; ');
    lines.push(
      `• Лични победи (${current.personalWins.length}, ${formatSigned(deltas.personalWinsDelta)} vs предх.): ${winSnippets}`,
    );
  } else {
    lines.push(
      `• Лични победи: 0 записани (предх.: ${previous.personalWins.length})`,
    );
  }

  lines.push('');
  lines.push(
    'Анализирай кратко: 1) Къде е реалният прогрес, 2) Кой е главният риск/спирачка, 3) 3 конкретни корекции за следващите 7 дни.',
  );

  return lines.join('\n');
}

/**
 * Pure computational Weekly Auto-Audit (0 API).
 * Compares the last 7 completed days (yesterday backwards) against the preceding 7 days
 * across workouts & volume, average sleep, average HRV & RHR, % vice-free days,
 * most frequent saboteur, and recorded personal wins, returning structured metrics
 * and a concise text report ready to paste into external Gemini Pro chat.
 */
export function generateWeeklyAudit(data: WeeklyAuditInput): WeeklyAuditReport {
  const dailyLogs = data.dailyLogs ?? [];
  const hevyWorkouts = data.hevyWorkouts ?? [];
  const personalWins = data.personalWins ?? [];
  const todayKey =
    data.todayKey && isValidDateKey(data.todayKey)
      ? data.todayKey
      : getLocalDateKey();

  const currEnd = shiftDateKey(todayKey, -1);
  const currStart = shiftDateKey(todayKey, -7);
  const prevEnd = shiftDateKey(todayKey, -8);
  const prevStart = shiftDateKey(todayKey, -14);

  const current = computeAuditPeriod({
    startDate: currStart,
    endDate: currEnd,
    winsEndDate: todayKey,
    dailyLogs,
    hevyWorkouts,
    personalWins,
  });

  const previous = computeAuditPeriod({
    startDate: prevStart,
    endDate: prevEnd,
    winsEndDate: prevEnd,
    dailyLogs,
    hevyWorkouts,
    personalWins,
  });

  const workoutsDelta = current.workoutsCount - previous.workoutsCount;
  const volumeDeltaKg = current.totalVolumeKg - previous.totalVolumeKg;
  const volumeDeltaPct =
    previous.totalVolumeKg > 0
      ? round1(((current.totalVolumeKg - previous.totalVolumeKg) / previous.totalVolumeKg) * 100)
      : null;

  const sleepDeltaHours =
    current.avgSleepHours !== null && previous.avgSleepHours !== null
      ? round1(current.avgSleepHours - previous.avgSleepHours)
      : null;

  const hrvDeltaMs =
    current.avgHrvMs !== null && previous.avgHrvMs !== null
      ? round1(current.avgHrvMs - previous.avgHrvMs)
      : null;

  const rhrDeltaBpm =
    current.avgRhrBpm !== null && previous.avgRhrBpm !== null
      ? round1(current.avgRhrBpm - previous.avgRhrBpm)
      : null;

  const viceFreePctDelta =
    current.viceFreePct !== null && previous.viceFreePct !== null
      ? current.viceFreePct - previous.viceFreePct
      : null;

  const personalWinsDelta =
    current.personalWins.length - previous.personalWins.length;

  const weightDeltaKg =
    current.avgWeightKg !== null && previous.avgWeightKg !== null
      ? round1(current.avgWeightKg - previous.avgWeightKg)
      : null;

  const deltas: WeeklyAuditDeltaSummary = {
    workoutsDelta,
    volumeDeltaKg,
    volumeDeltaPct,
    sleepDeltaHours,
    hrvDeltaMs,
    rhrDeltaBpm,
    viceFreePctDelta,
    personalWinsDelta,
    weightDeltaKg,
  };

  const hasAnyData =
    current.loggedHabitDays > 0 ||
    current.workoutsCount > 0 ||
    current.personalWins.length > 0 ||
    previous.loggedHabitDays > 0 ||
    previous.workoutsCount > 0;

  const clipboardText = buildClipboardAuditText({
    current,
    previous,
    deltas,
    nutritionGoal: data.userSettings?.nutritionGoal,
  });

  return {
    todayKey,
    current,
    previous,
    deltas,
    hasAnyData,
    clipboardText,
  };
}
