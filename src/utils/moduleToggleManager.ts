import type {
  DiaryState,
  FeatureTogglesConfig,
  SiteUiModeConfig,
  SiteUiModePresetId,
  WebKnowledgeItem,
  WebKnowledgeSourceName,
} from '../types/fitness';
import type { AppPage } from './navigation';
import { moveWebKnowledgeToTrashVault } from './imageVault';

export type FeatureToggleKey = keyof FeatureTogglesConfig;

export type ResolvedFeatureToggles = Required<FeatureTogglesConfig>;

export const ALL_FEATURE_TOGGLE_KEYS: FeatureToggleKey[] = [
  'aiVitalsTriageAndChat',
  'aiGeneralFitnessCoach',
  'aiSelfLearningBrain',
  'aiBackgroundWebLearning',
  'aiGeminiApiEngine',
  'aiGeminiExportAndBridge',
  'aiResourceGuardPanel',
  'moduleVitals14dMonitor',
  'moduleActivityCharts',
  'moduleWeeklyScorecard',
  'moduleAntiSpiral',
  'moduleVisualMediaVault',
  'moduleUiAdaptation',
  'moduleHevyWorkouts',
  'moduleGoalsAndAdvice',
  'moduleBodyAndMuscles',
  'moduleCalendarHistory',
  'moduleDailyPlannerAndGuide',
];

export const AI_FEATURE_TOGGLE_KEYS: FeatureToggleKey[] = [
  'aiVitalsTriageAndChat',
  'aiGeneralFitnessCoach',
  'aiSelfLearningBrain',
  'aiBackgroundWebLearning',
  'aiGeminiApiEngine',
  'aiGeminiExportAndBridge',
  'aiResourceGuardPanel',
];

export const SITE_MODULE_TOGGLE_KEYS: FeatureToggleKey[] = [
  'moduleVitals14dMonitor',
  'moduleActivityCharts',
  'moduleWeeklyScorecard',
  'moduleAntiSpiral',
  'moduleVisualMediaVault',
  'moduleUiAdaptation',
  'moduleHevyWorkouts',
  'moduleGoalsAndAdvice',
  'moduleBodyAndMuscles',
  'moduleCalendarHistory',
  'moduleDailyPlannerAndGuide',
];

export const DEFAULT_FEATURE_TOGGLES: ResolvedFeatureToggles = {
  aiVitalsTriageAndChat: true,
  aiGeneralFitnessCoach: true,
  aiSelfLearningBrain: true,
  aiBackgroundWebLearning: true,
  aiGeminiApiEngine: true,
  aiGeminiExportAndBridge: true,
  aiResourceGuardPanel: true,
  moduleVitals14dMonitor: true,
  moduleActivityCharts: true,
  moduleWeeklyScorecard: true,
  moduleAntiSpiral: true,
  moduleVisualMediaVault: true,
  moduleUiAdaptation: true,
  moduleHevyWorkouts: true,
  moduleGoalsAndAdvice: true,
  moduleBodyAndMuscles: true,
  moduleCalendarHistory: true,
  moduleDailyPlannerAndGuide: true,
};

export interface ToggleableFeatureMeta {
  key: FeatureToggleKey;
  group: 'ai' | 'site';
  label: string;
  shortDescription: string;
  impactWhenOff: string;
  legendModuleIds: string[];
  affectsBackgroundTasks?: boolean;
}

export const TOGGLEABLE_FEATURES_CATALOG: ToggleableFeatureMeta[] = [
  // AI & Smart Functions
  {
    key: 'aiVitalsTriageAndChat',
    group: 'ai',
    label: 'Vitals AI преглед („Болен или недоспал?“) + дневен чат за лечение',
    shortDescription:
      'Сравнява RHR, HRV, сън, температура и SpO2 с 14-дневната ти база + почасов здравен чекин и OTC проверка.',
    impactWhenOff:
      'Скрива двете Vitals AI карти в таб „Днес“. Всички записани биометрики, епизоди и почасови чекини остават запазени.',
    legendModuleIds: ['vitals-illness-triage', 'intraday-health-chat'],
  },
  {
    key: 'aiGeneralFitnessCoach',
    group: 'ai',
    label: 'Общ AI Фитнес & Здраве Коуч чат',
    shortDescription:
      'Интерактивният чат на живо и библиотеката със запазени AI протоколи в раздел „AI Коуч (Live)“.',
    impactWhenOff:
      'Скрива чата и запазените протоколи. Дневните логове, Hevy тренировките и протоколите в database.json не се трият.',
    legendModuleIds: ['live-ai-coach', 'live-coach-saved-protocols'],
  },
  {
    key: 'aiSelfLearningBrain',
    group: 'ai',
    label: 'Самообучаващ се мозък, лични правила & Bot IQ',
    shortDescription:
      'Лични правила в Локалния Мозък, Bot IQ рейтинг, статистически открития и авто-запаметяване от чата.',
    impactWhenOff:
      'Скрива панела „Самообучаващ се мозък“ и спира авто-добавянето на правила. Съществуващите правила остават непокътнати.',
    legendModuleIds: ['local-self-learning-brain'],
  },
  {
    key: 'aiBackgroundWebLearning',
    group: 'ai',
    label: 'Фоново учене от YouTube, Reddit, StackExchange & научни бази',
    shortDescription:
      'Тихото фоново и ежедневно автономно четене на статии, видеа и научни публикации (OpenAlex, EuropePMC, Wiki).',
    impactWhenOff:
      'Спира веднага всички фонови и дневни таймери за учене и освобождава мрежа/RAM. Вече научените знания остават в IndexedDB.',
    legendModuleIds: [],
    affectsBackgroundTasks: true,
  },
  {
    key: 'aiGeminiApiEngine',
    group: 'ai',
    label: 'Вграден Gemini API (селектор на модели & брояч на квоти)',
    shortDescription:
      'Връзка с Google Gemini API, избор на модели (Flash/Pro) и тракер на дневната/минутната квота.',
    impactWhenOff:
      'Скрива API настройките и спира всички външни Gemini API заявки. Останалите включени AI функции (напр. Vitals) работят 100% локално с 0 API.',
    legendModuleIds: ['ai-quota-tracker', 'live-coach-api-settings'],
  },
  {
    key: 'aiGeminiExportAndBridge',
    group: 'ai',
    label: 'Експорт на .md/.json файлове и „Отвори в Gemini Pro (0 API)“',
    shortDescription:
      'Генераторът на готови .md/.json пакети за Gemini/NotebookLM и бързите бутони за копиране към Gemini Pro.',
    impactWhenOff:
      'Скрива панела за AI файлове и бутоните за мост към Gemini Pro. Пълният бекъп на database.json в „Анализ“ остава активен.',
    legendModuleIds: ['gemini-file-export'],
  },
  {
    key: 'aiResourceGuardPanel',
    group: 'ai',
    label: 'Монитор на RAM & Лимити на файловете',
    shortDescription:
      'Компактната RAM/CPU лента и панелът за контрол на паметта, броя записи и аварийна спирачка.',
    impactWhenOff:
      'Скрива визуалните панели за RAM и лимити, докато вътрешната защита на браузъра продължава да пази производителността.',
    legendModuleIds: ['resource-guard-panel'],
  },

  // Separate Site Modules
  {
    key: 'moduleVitals14dMonitor',
    group: 'site',
    label: '14-дневен Vitals Монитор & Епизоди на боледуване',
    shortDescription:
      'Тенденциите за RHR, HRV, температура, SpO2, дишане и активните епизоди на боледуване в „Анализ“.',
    impactWhenOff:
      'Скрива панела за 14д Vitals монитор. Всички дневни Vitals стойности и епизоди остават запазени в базата.',
    legendModuleIds: ['vitals-14d-monitor'],
  },
  {
    key: 'moduleActivityCharts',
    group: 'site',
    label: 'Графики на дневна активност & енергия (в таб „Днес“)',
    shortDescription:
      'Визуални графики за крачки, калории, сън, HRV и тренд на енергията в страницата „Днес“.',
    impactWhenOff:
      'Скрива графиките под дневния формуляр за по-бърз и изчистен екран. Никакви логове не се трият.',
    legendModuleIds: ['daily-activity-charts'],
  },
  {
    key: 'moduleWeeklyScorecard',
    group: 'site',
    label: 'Седмична оценка & дисциплина',
    shortDescription:
      'Горният банер със седмичния резултат, серия навици и сравнение с миналата седмица.',
    impactWhenOff:
      'Скрива банера в горната част на страницата. Данните за навици и тренировки остават непокътнати.',
    legendModuleIds: ['weekly-scorecard'],
  },
  {
    key: 'moduleAntiSpiral',
    group: 'site',
    label: 'Анти-спирала & Бърз рестарт',
    shortDescription:
      'Бутонът в навигацията и картата за бърз 3-минутен рестарт при тежък или пропуснат ден.',
    impactWhenOff:
      'Скрива бутона „Анти-спирала“ в хедъра и банера в „Днес“.',
    legendModuleIds: ['anti-spiral-reset'],
  },
  {
    key: 'moduleVisualMediaVault',
    group: 'site',
    label: 'Визуална Галерия & Снимки на прогреса',
    shortDescription:
      'Локалното хранилище (IndexedDB) за снимки на тялото, храна и графики.',
    impactWhenOff:
      'Скрива галерията от интерфейса. Всички снимки в IndexedDB -> images остават 100% запазени.',
    legendModuleIds: ['visual-media-vault'],
  },
  {
    key: 'moduleUiAdaptation',
    group: 'site',
    label: 'Адаптивен интерфейс (авто-подреждане)',
    shortDescription:
      'Панелът за автоматично пренареждане на секциите според честотата на използване.',
    impactWhenOff:
      'Скрива панела за UI адаптация и оставя стандартното подреждане.',
    legendModuleIds: ['ui-adaptation-panel'],
  },
  {
    key: 'moduleHevyWorkouts',
    group: 'site',
    label: 'Hevy Тренировки & Прогрес',
    shortDescription:
      'Разделът за импорт на Hevy CSV, анализ на серии, тежести и обем по упражнения.',
    impactWhenOff:
      'Скрива раздела от менюто. Всички импортирани Hevy тренировки остават в database.json.',
    legendModuleIds: ['hevy-workouts-hub', 'exercise-muscle-mapper'],
  },
  {
    key: 'moduleGoalsAndAdvice',
    group: 'site',
    label: 'Цели & Интелигентни препоръки',
    shortDescription:
      'Страниците „Цели“ и „Съвети“ (прогрес по цели, калории, делиод и натоварване).',
    impactWhenOff:
      'Скрива „Цели“ и „Съвети“ от менюто. Всички твои цели остават запазени.',
    legendModuleIds: ['goals-tracker', 'intelligent-coach-advisor'],
  },
  {
    key: 'moduleBodyAndMuscles',
    group: 'site',
    label: '3D Тяло, Сравнение & Мускулен растеж',
    shortDescription:
      'Страниците „Сравнение“ и „Мускули“ за визуализация на възстановяване и прогрес по мускулни групи.',
    impactWhenOff:
      'Скрива „Сравнение“ и „Мускули“ от менюто. Измерванията и логовете остават непокътнати.',
    legendModuleIds: ['body-3d-compare', 'muscle-growth-lab', 'bia-body-composition'],
  },
  {
    key: 'moduleCalendarHistory',
    group: 'site',
    label: 'Календар & История на записите',
    shortDescription:
      'Страниците „Календар“ и „История“ за преглед на минали дни и тенденции.',
    impactWhenOff:
      'Скрива „Календар“ и „История“ от менюто „Още“. Никакви исторически записи не се трият.',
    legendModuleIds: ['calendar-overview', 'history-log-table'],
  },
  {
    key: 'moduleDailyPlannerAndGuide',
    group: 'site',
    label: 'План на деня & Кога да влизам в сайта',
    shortDescription:
      'Почасов план за крачки/тренировка/сън според Vitals и жив гид „Кога да влизам в сайта“ с авто-отмятане.',
    impactWhenOff:
      'Скрива картите за дневен план и гида за влизане в таб „Днес“. Подробните ти цели и график остават запазени.',
    legendModuleIds: ['daily-execution-planner', 'site-usage-guide'],
  },
];

export interface ModulePresetDefinition {
  id: Exclude<SiteUiModePresetId, 'custom'>;
  label: string;
  subtitle: string;
  toggles: ResolvedFeatureToggles;
}

export const MODULE_PRESETS: ModulePresetDefinition[] = [
  {
    id: 'full',
    label: 'Пълен режим',
    subtitle: 'Всички AI функции и фитнес/здравни модули са включени.',
    toggles: { ...DEFAULT_FEATURE_TOGGLES },
  },
  {
    id: 'vitals_local_only',
    label: 'Само Vitals (100% локално, 0 API)',
    subtitle:
      'Оставя Vitals прегледа и дневния чат напълно локално (0 API); спира общия AI чат, мозъка, фоновото учене и Gemini API.',
    toggles: {
      ...DEFAULT_FEATURE_TOGGLES,
      aiVitalsTriageAndChat: true,
      aiGeneralFitnessCoach: false,
      aiSelfLearningBrain: false,
      aiBackgroundWebLearning: false,
      aiGeminiApiEngine: false,
      aiGeminiExportAndBridge: false,
      aiResourceGuardPanel: false,
      moduleUiAdaptation: false,
    },
  },
  {
    id: 'fitness_no_ai',
    label: 'Чист Фитнес & Здраве (без AI)',
    subtitle:
      'Изключва всички 7 AI функции; оставя целия Фитнес, Vitals монитор, Hevy, Цели, Тяло и Галерия.',
    toggles: {
      ...DEFAULT_FEATURE_TOGGLES,
      aiVitalsTriageAndChat: false,
      aiGeneralFitnessCoach: false,
      aiSelfLearningBrain: false,
      aiBackgroundWebLearning: false,
      aiGeminiApiEngine: false,
      aiGeminiExportAndBridge: false,
      aiResourceGuardPanel: false,
    },
  },
  {
    id: 'minimal_tracker',
    label: 'Минимален дневен тракер',
    subtitle:
      'Само дневен чекин, Vitals 14д монитор, Hevy тренировки, история и бекъп — максимална лекота.',
    toggles: {
      aiVitalsTriageAndChat: false,
      aiGeneralFitnessCoach: false,
      aiSelfLearningBrain: false,
      aiBackgroundWebLearning: false,
      aiGeminiApiEngine: false,
      aiGeminiExportAndBridge: false,
      aiResourceGuardPanel: false,
      moduleVitals14dMonitor: true,
      moduleActivityCharts: false,
      moduleWeeklyScorecard: false,
      moduleAntiSpiral: false,
      moduleVisualMediaVault: false,
      moduleUiAdaptation: false,
      moduleHevyWorkouts: true,
      moduleGoalsAndAdvice: false,
      moduleBodyAndMuscles: false,
      moduleCalendarHistory: true,
      moduleDailyPlannerAndGuide: false,
    },
  },
];

const VALID_PRESET_IDS = new Set<SiteUiModePresetId>([
  'full',
  'vitals_local_only',
  'fitness_no_ai',
  'minimal_tracker',
  'custom',
]);

export function sanitizeFeatureToggles(raw: unknown): FeatureTogglesConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const clean: FeatureTogglesConfig = {};
  let hasAny = false;
  for (const key of ALL_FEATURE_TOGGLE_KEYS) {
    if (typeof source[key] === 'boolean') {
      clean[key] = source[key] as boolean;
      hasAny = true;
    }
  }
  return hasAny ? clean : undefined;
}

export function sanitizeSiteUiMode(raw: unknown): SiteUiModeConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const featureToggles = sanitizeFeatureToggles(obj.featureToggles);
  const preset =
    typeof obj.preset === 'string' && VALID_PRESET_IDS.has(obj.preset as SiteUiModePresetId)
      ? (obj.preset as SiteUiModePresetId)
      : undefined;
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim().length > 0
      ? obj.updatedAt.trim().slice(0, 64)
      : undefined;

  if (!featureToggles && !preset && !updatedAt) return undefined;
  return {
    ...(preset ? { preset } : {}),
    ...(featureToggles ? { featureToggles } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

/**
 * Resolves feature toggles with 100% backward compatibility:
 * any missing or undefined toggle defaults to true.
 */
export function resolveFeatureToggles(
  siteUiMode?: SiteUiModeConfig,
): ResolvedFeatureToggles {
  const src = siteUiMode?.featureToggles;
  if (!src) {
    return { ...DEFAULT_FEATURE_TOGGLES };
  }
  return {
    aiVitalsTriageAndChat: src.aiVitalsTriageAndChat ?? true,
    aiGeneralFitnessCoach: src.aiGeneralFitnessCoach ?? true,
    aiSelfLearningBrain: src.aiSelfLearningBrain ?? true,
    aiBackgroundWebLearning: src.aiBackgroundWebLearning ?? true,
    aiGeminiApiEngine: src.aiGeminiApiEngine ?? true,
    aiGeminiExportAndBridge: src.aiGeminiExportAndBridge ?? true,
    aiResourceGuardPanel: src.aiResourceGuardPanel ?? true,
    moduleVitals14dMonitor: src.moduleVitals14dMonitor ?? true,
    moduleActivityCharts: src.moduleActivityCharts ?? true,
    moduleWeeklyScorecard: src.moduleWeeklyScorecard ?? true,
    moduleAntiSpiral: src.moduleAntiSpiral ?? true,
    moduleVisualMediaVault: src.moduleVisualMediaVault ?? true,
    moduleUiAdaptation: src.moduleUiAdaptation ?? true,
    moduleHevyWorkouts: src.moduleHevyWorkouts ?? true,
    moduleGoalsAndAdvice: src.moduleGoalsAndAdvice ?? true,
    moduleBodyAndMuscles: src.moduleBodyAndMuscles ?? true,
    moduleCalendarHistory: src.moduleCalendarHistory ?? true,
    moduleDailyPlannerAndGuide: src.moduleDailyPlannerAndGuide ?? true,
  };
}

export function detectMatchingPreset(
  toggles: ResolvedFeatureToggles,
): SiteUiModePresetId {
  for (const preset of MODULE_PRESETS) {
    const allMatch = ALL_FEATURE_TOGGLE_KEYS.every(
      (k) => toggles[k] === preset.toggles[k],
    );
    if (allMatch) {
      return preset.id;
    }
  }
  return 'custom';
}

export function applyModulePreset(
  presetId: Exclude<SiteUiModePresetId, 'custom'>,
  nowIso: string = new Date().toISOString(),
): SiteUiModeConfig {
  const found =
    MODULE_PRESETS.find((p) => p.id === presetId) ?? MODULE_PRESETS[0];
  return {
    preset: found.id,
    featureToggles: { ...found.toggles },
    updatedAt: nowIso,
  };
}

export function toggleSingleFeature(
  current: SiteUiModeConfig | undefined,
  key: FeatureToggleKey,
  enabled: boolean,
  nowIso: string = new Date().toISOString(),
): SiteUiModeConfig {
  const resolved = resolveFeatureToggles(current);
  const nextToggles: ResolvedFeatureToggles = {
    ...resolved,
    [key]: enabled,
  };
  return {
    preset: detectMatchingPreset(nextToggles),
    featureToggles: nextToggles,
    updatedAt: nowIso,
  };
}

export function countEnabledFeatures(toggles: ResolvedFeatureToggles): {
  enabledTotal: number;
  total: number;
  enabledAi: number;
  totalAi: number;
  enabledSite: number;
  totalSite: number;
} {
  const enabledAi = AI_FEATURE_TOGGLE_KEYS.filter((k) => toggles[k]).length;
  const enabledSite = SITE_MODULE_TOGGLE_KEYS.filter((k) => toggles[k]).length;
  return {
    enabledTotal: enabledAi + enabledSite,
    total: ALL_FEATURE_TOGGLE_KEYS.length,
    enabledAi,
    totalAi: AI_FEATURE_TOGGLE_KEYS.length,
    enabledSite,
    totalSite: SITE_MODULE_TOGGLE_KEYS.length,
  };
}

/**
 * Returns true if at least one panel/feature hosted on LiveCoachPage is enabled.
 */
export function isAnyLiveCoachFeatureEnabled(
  toggles: ResolvedFeatureToggles,
): boolean {
  return (
    toggles.aiGeneralFitnessCoach ||
    toggles.aiSelfLearningBrain ||
    toggles.aiGeminiApiEngine ||
    toggles.aiGeminiExportAndBridge ||
    toggles.aiResourceGuardPanel ||
    toggles.moduleVisualMediaVault ||
    toggles.moduleUiAdaptation
  );
}

/**
 * Maps any navigation AppPage to its visibility under current feature toggles.
 * Core tracking & analysis/backup pages ('checkin', 'analysis') are always enabled.
 */
export function isPageEnabled(
  page: AppPage,
  toggles: ResolvedFeatureToggles,
): boolean {
  switch (page) {
    case 'live-coach':
      return isAnyLiveCoachFeatureEnabled(toggles);
    case 'hevy':
      return toggles.moduleHevyWorkouts;
    case 'goals':
    case 'coach':
      return toggles.moduleGoalsAndAdvice;
    case 'overview':
    case 'muscles':
      return toggles.moduleBodyAndMuscles;
    case 'calendar':
    case 'history':
      return toggles.moduleCalendarHistory;
    case 'weekly':
      return toggles.moduleWeeklyScorecard;
    case 'checkin':
    case 'analysis':
    case 'male-health':
    default:
      return true;
  }
}

const LEGEND_MODULE_TOGGLE_MAP: Record<string, FeatureToggleKey> = {
  // Vitals AI
  'vitals-illness-triage': 'aiVitalsTriageAndChat',
  'intraday-health-chat': 'aiVitalsTriageAndChat',
  // General AI Coach
  'live-ai-coach': 'aiGeneralFitnessCoach',
  'live-coach-saved-protocols': 'aiGeneralFitnessCoach',
  // Brain
  'local-self-learning-brain': 'aiSelfLearningBrain',
  // Gemini API & Export
  'ai-quota-tracker': 'aiGeminiApiEngine',
  'live-coach-api-settings': 'aiGeminiApiEngine',
  'gemini-file-export': 'aiGeminiExportAndBridge',
  // Resource Guard
  'resource-guard-panel': 'aiResourceGuardPanel',
  // Site Modules
  'extended-vitals-monitor': 'moduleVitals14dMonitor',
  'checkin-activity-charts': 'moduleActivityCharts',
  'weekly-auto-audit': 'moduleWeeklyScorecard',
  'anti-spiral-reset': 'moduleAntiSpiral',
  'visual-media-vault': 'moduleVisualMediaVault',
  'ui-adaptation-panel': 'moduleUiAdaptation',
  'hevy-workouts': 'moduleHevyWorkouts',
  'hevy-today-lift': 'moduleHevyWorkouts',
  'hevy-library': 'moduleHevyWorkouts',
  'goals-tracker': 'moduleGoalsAndAdvice',
  'detailed-goals-interview': 'moduleGoalsAndAdvice',
  'daily-execution-planner': 'moduleDailyPlannerAndGuide',
  'site-usage-guide': 'moduleDailyPlannerAndGuide',
  'coach-offline-chat': 'moduleGoalsAndAdvice',
  'coach-body-battery': 'moduleGoalsAndAdvice',
  'coach-readiness-hub': 'moduleGoalsAndAdvice',
  'coach-biometric-radar': 'moduleGoalsAndAdvice',
  'coach-workout-generator': 'moduleGoalsAndAdvice',
  'coach-muscle-recovery': 'moduleGoalsAndAdvice',
  'coach-deload-planner': 'moduleGoalsAndAdvice',
  'pain-injury-diary': 'moduleGoalsAndAdvice',
  'coach-weekly-plan': 'moduleGoalsAndAdvice',
  'coach-exercise-recommender': 'moduleGoalsAndAdvice',
  'coach-habit-detective': 'moduleGoalsAndAdvice',
  'coach-habit-tracks': 'moduleGoalsAndAdvice',
  'body-overview-3d': 'moduleBodyAndMuscles',
  'muscles-growth': 'moduleBodyAndMuscles',
  'bia-body-composition': 'moduleBodyAndMuscles',
  'system-database-history': 'moduleCalendarHistory',
};

export function isLegendModuleEnabled(
  moduleId: string,
  toggles: ResolvedFeatureToggles,
): boolean {
  const toggleKey = LEGEND_MODULE_TOGGLE_MAP[moduleId];
  if (!toggleKey) return true;
  return toggles[toggleKey];
}

// ---------------------------------------------------------------------------
// Selective Knowledge Cleanup (STRICTLY AI knowledge ONLY — NEVER user data!)
// ---------------------------------------------------------------------------

export type SelectiveCleanupTargetId =
  | 'web_youtube'
  | 'web_reddit'
  | 'web_stackexchange'
  | 'web_science'
  | 'web_gemini_mentor'
  | 'rules_auto'
  | 'rules_all'
  | 'saved_protocols'
  | 'telemetry_and_cursors';

export interface SelectiveCleanupBucketInfo {
  id: SelectiveCleanupTargetId;
  group: 'web_knowledge' | 'brain_state';
  label: string;
  description: string;
  itemCount: number;
  estimatedKb: number;
}

export interface SelectiveCleanupSummary {
  buckets: SelectiveCleanupBucketInfo[];
  totalWebKnowledgeCount: number;
  totalRulesCount: number;
  totalProtocolsCount: number;
}

const SCIENCE_SOURCES = new Set<WebKnowledgeSourceName>([
  'OpenAlex',
  'EuropePMC',
  'Wikipedia',
]);

const AUTO_RULE_SOURCES = new Set([
  'chat_auto',
  'chat_local',
  'stats_auto',
  'gemini_mentor',
]);

function estimateBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return JSON.stringify(value ?? '').length;
  }
}

function bytesToKb(bytes: number): number {
  return Math.round((bytes / 1024) * 10) / 10;
}

export function isWebItemMatchingTarget(
  item: WebKnowledgeItem,
  target: SelectiveCleanupTargetId,
): boolean {
  switch (target) {
    case 'web_youtube':
      return item.sourceName === 'YouTube';
    case 'web_reddit':
      return item.sourceName === 'Reddit';
    case 'web_stackexchange':
      return item.sourceName === 'StackExchange';
    case 'web_science':
      return SCIENCE_SOURCES.has(item.sourceName);
    case 'web_gemini_mentor':
      return item.sourceName === 'GeminiMentor';
    default:
      return false;
  }
}

export function computeSelectiveCleanupSummary(
  state: DiaryState,
  webKnowledge: WebKnowledgeItem[],
): SelectiveCleanupSummary {
  const youtubeItems = webKnowledge.filter((i) => i.sourceName === 'YouTube');
  const redditItems = webKnowledge.filter((i) => i.sourceName === 'Reddit');
  const stackItems = webKnowledge.filter((i) => i.sourceName === 'StackExchange');
  const scienceItems = webKnowledge.filter((i) => SCIENCE_SOURCES.has(i.sourceName));
  const mentorItems = webKnowledge.filter((i) => i.sourceName === 'GeminiMentor');

  const allRules = state.localBrainRules ?? [];
  const autoRules = allRules.filter(
    (r) => !r.verified && AUTO_RULE_SOURCES.has(r.source),
  );
  const protocols = state.savedCoachProtocols ?? [];
  const hasTelemetryOrCursors = Boolean(
    state.brainTelemetry ||
      (state.webAutoLearnSettings?.crawlCursors &&
        Object.keys(state.webAutoLearnSettings.crawlCursors).length > 0),
  );
  const telemetryKb = bytesToKb(
    (state.brainTelemetry ? estimateBytes(state.brainTelemetry) : 0) +
      (state.webAutoLearnSettings?.crawlCursors
        ? estimateBytes(state.webAutoLearnSettings.crawlCursors)
        : 0),
  );

  const buckets: SelectiveCleanupBucketInfo[] = [
    {
      id: 'web_youtube',
      group: 'web_knowledge',
      label: 'YouTube знания (IndexedDB)',
      description: 'Резюмета и бележки от фитнес/здравни YouTube видеа.',
      itemCount: youtubeItems.length,
      estimatedKb: bytesToKb(estimateBytes(youtubeItems)),
    },
    {
      id: 'web_reddit',
      group: 'web_knowledge',
      label: 'Reddit знания (IndexedDB)',
      description: 'Извлечени теми от r/Fitness, r/sleep, r/nutrition.',
      itemCount: redditItems.length,
      estimatedKb: bytesToKb(estimateBytes(redditItems)),
    },
    {
      id: 'web_stackexchange',
      group: 'web_knowledge',
      label: 'Stack Exchange знания (IndexedDB)',
      description: 'Теми от Fitness, Medical Sciences и Biology Stack Exchange.',
      itemCount: stackItems.length,
      estimatedKb: bytesToKb(estimateBytes(stackItems)),
    },
    {
      id: 'web_science',
      group: 'web_knowledge',
      label: 'Научни бази (OpenAlex · EuropePMC · Wikipedia)',
      description: 'Автоматично събрани научни резюмета и статии.',
      itemCount: scienceItems.length,
      estimatedKb: bytesToKb(estimateBytes(scienceItems)),
    },
    {
      id: 'web_gemini_mentor',
      group: 'web_knowledge',
      label: 'Уроци от Gemini Ментор (IndexedDB)',
      description: 'Уроци, усвоени от Gemini консултации и импортирани чатове.',
      itemCount: mentorItems.length,
      estimatedKb: bytesToKb(estimateBytes(mentorItems)),
    },
    {
      id: 'rules_auto',
      group: 'brain_state',
      label: 'Непотвърдени авто-правила в Локалния Мозък',
      description:
        'Изтрива само автоматично извлечените правила; запазва ръчно добавените и потвърдените (✓).',
      itemCount: autoRules.length,
      estimatedKb: bytesToKb(estimateBytes(autoRules)),
    },
    {
      id: 'rules_all',
      group: 'brain_state',
      label: 'Всички правила в Локалния Мозък',
      description: 'Пълно нулиране на списъка localBrainRules в database.json.',
      itemCount: allRules.length,
      estimatedKb: bytesToKb(estimateBytes(allRules)),
    },
    {
      id: 'saved_protocols',
      group: 'brain_state',
      label: 'Запазени AI протоколи',
      description: 'Изчиства списъка savedCoachProtocols от AI чата.',
      itemCount: protocols.length,
      estimatedKb: bytesToKb(estimateBytes(protocols)),
    },
    {
      id: 'telemetry_and_cursors',
      group: 'brain_state',
      label: 'Bot IQ телеметрия & курсори за обхождане',
      description: 'Нулира броячите на Bot IQ и позициите на фоновите курсори.',
      itemCount: hasTelemetryOrCursors ? 1 : 0,
      estimatedKb: telemetryKb,
    },
  ];

  return {
    buckets,
    totalWebKnowledgeCount: webKnowledge.length,
    totalRulesCount: allRules.length,
    totalProtocolsCount: protocols.length,
  };
}

export function selectWebKnowledgeIdsForCleanup(
  webKnowledge: WebKnowledgeItem[],
  targets: SelectiveCleanupTargetId[],
): string[] {
  const targetSet = new Set(targets);
  const ids: string[] = [];
  for (const item of webKnowledge) {
    if (
      (targetSet.has('web_youtube') && item.sourceName === 'YouTube') ||
      (targetSet.has('web_reddit') && item.sourceName === 'Reddit') ||
      (targetSet.has('web_stackexchange') && item.sourceName === 'StackExchange') ||
      (targetSet.has('web_science') && SCIENCE_SOURCES.has(item.sourceName)) ||
      (targetSet.has('web_gemini_mentor') && item.sourceName === 'GeminiMentor')
    ) {
      ids.push(item.id);
    }
  }
  return ids;
}

export interface SelectiveStateCleanupResult {
  nextState: DiaryState;
  stateChanged: boolean;
  removedRulesCount: number;
  removedProtocolsCount: number;
  resetTelemetry: boolean;
  resetCursors: boolean;
}

/**
 * Pure state-cleanup builder: ONLY clears selected AI knowledge buckets.
 * GUARANTEES 100% preservation of all user Fitness, Health, Vitals, Habits,
 * Supplement Cycles, Goals, Hevy Workouts, Illness Episodes, Intraday Check-ins,
 * and Media Gallery records.
 */
export function buildSelectiveStateCleanupPatch(
  state: DiaryState,
  targets: SelectiveCleanupTargetId[],
): SelectiveStateCleanupResult {
  const targetSet = new Set(targets);
  const nextState: DiaryState = { ...state };
  let stateChanged = false;
  let removedRulesCount = 0;
  let removedProtocolsCount = 0;
  let resetTelemetry = false;
  let resetCursors = false;

  const existingRules = state.localBrainRules ?? [];
  if (targetSet.has('rules_all')) {
    if (existingRules.length > 0 || state.localBrainRules !== undefined) {
      removedRulesCount = existingRules.length;
      nextState.localBrainRules = [];
      stateChanged = true;
    }
  } else if (targetSet.has('rules_auto')) {
    const kept = existingRules.filter(
      (r) => r.verified || !AUTO_RULE_SOURCES.has(r.source),
    );
    removedRulesCount = existingRules.length - kept.length;
    if (removedRulesCount > 0) {
      nextState.localBrainRules = kept;
      stateChanged = true;
    }
  }

  const existingProtocols = state.savedCoachProtocols ?? [];
  if (targetSet.has('saved_protocols')) {
    if (existingProtocols.length > 0 || state.savedCoachProtocols !== undefined) {
      removedProtocolsCount = existingProtocols.length;
      nextState.savedCoachProtocols = [];
      stateChanged = true;
    }
  }

  if (targetSet.has('telemetry_and_cursors')) {
    if (state.brainTelemetry !== undefined) {
      delete nextState.brainTelemetry;
      resetTelemetry = true;
      stateChanged = true;
    }
    if (state.webAutoLearnSettings?.crawlCursors) {
      const nextWebSettings = { ...state.webAutoLearnSettings };
      delete nextWebSettings.crawlCursors;
      nextState.webAutoLearnSettings = nextWebSettings;
      resetCursors = true;
      stateChanged = true;
    }
  }

  return {
    nextState,
    stateChanged,
    removedRulesCount,
    removedProtocolsCount,
    resetTelemetry,
    resetCursors,
  };
}

/**
 * Deletes ONLY selected webKnowledge items from IndexedDB (SiteBrainVault -> webKnowledge).
 * NEVER touches IndexedDB -> images.
 */
export async function executeSelectiveWebKnowledgeCleanup(
  webKnowledge: WebKnowledgeItem[],
  targets: SelectiveCleanupTargetId[],
): Promise<{ deletedCount: number; deletedIds: string[] }> {
  const deletedIds = selectWebKnowledgeIdsForCleanup(webKnowledge, targets);
  if (deletedIds.length === 0) {
    return { deletedCount: 0, deletedIds: [] };
  }
  const idSet = new Set(deletedIds);
  const matchedItems = webKnowledge.filter((item) => idSet.has(item.id));
  await moveWebKnowledgeToTrashVault(matchedItems, 'selective_cleanup');
  return { deletedCount: matchedItems.length, deletedIds };
}
