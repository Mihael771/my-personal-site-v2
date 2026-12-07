import type {
  DailyBiometricLog,
  HevyWorkout,
  PersonalWinCategory,
  PersonalWinEntry,
} from '../types/fitness';
import { classifyHabitPolarity } from './habitBodyImpact';
import {
  buildAllWorkoutsHiddenPrIndex,
  type RecentHiddenPrEvent,
} from './hiddenProgressAndEnvironment';

export const PERSONAL_WIN_CATEGORIES: Array<{
  id: PersonalWinCategory;
  label: string;
  placeholderHint: string;
}> = [
  {
    id: 'social',
    label: 'Социална',
    placeholderHint: 'напр. Започнах разговор уверено, силна среща…',
  },
  {
    id: 'discipline',
    label: 'Дисциплина',
    placeholderHint: 'напр. Отказах изкушение, приключих важна задача навреме…',
  },
  {
    id: 'mindset',
    label: 'Нагласа',
    placeholderHint: 'напр. Останах спокоен под напрежение, фокусиран ден…',
  },
];

export const PERSONAL_WIN_CATEGORY_LABELS: Record<PersonalWinCategory, string> = {
  social: 'Социална',
  discipline: 'Дисциплина',
  mindset: 'Нагласа',
};

const VALID_WIN_CATEGORIES = new Set<PersonalWinCategory>([
  'social',
  'discipline',
  'mindset',
]);

function isValidYmd(dateKey: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey);
}

function shiftYmd(dateKey: string, deltaDays: number): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const mon = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${mon}-${d}`;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Sanitizes and normalizes `personalWins` before saving or after loading `database.json`.
 * Preserves backward compatibility by returning `undefined` when empty.
 */
export function sanitizePersonalWins(raw: unknown): PersonalWinEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;

  const seenIds = new Set<string>();
  const cleaned: PersonalWinEntry[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;

    const rawText = typeof rec.text === 'string' ? rec.text.replace(/\s+/g, ' ').trim() : '';
    if (!rawText) continue;
    const text = rawText.slice(0, 180);

    const rawDate = typeof rec.date === 'string' ? rec.date.trim() : '';
    if (!isValidYmd(rawDate)) continue;

    const rawCategory =
      typeof rec.category === 'string' ? rec.category.trim().toLowerCase() : '';
    const category: PersonalWinCategory = VALID_WIN_CATEGORIES.has(
      rawCategory as PersonalWinCategory,
    )
      ? (rawCategory as PersonalWinCategory)
      : 'mindset';

    const rawId = typeof rec.id === 'string' ? rec.id.trim() : '';
    const id = rawId || `win-${rawDate}-${i}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    cleaned.push({ id, date: rawDate, text, category });
  }

  if (cleaned.length === 0) return undefined;

  cleaned.sort((a, b) => b.date.localeCompare(a.date));
  return cleaned.slice(0, 250);
}

export function createPersonalWinEntry(params: {
  text: string;
  category: PersonalWinCategory;
  date: string;
}): PersonalWinEntry | null {
  const cleanText = params.text.replace(/\s+/g, ' ').trim().slice(0, 180);
  if (!cleanText || !isValidYmd(params.date)) return null;
  const id = `win-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    date: params.date,
    text: cleanText,
    category: params.category,
  };
}

export interface HighSleepHrvDay {
  date: string;
  sleepHours: number | null;
  hrv: number | null;
  sleepQuality: number | null;
  summary: string;
}

export interface MomentumReminderItem {
  id: string;
  source: 'win' | 'pr' | 'streak' | 'recovery';
  sourceLabel: string;
  date: string;
  title: string;
  detail: string;
}

export interface PersonalMomentumReport {
  weeklyPrs: RecentHiddenPrEvent[];
  recentPrs: RecentHiddenPrEvent[];
  viceFreeStreakDays: number;
  pornFreeStreakDays: number | null;
  cleanDaysLast14: number;
  loggedDaysLast14: number;
  baselineHrv30d: number | null;
  highSleepHrvDays30d: number;
  loggedDays30d: number;
  topSleepHrvDays: HighSleepHrvDay[];
  todayHrv: number | null;
  todaySleepHours: number | null;
  todaySleepQuality: number | null;
  isLowHrvToday: boolean;
  isLowEnergyToday: boolean;
  isLowDay: boolean;
  lowDayReasonText: string | null;
  resilienceReminders: MomentumReminderItem[];
}

function isDayCleanOfVices(log: DailyBiometricLog): boolean {
  const hasHarmfulHabit = (log.completedHabits ?? []).some(
    (h) => classifyHabitPolarity(h) === 'harmful',
  );
  if (hasHarmfulHabit) return false;
  if (log.vascularStressors === true) return false;
  if (log.pornFree === false) return false;
  return true;
}

export function computePersonalMomentumReport(params: {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  personalWins?: PersonalWinEntry[];
  todayKey: string;
  bodyWeightKg?: number | null;
  weeklyPrStartDate?: string;
  weeklyPrEndDate?: string;
}): PersonalMomentumReport {
  const {
    dailyLogs,
    hevyWorkouts,
    personalWins = [],
    todayKey,
    bodyWeightKg = null,
    weeklyPrStartDate,
    weeklyPrEndDate,
  } = params;

  // 1. PRs from Hevy workouts
  const prIndex = buildAllWorkoutsHiddenPrIndex(hevyWorkouts, bodyWeightKg);
  const recentPrs = prIndex.recentEvents.slice(0, 8);
  const weeklyPrs =
    weeklyPrStartDate && weeklyPrEndDate
      ? prIndex.recentEvents.filter(
          (ev) => ev.date >= weeklyPrStartDate && ev.date <= weeklyPrEndDate,
        )
      : recentPrs;

  // Map valid logs by date <= todayKey
  const byDate = new Map<string, DailyBiometricLog>();
  for (const log of dailyLogs) {
    if (isValidYmd(log.date) && log.date <= todayKey) {
      byDate.set(log.date, log);
    }
  }

  // 2. Active vice-free streaks (anchor today if logged, else yesterday so streak stays alive mid-day)
  const yesterdayKey = shiftYmd(todayKey, -1);
  const streakAnchor = byDate.has(todayKey)
    ? todayKey
    : byDate.has(yesterdayKey)
      ? yesterdayKey
      : null;

  let viceFreeStreakDays = 0;
  if (streakAnchor) {
    let cursor = streakAnchor;
    for (let i = 0; i < 365; i += 1) {
      const entry = byDate.get(cursor);
      if (!entry || !isDayCleanOfVices(entry)) break;
      viceFreeStreakDays += 1;
      cursor = shiftYmd(cursor, -1);
    }
  }

  const hasAnyPornTracking = dailyLogs.some((l) => typeof l.pornFree === 'boolean');
  let pornFreeStreakDays: number | null = null;
  if (hasAnyPornTracking && streakAnchor) {
    let streak = 0;
    let cursor = streakAnchor;
    for (let i = 0; i < 365; i += 1) {
      const entry = byDate.get(cursor);
      if (!entry || entry.pornFree === false) break;
      streak += 1;
      cursor = shiftYmd(cursor, -1);
    }
    pornFreeStreakDays = streak;
  } else if (hasAnyPornTracking) {
    pornFreeStreakDays = 0;
  }

  // Clean days in last 14 days
  const start14 = shiftYmd(todayKey, -13);
  let cleanDaysLast14 = 0;
  let loggedDaysLast14 = 0;
  for (const log of byDate.values()) {
    if (log.date >= start14 && log.date <= todayKey) {
      loggedDaysLast14 += 1;
      if (isDayCleanOfVices(log)) {
        cleanDaysLast14 += 1;
      }
    }
  }

  // 3. High Sleep / HRV days in last 30 days
  const start30 = shiftYmd(todayKey, -29);
  const logs30d = Array.from(byDate.values())
    .filter((l) => l.date >= start30 && l.date <= todayKey)
    .sort((a, b) => b.date.localeCompare(a.date));

  const priorHrvValues = logs30d
    .filter(
      (l) => l.date < todayKey && typeof l.hrv === 'number' && Number.isFinite(l.hrv) && l.hrv > 0,
    )
    .map((l) => l.hrv as number);
  const allHrvValues30d = logs30d
    .filter((l) => typeof l.hrv === 'number' && Number.isFinite(l.hrv) && l.hrv > 0)
    .map((l) => l.hrv as number);

  const hrvPool = priorHrvValues.length >= 3 ? priorHrvValues : allHrvValues30d;
  const baselineHrv30d =
    hrvPool.length > 0
      ? round1(hrvPool.reduce((sum, v) => sum + v, 0) / hrvPool.length)
      : null;

  const highDays: HighSleepHrvDay[] = [];
  for (const log of logs30d) {
    const sleep =
      typeof log.sleepHours === 'number' && Number.isFinite(log.sleepHours)
        ? round1(log.sleepHours)
        : null;
    const hrv =
      typeof log.hrv === 'number' && Number.isFinite(log.hrv) && log.hrv > 0
        ? round1(log.hrv)
        : null;
    const quality =
      typeof log.sleepQuality === 'number' && Number.isFinite(log.sleepQuality)
        ? log.sleepQuality
        : null;

    const strongSleep = sleep !== null && sleep >= 7.5 && (quality === null || quality >= 4);
    const strongHrv =
      hrv !== null &&
      ((baselineHrv30d !== null && hrv >= baselineHrv30d * 1.03) ||
        (baselineHrv30d === null && hrv >= 55));
    const balancedPeak =
      sleep !== null &&
      sleep >= 7.2 &&
      hrv !== null &&
      baselineHrv30d !== null &&
      hrv >= baselineHrv30d;

    if (strongSleep || strongHrv || balancedPeak) {
      const parts: string[] = [];
      if (sleep !== null) parts.push(`${sleep} ч сън`);
      if (hrv !== null) parts.push(`HRV ${hrv} ms`);
      if (quality !== null && quality >= 4 && parts.length < 2) {
        parts.push(`свежест ${quality}/5`);
      }
      highDays.push({
        date: log.date,
        sleepHours: sleep,
        hrv,
        sleepQuality: quality,
        summary: parts.join(' · '),
      });
    }
  }

  // 4. Low HRV or low energy check for today
  const todayLog = byDate.get(todayKey) ?? null;
  const todayHrv =
    todayLog && typeof todayLog.hrv === 'number' && Number.isFinite(todayLog.hrv) && todayLog.hrv > 0
      ? round1(todayLog.hrv)
      : null;
  const todaySleepHours =
    todayLog && typeof todayLog.sleepHours === 'number' && Number.isFinite(todayLog.sleepHours)
      ? round1(todayLog.sleepHours)
      : null;
  const todaySleepQuality =
    todayLog && typeof todayLog.sleepQuality === 'number' && Number.isFinite(todayLog.sleepQuality)
      ? todayLog.sleepQuality
      : null;
  const todayLibido =
    todayLog && typeof todayLog.libidoScore === 'number' && Number.isFinite(todayLog.libidoScore)
      ? todayLog.libidoScore
      : null;

  const isLowHrvToday =
    todayHrv !== null &&
    ((baselineHrv30d !== null && todayHrv < baselineHrv30d * 0.9) ||
      (baselineHrv30d === null && todayHrv < 40));

  const isLowEnergyToday =
    (todaySleepQuality !== null && todaySleepQuality <= 2) ||
    (todayLibido !== null && todayLibido <= 2) ||
    (todaySleepHours !== null && todaySleepHours < 6);

  const isLowDay = isLowHrvToday || isLowEnergyToday;

  const lowReasons: string[] = [];
  if (isLowHrvToday && todayHrv !== null) {
    lowReasons.push(
      baselineHrv30d !== null
        ? `HRV днес е ${todayHrv} ms (под средната база ${baselineHrv30d} ms)`
        : `HRV днес е по-нисък (${todayHrv} ms)`,
    );
  }
  if (todaySleepQuality !== null && todaySleepQuality <= 2) {
    lowReasons.push(`субективна енергия/свежест ${todaySleepQuality}/5`);
  }
  if (todayLibido !== null && todayLibido <= 2 && (todaySleepQuality === null || todaySleepQuality > 2)) {
    lowReasons.push(`ниска енергия/либидо (${todayLibido}/5)`);
  }
  if (todaySleepHours !== null && todaySleepHours < 6) {
    lowReasons.push(`по-кратък сън (${todaySleepHours} ч)`);
  }
  const lowDayReasonText = lowReasons.length > 0 ? lowReasons.join(' · ') : null;

  // Build 2–3 real past wins and PRs for resilience boost on low HRV/energy days
  const sortedWins = [...personalWins].sort((a, b) => b.date.localeCompare(a.date));
  const resilienceReminders: MomentumReminderItem[] = [];

  if (isLowDay) {
    // Interleave real personal wins and real Hevy PRs so both worlds appear
    const winQueue = sortedWins.slice(0, 3);
    const prQueue = recentPrs.slice(0, 3);
    let wi = 0;
    let pi = 0;

    while (resilienceReminders.length < 3 && (wi < winQueue.length || pi < prQueue.length)) {
      if (wi < winQueue.length && resilienceReminders.length < 3) {
        const w = winQueue[wi];
        wi += 1;
        resilienceReminders.push({
          id: `rem-win-${w.id}`,
          source: 'win',
          sourceLabel: `Лична победа · ${PERSONAL_WIN_CATEGORY_LABELS[w.category]}`,
          date: w.date,
          title: w.text,
          detail: 'Реална победа извън залата',
        });
      }
      if (pi < prQueue.length && resilienceReminders.length < 3) {
        const pr = prQueue[pi];
        pi += 1;
        resilienceReminders.push({
          id: `rem-pr-${pr.workoutId}-${pr.exerciseTitle}-${pi}`,
          source: 'pr',
          sourceLabel: 'Рекорд в Hevy (PR)',
          date: pr.date,
          title: pr.exerciseTitle,
          detail: pr.summaryText,
        });
      }
    }

    // If user has fewer than 2 wins+PRs, supplement with real recorded clean streak or peak sleep/HRV day
    if (resilienceReminders.length < 2 && viceFreeStreakDays >= 2) {
      resilienceReminders.push({
        id: 'rem-streak-clean',
        source: 'streak',
        sourceLabel: 'Активна серия без пороци',
        date: streakAnchor ?? todayKey,
        title: `${viceFreeStreakDays} поредни чисти дни`,
        detail: `${cleanDaysLast14}/${loggedDaysLast14} чисти дни в последните 14 дни`,
      });
    }

    if (resilienceReminders.length < 3 && highDays.length > 0) {
      const peak = highDays[0];
      resilienceReminders.push({
        id: `rem-recovery-${peak.date}`,
        source: 'recovery',
        sourceLabel: 'Силен възстановителен ден',
        date: peak.date,
        title: peak.summary,
        detail: `${highDays.length} силни сън/HRV дни за последните 30 дни`,
      });
    }
  }

  return {
    weeklyPrs,
    recentPrs,
    viceFreeStreakDays,
    pornFreeStreakDays,
    cleanDaysLast14,
    loggedDaysLast14,
    baselineHrv30d,
    highSleepHrvDays30d: highDays.length,
    loggedDays30d: logs30d.length,
    topSleepHrvDays: highDays.slice(0, 3),
    todayHrv,
    todaySleepHours,
    todaySleepQuality,
    isLowHrvToday,
    isLowEnergyToday,
    isLowDay,
    lowDayReasonText,
    resilienceReminders: resilienceReminders.slice(0, 3),
  };
}
