import type {
  CustomExerciseMappings,
  DailyBiometricLog,
  DetailedMuscleId,
  HevyWorkout,
  MaleHealthDatePrepPlan,
  MorningErectionQuality,
  PerformanceStaminaLevel,
} from '../types/fitness';
import {
  DEFAULT_DAILY_STEPS_GOAL,
  isDateIncludedForEveningMetric,
} from './dailyLogs';
import {
  getWorkingSetsCount,
  resolveExerciseMuscles,
} from './exerciseMuscleEngine';
import { classifyHabitPolarity } from './habitBodyImpact';

export type ScoreTier = 'optimal' | 'good' | 'caution' | 'low';

export interface IndexPillarBreakdown {
  id: string;
  label: string;
  score: number; // 0-100
  weightPct: number;
  detail: string;
  status: ScoreTier;
}

export type TacticalUnloadStatus =
  | 'inactive'
  | 'not_done_yet'
  | 'window_open'
  | 'completed_optimal'
  | 'too_close'
  | 'borderline_early'
  | 'borderline_late'
  | 'porn_used'
  | 'multiple';

export interface TacticalUnloadAssessment {
  status: TacticalUnloadStatus;
  hoursBeforeDate: number | null;
  unloadTimeHm: string | null;
  headline: string;
  detail: string;
  penalizeReadiness: boolean;
}

export type DatePrepPhaseId =
  | 'inactive'
  | 'before_72h'
  | 't72_to_t24'
  | 't24_to_t6'
  | 't5_to_t3'
  | 't90m_to_t0'
  | 'passed';

export interface DatePrepHevyWorkoutFlag {
  workoutId: string;
  title: string;
  date: string;
  hoursBeforeDate: number;
  hasHeavyLegsOrBack: boolean;
  heavyMusclesLabels: string[];
  workingSets: number;
}

export interface DatePrepHevyCheck {
  status: 'ok' | 'caution' | 'warning';
  deadlineIso: string;
  deadlineLabel: string;
  heavyLegsOrBackWithin36h: boolean;
  anyWorkoutWithin48h: boolean;
  flaggedWorkouts: DatePrepHevyWorkoutFlag[];
  headline: string;
  detail: string;
}

export interface DatePrepEvaluation {
  enabled: boolean;
  targetDate: string;
  targetTimeHm: string;
  targetDateTimeMs: number | null;
  hoursUntilDate: number | null;
  activePhase: DatePrepPhaseId;
  isPlannedDateToday: boolean;
  hevyCheck: DatePrepHevyCheck | null;
  tacticalUnload: TacticalUnloadAssessment;
  hydrationTarget: {
    weightKg: number;
    isFallbackWeight: boolean;
    minMl: number;
    maxMl: number;
  };
}

export interface MaleHealthDailyPoint {
  date: string;
  shortLabel: string;
  hrv: number | null;
  restingHr: number | null;
  sleepHours: number | null;
  deepSleepPct: number | null;
  remSleepPct: number | null;
  morningErection: MorningErectionQuality | null;
  morningErectionScore: number | null; // 100 | 60 | 15
  libidoScore: number | null; // 1-5
  steps: number | null;
  sexCount: number;
  masturbationCount: number;
  pornFree: boolean;
  vascularStressors: boolean;
  pelvicFloorDone: boolean;
}

export interface EvaluatedSexSession {
  date: string;
  shortDate: string;
  sexCount: number;
  hardness: number | null;
  stamina: PerformanceStaminaLevel | null;
  compositeScore: number; // 0-100
  hoursSinceLastHevy: number | null;
  lastHevyWasLegsOrBack: boolean;
  hadSameDayUnload: boolean;
  unloadTimeHm: string | null;
  daysWithoutEjaculationBefore: number | null;
}

export interface PerformanceCalibrationSummary {
  totalEvaluatedSessions: number;
  avgHardness: number | null;
  peakStaminaCount: number;
  goodStaminaCount: number;
  lowStaminaCount: number;
  peakStaminaRatePct: number | null;
  bestHevyRestInsight: string;
  bestUnloadTimingInsight: string;
  recentSessions: EvaluatedSexSession[];
}

export interface T60PreDateWindow {
  isAutoActive: boolean;
  minutesUntilDate: number | null;
  tacticalSuggestedDone: boolean;
  tacticalHint: string;
}

export type PostDateRecoveryTriggerReason =
  | 'multiple_sex'
  | 'sex_and_short_sleep'
  | 'both';

export type PostDateRecoveryStartSource =
  | 'manual'
  | 'date_plan'
  | 'default_22'
  | 'log_updated'
  | 'current_time';

export interface PostDateRecoveryStage {
  id: 'prolactin_clear' | 'hevy_cns' | 'full_reserve';
  title: string;
  windowLabel: string;
  remainingHours: number;
  progressPct: number;
  isComplete: boolean;
  readyAtMs: number;
  readyAtLabel: string;
  statusLabel: string;
  detail: string;
}

export interface PostDateRecoveryReport {
  active: boolean;
  triggerDate: string | null;
  triggerSexCount: number;
  triggerSleepHours: number | null;
  triggerReason: PostDateRecoveryTriggerReason | null;
  triggerSummary: string;
  startTimeHm: string;
  startTimeSource: PostDateRecoveryStartSource;
  startMs: number | null;
  elapsedHours: number;
  overallProgressPct: number;
  stages: PostDateRecoveryStage[];
}

export interface MaleHealthAnalysisReport {
  todayKey: string;
  testosteronePotential: number; // 0-100
  testosteroneTier: ScoreTier;
  testosteroneLabel: string;
  testosteronePillars: IndexPillarBreakdown[];
  libidoCondition: number; // 0-100
  libidoTier: ScoreTier;
  libidoLabel: string;
  libidoPillars: IndexPillarBreakdown[];
  daysWithoutEjaculation: number | null;
  daysSinceLastSex: number | null;
  lastEjaculationDate: string | null;
  lastSexDate: string | null;
  prolactinCyclePhaseLabel: string;
  pelvicFloorSessionsLast7d: number;
  pelvicFloorWeeklyGoalMin: number;
  pelvicFloorWeeklyGoalMax: number;
  hrvBaseline30d: number | null;
  latestHrv: number | null;
  rhrBaseline30d: number | null;
  latestRhr: number | null;
  avgSleep7d: number | null;
  avgSteps7d: number | null;
  datePrep: DatePrepEvaluation;
  t60Window: T60PreDateWindow;
  postDateRecovery: PostDateRecoveryReport;
  series30d: MaleHealthDailyPoint[];
  calibration: PerformanceCalibrationSummary;
}

const HEAVY_LEGS_BACK_MUSCLES = new Set<DetailedMuscleId>([
  'quads',
  'hamstrings',
  'glutes',
  'lats',
  'traps_upper_back',
  'lower_back',
]);

const MUSCLE_SHORT_BG: Partial<Record<DetailedMuscleId, string>> = {
  quads: 'Квадрицепс',
  hamstrings: 'Задно бедро',
  glutes: 'Седалище',
  lats: 'Широк гръб',
  traps_upper_back: 'Горен гръб',
  lower_back: 'Кръст',
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((s, n) => s + n, 0) / nums.length;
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

function daysBetweenYmd(earlierYmd: string, laterYmd: string): number {
  const a = earlierYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const b = laterYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!a || !b) return 0;
  const d1 = new Date(Number(a[1]), Number(a[2]) - 1, Number(a[3]), 12, 0, 0);
  const d2 = new Date(Number(b[1]), Number(b[2]) - 1, Number(b[3]), 12, 0, 0);
  return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

function formatShortDayMonth(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}.${parts[1]}`;
}

function parseLocalDateTimeMs(ymd: string, timeHm: string): number | null {
  const dm = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tm = timeHm.match(/^(\d{1,2}):(\d{2})$/);
  if (!dm || !tm) return null;
  const dt = new Date(
    Number(dm[1]),
    Number(dm[2]) - 1,
    Number(dm[3]),
    Number(tm[1]),
    Number(tm[2]),
    0,
    0,
  );
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : null;
}

function parseWorkoutTimestampMs(workout: HevyWorkout): number | null {
  const candidates = [workout.endTime, workout.startTime];
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  // Fallback to 18:00 local time on workout.date
  return parseLocalDateTimeMs(workout.date, '18:00');
}

function formatDeadlineLabel(ms: number): string {
  const dt = new Date(ms);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return `${dd}.${mm} до ${hh}:${min}`;
}

function getLocalYmdFromMs(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalHmFromMs(ms: number): string {
  const dt = new Date(ms);
  const hh = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${min}`;
}

function formatRelativeDateTimeBg(targetMs: number, todayKey: string): string {
  const targetYmd = getLocalYmdFromMs(targetMs);
  const hm = getLocalHmFromMs(targetMs);
  const tomorrowKey = shiftYmd(todayKey, 1);
  const yesterdayKey = shiftYmd(todayKey, -1);
  if (targetYmd === todayKey) return `Днес в ${hm}`;
  if (targetYmd === tomorrowKey) return `Утре в ${hm}`;
  if (targetYmd === yesterdayKey) return `Вчера в ${hm}`;
  return `${formatShortDayMonth(targetYmd)} в ${hm}`;
}

function evaluateT60PreDateWindow(params: {
  datePrep: DatePrepEvaluation;
  nowMs: number;
}): T60PreDateWindow {
  const { datePrep, nowMs } = params;
  const minutesUntilDate =
    datePrep.enabled && datePrep.targetDateTimeMs !== null
      ? (datePrep.targetDateTimeMs - nowMs) / (1000 * 60)
      : null;

  const isAutoActive =
    minutesUntilDate !== null && minutesUntilDate <= 60 && minutesUntilDate >= -15;

  const tu = datePrep.tacticalUnload;
  let tacticalSuggestedDone = false;
  let tacticalHint = 'Изпълни еднократно разтоварване в T-5ч до T-3ч без порно или запази пълен заряд.';

  if (tu.status === 'completed_optimal') {
    tacticalSuggestedDone = true;
    tacticalHint = tu.unloadTimeHm
      ? `Отчетено тактическо разтоварване в ${tu.unloadTimeHm} (оптимален прозорец без порно).`
      : 'Отчетено тактическо разтоварване в оптималния прозорец без порно.';
  } else if (tu.status === 'too_close') {
    tacticalSuggestedDone = false;
    tacticalHint = 'Разтоварване под 2 ч преди срещата — фокусирай се върху почивка и парасимпатиков рестарт.';
  } else if (tu.status === 'porn_used') {
    tacticalSuggestedDone = false;
    tacticalHint = 'Засечено порно за деня — отдели пълните 5 мин за назално дишане преди срещата.';
  } else if (tu.status === 'not_done_yet' || tu.status === 'window_open') {
    tacticalSuggestedDone = true;
    tacticalHint = 'Запазен пълен заряд (без разтоварване в деня на срещата).';
  }

  return {
    isAutoActive,
    minutesUntilDate: minutesUntilDate !== null ? Math.round(minutesUntilDate) : null,
    tacticalSuggestedDone,
    tacticalHint,
  };
}

function evaluatePostDateRecovery(params: {
  logByDate: Map<string, DailyBiometricLog>;
  todayKey: string;
  datePrepPlan?: MaleHealthDatePrepPlan;
  nowMs: number;
}): PostDateRecoveryReport {
  const { logByDate, todayKey, datePrepPlan, nowMs } = params;
  const yesterdayKey = shiftYmd(todayKey, -1);
  const todayLog = logByDate.get(todayKey);
  const yesterdayLog = logByDate.get(yesterdayKey);

  interface TriggerCandidate {
    log: DailyBiometricLog;
    sexCount: number;
    shortSleepHours: number | null;
    reason: PostDateRecoveryTriggerReason;
  }

  function inspectDay(
    log: DailyBiometricLog | undefined,
    subsequentSleepLog: DailyBiometricLog | undefined,
  ): TriggerCandidate | null {
    if (!log) return null;
    const sexCount = log.sexCount ?? 0;
    if (sexCount < 1) return null;

    const multipleSex = sexCount >= 2;
    const sleepAfter =
      subsequentSleepLog?.sleepHours !== undefined && subsequentSleepLog.sleepHours > 0
        ? subsequentSleepLog.sleepHours
        : log.sleepHours !== undefined && log.sleepHours > 0
          ? log.sleepHours
          : null;
    const shortSleep = sleepAfter !== null && sleepAfter < 6.5;

    if (!multipleSex && !shortSleep) return null;

    const reason: PostDateRecoveryTriggerReason =
      multipleSex && shortSleep
        ? 'both'
        : multipleSex
          ? 'multiple_sex'
          : 'sex_and_short_sleep';

    return {
      log,
      sexCount,
      shortSleepHours: shortSleep ? round1(sleepAfter as number) : null,
      reason,
    };
  }

  // Priority: today's active trigger first, otherwise yesterday's (checking today's watch sleep first)
  const candidate =
    inspectDay(todayLog, todayLog) ?? inspectDay(yesterdayLog, todayLog);

  if (!candidate) {
    return {
      active: false,
      triggerDate: null,
      triggerSexCount: 0,
      triggerSleepHours: null,
      triggerReason: null,
      triggerSummary: '',
      startTimeHm: '22:00',
      startTimeSource: 'default_22',
      startMs: null,
      elapsedHours: 0,
      overallProgressPct: 0,
      stages: [],
    };
  }

  // Resolve start time:
  // 1) Manual sexTimeHm saved in database.json
  // 2) Planned date time if targetDate matches trigger date
  // 3) Default 22:00 on trigger date (if in the past), else log.updatedAt local time (if same day & in past), else current local time
  let startTimeHm = '22:00';
  let startTimeSource: PostDateRecoveryStartSource = 'default_22';
  let startMs: number | null = null;

  if (candidate.log.sexTimeHm) {
    const parsed = parseLocalDateTimeMs(candidate.log.date, candidate.log.sexTimeHm);
    if (parsed !== null) {
      startTimeHm = candidate.log.sexTimeHm;
      startTimeSource = 'manual';
      startMs = parsed;
    }
  }

  if (
    startMs === null &&
    datePrepPlan &&
    datePrepPlan.targetDate === candidate.log.date &&
    datePrepPlan.targetTimeHm
  ) {
    const parsed = parseLocalDateTimeMs(candidate.log.date, datePrepPlan.targetTimeHm);
    if (parsed !== null && parsed <= nowMs) {
      startTimeHm = datePrepPlan.targetTimeHm;
      startTimeSource = 'date_plan';
      startMs = parsed;
    }
  }

  if (startMs === null) {
    const default22Ms = parseLocalDateTimeMs(candidate.log.date, '22:00');
    if (default22Ms !== null && default22Ms <= nowMs) {
      startTimeHm = '22:00';
      startTimeSource = 'default_22';
      startMs = default22Ms;
    } else if (candidate.log.updatedAt) {
      const updatedMs = Date.parse(candidate.log.updatedAt);
      if (
        Number.isFinite(updatedMs) &&
        updatedMs <= nowMs &&
        getLocalYmdFromMs(updatedMs) === candidate.log.date
      ) {
        startTimeHm = getLocalHmFromMs(updatedMs);
        startTimeSource = 'log_updated';
        startMs = parseLocalDateTimeMs(candidate.log.date, startTimeHm) ?? updatedMs;
      }
    }
  }

  if (startMs === null) {
    startTimeHm = getLocalHmFromMs(nowMs);
    startTimeSource = 'current_time';
    startMs = nowMs;
  }

  const elapsedHours = Math.max(0, (nowMs - startMs) / (1000 * 60 * 60));

  // Auto-deactivate once the 48-hour recovery window has elapsed
  if (elapsedHours >= 48) {
    return {
      active: false,
      triggerDate: candidate.log.date,
      triggerSexCount: candidate.sexCount,
      triggerSleepHours: candidate.shortSleepHours,
      triggerReason: candidate.reason,
      triggerSummary: '',
      startTimeHm,
      startTimeSource,
      startMs,
      elapsedHours: round1(elapsedHours),
      overallProgressPct: 100,
      stages: [],
    };
  }

  const dayLabel =
    candidate.log.date === todayKey
      ? 'Днес'
      : `Вчера (${formatShortDayMonth(candidate.log.date)})`;
  const triggerParts: string[] = [];
  if (candidate.sexCount >= 2) {
    triggerParts.push(`${candidate.sexCount} акта (${dayLabel})`);
  } else {
    triggerParts.push(`Секс (${dayLabel})`);
  }
  if (candidate.shortSleepHours !== null) {
    triggerParts.push(`сън ${candidate.shortSleepHours} ч (< 6.5 ч)`);
  }
  const triggerSummary = triggerParts.join(' + ');

  const ms24h = startMs + 24 * 60 * 60 * 1000;
  const ms48h = startMs + 48 * 60 * 60 * 1000;
  const rem24 = Math.max(0, 24 - elapsedHours);
  const rem48 = Math.max(0, 48 - elapsedHours);
  const prog24 = clamp(Math.round((elapsedHours / 24) * 100), 0, 100);
  const prog48 = clamp(Math.round((elapsedHours / 48) * 100), 0, 100);
  const past24 = elapsedHours >= 24;

  const ready24Label = formatRelativeDateTimeBg(ms24h, todayKey);
  const ready48Label = formatRelativeDateTimeBg(ms48h, todayKey);

  const stages: PostDateRecoveryStage[] = [
    {
      id: 'prolactin_clear',
      title: 'Пролактиново изчистване',
      windowLabel: '0–24 ч',
      remainingHours: rem24,
      progressPct: prog24,
      isComplete: past24,
      readyAtMs: ms24h,
      readyAtLabel: ready24Label,
      statusLabel: past24 ? 'Изчистен баланс' : 'Активно изчистване',
      detail: past24
        ? 'Допаминовият и пролактиновият баланс са нормализирани.'
        : `Нормализиране на допаминовия и пролактиновия баланс · ${ready24Label}.`,
    },
    {
      id: 'hevy_cns',
      title: 'Готовност за Hevy (ЦНС защита)',
      windowLabel: 'Първи 24 ч',
      remainingHours: rem24,
      progressPct: prog24,
      isComplete: past24,
      readyAtMs: ms24h,
      readyAtLabel: ready24Label,
      statusLabel: past24 ? 'Готов за тежък Hevy' : 'Пропусни тежки базови',
      detail: past24
        ? candidate.shortSleepHours !== null
          ? `24-часовата ЦНС защита приключи (${ready24Label}). Приоритет за качествен сън тази нощ след ${candidate.shortSleepHours} ч.`
          : `Готов си за тежки базови упражнения в Hevy (от ${ready24Label}).`
        : `Пропусни тежки базови (клек, тяга, лежанка) до ${ready24Label}. Заложи на леко движение или почивка.`,
    },
    {
      id: 'full_reserve',
      title: 'Връщане на 100% резерв',
      windowLabel: '24–48 ч',
      remainingHours: rem48,
      progressPct: prog48,
      isComplete: false,
      readyAtMs: ms48h,
      readyAtLabel: ready48Label,
      statusLabel: past24 ? 'Финално презареждане' : 'В процес (24–48 ч)',
      detail: `Пълно възстановяване на хормоналния и съдовия капацитет за следваща среща · ${ready48Label}.`,
    },
  ];

  return {
    active: true,
    triggerDate: candidate.log.date,
    triggerSexCount: candidate.sexCount,
    triggerSleepHours: candidate.shortSleepHours,
    triggerReason: candidate.reason,
    triggerSummary,
    startTimeHm,
    startTimeSource,
    startMs,
    elapsedHours: round1(elapsedHours),
    overallProgressPct: prog48,
    stages,
  };
}

export function getScoreTier(score: number): ScoreTier {
  if (score >= 82) return 'optimal';
  if (score >= 66) return 'good';
  if (score >= 48) return 'caution';
  return 'low';
}

export function getTestosteroneTierLabel(tier: ScoreTier): string {
  switch (tier) {
    case 'optimal':
      return 'Пиков потенциал';
    case 'good':
      return 'Стабилен тонус';
    case 'caution':
      return 'Умерен спад';
    case 'low':
      return 'Нужда от възстановяване';
  }
}

export function getLibidoTierLabel(tier: ScoreTier): string {
  switch (tier) {
    case 'optimal':
      return 'Отлична кондиция';
    case 'good':
      return 'Добра готовност';
    case 'caution':
      return 'Понижен кръвоток';
    case 'low':
      return 'Съдов / ЦНС стрес';
  }
}

function hasVascularStressorInLog(log: DailyBiometricLog | undefined): boolean {
  if (!log) return false;
  if (log.vascularStressors === true) return true;
  if (log.vascularStressors === false) return false;
  return log.completedHabits.some((h) => {
    if (classifyHabitPolarity(h) !== 'harmful') return false;
    const low = h.toLowerCase();
    return (
      low.includes('алкохол') ||
      low.includes('alcohol') ||
      low.includes('никотин') ||
      low.includes('цигар') ||
      low.includes('вейп') ||
      low.includes('iqos') ||
      low.includes('стрес') ||
      low.includes('stress')
    );
  });
}

function erectionToScore(q: MorningErectionQuality | undefined): number | null {
  if (q === 'strong') return 100;
  if (q === 'moderate') return 60;
  if (q === 'none') return 15;
  return null;
}

function staminaToScore(s: PerformanceStaminaLevel | undefined): number | null {
  if (s === 'peak') return 100;
  if (s === 'good') return 74;
  if (s === 'low') return 35;
  return null;
}

function classifyWorkoutLegsOrBack(
  workout: HevyWorkout,
  customMappings?: CustomExerciseMappings,
): { hasHeavyLegsOrBack: boolean; heavyMusclesLabels: string[]; workingSets: number } {
  let legsBackSets = 0;
  let totalWorkingSets = 0;
  const hitMuscles = new Set<DetailedMuscleId>();

  for (const ex of workout.exercises) {
    const setsCount = Math.max(1, getWorkingSetsCount(ex.sets));
    totalWorkingSets += setsCount;
    const resolved = resolveExerciseMuscles(ex.title, customMappings);
    const primaryHits = resolved.primary.filter((m) => HEAVY_LEGS_BACK_MUSCLES.has(m));
    const secondaryHits = resolved.secondary.filter((m) =>
      m === 'lower_back' || m === 'hamstrings' || m === 'glutes',
    );
    if (primaryHits.length > 0) {
      legsBackSets += setsCount;
      for (const m of primaryHits) hitMuscles.add(m);
    } else if (secondaryHits.length > 0) {
      legsBackSets += setsCount * 0.5;
      for (const m of secondaryHits) hitMuscles.add(m);
    }
  }

  const hasHeavyLegsOrBack =
    legsBackSets >= 4 || (legsBackSets >= 3 && workout.totalVolumeKg >= 2500);
  const heavyMusclesLabels = Array.from(hitMuscles)
    .map((m) => MUSCLE_SHORT_BG[m])
    .filter((x): x is string => Boolean(x));

  return {
    hasHeavyLegsOrBack,
    heavyMusclesLabels,
    workingSets: totalWorkingSets,
  };
}

function evaluateTacticalUnload(params: {
  datePrepPlan?: MaleHealthDatePrepPlan;
  targetDayLog?: DailyBiometricLog;
  hoursUntilDate: number | null;
}): TacticalUnloadAssessment {
  const { datePrepPlan, targetDayLog, hoursUntilDate } = params;

  if (!datePrepPlan || !datePrepPlan.enabled) {
    return {
      status: 'inactive',
      hoursBeforeDate: null,
      unloadTimeHm: null,
      headline: 'Режимът „Подготовка за среща“ е изключен',
      detail: 'Включи режима и задай час на срещата, за да се активира тактическият прозорец (3–6 ч преди срещата).',
      penalizeReadiness: true,
    };
  }

  const targetMs = parseLocalDateTimeMs(
    datePrepPlan.targetDate,
    datePrepPlan.targetTimeHm,
  );
  const mCount = targetDayLog?.masturbationCount ?? 0;
  const pornUsed = targetDayLog?.pornFree === false;
  const unloadTimeHm = targetDayLog?.masturbationTimeHm ?? null;

  if (mCount === 0) {
    if (hoursUntilDate !== null && hoursUntilDate <= 6 && hoursUntilDate >= 2.5) {
      return {
        status: 'window_open',
        hoursBeforeDate: null,
        unloadTimeHm: null,
        headline: 'Тактическият прозорец (T-5ч до T-3ч) е отворен',
        detail:
          'Еднократно разтоварване без порно в прозореца 3 до 6 ч преди срещата подобрява контрола вечерта без наказание за индекса.',
        penalizeReadiness: false,
      };
    }
    return {
      status: 'not_done_yet',
      hoursBeforeDate: null,
      unloadTimeHm: null,
      headline: 'Изчакване на тактическия прозорец',
      detail:
        'Запази пълен покой до 3–6 ч преди срещата. Еднократното разтоварване без порно тогава няма да свали готовността.',
      penalizeReadiness: false,
    };
  }

  if (pornUsed) {
    return {
      status: 'porn_used',
      hoursBeforeDate: null,
      unloadTimeHm,
      headline: 'Отбелязано е порно в деня на срещата',
      detail:
        'Порнографията притъпява допаминовата чувствителност за реалния контакт. Изключи екраните и направи 5-минутния дихателен рестарт.',
      penalizeReadiness: true,
    };
  }

  if (mCount > 1) {
    return {
      status: 'multiple',
      hoursBeforeDate: null,
      unloadTimeHm,
      headline: `Отбелязани ${mCount} разтоварвания в деня на срещата`,
      detail:
        'Повече от 1 еякулация в деня на срещата качва пролактина. Осигури си почивка, спокойствие и хидратация.',
      penalizeReadiness: true,
    };
  }

  // mCount === 1 && !pornUsed
  if (targetMs !== null && unloadTimeHm) {
    const unloadMs = parseLocalDateTimeMs(datePrepPlan.targetDate, unloadTimeHm);
    if (unloadMs !== null) {
      const diffHours = round1((targetMs - unloadMs) / (1000 * 60 * 60));

      if (diffHours >= 3 && diffHours <= 6) {
        return {
          status: 'completed_optimal',
          hoursBeforeDate: diffHours,
          unloadTimeHm,
          headline: `Завършен тактически ход за издръжливост (${diffHours} ч преди срещата)`,
          detail:
            'Отбелязано е 1 чисто разтоварване без порно в оптималния 3–6 ч прозорец — индексът на готовност НЕ се наказва.',
          penalizeReadiness: false,
        };
      }

      if (diffHours >= 0 && diffHours < 2) {
        return {
          status: 'too_close',
          hoursBeforeDate: diffHours,
          unloadTimeHm,
          headline: `Разтоварване под 2 ч преди срещата (${diffHours} ч преди часа)`,
          detail:
            'Твърде близо до срещата — фокусирай се върху пълна почивка, бавно назално дишане (4/7 сек) и умерена хидратация с вода.',
          penalizeReadiness: true,
        };
      }

      if (diffHours >= 2 && diffHours < 3) {
        return {
          status: 'borderline_late',
          hoursBeforeDate: diffHours,
          unloadTimeHm,
          headline: `Леко късно разтоварване (${diffHours} ч преди срещата)`,
          detail:
            'Близо е до оптималния прозорец (3–6 ч). Дай на тялото спокоен ритъм, лека хидратация и избягвай стрес до срещата.',
          penalizeReadiness: false,
        };
      }

      if (diffHours > 6) {
        return {
          status: 'borderline_early',
          hoursBeforeDate: diffHours,
          unloadTimeHm,
          headline: `Ранно чисто разтоварване (${diffHours} ч преди срещата)`,
          detail:
            'Направено е по-рано от 6 ч преди часа — достатъчно време за пълно възстановяване на пролактина и допамина.',
          penalizeReadiness: false,
        };
      }
    }
  }

  // Fallback when 1 clean masturbation is logged on target date without an explicit HH:MM
  return {
    status: 'completed_optimal',
    hoursBeforeDate: null,
    unloadTimeHm: null,
    headline: 'Завършен тактически ход за издръжливост (без порно)',
    detail:
      'Въведи точния час на разтоварването (ЧЧ:ММ), за да се провери прецизно 3–6 часовият прозорец.',
    penalizeReadiness: false,
  };
}

function evaluateDatePrepHevy(params: {
  hevyWorkouts: HevyWorkout[];
  customExerciseMappings?: CustomExerciseMappings;
  targetDateTimeMs: number;
}): DatePrepHevyCheck {
  const { hevyWorkouts, customExerciseMappings, targetDateTimeMs } = params;
  const deadlineMs = targetDateTimeMs - 48 * 60 * 60 * 1000;
  const deadlineIso = new Date(deadlineMs).toISOString();
  const deadlineLabel = formatDeadlineLabel(deadlineMs);

  const flaggedWorkouts: DatePrepHevyWorkoutFlag[] = [];

  for (const w of hevyWorkouts) {
    const wMs = parseWorkoutTimestampMs(w);
    if (wMs === null) continue;
    const hoursBefore = round1((targetDateTimeMs - wMs) / (1000 * 60 * 60));
    if (hoursBefore >= -2 && hoursBefore <= 72) {
      const cls = classifyWorkoutLegsOrBack(w, customExerciseMappings);
      flaggedWorkouts.push({
        workoutId: w.id,
        title: w.title,
        date: w.date,
        hoursBeforeDate: Math.max(0, hoursBefore),
        hasHeavyLegsOrBack: cls.hasHeavyLegsOrBack,
        heavyMusclesLabels: cls.heavyMusclesLabels,
        workingSets: cls.workingSets,
      });
    }
  }

  flaggedWorkouts.sort((a, b) => a.hoursBeforeDate - b.hoursBeforeDate);

  const heavyLegsBack36 = flaggedWorkouts.filter(
    (f) => f.hasHeavyLegsOrBack && f.hoursBeforeDate <= 36,
  );
  const workoutsWithin48 = flaggedWorkouts.filter((f) => f.hoursBeforeDate <= 48);

  if (heavyLegsBack36.length > 0) {
    const first = heavyLegsBack36[0];
    const musclesText =
      first.heavyMusclesLabels.length > 0
        ? ` (${first.heavyMusclesLabels.slice(0, 3).join(', ')})`
        : '';
    return {
      status: 'warning',
      deadlineIso,
      deadlineLabel,
      heavyLegsOrBackWithin36h: true,
      anyWorkoutWithin48h: true,
      flaggedWorkouts,
      headline: `Предупреждение: Тежки крака/гръб на T-${first.hoursBeforeDate}ч`,
      detail: `Засечена е тренировка „${first.title}“${musclesText} в последните 36 ч преди срещата. Тежкият обем за крака и гръб натоварва ЦНС — мини на пълен покой от залата, сън 8 ч и леки разходки.`,
    };
  }

  if (workoutsWithin48.length > 0) {
    const first = workoutsWithin48[0];
    return {
      status: 'caution',
      deadlineIso,
      deadlineLabel,
      heavyLegsOrBackWithin36h: false,
      anyWorkoutWithin48h: true,
      flaggedWorkouts,
      headline: `Засечена тренировка след T-48ч („${first.title}“ на T-${first.hoursBeforeDate}ч)`,
      detail: `Не са засечени тежки крака/гръб в последните 36 ч, но препоръчителният краен срок за последна тежка тренировка е ${deadlineLabel}. Запази оставащото време за възстановяване.`,
    };
  }

  return {
    status: 'ok',
    deadlineIso,
    deadlineLabel,
    heavyLegsOrBackWithin36h: false,
    anyWorkoutWithin48h: false,
    flaggedWorkouts,
    headline: 'ЦНС е чиста от тежко Hevy натоварване',
    detail: `Няма тежки тренировки в последните 48 ч преди срещата. Краен срок за последна тежка тренировка: ${deadlineLabel}.`,
  };
}

function resolveDatePrepPhase(hoursUntilDate: number | null): DatePrepPhaseId {
  if (hoursUntilDate === null) return 'inactive';
  if (hoursUntilDate < -1) return 'passed';
  if (hoursUntilDate > 72) return 'before_72h';
  if (hoursUntilDate > 24) return 't72_to_t24';
  if (hoursUntilDate > 6) return 't24_to_t6';
  if (hoursUntilDate > 1.5) return 't5_to_t3';
  return 't90m_to_t0';
}

function computeCalibrationSummary(params: {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  customExerciseMappings?: CustomExerciseMappings;
}): PerformanceCalibrationSummary {
  const { dailyLogs, hevyWorkouts, customExerciseMappings } = params;

  const sortedAsc = [...dailyLogs].sort((a, b) => a.date.localeCompare(b.date));
  const workoutsWithMs = hevyWorkouts
    .map((w) => ({
      workout: w,
      ms: parseWorkoutTimestampMs(w),
      cls: classifyWorkoutLegsOrBack(w, customExerciseMappings),
    }))
    .filter((item): item is { workout: HevyWorkout; ms: number; cls: ReturnType<typeof classifyWorkoutLegsOrBack> } =>
      item.ms !== null,
    )
    .sort((a, b) => a.ms - b.ms);

  const sessions: EvaluatedSexSession[] = [];
  let prevEjacDate: string | null = null;

  for (const log of sortedAsc) {
    const sexCount = log.sexCount ?? 0;
    const mastCount = log.masturbationCount ?? 0;

    if (
      sexCount >= 1 &&
      (log.performanceHardness !== undefined || log.performanceStamina !== undefined)
    ) {
      const hScore =
        log.performanceHardness !== undefined
          ? clamp((log.performanceHardness / 5) * 100, 20, 100)
          : null;
      const sScore = staminaToScore(log.performanceStamina);
      const compositeScore = Math.round(
        hScore !== null && sScore !== null
          ? hScore * 0.55 + sScore * 0.45
          : (hScore ?? sScore ?? 65),
      );

      // Assume evening performance around 21:00 local time for rest-hours estimation
      const sexDayMs = parseLocalDateTimeMs(log.date, '21:00');
      let hoursSinceLastHevy: number | null = null;
      let lastHevyWasLegsOrBack = false;
      if (sexDayMs !== null) {
        let bestWorkout: (typeof workoutsWithMs)[number] | null = null;
        for (const w of workoutsWithMs) {
          if (w.ms <= sexDayMs) {
            bestWorkout = w;
          } else {
            break;
          }
        }
        if (bestWorkout) {
          hoursSinceLastHevy = round1((sexDayMs - bestWorkout.ms) / (1000 * 60 * 60));
          lastHevyWasLegsOrBack = bestWorkout.cls.hasHeavyLegsOrBack;
        }
      }

      const daysWithoutEjaculationBefore =
        prevEjacDate !== null ? Math.max(0, daysBetweenYmd(prevEjacDate, log.date)) : null;

      sessions.push({
        date: log.date,
        shortDate: formatShortDayMonth(log.date),
        sexCount,
        hardness: log.performanceHardness ?? null,
        stamina: log.performanceStamina ?? null,
        compositeScore,
        hoursSinceLastHevy,
        lastHevyWasLegsOrBack,
        hadSameDayUnload: mastCount >= 1,
        unloadTimeHm: mastCount >= 1 ? (log.masturbationTimeHm ?? null) : null,
        daysWithoutEjaculationBefore,
      });
    }

    if (sexCount > 0 || mastCount > 0) {
      prevEjacDate = log.date;
    }
  }

  const totalEvaluatedSessions = sessions.length;
  const hardnessVals = sessions
    .map((s) => s.hardness)
    .filter((v): v is number => v !== null);
  const avgHardness = hardnessVals.length > 0 ? round1(avg(hardnessVals) as number) : null;

  const peakStaminaCount = sessions.filter((s) => s.stamina === 'peak').length;
  const goodStaminaCount = sessions.filter((s) => s.stamina === 'good').length;
  const lowStaminaCount = sessions.filter((s) => s.stamina === 'low').length;
  const staminaLoggedCount = peakStaminaCount + goodStaminaCount + lowStaminaCount;
  const peakStaminaRatePct =
    staminaLoggedCount > 0
      ? Math.round((peakStaminaCount / staminaLoggedCount) * 100)
      : null;

  // Insight 1: Best Hevy rest window
  let bestHevyRestInsight =
    'Запиши поне 2 оценки след секс (твърдост и издръжливост), за да калибрираш оптималната почивка след Hevy.';

  const withHevy = sessions.filter((s) => s.hoursSinceLastHevy !== null);
  if (withHevy.length >= 2) {
    const buckets = [
      {
        label: 'под 24 ч след тренировка',
        items: withHevy.filter((s) => (s.hoursSinceLastHevy as number) < 24),
      },
      {
        label: '24–48 ч почивка от Hevy',
        items: withHevy.filter(
          (s) =>
            (s.hoursSinceLastHevy as number) >= 24 &&
            (s.hoursSinceLastHevy as number) <= 48,
        ),
      },
      {
        label: '48+ ч почивка от Hevy',
        items: withHevy.filter((s) => (s.hoursSinceLastHevy as number) > 48),
      },
    ].filter((b) => b.items.length > 0);

    if (buckets.length > 0) {
      buckets.sort(
        (a, b) =>
          (avg(b.items.map((x) => x.compositeScore)) ?? 0) -
          (avg(a.items.map((x) => x.compositeScore)) ?? 0),
      );
      const best = buckets[0];
      const bestAvg = Math.round(avg(best.items.map((x) => x.compositeScore)) ?? 0);
      bestHevyRestInsight = `Най-силно представяне при ${best.label}: средна оценка ${bestAvg}/100 (от ${best.items.length} ${best.items.length === 1 ? 'сесия' : 'сесии'}).`;
    }
  } else if (withHevy.length === 1) {
    const s = withHevy[0];
    bestHevyRestInsight = `Първа калибрационна точка: ${s.compositeScore}/100 при ${s.hoursSinceLastHevy} ч след последната Hevy тренировка. Добави още 1–2 оценки за сравнение.`;
  }

  // Insight 2: Tactical unload timing vs abstinence
  let bestUnloadTimingInsight =
    'Отбелязвай часа на тактическото разтоварване (когато го правиш), за да видиш кой прозорец ти дава най-добър контрол.';

  if (sessions.length >= 2) {
    const withUnload = sessions.filter((s) => s.hadSameDayUnload);
    const withoutUnload = sessions.filter((s) => !s.hadSameDayUnload);

    if (withUnload.length > 0 && withoutUnload.length > 0) {
      const avgWith = Math.round(avg(withUnload.map((x) => x.compositeScore)) ?? 0);
      const avgWithout = Math.round(
        avg(withoutUnload.map((x) => x.compositeScore)) ?? 0,
      );
      const bestTimed = withUnload
        .filter((s) => s.unloadTimeHm)
        .sort((a, b) => b.compositeScore - a.compositeScore)[0];
      const timeNote = bestTimed?.unloadTimeHm
        ? ` Най-силен час на разтоварване досега: ${bestTimed.unloadTimeHm}.`
        : '';
      bestUnloadTimingInsight =
        avgWith >= avgWithout
          ? `С тактическо разтоварване в деня: ${avgWith}/100 vs без разтоварване: ${avgWithout}/100.${timeNote}`
          : `Без разтоварване в деня: ${avgWithout}/100 vs с разтоварване: ${avgWith}/100.${timeNote}`;
    } else if (withUnload.length > 0) {
      const bestTimed = withUnload
        .filter((s) => s.unloadTimeHm)
        .sort((a, b) => b.compositeScore - a.compositeScore)[0];
      bestUnloadTimingInsight = bestTimed?.unloadTimeHm
        ? `Всички ${withUnload.length} оценени сесии са с разтоварване в деня — най-висок резултат (${bestTimed.compositeScore}/100) при час ${bestTimed.unloadTimeHm}.`
        : `Записани са ${withUnload.length} сесии с разтоварване в деня. Въвеждай часа (ЧЧ:ММ) за по-точна калибрация.`;
    } else {
      const withDays = withoutUnload.filter(
        (s) => s.daysWithoutEjaculationBefore !== null,
      );
      if (withDays.length > 0) {
        const best = [...withDays].sort(
          (a, b) => b.compositeScore - a.compositeScore,
        )[0];
        bestUnloadTimingInsight = `Най-висока оценка (${best.compositeScore}/100) след ${best.daysWithoutEjaculationBefore} ${best.daysWithoutEjaculationBefore === 1 ? 'ден' : 'дни'} пауза от еякулация.`;
      }
    }
  } else if (sessions.length === 1) {
    const s = sessions[0];
    bestUnloadTimingInsight = s.hadSameDayUnload
      ? `Записана 1 сесия с тактическо разтоварване${s.unloadTimeHm ? ` в ${s.unloadTimeHm}` : ''} (${s.compositeScore}/100).`
      : `Записана 1 сесия без разтоварване същия ден (${s.compositeScore}/100).`;
  }

  return {
    totalEvaluatedSessions,
    avgHardness,
    peakStaminaCount,
    goodStaminaCount,
    lowStaminaCount,
    peakStaminaRatePct,
    bestHevyRestInsight,
    bestUnloadTimingInsight,
    recentSessions: [...sessions].reverse().slice(0, 6),
  };
}

export function computeMaleHealthAnalysis(params: {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  customExerciseMappings?: CustomExerciseMappings;
  todayKey: string;
  nowDate?: Date;
  bodyWeightKg?: number | null;
  dailyStepsGoal?: number;
  datePrepPlan?: MaleHealthDatePrepPlan;
}): MaleHealthAnalysisReport {
  const {
    dailyLogs,
    hevyWorkouts,
    customExerciseMappings,
    todayKey,
    nowDate = new Date(),
    bodyWeightKg = null,
    dailyStepsGoal = DEFAULT_DAILY_STEPS_GOAL,
    datePrepPlan,
  } = params;

  const logByDate = new Map<string, DailyBiometricLog>();
  for (const log of dailyLogs) {
    logByDate.set(log.date, log);
  }

  // 1) Build 30-day aligned daily series
  const start30d = shiftYmd(todayKey, -29);
  const start7d = shiftYmd(todayKey, -6);
  const start3d = shiftYmd(todayKey, -2);

  const series30d: MaleHealthDailyPoint[] = [];
  for (let i = 0; i < 30; i++) {
    const date = shiftYmd(start30d, i);
    const log = logByDate.get(date);
    const sleepHours =
      log?.sleepHours !== undefined && log.sleepHours > 0 ? log.sleepHours : null;
    const totalSleepSecs = sleepHours !== null ? sleepHours * 3600 : null;
    const deepSleepPct =
      log?.deepSleepSecs !== undefined && totalSleepSecs && totalSleepSecs > 0
        ? clamp(round1((log.deepSleepSecs / totalSleepSecs) * 100), 0, 100)
        : null;
    const remSleepPct =
      log?.remSleepSecs !== undefined && totalSleepSecs && totalSleepSecs > 0
        ? clamp(round1((log.remSleepSecs / totalSleepSecs) * 100), 0, 100)
        : null;

    series30d.push({
      date,
      shortLabel: formatShortDayMonth(date),
      hrv: log?.hrv !== undefined && log.hrv > 0 ? log.hrv : null,
      restingHr:
        log?.restingHr !== undefined && log.restingHr > 0 ? log.restingHr : null,
      sleepHours,
      deepSleepPct,
      remSleepPct,
      morningErection: log?.morningErection ?? null,
      morningErectionScore: erectionToScore(log?.morningErection),
      libidoScore: log?.libidoScore ?? null,
      steps: log?.steps !== undefined && log.steps >= 0 ? log.steps : null,
      sexCount: log?.sexCount ?? 0,
      masturbationCount: log?.masturbationCount ?? 0,
      pornFree: log?.pornFree !== false,
      vascularStressors: hasVascularStressorInLog(log),
      pelvicFloorDone: Boolean(log?.pelvicFloorDone),
    });
  }

  // 2) Date Prep evaluation (must run BEFORE index scoring so tactical unload rule applies!)
  const resolvedPrepDate = datePrepPlan?.targetDate ?? shiftYmd(todayKey, 2);
  const resolvedPrepTime = datePrepPlan?.targetTimeHm ?? '20:00';
  const prepEnabled = Boolean(datePrepPlan?.enabled);
  const targetDateTimeMs = prepEnabled
    ? parseLocalDateTimeMs(resolvedPrepDate, resolvedPrepTime)
    : null;
  const hoursUntilDate =
    targetDateTimeMs !== null
      ? round1((targetDateTimeMs - nowDate.getTime()) / (1000 * 60 * 60))
      : null;
  const activePhase = prepEnabled
    ? resolveDatePrepPhase(hoursUntilDate)
    : 'inactive';
  const isPlannedDateToday = prepEnabled && resolvedPrepDate === todayKey;

  const targetDayLog = logByDate.get(resolvedPrepDate);
  const tacticalUnload = evaluateTacticalUnload({
    datePrepPlan: prepEnabled
      ? {
          enabled: true,
          targetDate: resolvedPrepDate,
          targetTimeHm: resolvedPrepTime,
        }
      : undefined,
    targetDayLog,
    hoursUntilDate,
  });

  const hevyCheck =
    prepEnabled && targetDateTimeMs !== null
      ? evaluateDatePrepHevy({
          hevyWorkouts,
          customExerciseMappings,
          targetDateTimeMs,
        })
      : null;

  const effectiveWeight =
    bodyWeightKg !== null && bodyWeightKg > 0 ? bodyWeightKg : 78;
  const hydrationTarget = {
    weightKg: round1(effectiveWeight),
    isFallbackWeight: !(bodyWeightKg !== null && bodyWeightKg > 0),
    minMl: Math.round((effectiveWeight * 35) / 50) * 50,
    maxMl: Math.round((effectiveWeight * 40) / 50) * 50,
  };

  const datePrep: DatePrepEvaluation = {
    enabled: prepEnabled,
    targetDate: resolvedPrepDate,
    targetTimeHm: resolvedPrepTime,
    targetDateTimeMs,
    hoursUntilDate,
    activePhase,
    isPlannedDateToday,
    hevyCheck,
    tacticalUnload,
    hydrationTarget,
  };

  // 3) Counters: days without ejaculation, days since last sex, pelvic floor weekly sessions
  const sortedLogsDesc = [...dailyLogs]
    .filter((d) => d.date <= todayKey)
    .sort((a, b) => b.date.localeCompare(a.date));

  let lastEjaculationDate: string | null = null;
  let lastNonTacticalEjacDate: string | null = null;
  let lastSexDate: string | null = null;

  const isTodayExemptTacticalUnload =
    isPlannedDateToday &&
    !tacticalUnload.penalizeReadiness &&
    (tacticalUnload.status === 'completed_optimal' ||
      tacticalUnload.status === 'borderline_early' ||
      tacticalUnload.status === 'borderline_late') &&
    (logByDate.get(todayKey)?.sexCount ?? 0) === 0;

  for (const log of sortedLogsDesc) {
    const s = log.sexCount ?? 0;
    const m = log.masturbationCount ?? 0;
    if (lastSexDate === null && s > 0) {
      lastSexDate = log.date;
    }
    if (lastEjaculationDate === null && s + m > 0) {
      lastEjaculationDate = log.date;
    }
    if (lastNonTacticalEjacDate === null && s + m > 0) {
      if (log.date === todayKey && isTodayExemptTacticalUnload) {
        continue;
      }
      lastNonTacticalEjacDate = log.date;
    }
  }

  const daysWithoutEjaculation =
    lastEjaculationDate !== null
      ? Math.max(0, daysBetweenYmd(lastEjaculationDate, todayKey))
      : null;

  const effectiveDaysForProlactin =
    lastNonTacticalEjacDate !== null
      ? Math.max(0, daysBetweenYmd(lastNonTacticalEjacDate, todayKey))
      : daysWithoutEjaculation;

  const daysSinceLastSex =
    lastSexDate !== null ? Math.max(0, daysBetweenYmd(lastSexDate, todayKey)) : null;

  const pelvicFloorSessionsLast7d = series30d
    .filter((p) => p.date >= start7d && p.pelvicFloorDone)
    .length;

  // 4) Watch Baselines (30d HRV, RHR, 7d Sleep, 7d Steps)
  const hrv30Vals = series30d
    .map((p) => p.hrv)
    .filter((v): v is number => v !== null);
  const hrvBaseline30d = hrv30Vals.length > 0 ? round1(avg(hrv30Vals) as number) : null;
  const recentHrvVals = series30d
    .filter((p) => p.date >= start3d && p.hrv !== null)
    .map((p) => p.hrv as number);
  const latestHrv =
    recentHrvVals.length > 0
      ? recentHrvVals[recentHrvVals.length - 1]
      : hrv30Vals.length > 0
        ? hrv30Vals[hrv30Vals.length - 1]
        : null;

  const rhr30Vals = series30d
    .map((p) => p.restingHr)
    .filter((v): v is number => v !== null);
  const rhrBaseline30d = rhr30Vals.length > 0 ? round1(avg(rhr30Vals) as number) : null;
  const recentRhrVals = series30d
    .filter((p) => p.date >= start3d && p.restingHr !== null)
    .map((p) => p.restingHr as number);
  const latestRhr =
    recentRhrVals.length > 0
      ? recentRhrVals[recentRhrVals.length - 1]
      : rhr30Vals.length > 0
        ? rhr30Vals[rhr30Vals.length - 1]
        : null;

  const logs7d = series30d.filter((p) => p.date >= start7d);
  const sleep7dVals = logs7d
    .map((p) => p.sleepHours)
    .filter((v): v is number => v !== null);
  const avgSleep7d = sleep7dVals.length > 0 ? round1(avg(sleep7dVals) as number) : null;

  const steps7dVals = dailyLogs
    .filter(
      (d) =>
        d.date >= start7d &&
        d.date <= todayKey &&
        isDateIncludedForEveningMetric(d, todayKey, 'steps'),
    )
    .map((d) => d.steps as number);
  const avgSteps7d =
    steps7dVals.length > 0 ? Math.round(avg(steps7dVals) as number) : null;

  // =========================================================================
  // 5) TESTOSTERONE POTENTIAL INDEX (0–100)
  // =========================================================================

  // Pillar A (40%): Sleep & Nocturnal Recovery (sleep hours + Deep/REM + morning erections)
  const sleep3dVals = series30d
    .filter((p) => p.date >= start3d && p.sleepHours !== null)
    .map((p) => p.sleepHours as number);
  const refSleep =
    sleep3dVals.length > 0
      ? (avg(sleep3dVals) as number)
      : avgSleep7d;

  let sleepDurationScore = 72;
  if (refSleep !== null) {
    if (refSleep >= 7.5 && refSleep <= 9.2) {
      sleepDurationScore = 96;
    } else if (refSleep >= 7.0) {
      sleepDurationScore = 84;
    } else if (refSleep >= 6.3) {
      sleepDurationScore = 66;
    } else if (refSleep >= 5.5) {
      sleepDurationScore = 46;
    } else {
      sleepDurationScore = 28;
    }
  }

  const deepVals = logs7d
    .map((p) => p.deepSleepPct)
    .filter((v): v is number => v !== null);
  const remVals = logs7d
    .map((p) => p.remSleepPct)
    .filter((v): v is number => v !== null);
  let sleepStageBonus = 0;
  let sleepStageText = '';
  if (deepVals.length > 0 || remVals.length > 0) {
    const avgDeep = deepVals.length > 0 ? round1(avg(deepVals) as number) : null;
    const avgRem = remVals.length > 0 ? round1(avg(remVals) as number) : null;
    if (avgDeep !== null) {
      if (avgDeep >= 18) sleepStageBonus += 5;
      else if (avgDeep < 12) sleepStageBonus -= 8;
    }
    if (avgRem !== null) {
      if (avgRem >= 20) sleepStageBonus += 4;
      else if (avgRem < 14) sleepStageBonus -= 6;
    }
    const stageParts: string[] = [];
    if (avgDeep !== null) stageParts.push(`Deep ${avgDeep}%`);
    if (avgRem !== null) stageParts.push(`REM ${avgRem}%`);
    sleepStageText = ` · ${stageParts.join(' / ')}`;
  }

  const erectionRecentVals = logs7d
    .map((p) => p.morningErectionScore)
    .filter((v): v is number => v !== null);
  const todayErectionScore = erectionToScore(logByDate.get(todayKey)?.morningErection);
  const erectionScore =
    todayErectionScore !== null && erectionRecentVals.length > 0
      ? todayErectionScore * 0.55 + (avg(erectionRecentVals) as number) * 0.45
      : todayErectionScore !== null
        ? todayErectionScore
        : erectionRecentVals.length > 0
          ? (avg(erectionRecentVals) as number)
          : null;

  const sleepRecoveryScore = clamp(
    Math.round(
      erectionScore !== null
        ? (sleepDurationScore + sleepStageBonus) * 0.62 + erectionScore * 0.38
        : sleepDurationScore + sleepStageBonus,
    ),
    10,
    100,
  );

  const sleepDetailParts: string[] = [];
  if (refSleep !== null) sleepDetailParts.push(`Сън ${round1(refSleep)} ч${sleepStageText}`);
  else sleepDetailParts.push('Няма данни за сън');
  if (erectionScore !== null) {
    sleepDetailParts.push(`Сутрешни ерекции ${Math.round(erectionScore)}/100`);
  }

  // Pillar B (30%): Hevy Strength Stimulus vs CNS Fatigue (HRV + RHR)
  const workouts7d = hevyWorkouts.filter(
    (w) => w.date >= start7d && w.date <= todayKey,
  );
  let stimulusScore = 68;
  if (workouts7d.length >= 3 && workouts7d.length <= 5) stimulusScore = 92;
  else if (workouts7d.length === 2) stimulusScore = 82;
  else if (workouts7d.length === 1) stimulusScore = 70;
  else if (workouts7d.length >= 6) stimulusScore = 74;
  else stimulusScore = 58;

  let cnsScore = 80;
  const cnsParts: string[] = [];
  let cnsFatiguePenalty = 0;

  if (latestHrv !== null && hrvBaseline30d !== null && hrvBaseline30d > 0) {
    const hrvDiffPct = round1(((latestHrv - hrvBaseline30d) / hrvBaseline30d) * 100);
    cnsParts.push(`HRV ${latestHrv} ms (${hrvDiffPct >= 0 ? `+${hrvDiffPct}` : hrvDiffPct}%)`);
    if (hrvDiffPct >= 5) cnsScore += 12;
    else if (hrvDiffPct <= -15) {
      cnsScore -= 28;
      cnsFatiguePenalty += 18;
    } else if (hrvDiffPct <= -8) {
      cnsScore -= 14;
      cnsFatiguePenalty += 9;
    }
  }
  if (latestRhr !== null && rhrBaseline30d !== null) {
    const rhrDelta = round1(latestRhr - rhrBaseline30d);
    cnsParts.push(`RHR ${latestRhr} bpm (${rhrDelta >= 0 ? `+${rhrDelta}` : rhrDelta})`);
    if (rhrDelta <= -1) cnsScore += 6;
    else if (rhrDelta >= 5) {
      cnsScore -= 24;
      cnsFatiguePenalty += 16;
    } else if (rhrDelta >= 3) {
      cnsScore -= 12;
      cnsFatiguePenalty += 8;
    }
  }
  cnsScore = clamp(Math.round(cnsScore), 15, 100);

  const strengthCnsScore = clamp(
    Math.round(stimulusScore * 0.45 + cnsScore * 0.55),
    15,
    100,
  );
  const strengthCnsDetail = `${workouts7d.length} Hevy тр. (7д)${cnsParts.length > 0 ? ` · ${cnsParts.join(' · ')}` : ' · Чака HRV/RHR от часовник'}`;

  // Pillar C (30%): Prolactin-Dopamine Cycle
  let prolactinBase = 78;
  let prolactinCyclePhaseLabel = 'Неутрална база';

  if (effectiveDaysForProlactin !== null) {
    if (effectiveDaysForProlactin === 0) {
      prolactinBase = 62;
      prolactinCyclePhaseLabel = 'Ден 0 · Възстановяване на пролактина';
    } else if (effectiveDaysForProlactin <= 2) {
      prolactinBase = 74 + effectiveDaysForProlactin * 2;
      prolactinCyclePhaseLabel = `Ден ${effectiveDaysForProlactin} · Начално покачване`;
    } else if (effectiveDaysForProlactin <= 4) {
      prolactinBase = 84 + (effectiveDaysForProlactin - 3) * 5;
      prolactinCyclePhaseLabel = `Ден ${effectiveDaysForProlactin} · Възходящ тонус`;
    } else if (effectiveDaysForProlactin <= 7) {
      prolactinBase = 98;
      prolactinCyclePhaseLabel = `Ден ${effectiveDaysForProlactin} · Хормонален пик (5–7 ден)`;
    } else {
      prolactinBase = 93;
      prolactinCyclePhaseLabel = `Ден ${effectiveDaysForProlactin} · Стабилно плато`;
    }
  }

  if (isTodayExemptTacticalUnload) {
    prolactinCyclePhaseLabel = 'Тактически ход (3–6 ч преди среща · без наказание)';
  }

  // Count non-exempt masturbations and porn days in last 7 days
  let masturbation7d = 0;
  let pornDays7d = 0;
  for (const p of logs7d) {
    const exemptToday = p.date === todayKey && isTodayExemptTacticalUnload;
    if (!exemptToday) {
      masturbation7d += p.masturbationCount;
    }
    if (!p.pornFree) {
      pornDays7d += 1;
    }
  }

  let prolactinPenalty = 0;
  if (masturbation7d >= 5) prolactinPenalty += 26;
  else if (masturbation7d >= 3) prolactinPenalty += 14;
  else if (masturbation7d === 2) prolactinPenalty += 5;

  if (pornDays7d >= 3) prolactinPenalty += 28;
  else if (pornDays7d >= 1) prolactinPenalty += 15;

  // If tactical unload was too close (< 2h) before active planned date today, apply mild readiness caution
  if (isPlannedDateToday && tacticalUnload.status === 'too_close') {
    prolactinPenalty += 14;
  }

  const prolactinDopamineScore = clamp(
    Math.round(prolactinBase - prolactinPenalty),
    12,
    100,
  );
  const prolactinDetailParts: string[] = [prolactinCyclePhaseLabel];
  if (pornDays7d > 0) {
    prolactinDetailParts.push(`${pornDays7d} д. с порно (7д)`);
  } else {
    prolactinDetailParts.push('Чист допамин (7д)');
  }

  const testosteronePotential = clamp(
    Math.round(
      sleepRecoveryScore * 0.4 +
        strengthCnsScore * 0.3 +
        prolactinDopamineScore * 0.3,
    ),
    0,
    100,
  );
  const testosteroneTier = getScoreTier(testosteronePotential);

  const testosteronePillars: IndexPillarBreakdown[] = [
    {
      id: 'sleep_nocturnal',
      label: 'Сън и нощно възстановяване',
      score: sleepRecoveryScore,
      weightPct: 40,
      detail: sleepDetailParts.join(' · '),
      status: getScoreTier(sleepRecoveryScore),
    },
    {
      id: 'strength_cns',
      label: 'Силов стимул и ЦНС баланс',
      score: strengthCnsScore,
      weightPct: 30,
      detail: strengthCnsDetail,
      status: getScoreTier(strengthCnsScore),
    },
    {
      id: 'prolactin_dopamine',
      label: 'Пролактиново-допаминов цикъл',
      score: prolactinDopamineScore,
      weightPct: 30,
      detail: prolactinDetailParts.join(' · '),
      status: getScoreTier(prolactinDopamineScore),
    },
  ];

  // =========================================================================
  // 6) LIBIDO & VASCULAR CONDITION INDEX (0–100)
  // =========================================================================
  const libidoRecentVals = logs7d
    .map((p) => p.libidoScore)
    .filter((v): v is number => v !== null);
  const todayLibido = logByDate.get(todayKey)?.libidoScore;
  const libidoRaw =
    todayLibido !== undefined && libidoRecentVals.length > 0
      ? todayLibido * 0.6 + (avg(libidoRecentVals) as number) * 0.4
      : todayLibido !== undefined
        ? todayLibido
        : libidoRecentVals.length > 0
          ? (avg(libidoRecentVals) as number)
          : null;
  const libidoSubjectiveScore =
    libidoRaw !== null ? clamp(Math.round((libidoRaw / 5) * 100), 15, 100) : 70;

  const vascularErectionScore = erectionScore !== null ? Math.round(erectionScore) : 72;

  const stepsRef = avgSteps7d;
  const stepsTarget = Math.max(8000, Math.min(12000, dailyStepsGoal));
  let bloodFlowStepsScore = 74;
  if (stepsRef !== null) {
    if (stepsRef >= 8000 && stepsRef <= 16000) bloodFlowStepsScore = 96;
    else if (stepsRef >= 6500) bloodFlowStepsScore = 82;
    else if (stepsRef >= 4500) bloodFlowStepsScore = 64;
    else if (stepsRef > 16000) bloodFlowStepsScore = 84;
    else bloodFlowStepsScore = 44;
  }

  const todayHasVascularStressor = hasVascularStressorInLog(logByDate.get(todayKey));
  const stressors3d = series30d.filter(
    (p) => p.date >= start3d && p.vascularStressors,
  ).length;
  let vascularPenalty = 0;
  if (todayHasVascularStressor) vascularPenalty += 18;
  else if (stressors3d >= 2) vascularPenalty += 12;
  else if (stressors3d === 1) vascularPenalty += 6;

  if (pornDays7d >= 2) vascularPenalty += 10;
  if (isPlannedDateToday && tacticalUnload.status === 'too_close') {
    vascularPenalty += 12;
  }

  const vascularCleanlinessScore = clamp(
    Math.round(100 - vascularPenalty - cnsFatiguePenalty * 0.6),
    15,
    100,
  );

  const libidoCondition = clamp(
    Math.round(
      libidoSubjectiveScore * 0.32 +
        vascularErectionScore * 0.28 +
        bloodFlowStepsScore * 0.2 +
        vascularCleanlinessScore * 0.2,
    ),
    0,
    100,
  );
  const libidoTier = getScoreTier(libidoCondition);

  const libidoPillars: IndexPillarBreakdown[] = [
    {
      id: 'libido_drive',
      label: 'Либидо и сексуална енергия',
      score: libidoSubjectiveScore,
      weightPct: 32,
      detail:
        libidoRaw !== null
          ? `Оценка ${round1(libidoRaw)}/5 (последни дни)`
          : 'Няма въведена оценка за либидо (1–5)',
      status: getScoreTier(libidoSubjectiveScore),
    },
    {
      id: 'morning_erection',
      label: 'Сутрешна ерекция (съдов маркер)',
      score: vascularErectionScore,
      weightPct: 28,
      detail:
        erectionScore !== null
          ? `Индекс ${vascularErectionScore}/100`
          : 'Отбележи сутрешна ерекция за точен съдов маркер',
      status: getScoreTier(vascularErectionScore),
    },
    {
      id: 'steps_bloodflow',
      label: 'Кръвоток и движение',
      score: bloodFlowStepsScore,
      weightPct: 20,
      detail:
        stepsRef !== null
          ? `Ср. ${stepsRef.toLocaleString('bg-BG')} крачки/ден (цел ${stepsTarget.toLocaleString('bg-BG')})`
          : 'Няма данни за дневни крачки',
      status: getScoreTier(bloodFlowStepsScore),
    },
    {
      id: 'vascular_clean',
      label: 'Съдови спирачки и ЦНС покой',
      score: vascularCleanlinessScore,
      weightPct: 20,
      detail: todayHasVascularStressor
        ? 'Засечена съдова спирачка днес (алкохол/никотин/стрес)'
        : stressors3d > 0
          ? `${stressors3d} д. със съдови спирачки (последни 3д)`
          : 'Чиста съдова среда без спирачки',
      status: getScoreTier(vascularCleanlinessScore),
    },
  ];

  // 7) Post-sex performance calibration
  const calibration = computeCalibrationSummary({
    dailyLogs,
    hevyWorkouts,
    customExerciseMappings,
  });

  // 8) Operational modes: T-60 Pre-Date Window & Post-Date Recovery (24-48h)
  const currentNowMs = nowDate.getTime();
  const t60Window = evaluateT60PreDateWindow({
    datePrep,
    nowMs: currentNowMs,
  });

  const postDateRecovery = evaluatePostDateRecovery({
    logByDate,
    todayKey,
    datePrepPlan,
    nowMs: currentNowMs,
  });

  return {
    todayKey,
    testosteronePotential,
    testosteroneTier,
    testosteroneLabel: getTestosteroneTierLabel(testosteroneTier),
    testosteronePillars,
    libidoCondition,
    libidoTier,
    libidoLabel: getLibidoTierLabel(libidoTier),
    libidoPillars,
    daysWithoutEjaculation,
    daysSinceLastSex,
    lastEjaculationDate,
    lastSexDate,
    prolactinCyclePhaseLabel,
    pelvicFloorSessionsLast7d,
    pelvicFloorWeeklyGoalMin: 3,
    pelvicFloorWeeklyGoalMax: 4,
    hrvBaseline30d,
    latestHrv,
    rhrBaseline30d,
    latestRhr,
    avgSleep7d,
    avgSteps7d,
    datePrep,
    t60Window,
    postDateRecovery,
    series30d,
    calibration,
  };
}
