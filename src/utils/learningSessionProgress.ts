import type {
  BackgroundLearningConfig,
  FitnessHealthDomain,
  LearningSessionProgress,
  LearningSessionStatus,
} from '../types/fitness';

export const MIN_BATCH_TARGET = 1;
export const MAX_BATCH_TARGET = 10000;
export const DEFAULT_CUSTOM_BATCH_TARGET = 15;
export const DEFAULT_ITEMS_PER_CYCLE = 4;
export const DEFAULT_DAILY_MAX_ITEMS = 50;

export const BATCH_TARGET_PRESETS = [15, 30, 50, 100, 250] as const;

export const DEFAULT_BACKGROUND_LEARNING_CONFIG: Required<BackgroundLearningConfig> = {
  customBatchTarget: DEFAULT_CUSTOM_BATCH_TARGET,
  itemsPerCycle: DEFAULT_ITEMS_PER_CYCLE,
  dailyMaxItems: DEFAULT_DAILY_MAX_ITEMS,
};

export function sanitizeBatchTarget(raw: unknown, fallback = DEFAULT_CUSTOM_BATCH_TARGET): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < MIN_BATCH_TARGET) {
    return Math.max(MIN_BATCH_TARGET, Math.min(MAX_BATCH_TARGET, Math.round(fallback)));
  }
  return Math.max(MIN_BATCH_TARGET, Math.min(MAX_BATCH_TARGET, Math.floor(num)));
}

export function sanitizeBackgroundLearningConfig(
  raw: unknown,
): BackgroundLearningConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<BackgroundLearningConfig>;
  const out: BackgroundLearningConfig = {};

  if (obj.customBatchTarget !== undefined) {
    out.customBatchTarget = sanitizeBatchTarget(obj.customBatchTarget, DEFAULT_CUSTOM_BATCH_TARGET);
  }
  if (obj.itemsPerCycle !== undefined) {
    out.itemsPerCycle = sanitizeBatchTarget(obj.itemsPerCycle, DEFAULT_ITEMS_PER_CYCLE);
  }
  if (obj.dailyMaxItems !== undefined) {
    out.dailyMaxItems = sanitizeBatchTarget(obj.dailyMaxItems, DEFAULT_DAILY_MAX_ITEMS);
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export function resolveBackgroundLearningConfig(
  raw?: BackgroundLearningConfig | null,
): Required<BackgroundLearningConfig> {
  const sanitized = sanitizeBackgroundLearningConfig(raw);
  return {
    customBatchTarget: sanitized?.customBatchTarget ?? DEFAULT_CUSTOM_BATCH_TARGET,
    itemsPerCycle: sanitized?.itemsPerCycle ?? DEFAULT_ITEMS_PER_CYCLE,
    dailyMaxItems: sanitized?.dailyMaxItems ?? DEFAULT_DAILY_MAX_ITEMS,
  };
}

/**
 * Cooperative Pause / Resume controller that works seamlessly with AbortSignal.
 */
export class LearningSessionPauseController {
  private paused = false;
  private waiters: Array<() => void> = [];
  private listeners: Array<(paused: boolean) => void> = [];

  isPaused(): boolean {
    return this.paused;
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    for (const cb of this.listeners) {
      try {
        cb(true);
      } catch {
        // Ignore listener errors
      }
    }
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    const pending = this.waiters.splice(0, this.waiters.length);
    for (const resolve of pending) resolve();
    for (const cb of this.listeners) {
      try {
        cb(false);
      } catch {
        // Ignore listener errors
      }
    }
  }

  onChange(listener: (paused: boolean) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== listener);
    };
  }

  waitWhilePaused(signal?: AbortSignal): Promise<void> {
    if (!this.paused || signal?.aborted) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        this.waiters = this.waiters.filter((w) => w !== done);
        done();
      };
      this.waiters.push(done);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}

export interface EtaTrackerOptions {
  targetCount: number;
  now?: () => number;
  emaAlpha?: number;
}

/**
 * Pure EMA-based live progress and ETA tracker.
 * Accurately excludes paused time from `activeElapsedMs` so ETA and items/min never drift during pauses.
 */
export class LearningSessionEtaTracker {
  private readonly targetCount: number;
  private readonly now: () => number;
  private readonly emaAlpha: number;

  private status: LearningSessionStatus = 'running';
  private startedAtMs: number;
  private lastResumedAtMs: number | null;
  private accumulatedActiveMs = 0;

  private addedCount = 0;
  private duplicateCount = 0;
  private failedCount = 0;
  private lastStepActiveMs = 0;
  private emaMsPerAddedItem: number | null = null;
  private currentSourceLabel = '';
  private currentTopic?: string;
  private currentDomain?: FitnessHealthDomain;
  private currentPage?: number;
  private stopReason?: string;

  constructor(options: EtaTrackerOptions) {
    this.targetCount = sanitizeBatchTarget(options.targetCount, DEFAULT_CUSTOM_BATCH_TARGET);
    this.now = options.now ?? (() => Date.now());
    this.emaAlpha =
      typeof options.emaAlpha === 'number' && options.emaAlpha > 0.05 && options.emaAlpha <= 1
        ? options.emaAlpha
        : 0.35;
    const t = this.now();
    this.startedAtMs = t;
    this.lastResumedAtMs = t;
  }

  getActiveElapsedMs(nowOverride?: number): number {
    const t = nowOverride ?? this.now();
    if (this.lastResumedAtMs === null) {
      return Math.max(0, Math.round(this.accumulatedActiveMs));
    }
    return Math.max(0, Math.round(this.accumulatedActiveMs + Math.max(0, t - this.lastResumedAtMs)));
  }

  pause(): LearningSessionProgress {
    const t = this.now();
    if (this.status === 'running' && this.lastResumedAtMs !== null) {
      this.accumulatedActiveMs += Math.max(0, t - this.lastResumedAtMs);
      this.lastResumedAtMs = null;
      this.status = 'paused';
    }
    return this.snapshot(t);
  }

  resume(): LearningSessionProgress {
    const t = this.now();
    if (this.status === 'paused') {
      this.lastResumedAtMs = t;
      this.status = 'running';
    }
    return this.snapshot(t);
  }

  setCurrentActivity(info: {
    sourceLabel: string;
    topic?: string;
    domain?: FitnessHealthDomain;
    page?: number;
  }): LearningSessionProgress {
    this.currentSourceLabel = info.sourceLabel;
    this.currentTopic = info.topic;
    this.currentDomain = info.domain;
    this.currentPage = info.page;
    return this.snapshot();
  }

  recordStep(delta: {
    added: number;
    duplicates: number;
    failed: number;
    sourceLabel?: string;
    topic?: string;
    domain?: FitnessHealthDomain;
    page?: number;
  }): LearningSessionProgress {
    const t = this.now();
    const activeNow = this.getActiveElapsedMs(t);
    const stepDeltaMs = Math.max(50, activeNow - this.lastStepActiveMs);

    const safeAdded = Math.max(0, Math.floor(delta.added));
    const safeDup = Math.max(0, Math.floor(delta.duplicates));
    const safeFail = Math.max(0, Math.floor(delta.failed));

    this.addedCount += safeAdded;
    this.duplicateCount += safeDup;
    this.failedCount += safeFail;

    if (delta.sourceLabel !== undefined) this.currentSourceLabel = delta.sourceLabel;
    if (delta.topic !== undefined) this.currentTopic = delta.topic;
    if (delta.domain !== undefined) this.currentDomain = delta.domain;
    if (delta.page !== undefined) this.currentPage = delta.page;

    if (safeAdded > 0) {
      // Clamp extreme per-item observations so one slow timeout doesn't explode ETA
      const sampleMsPerItem = Math.max(150, Math.min(180_000, stepDeltaMs / safeAdded));
      if (this.emaMsPerAddedItem === null) {
        this.emaMsPerAddedItem = sampleMsPerItem;
      } else {
        this.emaMsPerAddedItem =
          this.emaAlpha * sampleMsPerItem + (1 - this.emaAlpha) * this.emaMsPerAddedItem;
      }
      this.lastStepActiveMs = activeNow;
    }

    return this.snapshot(t);
  }

  finish(status: 'completed' | 'stopped' | 'error', stopReason?: string): LearningSessionProgress {
    const t = this.now();
    if (this.lastResumedAtMs !== null) {
      this.accumulatedActiveMs += Math.max(0, t - this.lastResumedAtMs);
      this.lastResumedAtMs = null;
    }
    this.status = status;
    this.stopReason = stopReason;
    return this.snapshot(t);
  }

  snapshot(nowOverride?: number): LearningSessionProgress {
    const t = nowOverride ?? this.now();
    const activeElapsedMs = this.getActiveElapsedMs(t);
    const remaining = Math.max(0, this.targetCount - this.addedCount);

    let effectiveMsPerItem: number | null = this.emaMsPerAddedItem;
    if (this.addedCount > 0 && activeElapsedMs > 0) {
      const overallMsPerItem = activeElapsedMs / this.addedCount;
      effectiveMsPerItem =
        effectiveMsPerItem !== null
          ? effectiveMsPerItem * 0.65 + overallMsPerItem * 0.35
          : overallMsPerItem;
    }

    const itemsPerMinute =
      effectiveMsPerItem !== null && effectiveMsPerItem > 0
        ? Math.round((60_000 / effectiveMsPerItem) * 10) / 10
        : 0;

    let etaRemainingMs: number | null = null;
    let estimatedFinishTimestampMs: number | null = null;

    if (this.status === 'completed' || remaining === 0) {
      etaRemainingMs = 0;
      estimatedFinishTimestampMs = t;
    } else if (
      (this.status === 'running' || this.status === 'paused') &&
      effectiveMsPerItem !== null &&
      this.addedCount > 0
    ) {
      etaRemainingMs = Math.round(remaining * effectiveMsPerItem);
      estimatedFinishTimestampMs = this.status === 'running' ? t + etaRemainingMs : null;
    }

    return {
      status: this.status,
      targetCount: this.targetCount,
      addedCount: this.addedCount,
      duplicateCount: this.duplicateCount,
      failedCount: this.failedCount,
      startedAtMs: this.startedAtMs,
      activeElapsedMs,
      emaMsPerAddedItem: effectiveMsPerItem !== null ? Math.round(effectiveMsPerItem) : null,
      etaRemainingMs,
      estimatedFinishTimestampMs,
      itemsPerMinute,
      currentSourceLabel: this.currentSourceLabel,
      ...(this.currentTopic ? { currentTopic: this.currentTopic } : {}),
      ...(this.currentDomain ? { currentDomain: this.currentDomain } : {}),
      ...(this.currentPage ? { currentPage: this.currentPage } : {}),
      ...(this.stopReason ? { stopReason: this.stopReason } : {}),
    };
  }
}

export function formatDurationCompactBg(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return 'Изчисляване…';
  }
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec === 0) return '0 сек';
  if (totalSec < 60) return `~${totalSec} сек`;
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return mins > 0 ? `~${hours} ч ${mins} мин` : `~${hours} ч`;
  }
  return secs > 0 ? `~${mins} мин ${secs} сек` : `~${mins} мин`;
}

export function formatElapsedClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatEstimatedClockHm(timestampMs: number | null | undefined): string | null {
  if (timestampMs === null || timestampMs === undefined || !Number.isFinite(timestampMs)) {
    return null;
  }
  try {
    const d = new Date(timestampMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return null;
  }
}

// Local daily counter for quiet background learning (respecting user-defined dailyMaxItems)
const QUIET_DAILY_COUNTER_KEY = 'brain_quiet_daily_added_v1';
let inMemoryQuietDaily: { date: string; count: number } | null = null;

export function getQuietLearnedTodayCount(todayIso: string): number {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(QUIET_DAILY_COUNTER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { date?: string; count?: number };
        if (parsed.date === todayIso && typeof parsed.count === 'number' && Number.isFinite(parsed.count)) {
          return Math.max(0, Math.floor(parsed.count));
        }
      }
    } catch {
      // Fallback below
    }
  }
  return inMemoryQuietDaily?.date === todayIso ? inMemoryQuietDaily.count : 0;
}

export function incrementQuietLearnedTodayCount(todayIso: string, delta: number): number {
  const safeDelta = Math.max(0, Math.floor(delta));
  const next = getQuietLearnedTodayCount(todayIso) + safeDelta;
  inMemoryQuietDaily = { date: todayIso, count: next };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(QUIET_DAILY_COUNTER_KEY, JSON.stringify(inMemoryQuietDaily));
    } catch {
      // Ignore private-mode restrictions
    }
  }
  return next;
}
