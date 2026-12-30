import type {
  BiaMeasurementCondition,
  DailyBiometricLog,
  DayLog,
  DiaryState,
} from '../types/fitness';

export const BIA_CONDITION_OPTIONS: BiaMeasurementCondition[] = [
  'Сутрин на гладно',
  'През деня',
  'След тренировка',
];

export type BiaRecordSource = 'dailyLogs' | 'legacyLogs' | 'merged' | 'legacyBiaArray';

export interface BiaHistoryRecord {
  date: string; // YYYY-MM-DD
  weightKg?: number;
  skeletalMuscleKg?: number;
  skeletalMusclePercent?: number;
  skeletalMusclePercentAuto?: boolean;
  bodyFatPercent?: number;
  fatMassKg?: number;
  fatMassKgAuto?: boolean;
  bodyWaterKg?: number;
  bodyWaterPercent?: number;
  bmrKcal?: number;
  biaMeasuredAt?: string;
  source: BiaRecordSource;
}

export interface BiaTrendPoint extends BiaHistoryRecord {
  shortDate: string;
  muscleRolling7dKg: number | null;
  muscleRolling14dKg: number | null;
  fatRolling7dPct: number | null;
  fatRolling14dPct: number | null;
  weightRolling7dKg: number | null;
  isWaterNoiseJump: boolean;
  waterNoiseDetailBg?: string;
}

export type BiaRecompositionCategory =
  | 'clean_recomp'
  | 'lean_bulk'
  | 'clean_cut'
  | 'maintenance'
  | 'fat_gain_caution'
  | 'muscle_loss_caution'
  | 'insufficient_data';

export interface BiaRecompositionSummary {
  category: BiaRecompositionCategory;
  badgeLabelBg: string;
  headlineBg: string;
  detailBg: string;
  windowDays: number;
  muscleDeltaKg: number | null;
  fatDeltaPct: number | null;
}

export interface BiaWaterNoiseStatus {
  hasWarning: boolean;
  severity: 'none' | 'caution';
  messageBg: string | null;
  deltaMuscleKg: number | null;
  deltaFatPct: number | null;
  deltaDays: number | null;
}

export interface BiaTrendsReport {
  totalMeasurements: number;
  series: BiaTrendPoint[];
  latest: BiaTrendPoint | null;
  previous: BiaTrendPoint | null;
  deltaVsPrevious: {
    daysBetween: number | null;
    weightKg: number | null;
    skeletalMuscleKg: number | null;
    skeletalMusclePercent: number | null;
    bodyFatPercent: number | null;
    fatMassKg: number | null;
    bodyWaterKg: number | null;
    bodyWaterPercent: number | null;
    bmrKcal: number | null;
  };
  smoothed14d: {
    latestMuscleKg: number | null;
    latestFatPct: number | null;
    changeMuscle14dKg: number | null;
    changeFat14dPct: number | null;
    latestMuscle7dKg: number | null;
    latestFat7dPct: number | null;
  };
  waterNoise: BiaWaterNoiseStatus;
  recomposition: BiaRecompositionSummary;
}

export interface BiaDatabaseLike {
  dailyLogs?: DailyBiometricLog[];
  logs?: Record<string, DayLog>;
  biaLogs?: unknown[];
  biaMeasurements?: unknown[];
  bodyCompositionLogs?: unknown[];
}

export interface BiaMeasurementDraftInput {
  date: string;
  weightKg?: number;
  skeletalMuscleKg?: number;
  skeletalMusclePercent?: number;
  bodyFatPercent?: number;
  fatMassKg?: number;
  bodyWaterKg?: number;
  bodyWaterPercent?: number;
  bmrKcal?: number;
  biaMeasuredAt?: string;
}

function isValidYmd(date: unknown): date is string {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
}

function parseFiniteInRange(
  val: unknown,
  min: number,
  max: number,
  decimals = 2,
): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return undefined;
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function diffDaysYmd(fromDate: string, toDate: string): number {
  const [y1, m1, d1] = fromDate.split('-').map(Number);
  const [y2, m2, d2] = toDate.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / 86_400_000);
}

function formatShortDay(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}.${parts[1]}`;
}

function meanOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, n) => acc + n, 0);
  return sum / values.length;
}

function readRawBiaFields(raw: Record<string, unknown>): {
  weightKg?: number;
  skeletalMuscleKg?: number;
  skeletalMusclePercent?: number;
  bodyFatPercent?: number;
  fatMassKg?: number;
  bodyWaterKg?: number;
  bodyWaterPercent?: number;
  bmrKcal?: number;
  biaMeasuredAt?: string;
} {
  const weightKg = parseFiniteInRange(
    raw.weightKg ?? raw.weight,
    20,
    400,
    1,
  );
  const skeletalMuscleKg = parseFiniteInRange(
    raw.skeletalMuscleKg ??
      raw.muscleMassKg ??
      raw.skeletalMuscle ??
      raw.skeletalMuscleMass,
    5,
    250,
    2,
  );
  const skeletalMusclePercent = parseFiniteInRange(
    raw.skeletalMusclePercent ?? raw.musclePercent,
    5,
    85,
    1,
  );
  const bodyFatPercent = parseFiniteInRange(
    raw.bodyFatPercent ?? raw.bodyFat,
    2,
    80,
    1,
  );
  const fatMassKg = parseFiniteInRange(
    raw.fatMassKg ?? raw.bodyFatKg ?? raw.fatMass,
    0.5,
    250,
    2,
  );
  const bodyWaterKg = parseFiniteInRange(raw.bodyWaterKg, 5, 150, 2);
  const bodyWaterPercent = parseFiniteInRange(
    raw.bodyWaterPercent ?? (bodyWaterKg === undefined ? raw.bodyWater : undefined),
    20,
    85,
    1,
  );
  const bmrKcal = parseFiniteInRange(
    raw.bmrKcal ?? raw.bmr ?? raw.restingCalories,
    600,
    8000,
    0,
  );
  const biaMeasuredAt =
    typeof raw.biaMeasuredAt === 'string' && raw.biaMeasuredAt.trim()
      ? raw.biaMeasuredAt.trim().slice(0, 60)
      : undefined;

  return {
    weightKg,
    skeletalMuscleKg,
    skeletalMusclePercent,
    bodyFatPercent,
    fatMassKg,
    bodyWaterKg,
    bodyWaterPercent,
    bmrKcal,
    biaMeasuredAt,
  };
}

function hasExplicitBiaMetric(fields: {
  skeletalMuscleKg?: number;
  skeletalMusclePercent?: number;
  bodyFatPercent?: number;
  fatMassKg?: number;
  bodyWaterKg?: number;
  bodyWaterPercent?: number;
  bmrKcal?: number;
  explicitBmr?: boolean;
}): boolean {
  return (
    fields.skeletalMuscleKg !== undefined ||
    fields.skeletalMusclePercent !== undefined ||
    fields.bodyFatPercent !== undefined ||
    fields.fatMassKg !== undefined ||
    fields.bodyWaterKg !== undefined ||
    fields.bodyWaterPercent !== undefined ||
    (fields.explicitBmr === true && fields.bmrKcal !== undefined)
  );
}

/**
 * Extracts, merges, and normalizes all BIA body composition measurements from
 * `dailyLogs`, legacy `logs` (`Record<string, DayLog>`), and any optional legacy
 * BIA arrays in `database.json` — without dropping any old measurement and without
 * creating duplicate entries per date.
 */
export function extractBiaHistory(
  db: Partial<DiaryState> & BiaDatabaseLike,
): BiaHistoryRecord[] {
  const byDate = new Map<
    string,
    {
      weightKg?: number;
      skeletalMuscleKg?: number;
      skeletalMusclePercent?: number;
      bodyFatPercent?: number;
      fatMassKg?: number;
      bodyWaterKg?: number;
      bodyWaterPercent?: number;
      bmrKcal?: number;
      explicitBmr: boolean;
      biaMeasuredAt?: string;
      sources: Set<BiaRecordSource>;
    }
  >();

  const upsertBucket = (
    date: string,
    fields: ReturnType<typeof readRawBiaFields>,
    source: BiaRecordSource,
    explicitBmr: boolean,
    preferIncoming: boolean,
  ) => {
    const prev = byDate.get(date);
    if (!prev) {
      byDate.set(date, {
        weightKg: fields.weightKg,
        skeletalMuscleKg: fields.skeletalMuscleKg,
        skeletalMusclePercent: fields.skeletalMusclePercent,
        bodyFatPercent: fields.bodyFatPercent,
        fatMassKg: fields.fatMassKg,
        bodyWaterKg: fields.bodyWaterKg,
        bodyWaterPercent: fields.bodyWaterPercent,
        bmrKcal: fields.bmrKcal,
        explicitBmr,
        biaMeasuredAt: fields.biaMeasuredAt,
        sources: new Set([source]),
      });
      return;
    }

    const pick = <T,>(curr: T | undefined, inc: T | undefined): T | undefined =>
      preferIncoming ? (inc !== undefined ? inc : curr) : (curr !== undefined ? curr : inc);

    prev.weightKg = pick(prev.weightKg, fields.weightKg);
    prev.skeletalMuscleKg = pick(prev.skeletalMuscleKg, fields.skeletalMuscleKg);
    prev.skeletalMusclePercent = pick(
      prev.skeletalMusclePercent,
      fields.skeletalMusclePercent,
    );
    prev.bodyFatPercent = pick(prev.bodyFatPercent, fields.bodyFatPercent);
    prev.fatMassKg = pick(prev.fatMassKg, fields.fatMassKg);
    prev.bodyWaterKg = pick(prev.bodyWaterKg, fields.bodyWaterKg);
    prev.bodyWaterPercent = pick(prev.bodyWaterPercent, fields.bodyWaterPercent);
    prev.bmrKcal = pick(prev.bmrKcal, fields.bmrKcal);
    prev.explicitBmr = prev.explicitBmr || explicitBmr;
    prev.biaMeasuredAt = pick(prev.biaMeasuredAt, fields.biaMeasuredAt);
    prev.sources.add(source);
  };

  // 1. Optional legacy separate BIA arrays if present in older database.json snapshots
  const rawDb = db as Record<string, unknown>;
  for (const arrayKey of ['biaLogs', 'biaMeasurements', 'bodyCompositionLogs'] as const) {
    const arr = rawDb[arrayKey];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (!isValidYmd(rec.date)) continue;
      const parsed = readRawBiaFields(rec);
      const explicitBmr = rec.bmrKcal !== undefined || rec.bmr !== undefined;
      if (!hasExplicitBiaMetric({ ...parsed, explicitBmr })) continue;
      upsertBucket(rec.date, parsed, 'legacyBiaArray', explicitBmr, false);
    }
  }

  // 2. Legacy DayLog dictionary (`state.logs`) — preserves all old muscleMassKg / bodyFatPercent / bodyFatKg!
  if (db.logs && typeof db.logs === 'object') {
    for (const [keyDate, entry] of Object.entries(db.logs)) {
      if (!entry || typeof entry !== 'object') continue;
      const date = isValidYmd(entry.date) ? entry.date : isValidYmd(keyDate) ? keyDate : null;
      if (!date) continue;
      const rec = entry as unknown as Record<string, unknown>;
      const parsed = readRawBiaFields(rec);
      const explicitBmr = rec.bmrKcal !== undefined || rec.bmr !== undefined;
      if (!hasExplicitBiaMetric({ ...parsed, explicitBmr })) continue;
      upsertBucket(date, parsed, 'legacyLogs', explicitBmr, true);
    }
  }

  // 3. Modern DailyBiometricLog array (`state.dailyLogs`) — takes precedence on overlapping dates
  if (Array.isArray(db.dailyLogs)) {
    for (const entry of db.dailyLogs) {
      if (!entry || typeof entry !== 'object' || !isValidYmd(entry.date)) continue;
      const rec = entry as unknown as Record<string, unknown>;
      const parsed = readRawBiaFields(rec);
      const explicitBmr = rec.bmrKcal !== undefined || rec.bmr !== undefined;
      const hasBia = hasExplicitBiaMetric({ ...parsed, explicitBmr });
      if (!hasBia) {
        // Still enrich weight / restingCalories if this date ALREADY has a legacy BIA entry
        const existing = byDate.get(entry.date);
        if (existing) {
          if (parsed.weightKg !== undefined && existing.weightKg === undefined) {
            existing.weightKg = parsed.weightKg;
          }
          if (parsed.bmrKcal !== undefined && existing.bmrKcal === undefined) {
            existing.bmrKcal = parsed.bmrKcal;
          }
        }
        continue;
      }
      upsertBucket(entry.date, parsed, 'dailyLogs', explicitBmr, true);
    }
  }

  const normalized: BiaHistoryRecord[] = [];

  for (const [date, item] of byDate.entries()) {
    if (!hasExplicitBiaMetric(item)) continue;

    let skeletalMuscleKg = item.skeletalMuscleKg;
    let skeletalMusclePercent = item.skeletalMusclePercent;
    let skeletalMusclePercentAuto = false;

    if (
      skeletalMusclePercent === undefined &&
      skeletalMuscleKg !== undefined &&
      item.weightKg !== undefined &&
      item.weightKg > 0
    ) {
      skeletalMusclePercent = round1((skeletalMuscleKg / item.weightKg) * 100);
      skeletalMusclePercentAuto = true;
    } else if (
      skeletalMuscleKg === undefined &&
      skeletalMusclePercent !== undefined &&
      item.weightKg !== undefined &&
      item.weightKg > 0
    ) {
      skeletalMuscleKg = round2((item.weightKg * skeletalMusclePercent) / 100);
    }

    let bodyFatPercent = item.bodyFatPercent;
    let fatMassKg = item.fatMassKg;
    let fatMassKgAuto = false;

    if (
      fatMassKg === undefined &&
      bodyFatPercent !== undefined &&
      item.weightKg !== undefined &&
      item.weightKg > 0
    ) {
      fatMassKg = round2((item.weightKg * bodyFatPercent) / 100);
      fatMassKgAuto = true;
    } else if (
      bodyFatPercent === undefined &&
      fatMassKg !== undefined &&
      item.weightKg !== undefined &&
      item.weightKg > 0
    ) {
      bodyFatPercent = round1((fatMassKg / item.weightKg) * 100);
    }

    let bodyWaterKg = item.bodyWaterKg;
    let bodyWaterPercent = item.bodyWaterPercent;
    if (
      bodyWaterPercent === undefined &&
      bodyWaterKg !== undefined &&
      item.weightKg !== undefined &&
      item.weightKg > 0
    ) {
      bodyWaterPercent = round1((bodyWaterKg / item.weightKg) * 100);
    } else if (
      bodyWaterKg === undefined &&
      bodyWaterPercent !== undefined &&
      item.weightKg !== undefined &&
      item.weightKg > 0
    ) {
      bodyWaterKg = round2((item.weightKg * bodyWaterPercent) / 100);
    }

    const source: BiaRecordSource =
      item.sources.size > 1
        ? 'merged'
        : Array.from(item.sources)[0] ?? 'dailyLogs';

    normalized.push({
      date,
      ...(item.weightKg !== undefined ? { weightKg: item.weightKg } : {}),
      ...(skeletalMuscleKg !== undefined ? { skeletalMuscleKg } : {}),
      ...(skeletalMusclePercent !== undefined
        ? {
            skeletalMusclePercent,
            ...(skeletalMusclePercentAuto ? { skeletalMusclePercentAuto: true } : {}),
          }
        : {}),
      ...(bodyFatPercent !== undefined ? { bodyFatPercent } : {}),
      ...(fatMassKg !== undefined
        ? {
            fatMassKg,
            ...(fatMassKgAuto ? { fatMassKgAuto: true } : {}),
          }
        : {}),
      ...(bodyWaterKg !== undefined ? { bodyWaterKg } : {}),
      ...(bodyWaterPercent !== undefined ? { bodyWaterPercent } : {}),
      ...(item.bmrKcal !== undefined ? { bmrKcal: Math.round(item.bmrKcal) } : {}),
      ...(item.biaMeasuredAt ? { biaMeasuredAt: item.biaMeasuredAt } : {}),
      source,
    });
  }

  return normalized.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Computes latest/previous deltas, 7-day & 14-day smoothed moving averages,
 * BIA water-noise reliability checks, and a 14-30d body recomposition index.
 */
export function computeBiaTrends(
  historyInput: BiaHistoryRecord[],
): BiaTrendsReport {
  const sorted = [...historyInput].sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length === 0) {
    return {
      totalMeasurements: 0,
      series: [],
      latest: null,
      previous: null,
      deltaVsPrevious: {
        daysBetween: null,
        weightKg: null,
        skeletalMuscleKg: null,
        skeletalMusclePercent: null,
        bodyFatPercent: null,
        fatMassKg: null,
        bodyWaterKg: null,
        bodyWaterPercent: null,
        bmrKcal: null,
      },
      smoothed14d: {
        latestMuscleKg: null,
        latestFatPct: null,
        changeMuscle14dKg: null,
        changeFat14dPct: null,
        latestMuscle7dKg: null,
        latestFat7dPct: null,
      },
      waterNoise: {
        hasWarning: false,
        severity: 'none',
        messageBg: null,
        deltaMuscleKg: null,
        deltaFatPct: null,
        deltaDays: null,
      },
      recomposition: {
        category: 'insufficient_data',
        badgeLabelBg: 'Очаква BIA данни',
        headlineBg: 'Запиши поне 2 BIA измервания от часовника',
        detailBg:
          'След второто измерване ще видиш изгладения 14-дневен тренд и статуса на рекомпозицията.',
        windowDays: 0,
        muscleDeltaKg: null,
        fatDeltaPct: null,
      },
    };
  }

  const series: BiaTrendPoint[] = sorted.map((rec, idx) => {
    const window7 = sorted.filter((other) => {
      const diff = diffDaysYmd(other.date, rec.date);
      return diff >= 0 && diff <= 6;
    });
    const window14 = sorted.filter((other) => {
      const diff = diffDaysYmd(other.date, rec.date);
      return diff >= 0 && diff <= 13;
    });

    const m7 = meanOrNull(
      window7
        .map((r) => r.skeletalMuscleKg)
        .filter((v): v is number => v !== undefined),
    );
    const m14 = meanOrNull(
      window14
        .map((r) => r.skeletalMuscleKg)
        .filter((v): v is number => v !== undefined),
    );
    const f7 = meanOrNull(
      window7
        .map((r) => r.bodyFatPercent)
        .filter((v): v is number => v !== undefined),
    );
    const f14 = meanOrNull(
      window14
        .map((r) => r.bodyFatPercent)
        .filter((v): v is number => v !== undefined),
    );
    const w7 = meanOrNull(
      window7
        .map((r) => r.weightKg)
        .filter((v): v is number => v !== undefined),
    );

    // Check 1-2 day sharp jump (water/glycogen/salt BIA artifact)
    let isWaterNoiseJump = false;
    let waterNoiseDetailBg: string | undefined;

    if (idx > 0) {
      const prev = sorted[idx - 1];
      const deltaDays = diffDaysYmd(prev.date, rec.date);
      if (deltaDays >= 1 && deltaDays <= 2) {
        const muscleJump =
          rec.skeletalMuscleKg !== undefined && prev.skeletalMuscleKg !== undefined
            ? round2(rec.skeletalMuscleKg - prev.skeletalMuscleKg)
            : null;
        const fatJump =
          rec.bodyFatPercent !== undefined && prev.bodyFatPercent !== undefined
            ? round1(rec.bodyFatPercent - prev.bodyFatPercent)
            : null;
        const waterJump =
          rec.bodyWaterKg !== undefined && prev.bodyWaterKg !== undefined
            ? round2(rec.bodyWaterKg - prev.bodyWaterKg)
            : null;

        const muscleSpike = muscleJump !== null && Math.abs(muscleJump) > 0.6;
        const fatSpike = fatJump !== null && Math.abs(fatJump) > 1.2;
        const waterSpike = waterJump !== null && Math.abs(waterJump) > 1.0;

        if (muscleSpike || fatSpike || waterSpike) {
          isWaterNoiseJump = true;
          const reasons: string[] = [];
          if (muscleSpike && muscleJump !== null) {
            reasons.push(
              `мускул ${muscleJump > 0 ? '+' : ''}${muscleJump.toFixed(2)} кг`,
            );
          }
          if (fatSpike && fatJump !== null) {
            reasons.push(`мазнини ${fatJump > 0 ? '+' : ''}${fatJump.toFixed(1)}%`);
          }
          if (waterSpike && waterJump !== null) {
            reasons.push(`вода ${waterJump > 0 ? '+' : ''}${waterJump.toFixed(1)} кг`);
          }
          waterNoiseDetailBg = `Рязка промяна за ${deltaDays} ${deltaDays === 1 ? 'ден' : 'дни'} (${reasons.join(', ')}) — вероятна водна флуктуация на BIA (хидратация/гликоген/соли) — гледай 14-дневния тренд.`;
        }
      }
    }

    return {
      ...rec,
      shortDate: formatShortDay(rec.date),
      muscleRolling7dKg: m7 !== null ? round2(m7) : null,
      muscleRolling14dKg: m14 !== null ? round2(m14) : null,
      fatRolling7dPct: f7 !== null ? round1(f7) : null,
      fatRolling14dPct: f14 !== null ? round1(f14) : null,
      weightRolling7dKg: w7 !== null ? round1(w7) : null,
      isWaterNoiseJump,
      ...(waterNoiseDetailBg ? { waterNoiseDetailBg } : {}),
    };
  });

  const latest = series[series.length - 1];
  const previous = series.length >= 2 ? series[series.length - 2] : null;

  const deltaNum = (
    a: number | undefined,
    b: number | undefined,
    decimals = 2,
  ): number | null => {
    if (a === undefined || b === undefined) return null;
    const f = Math.pow(10, decimals);
    return Math.round((a - b) * f) / f;
  };

  const daysBetween = previous ? diffDaysYmd(previous.date, latest.date) : null;
  const deltaVsPrevious = {
    daysBetween,
    weightKg: deltaNum(latest.weightKg, previous?.weightKg, 1),
    skeletalMuscleKg: deltaNum(latest.skeletalMuscleKg, previous?.skeletalMuscleKg, 2),
    skeletalMusclePercent: deltaNum(
      latest.skeletalMusclePercent,
      previous?.skeletalMusclePercent,
      1,
    ),
    bodyFatPercent: deltaNum(latest.bodyFatPercent, previous?.bodyFatPercent, 1),
    fatMassKg: deltaNum(latest.fatMassKg, previous?.fatMassKg, 2),
    bodyWaterKg: deltaNum(latest.bodyWaterKg, previous?.bodyWaterKg, 2),
    bodyWaterPercent: deltaNum(latest.bodyWaterPercent, previous?.bodyWaterPercent, 1),
    bmrKcal: deltaNum(latest.bmrKcal, previous?.bmrKcal, 0),
  };

  // Compare smoothed 14d (latest 14d window vs prior 14d window, or earliest point within 14-30d)
  const latestMuscle14 = latest.muscleRolling14dKg;
  const latestFat14 = latest.fatRolling14dPct;

  const prior14Points = series.filter((pt) => {
    const diff = diffDaysYmd(pt.date, latest.date);
    return diff >= 14 && diff <= 30;
  });

  const refBaselineMuscle =
    meanOrNull(
      prior14Points
        .map((p) => p.skeletalMuscleKg)
        .filter((v): v is number => v !== undefined),
    ) ??
    (series.length >= 2
      ? series.find((p) => p.date !== latest.date && p.skeletalMuscleKg !== undefined)
          ?.skeletalMuscleKg ?? null
      : null);

  const refBaselineFat =
    meanOrNull(
      prior14Points
        .map((p) => p.bodyFatPercent)
        .filter((v): v is number => v !== undefined),
    ) ??
    (series.length >= 2
      ? series.find((p) => p.date !== latest.date && p.bodyFatPercent !== undefined)
          ?.bodyFatPercent ?? null
      : null);

  const changeMuscle14dKg =
    latestMuscle14 !== null && refBaselineMuscle !== null
      ? round2(latestMuscle14 - refBaselineMuscle)
      : deltaVsPrevious.skeletalMuscleKg;

  const changeFat14dPct =
    latestFat14 !== null && refBaselineFat !== null
      ? round1(latestFat14 - refBaselineFat)
      : deltaVsPrevious.bodyFatPercent;

  // Water noise warning for the latest measurement
  const waterNoise: BiaWaterNoiseStatus = latest.isWaterNoiseJump
    ? {
        hasWarning: true,
        severity: 'caution',
        messageBg:
          'Вероятна водна флуктуация на BIA (хидратация/гликоген/соли) — гледай 14-дневния тренд.',
        deltaMuscleKg: deltaVsPrevious.skeletalMuscleKg,
        deltaFatPct: deltaVsPrevious.bodyFatPercent,
        deltaDays: daysBetween,
      }
    : {
        hasWarning: false,
        severity: 'none',
        messageBg: null,
        deltaMuscleKg: deltaVsPrevious.skeletalMuscleKg,
        deltaFatPct: deltaVsPrevious.bodyFatPercent,
        deltaDays: daysBetween,
      };

  // Recomposition index over last 14-30 days (or available span)
  const earliestInWindow =
    prior14Points[0] ?? (series.length >= 2 ? series[0] : latest);
  const windowDays = Math.max(0, diffDaysYmd(earliestInWindow.date, latest.date));

  const recomposition = buildRecompositionSummary({
    totalMeasurements: series.length,
    windowDays,
    muscleDeltaKg: changeMuscle14dKg,
    fatDeltaPct: changeFat14dPct,
  });

  return {
    totalMeasurements: series.length,
    series,
    latest,
    previous,
    deltaVsPrevious,
    smoothed14d: {
      latestMuscleKg: latestMuscle14,
      latestFatPct: latestFat14,
      changeMuscle14dKg,
      changeFat14dPct,
      latestMuscle7dKg: latest.muscleRolling7dKg,
      latestFat7dPct: latest.fatRolling7dPct,
    },
    waterNoise,
    recomposition,
  };
}

function buildRecompositionSummary(params: {
  totalMeasurements: number;
  windowDays: number;
  muscleDeltaKg: number | null;
  fatDeltaPct: number | null;
}): BiaRecompositionSummary {
  const { totalMeasurements, windowDays, muscleDeltaKg, fatDeltaPct } = params;

  if (totalMeasurements < 2 || (muscleDeltaKg === null && fatDeltaPct === null)) {
    return {
      category: 'insufficient_data',
      badgeLabelBg: '1 измерване (база)',
      headlineBg: 'Базово BIA измерване е записано',
      detailBg:
        'Добави второ измерване след 3–7 дни (сутрин на гладно), за да се изчисли индексът за рекомпозиция.',
      windowDays,
      muscleDeltaKg,
      fatDeltaPct,
    };
  }

  const m = muscleDeltaKg ?? 0;
  const f = fatDeltaPct ?? 0;
  const mText =
    muscleDeltaKg !== null
      ? `${muscleDeltaKg >= 0 ? '+' : ''}${muscleDeltaKg.toFixed(2)} кг мускул`
      : null;
  const fText =
    fatDeltaPct !== null
      ? `${fatDeltaPct >= 0 ? '+' : ''}${fatDeltaPct.toFixed(1)}% мазнини`
      : null;
  const metricPair = [mText, fText].filter(Boolean).join(' / ');

  if (muscleDeltaKg !== null && fatDeltaPct !== null && m >= 0.1 && f <= -0.3) {
    return {
      category: 'clean_recomp',
      badgeLabelBg: '🔥 Чиста рекомпозиция',
      headlineBg: `🔥 Чиста рекомпозиция: ${metricPair}`,
      detailBg:
        'Качваш скелетна мускулна маса и едновременно сваляш подкожните мазнини — оптимален тренд.',
      windowDays,
      muscleDeltaKg,
      fatDeltaPct,
    };
  }

  if (muscleDeltaKg !== null && m >= 0.15 && f <= 0.6) {
    return {
      category: 'lean_bulk',
      badgeLabelBg: '💪 Чисто качване',
      headlineBg: `💪 Чисто качване: ${metricPair}`,
      detailBg:
        'Положителен прираст в скелетната мускулатура с контролирани подкожни мазнини.',
      windowDays,
      muscleDeltaKg,
      fatDeltaPct,
    };
  }

  if (fatDeltaPct !== null && f <= -0.3 && m >= -0.15) {
    return {
      category: 'clean_cut',
      badgeLabelBg: '✂️ Изчистване с пазене на мускул',
      headlineBg: `✂️ Изчистване с пазене на мускул: ${metricPair}`,
      detailBg:
        'Процентът подкожни мазнини намалява, докато скелетната мускулна маса се запазва стабилна.',
      windowDays,
      muscleDeltaKg,
      fatDeltaPct,
    };
  }

  if (fatDeltaPct !== null && f > 0.6) {
    return {
      category: 'fat_gain_caution',
      badgeLabelBg: '⚠️ Леко покачване на мазнини',
      headlineBg: `⚠️ Покачване на мазнини: ${metricPair}`,
      detailBg:
        '14-дневният тренд на мазнините расте — провери калорийния излишък, крачките и хидратацията.',
      windowDays,
      muscleDeltaKg,
      fatDeltaPct,
    };
  }

  if (muscleDeltaKg !== null && m < -0.2) {
    return {
      category: 'muscle_loss_caution',
      badgeLabelBg: '⚠️ Спад в мускулния тренд',
      headlineBg: `⚠️ Спад в скелетния мускул: ${metricPair}`,
      detailBg:
        'Провери протеина (1.8–2.2 г/кг), съня и дали спадът не е от нисък гликоген / дехидратация.',
      windowDays,
      muscleDeltaKg,
      fatDeltaPct,
    };
  }

  return {
    category: 'maintenance',
    badgeLabelBg: '⚖️ Поддръжка',
    headlineBg: `⚖️ Поддръжка: ${metricPair || 'Стабилен състав'}`,
    detailBg:
      'Телесният състав е стабилен в рамките на нормалната точност на BIA сензора.',
    windowDays,
    muscleDeltaKg,
    fatDeltaPct,
  };
}

/**
 * Builds a clean, non-duplicated `DailyBiometricLog` update for saving a BIA
 * measurement on `existing` log (using canonical keys `muscleMassKg`,
 * `bodyFatPercent`, `bodyFatKg`, plus the new optional BIA keys).
 */
export function applyBiaDraftToDailyLog(
  existing: DailyBiometricLog | undefined,
  draft: BiaMeasurementDraftInput,
): DailyBiometricLog {
  const base: DailyBiometricLog = existing
    ? { ...existing, date: draft.date }
    : { date: draft.date, completedHabits: [] };

  // Remove alias duplicates if present so database.json stays spotless
  delete base.skeletalMuscleKg;
  delete base.fatMassKg;

  const weightKg = draft.weightKg ?? base.weightKg;
  const muscleMassKg = draft.skeletalMuscleKg;
  const skeletalMusclePercent =
    draft.skeletalMusclePercent !== undefined
      ? draft.skeletalMusclePercent
      : muscleMassKg !== undefined && weightKg !== undefined && weightKg > 0
        ? round1((muscleMassKg / weightKg) * 100)
        : undefined;
  const bodyFatPercent = draft.bodyFatPercent;
  const bodyFatKg =
    draft.fatMassKg !== undefined
      ? draft.fatMassKg
      : bodyFatPercent !== undefined && weightKg !== undefined && weightKg > 0
        ? round2((weightKg * bodyFatPercent) / 100)
        : undefined;

  if (weightKg !== undefined) base.weightKg = weightKg;

  if (muscleMassKg !== undefined) base.muscleMassKg = muscleMassKg;
  else delete base.muscleMassKg;

  if (skeletalMusclePercent !== undefined) {
    base.skeletalMusclePercent = skeletalMusclePercent;
  } else {
    delete base.skeletalMusclePercent;
  }

  if (bodyFatPercent !== undefined) base.bodyFatPercent = bodyFatPercent;
  else delete base.bodyFatPercent;

  if (bodyFatKg !== undefined) base.bodyFatKg = bodyFatKg;
  else delete base.bodyFatKg;

  if (draft.bodyWaterKg !== undefined) base.bodyWaterKg = draft.bodyWaterKg;
  else delete base.bodyWaterKg;

  if (draft.bodyWaterPercent !== undefined) {
    base.bodyWaterPercent = draft.bodyWaterPercent;
  } else {
    delete base.bodyWaterPercent;
  }

  if (draft.bmrKcal !== undefined) base.bmrKcal = Math.round(draft.bmrKcal);
  else delete base.bmrKcal;

  if (draft.biaMeasuredAt?.trim()) {
    base.biaMeasuredAt = draft.biaMeasuredAt.trim();
  } else {
    delete base.biaMeasuredAt;
  }

  return base;
}

/**
 * Strips ONLY the BIA fields from a `DailyBiometricLog`, preserving all sleep,
 * Vitals, steps, calories, workouts, and habits logged on that date.
 */
export function clearBiaFieldsFromDailyLog(
  log: DailyBiometricLog,
): DailyBiometricLog {
  const next: DailyBiometricLog = { ...log };
  delete next.muscleMassKg;
  delete next.skeletalMuscleKg;
  delete next.skeletalMusclePercent;
  delete next.bodyFatPercent;
  delete next.bodyFatKg;
  delete next.fatMassKg;
  delete next.bodyWaterKg;
  delete next.bodyWaterPercent;
  delete next.bmrKcal;
  delete next.biaMeasuredAt;
  return next;
}

/**
 * Strips ONLY the BIA fields from a legacy `DayLog`, preserving sleep, muscles,
 * and weight.
 */
export function clearBiaFieldsFromLegacyLog(log: DayLog): DayLog {
  const next: DayLog = { ...log };
  delete next.muscleMassKg;
  delete next.skeletalMuscleKg;
  delete next.skeletalMusclePercent;
  delete next.bodyFatPercent;
  delete next.bodyFatKg;
  delete next.fatMassKg;
  delete next.bodyWaterKg;
  delete next.bodyWaterPercent;
  delete next.bmrKcal;
  delete next.biaMeasuredAt;
  return next;
}
