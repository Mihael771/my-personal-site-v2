import type { FitnessHealthDomain } from '../types/fitness';

export const BRAIN_CRAWL_CURSORS_KEY = 'brain_crawl_cursors_v1';
const MAX_STORED_CURSORS = 2000;
const MAX_CURSOR_PAGE = 500;

let inMemoryCursors: Record<string, number> = {};

export interface StudySessionDiagnostics {
  addedCount: number;
  duplicateCount: number;
  failedOrTimeoutCount: number;
  totalLibraryCount: number;
  prunedCount?: number;
  aborted?: boolean;
  blockedByLimitReason?: string;
  cursorsAdvancedCount?: number;
}

export function normalizeCursorSegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 110);
}

export function makeCrawlCursorKey(source: string, topic: string): string {
  const cleanSource = source.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'generic';
  const cleanTopic = normalizeCursorSegment(topic) || 'default';
  return `${cleanSource}:${cleanTopic}`;
}

export function sanitizeCrawlCursors(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>);
  const cleaned: Record<string, number> = {};
  let count = 0;

  for (const [rawKey, rawVal] of entries) {
    if (count >= MAX_STORED_CURSORS) break;
    const key = rawKey.trim().toLowerCase().slice(0, 140);
    if (!key) continue;
    const num = typeof rawVal === 'number' ? rawVal : Number(rawVal);
    if (!Number.isFinite(num) || num < 1) continue;
    cleaned[key] = Math.min(MAX_CURSOR_PAGE, Math.max(1, Math.floor(num)));
    count += 1;
  }

  return cleaned;
}

function readLocalStorageCursors(): Record<string, number> | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(BRAIN_CRAWL_CURSORS_KEY);
    if (!raw) return {};
    return sanitizeCrawlCursors(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalStorageCursors(cursors: Record<string, number>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (Object.keys(cursors).length === 0) {
      window.localStorage.removeItem(BRAIN_CRAWL_CURSORS_KEY);
    } else {
      window.localStorage.setItem(BRAIN_CRAWL_CURSORS_KEY, JSON.stringify(cursors));
    }
  } catch {
    // Ignore storage quota or private-mode localStorage restrictions
  }
}

export function loadCrawlCursors(
  fallbackMap?: Record<string, number> | null,
): Record<string, number> {
  const fromStorage = readLocalStorageCursors();
  const base = fromStorage !== null ? fromStorage : { ...inMemoryCursors };

  if (fallbackMap && typeof fallbackMap === 'object') {
    const cleanFallback = sanitizeCrawlCursors(fallbackMap);
    for (const [key, val] of Object.entries(cleanFallback)) {
      if (!base[key] || val > base[key]) {
        base[key] = val;
      }
    }
  }

  inMemoryCursors = { ...base };
  return { ...base };
}

export function saveCrawlCursors(cursors: Record<string, number>): Record<string, number> {
  const clean = sanitizeCrawlCursors(cursors);
  inMemoryCursors = { ...clean };
  writeLocalStorageCursors(clean);
  return { ...clean };
}

export function getCrawlCursor(
  source: string,
  topic: string,
  cursors?: Record<string, number>,
): number {
  const map = cursors ?? loadCrawlCursors();
  const key = makeCrawlCursorKey(source, topic);
  const val = map[key];
  return typeof val === 'number' && Number.isFinite(val) && val >= 1 ? Math.floor(val) : 1;
}

export function advanceCrawlCursor(
  source: string,
  topic: string,
  delta = 1,
  cursors?: Record<string, number>,
): number {
  const map = cursors ? sanitizeCrawlCursors(cursors) : loadCrawlCursors();
  const key = makeCrawlCursorKey(source, topic);
  const current = map[key] ?? 1;
  const step = Math.max(1, Math.floor(delta));
  const next = Math.min(MAX_CURSOR_PAGE, current + step);
  map[key] = next;
  saveCrawlCursors(map);
  if (cursors) {
    cursors[key] = next;
  }
  return next;
}

export function resetCrawlCursors(): Record<string, number> {
  inMemoryCursors = {};
  writeLocalStorageCursors({});
  return {};
}

export function getCrawlCursorsSummary(cursors?: Record<string, number>): {
  trackedKeys: number;
  maxPage: number;
  totalAdvances: number;
} {
  const map = cursors ?? loadCrawlCursors();
  const values = Object.values(map);
  if (values.length === 0) {
    return { trackedKeys: 0, maxPage: 1, totalAdvances: 0 };
  }
  let maxPage = 1;
  let totalAdvances = 0;
  for (const page of values) {
    if (page > maxPage) maxPage = page;
    totalAdvances += Math.max(0, page - 1);
  }
  return {
    trackedKeys: values.length,
    maxPage,
    totalAdvances,
  };
}

export function getTopicMinCursor(
  topic: string,
  sources: string[],
  cursors?: Record<string, number>,
): number {
  const map = cursors ?? loadCrawlCursors();
  const active = sources.length > 0 ? sources : ['openalex', 'europepmc'];
  let minPage = Infinity;
  for (const src of active) {
    const page = getCrawlCursor(src, topic, map);
    if (page < minPage) minPage = page;
  }
  return Number.isFinite(minPage) ? minPage : 1;
}

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export interface PrioritizedTopicEntry {
  domain: FitnessHealthDomain;
  topic: string;
  minCursor: number;
  isCustom: boolean;
}

/**
 * Builds a shuffled study queue strictly for `sport` & `health`, giving priority to:
 * 1) Custom user topics (ordered by lowest crawl cursor)
 * 2) Built-in topics with the lowest crawl cursor (least-explored pages first),
 *    shuffled randomly within equal cursor levels and interleaved across domains.
 */
export function buildPrioritizedTopicQueue(params: {
  topicPools: Record<FitnessHealthDomain, string[]>;
  domains: FitnessHealthDomain[];
  customTopics?: string[];
  existingTopics?: Set<string>;
  cursors?: Record<string, number>;
  cursorSources?: string[];
  rng?: () => number;
}): PrioritizedTopicEntry[] {
  const rng = params.rng ?? Math.random;
  const cursorMap = params.cursors ?? loadCrawlCursors();
  const sources =
    params.cursorSources && params.cursorSources.length > 0
      ? params.cursorSources
      : ['openalex', 'europepmc', 'stackexchange', 'reddit', 'youtube'];
  const existingTopics = params.existingTopics ?? new Set<string>();
  const targetDomains: FitnessHealthDomain[] =
    params.domains.length > 0 ? params.domains : ['sport', 'health'];

  const seenNormalized = new Set<string>();
  const customEntries: PrioritizedTopicEntry[] = [];

  if (Array.isArray(params.customTopics)) {
    const shuffledCustom = shuffleArray(params.customTopics, rng);
    for (const rawTopic of shuffledCustom) {
      const clean = rawTopic.trim();
      const norm = normalizeCursorSegment(clean);
      if (clean.length < 3 || seenNormalized.has(norm)) continue;
      seenNormalized.add(norm);
      const dom = targetDomains[customEntries.length % targetDomains.length];
      customEntries.push({
        domain: dom,
        topic: clean,
        minCursor: getTopicMinCursor(clean, sources, cursorMap),
        isCustom: true,
      });
    }
    customEntries.sort((a, b) => a.minCursor - b.minCursor);
  }

  // Group built-in topics per domain, shuffle first so ties are randomized every session,
  // then sort by lowest cursor (and unseen before seen when cursors tie).
  const domainQueues: Record<FitnessHealthDomain, PrioritizedTopicEntry[]> = {
    sport: [],
    health: [],
  };

  for (const dom of targetDomains) {
    const rawPool = params.topicPools[dom] ?? [];
    const shuffled = shuffleArray(rawPool, rng);
    const enriched: Array<PrioritizedTopicEntry & { unseenRank: number }> = [];

    for (const topic of shuffled) {
      const clean = topic.trim();
      const norm = normalizeCursorSegment(clean);
      if (!clean || seenNormalized.has(norm)) continue;
      seenNormalized.add(norm);
      enriched.push({
        domain: dom,
        topic: clean,
        minCursor: getTopicMinCursor(clean, sources, cursorMap),
        isCustom: false,
        unseenRank: existingTopics.has(norm) ? 1 : 0,
      });
    }

    enriched.sort((a, b) => a.minCursor - b.minCursor || a.unseenRank - b.unseenRank);
    domainQueues[dom] = enriched.map(({ domain, topic, minCursor, isCustom }) => ({
      domain,
      topic,
      minCursor,
      isCustom,
    }));
  }

  // Interleave target domains round-robin while respecting lowest-cursor order
  const builtInInterleaved: PrioritizedTopicEntry[] = [];
  const maxLen = Math.max(...targetDomains.map((d) => domainQueues[d].length), 0);
  for (let i = 0; i < maxLen; i += 1) {
    for (const dom of targetDomains) {
      const item = domainQueues[dom][i];
      if (item) builtInInterleaved.push(item);
    }
  }

  return [...customEntries, ...builtInInterleaved];
}

/**
 * Formats a clear, diagnostic Bulgarian status message for Intensive / Daily Study Sessions.
 * Never outputs confusing "0 €" — always uses "Безплатно (0 API)".
 */
export function formatStudySessionReport(
  stats: StudySessionDiagnostics & {
    sessionLabel?: string;
    stopReason?: string;
  },
): string {
  const label = stats.sessionLabel ?? 'Интензивната сесия';
  const added = Math.max(0, Math.floor(stats.addedCount));
  const duplicates = Math.max(0, Math.floor(stats.duplicateCount));
  const failed = Math.max(0, Math.floor(stats.failedOrTimeoutCount));
  const total = Math.max(0, Math.floor(stats.totalLibraryCount));
  const prunedSuffix =
    stats.prunedCount && stats.prunedCount > 0 ? ` • почистени ${stats.prunedCount} стари` : '';

  if (stats.blockedByLimitReason) {
    const cleanReason = stats.blockedByLimitReason.trim();
    const prefix = added > 0 ? ` (+${added} нови преди спирането)` : '';
    return `⛔ Спряно: ${cleanReason}${prefix} • Общо: ${total} • Безплатно (0 API)`;
  }

  if (stats.aborted) {
    return `⏹️ ${label} беше спряна: +${added} нови (${duplicates} вече научени • ${failed} таймаута) • Общо: ${total} • Безплатно (0 API)`;
  }

  if (stats.stopReason && added > 0) {
    return `⏹️ ${label} спря рано (${stats.stopReason.trim()}): +${added} нови (${duplicates} вече научени • ${failed} таймаута)${prunedSuffix} • Общо: ${total} • Безплатно (0 API)`;
  }

  if (added > 0) {
    return `✅ ${label} завърши: +${added} нови (${duplicates} вече научени • ${failed} таймаута)${prunedSuffix} • Общо: ${total} • Безплатно (0 API)`;
  }

  // added === 0 — always explain the exact diagnostic reason
  if (stats.stopReason) {
    const dupPart = duplicates > 0 ? `${duplicates} вече научени` : '';
    const failPart = failed > 0 ? `${failed} таймаута` : '';
    const details = [dupPart, failPart].filter(Boolean).join(' • ');
    const detailsSuffix = details ? ` (${details})` : '';
    return `⚠️ ${stats.stopReason.trim()}${detailsSuffix} • Общо: ${total} • Безплатно (0 API)`;
  }

  if (duplicates > 0) {
    const failPart = failed > 0 ? ` • ${failed} таймаута` : '';
    return `⚠️ Всички ${duplicates} проверени резултата вече са научени${failPart} — курсорите са преместени на следващи страници, пробвай пак • Общо: ${total} • Безплатно (0 API)`;
  }

  if (failed > 0) {
    return `🌐 Източниците не отговориха (${failed} таймаута / липса на връзка — провери интернета или опитай отново) • Общо: ${total} • Безплатно (0 API)`;
  }

  return `⚠️ Не бяха открити нови записи в текущите страници — курсорите са преместени напред, пробвай пак • Общо: ${total} • Безплатно (0 API)`;
}
