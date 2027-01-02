import type {
  FeatureTogglesConfig,
  SiteUiModeConfig,
  WorkspaceFolder,
  WorkspaceLayoutConfig,
  WorkspaceLayoutPreset,
  WorkspaceTab,
} from '../types/fitness';
import { resolveFeatureToggles } from './moduleToggleManager';

export const WORKSPACE_LAYOUT_VERSION = 1;

export type WorkspaceIconKey =
  | 'activity'
  | 'dumbbell'
  | 'chart'
  | 'cpu'
  | 'heart'
  | 'calendar'
  | 'target'
  | 'brain'
  | 'shield'
  | 'layers'
  | 'folder'
  | 'sparkles'
  | 'sliders'
  | 'database';

export interface WorkspaceIconOption {
  id: WorkspaceIconKey;
  label: string;
}

export const WORKSPACE_ICON_OPTIONS: WorkspaceIconOption[] = [
  { id: 'activity', label: 'Активност / Vitals' },
  { id: 'dumbbell', label: 'Тренировки' },
  { id: 'chart', label: 'Анализ' },
  { id: 'cpu', label: 'AI & Инструменти' },
  { id: 'heart', label: 'Здраве' },
  { id: 'target', label: 'Цели' },
  { id: 'brain', label: 'Коуч / Мозък' },
  { id: 'calendar', label: 'Календар / План' },
  { id: 'shield', label: 'Защита / Лимити' },
  { id: 'layers', label: 'Тяло / Мускули' },
  { id: 'database', label: 'История / Архив' },
  { id: 'sliders', label: 'Настройки' },
  { id: 'sparkles', label: 'Експорт' },
  { id: 'folder', label: 'Папка' },
];

export type WorkspaceModuleCategory =
  | 'today_vitals'
  | 'training_body'
  | 'analysis_coach'
  | 'ai_tools';

export interface WorkspaceModuleDefinition {
  id: string;
  defaultTitle: string;
  category: WorkspaceModuleCategory;
  description: string;
  defaultSize: 'full' | 'half';
  legacyFeatureToggleKey?: keyof FeatureTogglesConfig;
  hasBackgroundProcess?: boolean;
  /** Legacy data-module-id aliases that live inside this workspace module */
  aliasIds?: string[];
}

export const WORKSPACE_CATEGORY_LABELS: Record<WorkspaceModuleCategory, string> = {
  today_vitals: 'Днес & Vitals',
  training_body: 'Тренировки, Тяло & Цели',
  analysis_coach: 'Анализ & Интелигентен Коуч',
  ai_tools: 'AI Коуч, База & Инструменти',
};

/**
 * Strictly fitness, health, Vitals, training, analytics, goals, body, AI coach and useful tools.
 * Zero dating/love/sexology modules.
 */
export const WORKSPACE_MODULE_CATALOG: WorkspaceModuleDefinition[] = [
  // 1. Днес & Vitals
  {
    id: 'anti-spiral-reset',
    defaultTitle: 'Анти-спирала & Бърз рестарт',
    category: 'today_vitals',
    description: 'Режим за възстановяване при натоварен ден и бърз рестарт без загуба на данни.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleAntiSpiral',
  },
  {
    id: 'checkin-daily-form',
    defaultTitle: 'Дневен запис (Тяло, Сън, Хранене, Навици)',
    category: 'today_vitals',
    description: 'Централна форма за тегло, сън, Huawei Watch синхронизация, макроси, крачки, навици и 7-дневна лента.',
    defaultSize: 'full',
    aliasIds: [
      'checkin-body-sleep',
      'checkin-nutrition-steps',
      'checkin-habits',
      'checkin-workout-notes',
    ],
  },
  {
    id: 'vitals-illness-triage',
    defaultTitle: 'Vitals AI Преглед: Болен или Недоспал?',
    category: 'today_vitals',
    description: 'Локален и AI триаж по температура, HRV, RHR, SpO2 и симптоми.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'aiVitalsTriageAndChat',
  },
  {
    id: 'intraday-health-chat',
    defaultTitle: 'Почасов Vitals дневник & Чат за лечение',
    category: 'today_vitals',
    description: 'Проследяване на симптоми, лекарства и динамика през деня.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'aiVitalsTriageAndChat',
  },
  {
    id: 'daily-execution-planner',
    defaultTitle: 'План на деня по часове',
    category: 'today_vitals',
    description: 'Интерактивен дневен график за тренировки, хранене, крачки и сън.',
    defaultSize: 'half',
    legacyFeatureToggleKey: 'moduleDailyPlannerAndGuide',
  },
  {
    id: 'site-usage-guide',
    defaultTitle: 'Кога да влизам в сайта',
    category: 'today_vitals',
    description: 'Кратък чеклист кога да попълваш сутрешните, дневните и вечерните метрики.',
    defaultSize: 'half',
    legacyFeatureToggleKey: 'moduleDailyPlannerAndGuide',
  },
  {
    id: 'checkin-activity-charts',
    defaultTitle: 'Графики: Крачки, TDEE и Калории',
    category: 'today_vitals',
    description: 'SVG графики за дневни крачки и баланс на приети спрямо изгорени калории.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleActivityCharts',
  },

  // 2. Тренировки, Тяло & Цели
  {
    id: 'hevy-workouts',
    defaultTitle: 'Hevy Тренировки, История & Импорт',
    category: 'training_body',
    description: 'CSV импорт от Hevy, история на серии, тоннаж и прогрес по упражнения.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleHevyWorkouts',
    hasBackgroundProcess: true,
  },
  {
    id: 'hevy-today-lift',
    defaultTitle: 'Днешна тренировка & План за серии',
    category: 'training_body',
    description: 'Интерактивен планер за днешната зала с целеви килограми и повторения.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleHevyWorkouts',
  },
  {
    id: 'hevy-library',
    defaultTitle: 'Библиотека упражнения & Мускули',
    category: 'training_body',
    description: 'Каталог упражнения и персонални връзки към мускулни групи.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleHevyWorkouts',
  },
  {
    id: 'body-overview-3d',
    defaultTitle: '3D Тяло, Профил & Сравнение',
    category: 'training_body',
    description: 'Интерактивен анатомичен преглед и сравнение между дати.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleBodyAndMuscles',
  },
  {
    id: 'muscles-growth',
    defaultTitle: 'Мускулни групи & Графика на растежа',
    category: 'training_body',
    description: 'Натрупана мускулна маса по групи, разпределение и физиологичен модел.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleBodyAndMuscles',
  },
  {
    id: 'bia-body-composition',
    defaultTitle: 'BIA Телесен състав & Мазнини',
    category: 'training_body',
    description: 'Измервания на процент мазнини, скелетна мускулна маса и тренд.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleBodyAndMuscles',
  },
  {
    id: 'detailed-goals-interview',
    defaultTitle: 'Детайлни цели, График & AI Интервю',
    category: 'training_body',
    description: 'Конкретни цели, делнична/уикенд рутина и 24-въпросно интервю.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleGoalsAndAdvice',
  },
  {
    id: 'goals-tracker',
    defaultTitle: '3 Ключови цели & Съвети за сън',
    category: 'training_body',
    description: 'Проследяване на 3 основни фитнес цели и персонализирани насоки за възстановяване.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleGoalsAndAdvice',
  },

  // 3. Анализ & Интелигентен Коуч
  {
    id: 'extended-vitals-monitor',
    defaultTitle: '14-дневен Vitals Монитор & Епизоди',
    category: 'analysis_coach',
    description: 'HRV, RHR, температура, SpO2, дишане, кръвно и журнал на боледувания.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleVitals14dMonitor',
  },
  {
    id: 'coach-readiness-hub',
    defaultTitle: 'Коуч: Готовност, Body Battery & Радар',
    category: 'analysis_coach',
    description: 'Оценка на дневна готовност, биометричен радар и мускулно възстановяване.',
    defaultSize: 'full',
    aliasIds: ['coach-body-battery', 'coach-biometric-radar', 'coach-muscle-recovery'],
  },
  {
    id: 'weekly-auto-audit',
    defaultTitle: 'Седмична оценка & Дисциплина',
    category: 'analysis_coach',
    description: 'Автоматичен седмичен одит на сън, крачки, тренировки и навици.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleWeeklyScorecard',
  },
  {
    id: 'coach-training-lab',
    defaultTitle: 'Генератор на тренировки & Офлайн Коуч',
    category: 'analysis_coach',
    description: 'Препоръки за упражнения, генератор на тренировка и локален офлайн чат.',
    defaultSize: 'full',
    aliasIds: [
      'coach-exercise-recommender',
      'coach-workout-generator',
      'coach-offline-chat',
    ],
  },
  {
    id: 'coach-deload-planner',
    defaultTitle: 'Седмичен план, Делоуд & Болки/Травми',
    category: 'analysis_coach',
    description: 'Автоматичен делоуд планер, седмична структура и дневник за стави/травми.',
    defaultSize: 'full',
    aliasIds: ['coach-weekly-plan', 'pain-injury-diary'],
  },
  {
    id: 'coach-habits-lab',
    defaultTitle: 'Детектив на навици & 90-дневен Heatmap',
    category: 'analysis_coach',
    description: 'Корелации между навици, сън и представяне + 90-дневна топлинна карта.',
    defaultSize: 'full',
    aliasIds: ['coach-habit-detective', 'coach-habit-tracks'],
  },
  {
    id: 'coach-anabolic-env',
    defaultTitle: 'Анаболна среда & Прогноза за цели',
    category: 'analysis_coach',
    description: 'Индекс на анаболната среда и прогноза за достигане на целите.',
    defaultSize: 'full',
  },
  {
    id: 'analysis-strength-boxing',
    defaultTitle: 'Сила, Бокс, Хронотип & Макроси',
    category: 'analysis_coach',
    description: 'HRV тайминг, хронотип на съня и адаптивни калории/макроси.',
    defaultSize: 'full',
    aliasIds: [
      'analysis-hrv-timing',
      'analysis-sleep-chronotype',
      'analysis-adaptive-macros',
    ],
  },
  {
    id: 'analysis-mev-mrv',
    defaultTitle: 'Обем (MEV/MRV), PRs, Решения & Кодекс',
    category: 'analysis_coach',
    description: 'Седмичен обем по мускули, рекорди, Дневник на решенията, Energy ROI и Личен кодекс.',
    defaultSize: 'full',
    aliasIds: [
      'decision-journal',
      'personal-momentum',
      'analysis-energy-roi',
      'analysis-personal-codex',
    ],
  },
  {
    id: 'analysis-mountain-cardio',
    defaultTitle: 'Кардио, Планина & ACWR Натоварване',
    category: 'analysis_coach',
    description: 'Аеробна подготовка, планинска издръжливост и индекс за риск от претоварване.',
    defaultSize: 'full',
    aliasIds: ['analysis-acwr-standards'],
  },
  {
    id: 'analysis-beat-log',
    defaultTitle: 'Дневник за биене на рекорди & Стандарти',
    category: 'analysis_coach',
    description: 'Сравнение със силови стандарти и целеви тежести за следваща сесия.',
    defaultSize: 'full',
    aliasIds: ['analysis-standards'],
  },
  {
    id: 'analysis-supplements',
    defaultTitle: 'Добавки & Цикли',
    category: 'analysis_coach',
    description: 'Управление на добавки, дозировки и периоди на прием/почивка.',
    defaultSize: 'full',
  },

  // 4. AI Коуч, База & Инструменти
  {
    id: 'live-ai-coach',
    defaultTitle: 'AI Фитнес & Здраве Коуч Чат',
    category: 'ai_tools',
    description: 'Интерактивен чат с Gemini API или локален режим, запазени протоколи и настройки.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'aiGeneralFitnessCoach',
    aliasIds: ['live-coach-saved-protocols', 'live-coach-api-settings'],
  },
  {
    id: 'gemini-file-export',
    defaultTitle: 'Експорт за Gemini Pro (.md / .json)',
    category: 'ai_tools',
    description: 'Генериране на структурирани файлове за външен анализ с 0 API разход.',
    defaultSize: 'half',
    legacyFeatureToggleKey: 'aiGeminiExportAndBridge',
  },
  {
    id: 'ai-quota-tracker',
    defaultTitle: 'AI Модели & Брояч на квоти',
    category: 'ai_tools',
    description: 'Избор на Gemini модел и следене на дневните/минутните лимити.',
    defaultSize: 'half',
    legacyFeatureToggleKey: 'aiGeminiApiEngine',
  },
  {
    id: 'local-self-learning-brain',
    defaultTitle: 'Самообучаващ се локален мозък (Bot IQ)',
    category: 'ai_tools',
    description: 'Лични правила, библиотека от научени материали и опционално фоново учене.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'aiSelfLearningBrain',
    hasBackgroundProcess: true,
  },
  {
    id: 'visual-media-vault',
    defaultTitle: 'Визуална Галерия & Снимки на прогреса',
    category: 'ai_tools',
    description: 'Локална криптирана/IndexedDB галерия за снимки на форма и измервания.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleVisualMediaVault',
  },
  {
    id: 'resource-guard-panel',
    defaultTitle: 'Монитор на RAM, CPU & Лимити',
    category: 'ai_tools',
    description: 'Контрол на паметта, лимитите на базата и фоновите процеси.',
    defaultSize: 'half',
    legacyFeatureToggleKey: 'aiResourceGuardPanel',
  },
  {
    id: 'ui-adaptation-panel',
    defaultTitle: 'Адаптивен интерфейс (статистика)',
    category: 'ai_tools',
    description: 'Телеметрия на използваните модули (ръчната подредба винаги е с приоритет).',
    defaultSize: 'half',
    legacyFeatureToggleKey: 'moduleUiAdaptation',
    hasBackgroundProcess: true,
  },
  {
    id: 'system-calendar',
    defaultTitle: 'Календар на минали дни',
    category: 'ai_tools',
    description: 'Редакция и преглед на тренировки и сън по календарни дати.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleCalendarHistory',
  },
  {
    id: 'system-database-history',
    defaultTitle: 'История на записите в базата',
    category: 'ai_tools',
    description: 'Пълна таблица с хронологичните записи за сън, мускулен растеж и тренировки.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleCalendarHistory',
  },
  {
    id: 'system-manual-backup',
    defaultTitle: 'Ръчен JSON Архив & Възстановяване',
    category: 'ai_tools',
    description: 'Изтегляне и импорт на database.json, примерна седмица и нулиране.',
    defaultSize: 'full',
    legacyFeatureToggleKey: 'moduleCalendarHistory',
  },
  {
    id: 'site-recycle-bin',
    defaultTitle: '🗑️ Кошче (Recycle Bin)',
    category: 'ai_tools',
    description:
      'Възстановяване с 1 клик на изтрити табове, папки, профили, правила, записи, снимки и AI знания.',
    defaultSize: 'full',
  },
];

export const WORKSPACE_MODULE_MAP: Record<string, WorkspaceModuleDefinition> =
  Object.fromEntries(WORKSPACE_MODULE_CATALOG.map((m) => [m.id, m]));

export const ALL_WORKSPACE_MODULE_IDS: string[] = WORKSPACE_MODULE_CATALOG.map(
  (m) => m.id,
);

const ALIAS_TO_WORKSPACE_MODULE_ID: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const mod of WORKSPACE_MODULE_CATALOG) {
    map[mod.id] = mod.id;
    for (const alias of mod.aliasIds ?? []) {
      map[alias] = mod.id;
    }
  }
  return map;
})();

export function resolveWorkspaceModuleId(rawId: string): string | null {
  return ALIAS_TO_WORKSPACE_MODULE_ID[rawId] ?? null;
}

function makeSlugId(prefix: string, seed: string): string {
  const normalized = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${normalized || 'custom'}-${Date.now().toString(36).slice(-4)}${rand}`;
}

export function createDefaultWorkspaceLayout(): WorkspaceLayoutConfig {
  return {
    version: WORKSPACE_LAYOUT_VERSION,
    defaultTabId: 'today',
    uiDensity: 'normal',
    sidebarVisibleByDefault: true,
    tabs: [
      {
        id: 'today',
        title: 'Днес & Vitals',
        icon: 'activity',
        folders: [
          {
            id: 'today-core',
            title: 'Дневен чекин и статус',
            icon: 'activity',
            collapsedByDefault: false,
            columns: 1,
            moduleIds: ['anti-spiral-reset', 'checkin-daily-form'],
          },
          {
            id: 'today-vitals-plan',
            title: 'Vitals триаж & Дневен план',
            icon: 'heart',
            collapsedByDefault: false,
            columns: 2,
            moduleIds: [
              'vitals-illness-triage',
              'intraday-health-chat',
              'daily-execution-planner',
              'site-usage-guide',
            ],
          },
          {
            id: 'today-charts',
            title: 'Графики на дневната активност',
            icon: 'chart',
            collapsedByDefault: true,
            columns: 1,
            moduleIds: ['checkin-activity-charts'],
          },
        ],
      },
      {
        id: 'training',
        title: 'Тренировки & Тяло',
        icon: 'dumbbell',
        folders: [
          {
            id: 'training-hevy',
            title: 'Hevy Тренировки & Сесии',
            icon: 'dumbbell',
            collapsedByDefault: false,
            columns: 1,
            moduleIds: ['hevy-workouts', 'hevy-today-lift', 'hevy-library'],
          },
          {
            id: 'training-body',
            title: '3D Тяло, Мускулен растеж & BIA',
            icon: 'layers',
            collapsedByDefault: true,
            columns: 1,
            moduleIds: ['body-overview-3d', 'muscles-growth', 'bia-body-composition'],
          },
          {
            id: 'training-goals',
            title: 'Цели & Дълбоко интервю',
            icon: 'target',
            collapsedByDefault: true,
            columns: 1,
            moduleIds: ['detailed-goals-interview', 'goals-tracker'],
          },
        ],
      },
      {
        id: 'analysis',
        title: 'Анализ & Коуч',
        icon: 'chart',
        folders: [
          {
            id: 'analysis-readiness',
            title: 'Готовност, Vitals 14д & Седмичен одит',
            icon: 'heart',
            collapsedByDefault: false,
            columns: 1,
            moduleIds: [
              'extended-vitals-monitor',
              'coach-readiness-hub',
              'weekly-auto-audit',
            ],
          },
          {
            id: 'analysis-coach-lab',
            title: 'Коуч Лаборатория: План, Делоуд & Навици',
            icon: 'brain',
            collapsedByDefault: true,
            columns: 1,
            moduleIds: [
              'coach-training-lab',
              'coach-deload-planner',
              'coach-habits-lab',
              'coach-anabolic-env',
            ],
          },
          {
            id: 'analysis-deep',
            title: 'Дълбоки анализи, Обем, Кардио & Добавки',
            icon: 'chart',
            collapsedByDefault: true,
            columns: 1,
            moduleIds: [
              'analysis-strength-boxing',
              'analysis-mev-mrv',
              'analysis-mountain-cardio',
              'analysis-beat-log',
              'analysis-supplements',
            ],
          },
        ],
      },
      {
        id: 'tools',
        title: 'AI & Инструменти',
        icon: 'cpu',
        folders: [
          {
            id: 'tools-ai',
            title: 'AI Коуч, Експорт & Квоти',
            icon: 'sparkles',
            collapsedByDefault: false,
            columns: 2,
            moduleIds: ['live-ai-coach', 'gemini-file-export', 'ai-quota-tracker'],
          },
          {
            id: 'tools-brain-media',
            title: 'Самообучаващ се мозък & Галерия',
            icon: 'brain',
            collapsedByDefault: true,
            columns: 1,
            moduleIds: ['local-self-learning-brain', 'visual-media-vault'],
          },
          {
            id: 'tools-system',
            title: 'Система, Календар, История & Архив',
            icon: 'database',
            collapsedByDefault: true,
            columns: 2,
            moduleIds: [
              'resource-guard-panel',
              'ui-adaptation-panel',
              'site-recycle-bin',
              'system-calendar',
              'system-database-history',
              'system-manual-backup',
            ],
          },
        ],
      },
    ],
    hiddenModuleIds: [],
    customTitles: {},
    moduleSizes: {
      'daily-execution-planner': 'half',
      'site-usage-guide': 'half',
      'gemini-file-export': 'half',
      'ai-quota-tracker': 'half',
      'resource-guard-panel': 'half',
      'ui-adaptation-panel': 'half',
    },
    presets: [],
  };
}

export interface BuiltInWorkspacePreset {
  id: string;
  name: string;
  description: string;
  build: () => WorkspaceLayoutConfig;
}

export const WORKSPACE_BUILTIN_PRESETS: BuiltInWorkspacePreset[] = [
  {
    id: 'minimal-daily',
    name: '⚡ Минимален Ежедневен',
    description:
      'Само най-важното за деня, тренировките и Vitals — тежките и редки модули са скрити и не се зареждат в паметта.',
    build: () => {
      const keep = new Set([
        'anti-spiral-reset',
        'checkin-daily-form',
        'vitals-illness-triage',
        'daily-execution-planner',
        'hevy-workouts',
        'today-lift-planner',
        'coach-readiness-hub',
        'system-manual-backup',
      ]);
      return sanitizeWorkspaceLayout({
        version: WORKSPACE_LAYOUT_VERSION,
        defaultTabId: 'min-today',
        uiDensity: 'normal',
        sidebarVisibleByDefault: true,
        tabs: [
          {
            id: 'min-today',
            title: 'Днес',
            icon: 'zap',
            folders: [
              {
                id: 'min-daily-core',
                title: 'Ежедневен старт & Vitals',
                icon: 'activity',
                collapsedByDefault: false,
                columns: 1,
                moduleIds: [
                  'anti-spiral-reset',
                  'checkin-daily-form',
                  'vitals-illness-triage',
                ],
              },
              {
                id: 'min-plan',
                title: 'План на деня & Бекъп',
                icon: 'calendar',
                collapsedByDefault: true,
                columns: 2,
                moduleIds: ['daily-execution-planner', 'system-manual-backup'],
              },
            ],
          },
          {
            id: 'min-training',
            title: 'Тренировки',
            icon: 'dumbbell',
            folders: [
              {
                id: 'min-hevy',
                title: 'Hevy & Днешна тренировка',
                icon: 'dumbbell',
                collapsedByDefault: false,
                columns: 1,
                moduleIds: ['today-lift-planner', 'hevy-workouts', 'coach-readiness-hub'],
              },
            ],
          },
        ],
        hiddenModuleIds: ALL_WORKSPACE_MODULE_IDS.filter((id) => !keep.has(id)),
        moduleSizes: {
          'daily-execution-planner': 'half',
          'system-manual-backup': 'half',
        },
      })!;
    },
  },
  {
    id: 'vitals-fast',
    name: '🩺 Фокус Здраве & Vitals',
    description:
      'Извежда Vitals, сън, HRV, кръвно налягане и Vitals AI прегледа на преден план — тежките AI и аналитични модули са скрити.',
    build: () => {
      const keep = new Set([
        'anti-spiral-reset',
        'checkin-daily-form',
        'vitals-illness-triage',
        'intraday-health-chat',
        'extended-vitals-monitor',
        'checkin-activity-charts',
        'daily-execution-planner',
        'system-manual-backup',
      ]);
      return sanitizeWorkspaceLayout({
        version: WORKSPACE_LAYOUT_VERSION,
        defaultTabId: 'today-vitals',
        uiDensity: 'normal',
        sidebarVisibleByDefault: true,
        tabs: [
          {
            id: 'today-vitals',
            title: 'Здраве & Vitals',
            icon: 'heart',
            folders: [
              {
                id: 'vf-health',
                title: 'Vitals триаж, сън & 14-дневен монитор',
                icon: 'heart',
                collapsedByDefault: false,
                columns: 1,
                moduleIds: [
                  'vitals-illness-triage',
                  'extended-vitals-monitor',
                  'intraday-health-chat',
                ],
              },
              {
                id: 'vf-daily',
                title: 'Дневен запис & Анти-спирала',
                icon: 'activity',
                collapsedByDefault: false,
                columns: 1,
                moduleIds: ['anti-spiral-reset', 'checkin-daily-form'],
              },
              {
                id: 'vf-plan',
                title: 'Графики, План & Архив',
                icon: 'calendar',
                collapsedByDefault: true,
                columns: 2,
                moduleIds: [
                  'checkin-activity-charts',
                  'daily-execution-planner',
                  'system-manual-backup',
                ],
              },
            ],
          },
        ],
        hiddenModuleIds: ALL_WORKSPACE_MODULE_IDS.filter((id) => !keep.has(id)),
        moduleSizes: {
          'daily-execution-planner': 'half',
          'system-manual-backup': 'half',
        },
      })!;
    },
  },
  {
    id: 'full-default',
    name: '🧩 Пълен комплект (Всичко)',
    description:
      'Връща стандартната пълна подредба с 4 таба (Днес & Vitals, Тренировки & Тяло, Анализ & Коуч, AI & Инструменти) и тежките папки сгънати.',
    build: () => createDefaultWorkspaceLayout(),
  },
  {
    id: 'fitness-no-ai',
    name: 'Чист Фитнес (0 AI процеси)',
    description:
      'Всички тренировки, тяло, цели, Vitals и анализи без AI чатове, фоново учене и квоти.',
    build: () => {
      const base = createDefaultWorkspaceLayout();
      const aiHidden = new Set([
        'live-ai-coach',
        'ai-quota-tracker',
        'local-self-learning-brain',
        'gemini-file-export',
        'ui-adaptation-panel',
      ]);
      const tabs = base.tabs
        .map((tab) => ({
          ...tab,
          folders: tab.folders
            .map((folder) => ({
              ...folder,
              moduleIds: folder.moduleIds.filter((id) => !aiHidden.has(id)),
            }))
            .filter((folder) => folder.moduleIds.length > 0),
        }))
        .filter((tab) => tab.folders.length > 0);
      return sanitizeWorkspaceLayout({
        ...base,
        tabs,
        hiddenModuleIds: Array.from(aiHidden),
      })!;
    },
  },
  {
    id: 'compact-minimal',
    name: 'Компактен минималист (2 колони)',
    description:
      'Компактна плътност, скрито странично меню по подразбиране и двуколонна подредба за максимално пространство.',
    build: () => {
      const base = createDefaultWorkspaceLayout();
      return sanitizeWorkspaceLayout({
        ...base,
        uiDensity: 'compact',
        sidebarVisibleByDefault: false,
      })!;
    },
  },
];

function sanitizeIcon(raw: unknown, fallback: WorkspaceIconKey = 'folder'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const known = WORKSPACE_ICON_OPTIONS.some((opt) => opt.id === trimmed);
  return known ? trimmed : fallback;
}

function sanitizeTabsAndHidden(
  rawTabs: unknown,
  rawHidden: unknown,
): { tabs: WorkspaceTab[]; hiddenModuleIds: string[] } {
  const placedSet = new Set<string>();
  const hiddenSet = new Set<string>();

  if (Array.isArray(rawHidden)) {
    for (const item of rawHidden) {
      if (typeof item === 'string' && WORKSPACE_MODULE_MAP[item]) {
        hiddenSet.add(item);
      }
    }
  }

  const tabs: WorkspaceTab[] = [];
  const usedTabIds = new Set<string>();
  const usedFolderIds = new Set<string>();

  if (Array.isArray(rawTabs)) {
    for (const rawTab of rawTabs) {
      if (!rawTab || typeof rawTab !== 'object') continue;
      const t = rawTab as Record<string, unknown>;
      const rawTabId = typeof t.id === 'string' ? t.id.trim() : '';
      const tabId =
        rawTabId && !usedTabIds.has(rawTabId)
          ? rawTabId.slice(0, 64)
          : makeSlugId('tab', typeof t.title === 'string' ? t.title : 'tab');
      usedTabIds.add(tabId);

      const title =
        typeof t.title === 'string' && t.title.trim()
          ? t.title.trim().slice(0, 60)
          : 'Таб';
      const icon = sanitizeIcon(t.icon, 'activity');
      const hidden = t.hidden === true ? true : undefined;

      const folders: WorkspaceFolder[] = [];
      if (Array.isArray(t.folders)) {
        for (const rawFolder of t.folders) {
          if (!rawFolder || typeof rawFolder !== 'object') continue;
          const f = rawFolder as Record<string, unknown>;
          const rawFolderId = typeof f.id === 'string' ? f.id.trim() : '';
          const folderId =
            rawFolderId && !usedFolderIds.has(rawFolderId)
              ? rawFolderId.slice(0, 64)
              : makeSlugId(
                  'folder',
                  typeof f.title === 'string' ? f.title : 'folder',
                );
          usedFolderIds.add(folderId);

          const folderTitle =
            typeof f.title === 'string' && f.title.trim()
              ? f.title.trim().slice(0, 80)
              : 'Папка';
          const folderIcon =
            typeof f.icon === 'string' && f.icon.trim()
              ? sanitizeIcon(f.icon, 'folder')
              : undefined;
          const collapsedByDefault = f.collapsedByDefault === true ? true : undefined;
          const columns: 1 | 2 | undefined =
            f.columns === 2 ? 2 : f.columns === 1 ? 1 : undefined;

          const moduleIds: string[] = [];
          if (Array.isArray(f.moduleIds)) {
            for (const rawModId of f.moduleIds) {
              if (typeof rawModId !== 'string') continue;
              if (!WORKSPACE_MODULE_MAP[rawModId]) continue;
              if (placedSet.has(rawModId)) continue;
              // If user explicitly listed a module in hiddenModuleIds, keep it hidden & out of folders
              if (hiddenSet.has(rawModId)) continue;
              placedSet.add(rawModId);
              moduleIds.push(rawModId);
            }
          }

          folders.push({
            id: folderId,
            title: folderTitle,
            ...(folderIcon ? { icon: folderIcon } : {}),
            ...(collapsedByDefault ? { collapsedByDefault: true } : {}),
            ...(columns ? { columns } : {}),
            moduleIds,
          });
        }
      }

      tabs.push({
        id: tabId,
        title,
        icon,
        ...(hidden ? { hidden: true } : {}),
        folders,
      });
    }
  }

  // Ensure at least one tab exists
  if (tabs.length === 0) {
    const fallback = createDefaultWorkspaceLayout();
    return { tabs: fallback.tabs, hiddenModuleIds: [] };
  }

  // Any catalog module that is neither placed nor explicitly hidden goes into hiddenModuleIds
  // (so users never lose track of unassigned modules and can re-add them anytime).
  const finalHidden: string[] = [];
  for (const id of hiddenSet) {
    if (!placedSet.has(id)) {
      finalHidden.push(id);
    }
  }
  for (const id of ALL_WORKSPACE_MODULE_IDS) {
    if (!placedSet.has(id) && !hiddenSet.has(id)) {
      finalHidden.push(id);
    }
  }

  return { tabs, hiddenModuleIds: finalHidden };
}

function sanitizeCustomTitles(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!WORKSPACE_MODULE_MAP[key]) continue;
    if (typeof val !== 'string') continue;
    const trimmed = val.trim().slice(0, 90);
    if (trimmed) {
      result[key] = trimmed;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeModuleSizes(
  raw: unknown,
): Record<string, 'full' | 'half'> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const result: Record<string, 'full' | 'half'> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!WORKSPACE_MODULE_MAP[key]) continue;
    if (val === 'full' || val === 'half') {
      result[key] = val;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizePresets(raw: unknown): WorkspaceLayoutPreset[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const presets: WorkspaceLayoutPreset[] = [];
  const usedIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const name =
      typeof p.name === 'string' && p.name.trim()
        ? p.name.trim().slice(0, 60)
        : '';
    if (!name) continue;
    const rawId = typeof p.id === 'string' ? p.id.trim() : '';
    const id =
      rawId && !usedIds.has(rawId)
        ? rawId.slice(0, 64)
        : makeSlugId('preset', name);
    usedIds.add(id);
    const savedAt =
      typeof p.savedAt === 'string' && p.savedAt.trim()
        ? p.savedAt.trim()
        : new Date().toISOString();
    const { tabs, hiddenModuleIds } = sanitizeTabsAndHidden(
      p.tabs,
      p.hiddenModuleIds,
    );
    const customTitles = sanitizeCustomTitles(p.customTitles);
    const moduleSizes = sanitizeModuleSizes(p.moduleSizes);

    presets.push({
      id,
      name,
      savedAt,
      tabs,
      hiddenModuleIds,
      ...(customTitles ? { customTitles } : {}),
      ...(moduleSizes ? { moduleSizes } : {}),
    });
    if (presets.length >= 25) break;
  }
  return presets.length > 0 ? presets : undefined;
}

export function sanitizeWorkspaceLayout(
  raw: unknown,
): WorkspaceLayoutConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const candidate = raw as Record<string, unknown>;
  if (!Array.isArray(candidate.tabs) || candidate.tabs.length === 0) {
    return undefined;
  }

  const { tabs, hiddenModuleIds } = sanitizeTabsAndHidden(
    candidate.tabs,
    candidate.hiddenModuleIds,
  );

  const visibleTabs = tabs.filter((t) => !t.hidden);
  const rawDefaultTabId =
    typeof candidate.defaultTabId === 'string' ? candidate.defaultTabId.trim() : '';
  const defaultTabId =
    rawDefaultTabId && visibleTabs.some((t) => t.id === rawDefaultTabId)
      ? rawDefaultTabId
      : visibleTabs[0]?.id ?? tabs[0]?.id;

  const uiDensity: 'normal' | 'compact' =
    candidate.uiDensity === 'compact' ? 'compact' : 'normal';

  const sidebarVisibleByDefault =
    typeof candidate.sidebarVisibleByDefault === 'boolean'
      ? candidate.sidebarVisibleByDefault
      : true;

  const customTitles = sanitizeCustomTitles(candidate.customTitles);
  const moduleSizes = sanitizeModuleSizes(candidate.moduleSizes);
  const presets = sanitizePresets(candidate.presets);

  return {
    version: WORKSPACE_LAYOUT_VERSION,
    ...(defaultTabId ? { defaultTabId } : {}),
    uiDensity,
    sidebarVisibleByDefault,
    tabs,
    hiddenModuleIds,
    ...(customTitles ? { customTitles } : {}),
    ...(moduleSizes ? { moduleSizes } : {}),
    ...(presets ? { presets } : {}),
  };
}

/**
 * Resolves the active WorkspaceLayoutConfig.
 * Priority rule:
 * 1) Explicit user `workspaceLayout` ALWAYS has highest priority.
 * 2) On first load of a legacy `database.json` without `workspaceLayout`,
 *    builds default layout and migrates any disabled `siteUiMode` toggles into `hiddenModuleIds`.
 */
export function resolveWorkspaceLayout(
  rawLayout?: WorkspaceLayoutConfig | null,
  legacySiteUiMode?: SiteUiModeConfig | null,
): WorkspaceLayoutConfig {
  const sanitized = sanitizeWorkspaceLayout(rawLayout);
  if (sanitized) return sanitized;

  const base = createDefaultWorkspaceLayout();
  if (!legacySiteUiMode) return base;

  const toggles = resolveFeatureToggles(legacySiteUiMode);
  const hiddenByLegacy = new Set<string>();
  for (const mod of WORKSPACE_MODULE_CATALOG) {
    if (mod.legacyFeatureToggleKey && toggles[mod.legacyFeatureToggleKey] === false) {
      hiddenByLegacy.add(mod.id);
    }
  }
  if (hiddenByLegacy.size === 0) return base;

  const tabs = base.tabs.map((tab) => ({
    ...tab,
    folders: tab.folders.map((folder) => ({
      ...folder,
      moduleIds: folder.moduleIds.filter((id) => !hiddenByLegacy.has(id)),
    })),
  }));

  return (
    sanitizeWorkspaceLayout({
      ...base,
      tabs,
      hiddenModuleIds: Array.from(hiddenByLegacy),
    }) ?? base
  );
}

// ============================================================================
// Query Helpers
// ============================================================================

export function getVisibleWorkspaceTabs(layout: WorkspaceLayoutConfig): WorkspaceTab[] {
  return layout.tabs.filter((t) => !t.hidden);
}

export function getActiveWorkspaceTab(
  layout: WorkspaceLayoutConfig,
  requestedTabId?: string | null,
): WorkspaceTab | null {
  const visible = getVisibleWorkspaceTabs(layout);
  if (visible.length === 0) return null;
  if (requestedTabId) {
    const exact = visible.find((t) => t.id === requestedTabId);
    if (exact) return exact;
  }
  if (layout.defaultTabId) {
    const def = visible.find((t) => t.id === layout.defaultTabId);
    if (def) return def;
  }
  return visible[0];
}

export function isModuleHidden(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
): boolean {
  const resolved = resolveWorkspaceModuleId(moduleId) ?? moduleId;
  return layout.hiddenModuleIds.includes(resolved);
}

export interface ModuleLocation {
  tabId: string;
  folderId: string;
  moduleId: string;
  tabHidden: boolean;
  folderCollapsedByDefault: boolean;
}

export function findModuleLocation(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
): ModuleLocation | null {
  const resolved = resolveWorkspaceModuleId(moduleId) ?? moduleId;
  if (layout.hiddenModuleIds.includes(resolved)) return null;
  for (const tab of layout.tabs) {
    for (const folder of tab.folders) {
      if (folder.moduleIds.includes(resolved)) {
        return {
          tabId: tab.id,
          folderId: folder.id,
          moduleId: resolved,
          tabHidden: Boolean(tab.hidden),
          folderCollapsedByDefault: Boolean(folder.collapsedByDefault),
        };
      }
    }
  }
  return null;
}

/**
 * Returns true ONLY if the module is placed in a non-hidden tab AND not in hiddenModuleIds.
 */
export function isModuleActiveInLayout(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
): boolean {
  const loc = findModuleLocation(layout, moduleId);
  return loc !== null && !loc.tabHidden;
}

/**
 * Background processes (Hevy auto-sync, quiet web auto-learning, UI dwell tracker)
 * are ONLY allowed when their controlling module is NOT hidden and NOT inside a hidden tab.
 */
export function isBackgroundProcessAllowed(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
  extraToggleEnabled: boolean = true,
): boolean {
  if (!extraToggleEnabled) return false;
  return isModuleActiveInLayout(layout, moduleId);
}

export function getEffectiveModuleTitle(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
): string {
  const custom = layout.customTitles?.[moduleId]?.trim();
  if (custom) return custom;
  return WORKSPACE_MODULE_MAP[moduleId]?.defaultTitle ?? moduleId;
}

export function getEffectiveModuleSize(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
): 'full' | 'half' {
  const custom = layout.moduleSizes?.[moduleId];
  if (custom === 'full' || custom === 'half') return custom;
  return WORKSPACE_MODULE_MAP[moduleId]?.defaultSize ?? 'full';
}

export interface WorkspaceStats {
  totalCatalogModules: number;
  activePlacedModules: number;
  hiddenTabModules: number;
  hiddenModules: number;
  visibleTabsCount: number;
  hiddenTabsCount: number;
  totalFoldersCount: number;
  collapsedByDefaultFoldersCount: number;
}

export function getWorkspaceStats(layout: WorkspaceLayoutConfig): WorkspaceStats {
  let activePlacedModules = 0;
  let hiddenTabModules = 0;
  let totalFoldersCount = 0;
  let collapsedByDefaultFoldersCount = 0;
  let visibleTabsCount = 0;
  let hiddenTabsCount = 0;

  for (const tab of layout.tabs) {
    if (tab.hidden) {
      hiddenTabsCount += 1;
    } else {
      visibleTabsCount += 1;
    }
    for (const folder of tab.folders) {
      totalFoldersCount += 1;
      if (folder.collapsedByDefault) collapsedByDefaultFoldersCount += 1;
      if (tab.hidden) {
        hiddenTabModules += folder.moduleIds.length;
      } else {
        activePlacedModules += folder.moduleIds.length;
      }
    }
  }

  return {
    totalCatalogModules: ALL_WORKSPACE_MODULE_IDS.length,
    activePlacedModules,
    hiddenTabModules,
    hiddenModules: layout.hiddenModuleIds.length,
    visibleTabsCount,
    hiddenTabsCount,
    totalFoldersCount,
    collapsedByDefaultFoldersCount,
  };
}

// ============================================================================
// Pure Immutable Mutations (NEVER delete user data — only reorder/hide UI)
// ============================================================================

export function addWorkspaceTab(
  layout: WorkspaceLayoutConfig,
  title: string,
  icon: string = 'activity',
): { layout: WorkspaceLayoutConfig; tabId: string } {
  const cleanTitle = title.trim().slice(0, 60) || 'Нов таб';
  const tabId = makeSlugId('tab', cleanTitle);
  const folderId = makeSlugId('folder', 'main');
  const nextTab: WorkspaceTab = {
    id: tabId,
    title: cleanTitle,
    icon: sanitizeIcon(icon, 'activity'),
    folders: [
      {
        id: folderId,
        title: 'Основни модули',
        icon: 'folder',
        collapsedByDefault: false,
        columns: 1,
        moduleIds: [],
      },
    ],
  };
  return {
    tabId,
    layout: {
      ...layout,
      tabs: [...layout.tabs, nextTab],
    },
  };
}

export function updateWorkspaceTab(
  layout: WorkspaceLayoutConfig,
  tabId: string,
  patch: Partial<Pick<WorkspaceTab, 'title' | 'icon' | 'hidden'>>,
): WorkspaceLayoutConfig {
  const tabs = layout.tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const nextTitle =
      patch.title !== undefined
        ? patch.title.trim().slice(0, 60) || tab.title
        : tab.title;
    const nextIcon =
      patch.icon !== undefined ? sanitizeIcon(patch.icon, 'activity') : tab.icon;
    const nextHidden = patch.hidden !== undefined ? patch.hidden : tab.hidden;
    return {
      ...tab,
      title: nextTitle,
      icon: nextIcon,
      ...(nextHidden ? { hidden: true } : { hidden: undefined }),
    };
  });
  const visibleTabs = tabs.filter((t) => !t.hidden);
  const defaultTabId =
    layout.defaultTabId && visibleTabs.some((t) => t.id === layout.defaultTabId)
      ? layout.defaultTabId
      : visibleTabs[0]?.id;
  return {
    ...layout,
    ...(defaultTabId ? { defaultTabId } : {}),
    tabs: tabs.map((t) => {
      if (!t.hidden) {
        const copy = { ...t };
        delete copy.hidden;
        return copy;
      }
      return t;
    }),
  };
}

export function toggleWorkspaceTabHidden(
  layout: WorkspaceLayoutConfig,
  tabId: string,
): WorkspaceLayoutConfig {
  const target = layout.tabs.find((t) => t.id === tabId);
  if (!target) return layout;
  // Prevent hiding the last visible tab
  const visibleCount = layout.tabs.filter((t) => !t.hidden).length;
  if (!target.hidden && visibleCount <= 1) return layout;
  return updateWorkspaceTab(layout, tabId, { hidden: !target.hidden });
}

/**
 * Deleting a tab NEVER deletes user fitness/health data.
 * All modules inside the deleted tab are safely moved to hiddenModuleIds.
 */
export function deleteWorkspaceTab(
  layout: WorkspaceLayoutConfig,
  tabId: string,
): WorkspaceLayoutConfig {
  if (layout.tabs.length <= 1) return layout;
  const target = layout.tabs.find((t) => t.id === tabId);
  if (!target) return layout;

  const rescuedModules = target.folders.flatMap((f) => f.moduleIds);
  const remainingTabs = layout.tabs.filter((t) => t.id !== tabId);
  // Ensure at least one remaining tab is visible
  const hasVisible = remainingTabs.some((t) => !t.hidden);
  const normalizedTabs = hasVisible
    ? remainingTabs
    : remainingTabs.map((t, idx) => {
        if (idx !== 0) return t;
        const copy = { ...t };
        delete copy.hidden;
        return copy;
      });

  const hiddenSet = new Set([...layout.hiddenModuleIds, ...rescuedModules]);
  const visibleTabs = normalizedTabs.filter((t) => !t.hidden);
  const nextDefault =
    layout.defaultTabId && visibleTabs.some((t) => t.id === layout.defaultTabId)
      ? layout.defaultTabId
      : visibleTabs[0]?.id;

  return {
    ...layout,
    ...(nextDefault ? { defaultTabId: nextDefault } : {}),
    tabs: normalizedTabs,
    hiddenModuleIds: Array.from(hiddenSet),
  };
}

export function reorderWorkspaceTabs(
  layout: WorkspaceLayoutConfig,
  fromIndex: number,
  toIndex: number,
): WorkspaceLayoutConfig {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= layout.tabs.length ||
    toIndex >= layout.tabs.length ||
    fromIndex === toIndex
  ) {
    return layout;
  }
  const nextTabs = [...layout.tabs];
  const [moved] = nextTabs.splice(fromIndex, 1);
  nextTabs.splice(toIndex, 0, moved);
  return { ...layout, tabs: nextTabs };
}

export function setDefaultWorkspaceTab(
  layout: WorkspaceLayoutConfig,
  tabId: string,
): WorkspaceLayoutConfig {
  const target = layout.tabs.find((t) => t.id === tabId && !t.hidden);
  if (!target) return layout;
  return { ...layout, defaultTabId: tabId };
}

export function addWorkspaceFolder(
  layout: WorkspaceLayoutConfig,
  tabId: string,
  title: string,
  options?: { icon?: string; columns?: 1 | 2; collapsedByDefault?: boolean },
): { layout: WorkspaceLayoutConfig; folderId: string } {
  const cleanTitle = title.trim().slice(0, 80) || 'Нова папка';
  const folderId = makeSlugId('folder', cleanTitle);
  const newFolder: WorkspaceFolder = {
    id: folderId,
    title: cleanTitle,
    icon: sanitizeIcon(options?.icon, 'folder'),
    columns: options?.columns === 2 ? 2 : 1,
    ...(options?.collapsedByDefault ? { collapsedByDefault: true } : {}),
    moduleIds: [],
  };
  return {
    folderId,
    layout: {
      ...layout,
      tabs: layout.tabs.map((tab) =>
        tab.id === tabId ? { ...tab, folders: [...tab.folders, newFolder] } : tab,
      ),
    },
  };
}

export function updateWorkspaceFolder(
  layout: WorkspaceLayoutConfig,
  tabId: string,
  folderId: string,
  patch: Partial<
    Pick<WorkspaceFolder, 'title' | 'icon' | 'collapsedByDefault' | 'columns'>
  >,
): WorkspaceLayoutConfig {
  return {
    ...layout,
    tabs: layout.tabs.map((tab) => {
      if (tab.id !== tabId) return tab;
      return {
        ...tab,
        folders: tab.folders.map((folder) => {
          if (folder.id !== folderId) return folder;
          const next: WorkspaceFolder = {
            ...folder,
            title:
              patch.title !== undefined
                ? patch.title.trim().slice(0, 80) || folder.title
                : folder.title,
            icon:
              patch.icon !== undefined
                ? sanitizeIcon(patch.icon, 'folder')
                : folder.icon,
            columns:
              patch.columns !== undefined
                ? patch.columns === 2
                  ? 2
                  : 1
                : folder.columns,
          };
          if (patch.collapsedByDefault !== undefined) {
            if (patch.collapsedByDefault) {
              next.collapsedByDefault = true;
            } else {
              delete next.collapsedByDefault;
            }
          }
          return next;
        }),
      };
    }),
  };
}

/**
 * Deleting a folder NEVER deletes user data — moves its modules safely to hiddenModuleIds.
 */
export function deleteWorkspaceFolder(
  layout: WorkspaceLayoutConfig,
  tabId: string,
  folderId: string,
): WorkspaceLayoutConfig {
  let rescued: string[] = [];
  const nextTabs = layout.tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const target = tab.folders.find((f) => f.id === folderId);
    if (target) {
      rescued = target.moduleIds;
    }
    return {
      ...tab,
      folders: tab.folders.filter((f) => f.id !== folderId),
    };
  });

  const hiddenSet = new Set([...layout.hiddenModuleIds, ...rescued]);
  return {
    ...layout,
    tabs: nextTabs,
    hiddenModuleIds: Array.from(hiddenSet),
  };
}

export function reorderWorkspaceFolders(
  layout: WorkspaceLayoutConfig,
  tabId: string,
  fromIndex: number,
  toIndex: number,
): WorkspaceLayoutConfig {
  return {
    ...layout,
    tabs: layout.tabs.map((tab) => {
      if (tab.id !== tabId) return tab;
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= tab.folders.length ||
        toIndex >= tab.folders.length ||
        fromIndex === toIndex
      ) {
        return tab;
      }
      const nextFolders = [...tab.folders];
      const [moved] = nextFolders.splice(fromIndex, 1);
      nextFolders.splice(toIndex, 0, moved);
      return { ...tab, folders: nextFolders };
    }),
  };
}

export function moveFolderToTab(
  layout: WorkspaceLayoutConfig,
  fromTabId: string,
  folderId: string,
  toTabId: string,
): WorkspaceLayoutConfig {
  if (fromTabId === toTabId) return layout;
  const sourceTab = layout.tabs.find((t) => t.id === fromTabId);
  const targetTab = layout.tabs.find((t) => t.id === toTabId);
  if (!sourceTab || !targetTab) return layout;
  const folder = sourceTab.folders.find((f) => f.id === folderId);
  if (!folder) return layout;

  return {
    ...layout,
    tabs: layout.tabs.map((tab) => {
      if (tab.id === fromTabId) {
        return { ...tab, folders: tab.folders.filter((f) => f.id !== folderId) };
      }
      if (tab.id === toTabId) {
        return { ...tab, folders: [...tab.folders, folder] };
      }
      return tab;
    }),
  };
}

/**
 * Hiding a module removes it from all folders and puts it into hiddenModuleIds.
 * It will NOT be mounted and will NOT run background processes. User data stays 100% intact.
 */
export function hideModule(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
): WorkspaceLayoutConfig {
  if (!WORKSPACE_MODULE_MAP[moduleId]) return layout;
  const tabs = layout.tabs.map((tab) => ({
    ...tab,
    folders: tab.folders.map((folder) => ({
      ...folder,
      moduleIds: folder.moduleIds.filter((id) => id !== moduleId),
    })),
  }));
  const hiddenSet = new Set(layout.hiddenModuleIds);
  hiddenSet.add(moduleId);
  return {
    ...layout,
    tabs,
    hiddenModuleIds: Array.from(hiddenSet),
  };
}

/**
 * Shows (or moves) a module into a target tab + folder at an optional index.
 */
export function moveModule(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
  targetTabId: string,
  targetFolderId: string,
  targetIndex?: number,
): WorkspaceLayoutConfig {
  if (!WORKSPACE_MODULE_MAP[moduleId]) return layout;

  // Verify target exists
  const targetTab = layout.tabs.find((t) => t.id === targetTabId);
  if (!targetTab) return layout;
  const targetFolder = targetTab.folders.find((f) => f.id === targetFolderId);
  if (!targetFolder) return layout;

  const tabsWithoutModule = layout.tabs.map((tab) => ({
    ...tab,
    folders: tab.folders.map((folder) => ({
      ...folder,
      moduleIds: folder.moduleIds.filter((id) => id !== moduleId),
    })),
  }));

  const tabs = tabsWithoutModule.map((tab) => {
    if (tab.id !== targetTabId) return tab;
    return {
      ...tab,
      folders: tab.folders.map((folder) => {
        if (folder.id !== targetFolderId) return folder;
        const nextIds = [...folder.moduleIds];
        const idx =
          typeof targetIndex === 'number' && Number.isFinite(targetIndex)
            ? Math.max(0, Math.min(nextIds.length, Math.floor(targetIndex)))
            : nextIds.length;
        nextIds.splice(idx, 0, moduleId);
        return { ...folder, moduleIds: nextIds };
      }),
    };
  });

  return {
    ...layout,
    tabs,
    hiddenModuleIds: layout.hiddenModuleIds.filter((id) => id !== moduleId),
  };
}

export function showModuleInBestFolder(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
  preferredTabId?: string,
  preferredFolderId?: string,
): WorkspaceLayoutConfig {
  if (!WORKSPACE_MODULE_MAP[moduleId]) return layout;
  if (preferredTabId && preferredFolderId) {
    const tab = layout.tabs.find((t) => t.id === preferredTabId);
    if (tab && tab.folders.some((f) => f.id === preferredFolderId)) {
      return moveModule(layout, moduleId, preferredTabId, preferredFolderId);
    }
  }

  // Try matching default folder from default layout if it still exists
  const defaultLayout = createDefaultWorkspaceLayout();
  const defLoc = findModuleLocation(defaultLayout, moduleId);
  if (defLoc) {
    const existingTab = layout.tabs.find((t) => t.id === defLoc.tabId && !t.hidden);
    if (existingTab) {
      const existingFolder =
        existingTab.folders.find((f) => f.id === defLoc.folderId) ??
        existingTab.folders[0];
      if (existingFolder) {
        return moveModule(layout, moduleId, existingTab.id, existingFolder.id);
      }
    }
  }

  // Fallback to first visible tab's first folder (creating a folder if needed)
  const fallbackTab = getActiveWorkspaceTab(layout, preferredTabId);
  if (!fallbackTab) return layout;
  if (fallbackTab.folders.length === 0) {
    const added = addWorkspaceFolder(layout, fallbackTab.id, 'Модули');
    return moveModule(added.layout, moduleId, fallbackTab.id, added.folderId);
  }
  return moveModule(layout, moduleId, fallbackTab.id, fallbackTab.folders[0].id);
}

/**
 * Moves a module directly into a target tab (e.g. when dragged onto a top header tab).
 * Uses the first folder of that tab, or creates a default folder if the tab is empty.
 */
export function moveModuleToTab(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
  targetTabId: string,
): {
  layout: WorkspaceLayoutConfig;
  targetFolderId: string | null;
  targetTabTitle: string | null;
} {
  if (!WORKSPACE_MODULE_MAP[moduleId]) {
    return { layout, targetFolderId: null, targetTabTitle: null };
  }
  const targetTab = layout.tabs.find((t) => t.id === targetTabId);
  if (!targetTab) {
    return { layout, targetFolderId: null, targetTabTitle: null };
  }
  if (targetTab.folders.length === 0) {
    const added = addWorkspaceFolder(layout, targetTab.id, 'Модули');
    return {
      layout: moveModule(added.layout, moduleId, targetTab.id, added.folderId),
      targetFolderId: added.folderId,
      targetTabTitle: targetTab.title,
    };
  }
  const firstFolder = targetTab.folders[0];
  return {
    layout: moveModule(layout, moduleId, targetTab.id, firstFolder.id),
    targetFolderId: firstFolder.id,
    targetTabTitle: targetTab.title,
  };
}

export interface WorkspaceSearchResult {
  moduleId: string;
  effectiveTitle: string;
  defaultTitle: string;
  description: string;
  tabId: string | null;
  tabTitle: string | null;
  folderId: string | null;
  folderTitle: string | null;
  pathLabel: string;
  isHidden: boolean;
  isHiddenTab: boolean;
  collapsedByDefault: boolean;
}

/**
 * Searches all catalog modules by original title, custom title, short description,
 * tab/folder path, and optional extra keywords. Splits matches into active vs hidden.
 */
export function searchWorkspaceModules(
  layout: WorkspaceLayoutConfig,
  query: string,
  extraKeywordsByModuleId?: ReadonlyMap<string, string[]>,
): { active: WorkspaceSearchResult[]; hidden: WorkspaceSearchResult[] } {
  const q = query.trim().toLowerCase();
  const active: WorkspaceSearchResult[] = [];
  const hidden: WorkspaceSearchResult[] = [];
  const seen = new Set<string>();

  const matchesQuery = (
    modId: string,
    effectiveTitle: string,
    defaultTitle: string,
    description: string,
    tabTitle?: string | null,
    folderTitle?: string | null,
  ): boolean => {
    if (!q) return true;
    const extra = extraKeywordsByModuleId?.get(modId) ?? [];
    const haystack = [
      effectiveTitle,
      defaultTitle,
      description,
      tabTitle ?? '',
      folderTitle ?? '',
      ...extra,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  };

  // 1. Walk tabs & folders in exact user order
  for (const tab of layout.tabs) {
    for (const folder of tab.folders) {
      for (const modId of folder.moduleIds) {
        if (seen.has(modId)) continue;
        const meta = WORKSPACE_MODULE_MAP[modId];
        if (!meta) continue;
        seen.add(modId);

        const effectiveTitle = getEffectiveModuleTitle(layout, modId);
        const isExplicitlyHidden = layout.hiddenModuleIds.includes(modId);
        const isTabHidden = Boolean(tab.hidden);

        if (
          !matchesQuery(
            modId,
            effectiveTitle,
            meta.defaultTitle,
            meta.description,
            tab.title,
            folder.title,
          )
        ) {
          continue;
        }

        const item: WorkspaceSearchResult = {
          moduleId: modId,
          effectiveTitle,
          defaultTitle: meta.defaultTitle,
          description: meta.description,
          tabId: tab.id,
          tabTitle: tab.title,
          folderId: folder.id,
          folderTitle: folder.title,
          pathLabel: `${tab.title} → ${folder.title}`,
          isHidden: isExplicitlyHidden || isTabHidden,
          isHiddenTab: isTabHidden,
          collapsedByDefault: Boolean(folder.collapsedByDefault),
        };

        if (item.isHidden) {
          hidden.push(item);
        } else {
          active.push(item);
        }
      }
    }
  }

  // 2. Remaining hidden modules
  for (const modId of layout.hiddenModuleIds) {
    if (seen.has(modId)) continue;
    const meta = WORKSPACE_MODULE_MAP[modId];
    if (!meta) continue;
    seen.add(modId);

    const effectiveTitle = getEffectiveModuleTitle(layout, modId);
    if (!matchesQuery(modId, effectiveTitle, meta.defaultTitle, meta.description)) {
      continue;
    }

    hidden.push({
      moduleId: modId,
      effectiveTitle,
      defaultTitle: meta.defaultTitle,
      description: meta.description,
      tabId: null,
      tabTitle: null,
      folderId: null,
      folderTitle: null,
      pathLabel: 'Скрит (не се зарежда)',
      isHidden: true,
      isHiddenTab: false,
      collapsedByDefault: false,
    });
  }

  return { active, hidden };
}

export function reorderModuleInFolder(
  layout: WorkspaceLayoutConfig,
  tabId: string,
  folderId: string,
  fromIndex: number,
  toIndex: number,
): WorkspaceLayoutConfig {
  return {
    ...layout,
    tabs: layout.tabs.map((tab) => {
      if (tab.id !== tabId) return tab;
      return {
        ...tab,
        folders: tab.folders.map((folder) => {
          if (folder.id !== folderId) return folder;
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= folder.moduleIds.length ||
            toIndex >= folder.moduleIds.length ||
            fromIndex === toIndex
          ) {
            return folder;
          }
          const nextIds = [...folder.moduleIds];
          const [moved] = nextIds.splice(fromIndex, 1);
          nextIds.splice(toIndex, 0, moved);
          return { ...folder, moduleIds: nextIds };
        }),
      };
    }),
  };
}

export function setModuleCustomTitle(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
  title: string,
): WorkspaceLayoutConfig {
  if (!WORKSPACE_MODULE_MAP[moduleId]) return layout;
  const trimmed = title.trim().slice(0, 90);
  const nextTitles = { ...(layout.customTitles ?? {}) };
  if (!trimmed || trimmed === WORKSPACE_MODULE_MAP[moduleId].defaultTitle) {
    delete nextTitles[moduleId];
  } else {
    nextTitles[moduleId] = trimmed;
  }
  return {
    ...layout,
    customTitles: nextTitles,
  };
}

export function setModuleSize(
  layout: WorkspaceLayoutConfig,
  moduleId: string,
  size: 'full' | 'half',
): WorkspaceLayoutConfig {
  if (!WORKSPACE_MODULE_MAP[moduleId]) return layout;
  return {
    ...layout,
    moduleSizes: {
      ...(layout.moduleSizes ?? {}),
      [moduleId]: size,
    },
  };
}

export function setUiDensity(
  layout: WorkspaceLayoutConfig,
  density: 'normal' | 'compact',
): WorkspaceLayoutConfig {
  return { ...layout, uiDensity: density };
}

export function setSidebarVisibleByDefault(
  layout: WorkspaceLayoutConfig,
  visible: boolean,
): WorkspaceLayoutConfig {
  return { ...layout, sidebarVisibleByDefault: visible };
}

// ============================================================================
// Presets
// ============================================================================

export function saveWorkspacePreset(
  layout: WorkspaceLayoutConfig,
  name: string,
): { layout: WorkspaceLayoutConfig; preset: WorkspaceLayoutPreset } {
  const cleanName = name.trim().slice(0, 60) || 'Личен пресет';
  const preset: WorkspaceLayoutPreset = {
    id: makeSlugId('preset', cleanName),
    name: cleanName,
    savedAt: new Date().toISOString(),
    tabs: layout.tabs.map((t) => ({
      ...t,
      folders: t.folders.map((f) => ({ ...f, moduleIds: [...f.moduleIds] })),
    })),
    hiddenModuleIds: [...layout.hiddenModuleIds],
    ...(layout.customTitles && Object.keys(layout.customTitles).length > 0
      ? { customTitles: { ...layout.customTitles } }
      : {}),
    ...(layout.moduleSizes && Object.keys(layout.moduleSizes).length > 0
      ? { moduleSizes: { ...layout.moduleSizes } }
      : {}),
  };

  const existing = (layout.presets ?? []).filter((p) => p.name !== cleanName);
  return {
    preset,
    layout: {
      ...layout,
      presets: [preset, ...existing].slice(0, 25),
    },
  };
}

export function applyWorkspacePreset(
  layout: WorkspaceLayoutConfig,
  presetId: string,
): WorkspaceLayoutConfig {
  const preset = (layout.presets ?? []).find((p) => p.id === presetId);
  if (!preset) return layout;

  const visibleTabs = preset.tabs.filter((t) => !t.hidden);
  return (
    sanitizeWorkspaceLayout({
      ...layout,
      tabs: preset.tabs.map((t) => ({
        ...t,
        folders: t.folders.map((f) => ({ ...f, moduleIds: [...f.moduleIds] })),
      })),
      hiddenModuleIds: [...preset.hiddenModuleIds],
      customTitles: preset.customTitles ? { ...preset.customTitles } : {},
      moduleSizes: preset.moduleSizes ? { ...preset.moduleSizes } : {},
      defaultTabId: visibleTabs[0]?.id,
      presets: layout.presets,
    }) ?? layout
  );
}

export function deleteWorkspacePreset(
  layout: WorkspaceLayoutConfig,
  presetId: string,
): WorkspaceLayoutConfig {
  return {
    ...layout,
    presets: (layout.presets ?? []).filter((p) => p.id !== presetId),
  };
}

export function applyBuiltInWorkspacePreset(
  currentLayout: WorkspaceLayoutConfig,
  builtInId: string,
): WorkspaceLayoutConfig {
  const found = WORKSPACE_BUILTIN_PRESETS.find((p) => p.id === builtInId);
  if (!found) return currentLayout;
  const built = found.build();
  // Always keep user's saved personal presets!
  return {
    ...built,
    presets: currentLayout.presets ?? [],
  };
}

export function resetWorkspaceLayoutToDefault(
  currentLayout: WorkspaceLayoutConfig,
): WorkspaceLayoutConfig {
  const def = createDefaultWorkspaceLayout();
  return {
    ...def,
    presets: currentLayout.presets ?? [],
  };
}

/**
 * Keeps ModuleControlCenterModal toggles cleanly synchronized with workspaceLayout
 * without destroying custom tabs, folder structure, or manual ordering.
 */
export function applyFeatureTogglesToWorkspaceLayout(
  currentLayout: WorkspaceLayoutConfig,
  prevSiteUiMode: SiteUiModeConfig | undefined,
  nextSiteUiMode: SiteUiModeConfig,
): WorkspaceLayoutConfig {
  const prevToggles = resolveFeatureToggles(prevSiteUiMode);
  const nextToggles = resolveFeatureToggles(nextSiteUiMode);
  let nextLayout = currentLayout;

  for (const mod of WORKSPACE_MODULE_CATALOG) {
    const key = mod.legacyFeatureToggleKey;
    if (!key) continue;
    const wasOn = prevToggles[key];
    const isNowOn = nextToggles[key];
    if (wasOn === isNowOn) continue;

    if (!isNowOn) {
      nextLayout = hideModule(nextLayout, mod.id);
    } else if (isModuleHidden(nextLayout, mod.id)) {
      nextLayout = showModuleInBestFolder(nextLayout, mod.id);
    }
  }

  return nextLayout;
}
