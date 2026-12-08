import type {
  DailyBiometricLog,
  HevyWorkout,
  NutritionGoal,
  UserProfile,
} from '../types/fitness';
import {
  estimateRestingCaloriesBmr,
  getLatestDailyWeight,
  sortDailyLogsNewestFirst,
} from './dailyLogs';
import { getLocalDateKey, isValidDateKey, shiftDateKey } from './fitnessMath';
import {
  DEFAULT_NUTRITION_GOAL,
  DEFAULT_TARGET_PROTEIN_PER_KG,
  sanitizeNutritionGoal,
  sanitizeTargetProteinPerKg,
} from './hiddenProgressAndEnvironment';

export interface NutritionGoalMeta {
  id: NutritionGoal;
  label: string;
  shortLabel: string;
  description: string;
  targetPaceLabel: string;
  trainingOffsetKcal: number;
  restOffsetKcal: number;
  minWeeklyKg: number;
  maxWeeklyKg: number;
}

export const NUTRITION_GOAL_OPTIONS: NutritionGoalMeta[] = [
  {
    id: 'recomp',
    label: 'Рекомпозиция (Auto-Recomp)',
    shortLabel: 'Рекомпозиция',
    description: 'Запазва теглото стабилно: лек излишък в тренировъчни дни, лек дефицит в почивни.',
    targetPaceLabel: '-0.15 до +0.15 kg/седм.',
    trainingOffsetKcal: 100,
    restOffsetKcal: -200,
    minWeeklyKg: -0.2,
    maxWeeklyKg: 0.15,
  },
  {
    id: 'lean_bulk',
    label: 'Чисто качване (Lean Bulk)',
    shortLabel: 'Чисто качване',
    description: 'Контролиран излишък за мускулна маса с минимално омазняване.',
    targetPaceLabel: '+0.15 до +0.35 kg/седм.',
    trainingOffsetKcal: 300,
    restOffsetKcal: 100,
    minWeeklyKg: 0.1,
    maxWeeklyKg: 0.4,
  },
  {
    id: 'cut',
    label: 'Изчистване (Cut)',
    shortLabel: 'Изчистване',
    description: 'Умерен дефицит с приоритет върху протеина и силата в тренировъчните дни.',
    targetPaceLabel: '-0.65 до -0.25 kg/седм.',
    trainingOffsetKcal: -250,
    restOffsetKcal: -450,
    minWeeklyKg: -0.75,
    maxWeeklyKg: -0.2,
  },
];

export const NUTRITION_GOAL_META_MAP: Record<NutritionGoal, NutritionGoalMeta> = {
  recomp: NUTRITION_GOAL_OPTIONS[0],
  lean_bulk: NUTRITION_GOAL_OPTIONS[1],
  cut: NUTRITION_GOAL_OPTIONS[2],
};

export interface DayMacroPlan {
  dayType: 'training' | 'rest';
  label: string;
  baseMaintenanceKcal: number;
  goalOffsetKcal: number;
  adaptiveAdjustmentKcal: -150 | 0 | 150;
  caloriesKcal: number;
  proteinGrams: number;
  fatGrams: number;
  carbsGrams: number;
  proteinPct: number;
  fatPct: number;
  carbsPct: number;
  proteinPerKg: number;
  fatPerKg: number;
  carbsPerKg: number;
}

export type WeightTrendAdjustmentStatus =
  | 'on_track'
  | 'adjust_up'
  | 'adjust_down'
  | 'insufficient_data';

export interface RollingWeightPoint {
  date: string;
  rawWeightKg: number | null;
  rolling14dKg: number | null;
}

export interface WeightTrend14dAnalysis {
  rolling14dAvgKg: number | null;
  previousAvgKg: number | null;
  comparisonWindowLabel: string;
  currentSamples: number;
  previousSamples: number;
  weeklyDeltaKg: number | null;
  weeklyDeltaPct: number | null;
  status: WeightTrendAdjustmentStatus;
  adjustmentKcal: -150 | 0 | 150;
  badgeLabel: string;
  headline: string;
  detail: string;
  rollingSeries14d: RollingWeightPoint[];
}

export interface AdaptiveNutritionReport {
  hasWeightData: boolean;
  latestWeightKg: number | null;
  latestWeightDate: string | null;
  nutritionGoal: NutritionGoal;
  goalMeta: NutritionGoalMeta;
  targetProteinPerKg: number;
  bmrKcal: number | null;
  bmrSource: 'watch_resting' | 'mifflin' | 'weight_22x' | null;
  tdeeSource: 'watch_active' | 'steps_workouts' | 'bmr_multiplier' | null;
  tdeeSourceLabel: string;
  avgMaintenanceTdeeKcal: number | null;
  avgActiveCalories14d: number | null;
  avgSteps14d: number | null;
  workoutsPerWeek14d: number;
  avgIntakeCalories14d: number | null;
  avgIntakeProtein14d: number | null;
  weightTrend: WeightTrend14dAnalysis;
  trainingDay: DayMacroPlan | null;
  restDay: DayMacroPlan | null;
  weeklyAvgCaloriesKcal: number | null;
}

export interface ComputeAdaptiveNutritionParams {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  profile: UserProfile;
  todayKey?: string;
  nutritionGoal?: NutritionGoal;
  targetProteinPerKg?: number;
  analysisManualWeightKg?: number;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function buildDayMacroPlan(params: {
  dayType: 'training' | 'rest';
  weightKg: number;
  baseMaintenanceKcal: number;
  goalOffsetKcal: number;
  adaptiveAdjustmentKcal: -150 | 0 | 150;
  targetProteinPerKg: number;
}): DayMacroPlan {
  const {
    dayType,
    weightKg,
    baseMaintenanceKcal,
    goalOffsetKcal,
    adaptiveAdjustmentKcal,
    targetProteinPerKg,
  } = params;

  const rawTargetKcal = baseMaintenanceKcal + goalOffsetKcal + adaptiveAdjustmentKcal;
  const minSafeKcal = Math.max(1500, Math.round(weightKg * 18));
  const targetKcal = Math.max(minSafeKcal, Math.round(rawTargetKcal / 10) * 10);

  // Protein: consistent on training & rest days for optimal muscle protein synthesis
  const proteinGrams = Math.round(weightKg * targetProteinPerKg);
  const proteinKcal = proteinGrams * 4;

  // Fat: higher share on rest days (hormonal support + lower carbs), slightly leaner on training days (more carbs for glycogen)
  const desiredFatPerKg = dayType === 'training' ? 0.85 : 1.0;
  const minFatGrams = Math.max(45, Math.round(weightKg * 0.65));
  const maxFatByPct = Math.round((targetKcal * (dayType === 'training' ? 0.28 : 0.34)) / 9);
  let fatGrams = Math.min(maxFatByPct, Math.round(weightKg * desiredFatPerKg));
  fatGrams = Math.max(minFatGrams, fatGrams);

  // Ensure at least 50g carbs (200 kcal) remain if possible
  const remainingForCarbsInitial = targetKcal - proteinKcal - fatGrams * 9;
  if (remainingForCarbsInitial < 200) {
    const maxFatLeavingCarbs = Math.floor((targetKcal - proteinKcal - 200) / 9);
    fatGrams = Math.max(40, Math.min(fatGrams, maxFatLeavingCarbs));
  }

  const carbsGrams = Math.max(
    40,
    Math.round((targetKcal - proteinKcal - fatGrams * 9) / 4),
  );

  const reconciledCalories = proteinGrams * 4 + fatGrams * 9 + carbsGrams * 4;
  const denom = Math.max(1, reconciledCalories);
  const proteinPct = Math.round(((proteinGrams * 4) / denom) * 100);
  const fatPct = Math.round(((fatGrams * 9) / denom) * 100);
  const carbsPct = Math.max(0, 100 - proteinPct - fatPct);

  return {
    dayType,
    label: dayType === 'training' ? 'Тренировъчен ден' : 'Почивен ден',
    baseMaintenanceKcal: Math.round(baseMaintenanceKcal),
    goalOffsetKcal,
    adaptiveAdjustmentKcal,
    caloriesKcal: reconciledCalories,
    proteinGrams,
    fatGrams,
    carbsGrams,
    proteinPct,
    fatPct,
    carbsPct,
    proteinPerKg: round2(proteinGrams / weightKg),
    fatPerKg: round2(fatGrams / weightKg),
    carbsPerKg: round2(carbsGrams / weightKg),
  };
}

function analyze14DayRollingWeightTrend(params: {
  dailyLogs: DailyBiometricLog[];
  anchorDate: string;
  latestWeightKg: number | null;
  goalMeta: NutritionGoalMeta;
}): WeightTrend14dAnalysis {
  const { dailyLogs, anchorDate, latestWeightKg, goalMeta } = params;

  const weightByDate = new Map<string, number>();
  for (const log of dailyLogs) {
    if (
      isValidDateKey(log.date) &&
      log.date <= anchorDate &&
      typeof log.weightKg === 'number' &&
      Number.isFinite(log.weightKg) &&
      log.weightKg >= 30 &&
      log.weightKg <= 350
    ) {
      weightByDate.set(log.date, log.weightKg);
    }
  }

  // Build 14-day rolling average series for the last 14 days
  const rollingSeries14d: RollingWeightPoint[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = shiftDateKey(anchorDate, -offset);
    const windowStart = shiftDateKey(d, -13);
    const windowVals: number[] = [];
    for (const [dateKey, wt] of weightByDate.entries()) {
      if (dateKey >= windowStart && dateKey <= d) {
        windowVals.push(wt);
      }
    }
    const rAvg = mean(windowVals);
    rollingSeries14d.push({
      date: d,
      rawWeightKg: weightByDate.get(d) ?? null,
      rolling14dKg: rAvg !== null ? round2(rAvg) : null,
    });
  }

  // Current 14-day window [anchor - 13 .. anchor] vs previous 14-day window [anchor - 27 .. anchor - 14]
  const curr14Start = shiftDateKey(anchorDate, -13);
  const prev14Start = shiftDateKey(anchorDate, -27);
  const prev14End = shiftDateKey(anchorDate, -14);

  const curr14Vals: number[] = [];
  const prev14Vals: number[] = [];
  for (const [dateKey, wt] of weightByDate.entries()) {
    if (dateKey >= curr14Start && dateKey <= anchorDate) {
      curr14Vals.push(wt);
    } else if (dateKey >= prev14Start && dateKey <= prev14End) {
      prev14Vals.push(wt);
    }
  }

  const rolling14dAvgRaw = mean(curr14Vals);
  const prev14dAvgRaw = mean(prev14Vals);

  let previousAvgKg: number | null = null;
  let weeklyDeltaKg: number | null = null;
  let currentSamples = curr14Vals.length;
  let previousSamples = prev14Vals.length;
  let comparisonWindowLabel = '14-дн. пълзяща спрямо предх. 14 дни';

  if (
    rolling14dAvgRaw !== null &&
    prev14dAvgRaw !== null &&
    curr14Vals.length >= 3 &&
    prev14Vals.length >= 3
  ) {
    previousAvgKg = round2(prev14dAvgRaw);
    // 14 days apart => divide delta by 2 for weekly pace
    weeklyDeltaKg = round2((rolling14dAvgRaw - prev14dAvgRaw) / 2);
  } else {
    // Fallback inside the 14-day window: recent 7d [anchor - 6 .. anchor] vs prior 7d [anchor - 13 .. anchor - 7]
    const recent7Start = shiftDateKey(anchorDate, -6);
    const prior7Start = shiftDateKey(anchorDate, -13);
    const prior7End = shiftDateKey(anchorDate, -7);

    const recent7Vals: number[] = [];
    const prior7Vals: number[] = [];
    for (const [dateKey, wt] of weightByDate.entries()) {
      if (dateKey >= recent7Start && dateKey <= anchorDate) {
        recent7Vals.push(wt);
      } else if (dateKey >= prior7Start && dateKey <= prior7End) {
        prior7Vals.push(wt);
      }
    }

    const recent7Avg = mean(recent7Vals);
    const prior7Avg = mean(prior7Vals);

    if (
      recent7Avg !== null &&
      prior7Avg !== null &&
      recent7Vals.length >= 2 &&
      prior7Vals.length >= 2
    ) {
      previousAvgKg = round2(prior7Avg);
      weeklyDeltaKg = round2(recent7Avg - prior7Avg);
      currentSamples = recent7Vals.length;
      previousSamples = prior7Vals.length;
      comparisonWindowLabel = 'Последни 7 д. спрямо предх. 7 д. (14-дн. прозорец)';
    }
  }

  const rolling14dAvgKg = rolling14dAvgRaw !== null ? round2(rolling14dAvgRaw) : null;
  const refWeight = rolling14dAvgKg ?? latestWeightKg;
  const weeklyDeltaPct =
    weeklyDeltaKg !== null && refWeight !== null && refWeight > 0
      ? round2((weeklyDeltaKg / refWeight) * 100)
      : null;

  if (weeklyDeltaKg === null) {
    return {
      rolling14dAvgKg,
      previousAvgKg,
      comparisonWindowLabel,
      currentSamples,
      previousSamples,
      weeklyDeltaKg: null,
      weeklyDeltaPct: null,
      status: 'insufficient_data',
      adjustmentKcal: 0,
      badgeLabel: 'Натрупване на данни',
      headline: 'Нужни са поне 2 тегления в две поредни седмици за 14-дневен тренд',
      detail:
        'Изчисляваме базовите калории по текущото тегло и активността. След натрупване на 14-дневна пълзяща средна ще се активира автоматичната корекция ±150 kcal.',
      rollingSeries14d,
    };
  }

  const formattedPace = `${weeklyDeltaKg >= 0 ? '+' : ''}${weeklyDeltaKg.toFixed(2)} kg/седм.`;

  if (weeklyDeltaKg > goalMeta.maxWeeklyKg) {
    const headline =
      goalMeta.id === 'cut'
        ? `Застой при изчистването (${formattedPace}) → намали с -150 kcal`
        : goalMeta.id === 'lean_bulk'
          ? `Прекалено бързо качване (${formattedPace}) → намали с -150 kcal`
          : `Теглото се качва над зоната за рекомпозиция (${formattedPace}) → -150 kcal`;

    const detail =
      goalMeta.id === 'cut'
        ? `14-дневният тренд е по-бавен от целта (${goalMeta.targetPaceLabel}). Корекцията от -150 kcal/ден (основно от въглехидрати/мазнини) ще възобнови загубата на мазнини при запазен протеин.`
        : goalMeta.id === 'lean_bulk'
          ? `Темпото надвишава безопасната зона за чисто качване (${goalMeta.targetPaceLabel}). Намаление с -150 kcal/ден пази от излишно омазняване.`
          : `За Auto-Recomp целим стабилно тегло (${goalMeta.targetPaceLabel}). Свали дневния прием с -150 kcal, за да избегнеш натрупване на мазнини.`;

    return {
      rolling14dAvgKg,
      previousAvgKg,
      comparisonWindowLabel,
      currentSamples,
      previousSamples,
      weeklyDeltaKg,
      weeklyDeltaPct,
      status: 'adjust_down',
      adjustmentKcal: -150,
      badgeLabel: 'Корекция -150 kcal',
      headline,
      detail,
      rollingSeries14d,
    };
  }

  if (weeklyDeltaKg < goalMeta.minWeeklyKg) {
    const headline =
      goalMeta.id === 'cut'
        ? `Прекалено бърз спад (${formattedPace}) → добави +150 kcal`
        : goalMeta.id === 'lean_bulk'
          ? `Темпото е под целта за качване (${formattedPace}) → добави +150 kcal`
          : `Теглото пада под зоната за рекомпозиция (${formattedPace}) → +150 kcal`;

    const detail =
      goalMeta.id === 'cut'
        ? `Сваляш по-бързо от оптималната граница (${goalMeta.targetPaceLabel}), което рискува загуба на мускул и спад в силата. Добави +150 kcal/ден (главно въглехидрати около тренировка).`
        : goalMeta.id === 'lean_bulk'
          ? `14-дневната пълзяща средна не расте достатъчно за целта (${goalMeta.targetPaceLabel}). Добави +150 kcal/ден, за да подкрепиш хипертрофията.`
          : `За Auto-Recomp теглото не бива да спада рязко (${goalMeta.targetPaceLabel}). Добави +150 kcal/ден за по-добро възстановяване и запазване на мускула.`;

    return {
      rolling14dAvgKg,
      previousAvgKg,
      comparisonWindowLabel,
      currentSamples,
      previousSamples,
      weeklyDeltaKg,
      weeklyDeltaPct,
      status: 'adjust_up',
      adjustmentKcal: 150,
      badgeLabel: 'Корекция +150 kcal',
      headline,
      detail,
      rollingSeries14d,
    };
  }

  return {
    rolling14dAvgKg,
    previousAvgKg,
    comparisonWindowLabel,
    currentSamples,
    previousSamples,
    weeklyDeltaKg,
    weeklyDeltaPct,
    status: 'on_track',
    adjustmentKcal: 0,
    badgeLabel: 'Темпото е в целта',
    headline: `14-дневният тренд (${formattedPace}) отговаря на „${goalMeta.shortLabel}“`,
    detail: `Средната промяна е точно в целевия диапазон (${goalMeta.targetPaceLabel}). Запази текущите калории и макроси без корекция.`,
    rollingSeries14d,
  };
}

/**
 * Pure Auto-Recomp / Adaptive Calorie & Macro Calculator (0 API).
 * Calculates separate Training Day and Rest Day calories, protein, fat, and carbs
 * using the latest recorded weight, real activity/TDEE, and 14-day rolling weight trend.
 */
export function computeAdaptiveNutritionPlan(
  params: ComputeAdaptiveNutritionParams,
): AdaptiveNutritionReport {
  const {
    dailyLogs,
    hevyWorkouts,
    profile,
    todayKey = getLocalDateKey(),
    analysisManualWeightKg,
  } = params;

  const nutritionGoal: NutritionGoal =
    sanitizeNutritionGoal(params.nutritionGoal) ?? DEFAULT_NUTRITION_GOAL;
  const targetProteinPerKg: number =
    sanitizeTargetProteinPerKg(params.targetProteinPerKg) ??
    DEFAULT_TARGET_PROTEIN_PER_KG;
  const goalMeta = NUTRITION_GOAL_META_MAP[nutritionGoal];

  // Resolve latest weight and its date
  const sortedLogsNewest = sortDailyLogsNewestFirst(dailyLogs);
  let latestWeightKg: number | null = null;
  let latestWeightDate: string | null = null;

  for (const log of sortedLogsNewest) {
    if (
      typeof log.weightKg === 'number' &&
      Number.isFinite(log.weightKg) &&
      log.weightKg >= 30 &&
      log.weightKg <= 350
    ) {
      latestWeightKg = log.weightKg;
      latestWeightDate = log.date;
      break;
    }
  }
  if (latestWeightKg === null) {
    latestWeightKg = getLatestDailyWeight(
      dailyLogs,
      typeof profile.weightKg === 'number'
        ? profile.weightKg
        : analysisManualWeightKg,
    );
  }

  const yesterdayKey = shiftDateKey(todayKey, -1);
  // For weight trend, morning weigh-in on todayKey is valid; otherwise anchor to yesterday or latest weight date
  const hasTodayWeight = dailyLogs.some(
    (d) =>
      d.date === todayKey &&
      typeof d.weightKg === 'number' &&
      Number.isFinite(d.weightKg) &&
      d.weightKg >= 30,
  );
  const weightAnchorDate = hasTodayWeight
    ? todayKey
    : latestWeightDate && latestWeightDate < shiftDateKey(todayKey, -14)
      ? latestWeightDate
      : yesterdayKey;

  const weightTrend = analyze14DayRollingWeightTrend({
    dailyLogs,
    anchorDate: weightAnchorDate,
    latestWeightKg,
    goalMeta,
  });

  // Activity window: last 14 completed days up to yesterday (or shifted if logs are older)
  const completedEnd = yesterdayKey;
  const completedStart14 = shiftDateKey(completedEnd, -13);

  const logs14d = dailyLogs.filter(
    (d) => isValidDateKey(d.date) && d.date >= completedStart14 && d.date <= completedEnd,
  );
  const workouts14d = hevyWorkouts.filter(
    (w) => isValidDateKey(w.date) && w.date >= completedStart14 && w.date <= completedEnd,
  );
  const workoutDates14d = new Set(workouts14d.map((w) => w.date));
  const workoutsPerWeek14d = round1(workouts14d.length / 2);

  const restingCalVals: number[] = [];
  const activeCalAll: number[] = [];
  const activeCalTrain: number[] = [];
  const activeCalRest: number[] = [];
  const stepsVals: number[] = [];
  const intakeCalVals: number[] = [];
  const intakeProtVals: number[] = [];

  for (const log of logs14d) {
    if (typeof log.restingCalories === 'number' && log.restingCalories >= 800) {
      restingCalVals.push(log.restingCalories);
    }
    if (typeof log.activeCalories === 'number' && log.activeCalories > 0) {
      activeCalAll.push(log.activeCalories);
      if (workoutDates14d.has(log.date)) {
        activeCalTrain.push(log.activeCalories);
      } else {
        activeCalRest.push(log.activeCalories);
      }
    }
    if (typeof log.steps === 'number' && log.steps > 0) {
      stepsVals.push(log.steps);
    }
    if (typeof log.caloriesKcal === 'number' && log.caloriesKcal > 0) {
      intakeCalVals.push(log.caloriesKcal);
    }
    if (typeof log.proteinGrams === 'number' && log.proteinGrams > 0) {
      intakeProtVals.push(log.proteinGrams);
    }
  }

  const avgActiveCalories14d =
    activeCalAll.length > 0 ? Math.round(mean(activeCalAll)!) : null;
  const avgSteps14d = stepsVals.length > 0 ? Math.round(mean(stepsVals)!) : null;
  const avgIntakeCalories14d =
    intakeCalVals.length > 0 ? Math.round(mean(intakeCalVals)!) : null;
  const avgIntakeProtein14d =
    intakeProtVals.length > 0 ? Math.round(mean(intakeProtVals)!) : null;

  if (latestWeightKg === null) {
    return {
      hasWeightData: false,
      latestWeightKg: null,
      latestWeightDate: null,
      nutritionGoal,
      goalMeta,
      targetProteinPerKg,
      bmrKcal: null,
      bmrSource: null,
      tdeeSource: null,
      tdeeSourceLabel: 'Липсва записано тегло',
      avgMaintenanceTdeeKcal: null,
      avgActiveCalories14d,
      avgSteps14d,
      workoutsPerWeek14d,
      avgIntakeCalories14d,
      avgIntakeProtein14d,
      weightTrend,
      trainingDay: null,
      restDay: null,
      weeklyAvgCaloriesKcal: null,
    };
  }

  // 1. Estimate BMR (prefer real smartwatch restingCalories if >= 3 entries, else Mifflin-St Jeor / 22x)
  let bmrKcal: number;
  let bmrSource: AdaptiveNutritionReport['bmrSource'];
  if (restingCalVals.length >= 3) {
    bmrKcal = Math.round(mean(restingCalVals)!);
    bmrSource = 'watch_resting';
  } else {
    const est = estimateRestingCaloriesBmr(latestWeightKg, profile.heightCm);
    bmrKcal = est ? est.kcal : Math.round(latestWeightKg * 22);
    bmrSource = est ? est.method : 'weight_22x';
  }

  // 2. Estimate Training Day and Rest Day maintenance TDEE based on real activity
  let trainingMaintenanceKcal: number;
  let restMaintenanceKcal: number;
  let tdeeSource: AdaptiveNutritionReport['tdeeSource'];
  let tdeeSourceLabel: string;

  if (activeCalAll.length >= 3) {
    const avgActive = mean(activeCalAll)!;
    let trainActive: number;
    let restActive: number;

    if (activeCalTrain.length >= 2 && activeCalRest.length >= 2) {
      trainActive = mean(activeCalTrain)!;
      restActive = mean(activeCalRest)!;
      // Ensure training day isn't artificially lower than rest day due to a single hike on rest day
      if (trainActive < restActive) {
        trainActive = avgActive + 120;
        restActive = Math.max(200, avgActive - 100);
      }
    } else {
      trainActive = avgActive + 180;
      restActive = Math.max(200, avgActive - 120);
    }

    trainingMaintenanceKcal = Math.round(bmrKcal + trainActive);
    restMaintenanceKcal = Math.round(bmrKcal + restActive);
    tdeeSource = 'watch_active';
    tdeeSourceLabel = `Часовник (14д средно активни: ${Math.round(avgActive)} kcal)`;
  } else if (avgSteps14d !== null || workouts14d.length > 0) {
    // Estimate NEAT + TEF from steps (~0.04 kcal/step + baseline ~15% BMR) + strength session (~320 kcal)
    const stepsEstimate = avgSteps14d ?? 7500;
    const neatAndTef = Math.round(bmrKcal * 0.18 + stepsEstimate * 0.04);
    restMaintenanceKcal = Math.round(bmrKcal + neatAndTef);
    trainingMaintenanceKcal = Math.round(restMaintenanceKcal + 320);
    tdeeSource = 'steps_workouts';
    tdeeSourceLabel =
      avgSteps14d !== null
        ? `BMR + крачки (${avgSteps14d.toLocaleString('bg-BG')}/д) и ${workoutsPerWeek14d} тр./седм.`
        : `BMR + тренировъчна честота (${workoutsPerWeek14d} тр./седм.)`;
  } else {
    // Clean baseline fallback when no activity is logged yet
    restMaintenanceKcal = Math.round(bmrKcal * 1.35);
    trainingMaintenanceKcal = Math.round(bmrKcal * 1.55);
    tdeeSource = 'bmr_multiplier';
    tdeeSourceLabel = 'Базов BMR коефициент (1.35–1.55×)';
  }

  // Weighted weekly average maintenance TDEE
  const trainDaysPerWeek = Math.min(6, Math.max(2, Math.round(workoutsPerWeek14d || 4)));
  const restDaysPerWeek = 7 - trainDaysPerWeek;
  const avgMaintenanceTdeeKcal = Math.round(
    (trainingMaintenanceKcal * trainDaysPerWeek +
      restMaintenanceKcal * restDaysPerWeek) /
      7,
  );

  // 3. Build separate Training Day and Rest Day macro targets
  const trainingDay = buildDayMacroPlan({
    dayType: 'training',
    weightKg: latestWeightKg,
    baseMaintenanceKcal: trainingMaintenanceKcal,
    goalOffsetKcal: goalMeta.trainingOffsetKcal,
    adaptiveAdjustmentKcal: weightTrend.adjustmentKcal,
    targetProteinPerKg,
  });

  const restDay = buildDayMacroPlan({
    dayType: 'rest',
    weightKg: latestWeightKg,
    baseMaintenanceKcal: restMaintenanceKcal,
    goalOffsetKcal: goalMeta.restOffsetKcal,
    adaptiveAdjustmentKcal: weightTrend.adjustmentKcal,
    targetProteinPerKg,
  });

  const weeklyAvgCaloriesKcal = Math.round(
    (trainingDay.caloriesKcal * trainDaysPerWeek +
      restDay.caloriesKcal * restDaysPerWeek) /
      7,
  );

  return {
    hasWeightData: true,
    latestWeightKg,
    latestWeightDate,
    nutritionGoal,
    goalMeta,
    targetProteinPerKg,
    bmrKcal,
    bmrSource,
    tdeeSource,
    tdeeSourceLabel,
    avgMaintenanceTdeeKcal,
    avgActiveCalories14d,
    avgSteps14d,
    workoutsPerWeek14d,
    avgIntakeCalories14d,
    avgIntakeProtein14d,
    weightTrend,
    trainingDay,
    restDay,
    weeklyAvgCaloriesKcal,
  };
}
