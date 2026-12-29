import type {
  ApiQuotaState,
  ModelQuotaCustomLimit,
  ModelQuotaUsage,
} from '../types/fitness';

const LOCAL_QUOTA_STORAGE_KEY = 'fizioprogres_api_quota_state_v2';
const QUOTA_UPDATE_EVENT = 'fizioprogres:api-quota-updated';
const PACIFIC_TIMEZONE = 'America/Los_Angeles';
const ONE_MINUTE_MS = 60_000;

export interface PacificResetInfo {
  pacificDateKey: string;
  nextResetDateKey: string;
  resetAtMs: number;
  msRemaining: number;
  hours: number;
  minutes: number;
  seconds: number;
  countdownLabel: string;
  localResetTimeLabel: string;
}

export type ModelQuotaStatus = 'ok' | 'low' | 'cooldown' | 'exhausted';

export interface ModelQuotaSummary {
  modelId: string;
  usedToday: number;
  rpdLimit: number;
  remainingRpd: number;
  usedLastMinute: number;
  rpmLimit: number;
  remainingRpm: number;
  tokensEstToday: number;
  exhaustedUntilReset: boolean;
  cooldownUntilMs?: number;
  cooldownSecondsLeft: number;
  lastError?: string;
  status: ModelQuotaStatus;
  hasCustomLimit: boolean;
  dropdownSuffixBg: string;
}

interface PacificParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getPacificParts(nowMs: number): PacificParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(new Date(nowMs));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  return {
    year: map.year ?? 2026,
    month: map.month ?? 1,
    day: map.day ?? 1,
    hour: map.hour === 24 ? 0 : (map.hour ?? 0),
    minute: map.minute ?? 0,
    second: map.second ?? 0,
  };
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Returns YYYY-MM-DD in America/Los_Angeles timezone (where Google Gemini daily RPD resets at 00:00).
 */
export function getPacificDateKey(nowMs: number = Date.now()): string {
  const p = getPacificParts(nowMs);
  return formatDateKey(p.year, p.month, p.day);
}

/**
 * Computes exact UTC timestamp of target Pacific wall-clock midnight (YYYY-MM-DD 00:00:00 America/Los_Angeles),
 * automatically respecting PST (-8) and PDT (-7) transitions.
 */
function resolvePacificMidnightUtcMs(year: number, month: number, day: number): number {
  const targetAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  // Start with standard PST guess (+8h UTC)
  let guess = targetAsUtc + 8 * 3600 * 1000;
  for (let i = 0; i < 3; i += 1) {
    const actual = getPacificParts(guess);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    );
    const diffMs = targetAsUtc - actualAsUtc;
    if (diffMs === 0) break;
    guess += diffMs;
  }
  return guess;
}

/**
 * Computes exact countdown until next Pacific midnight (00:00 America/Los_Angeles)
 * and formats the local reset time (e.g. "10:00" or "09:00").
 */
export function getNextPacificResetInfo(
  nowMs: number = Date.now(),
  displayTimeZone?: string,
): PacificResetInfo {
  const current = getPacificParts(nowMs);
  const pacificDateKey = formatDateKey(current.year, current.month, current.day);

  const nextCalendar = new Date(Date.UTC(current.year, current.month - 1, current.day + 1));
  const nextY = nextCalendar.getUTCFullYear();
  const nextM = nextCalendar.getUTCMonth() + 1;
  const nextD = nextCalendar.getUTCDate();
  const nextResetDateKey = formatDateKey(nextY, nextM, nextD);

  const resetAtMs = resolvePacificMidnightUtcMs(nextY, nextM, nextD);
  const msRemaining = Math.max(0, resetAtMs - nowMs);
  const totalSeconds = Math.ceil(msRemaining / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  let localResetTimeLabel = '10:00';
  try {
    const fmt = new Intl.DateTimeFormat('bg-BG', {
      ...(displayTimeZone ? { timeZone: displayTimeZone } : {}),
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    localResetTimeLabel = fmt.format(new Date(resetAtMs));
  } catch {
    localResetTimeLabel = '10:00';
  }

  return {
    pacificDateKey,
    nextResetDateKey,
    resetAtMs,
    msRemaining,
    hours,
    minutes,
    seconds,
    countdownLabel: `${pad2(hours)}ч ${pad2(minutes)}м ${pad2(seconds)}с`,
    localResetTimeLabel,
  };
}

/**
 * Default free-tier reference limits per Gemini model family (editable per model by user).
 */
export function getDefaultModelQuotaLimits(modelId: string): ModelQuotaCustomLimit {
  const id = modelId.toLowerCase();
  if (id.includes('flash-lite') || id.includes('-lite')) {
    return { rpd: 500, rpm: 15 };
  }
  if (id.includes('-pro')) {
    return { rpd: 50, rpm: 5 };
  }
  if (id.includes('2.0-flash')) {
    return { rpd: 200, rpm: 15 };
  }
  if (id.includes('flash')) {
    return { rpd: 20, rpm: 10 };
  }
  return { rpd: 50, rpm: 10 };
}

export function createEmptyApiQuotaState(nowMs: number = Date.now()): ApiQuotaState {
  return {
    lastPacificResetDate: getPacificDateKey(nowMs),
    usageByModel: {},
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function sanitizeApiQuotaState(raw: unknown): ApiQuotaState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const lastPacificResetDate =
    typeof src.lastPacificResetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.lastPacificResetDate)
      ? src.lastPacificResetDate
      : getPacificDateKey();

  const customLimits: Record<string, ModelQuotaCustomLimit> = {};
  if (src.customLimits && typeof src.customLimits === 'object') {
    for (const [modelId, rawLim] of Object.entries(src.customLimits as Record<string, unknown>)) {
      if (!modelId || !rawLim || typeof rawLim !== 'object') continue;
      const lim = rawLim as Record<string, unknown>;
      const defaults = getDefaultModelQuotaLimits(modelId);
      const rpd = clampInt(lim.rpd, 1, 100000, defaults.rpd);
      const rpm = clampInt(lim.rpm, 1, 5000, defaults.rpm);
      customLimits[modelId.slice(0, 80)] = { rpd, rpm };
    }
  }

  const usageByModel: Record<string, ModelQuotaUsage> = {};
  if (src.usageByModel && typeof src.usageByModel === 'object') {
    for (const [modelId, rawUsage] of Object.entries(src.usageByModel as Record<string, unknown>)) {
      if (!modelId || !rawUsage || typeof rawUsage !== 'object') continue;
      const u = rawUsage as Record<string, unknown>;
      const recentTimestampsMs = Array.isArray(u.recentTimestampsMs)
        ? u.recentTimestampsMs
            .filter((ts): ts is number => typeof ts === 'number' && Number.isFinite(ts) && ts > 0)
            .slice(-200)
        : [];
      const entry: ModelQuotaUsage = {
        usedToday: clampInt(u.usedToday, 0, 1000000, 0),
        recentTimestampsMs,
        tokensEstToday: clampInt(u.tokensEstToday, 0, 500000000, 0),
      };
      if (u.exhaustedUntilReset === true) {
        entry.exhaustedUntilReset = true;
      }
      if (typeof u.cooldownUntilMs === 'number' && Number.isFinite(u.cooldownUntilMs) && u.cooldownUntilMs > 0) {
        entry.cooldownUntilMs = Math.round(u.cooldownUntilMs);
      }
      if (typeof u.lastError === 'string' && u.lastError.trim()) {
        entry.lastError = u.lastError.trim().slice(0, 240);
      }
      usageByModel[modelId.slice(0, 80)] = entry;
    }
  }

  return {
    lastPacificResetDate,
    ...(Object.keys(customLimits).length > 0 ? { customLimits } : {}),
    usageByModel,
  };
}

/**
 * Normalizes state against current Pacific date and sliding 60s RPM window.
 * Automatically resets daily counters at Pacific midnight (America/Los_Angeles).
 */
export function normalizeApiQuotaState(
  state: ApiQuotaState | undefined | null,
  nowMs: number = Date.now(),
): ApiQuotaState {
  const todayPacific = getPacificDateKey(nowMs);
  if (!state) {
    return {
      lastPacificResetDate: todayPacific,
      usageByModel: {},
    };
  }

  const isNewDay = state.lastPacificResetDate !== todayPacific;
  const cutoff60s = nowMs - ONE_MINUTE_MS;
  const nextUsage: Record<string, ModelQuotaUsage> = {};

  for (const [modelId, rawUsage] of Object.entries(state.usageByModel ?? {})) {
    const recentTimestampsMs = (rawUsage.recentTimestampsMs ?? []).filter(
      (ts) => ts >= cutoff60s && ts <= nowMs + 5000,
    );
    const activeCooldown =
      typeof rawUsage.cooldownUntilMs === 'number' && rawUsage.cooldownUntilMs > nowMs
        ? rawUsage.cooldownUntilMs
        : undefined;

    if (isNewDay) {
      if (recentTimestampsMs.length > 0 || activeCooldown !== undefined) {
        nextUsage[modelId] = {
          usedToday: 0,
          recentTimestampsMs,
          tokensEstToday: 0,
          ...(activeCooldown !== undefined ? { cooldownUntilMs: activeCooldown } : {}),
        };
      }
      continue;
    }

    nextUsage[modelId] = {
      usedToday: Math.max(0, Math.round(rawUsage.usedToday ?? 0)),
      recentTimestampsMs,
      tokensEstToday: Math.max(0, Math.round(rawUsage.tokensEstToday ?? 0)),
      ...(rawUsage.exhaustedUntilReset ? { exhaustedUntilReset: true } : {}),
      ...(activeCooldown !== undefined ? { cooldownUntilMs: activeCooldown } : {}),
      ...(rawUsage.lastError ? { lastError: rawUsage.lastError } : {}),
    };
  }

  return {
    lastPacificResetDate: todayPacific,
    ...(state.customLimits && Object.keys(state.customLimits).length > 0
      ? { customLimits: { ...state.customLimits } }
      : {}),
    usageByModel: nextUsage,
  };
}

export function getModelEffectiveLimits(
  modelId: string,
  state?: ApiQuotaState | null,
): { rpd: number; rpm: number; hasCustomLimit: boolean } {
  const custom = state?.customLimits?.[modelId];
  if (custom) {
    return {
      rpd: Math.max(1, Math.round(custom.rpd)),
      rpm: Math.max(1, Math.round(custom.rpm)),
      hasCustomLimit: true,
    };
  }
  const defaults = getDefaultModelQuotaLimits(modelId);
  return { ...defaults, hasCustomLimit: false };
}

export function getModelQuotaSummary(
  modelId: string,
  rawState?: ApiQuotaState | null,
  nowMs: number = Date.now(),
  displayTimeZone?: string,
): ModelQuotaSummary {
  const state = normalizeApiQuotaState(rawState, nowMs);
  const usage = state.usageByModel[modelId];
  const { rpd, rpm, hasCustomLimit } = getModelEffectiveLimits(modelId, state);
  const resetInfo = getNextPacificResetInfo(nowMs, displayTimeZone);

  const usedToday = usage?.usedToday ?? 0;
  const remainingRpd = Math.max(0, rpd - usedToday);
  const usedLastMinute = usage?.recentTimestampsMs?.length ?? 0;
  const remainingRpm = Math.max(0, rpm - usedLastMinute);
  const tokensEstToday = usage?.tokensEstToday ?? 0;
  const exhaustedUntilReset = Boolean(usage?.exhaustedUntilReset) || remainingRpd <= 0;
  const cooldownUntilMs =
    usage?.cooldownUntilMs && usage.cooldownUntilMs > nowMs
      ? usage.cooldownUntilMs
      : undefined;
  const cooldownSecondsLeft =
    cooldownUntilMs !== undefined
      ? Math.max(1, Math.ceil((cooldownUntilMs - nowMs) / 1000))
      : 0;

  let status: ModelQuotaStatus = 'ok';
  if (exhaustedUntilReset) {
    status = 'exhausted';
  } else if (cooldownSecondsLeft > 0 || remainingRpm <= 0) {
    status = 'cooldown';
  } else if (remainingRpd / rpd <= 0.2 || remainingRpd <= 3) {
    status = 'low';
  }

  let dropdownSuffixBg = `${remainingRpd}/${rpd} остават`;
  if (exhaustedUntilReset) {
    dropdownSuffixBg = `🔴 Изчерпан до ${resetInfo.localResetTimeLabel}`;
  } else if (cooldownSecondsLeft > 0) {
    dropdownSuffixBg = `⏳ Пауза ${cooldownSecondsLeft}с · ${remainingRpd}/${rpd} остават`;
  } else if (remainingRpm <= 0) {
    dropdownSuffixBg = `⏳ RPM пауза · ${remainingRpd}/${rpd} остават`;
  }

  return {
    modelId,
    usedToday,
    rpdLimit: rpd,
    remainingRpd,
    usedLastMinute,
    rpmLimit: rpm,
    remainingRpm,
    tokensEstToday,
    exhaustedUntilReset,
    ...(cooldownUntilMs !== undefined ? { cooldownUntilMs } : {}),
    cooldownSecondsLeft,
    ...(usage?.lastError ? { lastError: usage.lastError } : {}),
    status,
    hasCustomLimit,
    dropdownSuffixBg,
  };
}

export function isModelQuotaAvailable(
  modelId: string,
  state?: ApiQuotaState | null,
  nowMs: number = Date.now(),
): boolean {
  const summary = getModelQuotaSummary(modelId, state, nowMs);
  return !summary.exhaustedUntilReset && summary.cooldownSecondsLeft === 0 && summary.remainingRpm > 0;
}

export function estimateTokensFromText(text: string): number {
  if (!text) return 0;
  // Bulgarian Cyrillic averages ~2.8-3.2 chars/token; conservative 3 chars/token
  return Math.max(1, Math.ceil(text.length / 3));
}

export function recordModelSuccess(
  rawState: ApiQuotaState | undefined | null,
  modelId: string,
  tokensEst: number = 0,
  nowMs: number = Date.now(),
): ApiQuotaState {
  const state = normalizeApiQuotaState(rawState, nowMs);
  const prev = state.usageByModel[modelId] ?? {
    usedToday: 0,
    recentTimestampsMs: [],
    tokensEstToday: 0,
  };
  const nextEntry: ModelQuotaUsage = {
    usedToday: prev.usedToday + 1,
    recentTimestampsMs: [...prev.recentTimestampsMs, nowMs].slice(-120),
    tokensEstToday: prev.tokensEstToday + Math.max(0, Math.round(tokensEst)),
  };

  return {
    ...state,
    usageByModel: {
      ...state.usageByModel,
      [modelId]: nextEntry,
    },
  };
}

export interface RecordModelErrorOptions {
  httpStatus?: number;
  retryAfterSeconds?: number;
  errorMessage?: string;
  isDailyLimit?: boolean;
}

/**
 * Classifies whether a 429 error text indicates daily RPD exhaustion vs per-minute RPM limit.
 */
export function isDailyQuotaErrorMessage(message?: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('perday') ||
    lower.includes('per_day') ||
    lower.includes('per day') ||
    lower.includes('daily') ||
    lower.includes('requestsperday') ||
    lower.includes('rpd')
  );
}

export function recordModelError(
  rawState: ApiQuotaState | undefined | null,
  modelId: string,
  options: RecordModelErrorOptions,
  nowMs: number = Date.now(),
): ApiQuotaState {
  const state = normalizeApiQuotaState(rawState, nowMs);
  const prev = state.usageByModel[modelId] ?? {
    usedToday: 0,
    recentTimestampsMs: [],
    tokensEstToday: 0,
  };
  const { rpd } = getModelEffectiveLimits(modelId, state);

  const is429 = options.httpStatus === 429;
  const is503 = options.httpStatus === 503 || options.httpStatus === 502 || options.httpStatus === 500;

  let exhaustedUntilReset = prev.exhaustedUntilReset;
  let cooldownUntilMs = prev.cooldownUntilMs;

  if (is429) {
    const looksDaily =
      options.isDailyLimit === true ||
      isDailyQuotaErrorMessage(options.errorMessage) ||
      (prev.usedToday >= rpd && !options.retryAfterSeconds);

    if (looksDaily) {
      exhaustedUntilReset = true;
      cooldownUntilMs = undefined;
    } else {
      const retrySec = Math.max(5, Math.min(3600, Math.round(options.retryAfterSeconds ?? 60)));
      cooldownUntilMs = nowMs + retrySec * 1000;
    }
  } else if (is503) {
    const retrySec = Math.max(10, Math.min(180, Math.round(options.retryAfterSeconds ?? 25)));
    cooldownUntilMs = nowMs + retrySec * 1000;
  }

  const nextEntry: ModelQuotaUsage = {
    usedToday: prev.usedToday,
    recentTimestampsMs: prev.recentTimestampsMs,
    tokensEstToday: prev.tokensEstToday,
    ...(exhaustedUntilReset ? { exhaustedUntilReset: true } : {}),
    ...(cooldownUntilMs !== undefined && cooldownUntilMs > nowMs ? { cooldownUntilMs } : {}),
    ...(options.errorMessage ? { lastError: options.errorMessage.trim().slice(0, 220) } : {}),
  };

  return {
    ...state,
    usageByModel: {
      ...state.usageByModel,
      [modelId]: nextEntry,
    },
  };
}

export function setModelCustomLimits(
  rawState: ApiQuotaState | undefined | null,
  modelId: string,
  limits: { rpd: number; rpm: number },
  nowMs: number = Date.now(),
): ApiQuotaState {
  const state = normalizeApiQuotaState(rawState, nowMs);
  const rpd = clampInt(limits.rpd, 1, 100000, getDefaultModelQuotaLimits(modelId).rpd);
  const rpm = clampInt(limits.rpm, 1, 5000, getDefaultModelQuotaLimits(modelId).rpm);
  return {
    ...state,
    customLimits: {
      ...(state.customLimits ?? {}),
      [modelId]: { rpd, rpm },
    },
  };
}

export function resetModelQuotaFlags(
  rawState: ApiQuotaState | undefined | null,
  modelId?: string,
  clearCounters: boolean = false,
  nowMs: number = Date.now(),
): ApiQuotaState {
  const state = normalizeApiQuotaState(rawState, nowMs);
  const nextUsage: Record<string, ModelQuotaUsage> = { ...state.usageByModel };

  const targetIds = modelId ? [modelId] : Object.keys(nextUsage);
  for (const id of targetIds) {
    const prev = nextUsage[id];
    if (!prev) continue;
    nextUsage[id] = {
      usedToday: clearCounters ? 0 : prev.usedToday,
      recentTimestampsMs: clearCounters ? [] : prev.recentTimestampsMs,
      tokensEstToday: clearCounters ? 0 : prev.tokensEstToday,
    };
  }

  return {
    ...state,
    usageByModel: nextUsage,
  };
}

/**
 * Merges two quota states (e.g., localStorage + database.json) taking the freshest counters for the current Pacific day.
 */
export function mergeApiQuotaStates(
  primary: ApiQuotaState | undefined | null,
  secondary: ApiQuotaState | undefined | null,
  nowMs: number = Date.now(),
): ApiQuotaState {
  const a = normalizeApiQuotaState(primary, nowMs);
  const b = normalizeApiQuotaState(secondary, nowMs);
  const mergedCustomLimits = {
    ...(b.customLimits ?? {}),
    ...(a.customLimits ?? {}),
  };

  const allModelIds = new Set([
    ...Object.keys(a.usageByModel),
    ...Object.keys(b.usageByModel),
  ]);
  const usageByModel: Record<string, ModelQuotaUsage> = {};
  const cutoff60s = nowMs - ONE_MINUTE_MS;

  for (const id of allModelIds) {
    const ua = a.usageByModel[id];
    const ub = b.usageByModel[id];
    if (!ua && !ub) continue;
    const timestamps = Array.from(
      new Set([...(ua?.recentTimestampsMs ?? []), ...(ub?.recentTimestampsMs ?? [])]),
    )
      .filter((ts) => ts >= cutoff60s && ts <= nowMs + 5000)
      .sort((x, y) => x - y)
      .slice(-120);

    const cooldownUntilMs = Math.max(ua?.cooldownUntilMs ?? 0, ub?.cooldownUntilMs ?? 0);
    const exhausted = Boolean(ua?.exhaustedUntilReset || ub?.exhaustedUntilReset);
    const lastError = ua?.lastError ?? ub?.lastError;

    usageByModel[id] = {
      usedToday: Math.max(ua?.usedToday ?? 0, ub?.usedToday ?? 0),
      recentTimestampsMs: timestamps,
      tokensEstToday: Math.max(ua?.tokensEstToday ?? 0, ub?.tokensEstToday ?? 0),
      ...(exhausted ? { exhaustedUntilReset: true } : {}),
      ...(cooldownUntilMs > nowMs ? { cooldownUntilMs } : {}),
      ...(lastError ? { lastError } : {}),
    };
  }

  return {
    lastPacificResetDate: getPacificDateKey(nowMs),
    ...(Object.keys(mergedCustomLimits).length > 0 ? { customLimits: mergedCustomLimits } : {}),
    usageByModel,
  };
}

export function loadLocalApiQuotaState(nowMs: number = Date.now()): ApiQuotaState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyApiQuotaState(nowMs);
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_QUOTA_STORAGE_KEY);
    if (!raw) return createEmptyApiQuotaState(nowMs);
    const parsed = sanitizeApiQuotaState(JSON.parse(raw));
    return normalizeApiQuotaState(parsed, nowMs);
  } catch {
    return createEmptyApiQuotaState(nowMs);
  }
}

export function saveLocalApiQuotaState(
  state: ApiQuotaState,
  nowMs: number = Date.now(),
): ApiQuotaState {
  const normalized = normalizeApiQuotaState(state, nowMs);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LOCAL_QUOTA_STORAGE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(
        new CustomEvent(QUOTA_UPDATE_EVENT, { detail: normalized }),
      );
    } catch {
      // ignore storage errors
    }
  }
  return normalized;
}

export function subscribeApiQuotaUpdates(
  listener: (next: ApiQuotaState) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (event: Event) => {
    const custom = event as CustomEvent<ApiQuotaState>;
    if (custom.detail) {
      listener(custom.detail);
    }
  };
  window.addEventListener(QUOTA_UPDATE_EVENT, handler);
  return () => {
    window.removeEventListener(QUOTA_UPDATE_EVENT, handler);
  };
}
