import type {
  DailyBiometricLog,
  HevyWorkout,
  IllnessDailyCheckin,
  IllnessEpisode,
  IllnessEpisodeStatus,
  PainInjuryEntry,
  VitalsClassification,
} from '../types/fitness';
import { formatActiveInjuriesContext } from './injuryGuardEngine';

export interface VitalsSnapshot {
  date: string;
  restingHr?: number;
  hrv?: number;
  sleepHours?: number;
  bodyTempC?: number;
  spo2Percent?: number;
  respiratoryRate?: number;
  bloodPressureSys?: number;
  bloodPressureDia?: number;
  skinTempDeviationC?: number;
  vitalFeelingNote?: string;
  lastCaffeineTime?: string;
  lastNicotineTime?: string;
  vascularStressors?: boolean;
}

export interface VitalsMetricBaseline {
  avg14d: number | null;
  sampleCount: number;
  latestValue: number | null;
  latestDate: string | null;
}

export interface VitalsBaselinesReport {
  anchorDate: string;
  rhr: VitalsMetricBaseline;
  hrv: VitalsMetricBaseline;
  sleepHours: VitalsMetricBaseline;
  respiratoryRate: VitalsMetricBaseline;
  bodyTempC: VitalsMetricBaseline;
  spo2Percent: VitalsMetricBaseline;
  bloodPressureSys: VitalsMetricBaseline;
  bloodPressureDia: VitalsMetricBaseline;
  rhrDeltaBpm: number | null;
  hrvDropPercent: number | null; // positive % means HRV dropped below baseline
  sleepDebt3DaysHours: number | null; // hours missing vs personal 14d avg (or 7.5h default)
  respRateDelta: number | null;
  tempDelta: number | null;
  workoutsLast3DaysCount: number;
  workoutsLast3DaysSets: number;
  workoutsLast3DaysVolumeKg: number;
  recentWorkoutSummaries: string[];
  recentStimulantsNote: string | null;
}

export interface EarlyIllnessWarning {
  triggered: boolean;
  severity: 'none' | 'watch' | 'high';
  titleBg: string;
  summaryBg: string;
  reasons: string[];
  anchorDate: string;
}

export interface AdaptiveFollowUpQuestion {
  id: string;
  question: string;
  whyAsking: string;
  options: string[];
  allowMultiSelect?: boolean;
}

export interface AdaptiveFollowUpResponse {
  initialObservationBg: string;
  questions: AdaptiveFollowUpQuestion[];
  source: 'gemini' | 'local_fallback';
  modelName: string;
  fallbackNoticeBg?: string;
}

export interface VitalsQaAnswer {
  questionId: string;
  question: string;
  selectedOptions: string[];
  customDetail?: string;
}

export interface OtcMedicationItem {
  symptom: string;
  optionsBg: string;
  cautionBg: string;
}

export interface RecoveryTimelineDay {
  dayLabel: string;
  expectedBg: string;
}

export interface FinalVitalsAssessment {
  primaryClassification: VitalsClassification;
  probabilities: {
    illnessPct: number;
    sleepDebtPct: number;
    overtrainingPct: number;
  };
  verdictTitleBg: string;
  whyExplanationBg: string;
  redFlags: {
    triggered: boolean;
    urgency: 'none' | 'see_doctor_soon' | 'urgent_now';
    warnings: string[];
  };
  nonMedicationPlan: string[];
  gymRecommendation: {
    status: 'train_light' | 'walk_only' | 'full_rest';
    headline: string;
    returnCriteria: string;
  };
  otcMedicationGuidance: {
    needed: boolean;
    summaryNote: string;
    items: OtcMedicationItem[];
  };
  recoveryTimeline: {
    estimatedDaysMin: number;
    estimatedDaysMax: number;
    summaryBg: string;
    dayByDay: RecoveryTimelineDay[];
  };
  suggestedFollowUpPrompts: string[];
  source: 'gemini' | 'local_fallback';
  modelName: string;
  fallbackNoticeBg?: string;
}

export interface VitalsChatTurn {
  role: 'user' | 'assistant';
  text: string;
  modelName?: string;
  source?: 'gemini' | 'local_fallback';
  createdAt: string;
}

export const INITIAL_SYMPTOM_CHIPS: string[] = [
  'Силна умора / тежка глава',
  'Гърло',
  'Нос / синуси',
  'Кашлица',
  'Втрисане',
  'Болки в стави/тяло',
  'Главоболие',
  'Стомах',
  'Сърцебиене / замайване',
  'Само мускулна треска',
];

function isValidNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isValidYmd(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function parseYmdUtcMs(dateKey: string): number | null {
  if (!isValidYmd(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function diffDaysYmd(olderKey: string, newerKey: string): number | null {
  const a = parseYmdUtcMs(olderKey);
  const b = parseYmdUtcMs(newerKey);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000);
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function avgNums(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function buildMetricBaseline(
  baselineLogs: DailyBiometricLog[],
  allLogsDesc: DailyBiometricLog[],
  picker: (log: DailyBiometricLog) => number | undefined,
  decimals: number,
  todayOverride?: number,
  todayDate?: string,
): VitalsMetricBaseline {
  const baselineValues = baselineLogs
    .map(picker)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const avg = avgNums(baselineValues);

  let latestValue: number | null = isValidNumber(todayOverride) ? todayOverride : null;
  let latestDate: string | null = latestValue !== null ? (todayDate ?? null) : null;

  if (latestValue === null) {
    const latestMatch = allLogsDesc.find((log) => {
      const val = picker(log);
      return isValidNumber(val) && val > 0;
    });
    if (latestMatch) {
      const val = picker(latestMatch);
      if (isValidNumber(val)) {
        latestValue = roundTo(val, decimals);
        latestDate = latestMatch.date;
      }
    }
  } else {
    latestValue = roundTo(latestValue, decimals);
  }

  return {
    avg14d: avg !== null ? roundTo(avg, decimals) : null,
    sampleCount: baselineValues.length,
    latestValue,
    latestDate,
  };
}

/**
 * Extracts today's (or the latest recent) Vitals snapshot from daily logs.
 */
export function extractLatestVitalsSnapshot(
  dailyLogs: DailyBiometricLog[] = [],
  todayKey?: string,
): VitalsSnapshot {
  const anchor = todayKey && isValidYmd(todayKey) ? todayKey : getTodayIsoLocal();
  const sortedDesc = [...dailyLogs]
    .filter((l) => Boolean(l?.date) && isValidYmd(l.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const todayLog = sortedDesc.find((l) => l.date === anchor);
  const latestLog = todayLog ?? sortedDesc[0];

  const pickRecent = <T,>(
    getter: (l: DailyBiometricLog) => T | undefined,
    maxAgeDays = 1,
  ): T | undefined => {
    if (todayLog) {
      const direct = getter(todayLog);
      if (direct !== undefined) return direct;
    }
    for (const log of sortedDesc) {
      const age = diffDaysYmd(log.date, anchor);
      if (age !== null && age >= 0 && age <= maxAgeDays) {
        const val = getter(log);
        if (val !== undefined) return val;
      }
    }
    return latestLog ? getter(latestLog) : undefined;
  };

  return {
    date: todayLog?.date ?? latestLog?.date ?? anchor,
    restingHr: pickRecent((l) => l.restingHr, 2),
    hrv: pickRecent((l) => l.hrv, 2),
    sleepHours: pickRecent((l) => l.sleepHours, 2),
    bodyTempC: pickRecent((l) => l.bodyTempC, 1),
    spo2Percent: pickRecent((l) => l.spo2Percent, 2),
    respiratoryRate: pickRecent((l) => l.respiratoryRate, 2),
    bloodPressureSys: pickRecent((l) => l.bloodPressureSys, 3),
    bloodPressureDia: pickRecent((l) => l.bloodPressureDia, 3),
    skinTempDeviationC: pickRecent((l) => l.skinTempDeviationC, 2),
    vitalFeelingNote: pickRecent((l) => l.vitalFeelingNote, 1),
    lastCaffeineTime: pickRecent((l) => l.lastCaffeineTime, 1),
    lastNicotineTime: pickRecent((l) => l.lastNicotineTime, 1),
    vascularStressors: pickRecent((l) => l.vascularStressors, 1),
  };
}

/**
 * Computes personal 14-day Vitals baselines (excluding the anchor day so today's anomaly
 * doesn't dilute the personal norm), exact deltas for today (or provided snapshot override),
 * 3-day sleep debt, and last 3-day training load.
 */
export function computeVitalsBaselines(
  logs: DailyBiometricLog[] = [],
  workouts: HevyWorkout[] = [],
  todayKey?: string,
  currentSnapshotOverride?: Partial<VitalsSnapshot>,
): VitalsBaselinesReport {
  const sortedDesc = [...logs]
    .filter((l) => Boolean(l?.date) && isValidYmd(l.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const anchorDate =
    (currentSnapshotOverride?.date && isValidYmd(currentSnapshotOverride.date)
      ? currentSnapshotOverride.date
      : undefined) ??
    (todayKey && isValidYmd(todayKey) ? todayKey : undefined) ??
    sortedDesc[0]?.date ??
    getTodayIsoLocal();

  // Baseline window: previous 14 days strictly before anchorDate (days 1..14 ago)
  let baselineLogs = sortedDesc.filter((l) => {
    const diff = diffDaysYmd(l.date, anchorDate);
    return diff !== null && diff >= 1 && diff <= 14;
  });

  // Fallback if user only has older historical logs
  if (baselineLogs.length === 0) {
    baselineLogs = sortedDesc.filter((l) => l.date < anchorDate).slice(0, 14);
  }

  const anchorLog = sortedDesc.find((l) => l.date === anchorDate);

  const curRhr = currentSnapshotOverride?.restingHr ?? anchorLog?.restingHr;
  const curHrv = currentSnapshotOverride?.hrv ?? anchorLog?.hrv;
  const curSleep = currentSnapshotOverride?.sleepHours ?? anchorLog?.sleepHours;
  const curResp = currentSnapshotOverride?.respiratoryRate ?? anchorLog?.respiratoryRate;
  const curTemp = currentSnapshotOverride?.bodyTempC ?? anchorLog?.bodyTempC;
  const curSpo2 = currentSnapshotOverride?.spo2Percent ?? anchorLog?.spo2Percent;
  const curBpSys = currentSnapshotOverride?.bloodPressureSys ?? anchorLog?.bloodPressureSys;
  const curBpDia = currentSnapshotOverride?.bloodPressureDia ?? anchorLog?.bloodPressureDia;

  const rhr = buildMetricBaseline(baselineLogs, sortedDesc, (l) => l.restingHr, 1, curRhr, anchorDate);
  const hrv = buildMetricBaseline(baselineLogs, sortedDesc, (l) => l.hrv, 0, curHrv, anchorDate);
  const sleepHours = buildMetricBaseline(baselineLogs, sortedDesc, (l) => l.sleepHours, 2, curSleep, anchorDate);
  const respiratoryRate = buildMetricBaseline(
    baselineLogs,
    sortedDesc,
    (l) => l.respiratoryRate,
    1,
    curResp,
    anchorDate,
  );
  const bodyTempC = buildMetricBaseline(baselineLogs, sortedDesc, (l) => l.bodyTempC, 1, curTemp, anchorDate);
  const spo2Percent = buildMetricBaseline(baselineLogs, sortedDesc, (l) => l.spo2Percent, 0, curSpo2, anchorDate);
  const bloodPressureSys = buildMetricBaseline(
    baselineLogs,
    sortedDesc,
    (l) => l.bloodPressureSys,
    0,
    curBpSys,
    anchorDate,
  );
  const bloodPressureDia = buildMetricBaseline(
    baselineLogs,
    sortedDesc,
    (l) => l.bloodPressureDia,
    0,
    curBpDia,
    anchorDate,
  );

  // Deltas vs personal 14d baseline (or physiological reference for temp when no 14d temp history exists)
  const rhrDeltaBpm =
    rhr.latestValue !== null && rhr.avg14d !== null
      ? roundTo(rhr.latestValue - rhr.avg14d, 1)
      : null;

  const hrvDropPercent =
    hrv.latestValue !== null && hrv.avg14d !== null && hrv.avg14d > 0
      ? roundTo(((hrv.avg14d - hrv.latestValue) / hrv.avg14d) * 100, 1)
      : null;

  const respRateDelta =
    respiratoryRate.latestValue !== null && respiratoryRate.avg14d !== null
      ? roundTo(respiratoryRate.latestValue - respiratoryRate.avg14d, 1)
      : null;

  const tempReference = bodyTempC.avg14d ?? 36.6;
  const tempDelta =
    bodyTempC.latestValue !== null
      ? roundTo(bodyTempC.latestValue - tempReference, 2)
      : isValidNumber(currentSnapshotOverride?.skinTempDeviationC ?? anchorLog?.skinTempDeviationC)
        ? roundTo((currentSnapshotOverride?.skinTempDeviationC ?? anchorLog?.skinTempDeviationC)!, 2)
        : null;

  // 3-day sleep debt (anchorDate and previous 2 days)
  const targetSleepHours = sleepHours.avg14d !== null ? Math.max(7.0, Math.min(8.5, sleepHours.avg14d)) : 7.5;
  const last3DaysLogs = sortedDesc.filter((l) => {
    const diff = diffDaysYmd(l.date, anchorDate);
    return diff !== null && diff >= 0 && diff <= 2;
  });

  const sleepEntries3d: number[] = [];
  for (const log of last3DaysLogs) {
    if (log.date === anchorDate && isValidNumber(curSleep)) {
      sleepEntries3d.push(curSleep);
    } else if (isValidNumber(log.sleepHours) && log.sleepHours > 0) {
      sleepEntries3d.push(log.sleepHours);
    }
  }
  if (
    isValidNumber(curSleep) &&
    !last3DaysLogs.some((l) => l.date === anchorDate)
  ) {
    sleepEntries3d.push(curSleep);
  }

  let sleepDebt3DaysHours: number | null = null;
  if (sleepEntries3d.length > 0) {
    const debt = sleepEntries3d.reduce((acc, h) => acc + Math.max(0, targetSleepHours - h), 0);
    sleepDebt3DaysHours = roundTo(debt, 1);
  }

  // Last 3 days workouts (days 0..2 before anchorDate)
  const recentWorkouts = (workouts ?? []).filter((w) => {
    if (!w?.date || !isValidYmd(w.date)) return false;
    const diff = diffDaysYmd(w.date, anchorDate);
    return diff !== null && diff >= 0 && diff <= 3;
  });

  let workoutsLast3DaysSets = 0;
  let workoutsLast3DaysVolumeKg = 0;
  const recentWorkoutSummaries: string[] = [];

  for (const w of recentWorkouts) {
    let setsCount = 0;
    let vol = 0;
    for (const ex of w.exercises ?? []) {
      for (const s of ex.sets ?? []) {
        if (s.setType?.toLowerCase() === 'warmup') continue;
        setsCount += 1;
        const kg = isValidNumber(s.weightKg) ? s.weightKg : 0;
        const reps = isValidNumber(s.reps) ? s.reps : 0;
        vol += kg * reps;
      }
    }
    workoutsLast3DaysSets += setsCount;
    workoutsLast3DaysVolumeKg += vol;
    recentWorkoutSummaries.push(
      `${w.date}: ${w.title || 'Тренировка'} (${setsCount} серии${vol > 0 ? `, ${Math.round(vol)} кг` : ''})`,
    );
  }

  const stimParts: string[] = [];
  const lastCaf = currentSnapshotOverride?.lastCaffeineTime ?? anchorLog?.lastCaffeineTime;
  const lastNic = currentSnapshotOverride?.lastNicotineTime ?? anchorLog?.lastNicotineTime;
  const vasc = currentSnapshotOverride?.vascularStressors ?? anchorLog?.vascularStressors;
  if (lastCaf) stimParts.push(`кофеин до ${lastCaf}`);
  if (lastNic) stimParts.push(`никотин до ${lastNic}`);
  if (vasc) stimParts.push('алкохол/силен стрес');

  return {
    anchorDate,
    rhr,
    hrv,
    sleepHours,
    respiratoryRate,
    bodyTempC,
    spo2Percent,
    bloodPressureSys,
    bloodPressureDia,
    rhrDeltaBpm,
    hrvDropPercent,
    sleepDebt3DaysHours,
    respRateDelta,
    tempDelta,
    workoutsLast3DaysCount: recentWorkouts.length,
    workoutsLast3DaysSets,
    workoutsLast3DaysVolumeKg: Math.round(workoutsLast3DaysVolumeKg),
    recentWorkoutSummaries: recentWorkoutSummaries.slice(0, 4),
    recentStimulantsNote: stimParts.length > 0 ? stimParts.join(', ') : null,
  };
}

/**
 * Detects early biometric illness warning from recent daily logs:
 * - RHR >= +5 bpm AND HRV drop >= 15%
 * - Body temp >= 37.2°C (or skin temp deviation >= +0.8°C)
 * - SpO2 < 95%
 * - Respiratory rate >= +2 br/min above 14d baseline (or >= 20 br/min)
 */
export function detectEarlyIllnessWarning(
  logs: DailyBiometricLog[] = [],
  todayKey?: string,
  currentSnapshotOverride?: Partial<VitalsSnapshot>,
): EarlyIllnessWarning {
  const baselines = computeVitalsBaselines(logs, [], todayKey, currentSnapshotOverride);
  const reasons: string[] = [];
  let highSeverity = false;

  const latestTemp = baselines.bodyTempC.latestValue;
  const latestSpo2 = baselines.spo2Percent.latestValue;
  const latestResp = baselines.respiratoryRate.latestValue;

  // Only trigger on fresh data (within last 2 days of anchorDate)
  const isFresh = (dateStr: string | null) => {
    if (!dateStr) return false;
    const d = diffDaysYmd(dateStr, baselines.anchorDate);
    return d !== null && d >= 0 && d <= 1;
  };

  if (latestTemp !== null && isFresh(baselines.bodyTempC.latestDate) && latestTemp >= 37.2) {
    reasons.push(`Температура ${latestTemp.toFixed(1)}°C (повишена над нормата)`);
    if (latestTemp >= 38.0) highSeverity = true;
  }

  if (latestSpo2 !== null && isFresh(baselines.spo2Percent.latestDate) && latestSpo2 < 95) {
    reasons.push(`SpO2 ${latestSpo2}% (под нормалните ≥95%)`);
    if (latestSpo2 < 94) highSeverity = true;
  }

  const freshRhr = isFresh(baselines.rhr.latestDate);
  const freshHrv = isFresh(baselines.hrv.latestDate);
  if (
    freshRhr &&
    freshHrv &&
    baselines.rhrDeltaBpm !== null &&
    baselines.rhrDeltaBpm >= 5 &&
    baselines.hrvDropPercent !== null &&
    baselines.hrvDropPercent >= 15
  ) {
    reasons.push(
      `Пулс в покой +${baselines.rhrDeltaBpm.toFixed(1)} уд/мин и HRV спад -${Math.round(baselines.hrvDropPercent)}% спрямо 14-дневната ти база`,
    );
    if (baselines.rhrDeltaBpm >= 8 || baselines.hrvDropPercent >= 25) {
      highSeverity = true;
    }
  }

  const freshResp = isFresh(baselines.respiratoryRate.latestDate);
  if (
    freshResp &&
    ((baselines.respRateDelta !== null && baselines.respRateDelta >= 2) ||
      (latestResp !== null && latestResp >= 20))
  ) {
    reasons.push(
      baselines.respRateDelta !== null && baselines.respRateDelta >= 2
        ? `Дишане ${latestResp}/мин (+${baselines.respRateDelta.toFixed(1)} над 14-дневната база)`
        : `Учестено дишане в покой (${latestResp}/мин)`,
    );
    if (latestResp !== null && latestResp >= 22) highSeverity = true;
  }

  const skinDev = currentSnapshotOverride?.skinTempDeviationC ??
    logs.find((l) => l.date === baselines.anchorDate)?.skinTempDeviationC;
  if (isValidNumber(skinDev) && skinDev >= 0.8 && reasons.length === 0) {
    reasons.push(`Отклонение на кожната температура +${skinDev.toFixed(1)}°C`);
  }

  if (reasons.length === 0) {
    return {
      triggered: false,
      severity: 'none',
      titleBg: '',
      summaryBg: '',
      reasons: [],
      anchorDate: baselines.anchorDate,
    };
  }

  return {
    triggered: true,
    severity: highSeverity ? 'high' : 'watch',
    titleBg: highSeverity
      ? 'Ранен биометричен сигнал за натоварване или инфекция'
      : 'Отклонение във Vitals спрямо 14-дневната ти база',
    summaryBg: reasons.join(' • '),
    reasons,
    anchorDate: baselines.anchorDate,
  };
}

/**
 * Generates deterministic, smart follow-up questions offline when Gemini API is unavailable
 * or user has no API key configured.
 */
export function buildLocalFallbackFollowUpQuestions(
  vitals: VitalsSnapshot,
  baselines: VitalsBaselinesReport,
  initialSymptoms: string[],
  freeNote: string,
  fallbackNoticeBg?: string,
): AdaptiveFollowUpResponse {
  const obsParts: string[] = [];
  if (isValidNumber(vitals.bodyTempC) && vitals.bodyTempC >= 37.2) {
    obsParts.push(`температурата е повишена (${vitals.bodyTempC.toFixed(1)}°C)`);
  }
  if (baselines.rhrDeltaBpm !== null && baselines.rhrDeltaBpm >= 4) {
    obsParts.push(`RHR е +${baselines.rhrDeltaBpm.toFixed(1)} уд/мин над базата`);
  }
  if (baselines.hrvDropPercent !== null && baselines.hrvDropPercent >= 12) {
    obsParts.push(`HRV е паднал с ${Math.round(baselines.hrvDropPercent)}%`);
  }
  if (baselines.sleepDebt3DaysHours !== null && baselines.sleepDebt3DaysHours >= 2.5) {
    obsParts.push(`имаш ~${baselines.sleepDebt3DaysHours.toFixed(1)}ч сънен дълг за последните 3 дни`);
  }
  if (isValidNumber(vitals.spo2Percent) && vitals.spo2Percent < 95) {
    obsParts.push(`SpO2 е ${vitals.spo2Percent}% (под 95%)`);
  }

  const initialObservationBg =
    obsParts.length > 0
      ? `В числата веднага се вижда, че ${obsParts.join(', ')}. Отговори на тези кратки въпроси, за да отсеем точно болест от недоспиване или претренираност.`
      : 'Биометричните числа нямат рязък скок сами по себе си, затова симптомите и динамиката през деня ще дадат най-точния отговор.';

  const symLower = `${initialSymptoms.join(' ')} ${freeNote}`.toLowerCase();
  const hasRespSymptom =
    symLower.includes('гърло') ||
    symLower.includes('нос') ||
    symLower.includes('кашлиц') ||
    symLower.includes('синус');

  const questions: AdaptiveFollowUpQuestion[] = [
    {
      id: 'q_day_dynamics',
      question: 'Как се променя състоянието ти след вода, храна и леко раздвижване?',
      whyAsking: 'Различава вирус от сънен дълг и дехидратация',
      options: [
        'Подобрява се осезаемо след вода/кафе и раздвижване',
        'Стои еднакво тежко през целия ден',
        'Влошава се следобед и към вечерта',
        'Току-що се събудих, още не мога да преценя',
      ],
    },
    {
      id: 'q_onset',
      question: 'От кога точно се чувстваш така и как започна?',
      whyAsking: 'Определя фазата и срока за възстановяване',
      options: [
        'Днес за първи път (под 24 часа)',
        'От 2–3 дни и леко се засилва',
        'От 4+ дни без ясно подобрение',
        'След конкретна тежка тренировка или късна нощ',
      ],
    },
    {
      id: 'q_body_pain',
      question: 'Ако имаш болки или тежест в тялото, какви точно са?',
      whyAsking: 'Разделя мускулна треска от системно възпаление',
      options: [
        'Нямам болки в тялото или ставите',
        'Само локална мускулна треска в тренираните мускули',
        'Общо „разбиване“, болки в стави/кръст или втрисане',
        'Главоболие и тежест зад очите',
      ],
    },
    hasRespSymptom
      ? {
          id: 'q_respiratory',
          question: 'Какви точно са оплакванията в гърлото, носа или кашлицата?',
          whyAsking: 'Уточнява „Правилото на врата“ и OTC грижата',
          options: [
            'Леко драскане в гърлото / запушен нос (над врата)',
            'Силна болка в гърлото или суха дразнеща кашлица',
            'Влажна кашлица със секрети или тежест в гърдите',
            'Почти отшумява, само лека хрема',
          ],
        }
      : {
          id: 'q_hidden_infection',
          question: 'Имаш ли дори леки локални симптоми (гърло, нос, втрисане, стомах)?',
          whyAsking: 'Хваща ранна инфекция преди високата температура',
          options: [
            'Не — нито гърло, нито нос, нито втрисане',
            'Леко сухо гърло или кихане/хрема',
            'Студени тръпки, горещи вълни или гадене',
            'Чувствам силно прегаряне и липса на мотивация за зала',
          ],
        },
    {
      id: 'q_red_flags',
      question: 'Имаш ли някой от тези тревожни признаци днес?',
      whyAsking: 'Проверка за безопасност и спешна оценка',
      options: [
        'Нямам никакви от тези признаци',
        'Задух при нормално ходене или стягане в гърдите',
        'Силен световъртеж, сърцебиене в покой или скованост във врата',
        'Температура ≥ 39°C или рязко влошаване след 5-ия ден',
      ],
    },
  ];

  return {
    initialObservationBg,
    questions,
    source: 'local_fallback',
    modelName: 'Локален резервен режим',
    ...(fallbackNoticeBg ? { fallbackNoticeBg } : {}),
  };
}

/**
 * Normalizes 3 probabilities so they are integers >= 0 summing strictly to 100.
 */
export function normalizeProbabilities(raw: {
  illnessPct: number;
  sleepDebtPct: number;
  overtrainingPct: number;
}): { illnessPct: number; sleepDebtPct: number; overtrainingPct: number } {
  const a = Math.max(0, Number.isFinite(raw.illnessPct) ? raw.illnessPct : 0);
  const b = Math.max(0, Number.isFinite(raw.sleepDebtPct) ? raw.sleepDebtPct : 0);
  const c = Math.max(0, Number.isFinite(raw.overtrainingPct) ? raw.overtrainingPct : 0);
  const sum = a + b + c;
  if (sum <= 0) {
    return { illnessPct: 34, sleepDebtPct: 33, overtrainingPct: 33 };
  }
  const illnessPct = Math.round((a / sum) * 100);
  const sleepDebtPct = Math.round((b / sum) * 100);
  const overtrainingPct = Math.max(0, 100 - illnessPct - sleepDebtPct);
  // Adjust rounding drift if overtrainingPct was clamped
  const finalSum = illnessPct + sleepDebtPct + overtrainingPct;
  if (finalSum !== 100) {
    return {
      illnessPct: Math.max(0, illnessPct - (finalSum - 100)),
      sleepDebtPct,
      overtrainingPct,
    };
  }
  return { illnessPct, sleepDebtPct, overtrainingPct };
}

/**
 * Compact offline triage engine used as a safe fallback when user has no API key
 * or hits Gemini HTTP 429/503. Produces the exact same structured assessment contract.
 */
export function runLocalFallbackTriage(
  vitals: VitalsSnapshot,
  symptoms: string[] = [],
  answers: VitalsQaAnswer[] = [],
  baselines?: VitalsBaselinesReport,
  fallbackNoticeBg?: string,
): FinalVitalsAssessment {
  const symText = `${symptoms.join(' ')} ${vitals.vitalFeelingNote ?? ''}`.toLowerCase();
  const ansText = answers
    .map((a) => `${a.selectedOptions.join(' ')} ${a.customDetail ?? ''}`)
    .join(' ')
    .toLowerCase();
  const combined = `${symText} ${ansText}`;

  let illnessScore = 15;
  let sleepScore = 15;
  let overtrainScore = 10;

  // Biometric signals
  if (isValidNumber(vitals.bodyTempC)) {
    if (vitals.bodyTempC >= 38.0) illnessScore += 55;
    else if (vitals.bodyTempC >= 37.3) illnessScore += 38;
    else if (vitals.bodyTempC >= 37.0) illnessScore += 16;
  }
  if (isValidNumber(vitals.skinTempDeviationC) && vitals.skinTempDeviationC >= 0.6) {
    illnessScore += 18;
  }
  if (isValidNumber(vitals.spo2Percent) && vitals.spo2Percent < 95) {
    illnessScore += 28;
  }
  if (baselines?.respRateDelta !== null && baselines?.respRateDelta !== undefined && baselines.respRateDelta >= 2) {
    illnessScore += 20;
  } else if (isValidNumber(vitals.respiratoryRate) && vitals.respiratoryRate >= 20) {
    illnessScore += 18;
  }
  if (baselines?.rhrDeltaBpm !== null && baselines?.rhrDeltaBpm !== undefined && baselines.rhrDeltaBpm >= 5) {
    illnessScore += 15;
    overtrainScore += 10;
  }
  if (baselines?.hrvDropPercent !== null && baselines?.hrvDropPercent !== undefined && baselines.hrvDropPercent >= 15) {
    illnessScore += 12;
    sleepScore += 12;
    overtrainScore += 12;
  }

  // Sleep signals
  if (isValidNumber(vitals.sleepHours) && vitals.sleepHours < 6.5) {
    sleepScore += 32;
  } else if (isValidNumber(vitals.sleepHours) && vitals.sleepHours < 7.2) {
    sleepScore += 16;
  }
  if (baselines?.sleepDebt3DaysHours !== null && baselines?.sleepDebt3DaysHours !== undefined) {
    if (baselines.sleepDebt3DaysHours >= 3) sleepScore += 28;
    else if (baselines.sleepDebt3DaysHours >= 1.5) sleepScore += 14;
  }

  // Training volume signals
  if ((baselines?.workoutsLast3DaysSets ?? 0) >= 35 || (baselines?.workoutsLast3DaysCount ?? 0) >= 3) {
    overtrainScore += 28;
  } else if ((baselines?.workoutsLast3DaysCount ?? 0) >= 2) {
    overtrainScore += 14;
  }

  // Symptom & Q&A signals
  const hasInfectionSymptoms =
    combined.includes('гърло') ||
    combined.includes('нос') ||
    combined.includes('синус') ||
    combined.includes('кашлиц') ||
    combined.includes('втрисан') ||
    combined.includes('хрема') ||
    combined.includes('стомах') ||
    combined.includes('гадене') ||
    combined.includes('тръпки');

  if (hasInfectionSymptoms) illnessScore += 38;
  if (combined.includes('стави') || combined.includes('разбиване')) illnessScore += 22;
  if (combined.includes('влошава се следобед') || combined.includes('към вечерта')) illnessScore += 18;
  if (combined.includes('подобрява се осезаемо след вода')) {
    sleepScore += 24;
    illnessScore = Math.max(5, illnessScore - 12);
  }
  if (combined.includes('само мускулна треска') || combined.includes('локална мускулна треска')) {
    overtrainScore += 28;
  }
  if (combined.includes('прегаряне')) {
    overtrainScore += 22;
    sleepScore += 10;
  }
  if (combined.includes('силна умора') || combined.includes('тежка глава')) {
    sleepScore += 14;
    illnessScore += 8;
  }

  const probabilities = normalizeProbabilities({
    illnessPct: illnessScore,
    sleepDebtPct: sleepScore,
    overtrainingPct: overtrainScore,
  });

  // Determine classification
  let primaryClassification: VitalsClassification = 'mixed';
  const maxPct = Math.max(
    probabilities.illnessPct,
    probabilities.sleepDebtPct,
    probabilities.overtrainingPct,
  );
  const secondPct = [
    probabilities.illnessPct,
    probabilities.sleepDebtPct,
    probabilities.overtrainingPct,
  ].sort((a, b) => b - a)[1];

  if (maxPct - secondPct <= 10 && maxPct < 52) {
    primaryClassification = 'mixed';
  } else if (probabilities.illnessPct === maxPct) {
    primaryClassification = 'illness';
  } else if (probabilities.sleepDebtPct === maxPct) {
    primaryClassification = 'sleep_debt';
  } else {
    primaryClassification = 'overtraining';
  }

  // Red flags check
  const redFlagWarnings: string[] = [];
  let urgency: 'none' | 'see_doctor_soon' | 'urgent_now' = 'none';

  if (isValidNumber(vitals.bodyTempC) && vitals.bodyTempC >= 39.0) {
    redFlagWarnings.push(`Висока температура (${vitals.bodyTempC.toFixed(1)}°C) — потърси лекарска оценка, особено ако не спада.`);
    urgency = 'see_doctor_soon';
  }
  if (isValidNumber(vitals.spo2Percent) && vitals.spo2Percent < 94) {
    redFlagWarnings.push(`Ниска кислородна сатурация SpO2 (${vitals.spo2Percent}% < 94%) — нужна е спешна медицинска проверка.`);
    urgency = 'urgent_now';
  }
  if (isValidNumber(vitals.bloodPressureSys) && vitals.bloodPressureSys >= 160) {
    redFlagWarnings.push(`Високо кръвно налягане (${vitals.bloodPressureSys}/${vitals.bloodPressureDia ?? '?'} mmHg) — консултирай се с лекар.`);
    if (urgency === 'none') urgency = 'see_doctor_soon';
  }
  if (combined.includes('задух') || combined.includes('стягане в гърдите')) {
    redFlagWarnings.push('Задух или стягане в гърдите — НЕ чакай и НЕ тренирай, потърси спешна медицинска помощ.');
    urgency = 'urgent_now';
  }
  if (combined.includes('скованост във врата') || combined.includes('силен световъртеж')) {
    redFlagWarnings.push('Силен световъртеж, сърцебиене в покой или скованост във врата — нужна е бърза консултация с лекар.');
    if (urgency === 'none') urgency = 'see_doctor_soon';
  }
  if (combined.includes('след 5-ия ден') || combined.includes('4+ дни без ясно подобрение')) {
    redFlagWarnings.push('Симптоми без подобрение след 4–5 дни — прегледай се при личен лекар, за да се изключи усложнение.');
    if (urgency === 'none') urgency = 'see_doctor_soon';
  }

  const belowNeck =
    (isValidNumber(vitals.bodyTempC) && vitals.bodyTempC >= 37.3) ||
    combined.includes('влажна кашлица') ||
    combined.includes('тежест в гърдите') ||
    combined.includes('втрисан') ||
    combined.includes('стави') ||
    combined.includes('стомах');

  let verdictTitleBg = '';
  let whyExplanationBg = '';
  let gymRecommendation: FinalVitalsAssessment['gymRecommendation'];
  let nonMedicationPlan: string[];
  let otcMedicationGuidance: FinalVitalsAssessment['otcMedicationGuidance'];
  let recoveryTimeline: FinalVitalsAssessment['recoveryTimeline'];

  if (primaryClassification === 'illness') {
    verdictTitleBg =
      isValidNumber(vitals.bodyTempC) && vitals.bodyTempC >= 37.3
        ? 'Най-вероятно начало на вирусна инфекция / възпаление'
        : 'Силни сигнали за ранна настинка или вирусно неразположение';
    whyExplanationBg =
      'Комбинацията от оплаквания и биометричните отклонения сочи, че имунната система в момента работи активно. В това състояние тежката тренировка не „изпотява вируса“, а удължава боледуването с 2–4 дни. Приоритетът днес е да дадеш ресурс на имунитета: сън, течности и почивка.';
    gymRecommendation = belowNeck
      ? {
          status: 'full_rest',
          headline: 'Пълна почивка от зала (симптоми под врата или повишена температура)',
          returnCriteria:
            'Върни се към леки тренировки едва след 24–48 часа без температура и когато RHR падне в рамките на +3 уд/мин от 14-дневната ти база.',
        }
      : {
          status: 'walk_only',
          headline: 'Без тежка зала — само спокойна разходка 15–25 мин ако ти понася (Правило на врата)',
          returnCriteria:
            'Качи интензивността чак когато гърлото/хремата стихнат, а RHR и HRV се стабилизират 2 поредни сутрини.',
        };
    nonMedicationPlan = [
      'Сън 8.5–9.5 часа тази нощ — легни си 60–90 минути по-рано без екрани.',
      'Пий 2.5–3.2 л вода + щипка сол/електролити и топли билкови чайове (лайка, мащерка, джинджифил с мед).',
      'Гаргара с топла солена вода (1/2 ч.л. сол в чаша вода) и физиологичен разтвор/спрей за нос 2–3 пъти дневно.',
      'Яж лека, но питателна храна с достатъчно протеин (пилешка/зеленчукова супа, яйца, кисело мляко, плодове) — не гладувай.',
      'Спри кофеина след 12:00 и напълно спри алкохол/никотин, защото влошават съня и съдовия тонус.',
      'Проветрявай стаята и поддържай леко хладна температура за спане (18–20°C).',
    ];
    const otcItems: OtcMedicationItem[] = [];
    if (isValidNumber(vitals.bodyTempC) && vitals.bodyTempC >= 38.0 || combined.includes('главобол') || combined.includes('стави')) {
      otcItems.push({
        symptom: 'Температура (≥38°C) или болки в тялото/главата',
        optionsBg: 'Парацетамол или Ибупрофен (според поносимост и указанията в листовката).',
        cautionBg: 'Не дублирай активни съставки от комбинирани прахчета и не приемай НСПВС на празен стомах.',
      });
    }
    if (combined.includes('гърло')) {
      otcItems.push({
        symptom: 'Болка или драскане в гърлото',
        optionsBg: 'Таблетки за смучене с антисептик/билки или спрей за гърло + солена гаргара.',
        cautionBg: 'Избягвай много горещи напитки, които дразнят лигавицата.',
      });
    }
    if (combined.includes('нос') || combined.includes('синус') || combined.includes('хрема')) {
      otcItems.push({
        symptom: 'Запушен нос / синуси',
        optionsBg: 'Хипертоничен морски спрей; при силно запушване преди сън — кратък курс деконгестант (ксилометазолин).',
        cautionBg: 'Не използвай капки-деконгестанти повече от 3–5 поредни дни заради риск от привикване.',
      });
    }
    if (combined.includes('кашлиц')) {
      otcItems.push({
        symptom: 'Кашлица',
        optionsBg: 'При суха кашлица — успокояващ сироп/пастили с мед и исландски лишей; при влажна — муколитик през деня.',
        cautionBg: 'Не пий муколитик (за отхрачване) непосредствено преди лягане.',
      });
    }
    if (otcItems.length === 0) {
      otcItems.push({
        symptom: 'Обща подкрепа при ранни симптоми',
        optionsBg: 'Витамин C, цинк (кратък курс с храна) и електролити; при нужда от обезболяване — парацетамол по листовка.',
        cautionBg: 'Не приемай антибиотици без лекарска рецепта — при вируси не помагат. Винаги проверявай листовката.',
      });
    }
    otcMedicationGuidance = {
      needed: true,
      summaryNote:
        'Лекарствата без рецепта само облекчават симптомите, докато имунитетът чисти вируса. Никога не започвай антибиотик самоволно и винаги чети листовката.',
      items: otcItems,
    };
    recoveryTimeline = {
      estimatedDaysMin: belowNeck ? 3 : 2,
      estimatedDaysMax: belowNeck ? 6 : 4,
      summaryBg: belowNeck
        ? 'Обичайно острата фаза трае 2–3 дни, а пълното възстановяване на силите и HRV отнема 3–6 дни.'
        : 'При навременна почивка леката настинка обикновено отшумява за 2–4 дни.',
      dayByDay: [
        { dayLabel: 'Ден 1–2', expectedBg: 'Пик на умората/симптомите — фокус върху сън, течности и мерене на температурата сутрин и вечер.' },
        { dayLabel: 'Ден 3–4', expectedBg: 'Температурата и RHR започват да падат, главата се избистря. Допустима е лека разходка.' },
        { dayLabel: 'Ден 5–6', expectedBg: 'Връщане към тренировка на 70–80% обем, ако си 24–48ч без температура и HRV се възстановява.' },
      ],
    };
  } else if (primaryClassification === 'sleep_debt') {
    verdictTitleBg = 'Най-вероятно натрупано недоспиване и/или дехидратация';
    whyExplanationBg =
      'Липсват ясни данни за остра инфекция, а картината пасва много по-точно на сънен дълг и преуморена нервна система. Една добра нощ + хидратация и електролити обикновено обръщат това състояние рязко за 24–48 часа.';
    gymRecommendation = {
      status: 'train_light',
      headline: 'Лека/техническа тренировка (65–75% тежести, без отказ) или активна разходка',
      returnCriteria:
        'Върни се към тежки базови серии след 1–2 нощи с ≥7.5–8 часа сън и сутрешно усещане за свежест.',
    };
    nonMedicationPlan = [
      'Приоритет №1: легни си 60–90 минути по-рано днес и си осигури 8–9 часа непрекъснат сън.',
      'Изпий 500–750 мл вода с щипка сол/електролити веднага — дехидратацията имитира „разболяване“ и качва пулса.',
      'Спри кофеина напълно след 13:00 ч., за да не разбиеш дълбокия сън довечера.',
      'Ако имаш възможност, направи кратка дрямка 20 минути до 15:00 ч. (не по-късно и не по-дълга).',
      'Яж стабилни комплексни въглехидрати и протеин на вечеря 2–3 часа преди сън (помага за серотонин/мелатонин).',
      '15–20 минути дневна светлина и разходка на открито за ресет на циркадния ритъм.',
    ];
    otcMedicationGuidance = {
      needed: false,
      summaryNote:
        'Не ти трябват лекарства за настинка или обезболяващи — проблемът е възстановителен, не инфекциозен. Магнезий бисглицинат вечер и електролити са напълно достатъчни.',
      items: [],
    };
    recoveryTimeline = {
      estimatedDaysMin: 1,
      estimatedDaysMax: 2,
      summaryBg: 'При 1–2 стабилни нощи и добра хидратация ще си обратно във форма след 24–48 часа.',
      dayByDay: [
        { dayLabel: 'Днес', expectedBg: 'Хидратация, ранна вечеря, без късен кофеин и без тренировка до отказ.' },
        { dayLabel: 'Утре (Ден 2)', expectedBg: 'HRV и енергията скачат обратно нагоре; ако няма нови симптоми — обратно в нормален ритъм.' },
      ],
    };
  } else if (primaryClassification === 'overtraining') {
    verdictTitleBg = 'Признаци на претренираност / натрупана ЦНС умора';
    whyExplanationBg =
      'Тренировъчният обем в последните дни в комбинация със спада в HRV/свежестта и локалната тежест в тялото показва, че нервната система и мускулите изостават с възстановяването. Още една тежка сесия само ще закопае прогреса и ще отвори врата за истински вирус.';
    gymRecommendation = {
      status: 'walk_only',
      headline: '1–2 дни делууд / само разходка, мобилност и разтягане',
      returnCriteria:
        'Обратно към тежки тежести, когато HRV се върне в зелената зона и сутрешният RHR спадне до личната ти база.',
    };
    nonMedicationPlan = [
      'Вземи 1–2 пълни почивни дни от тежести — замени залата с 30–40 мин спокойна разходка.',
      'Увеличи въглехидратите днес (+50–80 г) и дръж протеина на 1.8–2.2 г/кг за попълване на гликогена.',
      'Добави електролити (натрий, калий, магнезий) и минимум 3 литра вода.',
      'Осигури 8–9 часа сън; топъл душ или контрастен душ вечер за успокояване на нервната система.',
      'Изключи стимуланти/pre-workout през следващите 48 часа.',
    ];
    otcMedicationGuidance = {
      needed: false,
      summaryNote:
        'Не прикривай претренираността с обезболяващи — те пречат на мускулната адаптация. Почивката, храната и сънят са истинското лекарство.',
      items: [],
    };
    recoveryTimeline = {
      estimatedDaysMin: 2,
      estimatedDaysMax: 3,
      summaryBg: 'С 2 дни активна почивка и повече въглехидрати/сън нервната система се рестартира за 2–3 дни.',
      dayByDay: [
        { dayLabel: 'Ден 1', expectedBg: 'Пълна почивка от зала, повече храна, вода и ранно лягане.' },
        { dayLabel: 'Ден 2', expectedBg: 'Лека мобилност/разходка; провери сутрешните RHR и HRV.' },
        { dayLabel: 'Ден 3', expectedBg: 'Завръщане с 80–85% от обичайните работни серии, ако си свеж.' },
      ],
    };
  } else {
    verdictTitleBg = 'Смесена картина — вероятна комбинация от умора/сънен дълг и ранен стрес';
    whyExplanationBg =
      'Сигналите са гранични и може да става дума за натрупано недоспиване, тренировъчно натоварване или съвсем начален стадий на вирус. Най-умният ход днес е да намалиш натоварването и да проследиш температурата и пулса през следващите 24 часа.';
    gymRecommendation = {
      status: 'walk_only',
      headline: 'Днес пропусни тежката зала — направи само лека разходка и виж как си утре сутрин',
      returnCriteria:
        'Ако утре нямаш температура/гърло и RHR + HRV се подобряват — тренирай нормално; ако се появят симптоми — мини на режим възстановяване.',
    };
    nonMedicationPlan = [
      'Измери температурата отново довечера и утре сутрин, за да хванеш тренда навреме.',
      'Пий 2.5–3 л вода с електролити и топъл билков чай.',
      'Легни си 1 час по-рано днес и ограничи екраните вечер.',
      'Яж пълноценна, лесносмилаема храна с достатъчно протеин и зеленчуци.',
      'Ограничи кофеина следобед и спри алкохола/никотина днес.',
    ];
    otcMedicationGuidance = {
      needed: false,
      summaryNote:
        'На този етап изчакай с лекарствата — ако се развият ясни симптоми (болка в гърлото, хрема или температура ≥38°C), добави симптоматична OTC грижа след справка с листовката.',
      items: [],
    };
    recoveryTimeline = {
      estimatedDaysMin: 1,
      estimatedDaysMax: 3,
      summaryBg: 'Следващите 24 часа ще покажат дали се разминава за 1–2 дни или преминава в кратка настинка (3 дни).',
      dayByDay: [
        { dayLabel: 'Днес (24ч тест)', expectedBg: 'Щадящ режим, хидратация и 8.5ч сън.' },
        { dayLabel: 'Утре сутрин', expectedBg: 'Повторна проверка на RHR, HRV и температура — ясен сигнал за зала или почивка.' },
      ],
    };
  }

  return {
    primaryClassification,
    probabilities,
    verdictTitleBg,
    whyExplanationBg,
    redFlags: {
      triggered: redFlagWarnings.length > 0,
      urgency,
      warnings: redFlagWarnings,
    },
    nonMedicationPlan,
    gymRecommendation,
    otcMedicationGuidance,
    recoveryTimeline,
    suggestedFollowUpPrompts: [
      'Мога ли утре да направя лека тренировка или по-добре да изчакам?',
      'Какво точно да ям и пия днес, за да се възстановя най-бързо?',
      'Как да разбера утре сутрин дали вече съм здрав?',
    ],
    source: 'local_fallback',
    modelName: 'Локален резервен режим',
    ...(fallbackNoticeBg ? { fallbackNoticeBg } : {}),
  };
}

/**
 * Sanitizes persisted illnessEpisodes from database.json or backup imports.
 */
export function sanitizeIllnessEpisodes(raw: unknown): IllnessEpisode[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const validStatuses = new Set<IllnessEpisodeStatus>(['active', 'recovering', 'resolved']);
  const validClasses = new Set<VitalsClassification>(['illness', 'sleep_debt', 'overtraining', 'mixed']);

  const cleaned: IllnessEpisode[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Partial<IllnessEpisode>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : '';
    const startDate = isValidYmd(obj.startDate) ? obj.startDate.trim() : '';
    if (!id || !startDate || seenIds.has(id)) continue;
    seenIds.add(id);

    const endDate = isValidYmd(obj.endDate) ? obj.endDate.trim() : undefined;
    const status: IllnessEpisodeStatus = validStatuses.has(obj.status as IllnessEpisodeStatus)
      ? (obj.status as IllnessEpisodeStatus)
      : 'active';
    const primaryClassification: VitalsClassification = validClasses.has(
      obj.primaryClassification as VitalsClassification,
    )
      ? (obj.primaryClassification as VitalsClassification)
      : 'mixed';
    const peakTempC =
      isValidNumber(obj.peakTempC) && obj.peakTempC >= 34 && obj.peakTempC <= 43
        ? roundTo(obj.peakTempC, 1)
        : undefined;
    const summary =
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim().slice(0, 400)
        : undefined;
    const symptoms = Array.isArray(obj.symptoms)
      ? Array.from(
          new Set(
            obj.symptoms
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 80)),
          ),
        ).slice(0, 20)
      : [];

    const dailyCheckins: IllnessDailyCheckin[] = [];
    if (Array.isArray(obj.dailyCheckins)) {
      for (const ci of obj.dailyCheckins) {
        if (!ci || typeof ci !== 'object') continue;
        const cObj = ci as Partial<IllnessDailyCheckin>;
        if (!isValidYmd(cObj.date)) continue;
        const sev = isValidNumber(cObj.severity1to10)
          ? Math.max(1, Math.min(10, Math.round(cObj.severity1to10)))
          : 5;
        const tempC =
          isValidNumber(cObj.tempC) && cObj.tempC >= 34 && cObj.tempC <= 43
            ? roundTo(cObj.tempC, 1)
            : undefined;
        const rhr =
          isValidNumber(cObj.rhr) && cObj.rhr >= 30 && cObj.rhr <= 220
            ? Math.round(cObj.rhr)
            : undefined;
        const hrv =
          isValidNumber(cObj.hrv) && cObj.hrv >= 5 && cObj.hrv <= 300
            ? Math.round(cObj.hrv)
            : undefined;
        const note =
          typeof cObj.note === 'string' && cObj.note.trim()
            ? cObj.note.trim().slice(0, 280)
            : undefined;
        dailyCheckins.push({
          date: cObj.date.trim(),
          severity1to10: sev,
          ...(tempC !== undefined ? { tempC } : {}),
          ...(rhr !== undefined ? { rhr } : {}),
          ...(hrv !== undefined ? { hrv } : {}),
          ...(note !== undefined ? { note } : {}),
        });
      }
    }

    const estimatedRecoveryDays = isValidNumber(obj.estimatedRecoveryDays)
      ? Math.max(1, Math.min(30, Math.round(obj.estimatedRecoveryDays)))
      : 3;

    cleaned.push({
      id,
      startDate,
      ...(endDate !== undefined ? { endDate } : {}),
      status,
      primaryClassification,
      ...(peakTempC !== undefined ? { peakTempC } : {}),
      ...(summary !== undefined ? { summary } : {}),
      symptoms,
      dailyCheckins: dailyCheckins.sort((a, b) => a.date.localeCompare(b.date)),
      estimatedRecoveryDays,
    });
  }

  return cleaned.length > 0
    ? cleaned.sort((a, b) => b.startDate.localeCompare(a.startDate))
    : undefined;
}

/**
 * Formats a compact, complete Bulgarian Vitals + Q&A + Assessment packet for
 * 1-click copy & open in external Gemini Pro (0 API cost).
 */
export function buildVitalsExternalGeminiPacket(params: {
  vitals: VitalsSnapshot;
  baselines: VitalsBaselinesReport;
  symptoms: string[];
  freeNote: string;
  qaAnswers: VitalsQaAnswer[];
  assessment?: FinalVitalsAssessment | null;
  painInjuries?: PainInjuryEntry[];
}): string {
  const { vitals, baselines, symptoms, freeNote, qaAnswers, assessment, painInjuries } = params;
  const lines: string[] = [
    '🩺 ПЪЛЕН VITALS ПРЕГЛЕД — „Болен ли съм или недоспал?“',
    `Дата: ${vitals.date}`,
    '',
    '1) ТЕКУЩИ VITALS И 14-ДНЕВНИ ОТКЛОНЕНИЯ:',
    `- RHR: ${vitals.restingHr ?? 'няма'} bpm (14д база: ${baselines.rhr.avg14d ?? 'няма'}, делта: ${baselines.rhrDeltaBpm !== null ? `${baselines.rhrDeltaBpm > 0 ? '+' : ''}${baselines.rhrDeltaBpm}` : 'няма'})`,
    `- HRV: ${vitals.hrv ?? 'няма'} ms (14д база: ${baselines.hrv.avg14d ?? 'няма'}, спад: ${baselines.hrvDropPercent !== null ? `${baselines.hrvDropPercent}%` : 'няма'})`,
    `- Сън: ${vitals.sleepHours ?? 'няма'} ч (14д база: ${baselines.sleepHours.avg14d ?? 'няма'} ч, 3д сънен дълг: ${baselines.sleepDebt3DaysHours ?? 'няма'} ч)`,
    `- Температура: ${vitals.bodyTempC ?? 'няма'} °C (отклонение: ${baselines.tempDelta !== null ? `${baselines.tempDelta > 0 ? '+' : ''}${baselines.tempDelta}°C` : 'няма'})`,
    `- SpO2: ${vitals.spo2Percent ?? 'няма'} %`,
    `- Дишане: ${vitals.respiratoryRate ?? 'няма'} /мин (14д база: ${baselines.respiratoryRate.avg14d ?? 'няма'})`,
    `- Кръвно: ${vitals.bloodPressureSys && vitals.bloodPressureDia ? `${vitals.bloodPressureSys}/${vitals.bloodPressureDia} mmHg` : 'няма'}`,
    `- Тренировки последни 3 дни: ${baselines.workoutsLast3DaysCount} (${baselines.workoutsLast3DaysSets} серии)`,
  ];

  const injuryCtx = formatActiveInjuriesContext(painInjuries ?? []);
  if (injuryCtx) {
    lines.push(`- ${injuryCtx}`);
  }

  if (symptoms.length > 0) {
    lines.push('', `2) СИМПТОМИ: ${symptoms.join(', ')}`);
  }
  if (freeNote.trim()) {
    lines.push(`Бележка: ${freeNote.trim()}`);
  }
  if (qaAnswers.length > 0) {
    lines.push('', '3) ОТГОВОРИ НА ДОУТОЧНЯВАЩИТЕ ВЪПРОСИ:');
    for (const qa of qaAnswers) {
      const answerStr = [
        ...qa.selectedOptions,
        ...(qa.customDetail?.trim() ? [`Детайл: ${qa.customDetail.trim()}`] : []),
      ].join(' | ');
      lines.push(`- ${qa.question} -> ${answerStr || 'без отговор'}`);
    }
  }
  if (assessment) {
    lines.push(
      '',
      '4) ПРЕДВАРИТЕЛНА ОЦЕНКА ОТ ПРИЛОЖЕНИЕТО:',
      `- Заключение: ${assessment.verdictTitleBg}`,
      `- Вероятности: Болест ${assessment.probabilities.illnessPct}% | Недоспиване ${assessment.probabilities.sleepDebtPct}% | Претренираност ${assessment.probabilities.overtrainingPct}%`,
      `- Зала: ${assessment.gymRecommendation.headline}`,
      `- Прогноза: ${assessment.recoveryTimeline.estimatedDaysMin}–${assessment.recoveryTimeline.estimatedDaysMax} дни`,
    );
  }
  lines.push(
    '',
    'Моля, дай ми второ мнение на естествен български: 1) Болест, недоспиване или претренираност е най-вероятно? 2) Какво да правя днес без лекарства и дали да тренирам? 3) Кои OTC лекарства биха помогнали (без рецептурни/антибиотици) и за какви червени флагове да внимавам?',
  );
  return lines.join('\n');
}
