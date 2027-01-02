import type {
  AutoProteinApplyTrigger,
  AutoProteinConfig,
  DailyBiometricLog,
  DayLog,
  DiaryState,
  HevyWorkout,
  IllnessEpisode,
} from '../types/fitness';
import { sortDailyLogsNewestFirst } from './dailyLogs';

export const DEFAULT_AUTO_PROTEIN_GRAMS = 160;
export const DEFAULT_WORKOUT_DAY_PROTEIN_GRAMS = 170;
export const DEFAULT_REST_DAY_PROTEIN_GRAMS = 150;
export const DEFAULT_AUTO_PROTEIN_AFTER_HOUR = 20;
export const MAX_AUTO_PROTEIN_BACKFILL_DAYS = 366;

const VALID_TRIGGERS = new Set<AutoProteinApplyTrigger>([
  'immediately_today',
  'after_hour',
  'missed_days_only',
]);

const ISO_YMD_RX = /^\d{4}-\d{2}-\d{2}$/;

function isValidYmd(value: unknown): value is string {
  return typeof value === 'string' && ISO_YMD_RX.test(value.trim());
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

function clampProteinGrams(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 10 || num > 600) return undefined;
  return Math.round(num);
}

function clampHour(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return undefined;
  const rounded = Math.round(num);
  if (rounded < 0 || rounded > 23) return undefined;
  return rounded;
}

export function createDefaultAutoProteinConfig(
  suggestedGrams?: number,
): AutoProteinConfig {
  const baseGrams =
    clampProteinGrams(suggestedGrams) ?? DEFAULT_AUTO_PROTEIN_GRAMS;
  return {
    enabled: false,
    defaultProteinGrams: baseGrams,
    useSplitForWorkoutDays: false,
    workoutDayProteinGrams: Math.min(600, baseGrams + 10),
    restDayProteinGrams: Math.max(10, baseGrams - 10),
    applyTrigger: 'immediately_today',
    applyAfterHour: DEFAULT_AUTO_PROTEIN_AFTER_HOUR,
    pauseOnActiveIllness: false,
  };
}

export function sanitizeAutoProteinConfig(
  raw: unknown,
): AutoProteinConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<AutoProteinConfig>;

  const defaultProteinGrams =
    clampProteinGrams(obj.defaultProteinGrams) ?? DEFAULT_AUTO_PROTEIN_GRAMS;
  const useSplitForWorkoutDays = Boolean(obj.useSplitForWorkoutDays);
  const workoutDayProteinGrams = clampProteinGrams(obj.workoutDayProteinGrams);
  const restDayProteinGrams = clampProteinGrams(obj.restDayProteinGrams);

  const applyTrigger: AutoProteinApplyTrigger =
    typeof obj.applyTrigger === 'string' &&
    VALID_TRIGGERS.has(obj.applyTrigger as AutoProteinApplyTrigger)
      ? (obj.applyTrigger as AutoProteinApplyTrigger)
      : 'immediately_today';

  const applyAfterHour =
    clampHour(obj.applyAfterHour) ?? DEFAULT_AUTO_PROTEIN_AFTER_HOUR;
  const pauseOnActiveIllness = Boolean(obj.pauseOnActiveIllness);
  const enabledSinceDate = isValidYmd(obj.enabledSinceDate)
    ? obj.enabledSinceDate.trim()
    : undefined;

  return {
    enabled: Boolean(obj.enabled),
    defaultProteinGrams,
    ...(useSplitForWorkoutDays ? { useSplitForWorkoutDays: true } : {}),
    ...(workoutDayProteinGrams !== undefined ? { workoutDayProteinGrams } : {}),
    ...(restDayProteinGrams !== undefined ? { restDayProteinGrams } : {}),
    applyTrigger,
    ...(applyTrigger === 'after_hour' || obj.applyAfterHour !== undefined
      ? { applyAfterHour }
      : {}),
    ...(pauseOnActiveIllness ? { pauseOnActiveIllness: true } : {}),
    ...(enabledSinceDate ? { enabledSinceDate } : {}),
  };
}

export function resolveAutoProteinConfig(
  raw?: AutoProteinConfig | null,
  suggestedGrams?: number,
): AutoProteinConfig {
  const defaults = createDefaultAutoProteinConfig(suggestedGrams);
  if (!raw) return defaults;
  const clean = sanitizeAutoProteinConfig(raw);
  if (!clean) return defaults;
  return {
    ...defaults,
    ...clean,
    useSplitForWorkoutDays: Boolean(clean.useSplitForWorkoutDays),
    workoutDayProteinGrams:
      clean.workoutDayProteinGrams ??
      Math.min(600, clean.defaultProteinGrams + 10),
    restDayProteinGrams:
      clean.restDayProteinGrams ?? Math.max(10, clean.defaultProteinGrams - 10),
    applyAfterHour: clean.applyAfterHour ?? DEFAULT_AUTO_PROTEIN_AFTER_HOUR,
    pauseOnActiveIllness: Boolean(clean.pauseOnActiveIllness),
  };
}

export function isWorkoutDayOnDate(
  dateKey: string,
  hevyWorkouts?: HevyWorkout[],
  legacyLogs?: Record<string, DayLog>,
): boolean {
  if (Array.isArray(hevyWorkouts)) {
    for (const w of hevyWorkouts) {
      if (w?.date === dateKey) return true;
    }
  }
  const legacy = legacyLogs?.[dateKey];
  if (legacy && (legacy.trained === true || (legacy.muscles?.length ?? 0) > 0)) {
    return true;
  }
  return false;
}

export function isActiveIllnessOnDate(
  dateKey: string,
  illnessEpisodes?: IllnessEpisode[],
  dailyLog?: DailyBiometricLog | null,
): boolean {
  if (
    dailyLog &&
    typeof dailyLog.bodyTempC === 'number' &&
    Number.isFinite(dailyLog.bodyTempC) &&
    dailyLog.bodyTempC >= 37.5
  ) {
    return true;
  }
  if (!Array.isArray(illnessEpisodes) || illnessEpisodes.length === 0) {
    return false;
  }
  for (const ep of illnessEpisodes) {
    if (!ep || !isValidYmd(ep.startDate)) continue;
    if (ep.status === 'active') {
      if (dateKey >= ep.startDate && (!ep.endDate || dateKey <= ep.endDate)) {
        return true;
      }
    } else if (ep.status === 'resolved' && isValidYmd(ep.endDate)) {
      if (dateKey >= ep.startDate && dateKey <= ep.endDate) {
        return true;
      }
    }
  }
  return false;
}

export function resolveAutoProteinTargetForDate(params: {
  config: AutoProteinConfig;
  dateKey: string;
  hevyWorkouts?: HevyWorkout[];
  legacyLogs?: Record<string, DayLog>;
}): { grams: number; isWorkoutDay: boolean } {
  const { config, dateKey, hevyWorkouts, legacyLogs } = params;
  const isWorkoutDay = isWorkoutDayOnDate(dateKey, hevyWorkouts, legacyLogs);
  if (config.useSplitForWorkoutDays) {
    const target = isWorkoutDay
      ? config.workoutDayProteinGrams ?? config.defaultProteinGrams
      : config.restDayProteinGrams ?? config.defaultProteinGrams;
    return {
      grams: Math.round(target),
      isWorkoutDay,
    };
  }
  return {
    grams: Math.round(config.defaultProteinGrams),
    isWorkoutDay,
  };
}

export interface AutoProteinEligibilityResult {
  eligible: boolean;
  reason:
    | 'disabled'
    | 'invalid_amount'
    | 'future_date'
    | 'before_enabled_since'
    | 'user_skipped'
    | 'manual_value_present'
    | 'today_missed_days_only'
    | 'today_before_hour'
    | 'paused_illness'
    | 'eligible';
}

export function evaluateAutoProteinEligibilityForDate(params: {
  config?: AutoProteinConfig | null;
  dateKey: string;
  todayKey: string;
  currentHour: number;
  existingLog?: DailyBiometricLog | null;
  illnessEpisodes?: IllnessEpisode[];
  ignoreEnabledSince?: boolean;
}): AutoProteinEligibilityResult {
  const {
    config,
    dateKey,
    todayKey,
    currentHour,
    existingLog,
    illnessEpisodes,
    ignoreEnabledSince = false,
  } = params;

  if (!config || !config.enabled) {
    return { eligible: false, reason: 'disabled' };
  }
  if (!Number.isFinite(config.defaultProteinGrams) || config.defaultProteinGrams <= 0) {
    return { eligible: false, reason: 'invalid_amount' };
  }
  if (!isValidYmd(dateKey) || dateKey > todayKey) {
    return { eligible: false, reason: 'future_date' };
  }
  if (
    !ignoreEnabledSince &&
    isValidYmd(config.enabledSinceDate) &&
    dateKey < config.enabledSinceDate
  ) {
    return { eligible: false, reason: 'before_enabled_since' };
  }
  if (existingLog?.proteinAutoSkipped === true) {
    return { eligible: false, reason: 'user_skipped' };
  }
  if (
    existingLog?.proteinGrams !== undefined &&
    existingLog.proteinAutoFilled !== true
  ) {
    return { eligible: false, reason: 'manual_value_present' };
  }

  if (dateKey === todayKey) {
    if (config.applyTrigger === 'missed_days_only') {
      return { eligible: false, reason: 'today_missed_days_only' };
    }
    if (config.applyTrigger === 'after_hour') {
      const targetHour = config.applyAfterHour ?? DEFAULT_AUTO_PROTEIN_AFTER_HOUR;
      if (currentHour < targetHour) {
        return { eligible: false, reason: 'today_before_hour' };
      }
    }
  }

  if (
    config.pauseOnActiveIllness &&
    isActiveIllnessOnDate(dateKey, illnessEpisodes, existingLog)
  ) {
    return { eligible: false, reason: 'paused_illness' };
  }

  return { eligible: true, reason: 'eligible' };
}

export interface AutoProteinRolloverResult {
  state: DiaryState;
  changed: boolean;
  filledDates: string[];
  updatedDates: string[];
}

/**
 * Automatically fills missing `DailyBiometricLog.proteinGrams` entries from
 * `config.enabledSinceDate` (defaulting to `todayKey`) up to `todayKey`,
 * strictly respecting manual entries, `applyTrigger`, `pauseOnActiveIllness`,
 * and explicit user skips (`proteinAutoSkipped`).
 *
 * Also refreshes already auto-filled entries (`proteinAutoFilled === true`) if
 * their target grams changed (e.g. a workout was imported on that day under
 * workout/rest split mode, or the user updated their standard grams).
 */
export function applyAutoProteinRollover(
  state: DiaryState,
  todayKey: string,
  options?: {
    currentHour?: number;
    fromDateOverride?: string;
    nowIso?: string;
  },
): AutoProteinRolloverResult {
  const config = sanitizeAutoProteinConfig(state.autoProteinConfig);
  if (!config || !config.enabled || !isValidYmd(todayKey)) {
    return { state, changed: false, filledDates: [], updatedDates: [] };
  }

  const currentHour =
    options?.currentHour !== undefined
      ? options.currentHour
      : new Date().getHours();
  const nowIso = options?.nowIso ?? new Date().toISOString();

  const earliestAllowed = shiftYmd(todayKey, -(MAX_AUTO_PROTEIN_BACKFILL_DAYS - 1));
  const rawStart = options?.fromDateOverride ?? config.enabledSinceDate ?? todayKey;
  let startDate = isValidYmd(rawStart) ? rawStart.trim() : todayKey;
  if (startDate < earliestAllowed) {
    startDate = earliestAllowed;
  }
  if (startDate > todayKey) {
    return { state, changed: false, filledDates: [], updatedDates: [] };
  }

  const byDate = new Map<string, DailyBiometricLog>();
  for (const log of state.dailyLogs ?? []) {
    if (log && isValidYmd(log.date)) {
      byDate.set(log.date, log);
    }
  }

  const filledDates: string[] = [];
  const updatedDates: string[] = [];
  let cursor = startDate;
  let guard = 0;

  while (cursor <= todayKey && guard < MAX_AUTO_PROTEIN_BACKFILL_DAYS) {
    guard += 1;
    const existingLog = byDate.get(cursor);
    const eligibility = evaluateAutoProteinEligibilityForDate({
      config,
      dateKey: cursor,
      todayKey,
      currentHour,
      existingLog,
      illnessEpisodes: state.illnessEpisodes,
      ignoreEnabledSince: Boolean(options?.fromDateOverride),
    });

    if (eligibility.eligible) {
      const { grams } = resolveAutoProteinTargetForDate({
        config,
        dateKey: cursor,
        hevyWorkouts: state.hevyWorkouts,
        legacyLogs: state.logs,
      });

      if (!existingLog) {
        byDate.set(cursor, {
          date: cursor,
          proteinGrams: grams,
          proteinAutoFilled: true,
          completedHabits: [],
          updatedAt: nowIso,
        });
        filledDates.push(cursor);
      } else if (existingLog.proteinGrams === undefined) {
        byDate.set(cursor, {
          ...existingLog,
          proteinGrams: grams,
          proteinAutoFilled: true,
          updatedAt: nowIso,
        });
        filledDates.push(cursor);
      } else if (
        existingLog.proteinAutoFilled === true &&
        existingLog.proteinGrams !== grams
      ) {
        byDate.set(cursor, {
          ...existingLog,
          proteinGrams: grams,
          proteinAutoFilled: true,
          updatedAt: nowIso,
        });
        updatedDates.push(cursor);
      }
    }

    cursor = shiftYmd(cursor, 1);
  }

  const changed = filledDates.length > 0 || updatedDates.length > 0;
  if (!changed) {
    return { state, changed: false, filledDates: [], updatedDates: [] };
  }

  return {
    state: {
      ...state,
      dailyLogs: sortDailyLogsNewestFirst(Array.from(byDate.values())),
    },
    changed: true,
    filledDates,
    updatedDates,
  };
}

export function formatAutoProteinSummaryBg(
  config?: AutoProteinConfig | null,
): string {
  if (!config || !config.enabled) {
    return 'Изключено';
  }
  const amountPart = config.useSplitForWorkoutDays
    ? `${config.workoutDayProteinGrams ?? config.defaultProteinGrams} г трен. / ${config.restDayProteinGrams ?? config.defaultProteinGrams} г поч.`
    : `${config.defaultProteinGrams} г/ден`;
  const triggerPart =
    config.applyTrigger === 'after_hour'
      ? `след ${String(config.applyAfterHour ?? DEFAULT_AUTO_PROTEIN_AFTER_HOUR).padStart(2, '0')}:00 ч.`
      : config.applyTrigger === 'missed_days_only'
        ? 'само пропуснати дни'
        : 'веднага за днес';
  return `${amountPart} · ${triggerPart}`;
}
