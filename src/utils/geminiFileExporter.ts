import type {
  DailyBiometricLog,
  DayLog,
  DecisionLogEntry,
  DiaryState,
  GeminiCustomExportConfig,
  GeminiCustomExportSections,
  GeminiExportChatHistoryScope,
  GeminiExportFileFormat,
  GeminiExportKnowledgeDetailLevel,
  GeminiExportKnowledgeSource,
  GeminiExportScopeMode,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  LocalBrainRule,
  MediaGalleryItem,
  PersonalCodexRule,
  PersonalWinEntry,
  SavedCoachProtocol,
  SupplementCycleConfig,
  WebKnowledgeItem,
  WebKnowledgeSourceName,
} from '../types/fitness';
import { DEFAULT_DAILY_STEPS_GOAL, DEFAULT_HABIT_ITEMS } from './dailyLogs';
import { resolveRuleDomain } from './localBrain';
import { computeMuscleAndHealthReport } from './muscleAndHealthEngine';
import { evaluateTreatmentSafety, formatTimeHm } from './vitalsChatSync';
import { computeVitalsBaselines } from './vitalsTriageEngine';
import { computeBiaTrends, extractBiaHistory } from './biaAnalytics';
import {
  PAIN_SIDE_LABELS,
  PAIN_STATUS_LABELS,
  PAIN_TYPE_LABELS,
  PAIN_ZONE_META,
  formatActiveInjuriesContext,
  getEffectivePainSeverity,
} from './injuryGuardEngine';
import { formatDetailedGoalsAndRoutineContextBlock } from './dailyPlannerEngine';
import { formatAutoProteinSummaryBg } from './autoProteinEngine';

export const GEMINI_EXPORT_PREFS_STORAGE_KEY = 'fizioprogres_gemini_export_prefs_v1';
export const GEMINI_CONTEXT_WINDOW_TOKENS = 1_000_000;
export const GEMINI_QUICK_DAY_OPTIONS = [1, 2, 3, 7, 14, 30] as const;

export type GeminiSectionKey = keyof GeminiCustomExportSections;

export interface GeminiSectionMeta {
  key: GeminiSectionKey;
  labelBg: string;
  shortDescBg: string;
  groupBg:
    | 'Сън, Vitals & Боледуване'
    | 'Тренировки, Хранене & Тяло'
    | 'Навици, Бележки & Галерия'
    | 'AI Мозък, Знания & Чатове';
  hasSubFilter?: boolean;
}

export const GEMINI_SECTION_KEYS: readonly GeminiSectionKey[] = [
  'profileAndGoals',
  'sleepAndReadiness',
  'extendedVitals',
  'illnessAndIntradayCheckins',
  'workoutsAndHevy',
  'nutritionAndHydration',
  'stimulantsAndSaboteurs',
  'bodyWeightAndSteps',
  'habitsAndExperiments',
  'decisionsCodexAndNotes',
  'galleryMetadata',
  'personalBrainRules',
  'webKnowledgeLibrary',
  'aiChatHistory',
] as const;

export const GEMINI_SECTION_META: readonly GeminiSectionMeta[] = [
  {
    key: 'profileAndGoals',
    labelBg: 'Профил, цели и активни настройки',
    shortDescBg: 'Име, ръст, тегло, фитнес цели, цел крачки и физиологичен модел',
    groupBg: 'Сън, Vitals & Боледуване',
  },
  {
    key: 'sleepAndReadiness',
    labelBg: 'Сън, готовност и енергия',
    shortDescBg: 'Общ сън, Deep/REM, 3-дневен сънен дълг, Huawei Score, свежест и Energy ROI',
    groupBg: 'Сън, Vitals & Боледуване',
  },
  {
    key: 'extendedVitals',
    labelBg: 'Разширени Vitals показатели',
    shortDescBg: 'HRV, RHR, температура, SpO2, дишане, кръвно, кожна темп. и 14д база',
    groupBg: 'Сън, Vitals & Боледуване',
  },
  {
    key: 'illnessAndIntradayCheckins',
    labelBg: 'Боледувания, почасови чекини и OTC лекарства',
    shortDescBg: 'Епизоди на боледуване, дневни/почасови чекини, симптоми и приети лекарства',
    groupBg: 'Сън, Vitals & Боледуване',
  },
  {
    key: 'workoutsAndHevy',
    labelBg: 'Hevy тренировки, обеми, PR и делоуд',
    shortDescBg: 'Упражнения, серии, тежести, RPE, тонаж, рекорди и мускулно възстановяване',
    groupBg: 'Тренировки, Хранене & Тяло',
  },
  {
    key: 'nutritionAndHydration',
    labelBg: 'Хранене, макроси, хидратация и електролити',
    shortDescBg: 'Калории, протеин, активни/BMR ккал, воден прием и цикли на добавки',
    groupBg: 'Тренировки, Хранене & Тяло',
  },
  {
    key: 'stimulantsAndSaboteurs',
    labelBg: 'Стимуланти, саботьори и „Извън рутина“',
    shortDescBg: 'Час на последен кофеин/никотин, стресори и кризисен рестарт',
    groupBg: 'Тренировки, Хранене & Тяло',
  },
  {
    key: 'bodyWeightAndSteps',
    labelBg: 'Тегло, Крачки & BIA Телесен състав (Мускул / Мазнини %)',
    shortDescBg:
      'Динамика на теглото, BIA скелетен мускул, подкожни мазнини %, телесна вода, BMR, крачки и кардио',
    groupBg: 'Тренировки, Хранене & Тяло',
  },
  {
    key: 'habitsAndExperiments',
    labelBg: 'Навици, Heatmap и N=1 експерименти',
    shortDescBg: 'Изпълнение на навици (процент постоянство) и цикли на добавки/експерименти',
    groupBg: 'Навици, Бележки & Галерия',
  },
  {
    key: 'decisionsCodexAndNotes',
    labelBg: 'Решения, Личен Кодекс, победи и бележки',
    shortDescBg: 'Дневник на решенията, кодекс на дисциплината, лични победи и дневни бележки',
    groupBg: 'Навици, Бележки & Галерия',
  },
  {
    key: 'galleryMetadata',
    labelBg: 'Галерия — само метаданни (БЕЗ Base64)',
    shortDescBg: 'Дата, таг и бележка за снимките на форма/храна/биометрия (0 сурови снимки)',
    groupBg: 'Навици, Бележки & Галерия',
  },
  {
    key: 'personalBrainRules',
    labelBg: 'Лични правила (Локален мозък)',
    shortDescBg: 'Научени правила и корелации от localBrainRules (само Спорт и Здраве)',
    groupBg: 'AI Мозък, Знания & Чатове',
    hasSubFilter: true,
  },
  {
    key: 'webKnowledgeLibrary',
    labelBg: 'Научна & Web библиотека (IndexedDB)',
    shortDescBg: 'Статии (OpenAlex/PMC/Wiki), YouTube, Reddit, StackExchange и ментор уроци',
    groupBg: 'AI Мозък, Знания & Чатове',
    hasSubFilter: true,
  },
  {
    key: 'aiChatHistory',
    labelBg: 'История на AI чатове и запазени протоколи',
    shortDescBg: 'Фитнес, възстановителни и Vitals консултации (без любовни/дейтинг теми)',
    groupBg: 'AI Мозък, Знания & Чатове',
    hasSubFilter: true,
  },
] as const;

export const KNOWLEDGE_SOURCE_OPTIONS: ReadonlyArray<{
  id: GeminiExportKnowledgeSource;
  labelBg: string;
}> = [
  { id: 'science', labelBg: 'Наука (OpenAlex/PMC/Wiki)' },
  { id: 'youtube', labelBg: 'YouTube' },
  { id: 'reddit', labelBg: 'Reddit' },
  { id: 'stackexchange', labelBg: 'StackExchange' },
  { id: 'manual', labelBg: 'Ръчни / Ментор' },
];

export const KNOWLEDGE_DETAIL_OPTIONS: ReadonlyArray<{
  id: GeminiExportKnowledgeDetailLevel;
  labelBg: string;
  hintBg: string;
}> = [
  { id: 'pinned_only', labelBg: 'Само закачени', hintBg: 'Най-малко токени' },
  { id: 'compact_index', labelBg: 'Компактен индекс', hintBg: '1 ред на запис (препоръчано)' },
  { id: 'full_summaries', labelBg: 'Пълни резюмета', hintBg: 'Пълен текст + изводи' },
];

export const DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS: GeminiCustomExportSections = {
  profileAndGoals: true,
  sleepAndReadiness: true,
  extendedVitals: true,
  illnessAndIntradayCheckins: true,
  workoutsAndHevy: true,
  nutritionAndHydration: true,
  stimulantsAndSaboteurs: true,
  bodyWeightAndSteps: true,
  habitsAndExperiments: true,
  decisionsCodexAndNotes: true,
  galleryMetadata: false,
  personalBrainRules: true,
  webKnowledgeLibrary: false,
  aiChatHistory: false,
};

export const DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG: GeminiCustomExportConfig = {
  scopeMode: 'last_n_days',
  lastNDays: 7,
  fileFormat: 'md',
  includeGeminiInstructions: true,
  includeExecutiveSummary: true,
  sections: { ...DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS },
  brainRulesFilter: {
    domains: ['sport', 'health'],
    verifiedOnly: false,
  },
  knowledgeLibraryOptions: {
    detailLevel: 'compact_index',
    sources: ['science', 'youtube', 'reddit', 'stackexchange', 'manual'],
    domains: ['sport', 'health'],
  },
  chatHistoryScope: 'all_chats',
};

export interface GeminiExportPreset {
  id: string;
  labelBg: string;
  descriptionBg: string;
  apply: (current: GeminiCustomExportConfig) => GeminiCustomExportConfig;
}

export const GEMINI_EXPORT_PRESETS: readonly GeminiExportPreset[] = [
  {
    id: 'full_health_fitness',
    labelBg: 'Пълен здравен + фитнес пакет',
    descriptionBg: 'Всички 14 чисти категории (компактен индекс за библиотеката)',
    apply: (current) => ({
      ...current,
      includeGeminiInstructions: true,
      includeExecutiveSummary: true,
      sections: {
        profileAndGoals: true,
        sleepAndReadiness: true,
        extendedVitals: true,
        illnessAndIntradayCheckins: true,
        workoutsAndHevy: true,
        nutritionAndHydration: true,
        stimulantsAndSaboteurs: true,
        bodyWeightAndSteps: true,
        habitsAndExperiments: true,
        decisionsCodexAndNotes: true,
        galleryMetadata: true,
        personalBrainRules: true,
        webKnowledgeLibrary: true,
        aiChatHistory: true,
      },
      knowledgeLibraryOptions: {
        detailLevel: 'compact_index',
        sources: ['science', 'youtube', 'reddit', 'stackexchange', 'manual'],
        domains: ['sport', 'health'],
      },
    }),
  },
  {
    id: 'vitals_illness',
    labelBg: 'Vitals & Боледуване',
    descriptionBg: 'Сън, разширени Vitals, боледуване, почасови чекини, OTC и Vitals чатове',
    apply: (current) => ({
      ...current,
      includeGeminiInstructions: true,
      includeExecutiveSummary: true,
      sections: {
        profileAndGoals: true,
        sleepAndReadiness: true,
        extendedVitals: true,
        illnessAndIntradayCheckins: true,
        workoutsAndHevy: false,
        nutritionAndHydration: true,
        stimulantsAndSaboteurs: true,
        bodyWeightAndSteps: false,
        habitsAndExperiments: false,
        decisionsCodexAndNotes: false,
        galleryMetadata: false,
        personalBrainRules: true,
        webKnowledgeLibrary: false,
        aiChatHistory: true,
      },
      brainRulesFilter: {
        domains: ['health'],
        verifiedOnly: false,
      },
      chatHistoryScope: 'vitals_only',
    }),
  },
  {
    id: 'training_progress',
    labelBg: 'Тренировки & Прогрес',
    descriptionBg: 'Hevy тренировки, рекорди, сън, тегло, хранене и спортни правила',
    apply: (current) => ({
      ...current,
      includeGeminiInstructions: true,
      includeExecutiveSummary: true,
      sections: {
        profileAndGoals: true,
        sleepAndReadiness: true,
        extendedVitals: false,
        illnessAndIntradayCheckins: false,
        workoutsAndHevy: true,
        nutritionAndHydration: true,
        stimulantsAndSaboteurs: false,
        bodyWeightAndSteps: true,
        habitsAndExperiments: true,
        decisionsCodexAndNotes: false,
        galleryMetadata: false,
        personalBrainRules: true,
        webKnowledgeLibrary: false,
        aiChatHistory: false,
      },
      brainRulesFilter: {
        domains: ['sport'],
        verifiedOnly: false,
      },
    }),
  },
  {
    id: 'minimal_daily',
    labelBg: 'Лек ежедневен преглед',
    descriptionBg: 'Само сън, Vitals, тегло/крачки и тренировки (минимални токени)',
    apply: (current) => ({
      ...current,
      includeGeminiInstructions: true,
      includeExecutiveSummary: true,
      sections: {
        profileAndGoals: true,
        sleepAndReadiness: true,
        extendedVitals: true,
        illnessAndIntradayCheckins: false,
        workoutsAndHevy: true,
        nutritionAndHydration: false,
        stimulantsAndSaboteurs: false,
        bodyWeightAndSteps: true,
        habitsAndExperiments: false,
        decisionsCodexAndNotes: false,
        galleryMetadata: false,
        personalBrainRules: false,
        webKnowledgeLibrary: false,
        aiChatHistory: false,
      },
    }),
  },
];

/**
 * Blacklist of deprecated love/dating/sexology fields, API keys/secrets, and raw image binaries
 * that must NEVER enter any Gemini export (.md, .txt, or .json).
 */
export const DEPRECATED_AND_SECRET_KEYS: ReadonlySet<string> = new Set([
  // Deprecated love / dating / sexology keys
  'datingProfiles',
  'socialDynamicsLogs',
  'datePrepPlan',
  'sexCount',
  'sexTimeHm',
  'masturbationCount',
  'masturbationTimeHm',
  'pornFree',
  'morningErection',
  'libidoScore',
  'pelvicFloorDone',
  'preDatePrimingDone',
  'prostateVascularHabits',
  'performanceHardness',
  'performanceStamina',
  'refractoryPeriod',
  'intimacyNotes',
  // API keys & credentials
  'geminiApiKey',
  'intervalsApiKey',
  'hevyApiKey',
  'apiKey',
  'accessToken',
  'refreshToken',
  'githubToken',
  'gistToken',
  // Raw image payloads
  'base64',
  'imageBase64',
  'dataUrl',
]);

const BASE64_DATA_URI_RX = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{24,}/gi;
const ISO_YMD_RX = /^\d{4}-\d{2}-\d{2}$/;

export interface ExportableChatTurn {
  id?: string;
  date?: string;
  timestampHm?: string;
  role: 'user' | 'model' | 'assistant';
  mode?: string;
  text: string;
  isVitals?: boolean;
}

export interface GeminiCustomExportContext {
  webKnowledge?: WebKnowledgeItem[];
  liveChatTurns?: ExportableChatTurn[];
  anchorDate?: string;
}

export interface GeminiSectionStat {
  key: GeminiSectionKey;
  enabled: boolean;
  itemCount: number;
  approxTokens: number;
  sizeBytes: number;
}

export interface GeminiCustomExportStats {
  scopeMode: GeminiExportScopeMode;
  startDate: string | null;
  endDate: string;
  scopeLabelBg: string;
  fileFormat: GeminiExportFileFormat;
  sizeBytes: number;
  sizeLabel: string;
  charCount: number;
  approxTokens: number;
  contextWindowPct: number;
  enabledSectionsCount: number;
  totalSectionsCount: number;
  warningLevel: 'optimal' | 'large' | 'very_large';
  warningMessageBg?: string;
  sectionStats: Record<GeminiSectionKey, GeminiSectionStat>;
}

export interface GeminiCustomExportPayload {
  filename: string;
  mimeType: string;
  content: string;
  config: GeminiCustomExportConfig;
  stats: GeminiCustomExportStats;
}

// ============================================================================
// Helpers & Sanitizers
// ============================================================================

function getTodayLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidYmd(val: unknown): val is string {
  return typeof val === 'string' && ISO_YMD_RX.test(val.trim());
}

function isDateWithinWindow(
  dateKey: string | undefined,
  startDate: string | null,
  endDate: string,
): boolean {
  if (!isValidYmd(dateKey)) return false;
  const clean = dateKey.trim();
  if (!startDate) return clean <= endDate;
  return clean >= startDate && clean <= endDate;
}

function formatBytesBg(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function measureUtf8Bytes(text: string): number {
  if (!text) return 0;
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length * 2;
}

function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.2));
}

function avgNumber(values: Array<number | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / valid.length) * 10) / 10;
}

function formatSignedGramsLocal(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (rounded > 0) return `+${rounded}`;
  return `${rounded}`;
}

function sanitizeInlineText(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(BASE64_DATA_URI_RX, '[премахната Base64 снимка]').trim();
}

export function stripDeprecatedAndSecretFields<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return sanitizeInlineText(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDeprecatedAndSecretFields(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DEPRECATED_AND_SECRET_KEYS.has(k)) continue;
      if (v === undefined) continue;
      out[k] = stripDeprecatedAndSecretFields(v);
    }
    return out as T;
  }
  return value;
}

export function mapWebKnowledgeSourceToCategory(
  sourceName: WebKnowledgeSourceName,
): GeminiExportKnowledgeSource {
  switch (sourceName) {
    case 'OpenAlex':
    case 'EuropePMC':
    case 'Wikipedia':
      return 'science';
    case 'YouTube':
      return 'youtube';
    case 'Reddit':
      return 'reddit';
    case 'StackExchange':
      return 'stackexchange';
    case 'GeminiMentor':
    default:
      return 'manual';
  }
}

export function sanitizeGeminiCustomExportConfig(
  raw: unknown,
): GeminiCustomExportConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<GeminiCustomExportConfig>;

  const validScopes = new Set<GeminiExportScopeMode>(['all', 'last_n_days', 'custom_range']);
  const scopeMode: GeminiExportScopeMode =
    obj.scopeMode && validScopes.has(obj.scopeMode)
      ? obj.scopeMode
      : DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.scopeMode;

  const rawDays = Number(obj.lastNDays);
  const lastNDays =
    Number.isFinite(rawDays) && rawDays >= 1
      ? Math.min(3650, Math.max(1, Math.round(rawDays)))
      : DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.lastNDays;

  const customStartDate = isValidYmd(obj.customStartDate)
    ? obj.customStartDate.trim()
    : undefined;
  const customEndDate = isValidYmd(obj.customEndDate)
    ? obj.customEndDate.trim()
    : undefined;

  const validFormats = new Set<GeminiExportFileFormat>(['md', 'txt', 'json']);
  const fileFormat: GeminiExportFileFormat =
    obj.fileFormat && validFormats.has(obj.fileFormat)
      ? obj.fileFormat
      : DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.fileFormat;

  const includeGeminiInstructions =
    typeof obj.includeGeminiInstructions === 'boolean'
      ? obj.includeGeminiInstructions
      : DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.includeGeminiInstructions;

  const includeExecutiveSummary =
    typeof obj.includeExecutiveSummary === 'boolean'
      ? obj.includeExecutiveSummary
      : DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.includeExecutiveSummary;

  const rawSections =
    obj.sections && typeof obj.sections === 'object' && !Array.isArray(obj.sections)
      ? (obj.sections as Partial<GeminiCustomExportSections>)
      : {};
  const sections: GeminiCustomExportSections = {
    profileAndGoals:
      typeof rawSections.profileAndGoals === 'boolean'
        ? rawSections.profileAndGoals
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.profileAndGoals,
    sleepAndReadiness:
      typeof rawSections.sleepAndReadiness === 'boolean'
        ? rawSections.sleepAndReadiness
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.sleepAndReadiness,
    extendedVitals:
      typeof rawSections.extendedVitals === 'boolean'
        ? rawSections.extendedVitals
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.extendedVitals,
    illnessAndIntradayCheckins:
      typeof rawSections.illnessAndIntradayCheckins === 'boolean'
        ? rawSections.illnessAndIntradayCheckins
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.illnessAndIntradayCheckins,
    workoutsAndHevy:
      typeof rawSections.workoutsAndHevy === 'boolean'
        ? rawSections.workoutsAndHevy
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.workoutsAndHevy,
    nutritionAndHydration:
      typeof rawSections.nutritionAndHydration === 'boolean'
        ? rawSections.nutritionAndHydration
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.nutritionAndHydration,
    stimulantsAndSaboteurs:
      typeof rawSections.stimulantsAndSaboteurs === 'boolean'
        ? rawSections.stimulantsAndSaboteurs
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.stimulantsAndSaboteurs,
    bodyWeightAndSteps:
      typeof rawSections.bodyWeightAndSteps === 'boolean'
        ? rawSections.bodyWeightAndSteps
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.bodyWeightAndSteps,
    habitsAndExperiments:
      typeof rawSections.habitsAndExperiments === 'boolean'
        ? rawSections.habitsAndExperiments
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.habitsAndExperiments,
    decisionsCodexAndNotes:
      typeof rawSections.decisionsCodexAndNotes === 'boolean'
        ? rawSections.decisionsCodexAndNotes
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.decisionsCodexAndNotes,
    galleryMetadata:
      typeof rawSections.galleryMetadata === 'boolean'
        ? rawSections.galleryMetadata
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.galleryMetadata,
    personalBrainRules:
      typeof rawSections.personalBrainRules === 'boolean'
        ? rawSections.personalBrainRules
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.personalBrainRules,
    webKnowledgeLibrary:
      typeof rawSections.webKnowledgeLibrary === 'boolean'
        ? rawSections.webKnowledgeLibrary
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.webKnowledgeLibrary,
    aiChatHistory:
      typeof rawSections.aiChatHistory === 'boolean'
        ? rawSections.aiChatHistory
        : DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS.aiChatHistory,
  };

  const validDomains = new Set<'sport' | 'health'>(['sport', 'health']);
  const filterDomains = (arr: unknown, fallback: ('sport' | 'health')[]): ('sport' | 'health')[] => {
    if (!Array.isArray(arr)) return fallback;
    const clean = Array.from(
      new Set(arr.filter((d): d is 'sport' | 'health' => typeof d === 'string' && validDomains.has(d as 'sport' | 'health'))),
    );
    return clean;
  };

  const brainRulesFilter = {
    domains: filterDomains(obj.brainRulesFilter?.domains, ['sport', 'health']),
    verifiedOnly: Boolean(obj.brainRulesFilter?.verifiedOnly),
  };

  const validDetailLevels = new Set<GeminiExportKnowledgeDetailLevel>([
    'pinned_only',
    'compact_index',
    'full_summaries',
  ]);
  const validSources = new Set<GeminiExportKnowledgeSource>([
    'science',
    'youtube',
    'reddit',
    'stackexchange',
    'manual',
  ]);
  const rawSources = Array.isArray(obj.knowledgeLibraryOptions?.sources)
    ? Array.from(
        new Set(
          obj.knowledgeLibraryOptions.sources.filter(
            (s): s is GeminiExportKnowledgeSource =>
              typeof s === 'string' && validSources.has(s as GeminiExportKnowledgeSource),
          ),
        ),
      )
    : ['science', 'youtube', 'reddit', 'stackexchange', 'manual'] as GeminiExportKnowledgeSource[];

  const knowledgeLibraryOptions = {
    detailLevel:
      obj.knowledgeLibraryOptions?.detailLevel &&
      validDetailLevels.has(obj.knowledgeLibraryOptions.detailLevel)
        ? obj.knowledgeLibraryOptions.detailLevel
        : 'compact_index',
    sources: rawSources,
    domains: filterDomains(obj.knowledgeLibraryOptions?.domains, ['sport', 'health']),
  };

  const chatHistoryScope: GeminiExportChatHistoryScope =
    obj.chatHistoryScope === 'vitals_only' ? 'vitals_only' : 'all_chats';

  return {
    scopeMode,
    lastNDays,
    ...(customStartDate ? { customStartDate } : {}),
    ...(customEndDate ? { customEndDate } : {}),
    fileFormat,
    includeGeminiInstructions,
    includeExecutiveSummary,
    sections,
    brainRulesFilter,
    knowledgeLibraryOptions,
    chatHistoryScope,
  };
}

export function mergeGeminiCustomExportConfig(
  raw?: Partial<GeminiCustomExportConfig> | null,
): GeminiCustomExportConfig {
  return (
    sanitizeGeminiCustomExportConfig({
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
      ...(raw ?? {}),
      sections: {
        ...DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS,
        ...(raw?.sections ?? {}),
      },
      brainRulesFilter: {
        ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.brainRulesFilter!,
        ...(raw?.brainRulesFilter ?? {}),
      },
      knowledgeLibraryOptions: {
        ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.knowledgeLibraryOptions!,
        ...(raw?.knowledgeLibraryOptions ?? {}),
      },
    }) ?? {
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
      sections: { ...DEFAULT_GEMINI_CUSTOM_EXPORT_SECTIONS },
    }
  );
}

export function loadGeminiExportPrefsFromLocalStorage(): GeminiCustomExportConfig | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(GEMINI_EXPORT_PREFS_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeGeminiCustomExportConfig(JSON.parse(raw)) ?? null;
  } catch {
    return null;
  }
}

export function saveGeminiExportPrefsToLocalStorage(config: GeminiCustomExportConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(GEMINI_EXPORT_PREFS_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

// ============================================================================
// Scope & Data Extraction
// ============================================================================

function resolveAnchorEndDate(state: DiaryState, anchorDate?: string): string {
  if (isValidYmd(anchorDate)) return anchorDate.trim();
  const allDates: string[] = [];
  for (const log of state.dailyLogs ?? []) {
    if (isValidYmd(log.date)) allDates.push(log.date);
  }
  for (const w of state.hevyWorkouts ?? []) {
    if (isValidYmd(w.date)) allDates.push(w.date);
  }
  for (const key of Object.keys(state.logs ?? {})) {
    if (isValidYmd(key)) allDates.push(key);
  }
  for (const c of state.intradayHealthCheckins ?? []) {
    if (isValidYmd(c.date)) allDates.push(c.date);
  }
  const today = getTodayLocalDateKey();
  if (allDates.length === 0) return today;
  allDates.sort();
  const latestData = allDates[allDates.length - 1];
  return latestData > today ? latestData : today;
}

function resolveDateWindow(
  state: DiaryState,
  config: GeminiCustomExportConfig,
  anchorDate?: string,
): { startDate: string | null; endDate: string; scopeLabelBg: string; rangeSlug: string } {
  const defaultEnd = resolveAnchorEndDate(state, anchorDate);

  if (config.scopeMode === 'all') {
    return {
      startDate: null,
      endDate: defaultEnd,
      scopeLabelBg: `Цялата база до ${defaultEnd}`,
      rangeSlug: 'all',
    };
  }

  if (config.scopeMode === 'custom_range') {
    let start = isValidYmd(config.customStartDate)
      ? config.customStartDate.trim()
      : shiftDateKey(defaultEnd, -6);
    let end = isValidYmd(config.customEndDate) ? config.customEndDate.trim() : defaultEnd;
    if (start > end) {
      const tmp = start;
      start = end;
      end = tmp;
    }
    return {
      startDate: start,
      endDate: end,
      scopeLabelBg: `${start} → ${end} (произволен период)`,
      rangeSlug: `${start}_to_${end}`,
    };
  }

  const days = Math.min(3650, Math.max(1, Math.round(config.lastNDays || 7)));
  const startDate = shiftDateKey(defaultEnd, -(days - 1));
  return {
    startDate,
    endDate: defaultEnd,
    scopeLabelBg:
      days === 1
        ? `${defaultEnd} (последния 1 ден)`
        : `${startDate} → ${defaultEnd} (последните ${days} дни)`,
    rangeSlug: `last-${days}d`,
  };
}

const HYDRATION_HABIT_RX = /(вода|хидрат|електролит|сол|магнез|water|hydrat|electrolyte|sodium|magnesium)/i;
const SABOTEUR_HABIT_RX = /(алкохол|никотин|цигар|вейп|кофеин|захар|фаст|стрес|екран|късн|извън рутина|саботьор|alcohol|nicotine|sugar|late screen|off routine|stress)/i;
const VITALS_CHAT_RX = /(температур|болен|вирус|настинк|гърло|кашлиц|хрема|втрисан|vitals|spo2|парацетамол|ибупрофен|нурофен|тайлол|кръвно|дишане|пулс|hrv|rhr|лекарств|otc|възстанов)/i;

interface ExercisePrSummary {
  exerciseTitle: string;
  maxWeightKg: number;
  bestRepsAtMax: number;
  estimated1RmKg: number;
  date: string;
}

function computeTopExercisePrs(workouts: HevyWorkout[], limit = 10): ExercisePrSummary[] {
  const bestByExercise = new Map<string, ExercisePrSummary>();
  for (const w of workouts) {
    for (const ex of w.exercises ?? []) {
      const title = ex.title?.trim();
      if (!title) continue;
      for (const s of ex.sets ?? []) {
        if (s.setType?.toLowerCase() === 'warmup') continue;
        const weight = typeof s.weightKg === 'number' && Number.isFinite(s.weightKg) ? s.weightKg : 0;
        const reps = typeof s.reps === 'number' && Number.isFinite(s.reps) ? s.reps : 0;
        if (weight <= 0 || reps <= 0) continue;
        const e1rm = Math.round(weight * (1 + reps / 30) * 10) / 10;
        const prev = bestByExercise.get(title);
        if (!prev || e1rm > prev.estimated1RmKg || (e1rm === prev.estimated1RmKg && weight > prev.maxWeightKg)) {
          bestByExercise.set(title, {
            exerciseTitle: title,
            maxWeightKg: weight,
            bestRepsAtMax: reps,
            estimated1RmKg: e1rm,
            date: w.date,
          });
        }
      }
    }
  }
  return Array.from(bestByExercise.values())
    .sort((a, b) => b.estimated1RmKg - a.estimated1RmKg)
    .slice(0, limit);
}

function filterRulesForExport(
  rules: LocalBrainRule[],
  filter?: GeminiCustomExportConfig['brainRulesFilter'],
): LocalBrainRule[] {
  const allowedDomains = new Set<'sport' | 'health'>(
    filter?.domains ?? ['sport', 'health'],
  );
  const verifiedOnly = Boolean(filter?.verifiedOnly);
  const includeStyle = allowedDomains.has('sport') && allowedDomains.has('health');

  return rules.filter((r) => {
    const resolved = resolveRuleDomain(r);
    // Strict fitness/health scope — never export love/dating/sexology
    if (resolved === 'sexology_love' || r.category === 'dating') return false;
    if (verifiedOnly && r.verified !== true) return false;
    if (resolved === 'sport') return allowedDomains.has('sport');
    if (resolved === 'health') return allowedDomains.has('health');
    if (resolved === 'style') return includeStyle;
    return false;
  });
}

function filterWebKnowledgeForExport(
  items: WebKnowledgeItem[],
  options?: GeminiCustomExportConfig['knowledgeLibraryOptions'],
): WebKnowledgeItem[] {
  const detailLevel = options?.detailLevel ?? 'compact_index';
  const allowedSources = new Set<GeminiExportKnowledgeSource>(
    options?.sources ?? ['science', 'youtube', 'reddit', 'stackexchange', 'manual'],
  );
  const allowedDomains = new Set<'sport' | 'health'>(
    options?.domains ?? ['sport', 'health'],
  );

  return items
    .filter((item) => {
      if (item.domain === 'sexology_love') return false;
      if (!allowedDomains.has(item.domain as 'sport' | 'health')) return false;
      const srcCat = mapWebKnowledgeSourceToCategory(item.sourceName);
      if (!allowedSources.has(srcCat)) return false;
      if (detailLevel === 'pinned_only' && item.pinned !== true) return false;
      return true;
    })
    .sort(
      (a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        (b.usedCount ?? 0) - (a.usedCount ?? 0) ||
        (b.confidence ?? 0) - (a.confidence ?? 0) ||
        (b.learnedAt ?? '').localeCompare(a.learnedAt ?? ''),
    );
}

// ============================================================================
// Block Builders (MD / TXT / JSON)
// ============================================================================

interface SectionBuiltBlock {
  key: GeminiSectionKey;
  xmlTag: string;
  titleBg: string;
  itemCount: number;
  markdownBody: string;
  textBody: string;
  jsonData: unknown;
}

function buildGeminiInstructionsText(
  scopeLabelBg: string,
  enabledLabels: string[],
): string {
  return [
    'Ти си личен спортен учен, треньор по хипертрофия/сила и здравен биометричен анализатор.',
    `Това е 100% локален, чист експорт от приложението ФизиоПрогрес за период: ${scopeLabelBg}.`,
    `Включени секции (${enabledLabels.length}): ${enabledLabels.join(', ')}.`,
    'Гаранции за сигурност: всички API ключове, сурови Base64 снимки и премахнати нефитнес/дейтинг полета са филтрирани автоматично.',
    'Правила за анализ:',
    '1. Отговаряй директно, структурирано и научно обосновано на български език.',
    '2. Използвай <executive_analytics> и 14-дневната Vitals база за да разграничаваш болест, сънен дълг и претренираност.',
    '3. Съобразявай се с личните правила (<personal_brain_rules>) и активните цели (<profile_and_goals>), ако са включени.',
    '4. Не измисляй липсващи дати или измервания — ако даден показател липсва, посочи го ясно.',
  ].join('\n');
}

function buildExecutiveAnalyticsData(
  state: DiaryState,
  endDate: string,
  filteredLogs: DailyBiometricLog[],
  filteredWorkouts: HevyWorkout[],
) {
  const allLogs = [...(state.dailyLogs ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const last14Start = shiftDateKey(endDate, -13);
  const last30Start = shiftDateKey(endDate, -29);
  const logs14d = allLogs.filter((l) => isDateWithinWindow(l.date, last14Start, endDate));
  const logs30d = allLogs.filter((l) => isDateWithinWindow(l.date, last30Start, endDate));

  const summarizePeriod = (logs: DailyBiometricLog[]) => ({
    daysCount: logs.length,
    avgSleepHours: avgNumber(logs.map((l) => l.sleepHours)),
    avgDeepSleepMin: avgNumber(
      logs.map((l) => (l.deepSleepSecs !== undefined ? l.deepSleepSecs / 60 : undefined)),
    ),
    avgRemSleepMin: avgNumber(
      logs.map((l) => (l.remSleepSecs !== undefined ? l.remSleepSecs / 60 : undefined)),
    ),
    avgHrvMs: avgNumber(logs.map((l) => l.hrv)),
    avgRhrBpm: avgNumber(logs.map((l) => l.restingHr)),
    avgWeightKg: avgNumber(logs.map((l) => l.weightKg)),
    avgSteps: avgNumber(logs.map((l) => l.steps)),
    avgCaloriesKcal: avgNumber(logs.map((l) => l.caloriesKcal)),
    avgProteinGrams: avgNumber(logs.map((l) => l.proteinGrams)),
  });

  const baselines = computeVitalsBaselines(
    state.dailyLogs ?? [],
    state.hevyWorkouts ?? [],
    endDate,
  );

  const muscleReport = computeMuscleAndHealthReport({
    dailyLogs: state.dailyLogs ?? [],
    hevyWorkouts: state.hevyWorkouts ?? [],
    habitItems: state.habitItems ?? DEFAULT_HABIT_ITEMS,
    profile: state.profile,
    todayKey: endDate,
    dailyStepsGoal: state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL,
    trainingGoal: state.userSettings?.goal ?? 'hypertrophy',
    customExerciseMappings: state.customExerciseMappings,
    illnessEpisodes: state.illnessEpisodes,
    intradayHealthCheckins: state.intradayHealthCheckins,
    legacyLogs: state.logs,
    muscleGrowthSettings: state.muscleGrowthSettings,
  });

  const biaHistoryAll = extractBiaHistory(state).filter((r) => r.date <= endDate);
  const biaTrends = computeBiaTrends(biaHistoryAll);

  const topPrsAllTime = computeTopExercisePrs(state.hevyWorkouts ?? [], 8);
  const topPrsSelected = computeTopExercisePrs(filteredWorkouts, 6);
  const activeIllness = (state.illnessEpisodes ?? []).find(
    (ep) => ep.status === 'active' || ep.status === 'recovering',
  );

  return {
    anchorDate: endDate,
    selectedPeriodAverages: summarizePeriod(filteredLogs),
    averages14d: summarizePeriod(logs14d),
    averages30d: summarizePeriod(logs30d),
    averagesAllTime: summarizePeriod(allLogs),
    vitalsBaselines14d: {
      rhrAvg14d: baselines.rhr.avg14d,
      rhrLatest: baselines.rhr.latestValue,
      rhrDeltaBpm: baselines.rhrDeltaBpm,
      hrvAvg14d: baselines.hrv.avg14d,
      hrvLatest: baselines.hrv.latestValue,
      hrvDropPercent: baselines.hrvDropPercent,
      sleepDebt3DaysHours: baselines.sleepDebt3DaysHours,
      tempLatestC: baselines.bodyTempC.latestValue,
      spo2LatestPct: baselines.spo2Percent.latestValue,
      workoutsLast3DaysSets: baselines.workoutsLast3DaysSets,
    },
    biaBodyComposition14d: biaTrends.latest
      ? {
          totalMeasurements: biaTrends.totalMeasurements,
          latestDate: biaTrends.latest.date,
          latestWeightKg: biaTrends.latest.weightKg ?? null,
          latestSkeletalMuscleKg: biaTrends.latest.skeletalMuscleKg ?? null,
          latestSkeletalMusclePercent: biaTrends.latest.skeletalMusclePercent ?? null,
          latestBodyFatPercent: biaTrends.latest.bodyFatPercent ?? null,
          latestFatMassKg: biaTrends.latest.fatMassKg ?? null,
          latestBodyWaterKg: biaTrends.latest.bodyWaterKg ?? null,
          latestBodyWaterPercent: biaTrends.latest.bodyWaterPercent ?? null,
          latestBmrKcal: biaTrends.latest.bmrKcal ?? null,
          smoothed14dMuscleKg: biaTrends.smoothed14d.latestMuscleKg,
          smoothed14dFatPct: biaTrends.smoothed14d.latestFatPct,
          changeMuscle14dKg: biaTrends.smoothed14d.changeMuscle14dKg,
          changeFat14dPct: biaTrends.smoothed14d.changeFat14dPct,
          recompositionHeadlineBg: biaTrends.recomposition.headlineBg,
          waterNoiseWarningBg: biaTrends.waterNoise.messageBg,
          bioModelComparisonBg: muscleReport.biaAnchorComparison?.summaryBg ?? null,
        }
      : null,
    muscleGrowthStatus: {
      mode: muscleReport.settingsUsed.calculationMode,
      dailyGrams: muscleReport.dailyMuscleChangeGrams,
      last7dGrams: muscleReport.last7dMuscleChangeGrams,
      last30dGrams: muscleReport.last30dMuscleChangeGrams,
      vitalsHealthState: muscleReport.vitalsHealthState,
      recompositionLabel: muscleReport.recompositionLabel,
      shortReasonBg: muscleReport.todayPoint.shortReasonBg,
    },
    activeIllnessSummary: activeIllness
      ? {
          startDate: activeIllness.startDate,
          status: activeIllness.status,
          classification: activeIllness.primaryClassification,
          peakTempC: activeIllness.peakTempC,
          symptoms: activeIllness.symptoms,
        }
      : null,
    activePainInjuriesSummary: formatActiveInjuriesContext(state.painInjuries ?? []) || null,
    topExercisePrsAllTime: topPrsAllTime,
    topExercisePrsInWindow: topPrsSelected,
  };
}

function formatAvgLine(
  label: string,
  s: ReturnType<typeof buildExecutiveAnalyticsData>['averages14d'],
): string {
  const parts: string[] = [`${s.daysCount}д`];
  if (s.avgSleepHours !== null) parts.push(`Сън ${s.avgSleepHours}ч`);
  if (s.avgDeepSleepMin !== null) parts.push(`Deep ${Math.round(s.avgDeepSleepMin)}м`);
  if (s.avgRemSleepMin !== null) parts.push(`REM ${Math.round(s.avgRemSleepMin)}м`);
  if (s.avgHrvMs !== null) parts.push(`HRV ${s.avgHrvMs}ms`);
  if (s.avgRhrBpm !== null) parts.push(`RHR ${s.avgRhrBpm}bpm`);
  if (s.avgWeightKg !== null) parts.push(`Тегло ${s.avgWeightKg}кг`);
  if (s.avgSteps !== null) parts.push(`Крачки ${Math.round(s.avgSteps)}`);
  if (s.avgCaloriesKcal !== null) parts.push(`Ккал ${Math.round(s.avgCaloriesKcal)}`);
  if (s.avgProteinGrams !== null) parts.push(`Протеин ${Math.round(s.avgProteinGrams)}г`);
  return `- ${label}: ${parts.join(' | ')}`;
}

function formatExecutiveAnalyticsMarkdown(
  exec: ReturnType<typeof buildExecutiveAnalyticsData>,
  plainText = false,
): string {
  const lines: string[] = [];
  lines.push(formatAvgLine('Избран период', exec.selectedPeriodAverages));
  lines.push(formatAvgLine('Последни 14 дни', exec.averages14d));
  lines.push(formatAvgLine('Последни 30 дни', exec.averages30d));
  lines.push(formatAvgLine('Общо за цялата база', exec.averagesAllTime));

  const vb = exec.vitalsBaselines14d;
  const vbParts: string[] = [];
  if (vb.rhrLatest !== null) {
    vbParts.push(
      `RHR ${vb.rhrLatest} bpm${vb.rhrDeltaBpm !== null ? ` (${vb.rhrDeltaBpm >= 0 ? '+' : ''}${vb.rhrDeltaBpm} vs 14д)` : ''}`,
    );
  }
  if (vb.hrvLatest !== null) {
    vbParts.push(
      `HRV ${vb.hrvLatest} ms${vb.hrvDropPercent !== null ? ` (${vb.hrvDropPercent > 0 ? '-' : '+'}${Math.abs(vb.hrvDropPercent)}% vs 14д)` : ''}`,
    );
  }
  if (vb.sleepDebt3DaysHours !== null) {
    vbParts.push(`3д сънен дълг: ${vb.sleepDebt3DaysHours}ч`);
  }
  if (vb.tempLatestC !== null) vbParts.push(`Темп: ${vb.tempLatestC}°C`);
  if (vb.spo2LatestPct !== null) vbParts.push(`SpO2: ${vb.spo2LatestPct}%`);
  if (vbParts.length > 0) {
    lines.push(`- Vitals спрямо 14д база: ${vbParts.join(' | ')}`);
  }

  const mg = exec.muscleGrowthStatus;
  lines.push(
    `- Физиологичен статус (${mg.mode}): днес ${formatSignedGramsLocal(mg.dailyGrams)}г | 7д ${formatSignedGramsLocal(mg.last7dGrams)}г | 30д ${formatSignedGramsLocal(mg.last30dGrams)}г | Vitals: ${mg.vitalsHealthState} (${mg.recompositionLabel})`,
  );

  if (exec.biaBodyComposition14d) {
    const bia = exec.biaBodyComposition14d;
    const biaParts: string[] = [`посл. ${bia.latestDate}`];
    if (bia.latestSkeletalMuscleKg !== null) {
      biaParts.push(
        `Скелетен мускул ${bia.latestSkeletalMuscleKg.toFixed(1)}кг${bia.latestSkeletalMusclePercent !== null ? ` (${bia.latestSkeletalMusclePercent.toFixed(1)}%)` : ''}`,
      );
    }
    if (bia.latestBodyFatPercent !== null) {
      biaParts.push(
        `Мазнини ${bia.latestBodyFatPercent.toFixed(1)}%${bia.latestFatMassKg !== null ? ` (${bia.latestFatMassKg.toFixed(1)}кг)` : ''}`,
      );
    }
    if (bia.changeMuscle14dKg !== null || bia.changeFat14dPct !== null) {
      const mDelta =
        bia.changeMuscle14dKg !== null
          ? `${bia.changeMuscle14dKg >= 0 ? '+' : ''}${bia.changeMuscle14dKg.toFixed(2)}кг мускул`
          : null;
      const fDelta =
        bia.changeFat14dPct !== null
          ? `${bia.changeFat14dPct >= 0 ? '+' : ''}${bia.changeFat14dPct.toFixed(1)}% мазнини`
          : null;
      biaParts.push(`14д тренд: ${[mDelta, fDelta].filter(Boolean).join(' / ')}`);
    }
    if (bia.recompositionHeadlineBg) {
      biaParts.push(bia.recompositionHeadlineBg);
    }
    lines.push(`- BIA Телесен състав (14д тренд): ${biaParts.join(' | ')}`);
    if (bia.bioModelComparisonBg) {
      lines.push(`- BIA vs. Био-модел: ${bia.bioModelComparisonBg}`);
    }
    if (bia.waterNoiseWarningBg) {
      lines.push(`- BIA бележка за воден шум: ${bia.waterNoiseWarningBg}`);
    }
  }

  if (exec.activeIllnessSummary) {
    const ill = exec.activeIllnessSummary;
    lines.push(
      `- Активно боледуване от ${ill.startDate} [${ill.status}/${ill.classification}]: симптоми ${ill.symptoms.join(', ') || '—'}${ill.peakTempC ? `, пик ${ill.peakTempC}°C` : ''}`,
    );
  }

  if (exec.activePainInjuriesSummary) {
    lines.push(`- ${exec.activePainInjuriesSummary}`);
  }

  if (exec.topExercisePrsAllTime.length > 0) {
    lines.push(plainText ? 'Топ силови рекорди (e1RM):' : '### Топ силови рекорди (e1RM)');
    for (const pr of exec.topExercisePrsAllTime) {
      lines.push(
        `- ${pr.exerciseTitle}: ${pr.maxWeightKg} кг × ${pr.bestRepsAtMax} (e1RM ~${pr.estimated1RmKg} кг, ${pr.date})`,
      );
    }
  }

  return lines.join('\n');
}

// ============================================================================
// Main Export Builder
// ============================================================================

export function buildCustomGeminiExport(
  state: DiaryState,
  rawConfig: GeminiCustomExportConfig,
  context: GeminiCustomExportContext = {},
): GeminiCustomExportPayload {
  const config = mergeGeminiCustomExportConfig(rawConfig);
  const { startDate, endDate, scopeLabelBg, rangeSlug } = resolveDateWindow(
    state,
    config,
    context.anchorDate,
  );

  // Common filtered slices (pure fitness/health)
  const filteredDailyLogs: DailyBiometricLog[] = [...(state.dailyLogs ?? [])]
    .filter((l) => isDateWithinWindow(l.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const filteredLegacyLogs: DayLog[] = Object.values(state.logs ?? {})
    .filter((d) => isDateWithinWindow(d.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const filteredWorkouts: HevyWorkout[] = [...(state.hevyWorkouts ?? [])]
    .filter((w) => isDateWithinWindow(w.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const filteredIllnessEpisodes: IllnessEpisode[] = [...(state.illnessEpisodes ?? [])]
    .filter(
      (ep) =>
        isDateWithinWindow(ep.startDate, startDate, endDate) ||
        ep.status === 'active' ||
        ep.status === 'recovering',
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  const filteredIntradayCheckins: IntradayHealthCheckin[] = [
    ...(state.intradayHealthCheckins ?? []),
  ]
    .filter((ci) => isDateWithinWindow(ci.date, startDate, endDate))
    .sort((a, b) => a.timestampIso.localeCompare(b.timestampIso));

  const filteredDecisions: DecisionLogEntry[] = [...(state.decisionLogs ?? [])]
    .filter((d) => d.category !== 'dating' && isDateWithinWindow(d.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const cleanCodex: PersonalCodexRule[] = [...(state.personalCodex ?? [])].filter(
    (c) => c.category !== 'dating',
  );

  const filteredWins: PersonalWinEntry[] = [...(state.personalWins ?? [])]
    .filter((w) => isDateWithinWindow(w.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Gallery: STRICTLY metadata only, NO Base64, NO dating/personal relationship tag
  const filteredGalleryMeta: Array<{
    id: string;
    date: string;
    tag: string;
    note?: string;
  }> = [...(state.mediaGallery ?? [])]
    .filter(
      (item: MediaGalleryItem) =>
        item.tag !== 'Лично / Отношения' && isDateWithinWindow(item.date, startDate, endDate),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => ({
      id: item.id,
      date: item.date,
      tag: item.tag,
      ...(item.note ? { note: sanitizeInlineText(item.note) } : {}),
    }));

  const filteredBrainRules = filterRulesForExport(
    state.localBrainRules ?? [],
    config.brainRulesFilter,
  );

  const filteredWebKnowledge = filterWebKnowledgeForExport(
    context.webKnowledge ?? [],
    config.knowledgeLibraryOptions,
  );

  // Clean AI chats (saved protocols + optional live session turns, NEVER lover mode)
  const chatScope = config.chatHistoryScope ?? 'all_chats';
  const filteredProtocols: SavedCoachProtocol[] = [...(state.savedCoachProtocols ?? [])]
    .filter((p) => {
      if (p.mode === 'lover') return false;
      if (!isDateWithinWindow(p.date, startDate, endDate)) return false;
      if (chatScope === 'vitals_only') {
        return p.mode === 'recovery' || VITALS_CHAT_RX.test(`${p.question} ${p.answer}`);
      }
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const filteredLiveTurns: ExportableChatTurn[] = (context.liveChatTurns ?? []).filter((t) => {
    if (t.mode === 'lover') return false;
    if (t.date && !isDateWithinWindow(t.date, startDate, endDate)) return false;
    if (chatScope === 'vitals_only') {
      return Boolean(t.isVitals) || t.mode === 'recovery' || VITALS_CHAT_RX.test(t.text);
    }
    return true;
  });

  // Safe settings without any API keys
  const safeUserSettings = state.userSettings
    ? {
        goal: state.userSettings.goal,
        ...(state.userSettings.targetWeight !== undefined
          ? { targetWeight: state.userSettings.targetWeight }
          : {}),
        ...(state.userSettings.nutritionGoal
          ? { nutritionGoal: state.userSettings.nutritionGoal }
          : {}),
        ...(state.userSettings.targetProteinPerKg !== undefined
          ? { targetProteinPerKg: state.userSettings.targetProteinPerKg }
          : {}),
        ...(state.userSettings.subPriorities && state.userSettings.subPriorities.length > 0
          ? { subPriorities: state.userSettings.subPriorities }
          : {}),
      }
    : undefined;

  const vitalsBaselines = computeVitalsBaselines(
    state.dailyLogs ?? [],
    state.hevyWorkouts ?? [],
    endDate,
  );
  const supplementCyclesList: SupplementCycleConfig[] = Object.values(
    state.supplementCycles ?? {},
  );

  // Build all 14 section blocks (so we have exact item counts and token impact for each!)
  const blocks: SectionBuiltBlock[] = [];

  // 1. profileAndGoals
  {
    const activeGoals = (state.goals ?? []).filter((g) => g.enabled && g.title?.trim());
    const mdLines: string[] = [
      `- Профил: ${state.profile?.name || 'Потребител'} | Ръст: ${state.profile?.heightCm || '—'} см | Тегло: ${state.profile?.weightKg || '—'} кг | Цел крачки/ден: ${state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL}`,
    ];
    if (safeUserSettings) {
      const sParts: string[] = [`Тренировъчна цел: ${safeUserSettings.goal}`];
      if (safeUserSettings.nutritionGoal) sParts.push(`Хранене: ${safeUserSettings.nutritionGoal}`);
      if (safeUserSettings.targetWeight !== undefined) {
        sParts.push(`Целево тегло: ${safeUserSettings.targetWeight} кг`);
      }
      if (safeUserSettings.targetProteinPerKg !== undefined) {
        sParts.push(`Протеин таргет: ${safeUserSettings.targetProteinPerKg} г/кг`);
      }
      if (safeUserSettings.subPriorities?.length) {
        sParts.push(`Подприоритети: ${safeUserSettings.subPriorities.join(', ')}`);
      }
      mdLines.push(`- Настройки: ${sParts.join(' | ')}`);
    }
    if (state.muscleGrowthSettings) {
      mdLines.push(
        `- Модел мускулен растеж: ${state.muscleGrowthSettings.calculationMode ?? 'bio_realistic'} | Опит: ${state.muscleGrowthSettings.trainingExperience ?? 'intermediate'}`,
      );
    }
    for (const g of activeGoals) {
      const unitText = g.type === 'muscle_mass_gain' ? g.muscleUnit : 'кг';
      mdLines.push(
        `- Цел #${g.slotIndex}: ${g.title} — цел ${g.targetValue} ${unitText} (старт ${g.startDate}, срок ${g.targetDate})`,
      );
    }
    if (state.detailedGoalsProfile) {
      mdLines.push(
        '',
        formatDetailedGoalsAndRoutineContextBlock(
          state.detailedGoalsProfile,
          state.dailyExecution,
        ),
      );
    }
    const textBody = mdLines.join('\n');
    blocks.push({
      key: 'profileAndGoals',
      xmlTag: 'profile_and_goals',
      titleBg: 'Профил, цели и активни настройки',
      itemCount:
        1 +
        activeGoals.length +
        (state.detailedGoalsProfile ? 1 : 0),
      markdownBody: textBody,
      textBody,
      jsonData: {
        profile: state.profile,
        dailyStepsGoal: state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL,
        userSettings: safeUserSettings,
        muscleGrowthSettings: state.muscleGrowthSettings,
        activeGoals,
        ...(state.detailedGoalsProfile
          ? { detailedGoalsProfile: state.detailedGoalsProfile }
          : {}),
        ...(state.dailyExecution ? { dailyExecution: state.dailyExecution } : {}),
      },
    });
  }

  // 2. sleepAndReadiness
  {
    const legacyByDate = new Map(filteredLegacyLogs.map((d) => [d.date, d]));
    const sleepRows = filteredDailyLogs
      .map((l) => {
        const legacy = legacyByDate.get(l.date);
        const focus =
          l.mainFocusPillar && l.mainFocusPillar !== 'social_dating'
            ? l.mainFocusPillar
            : undefined;
        const hasAny =
          l.sleepHours !== undefined ||
          l.deepSleepSecs !== undefined ||
          l.remSleepSecs !== undefined ||
          l.sleepQuality !== undefined ||
          l.energyRoi !== undefined ||
          legacy?.huaweiSleepScore !== undefined ||
          legacy?.manualRecoveryPercent !== undefined;
        if (!hasAny) return null;
        return {
          date: l.date,
          sleepHours: l.sleepHours ?? legacy?.sleepHours,
          sleepStartTime: l.sleepStartTime,
          sleepEndTime: l.sleepEndTime,
          deepSleepMin:
            l.deepSleepSecs !== undefined ? Math.round(l.deepSleepSecs / 60) : undefined,
          remSleepMin: l.remSleepSecs !== undefined ? Math.round(l.remSleepSecs / 60) : undefined,
          sleepQuality1to5: l.sleepQuality,
          huaweiSleepScore: legacy?.huaweiSleepScore,
          manualRecoveryPercent: legacy?.manualRecoveryPercent,
          energyRoi: l.energyRoi,
          mainFocusPillar: focus,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const lines: string[] = [];
    if (vitalsBaselines.sleepDebt3DaysHours !== null) {
      lines.push(
        `- 3-дневен сънен дълг спрямо лична норма: ${vitalsBaselines.sleepDebt3DaysHours} ч (14д среден сън: ${vitalsBaselines.sleepHours.avg14d ?? '—'} ч)`,
      );
    }
    for (const r of sleepRows) {
      const p: string[] = [];
      if (r.sleepHours !== undefined) p.push(`Сън: ${r.sleepHours}ч`);
      if (r.sleepStartTime && r.sleepEndTime) p.push(`${r.sleepStartTime}–${r.sleepEndTime}`);
      if (r.deepSleepMin !== undefined) p.push(`Deep: ${r.deepSleepMin}м`);
      if (r.remSleepMin !== undefined) p.push(`REM: ${r.remSleepMin}м`);
      if (r.sleepQuality1to5 !== undefined) p.push(`Свежест: ${r.sleepQuality1to5}/5`);
      if (r.huaweiSleepScore !== undefined) p.push(`Huawei Score: ${r.huaweiSleepScore}`);
      if (r.manualRecoveryPercent !== undefined) {
        p.push(`Възстановяване: ${r.manualRecoveryPercent}%`);
      }
      if (r.energyRoi) p.push(`Energy ROI: ${r.energyRoi}`);
      if (r.mainFocusPillar) p.push(`Фокус: ${r.mainFocusPillar}`);
      lines.push(`- ${r.date}: ${p.join(' | ')}`);
    }
    const body = lines.length > 0 ? lines.join('\n') : '_Няма данни за сън/готовност в избрания период._';
    blocks.push({
      key: 'sleepAndReadiness',
      xmlTag: 'sleep_and_readiness',
      titleBg: 'Сън, готовност и енергия',
      itemCount: sleepRows.length,
      markdownBody: body,
      textBody: lines.length > 0 ? lines.join('\n') : 'Няма данни за сън/готовност в избрания период.',
      jsonData: {
        sleepDebt3DaysHours: vitalsBaselines.sleepDebt3DaysHours,
        avg14dSleepHours: vitalsBaselines.sleepHours.avg14d,
        entries: sleepRows,
      },
    });
  }

  // 3. extendedVitals
  {
    const vitalsRows = filteredDailyLogs
      .map((l) => {
        const hasVitals =
          l.hrv !== undefined ||
          l.restingHr !== undefined ||
          l.bodyTempC !== undefined ||
          l.spo2Percent !== undefined ||
          l.respiratoryRate !== undefined ||
          l.bloodPressureSys !== undefined ||
          l.bloodPressureDia !== undefined ||
          l.skinTempDeviationC !== undefined ||
          Boolean(l.vitalFeelingNote);
        if (!hasVitals) return null;
        return {
          date: l.date,
          hrvMs: l.hrv,
          restingHrBpm: l.restingHr,
          bodyTempC: l.bodyTempC,
          spo2Percent: l.spo2Percent,
          respiratoryRate: l.respiratoryRate,
          bloodPressureSys: l.bloodPressureSys,
          bloodPressureDia: l.bloodPressureDia,
          skinTempDeviationC: l.skinTempDeviationC,
          vitalFeelingNote: l.vitalFeelingNote ? sanitizeInlineText(l.vitalFeelingNote) : undefined,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const lines: string[] = [];
    lines.push(
      `- 14д лична база: RHR ${vitalsBaselines.rhr.avg14d ?? '—'} bpm | HRV ${vitalsBaselines.hrv.avg14d ?? '—'} ms | Темп ${vitalsBaselines.bodyTempC.avg14d ?? '—'}°C | Дишане ${vitalsBaselines.respiratoryRate.avg14d ?? '—'}/мин | SpO2 ${vitalsBaselines.spo2Percent.avg14d ?? '—'}%`,
    );
    for (const r of vitalsRows) {
      const p: string[] = [];
      if (r.hrvMs !== undefined) p.push(`HRV: ${r.hrvMs}ms`);
      if (r.restingHrBpm !== undefined) p.push(`RHR: ${r.restingHrBpm}bpm`);
      if (r.bodyTempC !== undefined) p.push(`Темп: ${r.bodyTempC}°C`);
      if (r.skinTempDeviationC !== undefined) {
        p.push(`Кожна темп: ${r.skinTempDeviationC >= 0 ? '+' : ''}${r.skinTempDeviationC}°C`);
      }
      if (r.spo2Percent !== undefined) p.push(`SpO2: ${r.spo2Percent}%`);
      if (r.respiratoryRate !== undefined) p.push(`Дишане: ${r.respiratoryRate}/мин`);
      if (r.bloodPressureSys !== undefined && r.bloodPressureDia !== undefined) {
        p.push(`Кръвно: ${r.bloodPressureSys}/${r.bloodPressureDia}`);
      }
      if (r.vitalFeelingNote) p.push(`Усещане: ${r.vitalFeelingNote}`);
      lines.push(`- ${r.date}: ${p.join(' | ')}`);
    }
    blocks.push({
      key: 'extendedVitals',
      xmlTag: 'extended_vitals',
      titleBg: 'Разширени Vitals показатели',
      itemCount: vitalsRows.length,
      markdownBody: lines.join('\n'),
      textBody: lines.join('\n'),
      jsonData: {
        baselines14d: {
          rhr: vitalsBaselines.rhr,
          hrv: vitalsBaselines.hrv,
          bodyTempC: vitalsBaselines.bodyTempC,
          spo2Percent: vitalsBaselines.spo2Percent,
          respiratoryRate: vitalsBaselines.respiratoryRate,
          rhrDeltaBpm: vitalsBaselines.rhrDeltaBpm,
          hrvDropPercent: vitalsBaselines.hrvDropPercent,
        },
        entries: vitalsRows,
      },
    });
  }

  // 4. illnessAndIntradayCheckins
  {
    const safety = evaluateTreatmentSafety(filteredIntradayCheckins);
    const lines: string[] = [];
    if (filteredIllnessEpisodes.length > 0) {
      lines.push('Епизоди на боледуване:');
      for (const ep of filteredIllnessEpisodes) {
        const peak = ep.peakTempC !== undefined ? ` | пик ${ep.peakTempC}°C` : '';
        lines.push(
          `- ${ep.startDate}${ep.endDate ? ` → ${ep.endDate}` : ''} [${ep.status} / ${ep.primaryClassification}]${peak} | Симптоми: ${ep.symptoms.join(', ') || '—'} | Прогноза: ~${ep.estimatedRecoveryDays}д${ep.summary ? ` | ${sanitizeInlineText(ep.summary)}` : ''}`,
        );
        for (const dc of ep.dailyCheckins ?? []) {
          lines.push(
            `  • ${dc.date}: тежест ${dc.severity1to10}/10${dc.tempC !== undefined ? `, ${dc.tempC}°C` : ''}${dc.rhr !== undefined ? `, RHR ${dc.rhr}` : ''}${dc.hrv !== undefined ? `, HRV ${dc.hrv}` : ''}${dc.note ? ` — ${sanitizeInlineText(dc.note)}` : ''}`,
          );
        }
      }
    }
    if (filteredIntradayCheckins.length > 0) {
      lines.push('Почасови Vitals чекини и приети OTC лекарства:');
      for (const ci of filteredIntradayCheckins) {
        const p: string[] = [`${ci.date} ${formatTimeHm(ci.timestampIso)}`];
        if (ci.trend) p.push(`тренд: ${ci.trend}`);
        if (ci.feelingScore1to10 !== undefined) p.push(`усещане ${ci.feelingScore1to10}/10`);
        if (ci.tempC !== undefined) p.push(`${ci.tempC}°C`);
        if (ci.rhr !== undefined) p.push(`RHR ${ci.rhr}`);
        if (ci.spo2Percent !== undefined) p.push(`SpO2 ${ci.spo2Percent}%`);
        const symptomsList = Array.isArray(ci.symptoms) ? ci.symptoms : [];
        const medsList = Array.isArray(ci.takenActionsOrMeds) ? ci.takenActionsOrMeds : [];
        if (symptomsList.length > 0) p.push(`симптоми: ${symptomsList.join(', ')}`);
        if (medsList.length > 0) {
          p.push(`прието/OTC: ${medsList.join(', ')}`);
        }
        if (ci.note) p.push(`бележка: ${sanitizeInlineText(ci.note)}`);
        lines.push(`- ${p.join(' | ')}`);
      }
    }
    if (safety.alerts.length > 0) {
      lines.push('Сигнали за OTC безопасност:');
      for (const a of safety.alerts) {
        lines.push(`- [${a.severity.toUpperCase()}] ${a.titleBg}: ${a.detailBg}`);
      }
    }
    const itemCount = filteredIllnessEpisodes.length + filteredIntradayCheckins.length;
    blocks.push({
      key: 'illnessAndIntradayCheckins',
      xmlTag: 'illness_and_intraday_checkins',
      titleBg: 'Боледувания, почасови Vitals чекини и OTC лекарства',
      itemCount,
      markdownBody:
        lines.length > 0 ? lines.join('\n') : '_Няма записани боледувания или почасови чекини за периода._',
      textBody:
        lines.length > 0 ? lines.join('\n') : 'Няма записани боледувания или почасови чекини за периода.',
      jsonData: {
        illnessEpisodes: filteredIllnessEpisodes,
        intradayHealthCheckins: filteredIntradayCheckins,
        otcSafetyAlerts: safety.alerts,
      },
    });
  }

  // 5. workoutsAndHevy
  {
    const prs = computeTopExercisePrs(filteredWorkouts, 8);
    const mdLines: string[] = [];
    const txtLines: string[] = [];
    for (const w of filteredWorkouts) {
      const envStr = w.environment ? ` [${w.environment}]` : '';
      const headerMd = `### ${w.date} — ${w.title}${envStr} (${w.totalSets} серии · ${Math.round(w.totalVolumeKg)} кг обем · макс ${w.maxWeightKg} кг)`;
      const headerTxt = `${w.date} — ${w.title}${envStr} (${w.totalSets} серии, ${Math.round(w.totalVolumeKg)} кг обем, макс ${w.maxWeightKg} кг)`;
      mdLines.push(headerMd);
      txtLines.push(headerTxt);
      if (w.description) {
        mdLines.push(`  Бележка: ${sanitizeInlineText(w.description)}`);
        txtLines.push(`  Бележка: ${sanitizeInlineText(w.description)}`);
      }
      for (const ex of w.exercises ?? []) {
        const setsStr = (ex.sets ?? [])
          .map((s) => {
            const wPart = s.weightKg !== undefined ? `${s.weightKg}кг` : 'BW';
            const rPart = s.reps !== undefined ? `×${s.reps}` : s.durationSeconds ? `${s.durationSeconds}с` : '';
            const rpePart = s.rpe !== undefined ? `@RPE${s.rpe}` : '';
            const typePart = s.setType && s.setType !== 'normal' ? `[${s.setType}]` : '';
            return `${wPart}${rPart}${rpePart}${typePart}`;
          })
          .join(', ');
        mdLines.push(`  - **${ex.title}**: ${setsStr} (обем ${Math.round(ex.totalVolumeKg)} кг)`);
        txtLines.push(`  - ${ex.title}: ${setsStr} (обем ${Math.round(ex.totalVolumeKg)} кг)`);
      }
    }
    const trainedLegacy = filteredLegacyLogs.filter((d) => d.muscles.length > 0);
    if (trainedLegacy.length > 0) {
      mdLines.push('#### Мускулен дневник (тренирани групи)');
      txtLines.push('Мускулен дневник (тренирани групи):');
      for (const d of trainedLegacy) {
        const line = `- ${d.date}: ${d.muscles.join(', ')}`;
        mdLines.push(line);
        txtLines.push(line);
      }
    }
    const painEntries = state.painInjuries ?? [];
    if (painEntries.length > 0) {
      mdLines.push('#### Дневник на болки и ставни сигнали (Анти-травма)');
      txtLines.push('Дневник на болки и ставни сигнали (Анти-травма):');
      for (const p of painEntries) {
        const sev = getEffectivePainSeverity(p);
        const z = PAIN_ZONE_META[p.zone]?.labelBg ?? p.zone;
        const triggers = p.triggerExercises.length > 0 ? ` | тригери: ${p.triggerExercises.join(', ')}` : '';
        const rehab = p.rehabOrWarmupNote ? ` | рехаб: ${sanitizeInlineText(p.rehabOrWarmupNote)}` : '';
        const line = `- [${PAIN_STATUS_LABELS[p.status]}] ${z} (${PAIN_SIDE_LABELS[p.side]}, ${sev}/10, ${PAIN_TYPE_LABELS[p.painType]}, от ${p.dateStarted}${p.dateResolved ? ` до ${p.dateResolved}` : ''})${triggers}${rehab}`;
        mdLines.push(line);
        txtLines.push(line);
      }
    }
    blocks.push({
      key: 'workoutsAndHevy',
      xmlTag: 'workouts_and_hevy',
      titleBg: 'Hevy тренировки, упражнения, обеми, PR и ставни болки',
      itemCount: filteredWorkouts.length + painEntries.length,
      markdownBody:
        mdLines.length > 0 ? mdLines.join('\n') : '_Няма записани Hevy тренировки в избрания период._',
      textBody:
        txtLines.length > 0 ? txtLines.join('\n') : 'Няма записани Hevy тренировки в избрания период.',
      jsonData: {
        workoutsCount: filteredWorkouts.length,
        topPrsInWindow: prs,
        hevyWorkouts: filteredWorkouts,
        painInjuries: painEntries,
        trainedMusclesByDate: trainedLegacy.map((d) => ({
          date: d.date,
          muscles: d.muscles,
        })),
      },
    });
  }

  // 6. nutritionAndHydration
  {
    const nutritionRows = filteredDailyLogs
      .map((l) => {
        const hydrationHabits = (l.completedHabits ?? []).filter((h) => HYDRATION_HABIT_RX.test(h));
        const hasAny =
          l.caloriesKcal !== undefined ||
          l.proteinGrams !== undefined ||
          l.activeCalories !== undefined ||
          l.restingCalories !== undefined ||
          hydrationHabits.length > 0;
        if (!hasAny) return null;
        return {
          date: l.date,
          caloriesKcal: l.caloriesKcal,
          proteinGrams: l.proteinGrams,
          ...(l.proteinAutoFilled ? { proteinAutoFilled: true as const } : {}),
          activeCalories: l.activeCalories,
          restingCalories: l.restingCalories,
          hydrationAndElectrolyteHabits: hydrationHabits,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const lines: string[] = [];
    if (state.autoProteinConfig?.enabled) {
      lines.push(`Авто-протеин при пропуск: ${formatAutoProteinSummaryBg(state.autoProteinConfig)}`);
    }
    for (const r of nutritionRows) {
      const p: string[] = [];
      if (r.caloriesKcal !== undefined) p.push(`Калории: ${r.caloriesKcal} kcal`);
      if (r.proteinGrams !== undefined) {
        p.push(`Протеин: ${r.proteinGrams} г${r.proteinAutoFilled ? ' (авто)' : ''}`);
      }
      if (r.activeCalories !== undefined) p.push(`Активни изгорени: ${r.activeCalories} kcal`);
      if (r.restingCalories !== undefined) p.push(`BMR/покой: ${r.restingCalories} kcal`);
      if (r.hydrationAndElectrolyteHabits.length > 0) {
        p.push(`Хидратация/електролити: ${r.hydrationAndElectrolyteHabits.join(', ')}`);
      }
      lines.push(`- ${r.date}: ${p.join(' | ')}`);
    }
    if (supplementCyclesList.length > 0) {
      lines.push('Добавки и цикли:');
      for (const s of supplementCyclesList) {
        const modeTxt =
          s.mode === 'continuous'
            ? 'постоянен прием'
            : `${s.onWeeks} седм. ON / ${s.offWeeks} седм. OFF`;
        lines.push(`- ${s.name}: от ${s.startDate} (${modeTxt})`);
      }
    }
    blocks.push({
      key: 'nutritionAndHydration',
      xmlTag: 'nutrition_and_hydration',
      titleBg: 'Хранене, макроси, хидратация и електролити',
      itemCount: nutritionRows.length + supplementCyclesList.length,
      markdownBody:
        lines.length > 0 ? lines.join('\n') : '_Няма записи за хранене/хидратация в избрания период._',
      textBody:
        lines.length > 0 ? lines.join('\n') : 'Няма записи за хранене/хидратация в избрания период.',
      jsonData: {
        ...(state.autoProteinConfig?.enabled ? { autoProteinConfig: state.autoProteinConfig } : {}),
        entries: nutritionRows,
        supplementCycles: supplementCyclesList,
      },
    });
  }

  // 7. stimulantsAndSaboteurs
  {
    const stimRows = filteredDailyLogs
      .map((l) => {
        const saboteurs = (l.completedHabits ?? []).filter((h) => SABOTEUR_HABIT_RX.test(h));
        const hasAny =
          Boolean(l.lastCaffeineTime) ||
          Boolean(l.lastNicotineTime) ||
          l.vascularStressors === true ||
          l.emergencyResetActive === true ||
          saboteurs.length > 0;
        if (!hasAny) return null;
        return {
          date: l.date,
          lastCaffeineTime: l.lastCaffeineTime,
          lastNicotineTime: l.lastNicotineTime,
          vascularStressors: l.vascularStressors,
          emergencyResetActive: l.emergencyResetActive,
          saboteurHabits: saboteurs,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const lines = stimRows.map((r) => {
      const p: string[] = [];
      if (r.lastCaffeineTime) p.push(`Последен кофеин: ${r.lastCaffeineTime}`);
      if (r.lastNicotineTime) p.push(`Последен никотин: ${r.lastNicotineTime}`);
      if (r.vascularStressors) p.push('Стресори/алкохол/съдови спирачки: ДА');
      if (r.emergencyResetActive) p.push('Протокол „Анти-спирала“ / Извън рутина: ДА');
      if (r.saboteurHabits.length > 0) p.push(`Саботьори: ${r.saboteurHabits.join(', ')}`);
      return `- ${r.date}: ${p.join(' | ')}`;
    });

    blocks.push({
      key: 'stimulantsAndSaboteurs',
      xmlTag: 'stimulants_and_saboteurs',
      titleBg: 'Стимуланти, саботьори и „Извън рутина“',
      itemCount: stimRows.length,
      markdownBody:
        lines.length > 0 ? lines.join('\n') : '_Няма отчетени стимуланти или саботьори в периода._',
      textBody:
        lines.length > 0 ? lines.join('\n') : 'Няма отчетени стимуланти или саботьори в периода.',
      jsonData: { entries: stimRows },
    });
  }

  // 8. bodyWeightAndSteps (including BIA Body Composition)
  {
    const dailyByDate = new Map(filteredDailyLogs.map((d) => [d.date, d]));
    const legacyByDate = new Map(filteredLegacyLogs.map((d) => [d.date, d]));
    const biaInWindow = extractBiaHistory(state).filter((r) =>
      isDateWithinWindow(r.date, startDate, endDate),
    );
    const biaByDate = new Map(biaInWindow.map((r) => [r.date, r]));

    const allBodyDates = Array.from(
      new Set([
        ...dailyByDate.keys(),
        ...legacyByDate.keys(),
        ...biaByDate.keys(),
      ]),
    ).sort((a, b) => a.localeCompare(b));

    const bodyRows = allBodyDates
      .map((date) => {
        const l = dailyByDate.get(date);
        const legacy = legacyByDate.get(date);
        const bia = biaByDate.get(date);
        const weightKg = bia?.weightKg ?? l?.weightKg ?? legacy?.weightKg;
        const skeletalMuscleKg = bia?.skeletalMuscleKg;
        const skeletalMusclePercent = bia?.skeletalMusclePercent;
        const bodyFatPercent = bia?.bodyFatPercent;
        const fatMassKg = bia?.fatMassKg;
        const bodyWaterKg = bia?.bodyWaterKg;
        const bodyWaterPercent = bia?.bodyWaterPercent;
        const bmrKcal = bia?.bmrKcal;
        const biaMeasuredAt = bia?.biaMeasuredAt;

        const hasAny =
          weightKg !== undefined ||
          skeletalMuscleKg !== undefined ||
          bodyFatPercent !== undefined ||
          bodyWaterKg !== undefined ||
          bodyWaterPercent !== undefined ||
          bmrKcal !== undefined ||
          l?.steps !== undefined ||
          l?.cardioDistanceKm !== undefined ||
          l?.cardioDurationMinutes !== undefined ||
          (l?.watchActivities && l.watchActivities.length > 0);
        if (!hasAny) return null;

        return {
          date,
          weightKg,
          muscleMassKg: skeletalMuscleKg,
          skeletalMuscleKg,
          skeletalMusclePercent,
          bodyFatPercent,
          fatMassKg,
          bodyWaterKg,
          bodyWaterPercent,
          bmrKcal,
          biaMeasuredAt,
          steps: l?.steps,
          cardioDistanceKm: l?.cardioDistanceKm,
          cardioDurationMinutes: l?.cardioDurationMinutes,
          cardioElevationGainM: l?.cardioElevationGainM,
          watchActivities: l?.watchActivities?.map((a) => ({
            type: a.type,
            name: a.name,
            distanceM: a.distance,
            movingTimeSec: a.moving_time,
            elevationM: a.total_elevation_gain,
            avgHr: a.average_heartrate,
          })),
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const csvHeader =
      'date,weight_kg,skeletal_muscle_kg,skeletal_muscle_pct,body_fat_pct,fat_mass_kg,body_water_kg,body_water_pct,bmr,steps,bia_condition';
    const csvRows = bodyRows.map((r) =>
      [
        r.date,
        r.weightKg ?? '',
        r.skeletalMuscleKg ?? '',
        r.skeletalMusclePercent ?? '',
        r.bodyFatPercent ?? '',
        r.fatMassKg ?? '',
        r.bodyWaterKg ?? '',
        r.bodyWaterPercent ?? '',
        r.bmrKcal ?? '',
        r.steps ?? '',
        r.biaMeasuredAt ? r.biaMeasuredAt.replace(/,/g, ';') : '',
      ].join(','),
    );
    const csvBlock =
      bodyRows.length > 0
        ? `<daily_logs_and_vitals_csv>\n${csvHeader}\n${csvRows.join('\n')}\n</daily_logs_and_vitals_csv>`
        : '';

    const lines = bodyRows.map((r) => {
      const p: string[] = [];
      if (r.weightKg !== undefined) p.push(`Тегло: ${r.weightKg} кг`);
      if (r.skeletalMuscleKg !== undefined) {
        p.push(
          `Скелетен мускул: ${r.skeletalMuscleKg} кг${r.skeletalMusclePercent !== undefined ? ` (${r.skeletalMusclePercent}%)` : ''}`,
        );
      }
      if (r.bodyFatPercent !== undefined) {
        p.push(
          `Мазнини: ${r.bodyFatPercent}%${r.fatMassKg !== undefined ? ` (${r.fatMassKg} кг)` : ''}`,
        );
      }
      if (r.bodyWaterKg !== undefined || r.bodyWaterPercent !== undefined) {
        const waterLabel =
          r.bodyWaterKg !== undefined
            ? `${r.bodyWaterKg} кг${r.bodyWaterPercent !== undefined ? ` (${r.bodyWaterPercent}%)` : ''}`
            : `${r.bodyWaterPercent}%`;
        p.push(`Вода: ${waterLabel}`);
      }
      if (r.bmrKcal !== undefined) p.push(`BMR: ${r.bmrKcal} kcal`);
      if (r.biaMeasuredAt) p.push(`Условия BIA: ${r.biaMeasuredAt}`);
      if (r.steps !== undefined) p.push(`Крачки: ${r.steps}`);
      if (r.cardioDistanceKm !== undefined) p.push(`Кардио: ${r.cardioDistanceKm} км`);
      if (r.cardioDurationMinutes !== undefined) p.push(`${r.cardioDurationMinutes} мин`);
      if (r.cardioElevationGainM !== undefined) p.push(`+${r.cardioElevationGainM}м денивелация`);
      if (r.watchActivities && r.watchActivities.length > 0) {
        p.push(`Активности: ${r.watchActivities.map((a) => `${a.type} (${a.name})`).join('; ')}`);
      }
      return `- ${r.date}: ${p.join(' | ')}`;
    });

    const combinedBody =
      bodyRows.length > 0 ? `${csvBlock}\n\n${lines.join('\n')}` : '';

    blocks.push({
      key: 'bodyWeightAndSteps',
      xmlTag: 'body_weight_and_steps',
      titleBg: 'Тегло, Крачки & BIA Телесен състав (Мускул / Мазнини %)',
      itemCount: bodyRows.length,
      markdownBody:
        combinedBody || '_Няма записи за тегло/BIA/крачки в избрания период._',
      textBody:
        combinedBody || 'Няма записи за тегло/BIA/крачки в избрания период.',
      jsonData: {
        dailyStepsGoal: state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL,
        entries: bodyRows,
      },
    });
  }

  // 9. habitsAndExperiments
  {
    const configuredHabits = state.habitItems ?? DEFAULT_HABIT_ITEMS;
    const habitCounts = new Map<string, number>();
    for (const l of filteredDailyLogs) {
      for (const h of l.completedHabits ?? []) {
        habitCounts.set(h, (habitCounts.get(h) ?? 0) + 1);
      }
    }
    const denom = Math.max(1, filteredDailyLogs.length);
    const habitStats = Array.from(habitCounts.entries())
      .map(([name, count]) => ({
        name,
        completedDays: count,
        totalLoggedDays: filteredDailyLogs.length,
        consistencyPct: Math.round((count / denom) * 100),
      }))
      .sort((a, b) => b.completedDays - a.completedDays);

    const lines: string[] = [];
    if (habitStats.length > 0) {
      lines.push(`Постоянство на навиците (база ${filteredDailyLogs.length} записани дни):`);
      for (const hs of habitStats) {
        lines.push(`- ${hs.name}: ${hs.completedDays}/${hs.totalLoggedDays} дни (${hs.consistencyPct}%)`);
      }
    }
    if (supplementCyclesList.length > 0) {
      lines.push('N=1 Експерименти / цикли на добавки:');
      for (const s of supplementCyclesList) {
        lines.push(
          `- ${s.name} (${s.mode === 'cyclic' ? `${s.onWeeks}w ON / ${s.offWeeks}w OFF` : 'постоянен'}, от ${s.startDate})`,
        );
      }
    }

    blocks.push({
      key: 'habitsAndExperiments',
      xmlTag: 'habits_and_experiments',
      titleBg: 'Навици, Heatmap постоянство и N=1 експерименти',
      itemCount: habitStats.length + supplementCyclesList.length,
      markdownBody:
        lines.length > 0 ? lines.join('\n') : '_Няма отбелязани навици в избрания период._',
      textBody: lines.length > 0 ? lines.join('\n') : 'Няма отбелязани навици в избрания период.',
      jsonData: {
        configuredHabits,
        habitConsistency: habitStats,
        experimentsAndSupplementCycles: supplementCyclesList,
      },
    });
  }

  // 10. decisionsCodexAndNotes
  {
    const dailyNotes = filteredDailyLogs
      .filter((l) => Boolean(l.notes?.trim()))
      .map((l) => ({ date: l.date, note: sanitizeInlineText(l.notes) }));

    const lines: string[] = [];
    if (cleanCodex.length > 0) {
      lines.push('Личен Кодекс:');
      for (const c of cleanCodex) {
        lines.push(`- [${c.active ? 'активно' : 'неактивно'} | ${c.category}] ${sanitizeInlineText(c.rule)}`);
      }
    }
    if (filteredDecisions.length > 0) {
      lines.push('Дневник на решенията:');
      for (const d of filteredDecisions) {
        const res =
          d.actualOutcome !== undefined
            ? ` | Резултат: ${sanitizeInlineText(d.actualOutcome)} (${d.wasRight ? 'правилно' : 'урок'})`
            : '';
        lines.push(
          `- ${d.date} [${d.category}/${d.mentalState}]: ${sanitizeInlineText(d.decision)} → очакване: ${sanitizeInlineText(d.expectedOutcome)}${res}`,
        );
      }
    }
    if (filteredWins.length > 0) {
      lines.push('Лични победи:');
      for (const w of filteredWins) {
        lines.push(`- ${w.date} [${w.category}]: ${sanitizeInlineText(w.text)}`);
      }
    }
    if (dailyNotes.length > 0) {
      lines.push('Дневни бележки:');
      for (const n of dailyNotes) {
        lines.push(`- ${n.date}: ${n.note}`);
      }
    }

    const totalItems =
      cleanCodex.length + filteredDecisions.length + filteredWins.length + dailyNotes.length;
    blocks.push({
      key: 'decisionsCodexAndNotes',
      xmlTag: 'decisions_codex_and_notes',
      titleBg: 'Дневник на решенията, Личен Кодекс, победи и бележки',
      itemCount: totalItems,
      markdownBody:
        lines.length > 0 ? lines.join('\n') : '_Няма решения, кодекс или бележки в избрания период._',
      textBody:
        lines.length > 0 ? lines.join('\n') : 'Няма решения, кодекс или бележки в избрания период.',
      jsonData: {
        personalCodex: cleanCodex,
        decisionLogs: filteredDecisions,
        personalWins: filteredWins,
        dailyNotes,
      },
    });
  }

  // 11. galleryMetadata (STRICTLY NO Base64!)
  {
    const lines = filteredGalleryMeta.map(
      (g) => `- ${g.date} [${g.tag}]${g.note ? `: ${g.note}` : ' (без бележка)'} (ID: ${g.id})`,
    );
    blocks.push({
      key: 'galleryMetadata',
      xmlTag: 'gallery_metadata',
      titleBg: 'Галерия — само метаданни (БЕЗ Base64)',
      itemCount: filteredGalleryMeta.length,
      markdownBody:
        lines.length > 0
          ? `_Включени са само метаданни (${filteredGalleryMeta.length} снимки). Сурови Base64 изображения не се експортират._\n${lines.join('\n')}`
          : '_Няма метаданни за снимки в избрания период._',
      textBody:
        lines.length > 0
          ? `Само метаданни (${filteredGalleryMeta.length} снимки, без Base64):\n${lines.join('\n')}`
          : 'Няма метаданни за снимки в избрания период.',
      jsonData: {
        base64Omitted: true,
        items: filteredGalleryMeta,
      },
    });
  }

  // 12. personalBrainRules
  {
    const lines = filteredBrainRules.map((r) => {
      const dom = resolveRuleDomain(r);
      const ver = r.verified ? ' ✓потвърдено' : '';
      return `- [${dom}${ver} | тежест ${r.weight}] ${sanitizeInlineText(r.text)}`;
    });
    blocks.push({
      key: 'personalBrainRules',
      xmlTag: 'personal_brain_rules',
      titleBg: 'Лични правила (Локален мозък)',
      itemCount: filteredBrainRules.length,
      markdownBody:
        lines.length > 0
          ? lines.join('\n')
          : '_Няма лични правила, отговарящи на избраните филтри._',
      textBody:
        lines.length > 0
          ? lines.join('\n')
          : 'Няма лични правила, отговарящи на избраните филтри.',
      jsonData: {
        filterApplied: config.brainRulesFilter,
        rules: filteredBrainRules.map((r) => ({
          id: r.id,
          domain: resolveRuleDomain(r),
          category: r.category,
          text: sanitizeInlineText(r.text),
          weight: r.weight,
          verified: Boolean(r.verified),
          source: r.source,
          updatedAt: r.updatedAt,
        })),
      },
    });
  }

  // 13. webKnowledgeLibrary
  {
    const detailLevel = config.knowledgeLibraryOptions?.detailLevel ?? 'compact_index';
    const mdLines: string[] = [];
    const txtLines: string[] = [];

    for (const item of filteredWebKnowledge) {
      const pinTag = item.pinned ? '★ ' : '';
      const yr = item.year ? ` (${item.year})` : '';
      if (detailLevel === 'compact_index') {
        const shortTakeaway =
          item.keyTakeaways?.[0] || sanitizeInlineText(item.summary).slice(0, 140);
        const line = `- ${pinTag}[${item.domain}/${item.sourceName}] ${sanitizeInlineText(item.title)}${yr} — ${shortTakeaway}`;
        mdLines.push(line);
        txtLines.push(line);
      } else if (detailLevel === 'pinned_only') {
        const takeaways = item.keyTakeaways?.length
          ? ` | Изводи: ${item.keyTakeaways.join('; ')}`
          : '';
        const line = `- ★ [${item.domain}/${item.sourceName}] ${sanitizeInlineText(item.title)}${yr}: ${sanitizeInlineText(item.summary)}${takeaways}`;
        mdLines.push(line);
        txtLines.push(line);
      } else {
        // full_summaries
        mdLines.push(
          `### ${pinTag}[${item.domain}/${item.sourceName}] ${sanitizeInlineText(item.title)}${yr}`,
        );
        txtLines.push(
          `- ${pinTag}[${item.domain}/${item.sourceName}] ${sanitizeInlineText(item.title)}${yr}`,
        );
        mdLines.push(`  - Тема: ${item.topic}${item.url ? ` | URL: ${item.url}` : ''}`);
        txtLines.push(`  Тема: ${item.topic}${item.url ? ` | URL: ${item.url}` : ''}`);
        mdLines.push(`  - Резюме: ${sanitizeInlineText(item.summary)}`);
        txtLines.push(`  Резюме: ${sanitizeInlineText(item.summary)}`);
        if (item.keyTakeaways && item.keyTakeaways.length > 0) {
          mdLines.push(`  - Ключови изводи: ${item.keyTakeaways.map(sanitizeInlineText).join(' • ')}`);
          txtLines.push(`  Ключови изводи: ${item.keyTakeaways.map(sanitizeInlineText).join(' • ')}`);
        }
        if (item.detailedNotes) {
          const noteSlice = sanitizeInlineText(item.detailedNotes).slice(0, 600);
          mdLines.push(`  - Бележки: ${noteSlice}`);
          txtLines.push(`  Бележки: ${noteSlice}`);
        }
      }
    }

    const jsonItems = filteredWebKnowledge.map((item) => {
      if (detailLevel === 'compact_index') {
        return {
          id: item.id,
          domain: item.domain,
          sourceName: item.sourceName,
          title: sanitizeInlineText(item.title),
          topic: item.topic,
          year: item.year,
          pinned: Boolean(item.pinned),
          shortSummary: sanitizeInlineText(item.summary).slice(0, 160),
        };
      }
      return {
        id: item.id,
        domain: item.domain,
        sourceName: item.sourceName,
        title: sanitizeInlineText(item.title),
        topic: item.topic,
        year: item.year,
        pinned: Boolean(item.pinned),
        summary: sanitizeInlineText(item.summary),
        ...(item.keyTakeaways ? { keyTakeaways: item.keyTakeaways.map(sanitizeInlineText) } : {}),
        ...(detailLevel === 'full_summaries' && item.detailedNotes
          ? { detailedNotes: sanitizeInlineText(item.detailedNotes).slice(0, 800) }
          : {}),
        ...(item.url ? { url: item.url } : {}),
      };
    });

    blocks.push({
      key: 'webKnowledgeLibrary',
      xmlTag: 'web_knowledge_library',
      titleBg: 'Научна & Web библиотека (IndexedDB)',
      itemCount: filteredWebKnowledge.length,
      markdownBody:
        mdLines.length > 0
          ? mdLines.join('\n')
          : '_Няма научени записи от библиотеката, отговарящи на филтрите._',
      textBody:
        txtLines.length > 0
          ? txtLines.join('\n')
          : 'Няма научени записи от библиотеката, отговарящи на филтрите.',
      jsonData: {
        optionsApplied: config.knowledgeLibraryOptions,
        totalMatched: filteredWebKnowledge.length,
        items: jsonItems,
      },
    });
  }

  // 14. aiChatHistory
  {
    const lines: string[] = [];
    if (filteredProtocols.length > 0) {
      lines.push('Запазени AI протоколи:');
      for (const p of filteredProtocols) {
        lines.push(
          `- ${p.date} [${p.mode}] Въпрос: ${sanitizeInlineText(p.question)}\n  Отговор: ${sanitizeInlineText(p.answer)}`,
        );
      }
    }
    if (filteredLiveTurns.length > 0) {
      lines.push('Текуща AI чат история:');
      for (const t of filteredLiveTurns) {
        const who = t.role === 'user' ? 'Потребител' : 'AI Коуч';
        const stamp = [t.date, t.timestampHm].filter(Boolean).join(' ');
        lines.push(`- [${stamp || 'сесия'} | ${who}] ${sanitizeInlineText(t.text)}`);
      }
    }
    const itemCount = filteredProtocols.length + filteredLiveTurns.length;
    blocks.push({
      key: 'aiChatHistory',
      xmlTag: 'ai_chat_history',
      titleBg: 'История на AI чатове и запазени протоколи',
      itemCount,
      markdownBody:
        lines.length > 0 ? lines.join('\n') : '_Няма AI чат история за избрания обхват и период._',
      textBody:
        lines.length > 0 ? lines.join('\n') : 'Няма AI чат история за избрания обхват и период.',
      jsonData: {
        scope: chatScope,
        savedProtocols: filteredProtocols.map((p) => ({
          id: p.id,
          date: p.date,
          mode: p.mode,
          question: sanitizeInlineText(p.question),
          answer: sanitizeInlineText(p.answer),
        })),
        liveChatTurns: filteredLiveTurns.map((t) => ({
          date: t.date,
          timestampHm: t.timestampHm,
          role: t.role,
          mode: t.mode,
          text: sanitizeInlineText(t.text),
        })),
      },
    });
  }

  // Assemble enabled sections & compute per-section live stats
  const enabledBlocks = blocks.filter((b) => config.sections[b.key]);
  const enabledLabels = enabledBlocks.map((b) => b.titleBg);
  const execData = config.includeExecutiveSummary
    ? buildExecutiveAnalyticsData(state, endDate, filteredDailyLogs, filteredWorkouts)
    : null;
  const instructionsText = config.includeGeminiInstructions
    ? buildGeminiInstructionsText(scopeLabelBg, enabledLabels)
    : null;

  const sectionStats = {} as Record<GeminiSectionKey, GeminiSectionStat>;
  for (const b of blocks) {
    const enabled = Boolean(config.sections[b.key]);
    let sampleStr = '';
    if (config.fileFormat === 'json') {
      sampleStr = JSON.stringify(b.jsonData);
    } else if (config.fileFormat === 'txt') {
      sampleStr = b.textBody;
    } else {
      sampleStr = b.markdownBody;
    }
    sectionStats[b.key] = {
      key: b.key,
      enabled,
      itemCount: b.itemCount,
      approxTokens: enabled ? estimateTokens(sampleStr) : 0,
      sizeBytes: enabled ? measureUtf8Bytes(sampleStr) : 0,
    };
  }

  // Render final document in chosen format
  let content = '';
  if (config.fileFormat === 'md') {
    const out: string[] = [];
    if (instructionsText) {
      out.push('<gemini_instructions>');
      out.push(instructionsText);
      out.push('</gemini_instructions>');
      out.push('');
    }

    out.push('# ФизиоПрогрес — Персонализиран експорт за Gemini');
    out.push(`- **Период**: ${scopeLabelBg}`);
    out.push(`- **Генериран на**: ${new Date().toISOString()}`);
    out.push(
      `- **Активни категории**: ${enabledBlocks.length} от ${GEMINI_SECTION_KEYS.length}`,
    );
    out.push('');

    if (execData) {
      out.push('<executive_analytics>');
      out.push('## Предварително обобщение и ключови трендове');
      out.push(formatExecutiveAnalyticsMarkdown(execData, false));
      out.push('</executive_analytics>');
      out.push('');
    }

    for (const b of enabledBlocks) {
      out.push(`<${b.xmlTag}>`);
      out.push(`## ${b.titleBg}`);
      out.push(b.markdownBody);
      out.push(`</${b.xmlTag}>`);
      out.push('');
    }

    content = `${out.join('\n').trim()}\n`;
  } else if (config.fileFormat === 'txt') {
    const out: string[] = [];
    if (instructionsText) {
      out.push('<gemini_instructions>');
      out.push(instructionsText);
      out.push('</gemini_instructions>');
      out.push('');
    }

    out.push('ФИЗИОПРОГРЕС — ПЕРСОНАЛИЗИРАН ЕКСПОРТ ЗА GEMINI');
    out.push(`Период: ${scopeLabelBg}`);
    out.push(`Генериран на: ${new Date().toISOString()}`);
    out.push(`Активни категории: ${enabledBlocks.length} от ${GEMINI_SECTION_KEYS.length}`);
    out.push('');

    if (execData) {
      out.push('<executive_analytics>');
      out.push('=== ПРЕДВАРИТЕЛНО ОБОБЩЕНИЕ И КЛЮЧОВИ ТРЕНДОВЕ ===');
      out.push(formatExecutiveAnalyticsMarkdown(execData, true));
      out.push('</executive_analytics>');
      out.push('');
    }

    for (const b of enabledBlocks) {
      out.push(`=== ${b.titleBg.toUpperCase()} ===`);
      out.push(b.textBody);
      out.push('');
    }

    content = `${out.join('\n').trim()}\n`;
  } else {
    // JSON format — ONLY enabled sections, strictly sanitized
    const sectionsObj: Record<string, unknown> = {};
    for (const b of enabledBlocks) {
      sectionsObj[b.key] = b.jsonData;
    }
    const rawJsonPayload = {
      meta: {
        app: 'ФизиоПрогрес',
        exportedAt: new Date().toISOString(),
        scopeMode: config.scopeMode,
        scopeLabelBg,
        startDate,
        endDate,
        enabledSections: enabledBlocks.map((b) => b.key),
        secretsStripped: true,
        deprecatedFieldsStripped: true,
        base64ImagesStripped: true,
      },
      ...(instructionsText ? { geminiInstructions: instructionsText } : {}),
      ...(execData ? { executiveAnalytics: execData } : {}),
      sections: sectionsObj,
    };
    const sanitizedJsonPayload = stripDeprecatedAndSecretFields(rawJsonPayload);
    content = `${JSON.stringify(sanitizedJsonPayload, null, 2)}\n`;
  }

  const sizeBytes = measureUtf8Bytes(content);
  const approxTokens = estimateTokens(content);
  const contextWindowPct = Math.min(
    100,
    Math.round((approxTokens / GEMINI_CONTEXT_WINDOW_TOKENS) * 1000) / 10,
  );

  let warningLevel: GeminiCustomExportStats['warningLevel'] = 'optimal';
  let warningMessageBg: string | undefined;
  if (approxTokens > 500_000) {
    warningLevel = 'very_large';
    warningMessageBg =
      'Много голям файл (>500K токена) — за по-бърз и точен отговор в Gemini превключи библиотеката на „Компактен индекс“ или стесни периода.';
  } else if (approxTokens > 150_000) {
    warningLevel = 'large';
    warningMessageBg =
      'Голям файл (>150K токена) — напълно се побира в Gemini 1M контекст, но можеш да изключиш ненужни секции за по-фокусиран анализ.';
  }

  const mimeType =
    config.fileFormat === 'json'
      ? 'application/json;charset=utf-8'
      : config.fileFormat === 'txt'
        ? 'text/plain;charset=utf-8'
        : 'text/markdown;charset=utf-8';

  const filename = `fizioprogres-gemini-${rangeSlug}-${endDate}.${config.fileFormat}`;

  return {
    filename,
    mimeType,
    content,
    config,
    stats: {
      scopeMode: config.scopeMode,
      startDate,
      endDate,
      scopeLabelBg,
      fileFormat: config.fileFormat,
      sizeBytes,
      sizeLabel: formatBytesBg(sizeBytes),
      charCount: content.length,
      approxTokens,
      contextWindowPct,
      enabledSectionsCount: enabledBlocks.length,
      totalSectionsCount: GEMINI_SECTION_KEYS.length,
      warningLevel,
      ...(warningMessageBg ? { warningMessageBg } : {}),
      sectionStats,
    },
  };
}

/**
 * Triggers a 100% browser-local file download via Blob & URL.createObjectURL.
 */
export function triggerCustomGeminiDownload(
  payload: Pick<GeminiCustomExportPayload, 'filename' | 'mimeType' | 'content'>,
): void {
  const blob = new Blob([payload.content], { type: payload.mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = payload.filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}
