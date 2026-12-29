import type {
  AiToneMode,
  BackgroundResourceMode,
  ResourceControlSettings,
  SiteLimitsConfig,
  StorageFullPolicy,
} from '../types/fitness';
import {
  clearImageVaultMemoryCaches,
  getImageVaultMemoryBytesEstimate,
} from './imageVault';

export const RAM_LIMIT_PRESETS = [256, 512, 1024, 2048] as const;
export const SITE_RAM_PRESETS_MB = [128, 256, 512, 1024, 2048] as const;
export const SITE_STORAGE_PRESETS_MB = [10, 25, 50, 100, 250, 512, 1024] as const;

export const DEFAULT_RESOURCE_CONTROL_SETTINGS: ResourceControlSettings = {
  maxRamLimitMb: 512,
  backgroundMode: 'eco',
  autoEmergencyBrake: true,
  maxCpuLagMs: 250,
};

export const DEFAULT_SITE_LIMITS_CONFIG: SiteLimitsConfig = {
  maxSiteRamMb: 512,
  ramSoftWarningPercent: 80,
  autoRamBrakeEnabled: true,
  maxTotalStorageMb: 50,
  maxKnowledgeDbMb: 30,
  maxImagesVaultMb: 15,
  maxDatabaseJsonMb: 5,
  onStorageFullPolicy: 'auto_prune_least_used',
};

export interface BackgroundModeMeta {
  id: BackgroundResourceMode;
  label: string;
  shortLabel: string;
  description: string;
  quietIntervalMs: number;
  pauseDelayMs: number;
  maxConcurrent: number;
}

export const BACKGROUND_MODE_META: Record<BackgroundResourceMode, BackgroundModeMeta> = {
  paused: {
    id: 'paused',
    label: 'Пауза',
    shortLabel: 'Пауза',
    description: '0 фонови задачи',
    quietIntervalMs: 0,
    pauseDelayMs: 0,
    maxConcurrent: 0,
  },
  eco: {
    id: 'eco',
    label: 'Икономичен',
    shortLabel: 'Икономичен',
    description: 'Тихо учене на 3ч · макс 1 заявка · 800 ms пауза',
    quietIntervalMs: 3 * 3_600_000,
    pauseDelayMs: 800,
    maxConcurrent: 1,
  },
  normal: {
    id: 'normal',
    label: 'Нормален',
    shortLabel: 'Нормален',
    description: 'Тихо учене на 2ч · 400 ms пауза',
    quietIntervalMs: 2 * 3_600_000,
    pauseDelayMs: 400,
    maxConcurrent: 2,
  },
  turbo: {
    id: 'turbo',
    label: 'Интензивен',
    shortLabel: 'Интензивен',
    description: 'Тихо учене на 45м · 250 ms пауза (само ако RAM < 60% от лимита)',
    quietIntervalMs: 45 * 60_000,
    pauseDelayMs: 250,
    maxConcurrent: 3,
  },
};

export type ResourceLevel = 'green' | 'yellow' | 'red';

export type CpuStatusLabel = 'Нисък (0–15%)' | 'Среден' | 'Висок';

export interface ResourceGuardEvent {
  id: string;
  timestampHm: string;
  kind: 'task' | 'brake' | 'release' | 'stop' | 'mode';
  message: string;
}

export interface EmergencyBrakeState {
  active: boolean;
  usedMb: number;
  limitMb: number;
  reason: string;
  triggeredAt: string;
}

export interface ResourceGuardSnapshot {
  ramUsedMb: number;
  ramLimitMb: number;
  ramSoftWarningPercent: number;
  ramSoftWarningActive: boolean;
  jsHeapLimitMb: number | null;
  ramPercentOfLimit: number;
  ramLevel: ResourceLevel;
  ramIsEstimated: boolean;
  ramEstimateNote: string | null;
  cpuLagMs: number;
  cpuStatus: CpuStatusLabel;
  cpuLevel: ResourceLevel;
  consecutiveHighLagCount: number;
  activeTaskCount: number;
  activeTaskLabels: string[];
  settings: ResourceControlSettings;
  siteLimits: SiteLimitsConfig;
  emergencyBrake: EmergencyBrakeState | null;
  lastSampledAt: string;
  recentEvents: ResourceGuardEvent[];
}

export interface RouterResourceState {
  allowNetwork: boolean;
  emergencyBrakeActive: boolean;
  ramUsedMb: number;
  ramLimitMb: number;
  ramRatio: number;
  backgroundMode: BackgroundResourceMode;
  cpuLevel: ResourceLevel;
}

export interface ResourceSampleInput {
  ramUsedMb?: number;
  jsHeapLimitMb?: number | null;
  cpuLagMs?: number;
  ramIsEstimated?: boolean;
}

interface PerformanceMemoryLike {
  usedJSHeapSize?: number;
  totalJSHeapSize?: number;
  jsHeapSizeLimit?: number;
}

const VALID_BACKGROUND_MODES = new Set<BackgroundResourceMode>([
  'paused',
  'eco',
  'normal',
  'turbo',
]);

const VALID_TONE_MODES = new Set<AiToneMode>(['human', 'balanced', 'scientific']);

const MAX_RECENT_EVENTS = 25;
const POLL_INTERVAL_MS = 3000;
const LAG_PROBE_DELAY_MS = 100;
const ESTIMATE_NOTE_BG = 'приблизително (за точна RAM ползвай Brave/Chrome/Edge)';

export function sanitizeAiToneMode(raw: unknown): AiToneMode | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim() as AiToneMode;
  return VALID_TONE_MODES.has(trimmed) ? trimmed : undefined;
}

export function resolveAiToneMode(raw: unknown): AiToneMode {
  return sanitizeAiToneMode(raw) ?? 'human';
}

export function sanitizeResourceControlSettings(
  raw: unknown,
): ResourceControlSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<ResourceControlSettings>;

  const rawMaxRam = Number(obj.maxRamLimitMb);
  const maxRamLimitMb =
    Number.isFinite(rawMaxRam) && rawMaxRam >= 128 && rawMaxRam <= 8192
      ? Math.round(rawMaxRam)
      : DEFAULT_RESOURCE_CONTROL_SETTINGS.maxRamLimitMb;

  const backgroundMode: BackgroundResourceMode =
    typeof obj.backgroundMode === 'string' &&
    VALID_BACKGROUND_MODES.has(obj.backgroundMode as BackgroundResourceMode)
      ? (obj.backgroundMode as BackgroundResourceMode)
      : DEFAULT_RESOURCE_CONTROL_SETTINGS.backgroundMode;

  const autoEmergencyBrake =
    typeof obj.autoEmergencyBrake === 'boolean'
      ? obj.autoEmergencyBrake
      : DEFAULT_RESOURCE_CONTROL_SETTINGS.autoEmergencyBrake;

  const rawLag = Number(obj.maxCpuLagMs);
  const maxCpuLagMs =
    Number.isFinite(rawLag) && rawLag >= 50 && rawLag <= 5000
      ? Math.round(rawLag)
      : DEFAULT_RESOURCE_CONTROL_SETTINGS.maxCpuLagMs;

  return {
    maxRamLimitMb,
    backgroundMode,
    autoEmergencyBrake,
    maxCpuLagMs,
  };
}

export function resolveResourceControlSettings(
  raw?: Partial<ResourceControlSettings> | null,
): ResourceControlSettings {
  return sanitizeResourceControlSettings(raw) ?? { ...DEFAULT_RESOURCE_CONTROL_SETTINGS };
}

const VALID_STORAGE_POLICIES = new Set<StorageFullPolicy>([
  'auto_prune_least_used',
  'pause_learning',
]);

function clampNumber(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizeSiteLimitsConfig(raw: unknown): SiteLimitsConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<SiteLimitsConfig>;

  const maxSiteRamMb = clampNumber(
    obj.maxSiteRamMb,
    DEFAULT_SITE_LIMITS_CONFIG.maxSiteRamMb,
    128,
    2048,
  );
  const ramSoftWarningPercent = clampNumber(
    obj.ramSoftWarningPercent,
    DEFAULT_SITE_LIMITS_CONFIG.ramSoftWarningPercent,
    50,
    95,
  );
  const autoRamBrakeEnabled =
    typeof obj.autoRamBrakeEnabled === 'boolean'
      ? obj.autoRamBrakeEnabled
      : DEFAULT_SITE_LIMITS_CONFIG.autoRamBrakeEnabled;

  const maxTotalStorageMb = clampNumber(
    obj.maxTotalStorageMb,
    DEFAULT_SITE_LIMITS_CONFIG.maxTotalStorageMb,
    10,
    1024,
  );
  const maxKnowledgeDbMb = clampNumber(
    obj.maxKnowledgeDbMb,
    Math.min(DEFAULT_SITE_LIMITS_CONFIG.maxKnowledgeDbMb, maxTotalStorageMb),
    2,
    maxTotalStorageMb,
  );
  const maxImagesVaultMb = clampNumber(
    obj.maxImagesVaultMb,
    Math.min(DEFAULT_SITE_LIMITS_CONFIG.maxImagesVaultMb, maxTotalStorageMb),
    2,
    maxTotalStorageMb,
  );
  const maxDatabaseJsonMb = clampNumber(
    obj.maxDatabaseJsonMb,
    Math.min(DEFAULT_SITE_LIMITS_CONFIG.maxDatabaseJsonMb, maxTotalStorageMb),
    1,
    Math.min(100, maxTotalStorageMb),
  );
  const onStorageFullPolicy: StorageFullPolicy =
    typeof obj.onStorageFullPolicy === 'string' &&
    VALID_STORAGE_POLICIES.has(obj.onStorageFullPolicy as StorageFullPolicy)
      ? (obj.onStorageFullPolicy as StorageFullPolicy)
      : DEFAULT_SITE_LIMITS_CONFIG.onStorageFullPolicy;

  return {
    maxSiteRamMb,
    ramSoftWarningPercent,
    autoRamBrakeEnabled,
    maxTotalStorageMb,
    maxKnowledgeDbMb,
    maxImagesVaultMb,
    maxDatabaseJsonMb,
    onStorageFullPolicy,
  };
}

export function resolveSiteLimitsConfig(
  raw?: Partial<SiteLimitsConfig> | null,
  legacyResourceControl?: Partial<ResourceControlSettings> | null,
): SiteLimitsConfig {
  const sanitized = sanitizeSiteLimitsConfig(raw);
  if (sanitized) return sanitized;
  return {
    ...DEFAULT_SITE_LIMITS_CONFIG,
    ...(typeof legacyResourceControl?.maxRamLimitMb === 'number' &&
    Number.isFinite(legacyResourceControl.maxRamLimitMb)
      ? {
          maxSiteRamMb: clampNumber(legacyResourceControl.maxRamLimitMb, 512, 128, 2048),
        }
      : {}),
    ...(typeof legacyResourceControl?.autoEmergencyBrake === 'boolean'
      ? { autoRamBrakeEnabled: legacyResourceControl.autoEmergencyBrake }
      : {}),
  };
}

function getCurrentHm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function classifyRamLevel(usedMb: number, limitMb: number): ResourceLevel {
  if (limitMb <= 0) return 'green';
  const ratio = usedMb / limitMb;
  if (ratio >= 0.85) return 'red';
  if (ratio >= 0.65) return 'yellow';
  return 'green';
}

function classifyCpuStatus(lagMs: number, maxCpuLagMs: number): {
  status: CpuStatusLabel;
  level: ResourceLevel;
} {
  if (lagMs >= Math.max(120, maxCpuLagMs * 0.7)) {
    return { status: 'Висок', level: 'red' };
  }
  if (lagMs >= 45) {
    return { status: 'Среден', level: 'yellow' };
  }
  return { status: 'Нисък (0–15%)', level: 'green' };
}

export class ResourceGuardController {
  private settings: ResourceControlSettings;
  private siteLimits: SiteLimitsConfig;
  private listeners = new Set<(snapshot: ResourceGuardSnapshot) => void>();
  private activeTasks = new Map<AbortController, string>();
  private cleanupCallbacks = new Set<() => void>();
  private trackedObjectUrls = new Set<string>();
  private persistenceCallback: ((next: ResourceControlSettings) => void) | null = null;
  private siteLimitsPersistenceCallback: ((next: SiteLimitsConfig) => void) | null = null;
  private memoryEstimatorCallback: (() => number) | null = null;

  private ramUsedMb = 0;
  private jsHeapLimitMb: number | null = null;
  private ramIsEstimated = false;
  private ramSoftWarningActive = false;
  private lastSoftCleanupAtMs = 0;
  private cpuLagMs = 0;
  private consecutiveHighLagCount = 0;
  private emergencyBrake: EmergencyBrakeState | null = null;
  private lastSampledAt = new Date().toISOString();
  private recentEvents: ResourceGuardEvent[] = [];

  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private lagProbeTimer: ReturnType<typeof setTimeout> | null = null;
  private cachedSnapshot: ResourceGuardSnapshot;

  constructor(
    initialSettings?: Partial<ResourceControlSettings>,
    initialSiteLimits?: Partial<SiteLimitsConfig>,
  ) {
    this.settings = resolveResourceControlSettings(initialSettings);
    this.siteLimits = resolveSiteLimitsConfig(initialSiteLimits, this.settings);
    const initialMem = this.readMemoryMetrics();
    this.ramUsedMb = initialMem.ramUsedMb;
    this.jsHeapLimitMb = initialMem.jsHeapLimitMb;
    this.ramIsEstimated = initialMem.ramIsEstimated;
    this.cachedSnapshot = this.buildSnapshot();
  }

  private pushEvent(kind: ResourceGuardEvent['kind'], message: string) {
    const entry: ResourceGuardEvent = {
      id: `rg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestampHm: getCurrentHm(),
      kind,
      message,
    };
    this.recentEvents = [entry, ...this.recentEvents].slice(0, MAX_RECENT_EVENTS);
  }

  private readMemoryMetrics(): {
    ramUsedMb: number;
    jsHeapLimitMb: number | null;
    ramIsEstimated: boolean;
  } {
    const perfMem =
      typeof performance !== 'undefined'
        ? ((performance as unknown as { memory?: PerformanceMemoryLike }).memory ?? null)
        : null;

    if (
      perfMem &&
      typeof perfMem.usedJSHeapSize === 'number' &&
      Number.isFinite(perfMem.usedJSHeapSize) &&
      perfMem.usedJSHeapSize > 0
    ) {
      const usedMb = Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
      const limitMb =
        typeof perfMem.jsHeapSizeLimit === 'number' &&
        Number.isFinite(perfMem.jsHeapSizeLimit) &&
        perfMem.jsHeapSizeLimit > 0
          ? Math.round(perfMem.jsHeapSizeLimit / (1024 * 1024))
          : null;
      return {
        ramUsedMb: usedMb,
        jsHeapLimitMb: limitMb,
        ramIsEstimated: false,
      };
    }

    // Fallback estimate for browsers without performance.memory (Firefox / Safari / Node)
    const baseRuntimeBytes = 42 * 1024 * 1024;
    const appDataBytes = this.memoryEstimatorCallback ? Math.max(0, this.memoryEstimatorCallback()) : 0;
    const vaultBytes = getImageVaultMemoryBytesEstimate();
    const blobBytes = this.trackedObjectUrls.size * 350 * 1024;
    const estimatedMb =
      Math.round(((baseRuntimeBytes + appDataBytes * 3.5 + vaultBytes + blobBytes) / (1024 * 1024)) * 10) / 10;

    return {
      ramUsedMb: estimatedMb,
      jsHeapLimitMb: null,
      ramIsEstimated: true,
    };
  }

  private buildSnapshot(): ResourceGuardSnapshot {
    const limitMb = this.settings.maxRamLimitMb;
    const ramPercentOfLimit =
      limitMb > 0 ? Math.min(999, Math.round((this.ramUsedMb / limitMb) * 100)) : 0;
    const ramLevel = classifyRamLevel(this.ramUsedMb, limitMb);
    const cpu = classifyCpuStatus(this.cpuLagMs, this.settings.maxCpuLagMs);

    return {
      ramUsedMb: this.ramUsedMb,
      ramLimitMb: limitMb,
      ramSoftWarningPercent: this.siteLimits.ramSoftWarningPercent,
      ramSoftWarningActive: this.ramSoftWarningActive,
      jsHeapLimitMb: this.jsHeapLimitMb,
      ramPercentOfLimit,
      ramLevel,
      ramIsEstimated: this.ramIsEstimated,
      ramEstimateNote: this.ramIsEstimated ? ESTIMATE_NOTE_BG : null,
      cpuLagMs: this.cpuLagMs,
      cpuStatus: cpu.status,
      cpuLevel: cpu.level,
      consecutiveHighLagCount: this.consecutiveHighLagCount,
      activeTaskCount: this.activeTasks.size,
      activeTaskLabels: Array.from(this.activeTasks.values()),
      settings: { ...this.settings },
      siteLimits: { ...this.siteLimits },
      emergencyBrake: this.emergencyBrake ? { ...this.emergencyBrake } : null,
      lastSampledAt: this.lastSampledAt,
      recentEvents: [...this.recentEvents],
    };
  }

  private emit() {
    this.cachedSnapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(this.cachedSnapshot);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  private startPollingIfNeeded() {
    if (this.pollTimer !== null || this.listeners.size === 0) return;

    const runCycle = () => {
      const scheduledAt = Date.now();
      if (this.lagProbeTimer !== null) {
        clearTimeout(this.lagProbeTimer);
      }
      this.lagProbeTimer = setTimeout(() => {
        this.lagProbeTimer = null;
        const actualElapsed = Date.now() - scheduledAt;
        const lagMs = Math.max(0, actualElapsed - LAG_PROBE_DELAY_MS);
        this.recordSampleAndEvaluate({ cpuLagMs: lagMs });
      }, LAG_PROBE_DELAY_MS);
    };

    // Refresh RAM immediately without penalizing initial page hydration as CPU lag
    const initialMem = this.readMemoryMetrics();
    this.ramUsedMb = initialMem.ramUsedMb;
    this.jsHeapLimitMb = initialMem.jsHeapLimitMb;
    this.ramIsEstimated = initialMem.ramIsEstimated;
    this.emit();

    this.lagProbeTimer = setTimeout(() => {
      this.lagProbeTimer = null;
      runCycle();
    }, 600);
    this.pollTimer = setInterval(runCycle, POLL_INTERVAL_MS);
  }

  private stopPollingIfIdle() {
    if (this.listeners.size > 0) return;
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.lagProbeTimer !== null) {
      clearTimeout(this.lagProbeTimer);
      this.lagProbeTimer = null;
    }
  }

  subscribe(listener: (snapshot: ResourceGuardSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.cachedSnapshot);
    this.startPollingIfNeeded();
    return () => {
      this.listeners.delete(listener);
      this.stopPollingIfIdle();
    };
  }

  getSnapshot(): ResourceGuardSnapshot {
    return this.cachedSnapshot;
  }

  getSettings(): ResourceControlSettings {
    return { ...this.settings };
  }

  getRouterResourceState(): RouterResourceState {
    const snap = this.cachedSnapshot;
    const ramRatio =
      snap.ramLimitMb > 0 ? snap.ramUsedMb / snap.ramLimitMb : 0;
    const emergencyBrakeActive = Boolean(snap.emergencyBrake?.active);
    const allowNetwork =
      !emergencyBrakeActive &&
      ramRatio < 0.9 &&
      snap.cpuLevel !== 'red';

    return {
      allowNetwork,
      emergencyBrakeActive,
      ramUsedMb: snap.ramUsedMb,
      ramLimitMb: snap.ramLimitMb,
      ramRatio,
      backgroundMode: snap.settings.backgroundMode,
      cpuLevel: snap.cpuLevel,
    };
  }

  getSiteLimitsConfig(): SiteLimitsConfig {
    return { ...this.siteLimits };
  }

  setPersistenceCallback(cb: ((next: ResourceControlSettings) => void) | null) {
    this.persistenceCallback = cb;
  }

  setSiteLimitsPersistenceCallback(cb: ((next: SiteLimitsConfig) => void) | null) {
    this.siteLimitsPersistenceCallback = cb;
  }

  setMemoryEstimatorCallback(cb: (() => number) | null) {
    this.memoryEstimatorCallback = cb;
  }

  registerCleanupCallback(cb: () => void): () => void {
    this.cleanupCallbacks.add(cb);
    return () => {
      this.cleanupCallbacks.delete(cb);
    };
  }

  registerObjectUrl(url: string): string {
    if (url.startsWith('blob:')) {
      this.trackedObjectUrls.add(url);
    }
    return url;
  }

  revokeTrackedObjectUrls(): number {
    let count = 0;
    for (const url of this.trackedObjectUrls) {
      try {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(url);
        }
        count += 1;
      } catch {
        // Ignore invalid URL revocation
      }
    }
    this.trackedObjectUrls.clear();
    return count;
  }

  syncSettingsFromState(raw?: Partial<ResourceControlSettings> | null) {
    const resolved = resolveResourceControlSettings(raw);
    const changed =
      resolved.maxRamLimitMb !== this.settings.maxRamLimitMb ||
      resolved.backgroundMode !== this.settings.backgroundMode ||
      resolved.autoEmergencyBrake !== this.settings.autoEmergencyBrake ||
      resolved.maxCpuLagMs !== this.settings.maxCpuLagMs;
    if (!changed) return;
    this.settings = resolved;
    this.siteLimits = {
      ...this.siteLimits,
      maxSiteRamMb: clampNumber(resolved.maxRamLimitMb, this.siteLimits.maxSiteRamMb, 128, 2048),
      autoRamBrakeEnabled: resolved.autoEmergencyBrake,
    };
    this.emit();
  }

  syncSiteLimitsFromState(raw?: Partial<SiteLimitsConfig> | null) {
    const resolved = resolveSiteLimitsConfig(raw, this.settings);
    const changed =
      resolved.maxSiteRamMb !== this.siteLimits.maxSiteRamMb ||
      resolved.ramSoftWarningPercent !== this.siteLimits.ramSoftWarningPercent ||
      resolved.autoRamBrakeEnabled !== this.siteLimits.autoRamBrakeEnabled ||
      resolved.maxTotalStorageMb !== this.siteLimits.maxTotalStorageMb ||
      resolved.maxKnowledgeDbMb !== this.siteLimits.maxKnowledgeDbMb ||
      resolved.maxImagesVaultMb !== this.siteLimits.maxImagesVaultMb ||
      resolved.maxDatabaseJsonMb !== this.siteLimits.maxDatabaseJsonMb ||
      resolved.onStorageFullPolicy !== this.siteLimits.onStorageFullPolicy;
    if (!changed) return;
    this.siteLimits = resolved;
    this.settings = {
      ...this.settings,
      maxRamLimitMb: resolved.maxSiteRamMb,
      autoEmergencyBrake: resolved.autoRamBrakeEnabled,
    };
    this.emit();
  }

  updateSiteLimits(
    patch: Partial<SiteLimitsConfig>,
    options?: { persist?: boolean; silent?: boolean },
  ): SiteLimitsConfig {
    const prev = this.siteLimits;
    const next = resolveSiteLimitsConfig({
      ...this.siteLimits,
      ...patch,
    });
    this.siteLimits = next;
    const ramSettingsChanged =
      next.maxSiteRamMb !== this.settings.maxRamLimitMb ||
      next.autoRamBrakeEnabled !== this.settings.autoEmergencyBrake;
    if (ramSettingsChanged) {
      this.settings = {
        ...this.settings,
        maxRamLimitMb: next.maxSiteRamMb,
        autoEmergencyBrake: next.autoRamBrakeEnabled,
      };
    }

    if (!options?.silent) {
      if (next.maxSiteRamMb !== prev.maxSiteRamMb) {
        this.pushEvent('mode', `RAM лимитът на сайта е зададен на ${next.maxSiteRamMb} MB.`);
      } else if (next.maxTotalStorageMb !== prev.maxTotalStorageMb) {
        this.pushEvent('mode', `Общият файлов лимит е зададен на ${next.maxTotalStorageMb} MB.`);
      } else if (next.onStorageFullPolicy !== prev.onStorageFullPolicy) {
        this.pushEvent(
          'mode',
          next.onStorageFullPolicy === 'pause_learning'
            ? 'Политика при пълен лимит: Пауза на самообучението.'
            : 'Политика при пълен лимит: Автоматично почистване на най-рядко ползваните знания.',
        );
      }
    }

    this.emit();
    if (options?.persist !== false) {
      if (this.siteLimitsPersistenceCallback) {
        this.siteLimitsPersistenceCallback({ ...this.siteLimits });
      }
      if (ramSettingsChanged && this.persistenceCallback) {
        this.persistenceCallback({ ...this.settings });
      }
    }
    return { ...this.siteLimits };
  }

  updateSettings(
    patch: Partial<ResourceControlSettings>,
    options?: { persist?: boolean; silent?: boolean },
  ): ResourceControlSettings {
    const prevMode = this.settings.backgroundMode;
    const prevLimit = this.settings.maxRamLimitMb;
    const next = resolveResourceControlSettings({
      ...this.settings,
      ...patch,
    });
    this.settings = next;
    const siteLimitsRamChanged =
      next.maxRamLimitMb !== this.siteLimits.maxSiteRamMb ||
      next.autoEmergencyBrake !== this.siteLimits.autoRamBrakeEnabled;
    if (siteLimitsRamChanged) {
      this.siteLimits = {
        ...this.siteLimits,
        maxSiteRamMb: clampNumber(next.maxRamLimitMb, this.siteLimits.maxSiteRamMb, 128, 2048),
        autoRamBrakeEnabled: next.autoEmergencyBrake,
      };
    }

    if (next.backgroundMode === 'paused' && prevMode !== 'paused') {
      this.abortAllActiveTasks();
    }

    if (next.backgroundMode !== 'paused' && this.emergencyBrake?.active) {
      this.emergencyBrake = null;
    }

    if (!options?.silent) {
      if (next.backgroundMode !== prevMode) {
        this.pushEvent(
          'mode',
          `Фонов режим променен на „${BACKGROUND_MODE_META[next.backgroundMode].label}“.`,
        );
      } else if (next.maxRamLimitMb !== prevLimit) {
        this.pushEvent('mode', `RAM лимитът е зададен на ${next.maxRamLimitMb} MB.`);
      }
    }

    this.emit();
    if (options?.persist !== false) {
      if (this.persistenceCallback) {
        this.persistenceCallback({ ...this.settings });
      }
      if (siteLimitsRamChanged && this.siteLimitsPersistenceCallback) {
        this.siteLimitsPersistenceCallback({ ...this.siteLimits });
      }
    }
    return { ...this.settings };
  }

  getPauseDelayMs(): number {
    const base = BACKGROUND_MODE_META[this.settings.backgroundMode].pauseDelayMs;
    return this.ramSoftWarningActive ? Math.max(base * 2, 1200) : base;
  }

  getQuietStudyIntervalMs(): number {
    const base = BACKGROUND_MODE_META[this.settings.backgroundMode].quietIntervalMs;
    return this.ramSoftWarningActive && base > 0 ? Math.round(base * 1.5) : base;
  }

  canRunBackgroundTask(options?: {
    isManualUserTriggered?: boolean;
  }): { allowed: boolean; reason?: string } {
    if (this.emergencyBrake?.active) {
      return {
        allowed: false,
        reason: 'Аварийната RAM защита е активна — фоновите задачи са спрени.',
      };
    }

    const modeMeta = BACKGROUND_MODE_META[this.settings.backgroundMode];
    if (!options?.isManualUserTriggered && this.settings.backgroundMode === 'paused') {
      return {
        allowed: false,
        reason: 'Фоновият режим е на Пауза (0 фонови задачи).',
      };
    }

    const effectiveMaxConcurrent = options?.isManualUserTriggered
      ? Math.max(1, modeMeta.maxConcurrent)
      : modeMeta.maxConcurrent;

    if (this.activeTasks.size >= effectiveMaxConcurrent) {
      return {
        allowed: false,
        reason: `Достигнат лимит от ${effectiveMaxConcurrent} едновременни фонови задачи.`,
      };
    }

    const limitMb = this.settings.maxRamLimitMb;
    if (limitMb > 0) {
      if (
        !options?.isManualUserTriggered &&
        this.settings.backgroundMode === 'turbo' &&
        this.ramUsedMb >= limitMb * 0.6
      ) {
        return {
          allowed: false,
          reason: `Интензивният режим изчаква RAM да падне под 60% (${Math.round(limitMb * 0.6)} MB).`,
        };
      }
      if (this.ramUsedMb >= limitMb * 0.92) {
        return {
          allowed: false,
          reason: `RAM е близо до лимита (${this.ramUsedMb} / ${limitMb} MB).`,
        };
      }
    }

    if (!options?.isManualUserTriggered && this.cpuLagMs > this.settings.maxCpuLagMs) {
      return {
        allowed: false,
        reason: `Високо CPU натоварване (лаг ${this.cpuLagMs} ms).`,
      };
    }

    return { allowed: true };
  }

  registerTask(controller: AbortController, label = 'Фонова задача'): () => void {
    this.activeTasks.set(controller, label);
    this.pushEvent('task', `Стартирана: ${label}`);
    this.emit();

    let cleaned = false;
    const unregister = () => {
      if (cleaned) return;
      cleaned = true;
      if (this.activeTasks.delete(controller)) {
        this.emit();
      }
    };

    if (controller.signal.aborted) {
      unregister();
    } else {
      controller.signal.addEventListener('abort', unregister, { once: true });
    }

    return unregister;
  }

  private abortAllActiveTasks(): number {
    const controllers = Array.from(this.activeTasks.keys());
    this.activeTasks.clear();
    for (const ctrl of controllers) {
      try {
        ctrl.abort();
      } catch {
        // Ignore already aborted controllers
      }
    }
    return controllers.length;
  }

  releaseMemoryNow(): {
    revokedUrls: number;
    clearedVaultImages: number;
    clearedVaultWeb: number;
    ranCleanupHooks: number;
    ramBeforeMb: number;
    ramAfterMb: number;
  } {
    const ramBeforeMb = this.ramUsedMb;
    const revokedUrls = this.revokeTrackedObjectUrls();
    const vaultCleared = clearImageVaultMemoryCaches();
    let ranCleanupHooks = 0;
    for (const cb of this.cleanupCallbacks) {
      try {
        cb();
        ranCleanupHooks += 1;
      } catch {
        // Ignore cleanup callback errors
      }
    }

    const refreshedMem = this.readMemoryMetrics();
    this.ramUsedMb = refreshedMem.ramUsedMb;
    this.jsHeapLimitMb = refreshedMem.jsHeapLimitMb;
    this.ramIsEstimated = refreshedMem.ramIsEstimated;
    this.lastSampledAt = new Date().toISOString();

    this.pushEvent(
      'release',
      `Освободена RAM (кеш буфери: ${vaultCleared.clearedImages + vaultCleared.clearedWebItems}, URL-и: ${revokedUrls}, модули: ${ranCleanupHooks}).`,
    );
    this.emit();

    return {
      revokedUrls,
      clearedVaultImages: vaultCleared.clearedImages,
      clearedVaultWeb: vaultCleared.clearedWebItems,
      ranCleanupHooks,
      ramBeforeMb,
      ramAfterMb: this.ramUsedMb,
    };
  }

  stopAllBackgroundNow(): { abortedCount: number } {
    const abortedCount = this.abortAllActiveTasks();
    const prevMode = this.settings.backgroundMode;
    this.settings = {
      ...this.settings,
      backgroundMode: 'paused',
    };
    this.pushEvent(
      'stop',
      abortedCount > 0
        ? `Ръчен СТОП: прекъснати ${abortedCount} фонови задачи и режимът е поставен на Пауза.`
        : prevMode !== 'paused'
          ? 'Ръчен СТОП: фоновият режим е поставен на Пауза.'
          : 'Ръчен СТОП: всички фонови задачи са спрени.',
    );
    this.emit();
    if (this.persistenceCallback) {
      this.persistenceCallback({ ...this.settings });
    }
    return { abortedCount };
  }

  resumeBackgroundMode(targetMode: BackgroundResourceMode = 'eco') {
    const nextMode: BackgroundResourceMode =
      targetMode === 'paused' ? 'eco' : targetMode;
    this.emergencyBrake = null;
    this.consecutiveHighLagCount = 0;
    this.settings = {
      ...this.settings,
      backgroundMode: nextMode,
    };
    this.pushEvent(
      'mode',
      `Фоновите задачи са рестартирани в режим „${BACKGROUND_MODE_META[nextMode].label}“.`,
    );
    this.emit();
    if (this.persistenceCallback) {
      this.persistenceCallback({ ...this.settings });
    }
  }

  dismissEmergencyBanner() {
    if (!this.emergencyBrake) return;
    this.emergencyBrake = null;
    this.emit();
  }

  triggerEmergencyBrake(reason?: string): EmergencyBrakeState {
    const usedMb = Math.round(this.ramUsedMb);
    const limitMb = this.settings.maxRamLimitMb;
    const abortedCount = this.abortAllActiveTasks();

    this.settings = {
      ...this.settings,
      backgroundMode: 'paused',
    };

    // Release caches silently without overwriting our brake reason
    this.revokeTrackedObjectUrls();
    clearImageVaultMemoryCaches();
    for (const cb of this.cleanupCallbacks) {
      try {
        cb();
      } catch {
        // Ignore cleanup callback errors
      }
    }

    const finalReason =
      reason ??
      `Достигнати ${usedMb} MB / лимит ${limitMb} MB`;

    const state: EmergencyBrakeState = {
      active: true,
      usedMb,
      limitMb,
      reason: finalReason,
      triggeredAt: new Date().toISOString(),
    };
    this.emergencyBrake = state;
    this.consecutiveHighLagCount = 0;

    this.pushEvent(
      'brake',
      `🛡️ Аварийна RAM спирачка: ${finalReason} (спрени ${abortedCount} фонови задачи, кешовете са изчистени).`,
    );
    this.emit();

    if (this.persistenceCallback) {
      this.persistenceCallback({ ...this.settings });
    }

    return state;
  }

  recordSampleAndEvaluate(sample?: ResourceSampleInput): ResourceGuardSnapshot {
    const mem = this.readMemoryMetrics();
    this.ramUsedMb =
      typeof sample?.ramUsedMb === 'number' && Number.isFinite(sample.ramUsedMb)
        ? Math.max(0, Math.round(sample.ramUsedMb * 10) / 10)
        : mem.ramUsedMb;
    this.jsHeapLimitMb =
      sample?.jsHeapLimitMb !== undefined ? sample.jsHeapLimitMb : mem.jsHeapLimitMb;
    this.ramIsEstimated =
      typeof sample?.ramIsEstimated === 'boolean'
        ? sample.ramIsEstimated
        : mem.ramIsEstimated;

    if (typeof sample?.cpuLagMs === 'number' && Number.isFinite(sample.cpuLagMs)) {
      this.cpuLagMs = Math.max(0, Math.round(sample.cpuLagMs));
    }

    if (this.cpuLagMs > this.settings.maxCpuLagMs) {
      this.consecutiveHighLagCount += 1;
    } else {
      this.consecutiveHighLagCount = 0;
    }

    this.lastSampledAt = new Date().toISOString();

    // Soft warning threshold (default 80%): free caches & slow down background tasks before hitting hard brake
    const softThresholdMb =
      this.settings.maxRamLimitMb * (this.siteLimits.ramSoftWarningPercent / 100);
    const isSoftWarn =
      this.settings.maxRamLimitMb > 0 && this.ramUsedMb >= softThresholdMb;
    this.ramSoftWarningActive = isSoftWarn;

    if (
      isSoftWarn &&
      this.ramUsedMb <= this.settings.maxRamLimitMb &&
      Date.now() - this.lastSoftCleanupAtMs > 20_000
    ) {
      this.lastSoftCleanupAtMs = Date.now();
      this.revokeTrackedObjectUrls();
      clearImageVaultMemoryCaches();
      for (const cb of this.cleanupCallbacks) {
        try {
          cb();
        } catch {
          // Ignore cleanup callback errors
        }
      }
      this.pushEvent(
        'release',
        `⚠️ Мек RAM праг (${this.siteLimits.ramSoftWarningPercent}%): кешовете са освободени и фоновите задачи са забавени.`,
      );
    }

    if (this.settings.autoEmergencyBrake && !this.emergencyBrake?.active) {
      const ramOverLimit = this.ramUsedMb > this.settings.maxRamLimitMb;
      const heapOver75 =
        this.jsHeapLimitMb !== null &&
        this.jsHeapLimitMb > 0 &&
        this.ramUsedMb > this.jsHeapLimitMb * 0.75;
      const lagOver3x = this.consecutiveHighLagCount >= 3;

      if (ramOverLimit || heapOver75 || lagOver3x) {
        const reason = ramOverLimit
          ? `RAM ${Math.round(this.ramUsedMb)} MB надвиши лимита от ${this.settings.maxRamLimitMb} MB`
          : heapOver75
            ? `RAM ${Math.round(this.ramUsedMb)} MB надвиши 75% от браузърния лимит (${this.jsHeapLimitMb} MB)`
            : `CPU лаг ${this.cpuLagMs} ms над ${this.settings.maxCpuLagMs} ms за 3 поредни отчитания`;
        this.triggerEmergencyBrake(reason);
        return this.cachedSnapshot;
      }
    }

    this.emit();
    return this.cachedSnapshot;
  }

  destroy() {
    this.abortAllActiveTasks();
    this.listeners.clear();
    this.stopPollingIfIdle();
  }
}

export function createResourceGuard(
  initialSettings?: Partial<ResourceControlSettings>,
  initialSiteLimits?: Partial<SiteLimitsConfig>,
): ResourceGuardController {
  return new ResourceGuardController(initialSettings, initialSiteLimits);
}

export const resourceGuard = new ResourceGuardController();
