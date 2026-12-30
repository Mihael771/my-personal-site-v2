import type {
  BioDayMuscleSummary,
  CustomExerciseMappings,
  DailyBiometricLog,
  DayLog,
  DiaryState,
  FitnessGoal,
  GoalEvaluation,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  MuscleGrowthCalculationMode,
  MuscleGrowthSettings,
  MuscleId,
  TrainingExperienceLevel,
  TrainingGoalPhase,
  UserProfile,
  VitalsAnabolicState,
} from '../types/fitness';
import {
  DEFAULT_DAILY_STEPS_GOAL,
  DEFAULT_HABIT_ITEMS,
  computeProteinPerKg,
  estimateRestingCaloriesBmr,
} from './dailyLogs';
import {
  MUSCLE_META_15_MAP,
  getWorkingSetsCount,
  normalizeExerciseKey,
  resolveExerciseMuscles,
} from './exerciseMuscleEngine';
import {
  GOAL_TIME_MODE_LABELS,
  GOAL_TYPE_LABELS,
  addCalendarDuration,
  diffCalendarDays,
  evaluateGoal,
  formatBgDate,
  formatBgNumericDate,
  formatDurationBg,
  formatGrams,
  formatNumberBg,
  getRecoveryOptionsFromLog,
  getSleepRecoveryInfo,
  isValidDateKey,
  roundGrams,
  shiftDateKey,
} from './fitnessMath';
import { classifyHabitPolarity } from './habitBodyImpact';
import { calculateEpley1RM } from './hevyProgress';
import { isBoxingWorkout } from './relativeStrengthAndBiorhythm';
import {
  computeBiaTrends,
  extractBiaHistory,
  type BiaHistoryRecord,
  type BiaTrendsReport,
} from './biaAnalytics';

export const MIN_DAILY_MUSCLE_GRAMS = -15;
export const MAX_DAILY_MUSCLE_GRAMS = 25;

export const EXPERIENCE_DAILY_CAPS: Record<TrainingExperienceLevel, number> = {
  beginner: 25,
  intermediate: 15,
  advanced: 8,
};

export const EXPERIENCE_LABELS_BG: Record<TrainingExperienceLevel, string> = {
  beginner: 'Начинаещ (до 25 г/ден)',
  intermediate: 'Средно напреднал (до 15 г/ден)',
  advanced: 'Напреднал (до 8 г/ден)',
};

export interface ResolvedMuscleGrowthSettings {
  calculationMode: MuscleGrowthCalculationMode;
  trainingExperience: TrainingExperienceLevel;
  maxDailyGainGrams: number;
  baseMuscleMassKg: number | null;
  allowMildCatabolismOnIllness: boolean;
}

export function resolveMuscleGrowthSettings(
  settings?: MuscleGrowthSettings,
  legacyLogs?: Record<string, DayLog>,
  dailyLogs?: DailyBiometricLog[],
): ResolvedMuscleGrowthSettings {
  const calculationMode: MuscleGrowthCalculationMode =
    settings?.calculationMode === 'legacy_auto' ? 'legacy_auto' : 'bio_realistic';
  const trainingExperience: TrainingExperienceLevel =
    settings?.trainingExperience === 'beginner' ||
    settings?.trainingExperience === 'advanced'
      ? settings.trainingExperience
      : 'intermediate';
  const allowMildCatabolismOnIllness =
    settings?.allowMildCatabolismOnIllness !== false;
  const maxDailyGainGrams = EXPERIENCE_DAILY_CAPS[trainingExperience];

  let baseMuscleMassKg: number | null =
    typeof settings?.baseMuscleMassKg === 'number' &&
    Number.isFinite(settings.baseMuscleMassKg) &&
    settings.baseMuscleMassKg >= 5 &&
    settings.baseMuscleMassKg <= 200
      ? Math.round(settings.baseMuscleMassKg * 100) / 100
      : null;

  if (baseMuscleMassKg === null) {
    const biaWithMuscle = extractBiaHistory({
      dailyLogs,
      logs: legacyLogs,
    }).filter((r) => r.skeletalMuscleKg !== undefined);

    if (biaWithMuscle.length > 0) {
      baseMuscleMassKg =
        Math.round((biaWithMuscle[0].skeletalMuscleKg as number) * 100) / 100;
    }
  }

  return {
    calculationMode,
    trainingExperience,
    maxDailyGainGrams,
    baseMuscleMassKg,
    allowMildCatabolismOnIllness,
  };
}

export interface MuscleAndHealthInput {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  habitItems: string[];
  profile: UserProfile;
  todayKey: string;
  dailyStepsGoal?: number;
  trainingGoal?: TrainingGoalPhase;
  customExerciseMappings?: CustomExerciseMappings;
  illnessEpisodes?: IllnessEpisode[];
  intradayHealthCheckins?: IntradayHealthCheckin[];
  legacyLogs?: Record<string, DayLog>;
  muscleGrowthSettings?: MuscleGrowthSettings;
}

export type MuscleHealthFactorDirection = 'helping' | 'limiting' | 'neutral';

export interface MuscleHealthFactor {
  id: string;
  direction: MuscleHealthFactorDirection;
  category:
    | 'stimulus'
    | 'protein'
    | 'energy'
    | 'weight_trend'
    | 'sleep'
    | 'vitals'
    | 'habits';
  label: string;
  detail: string;
  impactText: string;
}

export type RecompositionStatus =
  | 'lean_hypertrophy'
  | 'recomposition'
  | 'maintenance'
  | 'lean_cut_preserve'
  | 'catabolic_risk'
  | 'insufficient_data';

export interface DailyMuscleAndHealthPoint {
  date: string;
  shortDate: string;
  rawWeightKg: number | null;
  rolling7dWeightKg: number | null;
  waterFluctuationKg: number | null;
  weightTrend7dDeltaKg: number | null;
  recentWorkoutsCount48h: number;
  workingSets48h: number;
  tonnageKg48h: number;
  progressionPct48h: number | null;
  stimulusScore: number;
  proteinGrams: number | null;
  proteinPerKg: number | null;
  caloriesIntake: number | null;
  tdee: number | null;
  energyBalanceKcal: number | null;
  energySource: 'watch_active' | 'steps_estimated' | 'none';
  steps: number | null;
  sleepHours: number | null;
  deepSleepMins: number | null;
  remSleepMins: number | null;
  sleepQuality: number | null;
  hrv: number | null;
  hrvBaseline30d: number | null;
  restingHr: number | null;
  restingHrBaseline30d: number | null;
  bodyTempC: number | null;
  spo2Percent: number | null;
  respiratoryRate: number | null;
  vitalsHealthState: VitalsAnabolicState;
  vitalsReasonBg?: string;
  vitalsMultiplier: number;
  trainedMusclesFromHevy: MuscleId[];
  shortReasonBg: string;
  habitsCompletedCount: number;
  habitsTotalCount: number;
  habitsPct: number | null;
  harmfulHabitsCount: number;
  harmfulHabitsList: string[];
  healthIndex: number;
  healthSubScores: {
    sleepScore: number;
    autonomicScore: number;
    habitsScore: number;
    nutritionScore: number;
  };
  dailyMuscleChangeGrams: number;
  cumulativeMuscleChangeGrams: number;
  estimatedMuscleMassKg: number | null;
}

export type BiaModelAlignmentStatus =
  | 'single_anchor'
  | 'confirmed'
  | 'water_noise_high'
  | 'water_noise_low'
  | 'diverging';

export interface BiaAnchorComparison {
  anchorSource: 'latest_bia';
  latestBiaDate: string;
  latestBiaMuscleKg: number;
  latestBiaBodyFatPct: number | null;
  daysSinceLatestBia: number;
  bioModelDeltaSinceLatestBiaGrams: number;
  bioProjectedCurrentMuscleKg: number;
  totalBiaMuscleMeasurements: number;
  previousBiaDate: string | null;
  previousBiaMuscleKg: number | null;
  biaObservedDeltaGrams: number | null;
  bioModelDeltaBetweenBiaGrams: number | null;
  alignmentStatus: BiaModelAlignmentStatus;
  summaryBg: string;
  validationNoteBg: string;
}

export interface MuscleAndHealthReport {
  anchorDate: string;
  todayKey: string;
  todayPoint: DailyMuscleAndHealthPoint;
  series30d: DailyMuscleAndHealthPoint[];
  allDailyPoints: DailyMuscleAndHealthPoint[];
  dailyMuscleChangeGrams: number;
  cumulativeMuscleChangeGrams: number;
  last7dMuscleChangeGrams: number;
  last30dMuscleChangeGrams: number;
  avgDailyRate7dGrams: number;
  avgHealthIndex7d: number;
  healthIndex: number;
  healthLabel: string;
  recompositionStatus: RecompositionStatus;
  recompositionLabel: string;
  summaryHeadline: string;
  summaryExplanation: string;
  helpingFactors: MuscleHealthFactor[];
  limitingFactors: MuscleHealthFactor[];
  factors: MuscleHealthFactor[];
  dataCoverageDays: number;
  settingsUsed: ResolvedMuscleGrowthSettings;
  baseMuscleMassKg: number | null;
  estimatedCurrentMuscleMassKg: number | null;
  vitalsHealthState: VitalsAnabolicState;
  vitalsReasonBg?: string;
  bioDailyMap: Record<string, BioDayMuscleSummary>;
  biaAnchorComparison?: BiaAnchorComparison | null;
  biaTrends?: BiaTrendsReport;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function isPositiveNum(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

function safeMean(values: number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return null;
  return valid.reduce((sum, v) => sum + v, 0) / valid.length;
}

function formatShortDay(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}.${parts[1]}`;
}

interface ExercisePerfSnapshot {
  bestE1rm: number;
  tonnageKg: number;
}

interface WorkoutStimulusSummary {
  date: string;
  workingSets: number;
  tonnageKg: number;
  exercisePerf: Map<string, ExercisePerfSnapshot>;
}

function summarizeWorkoutStimulus(
  workout: HevyWorkout,
  fallbackBodyWeightKg: number,
): WorkoutStimulusSummary {
  let workingSets = 0;
  let tonnageKg = 0;
  const exercisePerf = new Map<string, ExercisePerfSnapshot>();

  for (const ex of workout.exercises ?? []) {
    const key = normalizeExerciseKey(ex.title);
    const sets = ex.sets ?? [];
    const exWorkingSets = getWorkingSetsCount(sets);
    workingSets += exWorkingSets;

    let exBestE1rm = 0;
    let exTonnage = 0;

    for (const s of sets) {
      if ((s.setType ?? '').trim().toLowerCase() === 'warmup') continue;
      const reps = isPositiveNum(s.reps) ? s.reps : 0;
      const weight = isPositiveNum(s.weightKg) ? s.weightKg : 0;
      if (reps <= 0 && weight <= 0) continue;

      if (weight > 0 && reps > 0) {
        exTonnage += weight * reps;
        const e1rm = calculateEpley1RM(weight, reps);
        if (e1rm > exBestE1rm) exBestE1rm = e1rm;
      } else if (reps > 0) {
        // Bodyweight set (e.g. pull-ups, dips) still creates real mechanical tension
        const bwLoad = fallbackBodyWeightKg * 0.65;
        exTonnage += bwLoad * reps;
        const e1rm = calculateEpley1RM(bwLoad, reps);
        if (e1rm > exBestE1rm) exBestE1rm = e1rm;
      }
    }

    tonnageKg += exTonnage;
    if (key && (exBestE1rm > 0 || exTonnage > 0)) {
      const prev = exercisePerf.get(key);
      if (!prev) {
        exercisePerf.set(key, { bestE1rm: exBestE1rm, tonnageKg: exTonnage });
      } else {
        exercisePerf.set(key, {
          bestE1rm: Math.max(prev.bestE1rm, exBestE1rm),
          tonnageKg: prev.tonnageKg + exTonnage,
        });
      }
    }
  }

  return {
    date: workout.date,
    workingSets,
    tonnageKg: Math.round(tonnageKg),
    exercisePerf,
  };
}

function computeMechanicalStimulus48h(params: {
  dateKey: string;
  strengthWorkoutsByDate: Map<string, HevyWorkout[]>;
  allStrengthSummariesSorted: WorkoutStimulusSummary[];
  refWeightKg: number;
}): {
  recentWorkoutsCount48h: number;
  workingSets48h: number;
  tonnageKg48h: number;
  progressionPct48h: number | null;
  stimulusScore: number;
} {
  const {
    dateKey,
    strengthWorkoutsByDate,
    allStrengthSummariesSorted,
    refWeightKg,
  } = params;

  const prevDateKey = shiftDateKey(dateKey, -1);
  const todayWorkouts = strengthWorkoutsByDate.get(dateKey) ?? [];
  const yesterdayWorkouts = strengthWorkoutsByDate.get(prevDateKey) ?? [];

  if (todayWorkouts.length === 0 && yesterdayWorkouts.length === 0) {
    return {
      recentWorkoutsCount48h: 0,
      workingSets48h: 0,
      tonnageKg48h: 0,
      progressionPct48h: null,
      stimulusScore: 0,
    };
  }

  let todaySets = 0;
  let todayTonnage = 0;
  let yesterdaySets = 0;
  let yesterdayTonnage = 0;
  const recentExPerf: Array<{ key: string; perf: ExercisePerfSnapshot }> = [];

  for (const w of todayWorkouts) {
    const sum = summarizeWorkoutStimulus(w, refWeightKg);
    todaySets += sum.workingSets;
    todayTonnage += sum.tonnageKg;
    for (const [key, perf] of sum.exercisePerf.entries()) {
      recentExPerf.push({ key, perf });
    }
  }

  for (const w of yesterdayWorkouts) {
    const sum = summarizeWorkoutStimulus(w, refWeightKg);
    yesterdaySets += sum.workingSets;
    yesterdayTonnage += sum.tonnageKg;
    for (const [key, perf] of sum.exercisePerf.entries()) {
      recentExPerf.push({ key, perf });
    }
  }

  const workingSets48h = todaySets + yesterdaySets;
  const tonnageKg48h = Math.round(todayTonnage + yesterdayTonnage);
  const recentWorkoutsCount48h = todayWorkouts.length + yesterdayWorkouts.length;

  // Compare each recent exercise against its prior baseline in [dateKey - 42, dateKey - 2]
  const baselineStart = shiftDateKey(dateKey, -42);
  const baselineEnd = shiftDateKey(dateKey, -2);
  const deltas: number[] = [];

  for (const item of recentExPerf) {
    let priorBestE1rm = 0;
    let priorMaxTonnage = 0;
    for (const hist of allStrengthSummariesSorted) {
      if (hist.date < baselineStart || hist.date > baselineEnd) continue;
      const match = hist.exercisePerf.get(item.key);
      if (!match) continue;
      if (match.bestE1rm > priorBestE1rm) priorBestE1rm = match.bestE1rm;
      if (match.tonnageKg > priorMaxTonnage) priorMaxTonnage = match.tonnageKg;
    }

    if (priorBestE1rm > 0 && item.perf.bestE1rm > 0) {
      const e1rmDelta =
        ((item.perf.bestE1rm - priorBestE1rm) / priorBestE1rm) * 100;
      const tonDelta =
        priorMaxTonnage > 0
          ? ((item.perf.tonnageKg - priorMaxTonnage) / priorMaxTonnage) * 100
          : e1rmDelta;
      deltas.push(e1rmDelta * 0.65 + clamp(tonDelta, -35, 35) * 0.35);
    }
  }

  const progressionPct48h =
    deltas.length > 0 ? round1(clamp(safeMean(deltas) ?? 0, -30, 30)) : null;

  // Effective MPS stimulus decays slightly on day 2 (24-48h) compared to day 1 (0-24h)
  const weightedSets = todaySets * 1.0 + yesterdaySets * 0.75;
  let baseStimulus = 0;
  if (weightedSets > 0) {
    if (weightedSets <= 6) {
      baseStimulus = 22 + (weightedSets / 6) * 33; // 22..55
    } else if (weightedSets <= 16) {
      baseStimulus = 55 + ((weightedSets - 6) / 10) * 32; // 55..87
    } else {
      baseStimulus = 87 + Math.min(6, (weightedSets - 16) * 0.6); // 87..93
    }
  }

  // Tonnage boost for heavy compound load
  const weightedTonnage = todayTonnage * 1.0 + yesterdayTonnage * 0.75;
  const tonnageBonus =
    weightedTonnage >= 6000 ? 4 : weightedTonnage >= 3000 ? 2 : 0;

  let progressionAdjust = 0;
  if (progressionPct48h !== null) {
    if (progressionPct48h >= 1) {
      progressionAdjust = Math.min(10, 3 + progressionPct48h * 1.1);
    } else if (progressionPct48h <= -6) {
      progressionAdjust = Math.max(-8, progressionPct48h * 0.6);
    }
  }

  const stimulusScore =
    workingSets48h === 0
      ? 0
      : Math.round(clamp(baseStimulus + tonnageBonus + progressionAdjust, 15, 100));

  return {
    recentWorkoutsCount48h,
    workingSets48h,
    tonnageKg48h,
    progressionPct48h,
    stimulusScore,
  };
}

function computeRollingWeightWindow(params: {
  dateKey: string;
  weightByDate: Map<string, number>;
}): {
  rawWeightKg: number | null;
  rolling7dWeightKg: number | null;
  waterFluctuationKg: number | null;
  weightTrend7dDeltaKg: number | null;
} {
  const { dateKey, weightByDate } = params;
  const rawWeightKg = weightByDate.get(dateKey) ?? null;

  const recentVals: number[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const val = weightByDate.get(shiftDateKey(dateKey, -offset));
    if (val !== undefined) recentVals.push(val);
  }
  const rolling7dMean = safeMean(recentVals);
  const rolling7dWeightKg = rolling7dMean !== null ? round2(rolling7dMean) : null;

  const waterFluctuationKg =
    rawWeightKg !== null && rolling7dWeightKg !== null
      ? round2(rawWeightKg - rolling7dWeightKg)
      : null;

  const prevVals: number[] = [];
  for (let offset = 7; offset < 14; offset++) {
    const val = weightByDate.get(shiftDateKey(dateKey, -offset));
    if (val !== undefined) prevVals.push(val);
  }
  const prevRolling7dMean = safeMean(prevVals);
  const weightTrend7dDeltaKg =
    rolling7dWeightKg !== null && prevRolling7dMean !== null
      ? round2(rolling7dWeightKg - prevRolling7dMean)
      : null;

  return {
    rawWeightKg,
    rolling7dWeightKg,
    waterFluctuationKg,
    weightTrend7dDeltaKg,
  };
}

function computeSleepHealthSubScore(log: DailyBiometricLog | undefined): {
  sleepScore: number;
  sleepHours: number | null;
  deepSleepMins: number | null;
  remSleepMins: number | null;
  sleepQuality: number | null;
} {
  if (!log) {
    return {
      sleepScore: 55,
      sleepHours: null,
      deepSleepMins: null,
      remSleepMins: null,
      sleepQuality: null,
    };
  }

  const sleepHours = isPositiveNum(log.sleepHours) ? round1(log.sleepHours) : null;
  const deepSleepMins = isPositiveNum(log.deepSleepSecs)
    ? Math.round(log.deepSleepSecs / 60)
    : null;
  const remSleepMins = isPositiveNum(log.remSleepSecs)
    ? Math.round(log.remSleepSecs / 60)
    : null;
  const sleepQuality = isPositiveNum(log.sleepQuality) ? log.sleepQuality : null;

  let base = 55;
  if (sleepHours !== null) {
    if (sleepHours >= 7.5 && sleepHours <= 9.5) {
      base = 88;
    } else if (sleepHours >= 7.0) {
      base = 76 + ((sleepHours - 7.0) / 0.5) * 12;
    } else if (sleepHours >= 6.0) {
      base = 52 + ((sleepHours - 6.0) / 1.0) * 24;
    } else if (sleepHours >= 5.0) {
      base = 30 + ((sleepHours - 5.0) / 1.0) * 22;
    } else if (sleepHours > 9.5) {
      base = 80;
    } else {
      base = 12 + (sleepHours / 5.0) * 18;
    }
  } else if (sleepQuality !== null) {
    base = 35 + (sleepQuality - 1) * 14;
  }

  let stageAdjust = 0;
  if (deepSleepMins !== null) {
    if (deepSleepMins >= 90) stageAdjust += 7;
    else if (deepSleepMins >= 60) stageAdjust += 4;
    else if (deepSleepMins < 40) stageAdjust -= 9;
  }
  if (remSleepMins !== null) {
    if (remSleepMins >= 105) stageAdjust += 6;
    else if (remSleepMins >= 80) stageAdjust += 4;
    else if (remSleepMins < 45) stageAdjust -= 8;
  }

  const qualityAdjust =
    sleepQuality !== null && sleepHours !== null ? (sleepQuality - 3) * 3 : 0;

  return {
    sleepScore: Math.round(clamp(base + stageAdjust + qualityAdjust, 0, 100)),
    sleepHours,
    deepSleepMins,
    remSleepMins,
    sleepQuality,
  };
}

function computeAutonomicSubScore(params: {
  dateKey: string;
  log: DailyBiometricLog | undefined;
  hrvByDate: Map<string, number>;
  rhrByDate: Map<string, number>;
}): {
  autonomicScore: number;
  hrv: number | null;
  hrvBaseline30d: number | null;
  restingHr: number | null;
  restingHrBaseline30d: number | null;
} {
  const { dateKey, log, hrvByDate, rhrByDate } = params;
  const hrv = log && isPositiveNum(log.hrv) ? round1(log.hrv) : null;
  const restingHr =
    log && isPositiveNum(log.restingHr) ? Math.round(log.restingHr) : null;

  const priorHrv: number[] = [];
  const priorRhr: number[] = [];
  for (let offset = 1; offset <= 30; offset++) {
    const key = shiftDateKey(dateKey, -offset);
    const hv = hrvByDate.get(key);
    if (hv !== undefined) priorHrv.push(hv);
    const rv = rhrByDate.get(key);
    if (rv !== undefined) priorRhr.push(rv);
  }

  const hrvBaseline30d =
    priorHrv.length >= 3 ? round1(safeMean(priorHrv) ?? 0) : null;
  const restingHrBaseline30d =
    priorRhr.length >= 3 ? round1(safeMean(priorRhr) ?? 0) : null;

  let hrvSub: number | null = null;
  if (hrv !== null) {
    if (hrvBaseline30d !== null && hrvBaseline30d > 0) {
      const pctDiff = (hrv - hrvBaseline30d) / hrvBaseline30d;
      if (pctDiff >= 0.08) hrvSub = 96;
      else if (pctDiff >= -0.05) hrvSub = 82 + ((pctDiff + 0.05) / 0.13) * 14;
      else if (pctDiff >= -0.18) hrvSub = 48 + ((pctDiff + 0.18) / 0.13) * 34;
      else hrvSub = Math.max(18, 48 + (pctDiff + 0.18) * 110);
    } else {
      hrvSub = hrv >= 65 ? 86 : hrv >= 45 ? 72 : 52;
    }
  }

  let rhrSub: number | null = null;
  if (restingHr !== null) {
    if (restingHrBaseline30d !== null) {
      const delta = restingHr - restingHrBaseline30d;
      if (delta <= -2) rhrSub = 95;
      else if (delta <= 1.5) rhrSub = 84 - Math.max(0, delta) * 4;
      else if (delta <= 5) rhrSub = 78 - (delta - 1.5) * 9;
      else rhrSub = Math.max(20, 46 - (delta - 5) * 6);
    } else {
      rhrSub =
        restingHr <= 54 ? 90 : restingHr <= 64 ? 78 : restingHr <= 74 ? 62 : 44;
    }
  }

  let autonomicScore = 60;
  if (hrvSub !== null && rhrSub !== null) {
    autonomicScore = Math.round(hrvSub * 0.55 + rhrSub * 0.45);
  } else if (hrvSub !== null) {
    autonomicScore = Math.round(hrvSub);
  } else if (rhrSub !== null) {
    autonomicScore = Math.round(rhrSub);
  }

  return {
    autonomicScore: clamp(autonomicScore, 0, 100),
    hrv,
    hrvBaseline30d,
    restingHr,
    restingHrBaseline30d,
  };
}

function computeEnergyAndProteinForDay(params: {
  log: DailyBiometricLog | undefined;
  refWeightKg: number | null;
  heightCm: number | '';
  dailyStepsGoal: number;
}): {
  proteinGrams: number | null;
  proteinPerKg: number | null;
  caloriesIntake: number | null;
  tdee: number | null;
  energyBalanceKcal: number | null;
  energySource: 'watch_active' | 'steps_estimated' | 'none';
  steps: number | null;
  proteinMultiplier: number;
  energyEfficiency: number;
  nutritionScore: number;
} {
  const { log, refWeightKg, heightCm, dailyStepsGoal } = params;
  const proteinGrams =
    log && typeof log.proteinGrams === 'number' && log.proteinGrams >= 0
      ? round1(log.proteinGrams)
      : null;
  const proteinPerKg =
    proteinGrams !== null && refWeightKg !== null
      ? computeProteinPerKg(proteinGrams, refWeightKg)
      : null;

  const caloriesIntake =
    log && typeof log.caloriesKcal === 'number' && log.caloriesKcal > 0
      ? Math.round(log.caloriesKcal)
      : null;
  const steps =
    log && typeof log.steps === 'number' && log.steps >= 0
      ? Math.round(log.steps)
      : null;

  const restingKcal =
    log && isPositiveNum(log.restingCalories)
      ? Math.round(log.restingCalories)
      : estimateRestingCaloriesBmr(refWeightKg, heightCm)?.kcal ?? null;

  let activeKcal: number | null = null;
  let energySource: 'watch_active' | 'steps_estimated' | 'none' = 'none';
  if (log && typeof log.activeCalories === 'number' && log.activeCalories >= 0) {
    activeKcal = Math.round(log.activeCalories);
    energySource = 'watch_active';
  } else if (steps !== null && steps > 0) {
    activeKcal = Math.round(steps * 0.04);
    energySource = 'steps_estimated';
  }

  let tdee: number | null = null;
  if (restingKcal !== null && activeKcal !== null) {
    tdee = restingKcal + activeKcal;
  } else if (log && isPositiveNum(log.restingCalories)) {
    tdee = Math.round(log.restingCalories);
  }

  const energyBalanceKcal =
    caloriesIntake !== null && tdee !== null ? caloriesIntake - tdee : null;

  // Protein multiplier (optimum ~1.8-2.2 g/kg)
  let proteinMultiplier = 0.55;
  let proteinPts = 28;
  if (proteinPerKg !== null) {
    if (proteinPerKg >= 1.8) {
      const sweetBonus =
        proteinPerKg <= 2.3 ? Math.min(0.08, (proteinPerKg - 1.8) * 0.2) : 0.05;
      proteinMultiplier = 1.0 + sweetBonus;
      proteinPts = 50;
    } else if (proteinPerKg >= 1.4) {
      const ratio = (proteinPerKg - 1.4) / 0.4;
      proteinMultiplier = 0.58 + ratio * 0.42;
      proteinPts = Math.round(30 + ratio * 18);
    } else {
      const ratio = clamp(proteinPerKg / 1.4, 0, 1);
      proteinMultiplier = 0.15 + ratio * 0.43;
      proteinPts = Math.round(5 + ratio * 25);
    }
  }

  // Energy efficiency for muscle synthesis
  let energyEfficiency = 0.92;
  let energyPts = 18;
  if (energyBalanceKcal !== null) {
    if (energyBalanceKcal >= 150 && energyBalanceKcal <= 450) {
      energyEfficiency = 1.08;
      energyPts = 30;
    } else if (energyBalanceKcal > 450) {
      energyEfficiency = 1.04;
      energyPts = 22;
    } else if (energyBalanceKcal >= -150) {
      energyEfficiency = 0.96 + ((energyBalanceKcal + 150) / 300) * 0.08;
      energyPts = 28;
    } else if (energyBalanceKcal >= -400) {
      const ratio = (energyBalanceKcal + 400) / 250;
      energyEfficiency = 0.72 + ratio * 0.24;
      energyPts = 22;
    } else {
      const deepRatio = clamp((-400 - energyBalanceKcal) / 500, 0, 1);
      energyEfficiency = 0.72 - deepRatio * 0.47; // down to 0.25 at -900 kcal
      energyPts = Math.round(18 - deepRatio * 14);
    }
  }

  let stepsPts = 10;
  if (steps !== null) {
    const goalRatio = clamp(steps / Math.max(1000, dailyStepsGoal), 0, 1.2);
    stepsPts = Math.round(clamp(goalRatio * 18, 2, 20));
  }

  return {
    proteinGrams,
    proteinPerKg,
    caloriesIntake,
    tdee,
    energyBalanceKcal,
    energySource,
    steps,
    proteinMultiplier,
    energyEfficiency,
    nutritionScore: clamp(proteinPts + energyPts + stepsPts, 0, 100),
  };
}

function hasUsableDayData(log: DailyBiometricLog | undefined): boolean {
  if (!log) return false;
  return (
    isPositiveNum(log.weightKg) ||
    isPositiveNum(log.sleepHours) ||
    isPositiveNum(log.sleepQuality) ||
    isPositiveNum(log.restingHr) ||
    isPositiveNum(log.hrv) ||
    isPositiveNum(log.bodyTempC) ||
    isPositiveNum(log.spo2Percent) ||
    isPositiveNum(log.respiratoryRate) ||
    isPositiveNum(log.caloriesKcal) ||
    (typeof log.proteinGrams === 'number' && log.proteinGrams > 0) ||
    isPositiveNum(log.steps) ||
    isPositiveNum(log.activeCalories) ||
    (log.completedHabits?.length ?? 0) > 0
  );
}

function mapHevyWorkoutsToMacroMuscles(
  workouts: HevyWorkout[],
  customExerciseMappings?: CustomExerciseMappings,
): MuscleId[] {
  const result = new Set<MuscleId>();
  for (const w of workouts) {
    for (const ex of w.exercises ?? []) {
      const res = resolveExerciseMuscles(ex.title, customExerciseMappings);
      for (const detailedId of [...res.primary, ...res.secondary]) {
        const meta = MUSCLE_META_15_MAP[detailedId];
        if (!meta) continue;
        const macro = meta.macroGroupId === 'core' ? 'abs' : meta.macroGroupId;
        result.add(macro as MuscleId);
      }
    }
  }
  return Array.from(result);
}

interface DayVitalsGateResult {
  state: VitalsAnabolicState;
  vitalsMultiplier: number;
  illnessCatabolismGrams: number;
  reasonBg?: string;
  bodyTempC: number | null;
  spo2Percent: number | null;
  respiratoryRate: number | null;
}

const INFECTION_SYMPTOM_TOKENS = [
  'гърло',
  'нос',
  'синус',
  'кашлиц',
  'втрисан',
  'хрема',
  'температур',
  'стомах',
  'гадене',
  'тръпки',
  'грип',
  'вирус',
];

function evaluateDayVitalsAnabolicGate(params: {
  dateKey: string;
  log: DailyBiometricLog | undefined;
  hrv: number | null;
  hrvBaseline30d: number | null;
  restingHr: number | null;
  restingHrBaseline30d: number | null;
  respRateByDate: Map<string, number>;
  illnessEpisodes: IllnessEpisode[];
  intradayCheckinsForDate: IntradayHealthCheckin[];
  allowMildCatabolismOnIllness: boolean;
  proteinPerKg: number | null;
  energyBalanceKcal: number | null;
}): DayVitalsGateResult {
  const {
    dateKey,
    log,
    hrv,
    hrvBaseline30d,
    restingHr,
    restingHrBaseline30d,
    respRateByDate,
    illnessEpisodes,
    intradayCheckinsForDate,
    allowMildCatabolismOnIllness,
    proteinPerKg,
    energyBalanceKcal,
  } = params;

  const intradayTemps = intradayCheckinsForDate
    .map((c) => c.tempC)
    .filter((v): v is number => isPositiveNum(v));
  const intradaySpo2s = intradayCheckinsForDate
    .map((c) => c.spo2Percent)
    .filter((v): v is number => isPositiveNum(v));

  const bodyTempC =
    intradayTemps.length > 0
      ? round1(Math.max(...intradayTemps, isPositiveNum(log?.bodyTempC) ? log!.bodyTempC! : 0))
      : isPositiveNum(log?.bodyTempC)
        ? round1(log!.bodyTempC!)
        : null;
  const spo2Percent =
    intradaySpo2s.length > 0
      ? Math.round(Math.min(...intradaySpo2s, isPositiveNum(log?.spo2Percent) ? log!.spo2Percent! : 100))
      : isPositiveNum(log?.spo2Percent)
        ? Math.round(log!.spo2Percent!)
        : null;
  const respiratoryRate = isPositiveNum(log?.respiratoryRate)
    ? round1(log!.respiratoryRate!)
    : null;
  const skinTempDev =
    typeof log?.skinTempDeviationC === 'number' && Number.isFinite(log.skinTempDeviationC)
      ? round1(log.skinTempDeviationC)
      : null;

  const priorResp: number[] = [];
  for (let offset = 1; offset <= 14; offset++) {
    const rv = respRateByDate.get(shiftDateKey(dateKey, -offset));
    if (rv !== undefined) priorResp.push(rv);
  }
  const respBaseline14d = priorResp.length >= 3 ? safeMean(priorResp) : null;
  const respDelta =
    respiratoryRate !== null && respBaseline14d !== null
      ? round1(respiratoryRate - respBaseline14d)
      : null;

  const rhrDelta =
    restingHr !== null && restingHrBaseline30d !== null
      ? round1(restingHr - restingHrBaseline30d)
      : null;
  const hrvDropPct =
    hrv !== null && hrvBaseline30d !== null && hrvBaseline30d > 0
      ? round1(((hrvBaseline30d - hrv) / hrvBaseline30d) * 100)
      : null;

  const severeReasons: string[] = [];
  const mildReasons: string[] = [];
  let isRecoveringEpisode = false;

  // 1. Direct biometric illness signals (aligned with vitalsTriageEngine)
  if (bodyTempC !== null) {
    if (bodyTempC >= 38.0) {
      severeReasons.push(`температура ${bodyTempC.toFixed(1)}°C`);
    } else if (bodyTempC >= 37.2) {
      mildReasons.push(`повишена темп. ${bodyTempC.toFixed(1)}°C`);
    }
  }
  if (spo2Percent !== null) {
    if (spo2Percent < 94) {
      severeReasons.push(`нисък SpO2 (${spo2Percent}%)`);
    } else if (spo2Percent < 95) {
      mildReasons.push(`SpO2 ${spo2Percent}% (<95%)`);
    }
  }
  if (respiratoryRate !== null) {
    if (respiratoryRate >= 22) {
      severeReasons.push(`учестено дишане (${respiratoryRate}/мин)`);
    } else if (respiratoryRate >= 20 || (respDelta !== null && respDelta >= 2)) {
      mildReasons.push(`повишено дишане (${respiratoryRate}/мин)`);
    }
  }
  if (rhrDelta !== null && rhrDelta >= 5 && hrvDropPct !== null && hrvDropPct >= 15) {
    if (rhrDelta >= 8 || hrvDropPct >= 25) {
      severeReasons.push(`RHR +${rhrDelta} bpm и HRV -${Math.round(hrvDropPct)}%`);
    } else {
      mildReasons.push(`RHR +${rhrDelta} bpm и HRV -${Math.round(hrvDropPct)}%`);
    }
  }
  if (skinTempDev !== null && skinTempDev >= 0.8 && severeReasons.length === 0 && mildReasons.length === 0) {
    mildReasons.push(`кожна темп. +${skinTempDev.toFixed(1)}°C`);
  }

  // 2. Active/Recovering Illness Episodes
  for (const ep of illnessEpisodes) {
    if (!ep || !isValidDateKey(ep.startDate) || dateKey < ep.startDate) continue;
    const daysSinceStart = diffCalendarDays(ep.startDate, dateKey);
    const hasCheckinOnDate = ep.dailyCheckins?.some((ci) => ci.date === dateKey) ?? false;
    const maxWindow = Math.max((ep.estimatedRecoveryDays || 4) + 3, 10);

    let coversDate = false;
    if (ep.status === 'resolved') {
      coversDate = Boolean(ep.endDate && isValidDateKey(ep.endDate) && dateKey <= ep.endDate);
    } else {
      coversDate = hasCheckinOnDate || daysSinceStart <= maxWindow;
    }
    if (!coversDate) continue;

    const dayCi = ep.dailyCheckins?.find((ci) => ci.date === dateKey);
    if (ep.status === 'recovering') {
      isRecoveringEpisode = true;
    } else if (ep.primaryClassification === 'illness') {
      const severeEp =
        (ep.peakTempC !== undefined && ep.peakTempC >= 38.0) ||
        (dayCi?.tempC !== undefined && dayCi.tempC >= 38.0) ||
        (dayCi?.severity1to10 !== undefined && dayCi.severity1to10 >= 6) ||
        ep.status === 'active';
      if (severeEp) {
        severeReasons.push(`активен епизод (${ep.symptoms.slice(0, 2).join(', ') || 'инфекция'})`);
      } else {
        mildReasons.push(`здравен епизод (${ep.symptoms.slice(0, 2).join(', ') || 'неразположение'})`);
      }
    } else if (ep.status === 'active') {
      mildReasons.push(
        ep.primaryClassification === 'overtraining'
          ? 'активна претренираност (Vitals)'
          : 'натрупан сънен дълг (Vitals)',
      );
    }
  }

  // 3. Intraday Health Check-ins
  for (const ci of intradayCheckinsForDate) {
    const symLower = `${(ci.symptoms ?? []).join(' ')} ${ci.note ?? ''}`.toLowerCase();
    const hasInfectionSym = INFECTION_SYMPTOM_TOKENS.some((tok) => symLower.includes(tok));
    if (ci.feelingScore1to10 !== undefined && ci.feelingScore1to10 <= 3 && hasInfectionSym) {
      severeReasons.push(`интрадей статус ${ci.feelingScore1to10}/10 (${ci.symptoms.slice(0, 2).join(', ')})`);
    } else if (
      (ci.feelingScore1to10 !== undefined && ci.feelingScore1to10 <= 5 && hasInfectionSym) ||
      (ci.trend === 'worse' && hasInfectionSym)
    ) {
      mildReasons.push(`симптоми през деня (${ci.symptoms.slice(0, 2).join(', ')})`);
    }
  }

  if (severeReasons.length > 0) {
    let illnessCatabolismGrams = 0;
    if (allowMildCatabolismOnIllness) {
      let loss = 5.5;
      if ((bodyTempC !== null && bodyTempC >= 38.5) || (spo2Percent !== null && spo2Percent < 94)) {
        loss += 2.0;
      }
      if (proteinPerKg !== null && proteinPerKg >= 1.6) {
        loss -= 2.0;
      } else if (proteinPerKg !== null && proteinPerKg < 1.2) {
        loss += 1.5;
      }
      if (energyBalanceKcal !== null && energyBalanceKcal < -300) {
        loss += 1.5;
      }
      illnessCatabolismGrams = round1(clamp(loss, 3.0, 10.0));
    }
    return {
      state: 'illness_severe',
      vitalsMultiplier: 0,
      illnessCatabolismGrams,
      reasonBg: `Имунен приоритет (${severeReasons.slice(0, 2).join(' · ')})`,
      bodyTempC,
      spo2Percent,
      respiratoryRate,
    };
  }

  if (mildReasons.length > 0) {
    let illnessCatabolismGrams = 0;
    if (
      allowMildCatabolismOnIllness &&
      ((energyBalanceKcal !== null && energyBalanceKcal < -350) ||
        (proteinPerKg !== null && proteinPerKg < 1.1))
    ) {
      illnessCatabolismGrams = 3.5;
    }
    return {
      state: 'illness_mild',
      vitalsMultiplier: 0.15,
      illnessCatabolismGrams,
      reasonBg: `Vitals сигнал (${mildReasons.slice(0, 2).join(' · ')})`,
      bodyTempC,
      spo2Percent,
      respiratoryRate,
    };
  }

  if (isRecoveringEpisode) {
    return {
      state: 'recovering',
      vitalsMultiplier: 0.45,
      illnessCatabolismGrams: 0,
      reasonBg: 'Фаза на възстановяване след боледуване (45% анаболен капацитет)',
      bodyTempC,
      spo2Percent,
      respiratoryRate,
    };
  }

  return {
    state: 'healthy',
    vitalsMultiplier: 1.0,
    illnessCatabolismGrams: 0,
    bodyTempC,
    spo2Percent,
    respiratoryRate,
  };
}

function buildFactorsAndExplanation(params: {
  point: DailyMuscleAndHealthPoint;
  trainingGoal: TrainingGoalPhase;
  dailyStepsGoal: number;
  hasAnyHistory: boolean;
}): {
  healthLabel: string;
  recompositionStatus: RecompositionStatus;
  recompositionLabel: string;
  summaryHeadline: string;
  summaryExplanation: string;
  helpingFactors: MuscleHealthFactor[];
  limitingFactors: MuscleHealthFactor[];
  factors: MuscleHealthFactor[];
} {
  const { point, trainingGoal, dailyStepsGoal, hasAnyHistory } = params;
  const helpingFactors: MuscleHealthFactor[] = [];
  const limitingFactors: MuscleHealthFactor[] = [];

  if (!hasAnyHistory) {
    return {
      healthLabel: 'Няма данни',
      recompositionStatus: 'insufficient_data',
      recompositionLabel: 'Очаква данни',
      summaryHeadline: 'Няма достатъчно данни за изчисление',
      summaryExplanation:
        'Въведи дневен запис (сън, протеин, тегло, крачки) или импортирай Hevy тренировка, за да се активира динамичният модел за мускулна маса и здравен индекс.',
      helpingFactors: [],
      limitingFactors: [],
      factors: [],
    };
  }

  // 0. Health / Vitals & Illness Gate (highest physiological priority!)
  if (point.vitalsHealthState === 'illness_severe') {
    limitingFactors.push({
      id: 'vitals-illness-severe',
      direction: 'limiting',
      category: 'vitals',
      label: point.vitalsReasonBg ?? 'Активно боледуване / висока температура',
      detail:
        'При остра инфекция или повишена температура организмът насочва ресурсите към имунитета. Мускулният синтез е стопиран (0%), а при нисък протеин/калории се отчита лек катаболизъм.',
      impactText:
        point.dailyMuscleChangeGrams < 0
          ? `${formatGrams(point.dailyMuscleChangeGrams)} г/ден`
          : 'Синтез 0%',
    });
  } else if (point.vitalsHealthState === 'illness_mild') {
    limitingFactors.push({
      id: 'vitals-illness-mild',
      direction: 'limiting',
      category: 'vitals',
      label: point.vitalsReasonBg ?? 'Ранен Vitals сигнал за натоварване/инфекция',
      detail:
        'Отклоненията в температура, SpO2, дишане или HRV+RHR ограничават анаболния капацитет до ~15%, докато показателите се нормализират.',
      impactText: 'Капацитет 15%',
    });
  } else if (point.vitalsHealthState === 'recovering') {
    limitingFactors.push({
      id: 'vitals-recovering',
      direction: 'limiting',
      category: 'vitals',
      label: 'Възстановяване след боледуване',
      detail:
        'Тялото излиза от здравен епизод — анаболният отговор постепенно се връща (~45% капацитет). Фокус върху сън, течности и плавно натоварване.',
      impactText: 'Капацитет 45%',
    });
  }

  // 1. Mechanical stimulus
  if (point.workingSets48h > 0 || point.stimulusScore > 0) {
    const progSuffix =
      point.progressionPct48h !== null
        ? `, прогресия ${point.progressionPct48h >= 0 ? '+' : ''}${point.progressionPct48h}%`
        : '';
    helpingFactors.push({
      id: 'stimulus-active',
      direction: 'helping',
      category: 'stimulus',
      label:
        point.workingSets48h > 0
          ? `Активен силов стимул (48 ч.): ${point.workingSets48h} работни серии`
          : 'Активна силова тренировка (48 ч. прозорец)',
      detail:
        point.workingSets48h > 0
          ? `Тонаж ${formatNumberBg(point.tonnageKg48h)} кг${progSuffix} в прозореца на последните 24–48 часа поддържа висок мускулен протеинов синтез.`
          : 'Отбелязаната тренировка в дневника активира мускулния протеинов синтез в 48-часовия прозорец. Импортирай Hevy за още по-точна оценка по серии и прогресия.',
      impactText: `Стимул ${point.stimulusScore}/100`,
    });
  } else {
    limitingFactors.push({
      id: 'stimulus-missing',
      direction: 'limiting',
      category: 'stimulus',
      label: 'Няма силов стимул в последните 48 часа',
      detail:
        'Без скорошна силова тренировка базовият мускулен синтез е минимален — тялото само поддържа наличната тъкан (без изкуствено дневно качване).',
      impactText: 'Стимул 0/100',
    });
  }

  // 2. Protein
  if (point.proteinPerKg !== null) {
    if (point.proteinPerKg >= 1.8) {
      helpingFactors.push({
        id: 'protein-optimal',
        direction: 'helping',
        category: 'protein',
        label: `Оптимален протеин: ${point.proteinPerKg.toFixed(2)} г/кг (${formatNumberBg(point.proteinGrams ?? 0)} г)`,
        detail:
          'Покрива оптималния натурален диапазон (1.8–2.2 г/кг) за максимален мускулен синтез и защита на чистата маса.',
        impactText: `${point.proteinPerKg.toFixed(2)} г/кг`,
      });
    } else if (point.proteinPerKg >= 1.4) {
      limitingFactors.push({
        id: 'protein-suboptimal',
        direction: 'limiting',
        category: 'protein',
        label: `Умерен протеин: ${point.proteinPerKg.toFixed(2)} г/кг`,
        detail:
          'Под целевите 1.8–2.2 г/кг — добави 25–40 г чист протеин, за да отключиш пълния анаболен отговор.',
        impactText: `${point.proteinPerKg.toFixed(2)} г/кг`,
      });
    } else {
      limitingFactors.push({
        id: 'protein-low',
        direction: 'limiting',
        category: 'protein',
        label: `Нисък протеин: ${point.proteinPerKg.toFixed(2)} г/кг`,
        detail:
          'Недостатъчният прием на аминокиселини (< 1.4 г/кг) силно ограничава мускулния растеж и възстановяването.',
        impactText: `${point.proteinPerKg.toFixed(2)} г/кг`,
      });
    }
  } else {
    limitingFactors.push({
      id: 'protein-missing',
      direction: 'limiting',
      category: 'protein',
      label: 'Липсва въведен протеин за деня',
      detail:
        'Моделът използва консервативна оценка без точен запис на протеина в „Дневен запис“.',
      impactText: 'Непопълнен',
    });
  }

  // 3. Energy balance & Weight trend
  if (point.energyBalanceKcal !== null) {
    if (point.energyBalanceKcal >= 100 && point.energyBalanceKcal <= 450) {
      helpingFactors.push({
        id: 'energy-lean-surplus',
        direction: 'helping',
        category: 'energy',
        label: `Контролиран излишък: +${point.energyBalanceKcal} kcal`,
        detail: `Прием ${formatNumberBg(point.caloriesIntake ?? 0)} kcal спрямо TDEE ${formatNumberBg(point.tdee ?? 0)} kcal подкрепя чиста хипертрофия с минимално омазняване.`,
        impactText: `+${point.energyBalanceKcal} kcal`,
      });
    } else if (
      point.energyBalanceKcal >= -300 &&
      point.energyBalanceKcal < 100 &&
      point.workingSets48h > 0 &&
      (point.proteinPerKg ?? 0) >= 1.8
    ) {
      helpingFactors.push({
        id: 'energy-recomp',
        direction: 'helping',
        category: 'energy',
        label: `Условия за рекомпозиция (${point.energyBalanceKcal >= 0 ? `+${point.energyBalanceKcal}` : point.energyBalanceKcal} kcal)`,
        detail:
          'Лекият енергиен баланс + висок протеин и силов стимул позволяват едновременно запазване/покачване на мускул и топене на мазнини.',
        impactText: `${point.energyBalanceKcal >= 0 ? '+' : ''}${point.energyBalanceKcal} kcal`,
      });
    } else if (point.energyBalanceKcal < -400) {
      limitingFactors.push({
        id: 'energy-deep-deficit',
        direction: 'limiting',
        category: 'energy',
        label: `Дълбок калориен дефицит: ${point.energyBalanceKcal} kcal`,
        detail:
          'Големият дефицит потиска анаболните сигнали (mTOR) и при липса на достатъчно протеин/стимул крие риск от загуба на мускулна тъкан.',
        impactText: `${point.energyBalanceKcal} kcal`,
      });
    } else if (point.energyBalanceKcal > 550) {
      limitingFactors.push({
        id: 'energy-high-surplus',
        direction: 'limiting',
        category: 'energy',
        label: `Висок калориен излишък: +${point.energyBalanceKcal} kcal`,
        detail:
          'Излишъкът над ~500 kcal не ускорява допълнително мускулния растеж, а повишава натрупването на мазнини.',
        impactText: `+${point.energyBalanceKcal} kcal`,
      });
    }
  }

  if (
    point.waterFluctuationKg !== null &&
    Math.abs(point.waterFluctuationKg) >= 0.4
  ) {
    const sign = point.waterFluctuationKg > 0 ? '+' : '';
    helpingFactors.push({
      id: 'water-filter',
      direction: 'neutral',
      category: 'weight_trend',
      label: `Филтрирано водно колебание: ${sign}${point.waterFluctuationKg.toFixed(2)} кг спрямо 7-дн. средна`,
      detail: `Днешното тегло (${point.rawWeightKg?.toFixed(1)} кг) е сравнено със 7-дневната пълзяща средна (${point.rolling7dWeightKg?.toFixed(1)} кг), за да не се бърка задържането на вода/гликоген с реална тъкан.`,
      impactText: `${point.rolling7dWeightKg?.toFixed(1)} кг (7д)`,
    });
  }

  // 4. Sleep & Architecture
  if (point.sleepHours !== null) {
    const stagePart =
      point.deepSleepMins !== null || point.remSleepMins !== null
        ? ` (Дълбок: ${point.deepSleepMins ?? '—'} мин · REM: ${point.remSleepMins ?? '—'} мин)`
        : '';
    if (point.sleepHours >= 7.2 && point.healthSubScores.sleepScore >= 75) {
      helpingFactors.push({
        id: 'sleep-good',
        direction: 'helping',
        category: 'sleep',
        label: `Добър възстановителен сън: ${formatNumberBg(point.sleepHours)} ч${stagePart}`,
        detail:
          'Оптималният сън подпомага нощната секреция на растежен хормон, тестостерона и възстановяването на ЦНС.',
        impactText: `Сън ${point.healthSubScores.sleepScore}/100`,
      });
    } else if (point.sleepHours < 6.5 || point.healthSubScores.sleepScore < 60) {
      limitingFactors.push({
        id: 'sleep-low',
        direction: 'limiting',
        category: 'sleep',
        label: `Недостатъчен/накъсан сън: ${formatNumberBg(point.sleepHours)} ч${stagePart}`,
        detail:
          'Под 6.5 ч сън или слабите фази на дълбок/REM сън повишават кортизола и намаляват протеиновия синтез.',
        impactText: `Сън ${point.healthSubScores.sleepScore}/100`,
      });
    }
  }

  // 5. HRV & Resting HR
  if (point.hrv !== null && point.hrvBaseline30d !== null && point.hrvBaseline30d > 0) {
    const pctDiff = Math.round(
      ((point.hrv - point.hrvBaseline30d) / point.hrvBaseline30d) * 100,
    );
    if (pctDiff >= -5) {
      helpingFactors.push({
        id: 'hrv-balanced',
        direction: 'helping',
        category: 'vitals',
        label: `HRV в баланс: ${point.hrv} ms (${pctDiff >= 0 ? `+${pctDiff}` : pctDiff}% спрямо базата)`,
        detail: `Личната ти 30-дневна база е ${point.hrvBaseline30d} ms — нервната система е добре адаптирана.`,
        impactText: `${point.hrv} ms`,
      });
    } else if (pctDiff <= -12) {
      limitingFactors.push({
        id: 'hrv-suppressed',
        direction: 'limiting',
        category: 'vitals',
        label: `Понижен HRV: ${point.hrv} ms (${pctDiff}% под базата)`,
        detail: `HRV е значително под 30-дневната ти база (${point.hrvBaseline30d} ms) — сигнал за натрупана умора или стрес.`,
        impactText: `${pctDiff}% HRV`,
      });
    }
  }

  if (
    point.restingHr !== null &&
    point.restingHrBaseline30d !== null &&
    point.restingHr - point.restingHrBaseline30d >= 4
  ) {
    const delta = round1(point.restingHr - point.restingHrBaseline30d);
    limitingFactors.push({
      id: 'rhr-elevated',
      direction: 'limiting',
      category: 'vitals',
      label: `Повишен пулс в покой: ${point.restingHr} bpm (+${delta} над базата)`,
      detail:
        'Покаченият сутрешен пулс показва незавършено възстановяване или системен стрес.',
      impactText: `+${delta} bpm`,
    });
  }

  // 6. Habits
  if (point.harmfulHabitsCount > 0) {
    limitingFactors.push({
      id: 'habits-harmful',
      direction: 'limiting',
      category: 'habits',
      label: `Вредни фактори (${point.harmfulHabitsCount}): ${point.harmfulHabitsList.join(', ')}`,
      detail:
        'Алкохолът, никотинът, късното лягане и високият стрес директно потискат анаболния отговор и здравния индекс.',
      impactText: `-${point.harmfulHabitsCount * 18} т.`,
    });
  } else if (point.habitsPct !== null && point.habitsPct >= 75) {
    helpingFactors.push({
      id: 'habits-strong',
      direction: 'helping',
      category: 'habits',
      label: `Дисциплина в навиците: ${point.habitsCompletedCount}/${point.habitsTotalCount} (${point.habitsPct}%)`,
      detail:
        'Изпълнените полезни навици (хидратация, креатин, мобилност) подсилват възстановяването и клетъчния обем.',
      impactText: `${point.habitsPct}%`,
    });
  } else if (point.habitsPct !== null && point.habitsPct < 40) {
    limitingFactors.push({
      id: 'habits-low',
      direction: 'limiting',
      category: 'habits',
      label: `Ниско изпълнение на навиците: ${point.habitsPct}%`,
      detail:
        'Под 40% изпълнени полезни навици — последователността в базовите навици ускорява възстановяването.',
      impactText: `${point.habitsPct}%`,
    });
  }

  if (point.steps !== null && point.steps >= dailyStepsGoal) {
    helpingFactors.push({
      id: 'steps-goal',
      direction: 'helping',
      category: 'energy',
      label: `Движение: ${formatNumberBg(point.steps)} крачки`,
      detail: `Постигната дневна цел (${formatNumberBg(dailyStepsGoal)} крачки) — по-добра инсулинова чувствителност и кръвообращение.`,
      impactText: `${formatNumberBg(point.steps)} кр.`,
    });
  }

  const healthLabel =
    point.healthIndex >= 82
      ? 'Отличен здравен статус'
      : point.healthIndex >= 65
        ? 'Добър баланс'
        : point.healthIndex >= 45
          ? 'Умерено натоварване'
          : 'Нужда от възстановяване';

  let recompositionStatus: RecompositionStatus = 'maintenance';
  let recompositionLabel = 'Поддържане';

  if (point.dailyMuscleChangeGrams <= -2) {
    recompositionStatus = 'catabolic_risk';
    recompositionLabel = 'Катаболен риск';
  } else if (
    point.dailyMuscleChangeGrams >= 8 &&
    (point.energyBalanceKcal === null || point.energyBalanceKcal >= 0) &&
    trainingGoal !== 'fat_loss'
  ) {
    recompositionStatus = 'lean_hypertrophy';
    recompositionLabel = 'Чист мускулен растеж';
  } else if (
    point.dailyMuscleChangeGrams > 2 &&
    ((point.energyBalanceKcal !== null && point.energyBalanceKcal < 100) ||
      (point.weightTrend7dDeltaKg !== null && point.weightTrend7dDeltaKg <= 0.05))
  ) {
    recompositionStatus = 'recomposition';
    recompositionLabel = 'Рекомпозиция (мускул + релеф)';
  } else if (
    point.dailyMuscleChangeGrams >= -1.5 &&
    point.energyBalanceKcal !== null &&
    point.energyBalanceKcal < -150
  ) {
    recompositionStatus = 'lean_cut_preserve';
    recompositionLabel = 'Запазване при изчистване';
  }

  const gainPrefix =
    point.dailyMuscleChangeGrams > 0
      ? `+${formatGrams(point.dailyMuscleChangeGrams)}`
      : formatGrams(point.dailyMuscleChangeGrams);

  const summaryHeadline = `${recompositionLabel} · ${gainPrefix} г/ден · Здравен индекс ${point.healthIndex}/100`;

  const topHelp = helpingFactors[0]?.label;
  const topLimit = limitingFactors[0]?.label;
  const parts: string[] = [];
  if (topHelp) parts.push(`Подпомага: ${topHelp}.`);
  if (topLimit) parts.push(`Ограничава: ${topLimit}.`);
  const summaryExplanation =
    parts.length > 0
      ? parts.join(' ')
      : 'Продължавай да записваш сън, хранене и тренировки за по-прецизна дневна картина.';

  return {
    healthLabel,
    recompositionStatus,
    recompositionLabel,
    summaryHeadline,
    summaryExplanation,
    helpingFactors,
    limitingFactors,
    factors: [...helpingFactors, ...limitingFactors],
  };
}

function buildBiaAnchorComparison(params: {
  biaHistory: BiaHistoryRecord[];
  allDailyPoints: DailyMuscleAndHealthPoint[];
  anchorDate: string;
  todayKey: string;
}): BiaAnchorComparison | null {
  const { biaHistory, allDailyPoints, anchorDate, todayKey } = params;
  const biaWithMuscle = biaHistory.filter(
    (r) => typeof r.skeletalMuscleKg === 'number' && Number.isFinite(r.skeletalMuscleKg),
  );
  if (biaWithMuscle.length === 0) return null;

  const latestBia = biaWithMuscle[biaWithMuscle.length - 1];
  const latestBiaMuscleKg = round2(latestBia.skeletalMuscleKg as number);
  const daysSinceLatestBia = Math.max(0, diffCalendarDays(latestBia.date, todayKey));

  const bioModelDeltaSinceLatestBiaGrams = round1(
    allDailyPoints
      .filter((p) => p.date > latestBia.date && p.date <= anchorDate)
      .reduce((sum, p) => sum + p.dailyMuscleChangeGrams, 0),
  );

  const bioProjectedCurrentMuscleKg = round2(
    latestBiaMuscleKg + bioModelDeltaSinceLatestBiaGrams / 1000,
  );

  const deltaSign = bioModelDeltaSinceLatestBiaGrams >= 0 ? '+' : '';
  const daysPhrase =
    daysSinceLatestBia === 0
      ? 'днес'
      : daysSinceLatestBia === 1
        ? 'преди 1 ден'
        : `преди ${daysSinceLatestBia} дни`;

  const summaryBg = `Последен BIA (${daysPhrase}): ${latestBiaMuscleKg.toFixed(1)} кг → Био-реалистичен прираст оттогава: ${deltaSign}${formatGrams(bioModelDeltaSinceLatestBiaGrams)} г (${bioProjectedCurrentMuscleKg.toFixed(2)} кг)`;

  if (biaWithMuscle.length < 2) {
    return {
      anchorSource: 'latest_bia',
      latestBiaDate: latestBia.date,
      latestBiaMuscleKg,
      latestBiaBodyFatPct: latestBia.bodyFatPercent ?? null,
      daysSinceLatestBia,
      bioModelDeltaSinceLatestBiaGrams,
      bioProjectedCurrentMuscleKg,
      totalBiaMuscleMeasurements: biaWithMuscle.length,
      previousBiaDate: null,
      previousBiaMuscleKg: null,
      biaObservedDeltaGrams: null,
      bioModelDeltaBetweenBiaGrams: null,
      alignmentStatus: 'single_anchor',
      summaryBg,
      validationNoteBg:
        'Използва се реалното BIA измерване като котва. Запиши ново BIA измерване след 7–14 дни, за да сравниш тренда на часовника с модела.',
    };
  }

  const prevBia = biaWithMuscle[biaWithMuscle.length - 2];
  const previousBiaMuscleKg = round2(prevBia.skeletalMuscleKg as number);
  const biaObservedDeltaGrams = Math.round(
    (latestBiaMuscleKg - previousBiaMuscleKg) * 1000,
  );
  const bioModelDeltaBetweenBiaGrams = round1(
    allDailyPoints
      .filter((p) => p.date > prevBia.date && p.date <= latestBia.date)
      .reduce((sum, p) => sum + p.dailyMuscleChangeGrams, 0),
  );
  const spanDays = Math.max(1, diffCalendarDays(prevBia.date, latestBia.date));
  const diffGrams = biaObservedDeltaGrams - bioModelDeltaBetweenBiaGrams;

  let alignmentStatus: BiaModelAlignmentStatus = 'confirmed';
  let validationNoteBg: string;

  const obsSign = biaObservedDeltaGrams >= 0 ? '+' : '';
  const modSign = bioModelDeltaBetweenBiaGrams >= 0 ? '+' : '';

  if (Math.abs(diffGrams) <= 350) {
    alignmentStatus = 'confirmed';
    validationNoteBg = `Трендът на часовника потвърждава био-модела (${spanDays} дн.): BIA ${obsSign}${formatGrams(biaObservedDeltaGrams)} г vs. Био-модел ${modSign}${formatGrams(bioModelDeltaBetweenBiaGrams)} г.`;
  } else if (diffGrams > 600 && spanDays <= 7) {
    alignmentStatus = 'water_noise_high';
    validationNoteBg = `BIA показва рязко по-висок скок (${obsSign}${formatGrams(biaObservedDeltaGrams)} г за ${spanDays} дн. vs. модел ${modSign}${formatGrams(bioModelDeltaBetweenBiaGrams)} г) — вероятно по-висока хидратация или гликоген.`;
  } else if (diffGrams < -600 && spanDays <= 7) {
    alignmentStatus = 'water_noise_low';
    validationNoteBg = `BIA показва рязък временен спад (${obsSign}${formatGrams(biaObservedDeltaGrams)} г за ${spanDays} дн. vs. модел ${modSign}${formatGrams(bioModelDeltaBetweenBiaGrams)} г) — вероятно дехидратация или изчерпан гликоген.`;
  } else {
    alignmentStatus = 'diverging';
    validationNoteBg = `Разминаване между BIA (${obsSign}${formatGrams(biaObservedDeltaGrams)} г за ${spanDays} дн.) и модела (${modSign}${formatGrams(bioModelDeltaBetweenBiaGrams)} г) — следи 14-дневния изгладен тренд при еднакви сутрешни условия.`;
  }

  return {
    anchorSource: 'latest_bia',
    latestBiaDate: latestBia.date,
    latestBiaMuscleKg,
    latestBiaBodyFatPct: latestBia.bodyFatPercent ?? null,
    daysSinceLatestBia,
    bioModelDeltaSinceLatestBiaGrams,
    bioProjectedCurrentMuscleKg,
    totalBiaMuscleMeasurements: biaWithMuscle.length,
    previousBiaDate: prevBia.date,
    previousBiaMuscleKg,
    biaObservedDeltaGrams,
    bioModelDeltaBetweenBiaGrams,
    alignmentStatus,
    summaryBg,
    validationNoteBg,
  };
}

/**
 * Computes daily & cumulative lean muscle mass change (-15 g to +25 g/day),
 * 7-day rolling weight trend (filtering water fluctuations), and a 0–100 Health
 * Index from real `database.json` data (`dailyLogs`, `hevyWorkouts`, `habitItems`,
 * `profile`).
 */
export function computeMuscleAndHealthReport(
  input: MuscleAndHealthInput,
): MuscleAndHealthReport {
  const {
    dailyLogs,
    hevyWorkouts,
    habitItems,
    profile,
    todayKey,
    dailyStepsGoal = DEFAULT_DAILY_STEPS_GOAL,
    trainingGoal = 'hypertrophy',
    customExerciseMappings,
    illnessEpisodes = [],
    intradayHealthCheckins = [],
    legacyLogs,
    muscleGrowthSettings,
  } = input;

  const settingsUsed = resolveMuscleGrowthSettings(
    muscleGrowthSettings,
    legacyLogs,
    dailyLogs,
  );
  const hasManualBaseOverride =
    typeof muscleGrowthSettings?.baseMuscleMassKg === 'number' &&
    Number.isFinite(muscleGrowthSettings.baseMuscleMassKg) &&
    muscleGrowthSettings.baseMuscleMassKg >= 5 &&
    muscleGrowthSettings.baseMuscleMassKg <= 200;
  const dailyMaxCap = settingsUsed.maxDailyGainGrams;

  const biaHistory = extractBiaHistory({
    dailyLogs,
    logs: legacyLogs,
  }).filter((r) => r.date <= todayKey);
  const biaTrends = computeBiaTrends(biaHistory);

  const beneficialHabitList = (() => {
    const source = habitItems.length > 0 ? habitItems : DEFAULT_HABIT_ITEMS;
    const filtered = source.filter(
      (h) => classifyHabitPolarity(h) === 'beneficial',
    );
    return filtered.length > 0 ? filtered : DEFAULT_HABIT_ITEMS;
  })();

  const dailyLogMap = new Map<string, DailyBiometricLog>();
  const weightByDate = new Map<string, number>();
  const hrvByDate = new Map<string, number>();
  const rhrByDate = new Map<string, number>();
  const respRateByDate = new Map<string, number>();

  for (const log of dailyLogs) {
    if (!log || !isValidDateKey(log.date) || log.date > todayKey) continue;
    dailyLogMap.set(log.date, log);
    if (isPositiveNum(log.weightKg)) weightByDate.set(log.date, log.weightKg);
    if (isPositiveNum(log.hrv)) hrvByDate.set(log.date, log.hrv);
    if (isPositiveNum(log.restingHr)) rhrByDate.set(log.date, log.restingHr);
    if (isPositiveNum(log.respiratoryRate)) {
      respRateByDate.set(log.date, log.respiratoryRate);
    }
  }

  const intradayByDate = new Map<string, IntradayHealthCheckin[]>();
  for (const ci of intradayHealthCheckins) {
    if (!ci || !isValidDateKey(ci.date) || ci.date > todayKey) continue;
    const list = intradayByDate.get(ci.date) ?? [];
    list.push(ci);
    intradayByDate.set(ci.date, list);
  }

  const strengthWorkoutsByDate = new Map<string, HevyWorkout[]>();
  const hevyMusclesByDate = new Map<string, MuscleId[]>();
  const allStrengthSummariesSorted: WorkoutStimulusSummary[] = [];

  const profileWeight =
    typeof profile.weightKg === 'number' &&
    Number.isFinite(profile.weightKg) &&
    profile.weightKg > 0
      ? profile.weightKg
      : 78;

  const sortedWorkouts = [...hevyWorkouts]
    .filter((w) => w && isValidDateKey(w.date) && w.date <= todayKey)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const w of sortedWorkouts) {
    if (isBoxingWorkout(w)) continue;
    const list = strengthWorkoutsByDate.get(w.date) ?? [];
    list.push(w);
    strengthWorkoutsByDate.set(w.date, list);
    allStrengthSummariesSorted.push(
      summarizeWorkoutStimulus(w, weightByDate.get(w.date) ?? profileWeight),
    );
  }
  for (const [d, list] of strengthWorkoutsByDate.entries()) {
    hevyMusclesByDate.set(d, mapHevyWorkoutsToMacroMuscles(list, customExerciseMappings));
  }

  const legacyTrainedDates = new Set<string>();
  if (legacyLogs) {
    for (const [d, entry] of Object.entries(legacyLogs)) {
      if (!entry || !isValidDateKey(d) || d > todayKey) continue;
      if (isPositiveNum(entry.weightKg) && !weightByDate.has(d)) {
        weightByDate.set(d, entry.weightKg);
      }
      if (entry.trained || (Array.isArray(entry.muscles) && entry.muscles.length > 0)) {
        legacyTrainedDates.add(d);
      }
    }
  }

  const allDatesSet = new Set<string>([
    ...dailyLogMap.keys(),
    ...strengthWorkoutsByDate.keys(),
    ...legacyTrainedDates,
    ...intradayByDate.keys(),
  ]);
  for (const ep of illnessEpisodes) {
    if (ep && isValidDateKey(ep.startDate) && ep.startDate <= todayKey) {
      allDatesSet.add(ep.startDate);
    }
  }
  const sortedRecordedDates = Array.from(allDatesSet).sort();
  const hasAnyHistory = sortedRecordedDates.length > 0;

  if (!hasAnyHistory) {
    const emptyPoint: DailyMuscleAndHealthPoint = {
      date: todayKey,
      shortDate: formatShortDay(todayKey),
      rawWeightKg: null,
      rolling7dWeightKg:
        typeof profile.weightKg === 'number' && profile.weightKg > 0
          ? profile.weightKg
          : null,
      waterFluctuationKg: null,
      weightTrend7dDeltaKg: null,
      recentWorkoutsCount48h: 0,
      workingSets48h: 0,
      tonnageKg48h: 0,
      progressionPct48h: null,
      stimulusScore: 0,
      proteinGrams: null,
      proteinPerKg: null,
      caloriesIntake: null,
      tdee: null,
      energyBalanceKcal: null,
      energySource: 'none',
      steps: null,
      sleepHours: null,
      deepSleepMins: null,
      remSleepMins: null,
      sleepQuality: null,
      hrv: null,
      hrvBaseline30d: null,
      restingHr: null,
      restingHrBaseline30d: null,
      bodyTempC: null,
      spo2Percent: null,
      respiratoryRate: null,
      vitalsHealthState: 'healthy',
      vitalsMultiplier: 1,
      trainedMusclesFromHevy: [],
      shortReasonBg: 'Няма данни за деня',
      habitsCompletedCount: 0,
      habitsTotalCount: beneficialHabitList.length,
      habitsPct: null,
      harmfulHabitsCount: 0,
      harmfulHabitsList: [],
      healthIndex: 0,
      healthSubScores: {
        sleepScore: 0,
        autonomicScore: 0,
        habitsScore: 0,
        nutritionScore: 0,
      },
      dailyMuscleChangeGrams: 0,
      cumulativeMuscleChangeGrams: 0,
      estimatedMuscleMassKg: settingsUsed.baseMuscleMassKg,
    };

    const meta = buildFactorsAndExplanation({
      point: emptyPoint,
      trainingGoal,
      dailyStepsGoal,
      hasAnyHistory: false,
    });

    const emptyBiaComparison = buildBiaAnchorComparison({
      biaHistory,
      allDailyPoints: [],
      anchorDate: todayKey,
      todayKey,
    });
    const emptyEstimatedKg =
      !hasManualBaseOverride && emptyBiaComparison
        ? emptyBiaComparison.bioProjectedCurrentMuscleKg
        : settingsUsed.baseMuscleMassKg;

    return {
      anchorDate: todayKey,
      todayKey,
      todayPoint: {
        ...emptyPoint,
        estimatedMuscleMassKg: emptyEstimatedKg,
      },
      series30d: [],
      allDailyPoints: [],
      dailyMuscleChangeGrams: 0,
      cumulativeMuscleChangeGrams: 0,
      last7dMuscleChangeGrams: 0,
      last30dMuscleChangeGrams: 0,
      avgDailyRate7dGrams: 0,
      avgHealthIndex7d: 0,
      healthIndex: 0,
      ...meta,
      dataCoverageDays: 0,
      settingsUsed,
      baseMuscleMassKg: settingsUsed.baseMuscleMassKg,
      estimatedCurrentMuscleMassKg: emptyEstimatedKg,
      vitalsHealthState: 'healthy',
      bioDailyMap: {},
      biaAnchorComparison: emptyBiaComparison,
      biaTrends,
    };
  }

  const earliestAllowed = shiftDateKey(todayKey, -730);
  const startDate =
    sortedRecordedDates[0] < earliestAllowed
      ? earliestAllowed
      : sortedRecordedDates[0];

  const totalSpanDays = Math.max(0, diffCalendarDays(startDate, todayKey));
  const allDailyPoints: DailyMuscleAndHealthPoint[] = [];
  const bioDailyMap: Record<string, BioDayMuscleSummary> = {};
  let runningCumulative = 0;
  let lastKnownWeight: number | null =
    typeof profile.weightKg === 'number' &&
    Number.isFinite(profile.weightKg) &&
    profile.weightKg > 0
      ? profile.weightKg
      : null;

  for (let i = 0; i <= totalSpanDays; i++) {
    const dateKey = shiftDateKey(startDate, i);
    const prevDateKey = shiftDateKey(dateKey, -1);
    const log = dailyLogMap.get(dateKey);
    const legacyEntry = legacyLogs?.[dateKey];
    const prevLegacyEntry = legacyLogs?.[prevDateKey];
    const intradayForDate = intradayByDate.get(dateKey) ?? [];

    const weightInfo = computeRollingWeightWindow({
      dateKey,
      weightByDate,
    });
    if (weightInfo.rawWeightKg !== null) {
      lastKnownWeight = weightInfo.rawWeightKg;
    }
    const refWeightKg =
      weightInfo.rolling7dWeightKg ??
      weightInfo.rawWeightKg ??
      lastKnownWeight;

    const hevyStimulus = computeMechanicalStimulus48h({
      dateKey,
      strengthWorkoutsByDate,
      allStrengthSummariesSorted,
      refWeightKg: refWeightKg ?? profileWeight,
    });

    // Bridge manual workouts logged in Overview/Muscles when Hevy has no entry in 48h window
    const legacyTrainedToday = Boolean(
      legacyEntry && (legacyEntry.trained || (legacyEntry.muscles?.length ?? 0) > 0),
    );
    const legacyTrainedYesterday = Boolean(
      prevLegacyEntry && (prevLegacyEntry.trained || (prevLegacyEntry.muscles?.length ?? 0) > 0),
    );
    const effectiveStimulusScore =
      hevyStimulus.stimulusScore > 0
        ? hevyStimulus.stimulusScore
        : legacyTrainedToday
          ? 64
          : legacyTrainedYesterday
            ? 44
            : 0;

    // Sleep: prefer dailyLogs, fallback to legacyLogs (Huawei GT 6 / sleep hours)
    let sleepInfo = computeSleepHealthSubScore(log);
    if (sleepInfo.sleepHours === null && legacyEntry) {
      const legacyRec = getSleepRecoveryInfo(
        legacyEntry.sleepHours,
        getRecoveryOptionsFromLog(legacyEntry),
      );
      sleepInfo = {
        sleepScore: legacyRec.percentage,
        sleepHours: round1(legacyEntry.sleepHours),
        deepSleepMins: null,
        remSleepMins: null,
        sleepQuality: null,
      };
    }

    const autonomicInfo = computeAutonomicSubScore({
      dateKey,
      log,
      hrvByDate,
      rhrByDate,
    });
    const nutritionInfo = computeEnergyAndProteinForDay({
      log,
      refWeightKg,
      heightCm: profile.heightCm,
      dailyStepsGoal,
    });

    const vitalsGate = evaluateDayVitalsAnabolicGate({
      dateKey,
      log,
      hrv: autonomicInfo.hrv,
      hrvBaseline30d: autonomicInfo.hrvBaseline30d,
      restingHr: autonomicInfo.restingHr,
      restingHrBaseline30d: autonomicInfo.restingHrBaseline30d,
      respRateByDate,
      illnessEpisodes,
      intradayCheckinsForDate: intradayForDate,
      allowMildCatabolismOnIllness: settingsUsed.allowMildCatabolismOnIllness,
      proteinPerKg: nutritionInfo.proteinPerKg,
      energyBalanceKcal: nutritionInfo.energyBalanceKcal,
    });

    const completedList = log?.completedHabits ?? [];
    const beneficialDone = completedList.filter(
      (h) => classifyHabitPolarity(h) === 'beneficial',
    ).length;
    const harmfulHabitsList = completedList.filter(
      (h) => classifyHabitPolarity(h) === 'harmful',
    );
    const harmfulHabitsCount = harmfulHabitsList.length;
    const habitsTotalCount = beneficialHabitList.length;
    const hasLog = hasUsableDayData(log) || intradayForDate.length > 0;
    const hasAnyActiveSignal =
      hasLog ||
      effectiveStimulusScore > 0 ||
      vitalsGate.state !== 'healthy';

    const habitsPct = hasLog
      ? Math.round(clamp((beneficialDone / Math.max(1, habitsTotalCount)) * 100, 0, 100))
      : null;
    const habitsScore =
      habitsPct !== null
        ? clamp(habitsPct - harmfulHabitsCount * 18, 0, 100)
        : 50;

    const vitalsHealthPenalty =
      vitalsGate.state === 'illness_severe'
        ? 38
        : vitalsGate.state === 'illness_mild'
          ? 20
          : vitalsGate.state === 'recovering'
            ? 8
            : 0;

    const healthIndex = hasAnyActiveSignal
      ? Math.round(
          clamp(
            sleepInfo.sleepScore * 0.35 +
              autonomicInfo.autonomicScore * 0.25 +
              habitsScore * 0.2 +
              nutritionInfo.nutritionScore * 0.2 -
              vitalsHealthPenalty,
            0,
            100,
          ),
        )
      : 0;

    // Evaluate daily lean muscle mass change based on physiology (Vitals, Sleep, Stimulus, Nutrition & Experience Cap)
    let dailyMuscleChangeGrams = 0;
    if (hasAnyActiveSignal) {
      // Without recent 48h strength stimulus, basal synthesis is near-zero (never blind automatic accrual!)
      const rawAnabolicPotential =
        effectiveStimulusScore === 0
          ? vitalsGate.state === 'healthy'
            ? 0.8
            : 0
          : dailyMaxCap * (0.2 + 0.8 * (effectiveStimulusScore / 100));

      const recoveryMultiplier = clamp(
        0.35 * (sleepInfo.sleepScore / 100) +
          0.3 * (autonomicInfo.autonomicScore / 100) +
          0.2 * (habitsScore / 100) +
          0.18,
        0.25,
        1.05,
      );

      const positiveSynthesis =
        rawAnabolicPotential *
        nutritionInfo.proteinMultiplier *
        nutritionInfo.energyEfficiency *
        recoveryMultiplier *
        vitalsGate.vitalsMultiplier;

      let catabolicLoss = vitalsGate.illnessCatabolismGrams;
      if (
        nutritionInfo.energyBalanceKcal !== null &&
        nutritionInfo.energyBalanceKcal < -350
      ) {
        const deficitSeverity = clamp(
          (-350 - nutritionInfo.energyBalanceKcal) / 650,
          0,
          1,
        );
        const proteinProtection =
          nutritionInfo.proteinPerKg !== null && nutritionInfo.proteinPerKg >= 1.8
            ? 0.25
            : nutritionInfo.proteinPerKg !== null &&
                nutritionInfo.proteinPerKg >= 1.4
              ? 0.55
              : 1.0;
        const stimulusProtection = effectiveStimulusScore > 0 ? 0.45 : 1.0;
        const deficitLoss =
          deficitSeverity * 12 * proteinProtection * stimulusProtection;
        if (settingsUsed.allowMildCatabolismOnIllness || deficitSeverity >= 0.7) {
          catabolicLoss += deficitLoss;
        }
      }

      if (sleepInfo.sleepHours !== null && sleepInfo.sleepHours < 5.5) {
        catabolicLoss += 2.2;
      }
      if (harmfulHabitsCount > 0) {
        catabolicLoss += harmfulHabitsCount * 1.8;
      }

      const rawNet = positiveSynthesis - catabolicLoss;
      const minFloor =
        !settingsUsed.allowMildCatabolismOnIllness &&
        vitalsGate.state !== 'healthy' &&
        harmfulHabitsCount === 0 &&
        (nutritionInfo.energyBalanceKcal === null || nutritionInfo.energyBalanceKcal >= -500)
          ? 0
          : MIN_DAILY_MUSCLE_GRAMS;

      dailyMuscleChangeGrams = round1(clamp(rawNet, minFloor, dailyMaxCap));
    }

    runningCumulative = round1(runningCumulative + dailyMuscleChangeGrams);

    const trainedMusclesFromHevy =
      hevyMusclesByDate.get(dateKey) ??
      (effectiveStimulusScore > 0 ? (hevyMusclesByDate.get(prevDateKey) ?? []) : []);

    let shortReasonBg = 'Почивка / поддържане';
    if (vitalsGate.state === 'illness_severe') {
      shortReasonBg = vitalsGate.reasonBg ?? 'Боледуване — синтезът е стопиран';
    } else if (vitalsGate.state === 'illness_mild') {
      shortReasonBg = vitalsGate.reasonBg ?? 'Vitals предупреждение — ограничен растеж';
    } else if (vitalsGate.state === 'recovering') {
      shortReasonBg = 'Възстановяване след болест';
    } else if (dailyMuscleChangeGrams < 0) {
      shortReasonBg = 'Дефицит / недоспиване — катаболен риск';
    } else if (effectiveStimulusScore > 0 && dailyMuscleChangeGrams >= dailyMaxCap * 0.55) {
      shortReasonBg = 'Силен анаболен прозорец (тренировка + сън + храна)';
    } else if (effectiveStimulusScore > 0) {
      shortReasonBg = 'Активен 48ч стимул (умерен растеж)';
    }

    const estimatedMuscleMassKg =
      settingsUsed.baseMuscleMassKg !== null
        ? Math.round((settingsUsed.baseMuscleMassKg + runningCumulative / 1000) * 1000) / 1000
        : null;

    if (hasAnyActiveSignal) {
      bioDailyMap[dateKey] = {
        date: dateKey,
        dailyMuscleChangeGrams,
        vitalsHealthState: vitalsGate.state,
        vitalsReasonBg: vitalsGate.reasonBg,
        stimulusScore: effectiveStimulusScore,
        healthIndex,
        shortReasonBg,
        trainedMusclesFromHevy,
      };
    }

    allDailyPoints.push({
      date: dateKey,
      shortDate: formatShortDay(dateKey),
      rawWeightKg: weightInfo.rawWeightKg,
      rolling7dWeightKg: weightInfo.rolling7dWeightKg,
      waterFluctuationKg: weightInfo.waterFluctuationKg,
      weightTrend7dDeltaKg: weightInfo.weightTrend7dDeltaKg,
      recentWorkoutsCount48h: hevyStimulus.recentWorkoutsCount48h,
      workingSets48h: hevyStimulus.workingSets48h,
      tonnageKg48h: hevyStimulus.tonnageKg48h,
      progressionPct48h: hevyStimulus.progressionPct48h,
      stimulusScore: effectiveStimulusScore,
      proteinGrams: nutritionInfo.proteinGrams,
      proteinPerKg: nutritionInfo.proteinPerKg,
      caloriesIntake: nutritionInfo.caloriesIntake,
      tdee: nutritionInfo.tdee,
      energyBalanceKcal: nutritionInfo.energyBalanceKcal,
      energySource: nutritionInfo.energySource,
      steps: nutritionInfo.steps,
      sleepHours: sleepInfo.sleepHours,
      deepSleepMins: sleepInfo.deepSleepMins,
      remSleepMins: sleepInfo.remSleepMins,
      sleepQuality: sleepInfo.sleepQuality,
      hrv: autonomicInfo.hrv,
      hrvBaseline30d: autonomicInfo.hrvBaseline30d,
      restingHr: autonomicInfo.restingHr,
      restingHrBaseline30d: autonomicInfo.restingHrBaseline30d,
      bodyTempC: vitalsGate.bodyTempC,
      spo2Percent: vitalsGate.spo2Percent,
      respiratoryRate: vitalsGate.respiratoryRate,
      vitalsHealthState: vitalsGate.state,
      vitalsReasonBg: vitalsGate.reasonBg,
      vitalsMultiplier: vitalsGate.vitalsMultiplier,
      trainedMusclesFromHevy,
      shortReasonBg,
      habitsCompletedCount: beneficialDone,
      habitsTotalCount,
      habitsPct,
      harmfulHabitsCount,
      harmfulHabitsList,
      healthIndex,
      healthSubScores: {
        sleepScore: sleepInfo.sleepScore,
        autonomicScore: autonomicInfo.autonomicScore,
        habitsScore,
        nutritionScore: nutritionInfo.nutritionScore,
      },
      dailyMuscleChangeGrams,
      cumulativeMuscleChangeGrams: runningCumulative,
      estimatedMuscleMassKg,
    });
  }

  // Prefer todayKey if today has logged biometrics, a workout, intraday checkin, or active illness; otherwise latest recorded day
  const todayHasLog =
    hasUsableDayData(dailyLogMap.get(todayKey)) ||
    (intradayByDate.get(todayKey)?.length ?? 0) > 0;
  const todayHasWorkout =
    (strengthWorkoutsByDate.get(todayKey)?.length ?? 0) > 0 ||
    legacyTrainedDates.has(todayKey);
  const todayHasActiveIllness =
    (allDailyPoints[allDailyPoints.length - 1]?.vitalsHealthState ?? 'healthy') !== 'healthy';
  const anchorDate =
    todayHasLog || todayHasWorkout || todayHasActiveIllness
      ? todayKey
      : sortedRecordedDates[sortedRecordedDates.length - 1];

  const todayPoint =
    allDailyPoints.find((p) => p.date === anchorDate) ??
    allDailyPoints[allDailyPoints.length - 1];

  const anchorIdx = allDailyPoints.findIndex((p) => p.date === anchorDate);
  const effectiveSlice =
    anchorIdx >= 0 ? allDailyPoints.slice(0, anchorIdx + 1) : allDailyPoints;
  const series30d = effectiveSlice.slice(-30);
  const last7 = effectiveSlice.slice(-7);

  const last7dMuscleChangeGrams = round1(
    last7.reduce((sum, p) => sum + p.dailyMuscleChangeGrams, 0),
  );
  const last30dMuscleChangeGrams = round1(
    series30d.reduce((sum, p) => sum + p.dailyMuscleChangeGrams, 0),
  );
  const avgDailyRate7dGrams =
    last7.length > 0 ? round1(last7dMuscleChangeGrams / last7.length) : 0;

  const activeHealthDays7 = last7.filter((p) => p.healthIndex > 0);
  const avgHealthIndex7d =
    activeHealthDays7.length > 0
      ? Math.round(
          activeHealthDays7.reduce((s, p) => s + p.healthIndex, 0) /
            activeHealthDays7.length,
        )
      : todayPoint.healthIndex;

  const dataCoverageDays = allDailyPoints.filter(
    (p) =>
      hasUsableDayData(dailyLogMap.get(p.date)) ||
      p.stimulusScore > 0 ||
      p.vitalsHealthState !== 'healthy',
  ).length;

  const meta = buildFactorsAndExplanation({
    point: todayPoint,
    trainingGoal,
    dailyStepsGoal,
    hasAnyHistory: dataCoverageDays > 0,
  });

  const biaAnchorComparison = buildBiaAnchorComparison({
    biaHistory,
    allDailyPoints,
    anchorDate,
    todayKey,
  });

  const estimatedCurrentMuscleMassKg =
    !hasManualBaseOverride && biaAnchorComparison
      ? biaAnchorComparison.bioProjectedCurrentMuscleKg
      : todayPoint.estimatedMuscleMassKg;

  return {
    anchorDate,
    todayKey,
    todayPoint,
    series30d,
    allDailyPoints,
    dailyMuscleChangeGrams: todayPoint.dailyMuscleChangeGrams,
    cumulativeMuscleChangeGrams: todayPoint.cumulativeMuscleChangeGrams,
    last7dMuscleChangeGrams,
    last30dMuscleChangeGrams,
    avgDailyRate7dGrams,
    avgHealthIndex7d,
    healthIndex: todayPoint.healthIndex,
    ...meta,
    dataCoverageDays,
    settingsUsed,
    baseMuscleMassKg: settingsUsed.baseMuscleMassKg,
    estimatedCurrentMuscleMassKg,
    vitalsHealthState: todayPoint.vitalsHealthState,
    vitalsReasonBg: todayPoint.vitalsReasonBg,
    bioDailyMap,
    biaAnchorComparison,
    biaTrends,
  };
}

/**
 * Evaluates a FitnessGoal using the dynamic Muscle & Health Engine when in
 * bio_realistic mode with real data, falling back seamlessly to `evaluateGoal`
 * when user selects legacy_auto or only legacy logs exist.
 */
export function evaluateGoalWithMuscleEngine(
  goal: FitnessGoal,
  state: DiaryState,
  todayKey: string,
  report: MuscleAndHealthReport,
): GoalEvaluation {
  if (state.muscleGrowthSettings?.calculationMode === 'legacy_auto') {
    return evaluateGoal(goal, state, todayKey);
  }

  const hasRichBiometrics =
    (state.dailyLogs?.length ?? 0) > 0 ||
    (state.hevyWorkouts?.length ?? 0) > 0;

  if (!hasRichBiometrics) {
    return evaluateGoal(goal, state, todayKey);
  }

  if (goal.type === 'muscle_mass_gain') {
    const typeLabel = GOAL_TYPE_LABELS[goal.type];
    const timeModeLabel = GOAL_TIME_MODE_LABELS[goal.timeMode];
    const displayTitle =
      goal.title.trim() ||
      `Мускулна маса: +${formatNumberBg(goal.targetValue)} ${goal.muscleUnit === 'kg' ? 'кг' : 'г'}`;
    const targetGrams =
      goal.muscleUnit === 'kg'
        ? Math.max(10, goal.targetValue * 1000)
        : Math.max(1, goal.targetValue);

    const gainedGrams = roundGrams(
      report.allDailyPoints
        .filter((p) => p.date >= goal.startDate && p.date <= todayKey)
        .reduce((sum, p) => sum + p.dailyMuscleChangeGrams, 0),
    );
    const effectiveGained = Math.max(0, gainedGrams);
    const remainingGrams = Math.max(0, roundGrams(targetGrams - effectiveGained));
    const progressPercent = Math.max(
      0,
      Math.min(100, Math.round((effectiveGained / targetGrams) * 100)),
    );
    const isCompleted = remainingGrams <= 0;

    let currentText: string;
    let targetText: string;
    let remainingText: string;

    if (goal.muscleUnit === 'kg') {
      const gainedKg = Math.round((gainedGrams / 1000) * 1000) / 1000;
      const remKg = Math.round((remainingGrams / 1000) * 1000) / 1000;
      currentText = `${gainedKg >= 0 ? '+' : ''}${gainedKg.toFixed(2)} кг (${formatGrams(gainedGrams)} г)`;
      targetText = `+${formatNumberBg(goal.targetValue)} кг`;
      remainingText = isCompleted
        ? 'Целта е постигната!'
        : `Остават ${remKg.toFixed(2)} кг (${formatGrams(remainingGrams)} г)`;
    } else {
      currentText = `${gainedGrams >= 0 ? '+' : ''}${formatGrams(gainedGrams)} г`;
      targetText = `+${formatGrams(targetGrams)} г`;
      remainingText = isCompleted
        ? 'Целта е постигната!'
        : `Остават ${formatGrams(remainingGrams)} г`;
    }

    let deadlineDate: string | undefined;
    let totalDays: number | undefined;
    let daysRemaining: number | undefined;
    let requiredPaceText: string | undefined;
    let actualPaceText: string | undefined;
    let estimatedDaysTotal: number | undefined;
    let estimatedDaysRemaining: number | undefined;
    let estimatedDurationText: string | undefined;
    let estimatedCompletionDate: string | undefined;
    let estimationNote: string | undefined;

    if (goal.timeMode === 'calendar_duration' || goal.timeMode === 'until_date') {
      deadlineDate =
        goal.timeMode === 'calendar_duration'
          ? addCalendarDuration(
              goal.startDate,
              goal.durationValue,
              goal.durationUnit,
            )
          : goal.targetDate;
      totalDays = Math.max(1, diffCalendarDays(goal.startDate, deadlineDate));
      daysRemaining = diffCalendarDays(todayKey, deadlineDate);
      const unitBg =
        goal.durationUnit === 'days'
          ? goal.durationValue === 1
            ? 'ден'
            : 'дни'
          : goal.durationUnit === 'weeks'
            ? goal.durationValue === 1
              ? 'седмица'
              : 'седмици'
            : goal.durationValue === 1
              ? 'месец'
              : 'месеца';
      estimationNote =
        goal.timeMode === 'calendar_duration'
          ? `Срок: ${goal.durationValue} ${unitBg} (до ${formatBgDate(deadlineDate)}) · Здравен индекс: ${report.healthIndex}/100`
          : `Крайна дата: ${formatBgDate(deadlineDate)} · Здравен индекс: ${report.healthIndex}/100`;

      if (!isCompleted) {
        if (daysRemaining > 0) {
          const weeksLeft = daysRemaining / 7;
          requiredPaceText = `${formatGrams(remainingGrams / weeksLeft)} г/седм. (${formatGrams(remainingGrams / daysRemaining)} г/ден)`;
        } else {
          requiredPaceText = 'Срокът по датата е изтекъл';
        }
      }
    } else {
      const rate7d = report.avgDailyRate7dGrams;
      const overallPoints = report.allDailyPoints.filter(
        (p) => p.date <= report.anchorDate,
      );
      const overallRate =
        overallPoints.length > 0
          ? report.cumulativeMuscleChangeGrams / overallPoints.length
          : 0;
      const effectiveRate = rate7d > 0.5 ? rate7d : overallRate > 0.5 ? overallRate : 0;

      if (isCompleted) {
        estimatedDaysRemaining = 0;
        estimatedDurationText = 'Целта вече е достигната';
        estimatedCompletionDate = todayKey;
      } else if (effectiveRate > 0.5) {
        const weeklyRate = roundGrams(effectiveRate * 7);
        actualPaceText = `${formatGrams(weeklyRate)} г/седм. (${formatGrams(effectiveRate)} г/ден)`;
        estimatedDaysTotal = Math.ceil(targetGrams / effectiveRate);
        estimatedDaysRemaining = Math.ceil(remainingGrams / effectiveRate);
        estimatedDurationText = formatDurationBg(estimatedDaysRemaining);
        estimatedCompletionDate = shiftDateKey(todayKey, estimatedDaysRemaining);
        estimationNote = `Изчислено от реалния стимул (Hevy), протеина, калориите и съня (индекс ${report.healthIndex}/100).`;
      } else {
        estimatedDurationText = 'Недостатъчен положителен тренд';
        actualPaceText = `${formatGrams(roundGrams(rate7d * 7))} г/седм.`;
        estimationNote =
          report.limitingFactors[0]?.label ??
          'Нужни са по-редовни силови тренировки и 1.8–2.2 г/кг протеин за стабилен прираст.';
      }
    }

    return {
      goalId: goal.id,
      displayTitle,
      typeLabel,
      timeModeLabel,
      progressPercent,
      isCompleted,
      hasRequiredData: report.dataCoverageDays > 0,
      missingDataMessage:
        report.dataCoverageDays > 0
          ? undefined
          : 'Добави силова тренировка (Hevy) и дневен запис, за да проследиш мускулния прираст.',
      currentText,
      targetText,
      remainingText,
      deadlineDate,
      totalDays,
      daysRemaining,
      requiredPaceText,
      actualPaceText,
      estimatedDaysTotal,
      estimatedDaysRemaining,
      estimatedDurationText,
      estimatedCompletionDate,
      estimationNote,
    };
  }

  // For target_weight / weight_loss: bridge dailyLogs weights (and 7d rolling trend) into state.logs
  const mergedLogs = { ...state.logs };
  for (const dl of state.dailyLogs ?? []) {
    if (isPositiveNum(dl.weightKg)) {
      const existing = mergedLogs[dl.date];
      mergedLogs[dl.date] = existing
        ? { ...existing, weightKg: existing.weightKg ?? dl.weightKg }
        : { date: dl.date, sleepHours: dl.sleepHours ?? 8, muscles: [], weightKg: dl.weightKg };
    }
  }
  const baseEval = evaluateGoal(goal, { ...state, logs: mergedLogs }, todayKey);
  if (
    baseEval.hasRequiredData &&
    report.todayPoint.rolling7dWeightKg !== null &&
    report.todayPoint.rawWeightKg !== null
  ) {
    const rollingNote = `7-дн. пълзяща средна: ${report.todayPoint.rolling7dWeightKg.toFixed(1)} кг (отделя водните колебания от реалния тренд).`;
    return {
      ...baseEval,
      estimationNote: baseEval.estimationNote
        ? `${baseEval.estimationNote} · ${rollingNote}`
        : rollingNote,
    };
  }
  return baseEval;
}
