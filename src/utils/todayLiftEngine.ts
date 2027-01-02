import type {
  BeatLogExerciseTarget,
  CustomExerciseMappings,
  DailyBiometricLog,
  HevyWorkout,
  IllnessEpisode,
  PainInjuryEntry,
} from '../types/fitness';
import { buildBeatTheLogTargets } from './analysisPrep';
import {
  evaluateExerciseAgainstInjuries,
  type ExerciseInjuryEvaluation,
} from './injuryGuardEngine';
import {
  computeVitalsBaselines,
  detectEarlyIllnessWarning,
} from './vitalsTriageEngine';

// ============================================================================
// 1. ГОТОВНОСТ ЗА ДНЕС (HRV + СЪН + RHR + VITALS / БОЛЕДУВАНЕ)
// ============================================================================

export type TodayReadinessTier = 'rest_illness' | 'conservative' | 'normal' | 'peak';

export interface TodayReadinessModifier {
  tier: TodayReadinessTier;
  tierLabelBg: string;
  weightMultiplier: number; // 0.70 .. 1.0
  allowProgression: boolean;
  rpeCap: number;
  setsMultiplier: number; // 0.65 .. 1.0
  headlineBg: string;
  actionNoteBg: string;
  reasonsBg: string[];
  vitalsSummary: {
    latestHrv: number | null;
    hrvBaseline14d: number | null;
    hrvDropPercent: number | null;
    latestSleepHours: number | null;
    sleepDebt3DaysHours: number | null;
    latestRhr: number | null;
    rhrDeltaBpm: number | null;
    activeIllnessTitle: string | null;
    earlyWarningTriggered: boolean;
  };
}

export function computeTodayReadinessModifier(params: {
  dailyLogs?: DailyBiometricLog[];
  hevyWorkouts?: HevyWorkout[];
  illnessEpisodes?: IllnessEpisode[];
  todayKey?: string;
}): TodayReadinessModifier {
  const {
    dailyLogs = [],
    hevyWorkouts = [],
    illnessEpisodes = [],
    todayKey,
  } = params;

  const baselines = computeVitalsBaselines(dailyLogs, hevyWorkouts, todayKey);
  const earlyWarning = detectEarlyIllnessWarning(dailyLogs, todayKey);

  const activeIllness = illnessEpisodes.find((ep) => ep.status === 'active') ?? null;
  const recoveringIllness =
    !activeIllness
      ? (illnessEpisodes.find((ep) => ep.status === 'recovering') ?? null)
      : null;

  const formatEpisodeLabel = (ep: IllnessEpisode | null): string | null => {
    if (!ep) return null;
    if (ep.summary?.trim()) return ep.summary.trim();
    if (ep.symptoms.length > 0) return ep.symptoms.slice(0, 3).join(', ');
    return `Здравен епизод (${ep.startDate})`;
  };

  const latestHrv = baselines.hrv.latestValue;
  const hrvBaseline14d = baselines.hrv.avg14d;
  const hrvDropPercent = baselines.hrvDropPercent;
  const latestSleepHours = baselines.sleepHours.latestValue;
  const sleepDebt3DaysHours = baselines.sleepDebt3DaysHours;
  const latestRhr = baselines.rhr.latestValue;
  const rhrDeltaBpm = baselines.rhrDeltaBpm;

  const vitalsSummary = {
    latestHrv,
    hrvBaseline14d,
    hrvDropPercent,
    latestSleepHours,
    sleepDebt3DaysHours,
    latestRhr,
    rhrDeltaBpm,
    activeIllnessTitle: formatEpisodeLabel(activeIllness ?? recoveringIllness),
    earlyWarningTriggered: earlyWarning.triggered,
  };

  const reasonsBg: string[] = [];

  // 1) Active illness or High-severity Vitals red flag -> Rest / Ultra-light
  if (activeIllness || earlyWarning.severity === 'high') {
    if (activeIllness) {
      reasonsBg.push(`Активен здравен епизод: „${formatEpisodeLabel(activeIllness)}“`);
    }
    if (earlyWarning.reasons.length > 0) {
      reasonsBg.push(...earlyWarning.reasons);
    }
    return {
      tier: 'rest_illness',
      tierLabelBg: 'Почивка / Vitals червен флаг',
      weightMultiplier: 0.7,
      allowProgression: false,
      rpeCap: 6,
      setsMultiplier: 0.65,
      headlineBg: 'Днес не е ден за тежки рекорди — приоритет е възстановяването',
      actionNoteBg:
        'Ако все пак тренираш при леки симптоми над врата: −30% тежест, по-малко серии и макс. RPE 6 (или пълна почивка/разходка).',
      reasonsBg,
      vitalsSummary,
    };
  }

  // 2) Conservative / Fatigued (HRV drop, sleep debt, elevated RHR, recovering illness, watch warning)
  let fatigueFlags = 0;
  if (recoveringIllness) {
    fatigueFlags += 1;
    reasonsBg.push(
      `Възстановяване след „${formatEpisodeLabel(recoveringIllness)}“ — плавно връщане`,
    );
  }
  if (earlyWarning.triggered) {
    fatigueFlags += 1;
    reasonsBg.push(...earlyWarning.reasons);
  }
  if (hrvDropPercent !== null && hrvDropPercent >= 12) {
    fatigueFlags += hrvDropPercent >= 20 ? 2 : 1;
    reasonsBg.push(
      `HRV спад с ${Math.round(hrvDropPercent)}% под 14-дневната база (${latestHrv} vs ${hrvBaseline14d} ms)`,
    );
  }
  if (latestSleepHours !== null && latestSleepHours < 6.2) {
    fatigueFlags += latestSleepHours < 5.5 ? 2 : 1;
    reasonsBg.push(`Кратък сън (${latestSleepHours.toFixed(1)} ч.)`);
  } else if (sleepDebt3DaysHours !== null && sleepDebt3DaysHours >= 2.5) {
    fatigueFlags += 1;
    reasonsBg.push(`Натрупан 3-дневен сънен дълг (${sleepDebt3DaysHours.toFixed(1)} ч.)`);
  }
  if (rhrDeltaBpm !== null && rhrDeltaBpm >= 4) {
    fatigueFlags += 1;
    reasonsBg.push(`Повишен пулс в покой (+${rhrDeltaBpm.toFixed(1)} bpm над базата)`);
  }

  if (fatigueFlags > 0) {
    const mult = fatigueFlags >= 2 ? 0.85 : 0.9;
    return {
      tier: 'conservative',
      tierLabelBg: 'Консервативен режим',
      weightMultiplier: mult,
      allowProgression: false,
      rpeCap: fatigueFlags >= 2 ? 7 : 7.5,
      setsMultiplier: fatigueFlags >= 2 ? 0.8 : 1,
      headlineBg: `Понижена готовност — дръж ${Math.round(mult * 100)}% от работните тежести`,
      actionNoteBg:
        'Авто-прогресията е временно поставена на пауза. Фокусирай се върху чиста техника без серии до отказ.',
      reasonsBg,
      vitalsSummary,
    };
  }

  // 3) Peak readiness
  const hrvStrong = hrvDropPercent !== null && hrvDropPercent <= -3;
  const sleepStrong = latestSleepHours !== null && latestSleepHours >= 7.5;
  const rhrCalm = rhrDeltaBpm === null || rhrDeltaBpm <= 1.5;

  if ((hrvStrong && rhrCalm) || (sleepStrong && rhrCalm && (hrvDropPercent === null || hrvDropPercent <= 3))) {
    if (latestHrv !== null && hrvBaseline14d !== null) {
      reasonsBg.push(`HRV ${latestHrv} ms (база ${hrvBaseline14d} ms)`);
    }
    if (latestSleepHours !== null) {
      reasonsBg.push(`Качествен сън (${latestSleepHours.toFixed(1)} ч.)`);
    }
    if (latestRhr !== null) {
      reasonsBg.push(`Спокоен RHR (${latestRhr} bpm)`);
    }
    return {
      tier: 'peak',
      tierLabelBg: 'Пикова готовност',
      weightMultiplier: 1,
      allowProgression: true,
      rpeCap: 9,
      setsMultiplier: 1,
      headlineBg: 'Зелена светлина за прогресия (+2.5 kg или +1 повторение)',
      actionNoteBg:
        'Vitals, HRV и сънят са в отлична форма. Гони целевите стойности с уверена техника.',
      reasonsBg,
      vitalsSummary,
    };
  }

  // 4) Normal readiness
  if (latestSleepHours !== null) {
    reasonsBg.push(`Последен сън: ${latestSleepHours.toFixed(1)} ч.`);
  }
  if (latestHrv !== null) {
    reasonsBg.push(`Последен HRV: ${latestHrv} ms`);
  }
  if (reasonsBg.length === 0) {
    reasonsBg.push('Няма биометрични червени флагове — стандартна авто-прогресия.');
  }

  return {
    tier: 'normal',
    tierLabelBg: 'Нормална готовност',
    weightMultiplier: 1,
    allowProgression: true,
    rpeCap: 8.5,
    setsMultiplier: 1,
    headlineBg: 'Стандартна авто-прогресия по Hevy историята',
    actionNoteBg:
      'Следвай правилото +2.5 kg при RPE ≤ 8.5 и ≥ 8 повт., или +1 повторение за затвърждаване.',
    reasonsBg,
    vitalsSummary,
  };
}

// ============================================================================
// 2. КАЛКУЛАТОР ЗА ДИСКОВЕ (BARBELL PLATE CALCULATOR)
// ============================================================================

export const DEFAULT_METRIC_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

export const BAR_WEIGHT_PRESETS_KG = [
  { weightKg: 20, labelBg: 'Олимпийски лост (20 kg)' },
  { weightKg: 15, labelBg: 'Дамски / среден лост (15 kg)' },
  { weightKg: 10, labelBg: 'Къс лост (10 kg)' },
  { weightKg: 7.5, labelBg: 'EZ крив лост (7.5 kg)' },
  { weightKg: 0, labelBg: 'Само тежест / Машина (0 kg)' },
] as const;

export interface PlateVisualSpec {
  weightKg: number;
  colorHex: string;
  heightPct: number; // relative height 36..100 for barbell diagram
  widthPx: number;
}

const PLATE_VISUAL_SPECS: Record<number, PlateVisualSpec> = {
  25: { weightKg: 25, colorHex: '#ef4444', heightPct: 100, widthPx: 14 }, // IPF Red
  20: { weightKg: 20, colorHex: '#3b82f6', heightPct: 96, widthPx: 13 }, // IPF Blue
  15: { weightKg: 15, colorHex: '#eab308', heightPct: 86, widthPx: 12 }, // IPF Yellow
  10: { weightKg: 10, colorHex: '#22c55e', heightPct: 76, widthPx: 11 }, // IPF Green
  5: { weightKg: 5, colorHex: '#e2e8f0', heightPct: 62, widthPx: 10 }, // White
  2.5: { weightKg: 2.5, colorHex: '#94a3b8', heightPct: 50, widthPx: 9 }, // Slate
  1.25: { weightKg: 1.25, colorHex: '#64748b', heightPct: 40, widthPx: 8 }, // Dark slate
  0.5: { weightKg: 0.5, colorHex: '#475569', heightPct: 34, widthPx: 7 },
};

export interface PlateCountItem {
  weightKg: number;
  count: number;
  colorHex: string;
  heightPct: number;
  widthPx: number;
}

export interface BarbellPlateCalculation {
  targetWeightKg: number;
  barWeightKg: number;
  perSideTargetKg: number;
  perSideAchievedKg: number;
  achievedWeightKg: number;
  deltaKg: number;
  isExact: boolean;
  perSideCounts: PlateCountItem[];
  perSideFlat: PlateVisualSpec[];
  summaryBg: string;
  noteBg: string | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatKgClean(value: number): string {
  const rounded = round2(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function calculateBarbellPlates(params: {
  targetWeightKg: number;
  barWeightKg?: number;
  availablePlatesKg?: readonly number[];
}): BarbellPlateCalculation {
  const barWeightKg = Math.max(0, round2(params.barWeightKg ?? 20));
  const targetWeightKg = Math.max(0, round2(params.targetWeightKg));
  const available = [...(params.availablePlatesKg ?? DEFAULT_METRIC_PLATES_KG)]
    .filter((p) => Number.isFinite(p) && p > 0)
    .sort((a, b) => b - a);

  if (targetWeightKg <= barWeightKg) {
    const delta = round2(barWeightKg - targetWeightKg);
    return {
      targetWeightKg,
      barWeightKg,
      perSideTargetKg: 0,
      perSideAchievedKg: 0,
      achievedWeightKg: barWeightKg,
      deltaKg: delta,
      isExact: delta === 0,
      perSideCounts: [],
      perSideFlat: [],
      summaryBg:
        barWeightKg > 0
          ? `Само празен лост (${formatKgClean(barWeightKg)} kg)`
          : '0 kg (без дискове)',
      noteBg:
        delta > 0
          ? `Целта (${formatKgClean(targetWeightKg)} kg) е под теглото на лоста (${formatKgClean(barWeightKg)} kg).`
          : null,
    };
  }

  const perSideTargetKg = round2((targetWeightKg - barWeightKg) / 2);
  let remaining = perSideTargetKg;
  const perSideCounts: PlateCountItem[] = [];
  const perSideFlat: PlateVisualSpec[] = [];

  for (const plate of available) {
    if (remaining + 0.0001 < plate) continue;
    const count = Math.floor((remaining + 0.0001) / plate);
    if (count <= 0) continue;
    const spec: PlateVisualSpec = PLATE_VISUAL_SPECS[plate] ?? {
      weightKg: plate,
      colorHex: '#64748b',
      heightPct: 55,
      widthPx: 9,
    };
    perSideCounts.push({
      weightKg: plate,
      count,
      colorHex: spec.colorHex,
      heightPct: spec.heightPct,
      widthPx: spec.widthPx,
    });
    for (let i = 0; i < count; i += 1) {
      perSideFlat.push(spec);
    }
    remaining = round2(remaining - count * plate);
  }

  const perSideAchievedKg = round2(perSideTargetKg - remaining);
  const achievedWeightKg = round2(barWeightKg + perSideAchievedKg * 2);
  const deltaKg = round2(achievedWeightKg - targetWeightKg);
  const isExact = Math.abs(deltaKg) < 0.01;

  const sideDesc = perSideCounts
    .map((p) => (p.count > 1 ? `${p.count}×${formatKgClean(p.weightKg)}` : formatKgClean(p.weightKg)))
    .join(' + ');

  const summaryBg =
    perSideCounts.length > 0
      ? `${sideDesc} kg от всяка страна (общо ${formatKgClean(achievedWeightKg)} kg)`
      : `Само празен лост (${formatKgClean(barWeightKg)} kg)`;

  const noteBg = !isExact
    ? `Най-близкото сглобяване е ${formatKgClean(achievedWeightKg)} kg (разлика ${deltaKg > 0 ? '+' : ''}${formatKgClean(deltaKg)} kg спрямо целта).`
    : null;

  return {
    targetWeightKg,
    barWeightKg,
    perSideTargetKg,
    perSideAchievedKg,
    achievedWeightKg,
    deltaKg,
    isExact,
    perSideCounts,
    perSideFlat,
    summaryBg,
    noteBg,
  };
}

// ============================================================================
// 3. „КАКВО ДА ВДИГАМ ДНЕС?“ — ОБЕДИНЕН ПЛАН С АВТО-ПРОГРЕСИЯ + АНТИ-ТРАВМА
// ============================================================================

export function roundGymWeightKg(weightKg: number): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  const step = weightKg < 20 ? 1.25 : 2.5;
  return Math.max(step, Math.round(weightKg / step) * step);
}

export function estimateRecommendedRestSeconds(
  exerciseTitle: string,
  targetRepsText: string,
  isBodyweight: boolean,
): number {
  const norm = exerciseTitle.trim().toLowerCase();
  const compoundKeywords = [
    'squat',
    'deadlift',
    'bench press',
    'overhead press',
    'military press',
    'barbell row',
    'bent over row',
    'pendlay',
    'pull up',
    'pull-up',
    'chin up',
    'dip',
    'leg press',
    'rdl',
    'romanian',
    'hip thrust',
    'клек',
    'тяга',
    'лежанка',
    'раменна преса',
    'набирания',
  ];
  const isCompound = compoundKeywords.some((kw) => norm.includes(kw));
  const minRepsMatch = targetRepsText.match(/\d+/);
  const minReps = minRepsMatch ? Number(minRepsMatch[0]) : 8;

  if (isCompound && !isBodyweight && minReps <= 6) return 180;
  if (isCompound) return 120;
  if (minReps >= 12) return 60;
  return 90;
}

export type TodayLiftActionMode =
  | 'progress_weight'
  | 'progress_reps'
  | 'hold_conservative'
  | 'injury_caution'
  | 'injury_blocked';

export interface TodayLiftExerciseItem {
  exerciseTitle: string;
  baseTarget: BeatLogExerciseTarget;
  injuryEval: ExerciseInjuryEvaluation;
  actionMode: TodayLiftActionMode;
  actionBadgeBg: string;
  todaySets: number;
  todayWeightKg: number | null;
  todayRepsText: string;
  todayRpeCap: number;
  todayLineBg: string;
  rationaleBg: string;
  recommendedRestSeconds: number;
  canLoadPlates: boolean;
}

export interface TodayLiftPlan {
  readiness: TodayReadinessModifier;
  items: TodayLiftExerciseItem[];
  blockedCount: number;
  cautionCount: number;
  safeCount: number;
}

export function buildTodayLiftPlan(params: {
  hevyWorkouts: HevyWorkout[];
  exerciseTitles: string[];
  dailyLogs?: DailyBiometricLog[];
  illnessEpisodes?: IllnessEpisode[];
  painInjuries?: PainInjuryEntry[];
  customExerciseMappings?: CustomExerciseMappings;
  todayKey?: string;
}): TodayLiftPlan {
  const {
    hevyWorkouts,
    exerciseTitles,
    dailyLogs = [],
    illnessEpisodes = [],
    painInjuries = [],
    customExerciseMappings,
    todayKey,
  } = params;

  const readiness = computeTodayReadinessModifier({
    dailyLogs,
    hevyWorkouts,
    illnessEpisodes,
    todayKey,
  });

  const baseTargets = buildBeatTheLogTargets(hevyWorkouts, exerciseTitles);

  let blockedCount = 0;
  let cautionCount = 0;
  let safeCount = 0;

  const items: TodayLiftExerciseItem[] = baseTargets.map((base) => {
    const injuryEval = evaluateExerciseAgainstInjuries(
      base.exerciseTitle,
      painInjuries,
      customExerciseMappings,
    );
    const isBw = base.lastSummary.isBodyweightOnly;
    const baseSets = base.lastSummary.workingSetsCount;
    const recommendedRestSeconds = estimateRecommendedRestSeconds(
      base.exerciseTitle,
      base.targetRepsText,
      isBw,
    );

    if (injuryEval.risk === 'blocked') {
      blockedCount += 1;
      const primaryAlt = injuryEval.safeAlternatives[0];
      return {
        exerciseTitle: base.exerciseTitle,
        baseTarget: base,
        injuryEval,
        actionMode: 'injury_blocked',
        actionBadgeBg: 'Анти-травма: Замени',
        todaySets: Math.max(2, Math.round(baseSets * 0.75)),
        todayWeightKg: null,
        todayRepsText: '10–12 (щадящо)',
        todayRpeCap: 6,
        todayLineBg: primaryAlt
          ? `Препоръка: замени с „${primaryAlt}“ (RPE ≤ 6–7)`
          : 'Препоръка: пропусни днес или замени с безболезнена алтернатива',
        rationaleBg: injuryEval.reasonsBg[0] ?? 'Активна болка в засегнатата зона.',
        recommendedRestSeconds: 90,
        canLoadPlates: false,
      };
    }

    const effectiveRpeCap =
      injuryEval.maxRpe !== null
        ? Math.min(readiness.rpeCap, injuryEval.maxRpe)
        : readiness.rpeCap;

    const needsScaling =
      !readiness.allowProgression || injuryEval.risk === 'caution';

    if (needsScaling) {
      if (injuryEval.risk === 'caution') cautionCount += 1;
      else safeCount += 1;

      const combinedMultiplier = Math.min(
        readiness.weightMultiplier,
        injuryEval.loadCapMultiplier,
      );
      const todaySets = Math.max(1, Math.round(baseSets * readiness.setsMultiplier));
      const todayWeightKg = isBw
        ? null
        : roundGymWeightKg(base.lastSummary.lastWeightKg * combinedMultiplier);
      const todayRepsText = base.lastSummary.repsLabel;

      const todayLineBg = isBw
        ? `Днес (щадящо): ${todaySets}×${todayRepsText} повт. · макс. RPE ${effectiveRpeCap}`
        : `Днес: ${todaySets}×${todayRepsText} с ${formatKgClean(todayWeightKg ?? 0)} kg · макс. RPE ${effectiveRpeCap}`;

      const isInjuryDriven = injuryEval.risk === 'caution';
      const rationaleBg = isInjuryDriven
        ? injuryEval.reasonsBg[0] ?? 'Ограничено натоварване заради активен ставен сигнал.'
        : readiness.reasonsBg[0] ?? readiness.actionNoteBg;

      return {
        exerciseTitle: base.exerciseTitle,
        baseTarget: base,
        injuryEval,
        actionMode: isInjuryDriven ? 'injury_caution' : 'hold_conservative',
        actionBadgeBg: isInjuryDriven
          ? `Внимание (−${Math.round((1 - combinedMultiplier) * 100)}%)`
          : `Vitals контрол (${Math.round(combinedMultiplier * 100)}%)`,
        todaySets,
        todayWeightKg,
        todayRepsText,
        todayRpeCap: effectiveRpeCap,
        todayLineBg,
        rationaleBg,
        recommendedRestSeconds,
        canLoadPlates: !isBw && (todayWeightKg ?? 0) > 0,
      };
    }

    // Safe & Normal/Peak -> Full auto-progression from BeatTheLog
    safeCount += 1;
    const isWeightUp = base.strategy === 'increase_weight';
    const todayWeightKg = isBw ? null : base.targetWeightKg;

    return {
      exerciseTitle: base.exerciseTitle,
      baseTarget: base,
      injuryEval,
      actionMode: isWeightUp ? 'progress_weight' : 'progress_reps',
      actionBadgeBg: isWeightUp ? '+2.5 kg прогресия' : '+1 повторение',
      todaySets: baseSets,
      todayWeightKg,
      todayRepsText: base.targetRepsText,
      todayRpeCap: effectiveRpeCap,
      todayLineBg: `${base.targetLine} · целеви RPE ≤ ${effectiveRpeCap}`,
      rationaleBg: base.rpeNote,
      recommendedRestSeconds,
      canLoadPlates: !isBw && (todayWeightKg ?? 0) > 0,
    };
  });

  return {
    readiness,
    items,
    blockedCount,
    cautionCount,
    safeCount,
  };
}

export function formatTodayLiftPlanClipboard(
  routineLabel: string,
  plan: TodayLiftPlan,
  swappedMap: Record<string, string> = {},
): string {
  const lines: string[] = [
    `Какво да вдигам днес — ${routineLabel}`,
    `Готовност: ${plan.readiness.tierLabelBg} (${plan.readiness.headlineBg})`,
    '',
  ];

  plan.items.forEach((item, idx) => {
    const swappedTo = swappedMap[item.exerciseTitle];
    if (swappedTo) {
      lines.push(
        `${idx + 1}. [ЗАМЕСТНИК за ${item.exerciseTitle}] → ${swappedTo}: 3×10–12 контролирано (RPE ≤ 7) | Почивка ${item.recommendedRestSeconds}с`,
      );
      return;
    }
    const restPart = ` | Почивка ${item.recommendedRestSeconds}с`;
    lines.push(
      `${idx + 1}. ${item.exerciseTitle} [${item.actionBadgeBg}]: ${item.baseTarget.lastLine} → ${item.todayLineBg}${restPart}`,
    );
    if (item.injuryEval.warmupNotes.length > 0) {
      lines.push(`   Загрявка/рехаб: ${item.injuryEval.warmupNotes[0]}`);
    }
  });

  return lines.join('\n');
}
