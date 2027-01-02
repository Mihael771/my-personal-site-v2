import {
  AiMessageMeta,
  AiModelSelection,
  AiRoutingTrace,
  AiToneMode,
  ApiQuotaState,
  ChatMessage,
  DailyBiometricLog,
  DatingInteractionEffortLevel,
  DatingInteractionInitiator,
  DatingInteractionMeetupSuggestion,
  DatingProfile,
  DatingProfileInteraction,
  DatingProfileNote,
  ExpertDomain,
  ExpertDomainSelection,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  LiveAiCoachMode,
  LiveAiCoachSource,
  LocalBrainRule,
  MuscleGrowthSettings,
  PainInjuryEntry,
  SavedCoachProtocol,
  WebKnowledgeItem,
} from '../types/fitness';
import { computeReciprocitySummary } from './datingReciprocity';
import { sanitizeFlagsTracker } from './datingFlags';
import {
  PROSTATE_VASCULAR_HABIT_DEFS,
  computeVascularPotentialToday,
} from './prostateVascular';
import {
  extractLocalKeywords,
  formatLocalMemoryContextBlock,
  retrieveRelevantLocalMemory,
  retrieveRelevantRules,
} from './localBrain';
import {
  buildExpertDomainSystemPrompt,
  buildInternalCriticInstruction,
  buildToneSystemInstruction,
} from './expertDomains';
import { formatWebKnowledgeContextBlock } from './freeWebResearcher';
import {
  formatIntradayHealthContextBlock,
  generateLocalBrowserHealthReply,
} from './vitalsChatSync';
import {
  computeVitalsBaselines,
  extractLatestVitalsSnapshot,
} from './vitalsTriageEngine';
import { formatSignedGrams } from './fitnessMath';
import { computeMuscleAndHealthReport } from './muscleAndHealthEngine';
import { computeBiaTrends, extractBiaHistory } from './biaAnalytics';
import { formatActiveInjuriesContext } from './injuryGuardEngine';
import { resolveModelExecutionOrder } from './aiModelRegistry';
import {
  estimateTokensFromText,
  loadLocalApiQuotaState,
  recordModelError,
  recordModelSuccess,
  saveLocalApiQuotaState,
} from './quotaTracker';

export interface LiveAiCoachHistoryMessage {
  role: 'user' | 'model' | 'assistant';
  text?: string;
  content?: string;
}

export interface LiveAiCoachInlineImage {
  base64: string;
  mimeType: string;
}

export interface GeminiMentorLesson {
  domain: ExpertDomain;
  topic: string;
  title: string;
  summary: string;
  detailedNotes?: string;
  keyTakeaways?: string[];
  keywords: string[];
  isPersonalRule: boolean;
}

export interface AskLiveAiCoachParams {
  apiKey: string;
  mode: LiveAiCoachMode;
  question: string;
  history?: LiveAiCoachHistoryMessage[];
  dailyLogs?: DailyBiometricLog[];
  hevyWorkouts?: HevyWorkout[];
  illnessEpisodes?: IllnessEpisode[];
  intradayHealthCheckins?: IntradayHealthCheckin[];
  painInjuries?: PainInjuryEntry[];
  localBrainRules?: LocalBrainRule[];
  webKnowledge?: WebKnowledgeItem[];
  expertDomain?: ExpertDomainSelection;
  images?: LiveAiCoachInlineImage[];
  mentorMode?: boolean;
  confidenceScore?: number;
  includeBiometricContext?: boolean;
  toneMode?: AiToneMode;
  deepMode?: boolean;
  preferProModel?: boolean;
  modelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  onQuotaStateChange?: (next: ApiQuotaState) => void;
  extraContextBlock?: string;
  signal?: AbortSignal;
}

export interface AskLiveAiCoachResult {
  answer: string;
  sources: LiveAiCoachSource[];
  contextSummary: string;
  searchQueries?: string[];
  usedRuleIds?: string[];
  usedWebKnowledgeIds?: string[];
  detectedDomain?: ExpertDomain;
  mentorConsulted?: boolean;
  confidenceScore?: number;
  learnedLessons?: GeminiMentorLesson[];
  modelUsed: string;
  requestedModelId?: string;
  switchedFromModel?: string;
  fallbackUsed: boolean;
  attemptedModels?: string[];
  toneUsed: AiToneMode;
}

interface GeminiGroundingChunk {
  web?: {
    uri?: string;
    title?: string;
  };
}

interface GeminiCandidate {
  content?: {
    parts?: Array<{
      text?: string;
    }>;
  };
  finishReason?: string;
  groundingMetadata?: {
    webSearchQueries?: string[];
    groundingChunks?: GeminiGroundingChunk[];
  };
}

interface GeminiGenerateContentResponse {
  candidates?: GeminiCandidate[];
  promptFeedback?: {
    blockReason?: string;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{
      '@type'?: string;
      retryDelay?: string;
      [key: string]: unknown;
    }>;
  };
}

export const GEMINI_PRO_MODEL = 'gemini-2.5-pro';
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_FALLBACK_MODEL = 'gemini-2.5-flash-lite';
const GEMINI_SECONDARY_FALLBACK_MODEL = 'gemini-2.5-flash';
const GEMINI_API_BASE_URL =
  'https://generativelanguage.googleapis.com/v1beta/models';

export function getModelWaterfallOrder(preferProModel = false): string[] {
  if (preferProModel) {
    return [
      GEMINI_PRO_MODEL,
      GEMINI_SECONDARY_FALLBACK_MODEL,
      GEMINI_MODEL,
      GEMINI_FALLBACK_MODEL,
    ];
  }
  return [
    GEMINI_MODEL,
    GEMINI_FALLBACK_MODEL,
    GEMINI_SECONDARY_FALLBACK_MODEL,
    GEMINI_PRO_MODEL,
  ];
}

const MAX_BIOMETRIC_CONTEXT_CHARS = 1600;
const RATE_LIMIT_EXHAUSTED_MESSAGE =
  'Достигнат е безплатният лимит на API ключа. Изчакай 60 секунди или провери квотата си в ai.dev/rate-limit.';

export const DEFAULT_DAILY_QUOTA_LIMIT = 20;
export const DEFAULT_RPM_QUOTA_LIMIT = 10;
const LIVE_COACH_QUOTA_STORAGE_KEY = 'live_ai_coach_quota_tracker_v1';
const QUOTA_UTC_OFFSET_MS = 8 * 3_600_000; // UTC-8 (00:00 Pacific Standard Time = 08:00 UTC = 10:00 BG)
const RPM_WINDOW_MS = 60_000;

export interface LiveCoachQuotaState {
  quotaDayKey: string;
  dailyCount: number;
  recentRequestTimestamps: number[];
  dailyLimit: number;
  rpmLimit: number;
  cooldownUntilMs: number | null;
}

export interface QuotaResetCountdown {
  quotaDayKey: string;
  hours: number;
  minutes: number;
  formatted: string;
  nextResetMs: number;
}

export class GeminiApiError extends Error {
  readonly httpStatus?: number;
  readonly apiStatus?: string;
  readonly serverMessage: string;
  readonly retryAfterSeconds?: number;

  constructor(options: {
    httpStatus?: number;
    apiStatus?: string;
    serverMessage: string;
    retryAfterSeconds?: number;
  }) {
    const statusPrefix =
      options.httpStatus !== undefined
        ? `HTTP ${options.httpStatus}${options.apiStatus ? ` (${options.apiStatus})` : ''}`
        : 'Мрежова грешка при заявка към Gemini API';
    super(`${statusPrefix}: ${options.serverMessage}`);
    this.name = 'GeminiApiError';
    this.httpStatus = options.httpStatus;
    this.apiStatus = options.apiStatus;
    this.serverMessage = options.serverMessage;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function getQuotaDayKeyUtcMinus8(nowMs = Date.now()): string {
  const shifted = new Date(nowMs - QUOTA_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTimeUntilQuotaReset(nowMs = Date.now()): QuotaResetCountdown {
  const shifted = new Date(nowMs - QUOTA_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const quotaDayKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  // Next 00:00 UTC-8 equals 08:00 UTC (10:00 Bulgarian time)
  const nextResetMs = Date.UTC(year, month, day + 1, 8, 0, 0, 0);
  const remainingMs = Math.max(0, nextResetMs - nowMs);
  const totalMinutes = Math.max(0, Math.ceil(remainingMs / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const formatted = `${String(hours).padStart(2, '0')}ч ${String(minutes).padStart(2, '0')}м`;

  return {
    quotaDayKey,
    hours,
    minutes,
    formatted,
    nextResetMs,
  };
}

function clampQuotaLimit(value: unknown, fallback: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const rounded = Math.round(parsed);
  if (rounded < 1) return 1;
  if (rounded > max) return max;
  return rounded;
}

export function pruneQuotaState(
  state: LiveCoachQuotaState,
  nowMs = Date.now()
): LiveCoachQuotaState {
  const currentDayKey = getQuotaDayKeyUtcMinus8(nowMs);
  const sameDay = state.quotaDayKey === currentDayKey;
  const cutoff = nowMs - RPM_WINDOW_MS;

  const recentRequestTimestamps = Array.isArray(state.recentRequestTimestamps)
    ? state.recentRequestTimestamps
        .filter(
          (ts): ts is number =>
            typeof ts === 'number' &&
            Number.isFinite(ts) &&
            ts > cutoff &&
            ts <= nowMs + 5_000
        )
        .sort((a, b) => a - b)
    : [];

  const cooldownUntilMs =
    typeof state.cooldownUntilMs === 'number' &&
    Number.isFinite(state.cooldownUntilMs) &&
    state.cooldownUntilMs > nowMs
      ? state.cooldownUntilMs
      : null;

  return {
    quotaDayKey: currentDayKey,
    dailyCount:
      sameDay && typeof state.dailyCount === 'number' && Number.isFinite(state.dailyCount)
        ? Math.max(0, Math.floor(state.dailyCount))
        : 0,
    recentRequestTimestamps,
    dailyLimit: clampQuotaLimit(state.dailyLimit, DEFAULT_DAILY_QUOTA_LIMIT, 10_000),
    rpmLimit: clampQuotaLimit(state.rpmLimit, DEFAULT_RPM_QUOTA_LIMIT, 1_000),
    cooldownUntilMs,
  };
}

export function loadCoachQuotaState(nowMs = Date.now()): LiveCoachQuotaState {
  const fallback: LiveCoachQuotaState = {
    quotaDayKey: getQuotaDayKeyUtcMinus8(nowMs),
    dailyCount: 0,
    recentRequestTimestamps: [],
    dailyLimit: DEFAULT_DAILY_QUOTA_LIMIT,
    rpmLimit: DEFAULT_RPM_QUOTA_LIMIT,
    cooldownUntilMs: null,
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(LIVE_COACH_QUOTA_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LiveCoachQuotaState>;
    const normalized = pruneQuotaState(
      {
        quotaDayKey:
          typeof parsed.quotaDayKey === 'string'
            ? parsed.quotaDayKey
            : fallback.quotaDayKey,
        dailyCount: typeof parsed.dailyCount === 'number' ? parsed.dailyCount : 0,
        recentRequestTimestamps: Array.isArray(parsed.recentRequestTimestamps)
          ? parsed.recentRequestTimestamps
          : [],
        dailyLimit:
          typeof parsed.dailyLimit === 'number'
            ? parsed.dailyLimit
            : DEFAULT_DAILY_QUOTA_LIMIT,
        rpmLimit:
          typeof parsed.rpmLimit === 'number'
            ? parsed.rpmLimit
            : DEFAULT_RPM_QUOTA_LIMIT,
        cooldownUntilMs:
          typeof parsed.cooldownUntilMs === 'number' ? parsed.cooldownUntilMs : null,
      },
      nowMs
    );
    return normalized;
  } catch {
    return fallback;
  }
}

export function saveCoachQuotaState(state: LiveCoachQuotaState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      LIVE_COACH_QUOTA_STORAGE_KEY,
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function updateCoachQuotaLimits(
  limits: { dailyLimit?: number; rpmLimit?: number },
  nowMs = Date.now()
): LiveCoachQuotaState {
  const current = loadCoachQuotaState(nowMs);
  const next: LiveCoachQuotaState = {
    ...current,
    dailyLimit:
      limits.dailyLimit !== undefined
        ? clampQuotaLimit(limits.dailyLimit, current.dailyLimit, 10_000)
        : current.dailyLimit,
    rpmLimit:
      limits.rpmLimit !== undefined
        ? clampQuotaLimit(limits.rpmLimit, current.rpmLimit, 1_000)
        : current.rpmLimit,
  };
  saveCoachQuotaState(next);
  return next;
}

export function recordCoachQuotaRequest(nowMs = Date.now()): LiveCoachQuotaState {
  const current = loadCoachQuotaState(nowMs);
  const next: LiveCoachQuotaState = pruneQuotaState(
    {
      ...current,
      dailyCount: current.dailyCount + 1,
      recentRequestTimestamps: [...current.recentRequestTimestamps, nowMs],
    },
    nowMs
  );
  saveCoachQuotaState(next);
  return next;
}

export function setCoachQuotaCooldown(
  retryAfterSeconds: number,
  nowMs = Date.now()
): LiveCoachQuotaState {
  const current = loadCoachQuotaState(nowMs);
  const safeSeconds = Math.max(1, Math.min(3600, Math.ceil(retryAfterSeconds)));
  const targetMs = nowMs + safeSeconds * 1000;
  const next: LiveCoachQuotaState = {
    ...current,
    cooldownUntilMs: Math.max(current.cooldownUntilMs ?? 0, targetMs),
  };
  saveCoachQuotaState(next);
  return next;
}

export function computeNextMessageWaitSeconds(
  state: LiveCoachQuotaState,
  nowMs = Date.now()
): number {
  const pruned = pruneQuotaState(state, nowMs);

  let cooldownSeconds = 0;
  if (pruned.cooldownUntilMs !== null && pruned.cooldownUntilMs > nowMs) {
    cooldownSeconds = Math.ceil((pruned.cooldownUntilMs - nowMs) / 1000);
  }

  let rpmWaitSeconds = 0;
  if (pruned.recentRequestTimestamps.length >= pruned.rpmLimit) {
    const blockingIndex =
      pruned.recentRequestTimestamps.length - pruned.rpmLimit;
    const blockingTs = pruned.recentRequestTimestamps[blockingIndex];
    if (typeof blockingTs === 'number') {
      const unlockAt = blockingTs + RPM_WINDOW_MS;
      if (unlockAt > nowMs) {
        rpmWaitSeconds = Math.ceil((unlockAt - nowMs) / 1000);
      }
    }
  }

  return Math.max(cooldownSeconds, rpmWaitSeconds, 0);
}

export function extractRetryAfterSeconds(
  errorText?: string,
  details?: Array<{ retryDelay?: string; [key: string]: unknown }>,
  retryAfterHeader?: string | null
): number | undefined {
  if (errorText) {
    const secMatch =
      /(?:retry|try\s+again|wait|изчакай)\s+(?:in\s+|after\s+)?(\d+(?:[.,]\d+)?)\s*(?:s|sec|secs|seconds?|сек|секунди)\b/i.exec(
        errorText
      );
    if (secMatch) {
      const value = Number(secMatch[1].replace(',', '.'));
      if (Number.isFinite(value) && value > 0) {
        return Math.min(3600, Math.max(1, Math.ceil(value)));
      }
    }

    const msMatch =
      /(?:retry|try\s+again|wait)\s+(?:in\s+|after\s+)?(\d+(?:[.,]\d+)?)\s*ms\b/i.exec(
        errorText
      );
    if (msMatch) {
      const value = Number(msMatch[1].replace(',', '.'));
      if (Number.isFinite(value) && value > 0) {
        return Math.min(3600, Math.max(1, Math.ceil(value / 1000)));
      }
    }
  }

  if (Array.isArray(details)) {
    for (const item of details) {
      if (typeof item?.retryDelay === 'string') {
        const delayMatch = /^(\d+(?:\.\d+)?)s$/i.exec(item.retryDelay.trim());
        if (delayMatch) {
          const value = Number(delayMatch[1]);
          if (Number.isFinite(value) && value > 0) {
            return Math.min(3600, Math.max(1, Math.ceil(value)));
          }
        }
      }
    }
  }

  if (retryAfterHeader) {
    const trimmed = retryAfterHeader.trim();
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric) && numeric > 0) {
      return Math.min(3600, Math.max(1, Math.ceil(numeric)));
    }
    const parsedDateMs = Date.parse(trimmed);
    if (Number.isFinite(parsedDateMs) && parsedDateMs > Date.now()) {
      return Math.min(
        3600,
        Math.max(1, Math.ceil((parsedDateMs - Date.now()) / 1000))
      );
    }
  }

  return undefined;
}

const MAX_HISTORY_MESSAGES = 12;

const MODE_SYSTEM_PROMPTS: Record<LiveAiCoachMode, string> = {
  training: [
    'Ти си елитен треньор по сила, хипертрофия и биомеханика с дълбоки познания по програмиране, прогресивно претоварване, управление на умората и спортна физиология.',
    'Анализирай реалните тренировъчни данни и биометрията на потребителя и давай прецизни насоки за обем, интензивност, избор на упражнения, техника, RPE/RIR и периодизация.',
  ].join(' '),
  lover: [
    'Ти си експерт по мъжка сексуална физиология, здраве на простатата, съдов кръвоток (ендотелна функция и азотен оксид), тренировка и отпускане на тазовото дъно (Kegel / Reverse Kegel), сексуална издръжливост и регулация на автономната нервна система (симпатиков vs парасимпатиков баланс).',
    'Когато потребителят пита за качество на ерекцията, кръвоток или простата, ЗАДЪЛЖИТЕЛНО анализирай конкретните му днешни числа (скорошен прием на никотин/кофеин и час на приема, сънен дефицит, HRV спрямо базата, натрупана тренировъчна умора и особено тежки тренировки за долна част/кръст, пропусната хидратация/електролити и навици за простатата) и дай точен, практичен план стъпка по стъпка как да максимизира кръвотока и нервния баланс в следващите часове.',
    'Давай директни, научно обосновани, тактически и практични препоръки без табута, срам или клишета.',
  ].join(' '),
  recovery: [
    'Ти си специалист по сън, циркаден ритъм, хранене, хормонален баланс (тестостерон, кортизол, щитовидна функция) и възстановяване на централната нервна система (ЦНС).',
    'Фокусирай се върху конкретни корекции в архитектурата на съня (Deep/REM), HRV/RHR трендовете, калорийния и протеиновия прием, хидратацията, светлинната хигиена и управлението на натоварването.',
  ].join(' '),
  research: [
    'Ти си строг научен изследовател и анализатор на клинични проучвания, който проверява твърдения, добавки и протоколи в интернет без митове, маркетинг и бро-наука.',
    'Използвай Google Search за проверка на актуални систематични обзори, мета-анализи и механизми. Ясно разграничавай доказаните ефекти (с реални дозировки и големина на ефекта) от слабите доказателства и митовете.',
  ].join(' '),
};

const SHARED_COACH_RULES = [
  'ПРАВИЛА ЗА ОТГОВОРА:',
  '- Отговаряй САМО на ясен, стегнат и естествен български език.',
  '- Бъди директен, конкретен и практичен — БЕЗ уводи, празни приказки, мотивационни клишета или излишни извинения.',
  '- Когато биометричните данни от последните 7 дни са релевантни към въпроса, стъпи директно върху конкретните числа на потребителя (сън, Deep/REM, HRV, RHR, тренировки, либидо, въздържание, стимуланти, час на последен никотин/кофеин, навици за простата и съдов потенциал).',
  '- При въпроси за качество на ерекцията, кръвоток или простата: диагностицирай точните днешни спирачки (скорошен никотин/кофеин, сънен дефицит, натрупана тренировъчна умора/хипертонус на тазовото дъно, пропусната хидратация/навици) и дай точен план стъпка по стъпка за максимален кръвоток и нервен баланс в следващите часове.',
  '- Структурирай отговора кратко и четимо (напр. кратък извод + конкретни стъпки/числа/протокол).',
  '- Когато проверяваш научни факти, проучвания или добавки, използвай Google Search и базираните на доказателства изводи.',
].join('\n');

function getLocalTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseIsoDateUtcMs(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  return Number.isFinite(ms) ? ms : null;
}

function diffDaysBetweenIso(earlierIso: string, laterIso: string): number | null {
  const earlierMs = parseIsoDateUtcMs(earlierIso);
  const laterMs = parseIsoDateUtcMs(laterIso);
  if (earlierMs === null || laterMs === null) return null;
  return Math.round((laterMs - earlierMs) / 86_400_000);
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return sum / values.length;
}

function formatNumber(value: number, decimals = 1): string {
  const fixed = value.toFixed(decimals);
  return decimals > 0 ? fixed.replace(/\.0+$/, '') : fixed;
}

function isValidNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

interface SubstanceScanResult {
  activeDays: number;
  abstinenceDays: number;
  matches: string[];
}

function scanSubstanceAcrossLogs(
  logs: DailyBiometricLog[],
  positivePattern: RegExp,
  negatedPattern: RegExp
): SubstanceScanResult {
  let activeDays = 0;
  let abstinenceDays = 0;
  const matches = new Set<string>();

  for (const log of logs) {
    let dayActive = false;
    let dayAbstained = false;

    const snippets: string[] = [
      ...(Array.isArray(log.completedHabits) ? log.completedHabits : []),
      ...(log.notes ? [log.notes] : []),
    ];

    for (const rawSnippet of snippets) {
      const text = rawSnippet.trim();
      if (!text) continue;

      if (negatedPattern.test(text)) {
        dayAbstained = true;
        matches.add(text);
        continue;
      }

      if (positivePattern.test(text)) {
        dayActive = true;
        matches.add(text);
      }
    }

    if (dayActive) {
      activeDays += 1;
    } else if (dayAbstained) {
      abstinenceDays += 1;
    }
  }

  return {
    activeDays,
    abstinenceDays,
    matches: Array.from(matches).slice(0, 3),
  };
}

function computeDaysSinceLastEjaculation(
  sortedLogsAsc: DailyBiometricLog[],
  anchorDate: string
): { days: number | null; lastDate: string | null } {
  for (let i = sortedLogsAsc.length - 1; i >= 0; i -= 1) {
    const log = sortedLogsAsc[i];
    const total = (log.sexCount ?? 0) + (log.masturbationCount ?? 0);
    if (total > 0) {
      const diff = diffDaysBetweenIso(log.date, anchorDate);
      return {
        days: diff !== null ? Math.max(0, diff) : 0,
        lastDate: log.date,
      };
    }
  }
  return { days: null, lastDate: null };
}

function formatMorningErectionLabel(value: DailyBiometricLog['morningErection']): string {
  if (value === 'strong') return 'силна';
  if (value === 'moderate') return 'слаба/умерена';
  if (value === 'none') return 'липсва';
  return 'няма данни';
}

function formatRefractoryLabel(value: DailyBiometricLog['refractoryPeriod']): string {
  if (value === 'under_15m') return 'под 15 мин';
  if (value === '15_to_45m') return '15–45 мин';
  if (value === 'over_45m') return 'над 45 мин';
  return 'няма данни';
}

function capBiometricContext(lines: string[], maxChars: number): string {
  const kept: string[] = [];
  let totalLen = 0;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line) continue;
    const separatorLen = kept.length > 0 ? 1 : 0;
    if (totalLen + separatorLen + line.length <= maxChars) {
      kept.push(line);
      totalLen += separatorLen + line.length;
    } else {
      const remaining = maxChars - totalLen - separatorLen;
      if (remaining > 20) {
        kept.push(`${line.slice(0, remaining - 1).trimEnd()}…`);
      }
      break;
    }
  }

  return kept.join('\n').slice(0, maxChars);
}

/**
 * Builds a compact 7-day biometric & training snapshot (max 1200 chars)
 * from database.json to ground Live AI Coach responses without wasting TPM.
 */
export function buildUserBiometricContext(
  dailyLogs: DailyBiometricLog[] = [],
  hevyWorkouts: HevyWorkout[] = [],
  illnessEpisodes: IllnessEpisode[] = [],
  intradayHealthCheckins: IntradayHealthCheckin[] = [],
  muscleGrowthSettings?: MuscleGrowthSettings,
  painInjuries: PainInjuryEntry[] = []
): string {
  const sortedLogsAsc = [...dailyLogs]
    .filter((log) => Boolean(log?.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  const sortedWorkoutsDesc = [...hevyWorkouts]
    .filter((w) => Boolean(w?.date))
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.startTime ?? '').localeCompare(a.startTime ?? '');
    });

  const todayIso = getLocalTodayIso();
  const latestLogDate = sortedLogsAsc[sortedLogsAsc.length - 1]?.date ?? null;
  const latestWorkoutDate = sortedWorkoutsDesc[0]?.date ?? null;
  const anchorDate =
    [todayIso, latestLogDate, latestWorkoutDate]
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? todayIso;

  const recent7dByCalendar = sortedLogsAsc.filter((log) => {
    const diff = diffDaysBetweenIso(log.date, anchorDate);
    return diff !== null && diff >= 0 && diff <= 6;
  });

  const recentLogs =
    recent7dByCalendar.length > 0 ? recent7dByCalendar : sortedLogsAsc.slice(-7);

  const lines: string[] = [
    `БИОМЕТРИЯ 7д (${anchorDate}, ${recentLogs.length} записа):`,
  ];

  // 1. Sleep + Deep/REM
  const sleepHoursVals = recentLogs
    .map((l) => l.sleepHours)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const deepMinVals = recentLogs
    .map((l) => (isValidNumber(l.deepSleepSecs) && l.deepSleepSecs > 0 ? l.deepSleepSecs / 60 : null))
    .filter((v): v is number => v !== null);
  const remMinVals = recentLogs
    .map((l) => (isValidNumber(l.remSleepSecs) && l.remSleepSecs > 0 ? l.remSleepSecs / 60 : null))
    .filter((v): v is number => v !== null);

  if (sleepHoursVals.length > 0) {
    const avgSleep = average(sleepHoursVals)!;
    const latestSleep = sleepHoursVals[sleepHoursVals.length - 1];
    const deepPart =
      deepMinVals.length > 0
        ? `, Deep ${Math.round(average(deepMinVals)!)}м (${Math.round(
            (average(deepMinVals)! / (avgSleep * 60)) * 100
          )}%)`
        : '';
    const remPart =
      remMinVals.length > 0
        ? `, REM ${Math.round(average(remMinVals)!)}м (${Math.round(
            (average(remMinVals)! / (avgSleep * 60)) * 100
          )}%)`
        : '';
    lines.push(
      `- Сън: ср. ${formatNumber(avgSleep, 2)}ч (посл. ${formatNumber(latestSleep, 2)}ч)${deepPart}${remPart}`
    );
  } else {
    lines.push('- Сън: няма данни');
  }

  // 2. HRV & RHR + Extended Vitals
  const hrvVals = recentLogs
    .map((l) => l.hrv)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const rhrVals = recentLogs
    .map((l) => l.restingHr)
    .filter((v): v is number => isValidNumber(v) && v > 0);

  const recoveryParts: string[] = [];
  if (hrvVals.length > 0) {
    recoveryParts.push(
      `HRV ${Math.round(average(hrvVals)!)}ms (посл. ${Math.round(hrvVals[hrvVals.length - 1])})`
    );
  }
  if (rhrVals.length > 0) {
    recoveryParts.push(
      `RHR ${formatNumber(average(rhrVals)!, 1)}bpm (посл. ${Math.round(rhrVals[rhrVals.length - 1])})`
    );
  }
  if (recoveryParts.length > 0) {
    lines.push(`- ЦНС/Пулс: ${recoveryParts.join(' | ')}`);
  }

  const recentDesc = [...recentLogs].reverse();
  const latestTemp = recentDesc.find((l) => isValidNumber(l.bodyTempC))?.bodyTempC;
  const latestSpo2 = recentDesc.find((l) => isValidNumber(l.spo2Percent))?.spo2Percent;
  const latestResp = recentDesc.find((l) => isValidNumber(l.respiratoryRate))?.respiratoryRate;
  const latestBpLog = recentDesc.find(
    (l) => isValidNumber(l.bloodPressureSys) && isValidNumber(l.bloodPressureDia)
  );
  const latestSkinDelta = recentDesc.find((l) => isValidNumber(l.skinTempDeviationC))?.skinTempDeviationC;
  const latestVitalNote = recentDesc.find((l) => Boolean(l.vitalFeelingNote?.trim()))?.vitalFeelingNote?.trim();

  const extVitalsParts: string[] = [];
  if (isValidNumber(latestTemp)) extVitalsParts.push(`Темп. ${formatNumber(latestTemp, 1)}°C`);
  if (isValidNumber(latestSpo2)) extVitalsParts.push(`SpO2 ${Math.round(latestSpo2)}%`);
  if (isValidNumber(latestResp)) extVitalsParts.push(`Дишане ${formatNumber(latestResp, 1)}/мин`);
  if (latestBpLog) {
    extVitalsParts.push(`Кръвно ${Math.round(latestBpLog.bloodPressureSys!)}/${Math.round(latestBpLog.bloodPressureDia!)}`);
  }
  if (isValidNumber(latestSkinDelta)) {
    extVitalsParts.push(`Кожна темп. ${latestSkinDelta > 0 ? '+' : ''}${formatNumber(latestSkinDelta, 1)}°C`);
  }
  if (latestVitalNote) {
    extVitalsParts.push(`Усещане: ${latestVitalNote.slice(0, 90)}`);
  }
  if (extVitalsParts.length > 0) {
    lines.push(`- Разширени Vitals: ${extVitalsParts.join(' | ')}`);
  }

  const activeEpisode = (illnessEpisodes ?? []).find(
    (ep) => ep.status === 'active' || ep.status === 'recovering'
  );
  if (activeEpisode) {
    const epStatusBg = activeEpisode.status === 'active' ? 'активен' : 'възстановяване';
    const lastCi = activeEpisode.dailyCheckins[activeEpisode.dailyCheckins.length - 1];
    lines.push(
      `- Активен здравен епизод (${epStatusBg} от ${activeEpisode.startDate}, ${activeEpisode.primaryClassification}): симптоми [${activeEpisode.symptoms.slice(0, 5).join(', ') || 'обща умора'}]${activeEpisode.peakTempC ? `, пик ${activeEpisode.peakTempC.toFixed(1)}°C` : ''}${lastCi ? `, посл. тежест ${lastCi.severity1to10}/10` : ''}, прогноза ~${activeEpisode.estimatedRecoveryDays}д.`
    );
  }

  const intradayBlock = formatIntradayHealthContextBlock(
    intradayHealthCheckins,
    anchorDate,
    460
  );
  if (intradayBlock) {
    lines.push(...intradayBlock.split('\n'));
  }

  const injuriesCtx = formatActiveInjuriesContext(painInjuries);
  if (injuriesCtx) {
    lines.push(`- ${injuriesCtx}`);
  }

  // 3. Steps, Weight, Calories & Protein (merged compact line)
  const stepsVals = recentLogs
    .map((l) => l.steps)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const weightVals = recentLogs
    .map((l) => l.weightKg)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const latestAnyWeight = [...sortedLogsAsc]
    .reverse()
    .find((l) => isValidNumber(l.weightKg) && l.weightKg > 0)?.weightKg;
  const calorieVals = recentLogs
    .map((l) => l.caloriesKcal)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const proteinVals = recentLogs
    .map((l) => l.proteinGrams)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const hasAutoFilledProtein = recentLogs.some(
    (l) => isValidNumber(l.proteinGrams) && l.proteinGrams > 0 && l.proteinAutoFilled === true,
  );

  const bodyParts: string[] = [];
  if (stepsVals.length > 0) {
    bodyParts.push(`крачки ${Math.round(average(stepsVals)!).toLocaleString('bg-BG')}/д`);
  }
  if (weightVals.length > 0) {
    bodyParts.push(`тегло ${formatNumber(weightVals[weightVals.length - 1], 1)}кг`);
  } else if (isValidNumber(latestAnyWeight)) {
    bodyParts.push(`тегло ${formatNumber(latestAnyWeight, 1)}кг`);
  }
  if (calorieVals.length > 0) {
    bodyParts.push(`${Math.round(average(calorieVals)!)} kcal`);
  }
  if (proteinVals.length > 0) {
    bodyParts.push(
      `протеин ${Math.round(average(proteinVals)!)}г${hasAutoFilledProtein ? ' (вкл. авто)' : ''}`,
    );
  }
  if (bodyParts.length > 0) {
    lines.push(`- Тяло/Хранене: ${bodyParts.join(' | ')}`);
  }

  // 3b. Smartwatch BIA Body Composition (latest + 14d smoothed trend)
  const biaHistory = extractBiaHistory({ dailyLogs: sortedLogsAsc });
  const biaTrends = computeBiaTrends(biaHistory);
  if (biaTrends.latest) {
    const b = biaTrends.latest;
    const biaParts: string[] = [];
    if (b.skeletalMuscleKg !== undefined) {
      biaParts.push(
        `мускул ${formatNumber(b.skeletalMuscleKg, 1)}кг${b.skeletalMusclePercent !== undefined ? ` (${formatNumber(b.skeletalMusclePercent, 1)}%)` : ''}`,
      );
    }
    if (b.bodyFatPercent !== undefined) {
      biaParts.push(`мазнини ${formatNumber(b.bodyFatPercent, 1)}%`);
    }
    if (b.bodyWaterKg !== undefined) {
      biaParts.push(`вода ${formatNumber(b.bodyWaterKg, 1)}кг`);
    } else if (b.bodyWaterPercent !== undefined) {
      biaParts.push(`вода ${formatNumber(b.bodyWaterPercent, 1)}%`);
    }
    const delta14Parts: string[] = [];
    if (biaTrends.smoothed14d.changeMuscle14dKg !== null) {
      const dm = biaTrends.smoothed14d.changeMuscle14dKg;
      delta14Parts.push(`${dm >= 0 ? '+' : ''}${formatNumber(dm, 2)}кг мускул`);
    }
    if (biaTrends.smoothed14d.changeFat14dPct !== null) {
      const df = biaTrends.smoothed14d.changeFat14dPct;
      delta14Parts.push(`${df >= 0 ? '+' : ''}${formatNumber(df, 1)}% мазн.`);
    }
    if (delta14Parts.length > 0) {
      biaParts.push(`14д тренд ${delta14Parts.join('/')}`);
    }
    if (biaTrends.waterNoise.hasWarning) {
      biaParts.push('воден шум!');
    }
    if (biaParts.length > 0) {
      lines.push(`- BIA часовник (${b.date}): ${biaParts.join(' | ')}`);
    }
  }

  if (sortedLogsAsc.length > 0 || sortedWorkoutsDesc.length > 0) {
    const inferredWeight =
      weightVals.length > 0
        ? weightVals[weightVals.length - 1]
        : isValidNumber(latestAnyWeight)
          ? latestAnyWeight
          : '';
    const muscleReport = computeMuscleAndHealthReport({
      dailyLogs: sortedLogsAsc,
      hevyWorkouts: sortedWorkoutsDesc,
      habitItems: [],
      profile: { name: '', heightCm: '', weightKg: inferredWeight },
      todayKey: anchorDate,
      illnessEpisodes,
      intradayHealthCheckins,
      muscleGrowthSettings,
    });
    const modeLabel =
      muscleReport.settingsUsed.calculationMode === 'legacy_auto'
        ? 'класически'
        : 'био-реалистичен';
    const vitalsTag =
      muscleReport.vitalsHealthState !== 'healthy'
        ? ` | Vitals: ${muscleReport.vitalsHealthState}`
        : '';
    lines.push(
      `- Мускулен модел (${modeLabel}, таван +${muscleReport.settingsUsed.maxDailyGainGrams}г/д): днес ${formatSignedGrams(muscleReport.dailyMuscleChangeGrams)}г | 7д ${formatSignedGrams(muscleReport.last7dMuscleChangeGrams)}г | ${muscleReport.recompositionLabel}${vitalsTag}`
    );
  }

  // 4. Male health, libido, ejaculation streak, morning erections
  const streakInfo = computeDaysSinceLastEjaculation(sortedLogsAsc, anchorDate);
  const sex7d = recentLogs.reduce((sum, l) => sum + (l.sexCount ?? 0), 0);
  const masturbation7d = recentLogs.reduce((sum, l) => sum + (l.masturbationCount ?? 0), 0);

  const erectionLogs = recentLogs.filter((l) => l.morningErection !== undefined);
  const strongCount = erectionLogs.filter((l) => l.morningErection === 'strong').length;
  const moderateCount = erectionLogs.filter((l) => l.morningErection === 'moderate').length;
  const noneCount = erectionLogs.filter((l) => l.morningErection === 'none').length;
  const latestErection = erectionLogs[erectionLogs.length - 1]?.morningErection;

  const libidoVals = recentLogs
    .map((l) => l.libidoScore)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const pornDays7d = recentLogs.filter((l) => l.pornFree === false).length;
  const pelvicDays7d = recentLogs.filter((l) => l.pelvicFloorDone === true).length;
  const latestRefractory = [...recentLogs]
    .reverse()
    .find((l) => l.refractoryPeriod !== undefined)?.refractoryPeriod;

  const maleHealthParts: string[] = [];
  if (streakInfo.days !== null) {
    maleHealthParts.push(`без еякулация ${streakInfo.days}д`);
  }
  maleHealthParts.push(`секс ${sex7d}, маст. ${masturbation7d}`);
  if (erectionLogs.length > 0) {
    maleHealthParts.push(
      `сутр. ерекции ${strongCount}с/${moderateCount}у/${noneCount}н (посл. ${formatMorningErectionLabel(latestErection)})`
    );
  }
  if (libidoVals.length > 0) {
    maleHealthParts.push(`либидо ${formatNumber(average(libidoVals)!, 1)}/5`);
  }
  if (pelvicDays7d > 0) {
    maleHealthParts.push(`таз. дъно ${pelvicDays7d}д`);
  }
  if (pornDays7d > 0) {
    maleHealthParts.push(`порно ${pornDays7d}д`);
  }
  if (latestRefractory) {
    maleHealthParts.push(`презар. ${formatRefractoryLabel(latestRefractory)}`);
  }
  lines.push(`- Либидо/Хормони: ${maleHealthParts.join(' | ')}`);

  // 5. Active nicotine / caffeine / alcohol & vascular stressors (only notable signals)
  const nicotineScan = scanSubstanceAcrossLogs(
    recentLogs,
    /(никотин|цигар|вейп|снюс|пауч|пушен|iqos|glo|vape|nicotine|snus|smoke)/i,
    /(без\s+(никотин|цигар|вейп|снюс|пушен)|0\s*(никотин|цигар)|no\s+nicotine|nicotine[-\s]?free|smoke[-\s]?free)/i
  );
  const caffeineScan = scanSubstanceAcrossLogs(
    recentLogs,
    /(кофеин|кафе|еспресо|енергийн|ред\s*бул|монстър|pre[-\s]?workout|caffeine|coffee|espresso|energy\s*drink)/i,
    /(без\s+(кофеин|кафе|енергийн)|0\s*(кофеин|кафе)|decaf|безкофеин|no\s+caffeine|caffeine[-\s]?free)/i
  );
  const alcoholScan = scanSubstanceAcrossLogs(
    recentLogs,
    /(алкохол|бира|вино|уиски|водка|ракия|джин|ром|коктейл|alcohol|beer|wine|whiskey|vodka)/i,
    /(без\s+(алкохол|бира|вино)|0\s*алкохол|безалкохол|no\s+alcohol|alcohol[-\s]?free|sober)/i
  );
  const vascularStressorDays = recentLogs.filter((l) => l.vascularStressors === true).length;

  const stressorParts: string[] = [];
  const pushSubstance = (label: string, scan: SubstanceScanResult) => {
    if (scan.activeDays > 0) {
      stressorParts.push(`${label} ${scan.activeDays}д`);
    } else if (scan.abstinenceDays > 0) {
      stressorParts.push(`без ${label.toLowerCase()} ${scan.abstinenceDays}д`);
    }
  };
  pushSubstance('Никотин', nicotineScan);
  pushSubstance('Кофеин', caffeineScan);
  pushSubstance('Алкохол', alcoholScan);
  if (vascularStressorDays > 0) {
    stressorParts.push(`съдови стресори ${vascularStressorDays}д`);
  }
  const latestLogForStimulants = recentLogs[recentLogs.length - 1];
  if (latestLogForStimulants?.lastNicotineTime) {
    stressorParts.push(`последен никотин ${latestLogForStimulants.lastNicotineTime}`);
  }
  if (latestLogForStimulants?.lastCaffeineTime) {
    stressorParts.push(`последен кофеин ${latestLogForStimulants.lastCaffeineTime}`);
  }
  if (stressorParts.length > 0) {
    lines.push(`- Стимуланти: ${stressorParts.join(' | ')}`);
  }

  // 5b. Prostate & Vascular Protocol status for anchor date
  const vascularToday = computeVascularPotentialToday({
    dailyLogs,
    hevyWorkouts,
    todayKey: anchorDate,
  });
  const missedProstateHabits = PROSTATE_VASCULAR_HABIT_DEFS.filter(
    (d) => !vascularToday.habits[d.key]
  ).map((d) => d.label);
  const prostateSummaryParts: string[] = [
    `Съдов потенциал ${vascularToday.score}% (${vascularToday.tierLabel})`,
    `навици ${vascularToday.completedHabitsCount}/${vascularToday.totalHabits}`,
  ];
  if (vascularToday.heavyWorkout.hasHeavyLowerBodyToday) {
    prostateSummaryParts.push(
      `тежки крака/кръст днес (${vascularToday.heavyWorkout.workoutTitle ?? 'Hevy'})`
    );
  }
  if (
    vascularToday.completedHabitsCount > 0 ||
    vascularToday.todayNicotineTime ||
    vascularToday.todayCaffeineTime ||
    vascularToday.heavyWorkout.hasHeavyLowerBodyToday
  ) {
    const missedSuffix =
      missedProstateHabits.length > 0 && missedProstateHabits.length <= 3
        ? ` | Пропуснати: ${missedProstateHabits.join(', ')}`
        : '';
    lines.push(`- Простата & кръвоток: ${prostateSummaryParts.join(' | ')}${missedSuffix}`);
  }

  // 6. Last 3 workouts from Hevy (compact summary)
  const recentWorkouts = sortedWorkoutsDesc.slice(0, 3);
  if (recentWorkouts.length > 0) {
    lines.push(`- Тренировки Hevy (посл. ${recentWorkouts.length}):`);
    for (const workout of recentWorkouts) {
      const topExercises = (workout.exercises ?? [])
        .slice(0, 2)
        .map((ex) => {
          const bestWeight =
            isValidNumber(ex.maxWeightKg) && ex.maxWeightKg > 0
              ? ` ${formatNumber(ex.maxWeightKg, 1)}кг`
              : '';
          return `${ex.title.slice(0, 28)} (${ex.sets?.length ?? 0}с${bestWeight})`;
        })
        .join(', ');
      const volumeText =
        isValidNumber(workout.totalVolumeKg) && workout.totalVolumeKg > 0
          ? `${Math.round(workout.totalVolumeKg).toLocaleString('bg-BG')}кг`
          : 'ТТ/кардио';
      lines.push(
        `  * ${workout.date} ${workout.title.slice(0, 32)}: ${workout.totalSets}с, ${volumeText}${
          topExercises ? ` | ${topExercises}` : ''
        }`
      );
    }
  } else {
    lines.push('- Тренировки Hevy: няма данни');
  }

  return capBiometricContext(lines, MAX_BIOMETRIC_CONTEXT_CHARS);
}

function isSafeHttpUrl(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractGroundingSources(candidate: GeminiCandidate | undefined): LiveAiCoachSource[] {
  const chunks = candidate?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks) || chunks.length === 0) return [];

  const seenUris = new Set<string>();
  const sources: LiveAiCoachSource[] = [];

  for (const chunk of chunks) {
    const rawUri = chunk?.web?.uri?.trim();
    if (!rawUri || !isSafeHttpUrl(rawUri)) continue;

    const normalizedKey = rawUri.toLowerCase();
    if (seenUris.has(normalizedKey)) continue;
    seenUris.add(normalizedKey);

    const rawTitle = chunk?.web?.title?.trim();
    let fallbackHost = rawUri;
    try {
      fallbackHost = new URL(rawUri).hostname.replace(/^www\./, '');
    } catch {
      fallbackHost = rawUri;
    }

    sources.push({
      title: rawTitle && rawTitle.length > 0 ? rawTitle : fallbackHost,
      uri: rawUri,
    });
  }

  return sources;
}

function extractServerErrorMessage(
  data: GeminiGenerateContentResponse | null,
  rawText: string,
  statusText: string
): string {
  const apiMessage = data?.error?.message?.trim();
  if (apiMessage) return apiMessage;

  const trimmedBody = rawText.trim();
  if (trimmedBody) return trimmedBody.slice(0, 1000);

  return statusText.trim() || 'Сървърът не върна текст на грешката.';
}

export function sanitizeGeminiApiKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 256);
  return trimmed.length > 0 ? trimmed : undefined;
}

function isValidLiveCoachMode(value: unknown): value is LiveAiCoachMode {
  return (
    value === 'training' ||
    value === 'lover' ||
    value === 'recovery' ||
    value === 'research'
  );
}

export function sanitizeSavedCoachProtocols(
  raw: unknown
): SavedCoachProtocol[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: SavedCoachProtocol[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
    const date = typeof obj.date === 'string' ? obj.date.trim().slice(0, 40) : '';
    const mode = obj.mode;
    const question =
      typeof obj.question === 'string' ? obj.question.trim().slice(0, 4000) : '';
    const answer =
      typeof obj.answer === 'string' ? obj.answer.trim().slice(0, 30000) : '';

    if (!id || !date || !isValidLiveCoachMode(mode) || !question || !answer) {
      continue;
    }
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    let sources: LiveAiCoachSource[] | undefined;
    if (Array.isArray(obj.sources)) {
      const validSources: LiveAiCoachSource[] = [];
      const seenUris = new Set<string>();
      for (const src of obj.sources) {
        if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
        const srcObj = src as Record<string, unknown>;
        const uri = typeof srcObj.uri === 'string' ? srcObj.uri.trim() : '';
        if (!uri || !isSafeHttpUrl(uri)) continue;
        const norm = uri.toLowerCase();
        if (seenUris.has(norm)) continue;
        seenUris.add(norm);
        const title =
          typeof srcObj.title === 'string' && srcObj.title.trim()
            ? srcObj.title.trim().slice(0, 240)
            : uri;
        validSources.push({ title, uri });
      }
      if (validSources.length > 0) {
        sources = validSources;
      }
    }

    cleaned.push({
      id,
      date,
      mode,
      question,
      answer,
      ...(sources ? { sources } : {}),
    });
  }

  return cleaned.length > 0 ? cleaned.slice(0, 200) : undefined;
}

interface GeminiHttpAttempt {
  ok: boolean;
  status: number;
  statusText: string;
  rawText: string;
  data: GeminiGenerateContentResponse | null;
  retryAfterSeconds?: number;
}

function isRateLimitAttempt(attempt: GeminiHttpAttempt): boolean {
  return (
    attempt.status === 429 ||
    attempt.data?.error?.status === 'RESOURCE_EXHAUSTED'
  );
}

function isApiKeyErrorAttempt(attempt: GeminiHttpAttempt): boolean {
  const msg = attempt.data?.error?.message ?? '';
  return attempt.status === 400 && /api[\s_]*key/i.test(msg);
}

async function postGenerateContent(
  model: string,
  cleanApiKey: string,
  requestBody: Record<string, unknown>,
  signal?: AbortSignal
): Promise<GeminiHttpAttempt> {
  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  let response: Response;
  try {
    response = await fetch(
      `${endpoint}?key=${encodeURIComponent(cleanApiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal,
      }
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Заявката към AI треньора беше прекъсната.');
    }
    const detail =
      err instanceof Error ? err.message || err.name : String(err);
    throw new GeminiApiError({
      serverMessage: detail || 'Неизвестна мрежова грешка при fetch заявката.',
    });
  }

  let rawText = '';
  try {
    rawText = await response.text();
  } catch (err) {
    const readDetail = err instanceof Error ? err.message : String(err);
    throw new GeminiApiError({
      httpStatus: response.status,
      apiStatus: response.statusText || undefined,
      serverMessage: `Грешка при четене на отговора от сървъра: ${readDetail}`,
    });
  }

  let data: GeminiGenerateContentResponse | null = null;
  if (rawText.trim()) {
    try {
      data = JSON.parse(rawText) as GeminiGenerateContentResponse;
    } catch {
      data = null;
    }
  }

  const retryAfterSeconds = extractRetryAfterSeconds(
    data?.error?.message ?? rawText,
    data?.error?.details,
    response.headers.get('retry-after')
  );

  return {
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    rawText,
    data,
    retryAfterSeconds,
  };
}

const GEMINI_MENTOR_OPEN_TAG = '[[GEMINI_LEARNED_JSON]]';
const GEMINI_MENTOR_CLOSE_TAG = '[[/GEMINI_LEARNED_JSON]]';

const GEMINI_MENTOR_DISTILLATION_INSTRUCTION = [
  'РЕЖИМ „GEMINI МЕНТОР & ДИСТИЛАЦИЯ“:',
  'Локалната база знания има ниска увереност за този въпрос. Дай максимално прецизен, практичен и научно обоснован отговор на български.',
  'СЛЕД основния си отговор добави на нов ред следния машинно четим блок с 1 до 5 най-ценни, детайлни научни или лични урока (валиден JSON масив, без markdown ограждения):',
  `${GEMINI_MENTOR_OPEN_TAG} [{"domain":"sport|health|sexology_love","topic":"кратка тема","title":"кратко заглавие","summary":"конкретен научен/практически извод с числа, механизми и дози до 600 знака","detailedNotes":"разширено обяснение с протокол до 1500 знака","keyTakeaways":["конкретна стъпка или доза 1","конкретен извод 2"],"keywords":["ключова1","ключова2"],"isPersonalRule":false}] ${GEMINI_MENTOR_CLOSE_TAG}`,
  'Постави "isPersonalRule": true само ако урокът е специфично лично правило за потребителя; иначе false.',
].join('\n');

const VALID_MENTOR_DOMAINS = new Set<ExpertDomain>(['sport', 'health', 'sexology_love']);

/**
 * Safely parses & strips [[GEMINI_LEARNED_JSON]]...[[/GEMINI_LEARNED_JSON]] from a Gemini reply.
 * Supports up to 5 detailed lessons per reply (summary up to 600 chars + detailedNotes + keyTakeaways).
 */
export function parseGeminiMentorResponse(
  rawText: string,
  fallbackDomain: ExpertDomain = 'health',
): { cleanAnswer: string; learnedLessons: GeminiMentorLesson[] } {
  const openIdx = rawText.indexOf(GEMINI_MENTOR_OPEN_TAG);
  if (openIdx < 0) {
    return { cleanAnswer: rawText.trim(), learnedLessons: [] };
  }

  const closeIdx = rawText.indexOf(GEMINI_MENTOR_CLOSE_TAG, openIdx + GEMINI_MENTOR_OPEN_TAG.length);
  const jsonSlice =
    closeIdx >= 0
      ? rawText.slice(openIdx + GEMINI_MENTOR_OPEN_TAG.length, closeIdx).trim()
      : rawText.slice(openIdx + GEMINI_MENTOR_OPEN_TAG.length).trim();

  const beforeTag = rawText.slice(0, openIdx).trim();
  const afterTag =
    closeIdx >= 0 ? rawText.slice(closeIdx + GEMINI_MENTOR_CLOSE_TAG.length).trim() : '';
  const cleanAnswer = [beforeTag, afterTag].filter(Boolean).join('\n\n').trim();

  const learnedLessons: GeminiMentorLesson[] = [];
  try {
    const cleanedJson = jsonSlice
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJson) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { lessons?: unknown }).lessons)
        ? (parsed as { lessons: unknown[] }).lessons
        : [parsed];

    for (const item of arr) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 180) : '';
      const summary = typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 600) : '';
      if (!title || !summary) continue;

      const rawDomain = typeof obj.domain === 'string' ? obj.domain.trim() : '';
      const domain: ExpertDomain = VALID_MENTOR_DOMAINS.has(rawDomain as ExpertDomain)
        ? (rawDomain as ExpertDomain)
        : fallbackDomain;
      const topic =
        typeof obj.topic === 'string' && obj.topic.trim()
          ? obj.topic.trim().slice(0, 100)
          : title.slice(0, 80);
      const detailedNotes =
        typeof obj.detailedNotes === 'string' && obj.detailedNotes.trim()
          ? obj.detailedNotes.trim().slice(0, 1500)
          : undefined;
      const keyTakeaways = Array.isArray(obj.keyTakeaways)
        ? Array.from(
            new Set(
              obj.keyTakeaways
                .filter((t): t is string => typeof t === 'string')
                .map((t) => t.trim().slice(0, 260))
                .filter(Boolean),
            ),
          ).slice(0, 5)
        : undefined;
      const rawKeywords = Array.isArray(obj.keywords)
        ? obj.keywords
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim().toLowerCase().slice(0, 32))
            .filter(Boolean)
        : [];
      const keywords =
        rawKeywords.length > 0
          ? Array.from(new Set(rawKeywords)).slice(0, 14)
          : extractLocalKeywords(`${topic} ${title} ${summary}`);
      const isPersonalRule = obj.isPersonalRule === true || obj.isPersonal === true;

      learnedLessons.push({
        domain,
        topic,
        title,
        summary,
        ...(detailedNotes ? { detailedNotes } : {}),
        ...(keyTakeaways && keyTakeaways.length > 0 ? { keyTakeaways } : {}),
        keywords,
        isPersonalRule,
      });
      if (learnedLessons.length >= 5) break;
    }
  } catch {
    // Malformed JSON from model never breaks the chat response
  }

  return {
    cleanAnswer: cleanAnswer || rawText.replace(GEMINI_MENTOR_OPEN_TAG, '').replace(GEMINI_MENTOR_CLOSE_TAG, '').trim(),
    learnedLessons,
  };
}

function isRetryableFallbackAttempt(attempt: GeminiHttpAttempt): boolean {
  return (
    isRateLimitAttempt(attempt) ||
    attempt.status === 503 ||
    attempt.status === 502 ||
    attempt.status === 500 ||
    attempt.status === 504 ||
    (attempt.status === 400 && !isApiKeyErrorAttempt(attempt)) ||
    attempt.status === 404
  );
}

export interface CallGeminiWaterfallTextParams {
  apiKey: string;
  systemInstruction: string;
  contents: Array<{
    role: 'user' | 'model';
    parts: Array<{ text: string }>;
  }>;
  preferProModel?: boolean;
  modelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  onQuotaStateChange?: (next: ApiQuotaState) => void;
  generationConfig?: {
    temperature?: number;
    maxOutputTokens?: number;
    responseMimeType?: string;
  };
  signal?: AbortSignal;
}

export interface CallGeminiWaterfallTextResult {
  text: string;
  modelName: string;
  requestedModelId?: string;
  switchedFromModel?: string;
  fallbackUsed: boolean;
  attemptedModels: string[];
}

/**
 * Shared free-tier Gemini REST waterfall helper (strictly NO paid `google_search` tool).
 * Respects manual/auto model selection, fallback toggle, and records per-model quota usage.
 */
export async function callGeminiWaterfallText({
  apiKey,
  systemInstruction,
  contents,
  preferProModel = false,
  modelSelection,
  apiQuotaState,
  onQuotaStateChange,
  generationConfig,
  signal,
}: CallGeminiWaterfallTextParams): Promise<CallGeminiWaterfallTextResult> {
  const cleanApiKey = (apiKey ?? '').trim();
  if (!cleanApiKey) {
    throw new Error('Липсва Gemini API ключ.');
  }

  const baseRequestBody: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: systemInstruction }],
    },
    contents,
    ...(generationConfig ? { generationConfig } : {}),
  };

  let workingQuotaState: ApiQuotaState = apiQuotaState ?? loadLocalApiQuotaState();
  const executionPlan = resolveModelExecutionOrder({
    selection: modelSelection,
    quotaState: workingQuotaState,
    preferProModel,
  });
  const fallbackModels = executionPlan.modelsToTry;
  const attempts: GeminiHttpAttempt[] = [];
  const attemptedModels: string[] = [];
  let attempt: GeminiHttpAttempt | null = null;
  let modelUsed = fallbackModels[0];
  let successfulAttemptIndex = 0;

  const inputChars =
    systemInstruction.length +
    contents.reduce(
      (sum, c) => sum + c.parts.reduce((ps, p) => ps + (p.text?.length ?? 0), 0),
      0,
    );

  for (let i = 0; i < fallbackModels.length; i += 1) {
    const modelName = fallbackModels[i];
    modelUsed = modelName;
    attemptedModels.push(modelName);
    attempt = await postGenerateContent(modelName, cleanApiKey, baseRequestBody, signal);
    attempts.push(attempt);

    if (attempt.ok) {
      successfulAttemptIndex = i;
      break;
    }

    const errMsg = extractServerErrorMessage(
      attempt.data,
      attempt.rawText,
      attempt.statusText,
    );
    workingQuotaState = saveLocalApiQuotaState(
      recordModelError(workingQuotaState, modelName, {
        httpStatus: attempt.status,
        retryAfterSeconds: attempt.retryAfterSeconds,
        errorMessage: errMsg,
      }),
    );
    onQuotaStateChange?.(workingQuotaState);

    if (!isRetryableFallbackAttempt(attempt)) break;
    if (!executionPlan.allowFallbackOnLimit) break;
  }

  if (!attempt || !attempt.ok) {
    const lastAttempt = attempt ?? attempts[attempts.length - 1];
    const allAttemptsRateLimited =
      attempts.length > 0 && attempts.every((item) => isRateLimitAttempt(item));

    const parsedRetrySeconds = [...attempts]
      .reverse()
      .find((item) => item.retryAfterSeconds !== undefined)?.retryAfterSeconds;

    if (executionPlan.mode === 'manual' && !executionPlan.allowFallbackOnLimit) {
      const apiStatus =
        lastAttempt?.data?.error?.status?.trim() ||
        lastAttempt?.statusText?.trim() ||
        undefined;
      const serverMessage = lastAttempt
        ? extractServerErrorMessage(
            lastAttempt.data,
            lastAttempt.rawText,
            lastAttempt.statusText,
          )
        : 'Няма отговор от Gemini API.';
      throw new GeminiApiError({
        httpStatus: lastAttempt?.status,
        apiStatus,
        serverMessage: `Избраният модел (${executionPlan.requestedModelId}) върна грешка/лимит (автоматичното превключване е изключено): ${serverMessage}`,
        retryAfterSeconds: lastAttempt?.retryAfterSeconds,
      });
    }

    if (allAttemptsRateLimited) {
      throw new GeminiApiError({
        httpStatus: 429,
        apiStatus: 'RESOURCE_EXHAUSTED',
        serverMessage: RATE_LIMIT_EXHAUSTED_MESSAGE,
        retryAfterSeconds: parsedRetrySeconds ?? 60,
      });
    }

    const apiStatus =
      lastAttempt?.data?.error?.status?.trim() ||
      lastAttempt?.statusText?.trim() ||
      undefined;
    const serverMessage = lastAttempt
      ? extractServerErrorMessage(
          lastAttempt.data,
          lastAttempt.rawText,
          lastAttempt.statusText,
        )
      : 'Няма отговор от Gemini API.';
    throw new GeminiApiError({
      httpStatus: lastAttempt?.status,
      apiStatus,
      serverMessage,
      retryAfterSeconds: lastAttempt?.retryAfterSeconds,
    });
  }

  if (!attempt.data) {
    throw new GeminiApiError({
      httpStatus: attempt.status,
      apiStatus: attempt.statusText || undefined,
      serverMessage: attempt.rawText.trim()
        ? `Невалиден JSON отговор от Gemini API: ${attempt.rawText.trim().slice(0, 500)}`
        : 'Сървърът върна празен отговор.',
    });
  }

  const candidate = attempt.data?.candidates?.[0];
  const rawText = (candidate?.content?.parts ?? [])
    .map((part) => (typeof part.text === 'string' ? part.text : ''))
    .join('')
    .trim();

  if (!rawText) {
    const blockReason = attempt.data?.promptFeedback?.blockReason ?? candidate?.finishReason;
    throw new Error(
      blockReason
        ? `Gemini не върна отговор (причина: ${blockReason}).`
        : 'Gemini върна празен отговор.',
    );
  }

  const tokensEst = estimateTokensFromText(rawText) + Math.max(1, Math.ceil(inputChars / 3));
  workingQuotaState = saveLocalApiQuotaState(
    recordModelSuccess(workingQuotaState, modelUsed, tokensEst),
  );
  onQuotaStateChange?.(workingQuotaState);

  const switchedFromModel =
    successfulAttemptIndex > 0 && executionPlan.requestedModelId !== modelUsed
      ? executionPlan.requestedModelId
      : undefined;

  return {
    text: rawText,
    modelName: modelUsed,
    requestedModelId: executionPlan.requestedModelId,
    ...(switchedFromModel ? { switchedFromModel } : {}),
    fallbackUsed: successfulAttemptIndex > 0,
    attemptedModels,
  };
}

/**
 * Calls Gemini v1beta (100% Free-Tier compatible — NO paid `google_search` tool)
 * with resilient automatic fallback on HTTP 503/502/500/429/400 across:
 * 1) gemini-3.5-flash-lite
 * 2) gemini-2.5-flash-lite
 * 3) gemini-2.5-flash
 * Supports multimodal inline images, expert domains, IndexedDB scientific context, and Gemini Mentor distillation.
 */
export async function askLiveAiCoach({
  apiKey,
  mode,
  question,
  history = [],
  dailyLogs = [],
  hevyWorkouts = [],
  illnessEpisodes = [],
  intradayHealthCheckins = [],
  painInjuries = [],
  localBrainRules = [],
  webKnowledge = [],
  expertDomain = 'auto',
  images = [],
  mentorMode = false,
  confidenceScore,
  includeBiometricContext = true,
  toneMode = 'human',
  deepMode = false,
  preferProModel = false,
  modelSelection,
  apiQuotaState,
  onQuotaStateChange,
  extraContextBlock,
  signal,
}: AskLiveAiCoachParams): Promise<AskLiveAiCoachResult> {
  const cleanApiKey = (apiKey ?? '').trim();
  if (!cleanApiKey) {
    throw new Error('Липсва Gemini API ключ. Въведи валиден API ключ, за да използваш AI треньора.');
  }

  const cleanQuestion = question.trim();
  const validImages = (images ?? [])
    .filter((img) => Boolean(img && typeof img.base64 === 'string' && img.base64.trim()))
    .slice(0, 4);

  if (!cleanQuestion && validImages.length === 0) {
    throw new Error('Въведи въпрос или прикачи снимка за AI треньора.');
  }

  const effectiveQuestion =
    cleanQuestion ||
    'Анализирай прикачената снимка обективно и дай конкретни, практични препоръки.';

  const contextSummary = includeBiometricContext
    ? buildUserBiometricContext(
        dailyLogs,
        hevyWorkouts,
        illnessEpisodes,
        intradayHealthCheckins,
        undefined,
        painInjuries
      )
    : '';

  const domainSpec = buildExpertDomainSystemPrompt(
    expertDomain,
    effectiveQuestion,
    validImages.length > 0,
  );

  const relevantLocalRules = retrieveRelevantRules(
    effectiveQuestion,
    expertDomain === 'auto' ? domainSpec.primaryDomain : expertDomain,
    localBrainRules,
    12,
  );
  const localMemoryBlock = formatLocalMemoryContextBlock(relevantLocalRules);
  const webKnowledgeBlock = formatWebKnowledgeContextBlock(webKnowledge.slice(0, 10));
  const rolePrompt = MODE_SYSTEM_PROMPTS[mode] ?? MODE_SYSTEM_PROMPTS.training;
  const effectiveTone: AiToneMode =
    toneMode === 'balanced' || toneMode === 'scientific' ? toneMode : 'human';
  const toneBlock = buildToneSystemInstruction(effectiveTone);

  const systemPromptSections = [
    rolePrompt,
    '',
    domainSpec.promptBlock,
    '',
    toneBlock,
    '',
    SHARED_COACH_RULES,
  ];
  if (deepMode) {
    systemPromptSections.push('', buildInternalCriticInstruction());
  }
  if (localMemoryBlock) {
    systemPromptSections.push('', localMemoryBlock);
  }
  if (webKnowledgeBlock) {
    systemPromptSections.push('', webKnowledgeBlock);
  }
  if (extraContextBlock && extraContextBlock.trim()) {
    systemPromptSections.push('', extraContextBlock.trim());
  }
  if (includeBiometricContext && contextSummary) {
    systemPromptSections.push(
      '',
      'РЕАЛНИ ДАННИ НА ПОТРЕБИТЕЛЯ (използвай ги автоматично, когато са релевантни):',
      contextSummary,
    );
  }
  if (mentorMode) {
    systemPromptSections.push('', GEMINI_MENTOR_DISTILLATION_INSTRUCTION);
  }
  const fullSystemPrompt = systemPromptSections.join('\n');

  const sanitizedHistory = history
    .slice(-MAX_HISTORY_MESSAGES)
    .map((msg) => {
      const text = (msg.text ?? msg.content ?? '').trim();
      const role: 'user' | 'model' = msg.role === 'user' ? 'user' : 'model';
      return { role, text };
    })
    .filter((msg) => msg.text.length > 0);

  const userParts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: effectiveQuestion }];

  for (const img of validImages) {
    userParts.push({
      inlineData: {
        mimeType: img.mimeType || 'image/jpeg',
        data: img.base64,
      },
    });
  }

  const contents = [
    ...sanitizedHistory.map((msg) => ({
      role: msg.role,
      parts: [{ text: msg.text }],
    })),
    {
      role: 'user' as const,
      parts: userParts,
    },
  ];

  // Free-tier compatible payload (strictly NO `tools: [{ google_search: {} }]`)
  const baseRequestBody = {
    system_instruction: {
      parts: [{ text: fullSystemPrompt }],
    },
    contents,
  };

  let workingQuotaState: ApiQuotaState = apiQuotaState ?? loadLocalApiQuotaState();
  const executionPlan = resolveModelExecutionOrder({
    selection: modelSelection,
    quotaState: workingQuotaState,
    preferProModel,
  });
  const fallbackModels = executionPlan.modelsToTry;
  const attempts: GeminiHttpAttempt[] = [];
  const attemptedModels: string[] = [];
  let attempt: GeminiHttpAttempt | null = null;
  let modelUsed = fallbackModels[0];
  let successfulAttemptIndex = 0;

  for (let i = 0; i < fallbackModels.length; i += 1) {
    const modelName = fallbackModels[i];
    modelUsed = modelName;
    attemptedModels.push(modelName);
    attempt = await postGenerateContent(modelName, cleanApiKey, baseRequestBody, signal);
    attempts.push(attempt);

    if (attempt.ok) {
      successfulAttemptIndex = i;
      break;
    }

    const errMsg = extractServerErrorMessage(
      attempt.data,
      attempt.rawText,
      attempt.statusText,
    );
    workingQuotaState = saveLocalApiQuotaState(
      recordModelError(workingQuotaState, modelName, {
        httpStatus: attempt.status,
        retryAfterSeconds: attempt.retryAfterSeconds,
        errorMessage: errMsg,
      }),
    );
    onQuotaStateChange?.(workingQuotaState);

    if (!isRetryableFallbackAttempt(attempt)) break;
    if (!executionPlan.allowFallbackOnLimit) break;
  }

  if (!attempt || !attempt.ok) {
    const lastAttempt = attempt ?? attempts[attempts.length - 1];
    const allAttemptsRateLimited =
      attempts.length > 0 && attempts.every((item) => isRateLimitAttempt(item));

    const parsedRetrySeconds = [...attempts]
      .reverse()
      .find((item) => item.retryAfterSeconds !== undefined)?.retryAfterSeconds;

    if (executionPlan.mode === 'manual' && !executionPlan.allowFallbackOnLimit) {
      const apiStatus =
        lastAttempt?.data?.error?.status?.trim() ||
        lastAttempt?.statusText?.trim() ||
        undefined;
      const serverMessage = lastAttempt
        ? extractServerErrorMessage(
            lastAttempt.data,
            lastAttempt.rawText,
            lastAttempt.statusText,
          )
        : 'Няма отговор от Gemini API.';
      throw new GeminiApiError({
        httpStatus: lastAttempt?.status,
        apiStatus,
        serverMessage: `Избраният модел (${executionPlan.requestedModelId}) върна грешка/лимит (автоматичното превключване е изключено): ${serverMessage}`,
        retryAfterSeconds: lastAttempt?.retryAfterSeconds,
      });
    }

    if (allAttemptsRateLimited) {
      throw new GeminiApiError({
        httpStatus: 429,
        apiStatus: 'RESOURCE_EXHAUSTED',
        serverMessage: RATE_LIMIT_EXHAUSTED_MESSAGE,
        retryAfterSeconds: parsedRetrySeconds ?? 60,
      });
    }

    const apiStatus =
      lastAttempt?.data?.error?.status?.trim() ||
      lastAttempt?.statusText?.trim() ||
      undefined;
    const serverMessage = lastAttempt
      ? extractServerErrorMessage(
          lastAttempt.data,
          lastAttempt.rawText,
          lastAttempt.statusText,
        )
      : 'Няма отговор от Gemini API.';
    throw new GeminiApiError({
      httpStatus: lastAttempt?.status,
      apiStatus,
      serverMessage,
      retryAfterSeconds: lastAttempt?.retryAfterSeconds,
    });
  }

  if (!attempt.data) {
    throw new GeminiApiError({
      httpStatus: attempt.status,
      apiStatus: attempt.statusText || undefined,
      serverMessage: attempt.rawText.trim()
        ? `Невалиден JSON отговор от Gemini API: ${attempt.rawText.trim().slice(0, 500)}`
        : 'Сървърът върна празен отговор.',
    });
  }

  const data = attempt.data;
  const candidate = data?.candidates?.[0];
  const rawAnswerText = (candidate?.content?.parts ?? [])
    .map((part) => (typeof part.text === 'string' ? part.text : ''))
    .join('')
    .trim();

  if (!rawAnswerText) {
    const blockReason = data?.promptFeedback?.blockReason ?? candidate?.finishReason;
    if (blockReason) {
      throw new Error(
        `Gemini не върна отговор (причина: ${blockReason}). Преформулирай въпроса по-конкретно.`,
      );
    }
    throw new Error('Gemini върна празен отговор. Опитай отново.');
  }

  const estTokens =
    estimateTokensFromText(fullSystemPrompt) +
    estimateTokensFromText(effectiveQuestion) +
    estimateTokensFromText(rawAnswerText) +
    validImages.length * 260;
  workingQuotaState = saveLocalApiQuotaState(
    recordModelSuccess(workingQuotaState, modelUsed, estTokens),
  );
  onQuotaStateChange?.(workingQuotaState);

  const parsedMentor = parseGeminiMentorResponse(rawAnswerText, domainSpec.primaryDomain);
  const sources: LiveAiCoachSource[] = [
    ...extractGroundingSources(candidate),
    ...webKnowledge
      .filter((wk) => Boolean(wk.url))
      .slice(0, 5)
      .map((wk) => ({
        title: `[${wk.sourceName}${wk.year ? ` ${wk.year}` : ''}] ${wk.title}`,
        uri: wk.url,
      })),
  ];

  const switchedFromModel =
    successfulAttemptIndex > 0 && executionPlan.requestedModelId !== modelUsed
      ? executionPlan.requestedModelId
      : undefined;

  return {
    answer: parsedMentor.cleanAnswer,
    sources,
    contextSummary,
    usedRuleIds: relevantLocalRules.map((r) => r.id),
    usedWebKnowledgeIds: webKnowledge.map((w) => w.id),
    detectedDomain: domainSpec.primaryDomain,
    mentorConsulted: mentorMode,
    confidenceScore,
    learnedLessons: parsedMentor.learnedLessons,
    modelUsed,
    requestedModelId: executionPlan.requestedModelId,
    ...(switchedFromModel ? { switchedFromModel } : {}),
    fallbackUsed: successfulAttemptIndex > 0,
    attemptedModels,
    toneUsed: effectiveTone,
  };
}

/**
 * Part 5 dedicated helper: invokes single-call Gemini Mentor distillation when confidence < 60%
 * or when the user explicitly requests "Питай Gemini директно".
 */
export async function consultGeminiOnUncertainty(
  params: Omit<AskLiveAiCoachParams, 'mentorMode'>,
): Promise<AskLiveAiCoachResult> {
  return askLiveAiCoach({
    ...params,
    mentorMode: true,
  });
}

export const DEFAULT_GEMINI_APP_URL = 'https://gemini.google.com/app';

export const EXTERNAL_GEMINI_SYNC_SUMMARY_LINE =
  'В края на отговора добави блок от 2–3 сбити реда с най-важното, което да запазя в личната си база.';

export type ExternalGeminiPacketType = 'coach' | 'dating';
export type ExternalGeminiPacketMode = 'update' | 'full';

export interface BuildExternalGeminiPacketParams {
  type: ExternalGeminiPacketType;
  mode: ExternalGeminiPacketMode;
  dailyLogs?: DailyBiometricLog[];
  hevyWorkouts?: HevyWorkout[];
  profile?: DatingProfile;
  userDraftText?: string;
  requestSyncSummary?: boolean;
  localBrainRules?: LocalBrainRule[];
  coachMode?: LiveAiCoachMode;
}

/**
 * Sanitizes an external Gemini chat URL (supports https/http; auto-prepends https:// if omitted).
 */
export function sanitizeExternalGeminiUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 600);
  if (!trimmed) return undefined;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function resolveExternalGeminiTargetUrl(savedUrl?: string): string {
  return sanitizeExternalGeminiUrl(savedUrl) ?? DEFAULT_GEMINI_APP_URL;
}

export function sanitizeDatingProfiles(raw: unknown): DatingProfile[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: DatingProfile[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 120) : '';
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);

    const stage =
      typeof obj.stage === 'string' && obj.stage.trim()
        ? obj.stage.trim().slice(0, 80)
        : 'Запознанство';
    const memoryContext =
      typeof obj.memoryContext === 'string'
        ? obj.memoryContext.trim().slice(0, 20_000)
        : '';
    const intimacyNotes =
      typeof obj.intimacyNotes === 'string' && obj.intimacyNotes.trim()
        ? obj.intimacyNotes.trim().slice(0, 8_000)
        : undefined;
    const externalGeminiChatUrl = sanitizeExternalGeminiUrl(
      obj.externalGeminiChatUrl
    );
    const updatedAt =
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 40)
        : undefined;

    let notes: DatingProfileNote[] | undefined;
    if (Array.isArray(obj.notes)) {
      const seenNoteIds = new Set<string>();
      const validNotes: DatingProfileNote[] = [];
      for (const rawNote of obj.notes) {
        if (!rawNote || typeof rawNote !== 'object' || Array.isArray(rawNote)) {
          continue;
        }
        const nObj = rawNote as Record<string, unknown>;
        const noteId =
          typeof nObj.id === 'string' ? nObj.id.trim().slice(0, 120) : '';
        const date =
          typeof nObj.date === 'string' && nObj.date.trim()
            ? nObj.date.trim().slice(0, 40)
            : getLocalTodayIso();
        const text =
          typeof nObj.text === 'string' ? nObj.text.trim().slice(0, 4000) : '';
        if (!noteId || !text || seenNoteIds.has(noteId)) continue;
        seenNoteIds.add(noteId);

        const important = typeof nObj.important === 'boolean' ? nObj.important : undefined;
        const source =
          nObj.source === 'gemini' || nObj.source === 'manual'
            ? nObj.source
            : undefined;

        validNotes.push({
          id: noteId,
          date,
          text,
          ...(important !== undefined ? { important } : {}),
          ...(source !== undefined ? { source } : {}),
        });
      }
      if (validNotes.length > 0) {
        notes = validNotes.slice(0, 100);
      }
    }

    let interactions: DatingProfileInteraction[] | undefined;
    if (Array.isArray(obj.interactions)) {
      const seenInteractionIds = new Set<string>();
      const validInteractions: DatingProfileInteraction[] = [];
      for (const rawInteraction of obj.interactions) {
        if (
          !rawInteraction ||
          typeof rawInteraction !== 'object' ||
          Array.isArray(rawInteraction)
        ) {
          continue;
        }
        const iObj = rawInteraction as Record<string, unknown>;
        const interactionId =
          typeof iObj.id === 'string' ? iObj.id.trim().slice(0, 120) : '';
        const date =
          typeof iObj.date === 'string' && iObj.date.trim()
            ? iObj.date.trim().slice(0, 40)
            : getLocalTodayIso();
        const initiator: DatingInteractionInitiator | null =
          iObj.initiator === 'me' ||
          iObj.initiator === 'her' ||
          iObj.initiator === 'mutual'
            ? iObj.initiator
            : null;
        const suggestedMeetup: DatingInteractionMeetupSuggestion | null =
          iObj.suggestedMeetup === 'me' ||
          iObj.suggestedMeetup === 'her' ||
          iObj.suggestedMeetup === 'none'
            ? iObj.suggestedMeetup
            : null;
        const effortLevel: DatingInteractionEffortLevel | null =
          iObj.effortLevel === 'low' ||
          iObj.effortLevel === 'balanced' ||
          iObj.effortLevel === 'chasing'
            ? iObj.effortLevel
            : null;

        if (
          !interactionId ||
          !initiator ||
          !suggestedMeetup ||
          !effortLevel ||
          seenInteractionIds.has(interactionId)
        ) {
          continue;
        }
        seenInteractionIds.add(interactionId);

        const note =
          typeof iObj.note === 'string' && iObj.note.trim()
            ? iObj.note.trim().slice(0, 400)
            : undefined;

        validInteractions.push({
          id: interactionId,
          date,
          initiator,
          suggestedMeetup,
          effortLevel,
          ...(note ? { note } : {}),
        });
      }
      if (validInteractions.length > 0) {
        interactions = validInteractions.slice(0, 200);
      }
    }

    const flagsTracker = sanitizeFlagsTracker(obj.flagsTracker);

    let aiChatMessages: ChatMessage[] | undefined;
    if (Array.isArray(obj.aiChatMessages)) {
      const validMsgs: ChatMessage[] = [];
      const seenMsgIds = new Set<string>();
      for (const rawMsg of obj.aiChatMessages) {
        if (!rawMsg || typeof rawMsg !== 'object' || Array.isArray(rawMsg)) continue;
        const mObj = rawMsg as Record<string, unknown>;
        const msgId = typeof mObj.id === 'string' ? mObj.id.trim().slice(0, 120) : '';
        const role: 'user' | 'model' | null =
          mObj.role === 'user'
            ? 'user'
            : mObj.role === 'model' || mObj.role === 'assistant'
              ? 'model'
              : null;
        const text = typeof mObj.text === 'string' ? mObj.text.trim().slice(0, 8000) : '';
        if (!msgId || !role || !text || seenMsgIds.has(msgId)) continue;
        seenMsgIds.add(msgId);

        let aiMeta: AiMessageMeta | undefined;
        if (mObj.aiMeta && typeof mObj.aiMeta === 'object' && !Array.isArray(mObj.aiMeta)) {
          const metaObj = mObj.aiMeta as Record<string, unknown>;
          const toneUsed: AiToneMode | undefined =
            metaObj.toneUsed === 'human' ||
            metaObj.toneUsed === 'balanced' ||
            metaObj.toneUsed === 'scientific'
              ? metaObj.toneUsed
              : undefined;
          let routingTrace: AiRoutingTrace | undefined;
          if (
            metaObj.routingTrace &&
            typeof metaObj.routingTrace === 'object' &&
            !Array.isArray(metaObj.routingTrace)
          ) {
            const rt = metaObj.routingTrace as Record<string, unknown>;
            routingTrace = {
              usedInternet: Boolean(rt.usedInternet),
              webSourcesCount: Number.isFinite(Number(rt.webSourcesCount))
                ? Math.max(0, Math.round(Number(rt.webSourcesCount)))
                : 0,
              usedLocalRulesCount: Number.isFinite(Number(rt.usedLocalRulesCount))
                ? Math.max(0, Math.round(Number(rt.usedLocalRulesCount)))
                : 0,
              ...(typeof rt.usedGemini === 'boolean' ? { usedGemini: rt.usedGemini } : {}),
              usedDeepMode: Boolean(rt.usedDeepMode),
              confidenceScore: Number.isFinite(Number(rt.confidenceScore))
                ? Math.max(0, Math.min(100, Math.round(Number(rt.confidenceScore))))
                : 0,
              ...(typeof rt.autoDecisionReason === 'string' && rt.autoDecisionReason.trim()
                ? { autoDecisionReason: rt.autoDecisionReason.trim().slice(0, 500) }
                : {}),
            };
          }
          const answerSource =
            metaObj.answerSource === 'api' || metaObj.answerSource === 'local_db'
              ? metaObj.answerSource
              : undefined;
          aiMeta = {
            usedGemini: Boolean(metaObj.usedGemini),
            ...(answerSource ? { answerSource } : {}),
            ...(typeof metaObj.localSourceDetail === 'string' && metaObj.localSourceDetail.trim()
              ? { localSourceDetail: metaObj.localSourceDetail.trim().slice(0, 160) }
              : {}),
            ...(typeof metaObj.modelName === 'string' && metaObj.modelName.trim()
              ? { modelName: metaObj.modelName.trim().slice(0, 100) }
              : {}),
            ...(typeof metaObj.requestedModelId === 'string' && metaObj.requestedModelId.trim()
              ? { requestedModelId: metaObj.requestedModelId.trim().slice(0, 100) }
              : {}),
            ...(typeof metaObj.switchedFromModel === 'string' && metaObj.switchedFromModel.trim()
              ? { switchedFromModel: metaObj.switchedFromModel.trim().slice(0, 100) }
              : {}),
            ...(typeof metaObj.fallbackUsed === 'boolean'
              ? { fallbackUsed: metaObj.fallbackUsed }
              : {}),
            ...(toneUsed ? { toneUsed } : {}),
            ...(routingTrace ? { routingTrace } : {}),
          };
        }

        validMsgs.push({
          id: msgId,
          role,
          text,
          ...(typeof mObj.timestampHm === 'string' && mObj.timestampHm.trim()
            ? { timestampHm: mObj.timestampHm.trim().slice(0, 16) }
            : {}),
          ...(typeof mObj.createdAt === 'string' && mObj.createdAt.trim()
            ? { createdAt: mObj.createdAt.trim().slice(0, 40) }
            : {}),
          ...(aiMeta ? { aiMeta } : {}),
        });
      }
      if (validMsgs.length > 0) {
        aiChatMessages = validMsgs.slice(-40);
      }
    }

    cleaned.push({
      id,
      name,
      stage,
      memoryContext,
      ...(intimacyNotes ? { intimacyNotes } : {}),
      ...(notes ? { notes } : {}),
      ...(interactions ? { interactions } : {}),
      ...(flagsTracker ? { flagsTracker } : {}),
      ...(externalGeminiChatUrl ? { externalGeminiChatUrl } : {}),
      ...(aiChatMessages ? { aiChatMessages } : {}),
      ...(updatedAt ? { updatedAt } : {}),
    });
  }

  return cleaned.length > 0 ? cleaned.slice(0, 80) : undefined;
}

/**
 * Appends a concise Gemini summary block to a dating profile's memoryContext and
 * records it as an important note so it is persisted in database.json.
 */
export function appendGeminiSummaryToProfile(
  profile: DatingProfile,
  rawSummaryText: string,
  dateIso = getLocalTodayIso()
): DatingProfile {
  const cleanSummary = rawSummaryText.trim();
  if (!cleanSummary) return profile;

  const entryHeader = `[${dateIso} · Gemini]`;
  const block = `${entryHeader} ${cleanSummary}`;
  const prevContext = profile.memoryContext.trim();
  const nextMemoryContext = prevContext ? `${prevContext}\n${block}` : block;

  const newNote: DatingProfileNote = {
    id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    date: dateIso,
    text: cleanSummary,
    important: true,
    source: 'gemini',
  };

  return {
    ...profile,
    memoryContext: nextMemoryContext.slice(0, 20_000),
    notes: [newNote, ...(profile.notes ?? [])].slice(0, 100),
    updatedAt: new Date().toISOString(),
  };
}

function buildCompactTodayUserStateLine(dailyLogs: DailyBiometricLog[]): string {
  const sortedLogsAsc = [...dailyLogs]
    .filter((log) => Boolean(log?.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sortedLogsAsc.length === 0) {
    return 'Моето състояние днес: няма записани биометрични данни.';
  }

  const latest = sortedLogsAsc[sortedLogsAsc.length - 1];
  const parts: string[] = [];

  if (isValidNumber(latest.sleepHours) && latest.sleepHours > 0) {
    parts.push(`Сън ${formatNumber(latest.sleepHours, 1)}ч`);
  }
  if (isValidNumber(latest.hrv) && latest.hrv > 0) {
    parts.push(`HRV ${Math.round(latest.hrv)}ms`);
  }
  if (isValidNumber(latest.restingHr) && latest.restingHr > 0) {
    parts.push(`RHR ${Math.round(latest.restingHr)}bpm`);
  }
  if (isValidNumber(latest.sleepQuality) && latest.sleepQuality > 0) {
    parts.push(`Енергия/свежест ${formatNumber(latest.sleepQuality, 1)}/5`);
  }
  if (isValidNumber(latest.libidoScore) && latest.libidoScore > 0) {
    parts.push(`Либидо ${formatNumber(latest.libidoScore, 1)}/5`);
  }
  if (isValidNumber(latest.steps) && latest.steps > 0) {
    parts.push(`Крачки ${Math.round(latest.steps).toLocaleString('bg-BG')}`);
  }

  if (parts.length === 0) {
    return `Моето състояние днес (${latest.date}): няма измерени показатели за сън/HRV/енергия.`;
  }

  return `Моето състояние днес (${latest.date}): ${parts.join(' | ')}`;
}

function buildCoachUpdateSummary(
  dailyLogs: DailyBiometricLog[],
  hevyWorkouts: HevyWorkout[],
  illnessEpisodes: IllnessEpisode[] = []
): string {
  const sortedLogsAsc = [...dailyLogs]
    .filter((log) => Boolean(log?.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  const sortedWorkoutsDesc = [...hevyWorkouts]
    .filter((w) => Boolean(w?.date))
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.startTime ?? '').localeCompare(a.startTime ?? '');
    });

  const todayIso = getLocalTodayIso();
  const latestLog = sortedLogsAsc[sortedLogsAsc.length - 1] ?? null;
  const anchorDate =
    [todayIso, latestLog?.date ?? null, sortedWorkoutsDesc[0]?.date ?? null]
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? todayIso;

  const recentLogs = sortedLogsAsc.filter((log) => {
    const diff = diffDaysBetweenIso(log.date, anchorDate);
    return diff !== null && diff >= 0 && diff <= 6;
  });
  const effectiveLogs = recentLogs.length > 0 ? recentLogs : sortedLogsAsc.slice(-7);

  const lines: string[] = [`АКТУАЛНИ ДАННИ (${latestLog?.date ?? anchorDate}):`];

  // Sleep + Deep/REM (latest available)
  const latestSleepLog = [...effectiveLogs]
    .reverse()
    .find((l) => isValidNumber(l.sleepHours) && l.sleepHours > 0);
  if (latestSleepLog && isValidNumber(latestSleepLog.sleepHours)) {
    const deepPart =
      isValidNumber(latestSleepLog.deepSleepSecs) && latestSleepLog.deepSleepSecs > 0
        ? `, Deep ${Math.round(latestSleepLog.deepSleepSecs / 60)}м`
        : '';
    const remPart =
      isValidNumber(latestSleepLog.remSleepSecs) && latestSleepLog.remSleepSecs > 0
        ? `, REM ${Math.round(latestSleepLog.remSleepSecs / 60)}м`
        : '';
    lines.push(
      `- Сън: ${formatNumber(latestSleepLog.sleepHours, 2)}ч${deepPart}${remPart}`
    );
  } else {
    lines.push('- Сън: няма данни');
  }

  // HRV, RHR, Steps + Extended Vitals (latest available)
  const effectiveDesc = [...effectiveLogs].reverse();
  const latestHrv = effectiveDesc.find((l) => isValidNumber(l.hrv) && l.hrv > 0)?.hrv;
  const latestRhr = effectiveDesc.find((l) => isValidNumber(l.restingHr) && l.restingHr > 0)?.restingHr;
  const latestSteps = effectiveDesc.find((l) => isValidNumber(l.steps) && l.steps > 0)?.steps;
  const latestTemp = effectiveDesc.find((l) => isValidNumber(l.bodyTempC))?.bodyTempC;
  const latestSpo2 = effectiveDesc.find((l) => isValidNumber(l.spo2Percent))?.spo2Percent;
  const latestResp = effectiveDesc.find((l) => isValidNumber(l.respiratoryRate))?.respiratoryRate;
  const latestBpLog = effectiveDesc.find(
    (l) => isValidNumber(l.bloodPressureSys) && isValidNumber(l.bloodPressureDia)
  );

  const vitalParts: string[] = [];
  if (isValidNumber(latestHrv)) vitalParts.push(`HRV ${Math.round(latestHrv)}ms`);
  if (isValidNumber(latestRhr)) vitalParts.push(`RHR ${Math.round(latestRhr)}bpm`);
  if (isValidNumber(latestTemp)) vitalParts.push(`Темп ${formatNumber(latestTemp, 1)}°C`);
  if (isValidNumber(latestSpo2)) vitalParts.push(`SpO2 ${Math.round(latestSpo2)}%`);
  if (isValidNumber(latestResp)) vitalParts.push(`Дишане ${formatNumber(latestResp, 1)}/мин`);
  if (latestBpLog) {
    vitalParts.push(`Кръвно ${Math.round(latestBpLog.bloodPressureSys!)}/${Math.round(latestBpLog.bloodPressureDia!)}`);
  }
  if (isValidNumber(latestSteps)) {
    vitalParts.push(`Крачки ${Math.round(latestSteps).toLocaleString('bg-BG')}`);
  }
  if (vitalParts.length > 0) {
    lines.push(`- Биометрия: ${vitalParts.join(' | ')}`);
  }

  const activeEpisode = (illnessEpisodes ?? []).find(
    (ep) => ep.status === 'active' || ep.status === 'recovering'
  );
  if (activeEpisode) {
    lines.push(
      `- Активен епизод (${activeEpisode.status}, от ${activeEpisode.startDate}): ${activeEpisode.symptoms.slice(0, 4).join(', ') || activeEpisode.primaryClassification}`
    );
  }

  // Ejaculation streak, libido, morning erection
  const streakInfo = computeDaysSinceLastEjaculation(sortedLogsAsc, anchorDate);
  const latestLibido = [...effectiveLogs]
    .reverse()
    .find((l) => isValidNumber(l.libidoScore) && l.libidoScore > 0)?.libidoScore;
  const latestErection = [...effectiveLogs]
    .reverse()
    .find((l) => l.morningErection !== undefined)?.morningErection;

  const maleParts: string[] = [];
  if (streakInfo.days !== null) {
    maleParts.push(`Без еякулация: ${streakInfo.days}д`);
  }
  if (isValidNumber(latestLibido)) {
    maleParts.push(`Либидо: ${formatNumber(latestLibido, 1)}/5`);
  }
  if (latestErection) {
    maleParts.push(`Сутр. ерекция: ${formatMorningErectionLabel(latestErection)}`);
  }
  if (maleParts.length > 0) {
    lines.push(`- Либидо/Въздържание: ${maleParts.join(' | ')}`);
  }

  // Active stimulants
  const nicotineScan = scanSubstanceAcrossLogs(
    effectiveLogs,
    /(никотин|цигар|вейп|снюс|пауч|пушен|iqos|glo|vape|nicotine|snus|smoke)/i,
    /(без\s+(никотин|цигар|вейп|снюс|пушен)|0\s*(никотин|цигар)|no\s+nicotine|nicotine[-\s]?free|smoke[-\s]?free)/i
  );
  const caffeineScan = scanSubstanceAcrossLogs(
    effectiveLogs,
    /(кофеин|кафе|еспресо|енергийн|ред\s*бул|монстър|pre[-\s]?workout|caffeine|coffee|espresso|energy\s*drink)/i,
    /(без\s+(кофеин|кафе|енергийн)|0\s*(кофеин|кафе)|decaf|безкофеин|no\s+caffeine|caffeine[-\s]?free)/i
  );
  const alcoholScan = scanSubstanceAcrossLogs(
    effectiveLogs,
    /(алкохол|бира|вино|уиски|водка|ракия|джин|ром|коктейл|alcohol|beer|wine|whiskey|vodka)/i,
    /(без\s+(алкохол|бира|вино)|0\s*алкохол|безалкохол|no\s+alcohol|alcohol[-\s]?free|sober)/i
  );
  const vascularDays = effectiveLogs.filter((l) => l.vascularStressors === true).length;

  const stimulantParts: string[] = [];
  if (nicotineScan.activeDays > 0) {
    stimulantParts.push(`Никотин (${nicotineScan.activeDays}д/7д)`);
  }
  if (caffeineScan.activeDays > 0) {
    stimulantParts.push(`Кофеин (${caffeineScan.activeDays}д/7д)`);
  }
  if (alcoholScan.activeDays > 0) {
    stimulantParts.push(`Алкохол (${alcoholScan.activeDays}д/7д)`);
  }
  if (vascularDays > 0) {
    stimulantParts.push(`Съдови стресори (${vascularDays}д/7д)`);
  }
  const latestUpdateLog = effectiveLogs[effectiveLogs.length - 1];
  if (latestUpdateLog?.lastNicotineTime) {
    stimulantParts.push(`Последен никотин ${latestUpdateLog.lastNicotineTime}`);
  }
  if (latestUpdateLog?.lastCaffeineTime) {
    stimulantParts.push(`Последен кофеин ${latestUpdateLog.lastCaffeineTime}`);
  }
  lines.push(
    `- Активни стимуланти: ${stimulantParts.length > 0 ? stimulantParts.join(' | ') : 'няма отбелязани'}`
  );

  const anchorForSummary = latestUpdateLog?.date ?? getLocalTodayIso();
  const vascularSummary = computeVascularPotentialToday({
    dailyLogs,
    hevyWorkouts,
    todayKey: anchorForSummary,
  });
  if (
    vascularSummary.completedHabitsCount > 0 ||
    vascularSummary.todayNicotineTime ||
    vascularSummary.todayCaffeineTime ||
    vascularSummary.heavyWorkout.hasHeavyLowerBodyToday
  ) {
    lines.push(
      `- Простата & кръвоток: Съдов потенциал ${vascularSummary.score}% (${vascularSummary.completedHabitsCount}/${vascularSummary.totalHabits} навика)${
        vascularSummary.heavyWorkout.hasHeavyLowerBodyToday
          ? ' | Тежка тренировка крака/кръст днес'
          : ''
      }`
    );
  }

  // Last 3 workouts in Hevy
  const recentWorkouts = sortedWorkoutsDesc.slice(0, 3);
  if (recentWorkouts.length > 0) {
    lines.push(`- Последни ${recentWorkouts.length} тренировки (Hevy):`);
    for (const workout of recentWorkouts) {
      const volumeText =
        isValidNumber(workout.totalVolumeKg) && workout.totalVolumeKg > 0
          ? `${Math.round(workout.totalVolumeKg).toLocaleString('bg-BG')}кг`
          : 'ТТ/кардио';
      lines.push(
        `  * ${workout.date} ${workout.title.slice(0, 36)} (${workout.totalSets}с, ${volumeText})`
      );
    }
  } else {
    lines.push('- Последни тренировки (Hevy): няма данни');
  }

  return lines.join('\n');
}

function selectLastTwoImportantNotes(notes: DatingProfileNote[] = []): DatingProfileNote[] {
  if (!Array.isArray(notes) || notes.length === 0) return [];
  const sortedDesc = [...notes].sort((a, b) => b.date.localeCompare(a.date));
  const importantOnly = sortedDesc.filter((n) => n.important === true);
  if (importantOnly.length >= 2) {
    return importantOnly.slice(0, 2);
  }
  const selectedIds = new Set(importantOnly.map((n) => n.id));
  const combined = [...importantOnly];
  for (const note of sortedDesc) {
    if (combined.length >= 2) break;
    if (!selectedIds.has(note.id)) {
      combined.push(note);
      selectedIds.add(note.id);
    }
  }
  return combined.slice(0, 2);
}

/**
 * Generates a ready-to-paste context packet for external Gemini Pro chats (0 API cost).
 */
export function buildExternalGeminiPacket({
  type,
  mode,
  dailyLogs = [],
  hevyWorkouts = [],
  profile,
  userDraftText,
  requestSyncSummary = false,
  localBrainRules = [],
  coachMode,
}: BuildExternalGeminiPacketParams): string {
  const sections: string[] = [];
  const cleanDraft = (userDraftText ?? '').trim();
  const relevantLocalRules = retrieveRelevantLocalMemory(
    cleanDraft,
    localBrainRules,
    6,
    type === 'dating' ? 'lover' : coachMode
  );
  const localMemoryBlock = formatLocalMemoryContextBlock(relevantLocalRules);

  if (type === 'coach') {
    const bioBlock =
      mode === 'full'
        ? buildUserBiometricContext(dailyLogs, hevyWorkouts)
        : buildCoachUpdateSummary(dailyLogs, hevyWorkouts);
    sections.push(bioBlock);

    if (localMemoryBlock) {
      sections.push(localMemoryBlock);
    }

    if (cleanDraft) {
      sections.push(`ВЪПРОС:\n${cleanDraft}`);
    }
  } else {
    const profileName = profile?.name?.trim() || 'Профил';
    const profileStage = profile?.stage?.trim() || 'Запознанство';
    const headerLines: string[] = [
      `ПРОФИЛ: ${profileName} | Етап: ${profileStage}`,
      buildCompactTodayUserStateLine(dailyLogs),
    ];
    sections.push(headerLines.join('\n'));

    if (mode === 'full' && profile) {
      const cleanMemory = profile.memoryContext?.trim();
      if (cleanMemory) {
        sections.push(`ПАМЕТ / КОНТЕКСТ:\n${cleanMemory}`);
      }
      const lastTwoNotes = selectLastTwoImportantNotes(profile.notes);
      if (lastTwoNotes.length > 0) {
        const noteLines = lastTwoNotes.map(
          (n) => `- [${n.date}] ${n.text}`
        );
        sections.push(`ПОСЛЕДНИ ВАЖНИ БЕЛЕЖКИ:\n${noteLines.join('\n')}`);
      }
      if (profile.interactions && profile.interactions.length > 0) {
        const rec = computeReciprocitySummary(profile.interactions);
        const warnSuffix = rec.shouldPullHandbrake
          ? ' | ВНИМАНИЕ: 3+ поредни хода са само от мен'
          : '';
        sections.push(
          `РЕЦИПРОЧНОСТ (${rec.totalCount} записа): ${rec.mySharePct}% Ти / ${rec.herSharePct}% Тя (${rec.statusLabel})${warnSuffix}`,
        );
      }
    }

    if (localMemoryBlock) {
      sections.push(localMemoryBlock);
    }

    if (cleanDraft) {
      sections.push(`СИТУАЦИЯ / ВЪПРОС:\n${cleanDraft}`);
    }
  }

  if (requestSyncSummary) {
    sections.push(EXTERNAL_GEMINI_SYNC_SUMMARY_LINE);
  }

  return sections.join('\n\n').trim();
}

export interface LocalDatabaseCoachAnswerResult {
  answer: string;
  usedRuleIds: string[];
  usedWebKnowledgeIds: string[];
  localSourceDetail: string;
  confidenceScore: number;
}

const HEALTH_VITALS_INTENT_RE =
  /(температур|треск|втрис|гърл|кашл|хрем|нос|болен|вирус|грип|настин|лекарств|парацетамол|ибупрофен|нурофен|тайлол|фервекс|аспирин|spo2|кислород|кръвно|vitals|симптом|главобол|лечени)/i;

/**
 * Generates a 100% local Bulgarian Fitness, Health & Vitals answer directly from the site's own
 * database (`database.json` biometrics, Hevy workouts, Vitals 14d baselines, personal rules)
 * and IndexedDB learned knowledge (`webKnowledge`) — strictly 0 API calls and 0 Ollama.
 */
export function buildLocalDatabaseCoachAnswer(params: {
  question: string;
  dailyLogs?: DailyBiometricLog[];
  hevyWorkouts?: HevyWorkout[];
  illnessEpisodes?: IllnessEpisode[];
  intradayHealthCheckins?: IntradayHealthCheckin[];
  localBrainRules?: LocalBrainRule[];
  webKnowledge?: WebKnowledgeItem[];
  expertDomain?: ExpertDomainSelection;
  todayKey?: string;
  detailedGoalsProfile?: import('../types/fitness').DetailedGoalsAndRoutineProfile;
  dailyExecution?: import('../types/fitness').DailyExecutionState;
}): LocalDatabaseCoachAnswerResult {
  const cleanQuestion = params.question.trim();
  const dailyLogs = params.dailyLogs ?? [];
  const hevyWorkouts = params.hevyWorkouts ?? [];
  const illnessEpisodes = params.illnessEpisodes ?? [];
  const intradayCheckins = params.intradayHealthCheckins ?? [];
  const allRules = params.localBrainRules ?? [];
  const matchedStudies = (params.webKnowledge ?? []).slice(0, 4);
  const todayKey =
    params.todayKey ??
    (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();

  const domainForLookup: ExpertDomainSelection =
    params.expertDomain === 'sport' || params.expertDomain === 'health'
      ? params.expertDomain
      : 'auto';

  const matchedRules = retrieveRelevantRules(cleanQuestion, domainForLookup, allRules, 5);
  const vitalsSnapshot = extractLatestVitalsSnapshot(dailyLogs, todayKey);
  const baselines = computeVitalsBaselines(dailyLogs, hevyWorkouts, todayKey);

  const sections: string[] = [];
  const detailParts: string[] = [];

  // 1. If health / symptoms / Vitals query, leverage the local clinical-safety browser engine first
  const isHealthQuery =
    HEALTH_VITALS_INTENT_RE.test(cleanQuestion) ||
    domainForLookup === 'health' ||
    illnessEpisodes.some((ep) => ep.status === 'active');

  if (isHealthQuery) {
    const localHealth = generateLocalBrowserHealthReply({
      userMessage: cleanQuestion,
      vitalsSnapshot,
      baselines,
      intradayCheckins,
      illnessEpisodes,
      localBrainRules: allRules,
      todayKey,
    });
    const cleanedHealthAnswer = localHealth.answerBg
      .split('\n')
      .map((line) =>
        line.length > 2 && line.startsWith('_') && line.endsWith('_')
          ? line.slice(1, -1)
          : line,
      )
      .join('\n');
    sections.push(cleanedHealthAnswer);
    detailParts.push('Vitals 14д');
  }

  // 2. Personal Biometrics & Recent Training Snapshot (from database.json)
  const bioMetrics: string[] = [];
  if (vitalsSnapshot.restingHr !== undefined) {
    const delta =
      baselines.rhrDeltaBpm !== null
        ? ` (${baselines.rhrDeltaBpm >= 0 ? '+' : ''}${baselines.rhrDeltaBpm.toFixed(1)} bpm спрямо 14д)`
        : '';
    bioMetrics.push(`RHR: ${Math.round(vitalsSnapshot.restingHr)} bpm${delta}`);
  }
  if (vitalsSnapshot.hrv !== undefined) {
    const drop =
      baselines.hrvDropPercent !== null
        ? ` (${baselines.hrvDropPercent > 0 ? '-' : '+'}${Math.abs(Math.round(baselines.hrvDropPercent))}% спрямо 14д)`
        : '';
    bioMetrics.push(`HRV: ${Math.round(vitalsSnapshot.hrv)} ms${drop}`);
  }
  if (vitalsSnapshot.sleepHours !== undefined) {
    bioMetrics.push(`Сън: ${vitalsSnapshot.sleepHours.toFixed(1)} ч`);
  }
  if (vitalsSnapshot.bodyTempC !== undefined) {
    bioMetrics.push(`Темп: ${vitalsSnapshot.bodyTempC.toFixed(1)}°C`);
  }

  const latestWeightLog = [...dailyLogs]
    .sort((a, b) => b.date.localeCompare(a.date))
    .find((l) => typeof l.weightKg === 'number' && Number.isFinite(l.weightKg));
  if (latestWeightLog?.weightKg !== undefined) {
    bioMetrics.push(`Тегло: ${latestWeightLog.weightKg.toFixed(1)} кг`);
  }

  const recentWorkouts = [...hevyWorkouts]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  if (!isHealthQuery) {
    if (bioMetrics.length > 0 || recentWorkouts.length > 0) {
      const bioLines: string[] = ['**Твоите актуални данни от базата (database.json):**'];
      if (bioMetrics.length > 0) {
        bioLines.push(`• Биометрия: ${bioMetrics.join(' · ')}`);
      }
      if (recentWorkouts.length > 0) {
        bioLines.push(
          `• Последни тренировки (${recentWorkouts.length}): ${recentWorkouts
            .map((w) => `${w.date} ${w.title} (${w.totalSets} серии, ${Math.round(w.totalVolumeKg)} кг)`)
            .join(' | ')}`,
        );
      }
      sections.push(bioLines.join('\n'));
      detailParts.push('Биометрия & Hevy');
    } else {
      sections.push(
        '**Твоите актуални данни от базата:** Все още няма достатъчно записани биометрични дни или тренировки — попълни Дневния чекин за още по-точни локални препоръки.',
      );
    }
  }

  // 2b. Detailed Goals & Real Daily Routine context (when configured)
  if (params.detailedGoalsProfile) {
    const dp = params.detailedGoalsProfile;
    const goalBits = [
      `Фокус: ${dp.goals.primaryFocus}`,
      `Крачки: ${dp.goals.dailyStepsTarget} (мин. ${dp.goals.minStepsFloor})`,
      `Зала: ${dp.goals.workoutsPerWeekTarget}x/седм (${dp.goals.preferredWorkoutDays.join(', ') || 'гъвкаво'})`,
      `Сън: ${dp.goals.targetSleepHours}ч (${dp.routine.weekdayWakeTime}–${dp.routine.weekdayBedTime})`,
    ];
    const execBit =
      params.dailyExecution && params.dailyExecution.date === todayKey
        ? ` | Днес: режим ${params.dailyExecution.dayType}, отметнати ${params.dailyExecution.completedBlockIds.length} блока${params.dailyExecution.customAdjustmentsNote ? ` („${params.dailyExecution.customAdjustmentsNote}“)` : ''}`
        : '';
    sections.push(`**Подробни цели и реален график:**\n• ${goalBits.join(' · ')}${execBit}`);
    detailParts.push('Цели & График');
  }

  // 3. Matched Personal Rules from Local Brain
  if (matchedRules.length > 0) {
    sections.push(
      [
        `**Съвпадащи лични правила (${matchedRules.length}):**`,
        ...matchedRules.map((r) => `• ${r.text}`),
      ].join('\n'),
    );
    detailParts.push(`${matchedRules.length} правила`);
  }

  // 4. Matched Learned Knowledge from IndexedDB
  if (matchedStudies.length > 0) {
    sections.push(
      [
        `**Релевантни знания от локалната IndexedDB библиотека (${matchedStudies.length}):**`,
        ...matchedStudies.map(
          (s) =>
            `• [${s.sourceName}${s.year ? ` ${s.year}` : ''}] **${s.title}** — ${s.summary.slice(0, 240)}${s.summary.length > 240 ? '…' : ''}`,
        ),
      ].join('\n'),
    );
    detailParts.push(`${matchedStudies.length} IndexedDB знания`);
  } else if (!isHealthQuery && matchedRules.length === 0) {
    sections.push(
      '**Практически насоки (базов фитнес протокол):** Приоритизирай 7.5+ ч сън, прогресивно натоварване при RIR 1–2 и 1.6–2.0 г/кг протеин. Можеш да обогатиш локалната библиотека от таб „Локален Мозък“ (YouTube / Reddit / научни статии) или да пратиш въпроса към Gemini API за по-дълбок анализ.',
    );
  }

  const confidenceScore = Math.min(
    94,
    35 +
      (bioMetrics.length > 0 ? 15 : 0) +
      Math.min(24, matchedRules.length * 8) +
      Math.min(20, matchedStudies.length * 6),
  );

  return {
    answer: sections.join('\n\n'),
    usedRuleIds: matchedRules.map((r) => r.id),
    usedWebKnowledgeIds: matchedStudies.map((s) => s.id),
    localSourceDetail:
      detailParts.length > 0 ? detailParts.join(' · ') : 'Локален фитнес & Vitals двигател',
    confidenceScore,
  };
}


