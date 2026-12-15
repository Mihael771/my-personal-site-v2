import type { UiAdaptationState, UiModuleUsageStat } from '../types/fitness';

export const UI_ADAPTATION_CACHE_KEY = 'fizioprogres_ui_adaptation_cache_v1';
export const UI_ADAPTATION_SYNC_INTERVAL_MS = 45_000;
export const MAX_FIND_TIME_MS = 60_000;
export const MIN_FIND_TIME_MS = 120;
export const DECAY_START_DAYS = 14;
export const DECAY_HALF_SCALE_DAYS = 21;
export const DECAY_FLOOR_MULTIPLIER = 0.25;

export const DEFAULT_UI_ADAPTATION: UiAdaptationState = {
  enabled: true,
  lockedLayout: false,
  stats: {},
};

function clampNonNegativeInt(value: unknown, max = 1_000_000): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(max, Math.round(num));
}

function clampNonNegativeNumber(value: unknown, max = 1e11): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(max, Math.round(num * 10) / 10);
}

function sanitizeIsoDate(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const ts = Date.parse(trimmed);
  if (!Number.isFinite(ts)) return fallback;
  return new Date(ts).toISOString();
}

export function sanitizeUiModuleUsageStat(raw: unknown): UiModuleUsageStat | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const clicks = clampNonNegativeInt(obj.clicks);
  const searchHits = clampNonNegativeInt(obj.searchHits);
  const totalFindTimeMs = clampNonNegativeInt(obj.totalFindTimeMs, 1e11);
  const findSamples = clampNonNegativeInt(obj.findSamples);
  const dwellSeconds = clampNonNegativeNumber(obj.dwellSeconds, 1e9);

  if (
    clicks === 0 &&
    searchHits === 0 &&
    totalFindTimeMs === 0 &&
    findSamples === 0 &&
    dwellSeconds === 0
  ) {
    return null;
  }

  return {
    clicks,
    searchHits,
    totalFindTimeMs,
    findSamples,
    dwellSeconds,
    lastUsedAt: sanitizeIsoDate(obj.lastUsedAt, new Date(0).toISOString()),
  };
}

export function sanitizeUiAdaptation(raw: unknown): UiAdaptationState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;

  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const lockedLayout = typeof obj.lockedLayout === 'boolean' ? obj.lockedLayout : false;

  const stats: Record<string, UiModuleUsageStat> = {};
  if (obj.stats && typeof obj.stats === 'object') {
    for (const [moduleId, entry] of Object.entries(obj.stats as Record<string, unknown>)) {
      const cleanId = moduleId.trim();
      if (!cleanId || cleanId.length > 100) continue;
      const sanitized = sanitizeUiModuleUsageStat(entry);
      if (sanitized) {
        stats[cleanId] = sanitized;
      }
    }
  }

  let lockedOrder: string[] | undefined;
  if (Array.isArray(obj.lockedOrder)) {
    const seen = new Set<string>();
    const cleanOrder: string[] = [];
    for (const item of obj.lockedOrder) {
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      cleanOrder.push(id);
    }
    if (cleanOrder.length > 0) {
      lockedOrder = cleanOrder;
    }
  }

  const resetAt =
    typeof obj.resetAt === 'string' && Number.isFinite(Date.parse(obj.resetAt))
      ? new Date(Date.parse(obj.resetAt)).toISOString()
      : undefined;

  return {
    enabled,
    lockedLayout,
    ...(lockedOrder ? { lockedOrder } : {}),
    ...(resetAt ? { resetAt } : {}),
    stats,
  };
}

export function getAverageFindTimeSec(stat?: UiModuleUsageStat | null): number {
  if (!stat || stat.findSamples <= 0 || stat.totalFindTimeMs <= 0) {
    return 0;
  }
  const avgSec = stat.totalFindTimeMs / stat.findSamples / 1000;
  return Math.round(avgSec * 10) / 10;
}

export function getDaysSinceLastUse(lastUsedAt?: string, nowMs = Date.now()): number {
  if (!lastUsedAt) return 0;
  const ts = Date.parse(lastUsedAt);
  if (!Number.isFinite(ts) || ts <= 0) return 0;
  const diffMs = Math.max(0, nowMs - ts);
  return diffMs / (1000 * 60 * 60 * 24);
}

export function computeDecayMultiplier(lastUsedAt?: string, nowMs = Date.now()): number {
  const daysUnused = getDaysSinceLastUse(lastUsedAt, nowMs);
  if (daysUnused <= DECAY_START_DAYS) {
    return 1;
  }
  const decayed = Math.exp(-(daysUnused - DECAY_START_DAYS) / DECAY_HALF_SCALE_DAYS);
  return Math.max(DECAY_FLOOR_MULTIPLIER, decayed);
}

/**
 * Dynamic Personal Priority Score:
 * base = (clicks * 3) + (searchHits * 5) + (avgFindTimeSec > 5 ? avgFindTimeSec * 1.5 : 0) + (dwellSeconds / 30)
 * Multiplied by smooth decay if module has not been used for > 14 days.
 */
export function computePersonalScore(
  stat?: UiModuleUsageStat | null,
  nowMs = Date.now(),
): number {
  if (!stat) return 0;
  if (stat.clicks <= 0 && stat.searchHits <= 0 && stat.dwellSeconds <= 0) {
    return 0;
  }

  const avgFindTimeSec = getAverageFindTimeSec(stat);
  const searchDifficultyBonus = avgFindTimeSec > 5 ? avgFindTimeSec * 1.5 : 0;
  const rawScore =
    stat.clicks * 3 +
    stat.searchHits * 5 +
    searchDifficultyBonus +
    stat.dwellSeconds / 30;

  const decay = computeDecayMultiplier(stat.lastUsedAt, nowMs);
  return Math.round(rawScore * decay * 10) / 10;
}

export function recordModuleInteraction(
  current: UiAdaptationState,
  params: {
    moduleId: string;
    viaSearch?: boolean;
    findTimeMs?: number | null;
    nowIso?: string;
  },
): UiAdaptationState {
  const moduleId = params.moduleId.trim();
  if (!moduleId) return current;

  const nowIso = params.nowIso ?? new Date().toISOString();
  const prev = current.stats[moduleId];

  const validFindTime =
    typeof params.findTimeMs === 'number' &&
    Number.isFinite(params.findTimeMs) &&
    params.findTimeMs >= MIN_FIND_TIME_MS &&
    params.findTimeMs <= MAX_FIND_TIME_MS
      ? Math.round(params.findTimeMs)
      : null;

  const nextStat: UiModuleUsageStat = {
    clicks: (prev?.clicks ?? 0) + 1,
    searchHits: (prev?.searchHits ?? 0) + (params.viaSearch ? 1 : 0),
    totalFindTimeMs: (prev?.totalFindTimeMs ?? 0) + (validFindTime ?? 0),
    findSamples: (prev?.findSamples ?? 0) + (validFindTime !== null ? 1 : 0),
    dwellSeconds: prev?.dwellSeconds ?? 0,
    lastUsedAt: nowIso,
  };

  return {
    ...current,
    stats: {
      ...current.stats,
      [moduleId]: nextStat,
    },
  };
}

export function recordModuleDwell(
  current: UiAdaptationState,
  moduleId: string,
  deltaSeconds: number,
  nowIso?: string,
): UiAdaptationState {
  const cleanId = moduleId.trim();
  if (!cleanId || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
    return current;
  }
  const clampedDelta = Math.min(60, Math.round(deltaSeconds));
  if (clampedDelta <= 0) return current;

  const prev = current.stats[cleanId];
  const nextStat: UiModuleUsageStat = {
    clicks: prev?.clicks ?? 0,
    searchHits: prev?.searchHits ?? 0,
    totalFindTimeMs: prev?.totalFindTimeMs ?? 0,
    findSamples: prev?.findSamples ?? 0,
    dwellSeconds: (prev?.dwellSeconds ?? 0) + clampedDelta,
    lastUsedAt: nowIso ?? prev?.lastUsedAt ?? new Date().toISOString(),
  };

  return {
    ...current,
    stats: {
      ...current.stats,
      [cleanId]: nextStat,
    },
  };
}

export interface RankedAdaptedModule {
  moduleId: string;
  score: number;
  stat: UiModuleUsageStat;
  avgFindTimeSec: number;
  isDecaying: boolean;
}

export function getTopAdaptedModules(
  stats: Record<string, UiModuleUsageStat>,
  validIds?: ReadonlySet<string>,
  limit = 5,
  nowMs = Date.now(),
): RankedAdaptedModule[] {
  const entries: RankedAdaptedModule[] = [];
  for (const [moduleId, stat] of Object.entries(stats)) {
    if (validIds && !validIds.has(moduleId)) continue;
    const score = computePersonalScore(stat, nowMs);
    if (score <= 0) continue;
    entries.push({
      moduleId,
      score,
      stat,
      avgFindTimeSec: getAverageFindTimeSec(stat),
      isDecaying: getDaysSinceLastUse(stat.lastUsedAt, nowMs) > DECAY_START_DAYS,
    });
  }

  entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.stat.searchHits !== a.stat.searchHits) return b.stat.searchHits - a.stat.searchHits;
    if (b.stat.clicks !== a.stat.clicks) return b.stat.clicks - a.stat.clicks;
    return a.moduleId.localeCompare(b.moduleId);
  });

  return entries.slice(0, limit);
}

export function captureLockedOrder(
  allModuleIds: readonly string[],
  stats: Record<string, UiModuleUsageStat>,
  nowMs = Date.now(),
): string[] {
  return allModuleIds
    .map((id, index) => ({
      id,
      index,
      score: computePersonalScore(stats[id], nowMs),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    })
    .map((item) => item.id);
}

export function sortItemsByUiAdaptation<T>(
  items: readonly T[],
  getId: (item: T) => string,
  adaptation?: UiAdaptationState | null,
  nowMs = Date.now(),
): T[] {
  if (!adaptation || !adaptation.enabled || items.length <= 1) {
    return [...items];
  }

  const indexed = items.map((item, originalIndex) => ({
    item,
    id: getId(item),
    originalIndex,
  }));

  if (adaptation.lockedLayout) {
    const lockedOrder = adaptation.lockedOrder;
    if (!lockedOrder || lockedOrder.length === 0) {
      return [...items];
    }
    const rankMap = new Map<string, number>();
    lockedOrder.forEach((id, idx) => {
      rankMap.set(id, idx);
    });

    indexed.sort((a, b) => {
      const rankA = rankMap.get(a.id);
      const rankB = rankMap.get(b.id);
      if (rankA !== undefined && rankB !== undefined && rankA !== rankB) {
        return rankA - rankB;
      }
      if (rankA !== undefined && rankB === undefined) return -1;
      if (rankA === undefined && rankB !== undefined) return 1;
      return a.originalIndex - b.originalIndex;
    });

    return indexed.map((entry) => entry.item);
  }

  indexed.sort((a, b) => {
    const scoreA = computePersonalScore(adaptation.stats[a.id], nowMs);
    const scoreB = computePersonalScore(adaptation.stats[b.id], nowMs);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.originalIndex - b.originalIndex;
  });

  return indexed.map((entry) => entry.item);
}

export function loadCachedUiAdaptation(): UiAdaptationState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(UI_ADAPTATION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizeUiAdaptation(parsed) ?? null;
  } catch {
    return null;
  }
}

export function saveCachedUiAdaptation(state: UiAdaptationState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(UI_ADAPTATION_CACHE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function clearCachedUiAdaptation(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(UI_ADAPTATION_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function mergeUiAdaptationStates(
  diskState: UiAdaptationState | undefined,
  cachedState: UiAdaptationState | null,
): UiAdaptationState {
  if (!diskState && !cachedState) {
    return { ...DEFAULT_UI_ADAPTATION, stats: {} };
  }
  if (!diskState && cachedState) {
    return cachedState;
  }
  if (diskState && !cachedState) {
    return diskState;
  }

  const disk = diskState!;
  const cached = cachedState!;

  const diskResetTs = disk.resetAt ? Date.parse(disk.resetAt) : 0;
  const cachedResetTs = cached.resetAt ? Date.parse(cached.resetAt) : 0;

  if (diskResetTs > cachedResetTs) {
    return disk;
  }
  if (cachedResetTs > diskResetTs) {
    return cached;
  }

  const mergedStats: Record<string, UiModuleUsageStat> = { ...disk.stats };
  for (const [moduleId, cStat] of Object.entries(cached.stats)) {
    const dStat = mergedStats[moduleId];
    if (!dStat) {
      mergedStats[moduleId] = cStat;
      continue;
    }
    const cTs = Date.parse(cStat.lastUsedAt) || 0;
    const dTs = Date.parse(dStat.lastUsedAt) || 0;
    mergedStats[moduleId] = {
      clicks: Math.max(dStat.clicks, cStat.clicks),
      searchHits: Math.max(dStat.searchHits, cStat.searchHits),
      totalFindTimeMs: Math.max(dStat.totalFindTimeMs, cStat.totalFindTimeMs),
      findSamples: Math.max(dStat.findSamples, cStat.findSamples),
      dwellSeconds: Math.max(dStat.dwellSeconds, cStat.dwellSeconds),
      lastUsedAt: cTs >= dTs ? cStat.lastUsedAt : dStat.lastUsedAt,
    };
  }

  return {
    enabled: disk.enabled,
    lockedLayout: disk.lockedLayout,
    ...(disk.lockedOrder ? { lockedOrder: disk.lockedOrder } : {}),
    ...(disk.resetAt ? { resetAt: disk.resetAt } : {}),
    stats: mergedStats,
  };
}
