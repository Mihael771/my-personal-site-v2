import type { UiAdaptationState } from '../types/fitness';
import { sortItemsByUiAdaptation } from './adaptiveUiEngine';
import type { NavLocation } from './navigation';

export type LegendGroupId =
  | 'daily-start'
  | 'training-body'
  | 'love-sexology'
  | 'analytics-discipline'
  | 'ai-system';

export type LegendSortMode = 'auto' | 'importance' | 'alpha';

export interface LegendSubAction {
  liveCoachView?: 'chat' | 'dating' | 'saved';
  openApiPanel?: boolean;
  openFlagsRadar?: boolean;
  maleHealthAction?: 'priming' | 't60' | 'arousal';
  weeklyPanelTab?: 'wins' | 'decisions';
  hevyTab?: 'history' | 'library';
}

export interface ModuleFocusRequest {
  moduleId: string;
  fallbackModuleId?: string;
  subAction?: LegendSubAction;
  seq: number;
}

export interface LegendGroupMeta {
  id: LegendGroupId;
  order: number;
  title: string;
  shortTitle: string;
  priorityLabel: string;
  accentDotClass: string;
  accentTextClass: string;
}

export interface LegendModuleItem {
  id: string;
  title: string;
  subtitle: string;
  groupId: LegendGroupId;
  /** Numeric rank inside the group (1 = highest importance) */
  importance: number;
  /** Highlight marker for top-priority daily/core items */
  isTopPriority?: boolean;
  keywords: string[];
  location: NavLocation;
  subAction?: LegendSubAction;
  /** Optional fallback module id if target is conditional (e.g. empty dating profiles) */
  fallbackModuleId?: string;
}

export const LEGEND_GROUPS: LegendGroupMeta[] = [
  {
    id: 'daily-start',
    order: 1,
    title: '1. Ежедневен старт',
    shortTitle: 'Старт',
    priorityLabel: 'Критичен',
    accentDotClass: 'bg-rose-400',
    accentTextClass: 'text-rose-300',
  },
  {
    id: 'training-body',
    order: 2,
    title: '2. Тренировки & Тяло',
    shortTitle: 'Тяло',
    priorityLabel: 'Висок',
    accentDotClass: 'bg-sky-400',
    accentTextClass: 'text-sky-300',
  },
  {
    id: 'love-sexology',
    order: 3,
    title: '3. Любов & Сексология',
    shortTitle: 'Любов',
    priorityLabel: 'Висок',
    accentDotClass: 'bg-amber-400',
    accentTextClass: 'text-amber-300',
  },
  {
    id: 'analytics-discipline',
    order: 4,
    title: '4. Анализи & Дисциплина',
    shortTitle: 'Анализи',
    priorityLabel: 'Среден',
    accentDotClass: 'bg-emerald-400',
    accentTextClass: 'text-emerald-300',
  },
  {
    id: 'ai-system',
    order: 5,
    title: '5. AI Коуч & Система',
    shortTitle: 'Система',
    priorityLabel: 'Инструментален',
    accentDotClass: 'bg-violet-400',
    accentTextClass: 'text-violet-300',
  },
];

export const LEGEND_MODULES: LegendModuleItem[] = [
  // =========================================================================
  // 1. ЕЖЕДНЕВЕН СТАРТ (приоритет: Критичен)
  // =========================================================================
  {
    id: 'checkin-body-sleep',
    title: 'Бърз дневен вход: Тяло & Сън',
    subtitle: 'Тегло, сън, пулс, HRV и сутрешен статус',
    groupId: 'daily-start',
    importance: 1,
    isTopPriority: true,
    keywords: ['дневен запис', 'бърз вход', 'тегло', 'сън', 'hrv', 'пулс', 'сутрин'],
    location: { page: 'checkin' },
  },
  {
    id: 'anti-spiral-reset',
    title: 'Протокол „Анти-спирала“',
    subtitle: '1-клик кризисен рестарт, 3 минимума и 60-сек дишане',
    groupId: 'daily-start',
    importance: 2,
    isTopPriority: true,
    keywords: [
      'анти-спирала',
      'спирала',
      'кризисен',
      'рестарт',
      'emergency',
      'reset',
      'дишане',
      '60 сек',
      'стрес',
      'импулс',
    ],
    location: { page: 'checkin' },
  },
  {
    id: 'vitals-illness-triage',
    title: '🩺 Болен ли съм или недоспал? (AI Vitals)',
    subtitle: '2-стъпков Gemini преглед, план без/с лекарства и срок за възстановяване',
    groupId: 'daily-start',
    importance: 2,
    isTopPriority: true,
    keywords: [
      'болен',
      'недоспал',
      'настинка',
      'вирус',
      'температура',
      'гърло',
      'кашлица',
      'vitals',
      'spo2',
      'дишане',
      'кръвно',
      'триаж',
      'лекарства',
      'otc',
      'възстановяване',
      'претренираност',
    ],
    location: { page: 'checkin' },
  },
  {
    id: 'intraday-health-chat',
    title: 'Почасов здравен чекин & Чат за лечение',
    subtitle: 'Симптоми през деня, проверка за OTC дублиране и 0-API / Gemini чат',
    groupId: 'daily-start',
    importance: 3,
    isTopPriority: true,
    keywords: [
      'почасов',
      'чекин',
      'симптоми',
      'лечение',
      'чат',
      'температура',
      'лекарства',
      'парацетамол',
      'ибупрофен',
      'тайлол',
      'гърло',
      'втрисане',
      'как се чувствам',
      'безопасност',
      'vitals',
      'локален мозък',
      '0 api',
    ],
    location: { page: 'checkin' },
  },
  {
    id: 'checkin-nutrition-steps',
    title: 'Хранене, крачки и калории',
    subtitle: 'Калории, протеин, вода и Apple/Huawei часовник',
    groupId: 'daily-start',
    importance: 3,
    isTopPriority: true,
    keywords: ['хранене', 'крачки', 'калории', 'протеин', 'tdee', 'вода', 'часовник'],
    location: { page: 'checkin' },
  },
  {
    id: 'checkin-habits',
    title: 'Полезни и вредни навици',
    subtitle: 'Добавки, пороци, дисциплина за деня',
    groupId: 'daily-start',
    importance: 4,
    isTopPriority: true,
    keywords: ['навици', 'добавки', 'алкохол', 'дисциплина', 'чекбокс'],
    location: { page: 'checkin' },
  },
  {
    id: 'coach-body-battery',
    title: 'Body Battery (Жива батерия)',
    subtitle: 'Енергия 0–100% и 7-дневна крива на зареждане',
    groupId: 'daily-start',
    importance: 5,
    isTopPriority: true,
    keywords: ['body battery', 'батерия', 'енергия', 'готовност', 'сутрешен брифинг'],
    location: { page: 'coach', coachSubTab: 'readiness' },
  },
  {
    id: 'coach-readiness-hub',
    title: 'Днешна готовност & Бокс хъб',
    subtitle: 'Сценарии за деня, RPE и приоритети',
    groupId: 'daily-start',
    importance: 6,
    isTopPriority: true,
    keywords: ['готовност', 'брифинг', 'бокс', 'приоритети', 'цели', 'сценарии'],
    location: { page: 'coach', coachSubTab: 'readiness' },
  },
  {
    id: 'coach-biometric-radar',
    title: 'Apple Vitals & Биометричен радар',
    subtitle: '30-дневен IQR диапазон и ранно предупреждение',
    groupId: 'daily-start',
    importance: 7,
    keywords: ['apple vitals', 'биометрия', 'радар', 'настинка', 'претрениране', 'цнс'],
    location: { page: 'coach', coachSubTab: 'readiness' },
  },
  {
    id: 'checkin-workout-notes',
    title: 'Днешна тренировка & бележки',
    subtitle: 'Бърз Hevy импорт и дневна бележка',
    groupId: 'daily-start',
    importance: 8,
    keywords: ['тренировка', 'бележка', 'hevy', 'импорт', 'дневен запис'],
    location: { page: 'checkin' },
  },
  {
    id: 'checkin-activity-charts',
    title: 'Графики: Крачки & Калории',
    subtitle: 'Дневен баланс Приети vs. TDEE и крачки',
    groupId: 'daily-start',
    importance: 9,
    keywords: ['графики', 'крачки', 'tdee', 'калориен дефицит', 'изгорени'],
    location: { page: 'checkin' },
  },

  // =========================================================================
  // 2. ТРЕНИРОВКИ & ТЯЛО (приоритет: Висок)
  // =========================================================================
  {
    id: 'hevy-workouts',
    title: 'Hevy тренировки & импорт',
    subtitle: 'CSV импорт, серии, обеми и прогрес по упражнения',
    groupId: 'training-body',
    importance: 1,
    isTopPriority: true,
    keywords: ['hevy', 'тренировки', 'csv', 'импорт', 'прогрес', 'серии', 'тежести'],
    location: { page: 'hevy' },
    subAction: { hevyTab: 'history' },
  },
  {
    id: 'coach-workout-generator',
    title: 'Умен генератор на тренировка',
    subtitle: 'Персонализирана тренировка за днес според умората',
    groupId: 'training-body',
    importance: 2,
    isTopPriority: true,
    keywords: ['генератор', 'тренировка за днес', 'план', 'зала', 'упражнения'],
    location: { page: 'coach', coachSubTab: 'readiness' },
  },
  {
    id: 'coach-muscle-recovery',
    title: 'Карта на възстановяването (72 ч.)',
    subtitle: 'Свежи vs. уморени мускулни групи за днес',
    groupId: 'training-body',
    importance: 3,
    isTopPriority: true,
    keywords: ['мускули', 'възстановяване', '72 часа', 'умора', 'карта'],
    location: { page: 'coach', coachSubTab: 'readiness' },
  },
  {
    id: 'coach-deload-planner',
    title: 'Умен Делоуд детектор & планер',
    subtitle: 'Брояч до разтоварваща седмица и ЦНС защита',
    groupId: 'training-body',
    importance: 4,
    isTopPriority: true,
    keywords: ['делоуд', 'deload', 'разтоварване', 'преумора', 'стави', 'цнс'],
    location: { page: 'coach', coachSubTab: 'weekly-plan' },
  },
  {
    id: 'extended-vitals-monitor',
    title: '❤️ Vitals Монитор & 14-дневни отклонения',
    subtitle: 'RHR, HRV, Температура, SpO2, Дишане, Кръвно и дневник на боледуванията',
    groupId: 'training-body',
    importance: 5,
    isTopPriority: true,
    keywords: [
      'vitals',
      'монитор',
      'температура',
      'spo2',
      'кислород',
      'дишане',
      'кръвно',
      'налягане',
      '14-дневна база',
      'епизоди',
      'боледуване',
      'възстановяване',
      'rhr',
      'hrv',
    ],
    location: { page: 'analysis', analysisSubTab: 'biorhythm-body' },
  },
  {
    id: 'analysis-adaptive-macros',
    title: 'Адаптивни макроси & калории',
    subtitle: 'Автоматични калории и протеин според целта',
    groupId: 'training-body',
    importance: 5,
    keywords: ['макроси', 'калории', 'протеин', 'въглехидрати', 'хранене', 'калкулатор'],
    location: { page: 'analysis', analysisSubTab: 'biorhythm-body' },
  },
  {
    id: 'analysis-sleep-chronotype',
    title: 'Сън, архитектура & хронотип',
    subtitle: 'Deep / REM фази, сънен дълг и прозорец за лягане',
    groupId: 'training-body',
    importance: 6,
    keywords: ['сън', 'сънен дълг', 'deep', 'rem', 'хронотип', 'архитектура'],
    location: { page: 'analysis', analysisSubTab: 'biorhythm-body' },
  },
  {
    id: 'analysis-hrv-timing',
    title: 'HRV статус & оптимален час',
    subtitle: 'Вариабилност на пулса и златни часове за тренировка',
    groupId: 'training-body',
    importance: 7,
    keywords: ['hrv', 'оптимален час', 'биоритъм', 'пикова форма', 'час за тренировка'],
    location: { page: 'analysis', analysisSubTab: 'biorhythm-body' },
  },
  {
    id: 'coach-weekly-plan',
    title: 'Седмичен план: Зала / Навън',
    subtitle: 'Прогноза за времето, лостове, Балкан и ACWR баланс',
    groupId: 'training-body',
    importance: 8,
    keywords: ['седмичен план', 'време', 'навън', 'лостове', 'зала', 'бокс'],
    location: { page: 'coach', coachSubTab: 'weekly-plan' },
  },
  {
    id: 'analysis-strength-boxing',
    title: 'Относителна сила & Бокс категория',
    subtitle: 'Силови коефициенти, боксови сесии и целево тегло',
    groupId: 'training-body',
    importance: 9,
    keywords: ['относителна сила', 'бокс', 'категория', 'спаринг', 'e1rm'],
    location: { page: 'analysis', analysisSubTab: 'strength-boxing' },
  },
  {
    id: 'coach-exercise-recommender',
    title: 'Препоръчител при плато',
    subtitle: 'Откриване на застой и предложения за смяна',
    groupId: 'training-body',
    importance: 10,
    keywords: ['плато', 'застой', 'препоръчител', 'упражнения', 'смяна'],
    location: { page: 'coach', coachSubTab: 'readiness' },
  },
  {
    id: 'hevy-library',
    title: 'Библиотека с упражнения',
    subtitle: 'Техника, мускулни групи и визуални насоки',
    groupId: 'training-body',
    importance: 11,
    keywords: ['библиотека', 'упражнения', 'техника', 'изпълнение'],
    location: { page: 'hevy' },
    subAction: { hevyTab: 'library' },
  },
  {
    id: 'analysis-mountain-cardio',
    title: 'Планина, Кардио & изкачване',
    subtitle: 'Преходи, денивелация, аеробна база и бягане',
    groupId: 'training-body',
    importance: 12,
    keywords: ['планина', 'кардио', 'преход', 'бягане', 'денивелация', 'балкан'],
    location: { page: 'analysis', analysisSubTab: 'mountain-cardio' },
  },
  {
    id: 'analysis-acwr-standards',
    title: 'ACWR натоварване & риск',
    subtitle: 'Остро спрямо хронично натоварване (7д / 28д)',
    groupId: 'training-body',
    importance: 13,
    keywords: ['acwr', 'натоварване', 'риск', 'контузия', 'стави', 'сухожилия'],
    location: { page: 'analysis', analysisSubTab: 'acwr' },
  },
  {
    id: 'body-overview-3d',
    title: '3D Табло на тялото & сравнение',
    subtitle: 'Визуално сравнение по дати и мускулни зони',
    groupId: 'training-body',
    importance: 14,
    keywords: ['табло', 'тяло', 'сравнение', 'силует', 'прогрес'],
    location: { page: 'overview' },
  },
  {
    id: 'muscles-growth',
    title: 'Мускулен растеж & разпределение',
    subtitle: 'Физиологичен модел (Vitals, сън, Hevy, хранене), дневни грамове и графики',
    groupId: 'training-body',
    importance: 15,
    keywords: [
      'мускулен растеж',
      'мускулна маса',
      'мускули',
      'грамове',
      'хипертрофия',
      'физиологичен модел',
      'био-реалистичен',
      'катаболизъм',
      'vitals',
    ],
    location: { page: 'muscles' },
  },

  // =========================================================================
  // 3. ЛЮБОВ & СЕКСОЛОГИЯ (приоритет: Висок)
  // =========================================================================
  {
    id: 'dating-profiles',
    title: 'Профили & Мост към Gemini Pro',
    subtitle: 'Социална динамика, памет и 0-API пакет за Gemini Pro',
    groupId: 'love-sexology',
    importance: 1,
    isTopPriority: true,
    keywords: ['профили', 'социална динамика', 'gemini pro', 'мост', '0 api', 'срещи', 'жени'],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'dating' },
  },
  {
    id: 'dating-reciprocity-gauge',
    title: 'Измерител на реципрочността',
    subtitle: 'Баланс на усилията и инвестицията по профил',
    groupId: 'love-sexology',
    importance: 2,
    isTopPriority: true,
    keywords: ['реципрочност', 'измерител', 'баланс', 'усилия', 'инвестиция'],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'dating' },
    fallbackModuleId: 'dating-profiles',
  },
  {
    id: 'dating-flags-radar',
    title: 'Радар: Зелени & Червени флагове',
    subtitle: 'Индекс на надеждност 0–100% и сигнали по профил',
    groupId: 'love-sexology',
    importance: 3,
    isTopPriority: true,
    keywords: [
      'радар',
      'зелени флагове',
      'червени флагове',
      'флагове',
      'надеждност',
      'сигнали',
      'драма',
      'профили',
    ],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'dating', openFlagsRadar: true },
    fallbackModuleId: 'dating-profiles',
  },
  {
    id: 'male-health-overview',
    title: 'Тестостерон, Либидо & бърз вход',
    subtitle: 'Индекс на съдова кондиция, либидо и сутрешна ерекция',
    groupId: 'love-sexology',
    importance: 4,
    isTopPriority: true,
    keywords: ['тестостерон', 'либидо', 'ерекция', 'съдова кондиция', 'секс', 'мъжко здраве'],
    location: { page: 'male-health' },
  },
  {
    id: 'prostate-erection-protocol',
    title: 'Простата & Максимален Кръвоток',
    subtitle: '5 дневни навика, съдов потенциал 0–100% и AI консултация',
    groupId: 'love-sexology',
    importance: 5,
    isTopPriority: true,
    keywords: [
      'простата',
      'кръвоток',
      'максимална ерекция',
      'ерекция',
      'съдов потенциал',
      'азотен оксид',
      'цинк',
      'електролити',
      'никотин',
      'кофеин',
      'обратен кегел',
    ],
    location: { page: 'male-health' },
  },
  {
    id: 'pre-date-priming',
    title: '3-мин настройка преди среща',
    subtitle: 'Дишане 4с/6с, отпускане на гласа и присъствие',
    groupId: 'love-sexology',
    importance: 6,
    isTopPriority: true,
    keywords: ['3-мин', 'настройка', 'преди среща', 'глас', 'дишане', 'присъствие', 'увереност'],
    location: { page: 'male-health' },
    subAction: { maleHealthAction: 'priming' },
  },
  {
    id: 'male-health-date-prep',
    title: '72-ч. протокол „Подготовка за среща“',
    subtitle: 'Хранене, тренировки и сън 3 дни преди важна среща',
    groupId: 'love-sexology',
    importance: 7,
    keywords: ['72 часа', 'подготовка за среща', 'протокол', 'среща', 'отброяване'],
    location: { page: 'male-health' },
  },
  {
    id: 'male-health-t60',
    title: 'Чеклист T-60 мин преди среща',
    subtitle: 'Последен час: хидратация, дишане и кръвоток',
    groupId: 'love-sexology',
    importance: 8,
    keywords: ['t-60', 'чеклист', 'преди среща', 'кръвоток', 'тактически'],
    location: { page: 'male-health' },
    subAction: { maleHealthAction: 't60' },
  },
  {
    id: 'arousal-pacing-pelvic',
    title: 'Обратен Кегел & контрол на възбудата',
    subtitle: '2-мин таймер 5с/6с, скала 1–10 и смяна на темпото',
    groupId: 'love-sexology',
    importance: 9,
    keywords: ['обратен кегел', 'контрол на възбудата', 'издръжливост', 'тазово дъно', 'отпускане'],
    location: { page: 'male-health' },
    subAction: { maleHealthAction: 'arousal' },
  },
  {
    id: 'mobile-notes-checklist',
    title: 'Чеклист за телефона (Notes)',
    subtitle: 'Копиране с 1 клик за Apple/Android Бележки',
    groupId: 'love-sexology',
    importance: 10,
    keywords: ['чеклист', 'телефон', 'notes', 'бележки', 'копиране'],
    location: { page: 'male-health' },
  },
  {
    id: 'date-blueprint-planner',
    title: 'Генератор на сценарии за срещи',
    subtitle: 'Логистика, фази и идеи за силна среща',
    groupId: 'love-sexology',
    importance: 11,
    keywords: ['сценарии', 'срещи', 'генератор', 'план за среща', 'идеи', 'blueprint'],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'dating' },
  },
  {
    id: 'male-health-circadian',
    title: 'Пиков циркаден прозорец',
    subtitle: 'Часови прозорци на максимален тонус и готовност',
    groupId: 'love-sexology',
    importance: 12,
    keywords: ['циркаден', 'прозорец', 'пиков', 'златни прозорци', 'часове'],
    location: { page: 'male-health' },
  },
  {
    id: 'male-health-pelvic-trainer',
    title: '2-мин тренажор за тазово дъно',
    subtitle: 'Интерактивен Kegel / Reverse Kegel таймер',
    groupId: 'love-sexology',
    importance: 13,
    keywords: ['кегел', 'kegel', 'тазово дъно', 'тренажор', 'таймер'],
    location: { page: 'male-health' },
  },
  {
    id: 'male-health-analytics',
    title: '30-дн. корелации & Hevy → Либидо',
    subtitle: 'Влияние на тренировките и съня върху либидото',
    groupId: 'love-sexology',
    importance: 14,
    keywords: ['корелации', 'hevy', 'либидо', 'матрица', '30 дни', 'анализ'],
    location: { page: 'male-health' },
  },
  {
    id: 'coach-anabolic-env',
    title: 'Анаболна среда & хормонален профил',
    subtitle: 'Индекс на анаболната среда, протеин и възстановяване',
    groupId: 'love-sexology',
    importance: 15,
    keywords: ['анаболна среда', 'тестостерон', 'хормони', 'кортизол', 'протеин'],
    location: { page: 'coach', coachSubTab: 'testosterone-anabolic' },
  },

  // =========================================================================
  // 4. АНАЛИЗИ & ДИСЦИПЛИНА (приоритет: Среден)
  // =========================================================================
  {
    id: 'weekly-auto-audit',
    title: 'Седмичен 0-API Авто-Одит',
    subtitle: 'Сравнителен отчет за последните 7 дни + копиране',
    groupId: 'analytics-discipline',
    importance: 1,
    isTopPriority: true,
    keywords: ['авто-одит', 'седмичен', '0 api', 'неделен обзор', 'отчет', 'scorecard'],
    location: { page: 'analysis', analysisSubTab: 'weekly-review' },
  },
  {
    id: 'decision-journal',
    title: 'Дневник на решенията & интуицията',
    subtitle: '30-сек запис на решения и проверка на точността',
    groupId: 'analytics-discipline',
    importance: 2,
    isTopPriority: true,
    keywords: ['решения', 'интуиция', 'дневник', 'преценка', 'точност'],
    location: { page: 'analysis', analysisSubTab: 'weekly-review' },
    subAction: { weeklyPanelTab: 'decisions' },
  },
  {
    id: 'personal-momentum',
    title: 'Трезор на моментума и победи',
    subtitle: 'Hevy рекорди, чисти серии и лични победи',
    groupId: 'analytics-discipline',
    importance: 3,
    isTopPriority: true,
    keywords: ['моментум', 'победи', 'трезор', 'увереност', 'pr', 'рекорди'],
    location: { page: 'analysis', analysisSubTab: 'weekly-review' },
    subAction: { weeklyPanelTab: 'wins' },
  },
  {
    id: 'analysis-energy-roi',
    title: 'Карта на енергийните течове (Energy ROI)',
    subtitle: 'Зареждащи vs. изцеждащи сфери + HRV на следващата сутрин',
    groupId: 'analytics-discipline',
    importance: 4,
    isTopPriority: true,
    keywords: [
      'енергия',
      'енергийни течове',
      'energy roi',
      'drain',
      'сфери',
      'фокус',
      'зареждащи',
      'изцеждащи',
      'hrv',
    ],
    location: { page: 'analysis', analysisSubTab: 'weekly-review' },
  },
  {
    id: 'analysis-personal-codex',
    title: 'Личен Кодекс & статистика',
    subtitle: 'Лични правила и сравнение на сън/HRV при спазен vs. нарушен',
    groupId: 'analytics-discipline',
    importance: 5,
    isTopPriority: true,
    keywords: [
      'кодекс',
      'личен кодекс',
      'codex',
      'правила',
      'принципи',
      'дисциплина',
      'сравнение',
      'hrv',
      'сън',
    ],
    location: { page: 'analysis', analysisSubTab: 'weekly-review' },
  },
  {
    id: 'coach-habit-detective',
    title: 'Детектив на навиците (60 дни)',
    subtitle: 'Кои навици вдигат или саботират съня, HRV и силата',
    groupId: 'analytics-discipline',
    importance: 6,
    keywords: ['детектив', 'навици', 'саботьори', 'корелации', '60 дни'],
    location: { page: 'coach', coachSubTab: 'habit-detective' },
  },
  {
    id: 'coach-habit-tracks',
    title: '30-дн. писти на навиците & модели',
    subtitle: 'Визуална лента на навиците и лични закономерности',
    groupId: 'analytics-discipline',
    importance: 7,
    keywords: ['heatmap', 'писти', '30 дни', 'навици', 'закономерности', 'графики'],
    location: { page: 'coach', coachSubTab: 'habit-detective' },
  },
  {
    id: 'analysis-mev-mrv',
    title: 'Хипертрофиен обем (MEV / MRV)',
    subtitle: 'Седмични ефективни серии спрямо оптималните зони',
    groupId: 'analytics-discipline',
    importance: 8,
    keywords: ['mev', 'mrv', 'обем', 'серии', 'хипертрофия', 'мускули'],
    location: { page: 'analysis', analysisSubTab: 'weekly-review' },
  },
  {
    id: 'analysis-supplements',
    title: 'Цикли на добавките',
    subtitle: 'Прием, паузи и проследяване на Tribulus / добавки',
    groupId: 'analytics-discipline',
    importance: 9,
    keywords: ['добавки', 'цикли', 'tribulus', 'бабини зъби', 'креатин', 'магнезий'],
    location: { page: 'analysis', analysisSubTab: 'supplements' },
  },
  {
    id: 'analysis-beat-log',
    title: 'Победи дневника (PR цели)',
    subtitle: 'Следващи рекорди за чупене по упражнения',
    groupId: 'analytics-discipline',
    importance: 10,
    keywords: ['победи дневника', 'рекорди', 'pr', 'прогресия', 'стандарти'],
    location: { page: 'analysis', analysisSubTab: 'beat-log' },
  },
  {
    id: 'goals-tracker',
    title: 'Лични цели & прогрес',
    subtitle: 'До 3 активни цели с автоматично отчитане',
    groupId: 'analytics-discipline',
    importance: 11,
    keywords: ['цели', 'прогрес', 'план', 'таргет'],
    location: { page: 'goals' },
  },

  // =========================================================================
  // 5. AI КОУЧ & СИСТЕМА (приоритет: Инструментален)
  // =========================================================================
  {
    id: 'live-ai-coach',
    title: 'Live AI Коуч (Снимки & Експерт)',
    subtitle: 'Мултимодален чат, експертни домейни, наука (0 API) и Gemini Ментор',
    groupId: 'ai-system',
    importance: 1,
    isTopPriority: true,
    keywords: [
      'ai коуч',
      'live',
      'чат',
      'снимки',
      'gemini',
      'ментор',
      'въпроси',
      'спорт',
      'здраве',
      'сексология',
    ],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'chat' },
  },
  {
    id: 'local-self-learning-brain',
    title: 'Самообучаващ се Мозък (YouTube, Reddit, StackEx & Наука)',
    subtitle: 'Локално Фитнес & Здраве самообучение (0 Ollama), YouTube/Reddit/SE, Bot IQ',
    groupId: 'ai-system',
    importance: 2,
    isTopPriority: true,
    keywords: [
      'локален мозък',
      'самообучение',
      'bot iq',
      'iq',
      'памет',
      '0 api',
      'правила',
      'научна библиотека',
      'youtube',
      'видео',
      'reddit',
      'stack exchange',
      'stackexchange',
      'openalex',
      'europe pmc',
      'wikipedia',
      'gemini ментор',
      'фитнес',
      'здраве',
      'уроци',
      'корелации',
      'brain',
    ],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'chat' },
  },
  {
    id: 'visual-media-vault',
    title: 'Визуален дневник / Галерия',
    subtitle: 'Локални снимки (IndexedDB) за форма, храна, биометрия и AI анализ',
    groupId: 'ai-system',
    importance: 3,
    isTopPriority: true,
    keywords: [
      'галерия',
      'снимки',
      'визуален дневник',
      'форма',
      'храна',
      'биометрия',
      'изследвания',
      'скрийншоти',
      'indexeddb',
      'media',
      'vault',
    ],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'chat' },
  },
  {
    id: 'resource-guard-panel',
    title: 'Контрол на ресурсите: RAM лимит & Лимит за файлове',
    subtitle: 'RAM (128–2048 MB), файлов таван (database.json + IndexedDB), авто-почистване',
    groupId: 'ai-system',
    importance: 3,
    isTopPriority: true,
    keywords: [
      'ram',
      'ram лимит',
      'лимит файлове',
      'файлов лимит',
      'обем',
      'диск',
      'indexeddb',
      'database.json',
      'cpu',
      'ресурси',
      'памет',
      'защита',
      'аварийна',
      'спирачка',
      'стоп',
      'фон',
      'икономичен',
      'пауза',
      'освободи',
      'почистване',
      'забиване',
      'монитор',
    ],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'chat' },
  },
  {
    id: 'ui-adaptation-panel',
    title: 'Адаптация на интерфейса',
    subtitle: 'Авто-подредба по навици, Топ 5, заключване и статистика',
    groupId: 'ai-system',
    importance: 4,
    isTopPriority: true,
    keywords: [
      'адаптация',
      'интерфейс',
      'подредба',
      'автоматично',
      'топ 5',
      'статистика',
      'заключване',
      'ui',
      'adaptive',
      'навици',
      'скорост',
    ],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'chat' },
  },
  {
    id: 'ai-quota-tracker',
    title: 'Реален тракер на Gemini квотата',
    subtitle: 'Оставащи заявки (RPD/RPM), обратно броене до нулиране и избор на модели',
    groupId: 'ai-system',
    importance: 2,
    isTopPriority: true,
    keywords: [
      'квота',
      'quota',
      'лимит',
      'rpd',
      'rpm',
      'модел',
      'модели',
      'gemini',
      '429',
      '503',
      'обратно броене',
      'нулиране',
      'pacific',
    ],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'chat' },
  },
  {
    id: 'gemini-file-export',
    title: 'Конструктор за файл за Gemini (Тикчета & Токени)',
    subtitle: 'Свободен избор на 14 категории, период, под-филтри и формат (.md/.txt/.json)',
    groupId: 'ai-system',
    importance: 3,
    isTopPriority: true,
    keywords: [
      'експорт',
      'export',
      'конструктор',
      'тикчета',
      'филтри',
      'токени',
      'размер',
      'файл',
      'файлове',
      'gemini',
      'markdown',
      'md',
      'txt',
      'json',
      'произволен период',
      '1 ден',
      '7 дни',
      '14 дни',
      '30 дни',
      'цялата база',
      'галерия',
      'библиотека',
      '0 api',
    ],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'chat' },
  },
  {
    id: 'live-coach-api-settings',
    title: 'API ключ, Квота & Gemini Pro мост',
    subtitle: 'Настройка на Gemini ключ, RPM/дневен лимит и линк',
    groupId: 'ai-system',
    importance: 4,
    keywords: ['api', 'ключ', 'квота', 'настройки', 'rpm', 'gemini pro', 'линк'],
    location: { page: 'live-coach' },
    subAction: { openApiPanel: true },
  },
  {
    id: 'live-coach-saved-protocols',
    title: 'Запазени AI протоколи',
    subtitle: 'Библиотека със запазени отговори и резюмета',
    groupId: 'ai-system',
    importance: 5,
    keywords: ['запазени', 'протоколи', 'резюме', 'памет', 'ai'],
    location: { page: 'live-coach' },
    subAction: { liveCoachView: 'saved' },
  },
  {
    id: 'coach-offline-chat',
    title: 'Офлайн „Попитай треньора“',
    subtitle: 'Бързи локални отговори без API ключ',
    groupId: 'ai-system',
    importance: 6,
    keywords: ['офлайн', 'треньор', 'попитай', 'локален', '0 api'],
    location: { page: 'coach', coachSubTab: 'readiness' },
  },
  {
    id: 'system-manual-backup',
    title: '1-клик Backup на database.json',
    subtitle: 'Изтегляне, възстановяване и защита на данните',
    groupId: 'ai-system',
    importance: 7,
    isTopPriority: true,
    keywords: ['backup', 'бекъп', 'database.json', 'възстановяване', 'експорт', 'сейф'],
    location: { page: 'history' },
  },
  {
    id: 'system-database-history',
    title: 'История на записите & Календар',
    subtitle: 'Пълна таблица на записите в локалната база',
    groupId: 'ai-system',
    importance: 8,
    keywords: ['история', 'база данни', 'таблица', 'записи', 'календар'],
    location: { page: 'history' },
  },
  {
    id: 'module-control-center',
    title: 'Контролен център за модули (Вкл./Изкл.)',
    subtitle: 'Избери кои AI функции и модули да останат + избирателно чистене на знания',
    groupId: 'ai-system',
    importance: 1,
    isTopPriority: true,
    keywords: [
      'модули',
      'контролен център',
      'превключватели',
      'изключи ai',
      'локален режим',
      '0 api',
      'чистене на знания',
      'скриване',
    ],
    location: { page: 'checkin' },
  },
];

export const LEGEND_MODULE_MAP: ReadonlyMap<string, LegendModuleItem> = new Map(
  LEGEND_MODULES.map((m) => [m.id, m]),
);

export const LEGEND_MODULE_IDS: ReadonlySet<string> = new Set(
  LEGEND_MODULES.map((m) => m.id),
);

export function filterAndSortLegendModules(
  modules: LegendModuleItem[],
  query: string,
  sortMode: LegendSortMode,
  uiAdaptation?: UiAdaptationState | null,
): Map<LegendGroupId, LegendModuleItem[]> {
  const normalizedQuery = query.trim().toLowerCase();

  const grouped = new Map<LegendGroupId, LegendModuleItem[]>();
  for (const group of LEGEND_GROUPS) {
    grouped.set(group.id, []);
  }

  for (const mod of modules) {
    if (normalizedQuery) {
      const haystack = [
        mod.title,
        mod.subtitle,
        ...mod.keywords,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        continue;
      }
    }
    grouped.get(mod.groupId)?.push(mod);
  }

  for (const [groupId, items] of grouped.entries()) {
    const byImportance = [...items].sort((a, b) => a.importance - b.importance);
    let sorted: LegendModuleItem[];

    if (sortMode === 'alpha') {
      sorted = [...items].sort((a, b) =>
        a.title.localeCompare(b.title, 'bg', { sensitivity: 'base' }),
      );
    } else if (sortMode === 'auto' && uiAdaptation) {
      sorted = sortItemsByUiAdaptation(byImportance, (m) => m.id, uiAdaptation);
    } else {
      sorted = byImportance;
    }

    grouped.set(groupId, sorted);
  }

  return grouped;
}
