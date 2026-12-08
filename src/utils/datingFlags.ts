import type { DatingProfileFlagsTracker } from '../types/fitness';

export const PRESET_GREEN_FLAGS: readonly string[] = [
  'Спазва уговорки',
  'Влага инициатива',
  'Спокойна комуникация',
  'Уважение към времето ми',
];

export const PRESET_RED_FLAGS: readonly string[] = [
  'Отменя в последния момент',
  'Топло-студено / игрички',
  'Постоянна драма',
  'Търси само внимание',
];

export type ReliabilityTier = 'none' | 'high' | 'mixed' | 'risk';

export interface ReliabilitySummary {
  score: number | null;
  tier: ReliabilityTier;
  label: string;
  shortLabel: string;
  greenCount: number;
  redCount: number;
  totalCount: number;
}

export function sanitizeFlagList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 120);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= 40) break;
  }
  return cleaned;
}

export function sanitizeFlagsTracker(
  raw: unknown,
): DatingProfileFlagsTracker | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const greenFlags = sanitizeFlagList(obj.greenFlags);
  const redFlags = sanitizeFlagList(obj.redFlags);
  if (greenFlags.length === 0 && redFlags.length === 0) return undefined;
  return { greenFlags, redFlags };
}

export function normalizeFlagsTracker(
  tracker?: DatingProfileFlagsTracker,
): DatingProfileFlagsTracker {
  return {
    greenFlags: sanitizeFlagList(tracker?.greenFlags),
    redFlags: sanitizeFlagList(tracker?.redFlags),
  };
}

export function toggleFlagInTracker(
  tracker: DatingProfileFlagsTracker | undefined,
  kind: 'green' | 'red',
  flagText: string,
): DatingProfileFlagsTracker | undefined {
  const clean = flagText.trim().slice(0, 120);
  const current = normalizeFlagsTracker(tracker);
  if (!clean) {
    return current.greenFlags.length === 0 && current.redFlags.length === 0
      ? undefined
      : current;
  }

  const targetKey = clean.toLowerCase();
  const list = kind === 'green' ? current.greenFlags : current.redFlags;
  const exists = list.some((item) => item.toLowerCase() === targetKey);
  const nextList = exists
    ? list.filter((item) => item.toLowerCase() !== targetKey)
    : [...list, clean].slice(0, 40);

  const nextTracker: DatingProfileFlagsTracker =
    kind === 'green'
      ? { greenFlags: nextList, redFlags: current.redFlags }
      : { greenFlags: current.greenFlags, redFlags: nextList };

  return nextTracker.greenFlags.length === 0 && nextTracker.redFlags.length === 0
    ? undefined
    : nextTracker;
}

export function addCustomFlagToTracker(
  tracker: DatingProfileFlagsTracker | undefined,
  kind: 'green' | 'red',
  flagText: string,
): DatingProfileFlagsTracker | undefined {
  const clean = flagText.trim().slice(0, 120);
  const current = normalizeFlagsTracker(tracker);
  if (!clean) {
    return current.greenFlags.length === 0 && current.redFlags.length === 0
      ? undefined
      : current;
  }

  const targetKey = clean.toLowerCase();
  const list = kind === 'green' ? current.greenFlags : current.redFlags;
  if (list.some((item) => item.toLowerCase() === targetKey)) {
    return current;
  }

  const nextList = [...list, clean].slice(0, 40);
  return kind === 'green'
    ? { greenFlags: nextList, redFlags: current.redFlags }
    : { greenFlags: current.greenFlags, redFlags: nextList };
}

/**
 * Computes a 0–100% reliability index from green and red flags.
 * Red flags weigh slightly heavier (1.3x) because recurring drama/flakiness
 * has an asymmetric impact on peace of mind and trust.
 */
export function computeReliabilityIndex(
  tracker?: DatingProfileFlagsTracker,
): ReliabilitySummary {
  const greenCount = tracker?.greenFlags?.length ?? 0;
  const redCount = tracker?.redFlags?.length ?? 0;
  const totalCount = greenCount + redCount;

  if (totalCount === 0) {
    return {
      score: null,
      tier: 'none',
      label: 'Няма отбелязани сигнали',
      shortLabel: 'Без сигнали',
      greenCount: 0,
      redCount: 0,
      totalCount: 0,
    };
  }

  let score: number;
  if (redCount === 0 && greenCount >= 4) {
    score = 100;
  } else if (greenCount === 0 && redCount >= 4) {
    score = 0;
  } else {
    const raw = ((greenCount + 0.35) / (greenCount + redCount * 1.3 + 0.7)) * 100;
    score = Math.max(0, Math.min(100, Math.round(raw)));
  }

  if (score >= 70) {
    return {
      score,
      tier: 'high',
      label: 'Висока надеждност',
      shortLabel: 'Висока надеждност',
      greenCount,
      redCount,
      totalCount,
    };
  }

  if (score >= 40) {
    return {
      score,
      tier: 'mixed',
      label: 'Смесени сигнали',
      shortLabel: 'Смесени сигнали',
      greenCount,
      redCount,
      totalCount,
    };
  }

  return {
    score,
    tier: 'risk',
    label: 'Внимание: висок риск от драма',
    shortLabel: 'Висок риск от драма',
    greenCount,
    redCount,
    totalCount,
  };
}
