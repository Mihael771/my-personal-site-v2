import type {
  BrainPruneHistoryEntry,
  BrainRetentionSettings,
  DiaryState,
  SiteLimitsConfig,
  WebKnowledgeItem,
} from '../types/fitness';
import {
  deleteWebKnowledgeItemsBulk,
  getAllWebKnowledge,
  getVaultStorageRawMetrics,
  moveWebKnowledgeToTrashVault,
  type VaultStorageRawMetrics,
} from './imageVault';
import { formatMemoryMb, resolveSiteLimitsConfig } from './resourceGuard';

const STARTUP_LOAD_SESSION_KEY = 'site_actual_startup_load_ms_v1';
let inMemoryStartupLoadMs: number | null = null;

export const DEFAULT_BRAIN_RETENTION_SETTINGS: BrainRetentionSettings = {
  autoPruneEnabled: true,
  pruneIntervalDays: 30,
  minPrunePercent: 5,
  unusedThresholdDays: 30,
  pruneHistory: [],
};

export type LoadHealthLevel = 'good' | 'moderate' | 'heavy';

export interface StorageDiagnosticsReport {
  databaseJsonBytes: number;
  webKnowledgeBytes: number;
  webKnowledgeCount: number;
  imagesBytes: number;
  imagesCount: number;
  indexedDbTotalBytes: number;
  totalBrainBytes: number;
  browserQuotaBytes: number | null;
  browserUsageBytes: number | null;
  actualStartupLoadMs: number | null;
  estimatedLoadMs: number;
  estimatedLoadSeconds: number;
  estimatedLoadSecondsAt2x: number;
  estimatedSearchMs: number;
  loadLevel: LoadHealthLevel;
  loadLevelLabel: string;
  sizeStatusText: string;
  loadStatusText: string;
  measuredAt: string;
}

export interface PruneCandidateInfo {
  item: WebKnowledgeItem;
  isUnusedEligible: boolean;
  daysSinceLastUse: number | null;
  ageDays: number;
  usedCount: number;
  estimatedBytes: number;
  reason: string;
}

export interface PruneEvaluationResult {
  totalItems: number;
  pinnedCount: number;
  unpinnedCount: number;
  minTargetCount: number;
  totalUnusedEligibleCount: number;
  skippedTooSmall: boolean;
  skipReason?: string;
  candidates: PruneCandidateInfo[];
  estimatedFreedBytes: number;
  estimatedFreedKb: number;
  estimatedSavedLoadMs: number;
}

export interface PruneExecutionResult {
  removedCount: number;
  removedIds: string[];
  freedBytes: number;
  freedKb: number;
  savedLoadMs: number;
  remainingCount: number;
  nextSettings: BrainRetentionSettings;
  entry?: BrainPruneHistoryEntry;
}

export function measureStringBytes(text: string): number {
  if (typeof Blob !== 'undefined') {
    return new Blob([text]).size;
  }
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 2;
}

export function measureJsonBytes(data: unknown): number {
  try {
    return measureStringBytes(JSON.stringify(data));
  } catch {
    return 0;
  }
}

export function formatBytesCompact(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatBytesMb(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const mb = safe / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(2)} MB`;
}

export function recordStartupLoadMs(durationMs: number): void {
  if (!Number.isFinite(durationMs) || durationMs < 0) return;
  const rounded = Math.max(1, Math.round(durationMs));
  inMemoryStartupLoadMs = rounded;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(STARTUP_LOAD_SESSION_KEY, String(rounded));
    } catch {
      // Ignore private browsing sessionStorage restrictions
    }
  }
}

export function getActualStartupLoadMs(): number | null {
  if (inMemoryStartupLoadMs !== null) return inMemoryStartupLoadMs;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(STARTUP_LOAD_SESSION_KEY);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > 0) {
          inMemoryStartupLoadMs = Math.round(parsed);
          return inMemoryStartupLoadMs;
        }
      }
    } catch {
      // Ignore
    }
  }
  return null;
}

export function sanitizeBrainRetentionSettings(
  raw: unknown,
): BrainRetentionSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<BrainRetentionSettings>;

  const clampInt = (val: unknown, fallback: number, min: number, max: number): number => {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };

  const autoPruneEnabled = obj.autoPruneEnabled !== false;
  const pruneIntervalDays = clampInt(obj.pruneIntervalDays, 30, 7, 365);
  const minPrunePercent = clampInt(obj.minPrunePercent, 5, 1, 50);
  const unusedThresholdDays = clampInt(obj.unusedThresholdDays, 30, 7, 365);
  const lastPruneDate =
    typeof obj.lastPruneDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.lastPruneDate.trim())
      ? obj.lastPruneDate.trim()
      : undefined;

  const pruneHistory: BrainPruneHistoryEntry[] = [];
  if (Array.isArray(obj.pruneHistory)) {
    for (const item of obj.pruneHistory) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Partial<BrainPruneHistoryEntry>;
      if (typeof entry.date !== 'string' || !entry.date.trim()) continue;
      const removedCount = clampInt(entry.removedCount, 0, 0, 1_000_000);
      const freedKb = clampInt(entry.freedKb, 0, 0, 100_000_000);
      const savedLoadMs = clampInt(entry.savedLoadMs, 0, 0, 600_000);
      pruneHistory.push({
        date: entry.date.trim().slice(0, 40),
        removedCount,
        freedKb,
        savedLoadMs,
      });
    }
  }

  return {
    autoPruneEnabled,
    pruneIntervalDays,
    minPrunePercent,
    unusedThresholdDays,
    ...(lastPruneDate ? { lastPruneDate } : {}),
    ...(pruneHistory.length > 0 ? { pruneHistory: pruneHistory.slice(0, 24) } : {}),
  };
}

export function resolveBrainRetentionSettings(
  settings?: Partial<BrainRetentionSettings>,
): BrainRetentionSettings {
  return {
    ...DEFAULT_BRAIN_RETENTION_SETTINGS,
    ...(settings ?? {}),
    pruneHistory: Array.isArray(settings?.pruneHistory) ? settings.pruneHistory : [],
  };
}

export function estimateLoadPerformance(params: {
  databaseJsonBytes: number;
  webKnowledgeBytes: number;
  webKnowledgeCount: number;
  imagesBytes: number;
  actualStartupLoadMs?: number | null;
}): {
  estimatedLoadMs: number;
  estimatedLoadSeconds: number;
  estimatedLoadSecondsAt2x: number;
  estimatedSearchMs: number;
  loadLevel: LoadHealthLevel;
  loadLevelLabel: string;
} {
  const dbMb = Math.max(0, params.databaseJsonBytes) / (1024 * 1024);
  const webMb = Math.max(0, params.webKnowledgeBytes) / (1024 * 1024);
  const imgMb = Math.max(0, params.imagesBytes) / (1024 * 1024);
  const webCount = Math.max(0, params.webKnowledgeCount);

  // Realistic cost model: base boot + ~22ms/MB for database.json read+JSON.parse
  // + ~8ms/MB for IndexedDB webKnowledge indexing + ~2ms/MB for image metadata
  const dataWorkMs = dbMb * 22 + webMb * 8 + imgMb * 2 + webCount * 0.12;
  const actualMs =
    typeof params.actualStartupLoadMs === 'number' &&
    Number.isFinite(params.actualStartupLoadMs) &&
    params.actualStartupLoadMs > 0
      ? params.actualStartupLoadMs
      : null;

  // Calibrate baseline against real measured startup load when available
  const calibratedBaseMs =
    actualMs !== null
      ? Math.max(90, Math.min(2500, actualMs * 0.7))
      : 220;

  const estimatedLoadMs = Math.max(50, Math.round(calibratedBaseMs + dataWorkMs));
  const estimatedLoadSeconds = Math.round((estimatedLoadMs / 1000) * 100) / 100;

  const estimatedLoadMsAt2x = Math.max(50, Math.round(calibratedBaseMs + dataWorkMs * 2));
  const estimatedLoadSecondsAt2x = Math.round((estimatedLoadMsAt2x / 1000) * 100) / 100;

  const estimatedSearchMs = Math.max(
    1,
    Math.round(1.5 + webCount * 0.045 + webMb * 3.5),
  );

  let loadLevel: LoadHealthLevel = 'good';
  let loadLevelLabel = 'Отлично';
  if (estimatedLoadSeconds > 4) {
    loadLevel = 'heavy';
    loadLevelLabel = 'Препоръчително почистване';
  } else if (estimatedLoadSeconds >= 1.5) {
    loadLevel = 'moderate';
    loadLevelLabel = 'Средно натоварване';
  }

  return {
    estimatedLoadMs,
    estimatedLoadSeconds,
    estimatedLoadSecondsAt2x,
    estimatedSearchMs,
    loadLevel,
    loadLevelLabel,
  };
}

export async function computeStorageDiagnostics(
  db: Partial<DiaryState>,
  options?: {
    actualStartupLoadMs?: number | null;
    vaultMetricsOverride?: VaultStorageRawMetrics;
  },
): Promise<StorageDiagnosticsReport> {
  const databaseJsonBytes = measureJsonBytes(db);
  const vault = options?.vaultMetricsOverride ?? (await getVaultStorageRawMetrics());

  let browserQuotaBytes: number | null = null;
  let browserUsageBytes: number | null = null;
  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.estimate === 'function'
  ) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && Number.isFinite(est.quota)) {
        browserQuotaBytes = est.quota;
      }
      if (typeof est.usage === 'number' && Number.isFinite(est.usage)) {
        browserUsageBytes = est.usage;
      }
    } catch {
      // Ignore storage estimate failure in restricted browser contexts
    }
  }

  const indexedDbTotalBytes = vault.webKnowledgeBytes + vault.imagesBytes;
  const totalBrainBytes = databaseJsonBytes + indexedDbTotalBytes;
  const actualStartupLoadMs =
    options?.actualStartupLoadMs !== undefined
      ? options.actualStartupLoadMs
      : getActualStartupLoadMs();

  const perf = estimateLoadPerformance({
    databaseJsonBytes,
    webKnowledgeBytes: vault.webKnowledgeBytes,
    webKnowledgeCount: vault.webKnowledgeCount,
    imagesBytes: vault.imagesBytes,
    actualStartupLoadMs,
  });

  const sizeStatusText = `Размер на файла за отваряне (database.json): ${formatBytesMb(databaseJsonBytes)} | Мозък и снимки (IndexedDB): ${formatBytesMb(indexedDbTotalBytes)} | Общо: ${formatBytesMb(totalBrainBytes)}`;

  const loadStatusText = `При толкова запазена информация времето за зареждане на сайта ще е около ${perf.estimatedLoadSeconds.toFixed(2)} сек.${
    actualStartupLoadMs !== null
      ? ` (последно реално отваряне: ${Math.round(actualStartupLoadMs)} ms)`
      : ''
  }`;

  return {
    databaseJsonBytes,
    webKnowledgeBytes: vault.webKnowledgeBytes,
    webKnowledgeCount: vault.webKnowledgeCount,
    imagesBytes: vault.imagesBytes,
    imagesCount: vault.imagesCount,
    indexedDbTotalBytes,
    totalBrainBytes,
    browserQuotaBytes,
    browserUsageBytes,
    actualStartupLoadMs,
    ...perf,
    sizeStatusText,
    loadStatusText,
    measuredAt: new Date().toISOString(),
  };
}

function getLocalTodayIso(nowMs = Date.now()): string {
  const dt = new Date(nowMs);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmdUtcMs(ymd?: string): number | null {
  if (!ymd) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(ms) ? ms : null;
}

export function getDaysSinceLastPrune(
  settings?: Partial<BrainRetentionSettings>,
  todayIso = getLocalTodayIso(),
): number | null {
  const lastMs = parseYmdUtcMs(settings?.lastPruneDate);
  const todayMs = parseYmdUtcMs(todayIso);
  if (lastMs === null || todayMs === null) return null;
  return Math.max(0, Math.floor((todayMs - lastMs) / 86_400_000));
}

export function getDaysUntilNextPrune(
  settings?: Partial<BrainRetentionSettings>,
  todayIso = getLocalTodayIso(),
): number {
  const resolved = resolveBrainRetentionSettings(settings);
  const elapsed = getDaysSinceLastPrune(resolved, todayIso);
  if (elapsed === null) return resolved.pruneIntervalDays;
  return Math.max(0, resolved.pruneIntervalDays - elapsed);
}

export function shouldRunScheduledAutoPrune(
  settings?: Partial<BrainRetentionSettings>,
  todayIso = getLocalTodayIso(),
): boolean {
  const resolved = resolveBrainRetentionSettings(settings);
  if (!resolved.autoPruneEnabled) return false;
  const elapsed = getDaysSinceLastPrune(resolved, todayIso);
  if (elapsed === null) return false;
  return elapsed >= resolved.pruneIntervalDays;
}

function safeTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function compareLeastUsefulFirst(a: WebKnowledgeItem, b: WebKnowledgeItem): number {
  const usedA = typeof a.usedCount === 'number' && Number.isFinite(a.usedCount) ? a.usedCount : 0;
  const usedB = typeof b.usedCount === 'number' && Number.isFinite(b.usedCount) ? b.usedCount : 0;
  if (usedA !== usedB) return usedA - usedB;

  const lastA = a.lastUsedAt ? safeTimestampMs(a.lastUsedAt) : 0;
  const lastB = b.lastUsedAt ? safeTimestampMs(b.lastUsedAt) : 0;
  if (lastA !== lastB) return lastA - lastB;

  const learnedA = safeTimestampMs(a.learnedAt);
  const learnedB = safeTimestampMs(b.learnedAt);
  if (learnedA !== learnedB) return learnedA - learnedB;

  const citesA = typeof a.citations === 'number' && Number.isFinite(a.citations) ? a.citations : 0;
  const citesB = typeof b.citations === 'number' && Number.isFinite(b.citations) ? b.citations : 0;
  return citesA - citesB;
}

/**
 * Evaluates which unpinned webKnowledge items should be pruned during 30-day maintenance.
 * - Never prunes when total items < 20.
 * - Skips all items with `pinned === true`.
 * - Finds unused items (no `lastUsedAt` or last used > `unusedThresholdDays`, and added > 7 days ago).
 * - Sorts from least useful -> most useful: lowest `usedCount` -> oldest `lastUsedAt`/`learnedAt` -> fewest citations.
 * - Guarantees at least `Math.ceil(unpinnedCount * (minPrunePercent / 100))` items (default min 5% of unpinned),
 *   while safeguarding against wiping a brand-new or legacy un-tracked library all at once.
 */
export function evaluatePruneCandidates(
  webItems: WebKnowledgeItem[],
  settings?: Partial<BrainRetentionSettings>,
  nowMs = Date.now(),
): PruneEvaluationResult {
  const resolved = resolveBrainRetentionSettings(settings);
  const safeItems = Array.isArray(webItems) ? webItems : [];
  const totalItems = safeItems.length;
  const pinnedCount = safeItems.filter((item) => item.pinned === true).length;
  const unpinnedItems = safeItems.filter((item) => item.pinned !== true);
  const unpinnedCount = unpinnedItems.length;
  const minTargetCount =
    unpinnedCount > 0 ? Math.ceil(unpinnedCount * (resolved.minPrunePercent / 100)) : 0;

  if (totalItems < 20) {
    return {
      totalItems,
      pinnedCount,
      unpinnedCount,
      minTargetCount: 0,
      totalUnusedEligibleCount: 0,
      skippedTooSmall: true,
      skipReason: `Базата има ${totalItems} записа (под минимума от 20) — почистването е защитено.`,
      candidates: [],
      estimatedFreedBytes: 0,
      estimatedFreedKb: 0,
      estimatedSavedLoadMs: 0,
    };
  }

  if (unpinnedCount === 0) {
    return {
      totalItems,
      pinnedCount,
      unpinnedCount: 0,
      minTargetCount: 0,
      totalUnusedEligibleCount: 0,
      skippedTooSmall: false,
      skipReason: 'Всички научни теми са закачени (📌) и защитени от изтриване.',
      candidates: [],
      estimatedFreedBytes: 0,
      estimatedFreedKb: 0,
      estimatedSavedLoadMs: 0,
    };
  }

  const unusedEligible: WebKnowledgeItem[] = [];
  const fallbackPool: WebKnowledgeItem[] = [];

  for (const item of unpinnedItems) {
    const learnedMs = safeTimestampMs(item.learnedAt);
    const ageDays = learnedMs > 0 ? Math.max(0, (nowMs - learnedMs) / 86_400_000) : 999;
    const lastUsedMs = item.lastUsedAt ? safeTimestampMs(item.lastUsedAt) : 0;
    const daysSinceLastUse =
      lastUsedMs > 0 ? Math.max(0, (nowMs - lastUsedMs) / 86_400_000) : null;

    const isOldEnough = ageDays > 7;
    const isUnusedLongEnough =
      daysSinceLastUse === null || daysSinceLastUse > resolved.unusedThresholdDays;

    if (isOldEnough && isUnusedLongEnough) {
      unusedEligible.push(item);
    } else {
      fallbackPool.push(item);
    }
  }

  unusedEligible.sort(compareLeastUsefulFirst);
  fallbackPool.sort(compareLeastUsefulFirst);

  // Guarantee at least minTargetCount (e.g. 5%), and prevent single-pass wipeout of >35% of unpinned records
  const safeMaxSingleRun = Math.max(
    minTargetCount,
    Math.min(
      unpinnedCount,
      Math.ceil(unpinnedCount * Math.min(0.35, Math.max(resolved.minPrunePercent * 3, 15) / 100)),
    ),
  );

  const selectedItems: Array<{ item: WebKnowledgeItem; isUnusedEligible: boolean }> = [];
  for (const item of unusedEligible) {
    if (selectedItems.length >= safeMaxSingleRun) break;
    selectedItems.push({ item, isUnusedEligible: true });
  }

  if (selectedItems.length < minTargetCount) {
    for (const item of fallbackPool) {
      if (selectedItems.length >= minTargetCount) break;
      selectedItems.push({ item, isUnusedEligible: false });
    }
  }

  const candidates: PruneCandidateInfo[] = selectedItems.map(({ item, isUnusedEligible }) => {
    const learnedMs = safeTimestampMs(item.learnedAt);
    const ageDays = learnedMs > 0 ? Math.max(0, Math.floor((nowMs - learnedMs) / 86_400_000)) : 0;
    const lastUsedMs = item.lastUsedAt ? safeTimestampMs(item.lastUsedAt) : 0;
    const daysSinceLastUse =
      lastUsedMs > 0 ? Math.max(0, Math.floor((nowMs - lastUsedMs) / 86_400_000)) : null;
    const usedCount =
      typeof item.usedCount === 'number' && Number.isFinite(item.usedCount) ? item.usedCount : 0;
    const estimatedBytes = measureJsonBytes(item);

    const reason = isUnusedEligible
      ? daysSinceLastUse === null
        ? `Никога не е ползвана (добавена преди ${ageDays} д.)`
        : `Не е ползвана от ${daysSinceLastUse} дни`
      : `Най-ниска полезност (мин. ${resolved.minPrunePercent}% поддръжка · ползвана ${usedCount}×)`;

    return {
      item,
      isUnusedEligible,
      daysSinceLastUse,
      ageDays,
      usedCount,
      estimatedBytes,
      reason,
    };
  });

  const estimatedFreedBytes = candidates.reduce((sum, c) => sum + c.estimatedBytes, 0);
  const estimatedFreedKb =
    estimatedFreedBytes > 0 ? Math.max(1, Math.round(estimatedFreedBytes / 1024)) : 0;
  const estimatedSavedLoadMs =
    candidates.length > 0
      ? Math.max(1, Math.round((estimatedFreedBytes / (1024 * 1024)) * 8 + candidates.length * 0.15))
      : 0;

  return {
    totalItems,
    pinnedCount,
    unpinnedCount,
    minTargetCount,
    totalUnusedEligibleCount: unusedEligible.length,
    skippedTooSmall: false,
    candidates,
    estimatedFreedBytes,
    estimatedFreedKb,
    estimatedSavedLoadMs,
  };
}

/**
 * Executes the brain pruning operation against IndexedDB and returns the updated retention settings & summary.
 */
export async function executeBrainPrune(
  webItems: WebKnowledgeItem[],
  settings?: Partial<BrainRetentionSettings>,
  nowMs = Date.now(),
): Promise<PruneExecutionResult> {
  const resolved = resolveBrainRetentionSettings(settings);
  const todayIso = getLocalTodayIso(nowMs);
  const evaluation = evaluatePruneCandidates(webItems, resolved, nowMs);

  if (evaluation.candidates.length === 0) {
    return {
      removedCount: 0,
      removedIds: [],
      freedBytes: 0,
      freedKb: 0,
      savedLoadMs: 0,
      remainingCount: webItems.length,
      nextSettings: {
        ...resolved,
        lastPruneDate: todayIso,
      },
    };
  }

  const removedItems = evaluation.candidates.map((c) => c.item);
  const removedIds = removedItems.map((item) => item.id);
  await moveWebKnowledgeToTrashVault(removedItems, 'auto_prune');

  const entry: BrainPruneHistoryEntry = {
    date: todayIso,
    removedCount: removedIds.length,
    freedKb: evaluation.estimatedFreedKb,
    savedLoadMs: evaluation.estimatedSavedLoadMs,
  };

  const prevHistory = Array.isArray(resolved.pruneHistory) ? resolved.pruneHistory : [];
  const nextSettings: BrainRetentionSettings = {
    ...resolved,
    lastPruneDate: todayIso,
    pruneHistory: [entry, ...prevHistory].slice(0, 24),
  };

  return {
    removedCount: removedIds.length,
    removedIds,
    freedBytes: evaluation.estimatedFreedBytes,
    freedKb: evaluation.estimatedFreedKb,
    savedLoadMs: evaluation.estimatedSavedLoadMs,
    remainingCount: Math.max(0, webItems.length - removedIds.length),
    nextSettings,
    entry,
  };
}

// ============================================================================
// Site File Storage Volume Limits (database.json + IndexedDB Knowledge + Images)
// ============================================================================

export interface StorageBucketStatus {
  usedBytes: number;
  usedMb: number;
  limitMb: number;
  limitBytes: number;
  percent: number;
  level: 'good' | 'warning' | 'over';
}

export interface SiteStorageLimitsReport {
  limits: SiteLimitsConfig;
  databaseJson: StorageBucketStatus;
  knowledgeDb: StorageBucketStatus;
  imagesVault: StorageBucketStatus;
  total: StorageBucketStatus;
  anyOverLimit: boolean;
  learningPausedByLimit: boolean;
  warningMessage: string | null;
}

function buildBucket(usedBytes: number, limitMb: number): StorageBucketStatus {
  const safeBytes = Math.max(0, Number.isFinite(usedBytes) ? usedBytes : 0);
  const safeLimitMb = Math.max(1, limitMb);
  const limitBytes = safeLimitMb * 1024 * 1024;
  const usedMb = Math.round((safeBytes / (1024 * 1024)) * 100) / 100;
  const percent = Math.min(999, Math.round((safeBytes / limitBytes) * 100));
  const level: StorageBucketStatus['level'] =
    safeBytes >= limitBytes ? 'over' : percent >= 80 ? 'warning' : 'good';
  return {
    usedBytes: safeBytes,
    usedMb,
    limitMb: safeLimitMb,
    limitBytes,
    percent,
    level,
  };
}

export function computeSiteStorageLimitsReport(
  diagnostics: Pick<
    StorageDiagnosticsReport,
    'databaseJsonBytes' | 'webKnowledgeBytes' | 'imagesBytes' | 'totalBrainBytes'
  >,
  limitsInput?: Partial<SiteLimitsConfig> | null,
): SiteStorageLimitsReport {
  const limits = resolveSiteLimitsConfig(limitsInput);
  const databaseJson = buildBucket(diagnostics.databaseJsonBytes, limits.maxDatabaseJsonMb);
  const knowledgeDb = buildBucket(diagnostics.webKnowledgeBytes, limits.maxKnowledgeDbMb);
  const imagesVault = buildBucket(diagnostics.imagesBytes, limits.maxImagesVaultMb);
  const total = buildBucket(diagnostics.totalBrainBytes, limits.maxTotalStorageMb);

  const anyOverLimit =
    databaseJson.level === 'over' ||
    knowledgeDb.level === 'over' ||
    imagesVault.level === 'over' ||
    total.level === 'over';

  const knowledgeOrTotalOver = knowledgeDb.level === 'over' || total.level === 'over';
  const learningPausedByLimit =
    knowledgeOrTotalOver && limits.onStorageFullPolicy === 'pause_learning';

  let warningMessage: string | null = null;
  if (learningPausedByLimit) {
    warningMessage = `Достигнат е лимитът за знания/файлове (${formatBytesCompact(total.usedBytes)} / ${formatMemoryMb(limits.maxTotalStorageMb, limits.storageInputUnit)}) — самообучението е на пауза според политиката.`;
  } else if (knowledgeOrTotalOver) {
    warningMessage = `Надвишен е файловият лимит (${formatBytesCompact(knowledgeDb.usedBytes)} / ${formatMemoryMb(limits.maxKnowledgeDbMb)} знания) — най-рядко ползваните незакачени записи ще бъдат почистени автоматично.`;
  } else if (databaseJson.level === 'over') {
    warningMessage = `Внимание: database.json (${formatBytesCompact(databaseJson.usedBytes)}) надвишава препоръчителния таван от ${formatMemoryMb(limits.maxDatabaseJsonMb)}. Тежките знания и снимки остават само в IndexedDB.`;
  } else if (imagesVault.level === 'over') {
    warningMessage = `Снимките в IndexedDB (${formatBytesCompact(imagesVault.usedBytes)}) надвишават лимита от ${formatMemoryMb(limits.maxImagesVaultMb)}.`;
  }

  return {
    limits,
    databaseJson,
    knowledgeDb,
    imagesVault,
    total,
    anyOverLimit,
    learningPausedByLimit,
    warningMessage,
  };
}

export interface StorageLimitEnforcementResult {
  allowed: boolean;
  prunedCount: number;
  prunedIds: string[];
  freedBytes: number;
  reason?: string;
}

/**
 * Enforces `siteLimitsConfig` before saving newly learned knowledge into IndexedDB (`SiteBrainVault`).
 * - Under limits: immediately allowed.
 * - Over `maxKnowledgeDbMb` or `maxTotalStorageMb`:
 *   - `'pause_learning'`: refuses write with clear Bulgarian reason.
 *   - `'auto_prune_least_used'`: removes oldest & least-used (`usedCount` lowest, `pinned !== true`)
 *     records from IndexedDB until comfortably below limits (target 92% headroom). Never deletes pinned items.
 */
export async function enforceKnowledgeStorageLimit(options?: {
  limits?: Partial<SiteLimitsConfig> | null;
  incomingBytes?: number;
  databaseJsonBytes?: number;
}): Promise<StorageLimitEnforcementResult> {
  const limits = resolveSiteLimitsConfig(options?.limits);
  const incomingBytes = Math.max(0, options?.incomingBytes ?? 0);
  const dbBytes = Math.max(0, options?.databaseJsonBytes ?? 0);

  const metrics = await getVaultStorageRawMetrics();
  const maxKnowledgeBytes = limits.maxKnowledgeDbMb * 1024 * 1024;
  const maxTotalBytes = limits.maxTotalStorageMb * 1024 * 1024;

  const projectedKnowledgeBytes = metrics.webKnowledgeBytes + incomingBytes;
  const projectedTotalBytes = dbBytes + metrics.imagesBytes + projectedKnowledgeBytes;

  const overKnowledge = projectedKnowledgeBytes > maxKnowledgeBytes;
  const overTotal = projectedTotalBytes > maxTotalBytes;

  if (!overKnowledge && !overTotal) {
    return {
      allowed: true,
      prunedCount: 0,
      prunedIds: [],
      freedBytes: 0,
    };
  }

  if (limits.onStorageFullPolicy === 'pause_learning') {
    return {
      allowed: false,
      prunedCount: 0,
      prunedIds: [],
      freedBytes: 0,
      reason: overKnowledge
        ? `Лимитът за знания (${formatMemoryMb(limits.maxKnowledgeDbMb)}) е запълнен — самообучението е на пауза.`
        : `Общият файлов лимит (${formatMemoryMb(limits.maxTotalStorageMb, limits.storageInputUnit)}) е запълнен — самообучението е на пауза.`,
    };
  }

  // auto_prune_least_used: free enough space to reach 92% headroom under both limits
  const targetKnowledgeBytes = Math.floor(maxKnowledgeBytes * 0.92);
  const targetKnowledgeByTotal = Math.max(
    0,
    Math.floor(maxTotalBytes * 0.92) - dbBytes - metrics.imagesBytes,
  );
  const effectiveTargetKnowledgeBytes = Math.min(targetKnowledgeBytes, targetKnowledgeByTotal);
  const bytesToFree = Math.max(0, projectedKnowledgeBytes - effectiveTargetKnowledgeBytes);

  const allItems = await getAllWebKnowledge();
  const unpinned = allItems
    .filter((item) => item.pinned !== true)
    .sort(compareLeastUsefulFirst);

  const prunedIds: string[] = [];
  let freedBytes = 0;

  for (const item of unpinned) {
    if (freedBytes >= bytesToFree) break;
    prunedIds.push(item.id);
    freedBytes += Math.max(256, measureJsonBytes(item));
  }

  if (prunedIds.length > 0) {
    await deleteWebKnowledgeItemsBulk(prunedIds);
  }

  const remainingKnowledgeBytes = Math.max(0, projectedKnowledgeBytes - freedBytes);
  const stillOver =
    remainingKnowledgeBytes > maxKnowledgeBytes ||
    dbBytes + metrics.imagesBytes + remainingKnowledgeBytes > maxTotalBytes;

  if (stillOver) {
    return {
      allowed: false,
      prunedCount: prunedIds.length,
      prunedIds,
      freedBytes,
      reason:
        'Лимитът за файлове е достигнат и останалите знания са закачени (📌). Увеличи лимита или откачи стари записи.',
    };
  }

  return {
    allowed: true,
    prunedCount: prunedIds.length,
    prunedIds,
    freedBytes,
  };
}
