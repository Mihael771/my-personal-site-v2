import type {
  DailyBiometricLog,
  EnergyRoiStatus,
  MainFocusPillar,
  PersonalCodexCategory,
  PersonalCodexRule,
} from '../types/fitness';

export interface FocusPillarMeta {
  id: MainFocusPillar;
  label: string;
  shortLabel: string;
}

export const FOCUS_PILLAR_LIST: readonly FocusPillarMeta[] = [
  { id: 'training', label: 'Тренировки & Тяло', shortLabel: 'Тренировки' },
  { id: 'study_projects', label: 'Учене & Проекти', shortLabel: 'Учене / Проекти' },
  { id: 'social_dating', label: 'Социално & Срещи', shortLabel: 'Социално / Срещи' },
  { id: 'errands_work', label: 'Задачи & Работа', shortLabel: 'Задачи / Работа' },
];

export interface EnergyRoiMeta {
  id: EnergyRoiStatus;
  label: string;
}

export const ENERGY_ROI_LIST: readonly EnergyRoiMeta[] = [
  { id: 'charged', label: 'Зареди ме' },
  { id: 'neutral', label: 'Неутрален' },
  { id: 'drained', label: 'Изцеди ме' },
];

export const CODEX_CATEGORY_LABELS: Record<PersonalCodexCategory, string> = {
  training: 'Тренировки',
  dating: 'Срещи & Отношения',
  sleep_mindset: 'Сън & Ум',
};

export const CODEX_CATEGORY_LIST: readonly PersonalCodexCategory[] = [
  'training',
  'dating',
  'sleep_mindset',
];

export const DEFAULT_PERSONAL_CODEX_RULES: readonly PersonalCodexRule[] = [
  {
    id: 'codex_default_sleep',
    rule: 'Без екрани, спорове и тежки разговори след 22:30 ч.',
    category: 'sleep_mindset',
    active: true,
  },
  {
    id: 'codex_default_training',
    rule: 'Не пропускам 2 поредни планирани тренировки без обективна причина.',
    category: 'training',
    active: true,
  },
  {
    id: 'codex_default_dating',
    rule: 'Без импулсивни съобщения и без да гоня при липса на взаимност.',
    category: 'dating',
    active: true,
  },
  {
    id: 'codex_default_focus',
    rule: 'Първо вода, движение и ключова задача, преди социални мрежи.',
    category: 'sleep_mindset',
    active: true,
  },
];

export function sanitizePersonalCodex(
  raw: unknown,
): PersonalCodexRule[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: PersonalCodexRule[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
    const rule = typeof obj.rule === 'string' ? obj.rule.trim().slice(0, 220) : '';
    const category: PersonalCodexCategory | null =
      obj.category === 'training' ||
      obj.category === 'dating' ||
      obj.category === 'sleep_mindset'
        ? obj.category
        : null;
    if (!id || !rule || !category || seenIds.has(id)) continue;
    seenIds.add(id);

    cleaned.push({
      id,
      rule,
      category,
      active: typeof obj.active === 'boolean' ? obj.active : true,
    });
    if (cleaned.length >= 40) break;
  }

  return cleaned.length > 0 ? cleaned : undefined;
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

export interface PillarEnergyStats {
  pillar: MainFocusPillar;
  label: string;
  shortLabel: string;
  totalDays: number;
  ratedDays: number;
  chargedDays: number;
  neutralDays: number;
  drainedDays: number;
  chargedPct: number | null;
  neutralPct: number | null;
  drainedPct: number | null;
  nextMorningAvgHrv: number | null;
  nextMorningHrvSamples: number;
}

export interface EnergyRoiReport {
  rows: PillarEnergyStats[];
  totalTaggedDays: number;
  totalRatedDays: number;
  overallChargedPct: number | null;
  overallDrainedPct: number | null;
  topChargingPillar: PillarEnergyStats | null;
  topDrainingPillar: PillarEnergyStats | null;
}

export function computeEnergyRoiReport(
  dailyLogs: DailyBiometricLog[],
): EnergyRoiReport {
  const logByDate = new Map<string, DailyBiometricLog>();
  for (const log of dailyLogs) {
    logByDate.set(log.date, log);
  }

  const rows: PillarEnergyStats[] = FOCUS_PILLAR_LIST.map((meta) => {
    const matched = dailyLogs.filter((l) => l.mainFocusPillar === meta.id);
    let chargedDays = 0;
    let neutralDays = 0;
    let drainedDays = 0;
    const nextHrvValues: number[] = [];

    for (const log of matched) {
      if (log.energyRoi === 'charged') chargedDays += 1;
      else if (log.energyRoi === 'neutral') neutralDays += 1;
      else if (log.energyRoi === 'drained') drainedDays += 1;

      const nextDateKey = shiftYmd(log.date, 1);
      const nextLog = logByDate.get(nextDateKey);
      if (
        nextLog?.hrv !== undefined &&
        Number.isFinite(nextLog.hrv) &&
        nextLog.hrv > 0
      ) {
        nextHrvValues.push(nextLog.hrv);
      }
    }

    const ratedDays = chargedDays + neutralDays + drainedDays;
    const chargedPct =
      ratedDays > 0 ? Math.round((chargedDays / ratedDays) * 100) : null;
    const drainedPct =
      ratedDays > 0 ? Math.round((drainedDays / ratedDays) * 100) : null;
    const neutralPct =
      ratedDays > 0 && chargedPct !== null && drainedPct !== null
        ? Math.max(0, 100 - chargedPct - drainedPct)
        : null;

    const nextMorningAvgHrv =
      nextHrvValues.length > 0
        ? Math.round(
            (nextHrvValues.reduce((sum, v) => sum + v, 0) /
              nextHrvValues.length) *
              10,
          ) / 10
        : null;

    return {
      pillar: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      totalDays: matched.length,
      ratedDays,
      chargedDays,
      neutralDays,
      drainedDays,
      chargedPct,
      neutralPct,
      drainedPct,
      nextMorningAvgHrv,
      nextMorningHrvSamples: nextHrvValues.length,
    };
  });

  const totalTaggedDays = rows.reduce((s, r) => s + r.totalDays, 0);
  const totalRatedDays = rows.reduce((s, r) => s + r.ratedDays, 0);
  const totalCharged = rows.reduce((s, r) => s + r.chargedDays, 0);
  const totalDrained = rows.reduce((s, r) => s + r.drainedDays, 0);

  const ratedRows = rows.filter((r) => r.ratedDays > 0);
  const topChargingPillar =
    ratedRows.length > 0
      ? [...ratedRows].sort(
          (a, b) =>
            (b.chargedPct ?? -1) - (a.chargedPct ?? -1) ||
            b.chargedDays - a.chargedDays,
        )[0]
      : null;

  const drainingRows = ratedRows.filter((r) => r.drainedDays > 0);
  const topDrainingPillar =
    drainingRows.length > 0
      ? [...drainingRows].sort(
          (a, b) =>
            (b.drainedPct ?? -1) - (a.drainedPct ?? -1) ||
            b.drainedDays - a.drainedDays,
        )[0]
      : null;

  return {
    rows,
    totalTaggedDays,
    totalRatedDays,
    overallChargedPct:
      totalRatedDays > 0
        ? Math.round((totalCharged / totalRatedDays) * 100)
        : null,
    overallDrainedPct:
      totalRatedDays > 0
        ? Math.round((totalDrained / totalRatedDays) * 100)
        : null,
    topChargingPillar:
      topChargingPillar && (topChargingPillar.chargedDays > 0)
        ? topChargingPillar
        : null,
    topDrainingPillar,
  };
}

export interface CodexGroupMetrics {
  daysCount: number;
  avgSleepHours: number | null;
  sleepSamples: number;
  avgHrv: number | null;
  hrvSamples: number;
  successfulDaysCount: number;
  successfulDaysPct: number | null;
}

export interface PersonalCodexComparisonStats {
  followed: CodexGroupMetrics;
  broken: CodexGroupMetrics;
  totalTrackedDays: number;
  adherencePct: number | null;
  sleepDeltaHours: number | null;
  hrvDeltaMs: number | null;
  successDeltaPct: number | null;
}

/**
 * Determines whether a logged day counts as a successful day based on
 * Energy ROI, sleep recovery, or completed daily habits.
 */
export function isSuccessfulCodexDay(log: DailyBiometricLog): boolean {
  if (log.emergencyResetActive) return false;
  if (log.energyRoi === 'charged') return true;
  if (log.energyRoi === 'drained') return false;
  if (log.sleepQuality !== undefined && log.sleepQuality >= 4) return true;
  if (
    log.sleepHours !== undefined &&
    log.sleepHours >= 7 &&
    (log.completedHabits?.length ?? 0) >= 2
  ) {
    return true;
  }
  return (log.completedHabits?.length ?? 0) >= 3;
}

function summarizeCodexGroup(logs: DailyBiometricLog[]): CodexGroupMetrics {
  const sleepVals: number[] = [];
  const hrvVals: number[] = [];
  let successfulDaysCount = 0;

  for (const log of logs) {
    if (
      log.sleepHours !== undefined &&
      Number.isFinite(log.sleepHours) &&
      log.sleepHours > 0
    ) {
      sleepVals.push(log.sleepHours);
    }
    if (log.hrv !== undefined && Number.isFinite(log.hrv) && log.hrv > 0) {
      hrvVals.push(log.hrv);
    }
    if (isSuccessfulCodexDay(log)) {
      successfulDaysCount += 1;
    }
  }

  return {
    daysCount: logs.length,
    avgSleepHours:
      sleepVals.length > 0
        ? Math.round(
            (sleepVals.reduce((s, v) => s + v, 0) / sleepVals.length) * 10,
          ) / 10
        : null,
    sleepSamples: sleepVals.length,
    avgHrv:
      hrvVals.length > 0
        ? Math.round((hrvVals.reduce((s, v) => s + v, 0) / hrvVals.length) * 10) /
          10
        : null,
    hrvSamples: hrvVals.length,
    successfulDaysCount,
    successfulDaysPct:
      logs.length > 0
        ? Math.round((successfulDaysCount / logs.length) * 100)
        : null,
  };
}

export function computePersonalCodexStats(
  dailyLogs: DailyBiometricLog[],
): PersonalCodexComparisonStats {
  const followedLogs = dailyLogs.filter((l) => l.codexFollowed === true);
  const brokenLogs = dailyLogs.filter((l) => l.codexFollowed === false);

  const followed = summarizeCodexGroup(followedLogs);
  const broken = summarizeCodexGroup(brokenLogs);
  const totalTrackedDays = followed.daysCount + broken.daysCount;

  return {
    followed,
    broken,
    totalTrackedDays,
    adherencePct:
      totalTrackedDays > 0
        ? Math.round((followed.daysCount / totalTrackedDays) * 100)
        : null,
    sleepDeltaHours:
      followed.avgSleepHours !== null && broken.avgSleepHours !== null
        ? Math.round((followed.avgSleepHours - broken.avgSleepHours) * 10) / 10
        : null,
    hrvDeltaMs:
      followed.avgHrv !== null && broken.avgHrv !== null
        ? Math.round((followed.avgHrv - broken.avgHrv) * 10) / 10
        : null,
    successDeltaPct:
      followed.successfulDaysPct !== null && broken.successfulDaysPct !== null
        ? followed.successfulDaysPct - broken.successfulDaysPct
        : null,
  };
}
