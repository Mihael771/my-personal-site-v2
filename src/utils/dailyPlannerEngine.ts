import type {
  AiModelSelection,
  ApiQuotaState,
  AutoProteinConfig,
  DailyBiometricLog,
  DailyExecutionDayType,
  DailyExecutionState,
  DailyScheduleBlock,
  DailyScheduleBlockCategory,
  DeepInterviewAnswer,
  DetailedGoalsAndRoutineProfile,
  DetailedPrimaryFocus,
  DiaryState,
  EnergyPeakWindow,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  LocalBrainRule,
  PainInjuryEntry,
  PreferredGymWindow,
  RoutineActivityLevel,
  RoutineWorkOrStudyBlock,
  TrainsFastedOrFed,
  WeekendStyle,
} from '../types/fitness';
import { DEFAULT_DAILY_STEPS_GOAL } from './dailyLogs';
import { computeVitalsBaselines, extractLatestVitalsSnapshot } from './vitalsTriageEngine';
import { PAIN_ZONE_META } from './injuryGuardEngine';
import { callGeminiWaterfallText } from './liveAiCoach';
import { upsertLocalBrainRuleUnlimited } from './localBrain';

// ============================================================================
// Constants & Labels (100% Bulgarian, strictly Fitness / Health / Vitals)
// ============================================================================

export const WEEKDAY_SHORT_LABELS = ['Пон', 'Вт', 'Ср', 'Чет', 'Пет', 'Съб', 'Нед'] as const;

export const PRIMARY_FOCUS_LABELS: Record<DetailedPrimaryFocus, string> = {
  hypertrophy: 'Мускулен растеж (Хипертрофия)',
  recomp: 'Рекомпозиция (мускул + по-малко мазнини)',
  fat_loss: 'Изчистване на мазнини (Cut)',
  strength: 'Сила и работни тежести',
  health_longevity: 'Здраве, Vitals и дълголетие',
};

export const GYM_WINDOW_LABELS: Record<PreferredGymWindow, string> = {
  morning: 'Сутрин (преди работа/учене)',
  midday: 'Обеден прозорец (12:00–14:30)',
  afternoon: 'Следобед (15:00–18:00)',
  evening: 'Вечер (18:00–21:00)',
  flexible: 'Гъвкаво според деня',
};

export const ENERGY_PEAK_LABELS: Record<EnergyPeakWindow, string> = {
  morning: 'Сутрин (08:00–12:00)',
  afternoon: 'Следобед (13:00–17:30)',
  evening: 'Вечер (18:00–21:30)',
};

export const TRAINS_FED_LABELS: Record<TrainsFastedOrFed, string> = {
  fasted: 'На гладно (вода + електролити/кафе)',
  light_snack: 'С лека закуска (банан/протеин 45–60 мин преди)',
  full_meal: 'След пълноценно хранене (90–120 мин преди)',
};

export const WEEKEND_STYLE_LABELS: Record<WeekendStyle, string> = {
  same_as_weekday: 'Като в делник (строг ритъм)',
  more_flexible_gym: 'По-гъвкав график и по-дълга тренировка',
  active_walks_rest: 'Почивка от зала + активни разходки и възстановяване',
};

export const ACTIVITY_LEVEL_LABELS: Record<RoutineActivityLevel, string> = {
  sitting: 'Седнал (бюро/компютър)',
  mixed: 'Смесено (седене + движение)',
  standing_walking: 'На крак / активно ходене',
};

export const DAY_TYPE_LABELS: Record<DailyExecutionDayType, string> = {
  auto: 'Авто (по ден)',
  weekday: 'Делник',
  weekend: 'Уикенд',
  busy_day: 'Зает ден',
  recovery_day: 'Възстановяване',
};

export const WALKING_OPPORTUNITY_PRESETS = [
  'сутрешна разходка',
  'ходене до работа/зала',
  'обедна пауза',
  'телефонни разговори в движение',
  'вечерна разходка',
  'пътека след тренировка',
] as const;

export const OBSTACLE_PRESETS = [
  'липса на време вечер',
  'умора след работа',
  'забравям да меря крачките до 18ч',
  'късно лягане / екрани',
  'пропускам протеин или хранене в натоварен ден',
  'претъпкана зала в пикови часове',
  'късен кофеин разваля съня',
  'липса на структура през уикенда',
] as const;

// ============================================================================
// Deep Multi-Step AI Interview (24 Questions across 6 Stages)
// Strictly Fitness, Health, Vitals & Personal Daily Organization
// ============================================================================

export interface DeepInterviewQuestionDef {
  id: string;
  stageId: string;
  stageTitle: string;
  question: string;
  hint: string;
  placeholder: string;
  quickOptions?: string[];
  multiSelect?: boolean;
}

export const DEEP_INTERVIEW_STAGES = [
  { id: 'goals', title: '1. Цели и измерим резултат' },
  { id: 'sleep_energy', title: '2. Сън, хронотип и енергия' },
  { id: 'work_schedule', title: '3. Работа, учене и твърди ангажименти' },
  { id: 'training', title: '4. Зала, логистика и възстановяване' },
  { id: 'nutrition', title: '5. Хранене, протеин и кофеин' },
  { id: 'steps_obstacles', title: '6. Крачки, пречки и уикенд ритъм' },
] as const;

export const DEEP_INTERVIEW_QUESTIONS: DeepInterviewQuestionDef[] = [
  // Stage 1: Goals (4)
  {
    id: 'q_primary_focus',
    stageId: 'goals',
    stageTitle: '1. Цели и измерим резултат',
    question: 'Кой е главният ти физически и здравен фокус за следващите 3–6 месеца?',
    hint: 'Това определя приоритета между калориен баланс, силова прогресия и обем.',
    placeholder: 'Напр. Мускулен растеж и по-чист релеф без спад в енергията…',
    quickOptions: [
      'Мускулен растеж (Хипертрофия)',
      'Рекомпозиция (мускул + по-малко мазнини)',
      'Изчистване на мазнини (Cut)',
      'Сила и работни тежести',
      'Здраве, Vitals и дълголетие',
    ],
  },
  {
    id: 'q_body_metrics_target',
    stageId: 'goals',
    stageTitle: '1. Цели и измерим резултат',
    question: 'Имаш ли конкретни числа за тегло (кг), процент мазнини (%) или скелетен мускул (кг) и ориентировъчен срок?',
    hint: 'Посочи конкретни стойности или напиши „без фиксиран срок, търся устойчиво темпо“.',
    placeholder: 'Напр. 82 кг, ~13% мазнини, 39 кг мускул до 2026-09-01',
    quickOptions: [
      'Запазване на теглото + сваляне на 2–3% мазнини за 4 месеца',
      'Качване на +2–3 кг чиста маса за 6 месеца',
      'Сваляне на 4–6 кг мазнини без загуба на сила',
      'Без твърд срок — устойчиво здраве и форма',
    ],
  },
  {
    id: 'q_steps_targets',
    stageId: 'goals',
    stageTitle: '1. Цели и измерим резултат',
    question: 'Колко дневни крачки са идеалната ти цел и какъв е абсолютният минимум в много зает ден?',
    hint: 'Разделянето на „цел“ и „минимум (floor)“ пази серията ти в тежки дни.',
    placeholder: 'Напр. Цел 10 000 крачки, минимум 6 500 в зает ден',
    quickOptions: [
      'Цел 10 000 / минимум 6 500',
      'Цел 12 000 / минимум 8 000',
      'Цел 8 500 / минимум 5 500',
      'Цел 15 000 / минимум 10 000',
    ],
  },
  {
    id: 'q_custom_statements',
    stageId: 'goals',
    stageTitle: '1. Цели и измерим резултат',
    question: 'Опиши с 1–2 конкретни изречения личната си цел (напр. сила на конкретно движение, стойка, издръжливост или здраве).',
    hint: 'AI коучът ще сверява препоръките си с тези лични цели.',
    placeholder: 'Напр. Да сваля мазнините до 13% без да губя сила на лежанка и да спя стабилно 8ч.',
  },

  // Stage 2: Sleep & Energy (4)
  {
    id: 'q_weekday_sleep',
    stageId: 'sleep_energy',
    stageTitle: '2. Сън, хронотип и енергия',
    question: 'В колко часа реално ставаш и лягаш през делничните дни (Пон–Пет)?',
    hint: 'Напиши реалните часове, а не идеалните — така планът ще е изпълним.',
    placeholder: 'Напр. Ставам 07:30, лягам 23:30',
    quickOptions: [
      'Ставам 06:30, лягам 22:30',
      'Ставам 07:30, лягам 23:30',
      'Ставам 08:00, лягам 00:00',
      'Ставам 08:30, лягам 00:30',
    ],
  },
  {
    id: 'q_weekend_sleep',
    stageId: 'sleep_energy',
    stageTitle: '2. Сън, хронотип и енергия',
    question: 'Как се променят часовете на ставане и лягане през уикенда (Съб–Нед) и колко часа сън ти трябват, за да си свеж?',
    hint: 'Прекалено голямото изместване през уикенда сваля HRV в понеделник.',
    placeholder: 'Напр. Ставам 09:00, лягам 00:30, цел 8.0 ч сън',
    quickOptions: [
      'Ставам 08:30, лягам 00:00, цел 8.0 ч',
      'Ставам 09:00, лягам 00:30, цел 8.0 ч',
      'Ставам 08:00, лягам 23:30, цел 7.5 ч',
      'Ставам 09:30, лягам 01:00, цел 8.5 ч',
    ],
  },
  {
    id: 'q_energy_peak',
    stageId: 'sleep_energy',
    stageTitle: '2. Сън, хронотип и енергия',
    question: 'Кога през деня усещаш най-висок умствен и физически пик на енергия?',
    hint: 'Ще позиционираме важните задачи и/или силовата тренировка около този прозорец.',
    placeholder: 'Напр. Сутрин 09:00–12:00 или късен следобед 16:00–19:00',
    quickOptions: ['Сутрин', 'Следобед', 'Вечер'],
  },
  {
    id: 'q_energy_crash',
    stageId: 'sleep_energy',
    stageTitle: '2. Сън, хронотип и енергия',
    question: 'В колко часа обикновено настъпва следобедният ти спад на енергия и какво го влошава?',
    hint: 'Често кратка 15-мин разходка и хидратация точно преди спада решават проблема.',
    placeholder: 'Напр. Около 14:30 след тежък обяд и дълго седене',
    quickOptions: ['Около 14:00', 'Около 14:30', 'Около 15:30', 'Около 16:30', 'Нямам осезаем спад'],
  },

  // Stage 3: Work & Schedule (4)
  {
    id: 'q_work_hours',
    stageId: 'work_schedule',
    stageTitle: '3. Работа, учене и твърди ангажименти',
    question: 'Какви са основните ти блокове за работа или учене в делник (начален и краен час)?',
    hint: 'Може да са един дълъг блок (09:00–17:30) или два отделни блока.',
    placeholder: 'Напр. 09:00-13:00 фокус работа и 14:00-18:00 срещи/задачи',
    quickOptions: [
      '09:00-17:30 работа',
      '09:00-13:00 работа, 14:00-18:00 работа',
      '08:30-17:00 офис/работа',
      '10:00-18:30 гъвкава работа',
    ],
  },
  {
    id: 'q_work_activity',
    stageId: 'work_schedule',
    stageTitle: '3. Работа, учене и твърди ангажименти',
    question: 'Какво е нивото ти на движение по време на работа/учене?',
    hint: 'При работа на бюро е критично да разпределим крачките в кратки паузи.',
    placeholder: 'Напр. Предимно седнал пред компютър',
    quickOptions: [
      'Седнал (бюро/компютър)',
      'Смесено (седене + движение)',
      'На крак / активно ходене',
    ],
  },
  {
    id: 'q_commute_and_obligations',
    stageId: 'work_schedule',
    stageTitle: '3. Работа, учене и твърди ангажименти',
    question: 'Имаш ли твърди ежедневни ангажименти, пътуване или часове, в които НЕ можеш да тренираш или да се разхождаш?',
    hint: 'Напр. срещи, лекции, семейни задачи, трафик.',
    placeholder: 'Напр. Срещи 10:00–12:00 и трафик 17:30–18:15',
    quickOptions: [
      'Работя от вкъщи (няма пътуване)',
      'Пътувам по 30 мин в посока до работа',
      'Имам фиксирани срещи сутрин 10–12ч',
      'Вечерите след 20:00 са ми изцяло за почивка',
    ],
  },
  {
    id: 'q_lunch_break',
    stageId: 'work_schedule',
    stageTitle: '3. Работа, учене и твърди ангажименти',
    question: 'Можеш ли да отделяш 20–40 минути около обяд за хранене и кратка разходка?',
    hint: '15–20 мин ходене след обяд носи ~1800–2200 крачки и пази от следобедната сънливост.',
    placeholder: 'Напр. Да, между 12:30 и 13:30 имам 30 мин пауза',
    quickOptions: [
      'Да, имам 30–45 мин обедна пауза',
      'Да, но само 15–20 мин бързо',
      'Рядко — обядвам пред компютъра',
    ],
  },

  // Stage 4: Training & Gym Logistics (4)
  {
    id: 'q_workouts_per_week',
    stageId: 'training',
    stageTitle: '4. Зала, логистика и възстановяване',
    question: 'Колко пъти седмично искаш да тренираш и в кои дни от седмицата ти е най-удобно?',
    hint: 'Избери реалистичен брой, който можеш да спазваш 90% от седмиците.',
    placeholder: 'Напр. 4 пъти седмично: Пон, Вт, Чет, Пет',
    quickOptions: [
      '3 пъти: Пон, Ср, Пет',
      '4 пъти: Пон, Вт, Чет, Пет',
      '4 пъти: Пон, Ср, Пет, Съб',
      '5 пъти: Пон, Вт, Ср, Пет, Съб',
    ],
  },
  {
    id: 'q_gym_window',
    stageId: 'training',
    stageTitle: '4. Зала, логистика и възстановяване',
    question: 'В кой прозорец на деня предпочиташ да тренираш и има ли часове, в които залата е претъпкана?',
    hint: 'Планът ще пази този прозорец и ще предупреждава при пикови часове.',
    placeholder: 'Напр. Следобед или вечер, избягвам 17:30-19:30',
    quickOptions: [
      'Сутрин (преди работа)',
      'Обед (12:00-14:30)',
      'Следобед (15:00-17:30)',
      'Вечер (18:30-20:30), избягвам 17:30-19:00',
      'Гъвкаво според деня',
    ],
  },
  {
    id: 'q_gym_duration_commute',
    stageId: 'training',
    stageTitle: '4. Зала, логистика и възстановяване',
    question: 'Колко минути трае една тренировка и колко минути ти е пътят до залата в едната посока?',
    hint: 'Включваме пътя + преобличане в дневния график, за да няма нереалистични дупки.',
    placeholder: 'Напр. 65 мин тренировка и 15 мин път в посока',
    quickOptions: [
      '60 мин тренировка, 10 мин път',
      '65 мин тренировка, 15 мин път',
      '75 мин тренировка, 20 мин път',
      '45 мин тренировка, 5 мин път / вкъщи',
    ],
  },
  {
    id: 'q_low_recovery_rule',
    stageId: 'training',
    stageTitle: '4. Зала, логистика и възстановяване',
    question: 'Как искаш да действа планът, когато сутрешните ти Vitals покажат лош сън (<6ч), спад на HRV или начални симптоми на настинка?',
    hint: 'Синхронизираме това правило с Vitals Триажа и Анти-травма модула.',
    placeholder: 'Напр. При умора намалявам обема с 30%, при температура/болест сменям залата с почивка.',
    quickOptions: [
      'При умора -> лека тренировка/разходка; при болест -> пълна почивка',
      'Предпочитам 35 мин олекотена сесия (RPE 6–7) вместо пълно пропускане',
      'Винаги пазя здравето първо — сменям с разходка и ранен сън',
    ],
  },

  // Stage 5: Nutrition & Caffeine (4)
  {
    id: 'q_meal_window',
    stageId: 'nutrition',
    stageTitle: '5. Хранене, протеин и кофеин',
    question: 'Колко хранения на ден ти пасват най-добре и в колко часа са първото и последното ти хранене?',
    hint: 'Последното хранене 2–3 часа преди сън осезаемо подобрява RHR и дълбокия сън.',
    placeholder: 'Напр. 3 хранения: първо 09:00, последно 20:30',
    quickOptions: [
      '3 хранения: 09:00 до 20:30',
      '4 хранения: 08:30 до 20:30',
      '3 хранения (лек IF): 11:30 до 20:30',
      '4 хранения: 08:00 до 21:00',
    ],
  },
  {
    id: 'q_preworkout_fed',
    stageId: 'nutrition',
    stageTitle: '5. Хранене, протеин и кофеин',
    question: 'Как се чувстваш най-силен в залата — на гладно, с лека закуска или след пълноценно хранене?',
    hint: 'Това определя кога планът поставя предтренировъчното хранене.',
    placeholder: 'Напр. С лека закуска (банан + протеин) 60 мин преди зала',
    quickOptions: [
      'На гладно',
      'С лека закуска 45–60 мин преди',
      'След пълноценно хранене 90–120 мин преди',
    ],
  },
  {
    id: 'q_caffeine_habit',
    stageId: 'nutrition',
    stageTitle: '5. Хранене, протеин и кофеин',
    question: 'Колко кафета / кофеин пиеш дневно и до колко часа е последното ти кафе?',
    hint: 'Кофеинът има полуживот 5–7 часа — ще сложим ясна граница в дневния ти план.',
    placeholder: 'Напр. 2 кафета — сутрин в 08:30 и следобед до 14:00',
    quickOptions: [
      '1–2 кафета, последно до 14:00',
      '1 кафе сутрин до 11:00',
      '2–3 кафета, понякога след 16:00 (искам да го изтегля по-рано)',
      'Не пия кофеин',
    ],
  },
  {
    id: 'q_protein_hydration_habit',
    stageId: 'nutrition',
    stageTitle: '5. Хранене, протеин и кофеин',
    question: 'Кое ти е най-трудно в храненето и хидратацията (напр. достигане на протеина, вечерно преяждане, забравяне за вода)?',
    hint: 'Ще вградим точни напомняния в часовите блокове.',
    placeholder: 'Напр. Забравям водата следобед и вечер не ми стигат 40г протеин',
    quickOptions: [
      'Не ми стига протеинът до вечерта',
      'Забравям да пия достатъчно вода и електролити',
      'Вечерно похапване от умора/стрес',
      'Храненето ми е стабилно, трябва само график',
    ],
  },

  // Stage 6: Steps, Obstacles & Weekend (4)
  {
    id: 'q_walking_opportunities',
    stageId: 'steps_obstacles',
    stageTitle: '6. Крачки, пречки и уикенд ритъм',
    question: 'Кои са най-реалистичните моменти през деня, в които можеш да трупаш крачки?',
    hint: 'Избери всички приложими — дневният план ще разпредели крачките точно в тях.',
    placeholder: 'Напр. Сутрешна разходка, обедна пауза и вечерна разходка',
    quickOptions: [...WALKING_OPPORTUNITY_PRESETS],
    multiSelect: true,
  },
  {
    id: 'q_biggest_obstacles',
    stageId: 'steps_obstacles',
    stageTitle: '6. Крачки, пречки и уикенд ритъм',
    question: 'Кои са 2–3-те най-чести пречки, които провалят плана ти в реална седмица?',
    hint: 'Добрият план не разчита на перфектна мотивация, а има защита срещу реалните спънки.',
    placeholder: 'Напр. Умора след работа, забравям крачките до 18ч, късно лягане',
    quickOptions: [...OBSTACLE_PRESETS],
    multiSelect: true,
  },
  {
    id: 'q_weekend_style',
    stageId: 'steps_obstacles',
    stageTitle: '6. Крачки, пречки и уикенд ритъм',
    question: 'Какъв стил искаш за уикендите (Събота и Неделя)?',
    hint: 'Може да пазиш същия ритъм или да прехвърлиш акцента към дълги разходки и възстановяване.',
    placeholder: 'Напр. По-гъвкав график и по-дълга тренировка в събота',
    quickOptions: [
      'Като в делник (строг ритъм)',
      'По-гъвкав график и по-дълга тренировка',
      'Почивка от зала + активни разходки и възстановяване',
    ],
  },
  {
    id: 'q_site_checkin_preference',
    stageId: 'steps_obstacles',
    stageTitle: '6. Крачки, пречки и уикенд ритъм',
    question: 'Колко пъти на ден ти е удобно да отваряш сайта за 1–2 минути, за да сверяваш Vitals, тренировката и крачките?',
    hint: 'Това настройва препоръките в модула „Кога да влизам в сайта“.',
    placeholder: 'Напр. Сутрин след ставане, преди/след зала и вечер преди лягане',
    quickOptions: [
      '3 пъти: Сутрин · Преди/след зала · Вечер (препоръчително)',
      '2 пъти: Сутрин (Vitals/план) · Вечер (крачки/храна)',
      '4 пъти: Сутрин · Обяд · Зала · Вечер',
    ],
  },
];

// ============================================================================
// Time Helpers
// ============================================================================

export function parseHmToMinutes(hm: string | undefined, fallbackMin: number): number {
  if (!hm || typeof hm !== 'string') return fallbackMin;
  const match = hm.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return fallbackMin;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return fallbackMin;
  }
  return h * 60 + m;
}

export function formatMinutesToHm(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function sanitizeHmString(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return fallback;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return fallback;
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getWeekdayShortBg(dateIso: string): (typeof WEEKDAY_SHORT_LABELS)[number] {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return 'Пон';
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  const jsDay = dt.getDay(); // 0=Sun..6=Sat
  const map: (typeof WEEKDAY_SHORT_LABELS)[number][] = [
    'Нед',
    'Пон',
    'Вт',
    'Ср',
    'Чет',
    'Пет',
    'Съб',
  ];
  return map[jsDay] ?? 'Пон';
}

export function isWeekendDateIso(dateIso: string): boolean {
  const day = getWeekdayShortBg(dateIso);
  return day === 'Съб' || day === 'Нед';
}

export function getCurrentLocalMinutes(now: Date = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

// ============================================================================
// Defaults, Sanitization & Legacy Goal Synchronization
// ============================================================================

export function mapLegacyGoalToPrimaryFocus(state?: Partial<DiaryState>): DetailedPrimaryFocus {
  const nutritionGoal = state?.userSettings?.nutritionGoal;
  const trainingGoal = state?.userSettings?.goal;
  if (nutritionGoal === 'cut' || trainingGoal === 'fat_loss') return 'fat_loss';
  if (nutritionGoal === 'recomp') return 'recomp';
  if (trainingGoal === 'hypertrophy' || nutritionGoal === 'lean_bulk') return 'hypertrophy';
  return 'recomp';
}

export function buildDefaultDetailedGoalsProfile(
  state?: Partial<DiaryState>,
): DetailedGoalsAndRoutineProfile {
  const dailyStepsTarget =
    typeof state?.dailyStepsGoal === 'number' && Number.isFinite(state.dailyStepsGoal) && state.dailyStepsGoal >= 2000
      ? Math.round(state.dailyStepsGoal)
      : DEFAULT_DAILY_STEPS_GOAL;
  const minStepsFloor = Math.max(3500, Math.round((dailyStepsTarget * 0.65) / 500) * 500);

  const customGoalStatements: string[] = [];
  for (const g of state?.goals ?? []) {
    if (g.enabled && g.title?.trim()) {
      const unit = g.type === 'muscle_mass_gain' ? g.muscleUnit : 'кг';
      customGoalStatements.push(`${g.title.trim()} (${g.targetValue} ${unit})`);
    }
  }

  const targetWeightKg =
    typeof state?.userSettings?.targetWeight === 'number' &&
    Number.isFinite(state.userSettings.targetWeight)
      ? state.userSettings.targetWeight
      : undefined;

  return {
    goals: {
      primaryFocus: mapLegacyGoalToPrimaryFocus(state),
      dailyStepsTarget,
      minStepsFloor,
      workoutsPerWeekTarget: 4,
      preferredWorkoutDays: ['Пон', 'Вт', 'Чет', 'Пет'],
      workoutDurationMinutes: 65,
      gymCommuteOneWayMinutes: 15,
      targetSleepHours: 8.0,
      ...(targetWeightKg !== undefined ? { targetWeightKg } : {}),
      customGoalStatements: customGoalStatements.slice(0, 6),
    },
    routine: {
      weekdayWakeTime: '07:30',
      weekdayBedTime: '23:30',
      weekendWakeTime: '09:00',
      weekendBedTime: '00:30',
      workOrStudyBlocks: [
        { label: 'Работа / Основен фокус', start: '09:00', end: '13:00', activityLevel: 'sitting' },
        { label: 'Следобедна работа / задачи', start: '14:00', end: '17:30', activityLevel: 'sitting' },
      ],
      preferredGymWindow: 'evening',
      gymAvoidCrowdHours: '17:30-19:00',
      energyPeakWindow: 'morning',
      energyCrashTime: '14:30',
      mealsPerDay: 3,
      firstMealTime: '09:00',
      lastMealTime: '20:30',
      trainsFastedOrFed: 'light_snack',
      caffeineHabitNote: 'До 2 кафета, последно до 14:00 ч',
      walkingOpportunities: ['сутрешна разходка', 'обедна пауза', 'вечерна разходка'],
      biggestObstacles: ['умора след работа', 'забравям да меря крачките до 18ч'],
      weekendStyle: 'more_flexible_gym',
    },
    interviewAnswers: [],
  };
}

const VALID_PRIMARY_FOCUS = new Set<DetailedPrimaryFocus>([
  'hypertrophy',
  'recomp',
  'fat_loss',
  'strength',
  'health_longevity',
]);
const VALID_ACTIVITY_LEVELS = new Set<RoutineActivityLevel>([
  'sitting',
  'mixed',
  'standing_walking',
]);
const VALID_GYM_WINDOWS = new Set<PreferredGymWindow>([
  'morning',
  'midday',
  'afternoon',
  'evening',
  'flexible',
]);
const VALID_ENERGY_PEAKS = new Set<EnergyPeakWindow>(['morning', 'afternoon', 'evening']);
const VALID_TRAINS_FED = new Set<TrainsFastedOrFed>(['fasted', 'light_snack', 'full_meal']);
const VALID_WEEKEND_STYLES = new Set<WeekendStyle>([
  'same_as_weekday',
  'more_flexible_gym',
  'active_walks_rest',
]);
const VALID_WEEKDAYS = new Set<string>(WEEKDAY_SHORT_LABELS);
const VALID_DAY_TYPES = new Set<DailyExecutionDayType>([
  'auto',
  'weekday',
  'weekend',
  'busy_day',
  'recovery_day',
]);
const VALID_BLOCK_CATEGORIES = new Set<DailyScheduleBlockCategory>([
  'morning',
  'work_focus',
  'walk_steps',
  'workout',
  'nutrition',
  'recovery_sleep',
  'site_checkin',
]);

function clampNumber(val: unknown, min: number, max: number, fallback: number, decimals = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(max, Math.max(min, n));
  if (decimals <= 0) return Math.round(clamped);
  const f = 10 ** decimals;
  return Math.round(clamped * f) / f;
}

function sanitizeOptionalNumber(val: unknown, min: number, max: number, decimals = 1): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function sanitizeDetailedGoalsProfile(
  raw: unknown,
): DetailedGoalsAndRoutineProfile | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const defaults = buildDefaultDetailedGoalsProfile();

  const rawGoals =
    obj.goals && typeof obj.goals === 'object' && !Array.isArray(obj.goals)
      ? (obj.goals as Record<string, unknown>)
      : {};
  const rawRoutine =
    obj.routine && typeof obj.routine === 'object' && !Array.isArray(obj.routine)
      ? (obj.routine as Record<string, unknown>)
      : {};

  const primaryFocus: DetailedPrimaryFocus =
    typeof rawGoals.primaryFocus === 'string' &&
    VALID_PRIMARY_FOCUS.has(rawGoals.primaryFocus as DetailedPrimaryFocus)
      ? (rawGoals.primaryFocus as DetailedPrimaryFocus)
      : defaults.goals.primaryFocus;

  const dailyStepsTarget = clampNumber(
    rawGoals.dailyStepsTarget,
    2000,
    40000,
    defaults.goals.dailyStepsTarget,
  );
  const minStepsFloor = Math.min(
    dailyStepsTarget,
    clampNumber(rawGoals.minStepsFloor, 1500, 30000, defaults.goals.minStepsFloor),
  );
  const workoutsPerWeekTarget = clampNumber(
    rawGoals.workoutsPerWeekTarget,
    0,
    7,
    defaults.goals.workoutsPerWeekTarget,
  );
  const preferredWorkoutDays = Array.isArray(rawGoals.preferredWorkoutDays)
    ? Array.from(
        new Set(
          rawGoals.preferredWorkoutDays
            .filter((d): d is string => typeof d === 'string' && VALID_WEEKDAYS.has(d.trim()))
            .map((d) => d.trim()),
        ),
      )
    : defaults.goals.preferredWorkoutDays;

  const workoutDurationMinutes = clampNumber(
    rawGoals.workoutDurationMinutes,
    20,
    180,
    defaults.goals.workoutDurationMinutes,
  );
  const gymCommuteOneWayMinutes = clampNumber(
    rawGoals.gymCommuteOneWayMinutes,
    0,
    90,
    defaults.goals.gymCommuteOneWayMinutes,
  );
  const targetSleepHours = clampNumber(
    rawGoals.targetSleepHours,
    5,
    11,
    defaults.goals.targetSleepHours,
    1,
  );
  const targetWeightKg = sanitizeOptionalNumber(rawGoals.targetWeightKg, 35, 220, 1);
  const targetBodyFatPercent = sanitizeOptionalNumber(rawGoals.targetBodyFatPercent, 5, 50, 1);
  const targetSkeletalMuscleKg = sanitizeOptionalNumber(rawGoals.targetSkeletalMuscleKg, 15, 90, 1);
  const targetDeadlineDate =
    typeof rawGoals.targetDeadlineDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawGoals.targetDeadlineDate.trim())
      ? rawGoals.targetDeadlineDate.trim()
      : undefined;

  const customGoalStatements = Array.isArray(rawGoals.customGoalStatements)
    ? rawGoals.customGoalStatements
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim().slice(0, 240))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const workOrStudyBlocks: RoutineWorkOrStudyBlock[] = Array.isArray(rawRoutine.workOrStudyBlocks)
    ? rawRoutine.workOrStudyBlocks
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object' && !Array.isArray(b)))
        .map((b) => ({
          label:
            typeof b.label === 'string' && b.label.trim()
              ? b.label.trim().slice(0, 80)
              : 'Работа / Учене',
          start: sanitizeHmString(b.start, '09:00'),
          end: sanitizeHmString(b.end, '17:00'),
          activityLevel:
            typeof b.activityLevel === 'string' &&
            VALID_ACTIVITY_LEVELS.has(b.activityLevel as RoutineActivityLevel)
              ? (b.activityLevel as RoutineActivityLevel)
              : 'sitting',
        }))
        .slice(0, 6)
    : defaults.routine.workOrStudyBlocks;

  const preferredGymWindow: PreferredGymWindow =
    typeof rawRoutine.preferredGymWindow === 'string' &&
    VALID_GYM_WINDOWS.has(rawRoutine.preferredGymWindow as PreferredGymWindow)
      ? (rawRoutine.preferredGymWindow as PreferredGymWindow)
      : defaults.routine.preferredGymWindow;

  const energyPeakWindow: EnergyPeakWindow =
    typeof rawRoutine.energyPeakWindow === 'string' &&
    VALID_ENERGY_PEAKS.has(rawRoutine.energyPeakWindow as EnergyPeakWindow)
      ? (rawRoutine.energyPeakWindow as EnergyPeakWindow)
      : defaults.routine.energyPeakWindow;

  const trainsFastedOrFed: TrainsFastedOrFed =
    typeof rawRoutine.trainsFastedOrFed === 'string' &&
    VALID_TRAINS_FED.has(rawRoutine.trainsFastedOrFed as TrainsFastedOrFed)
      ? (rawRoutine.trainsFastedOrFed as TrainsFastedOrFed)
      : defaults.routine.trainsFastedOrFed;

  const weekendStyle: WeekendStyle =
    typeof rawRoutine.weekendStyle === 'string' &&
    VALID_WEEKEND_STYLES.has(rawRoutine.weekendStyle as WeekendStyle)
      ? (rawRoutine.weekendStyle as WeekendStyle)
      : defaults.routine.weekendStyle;

  const walkingOpportunities = Array.isArray(rawRoutine.walkingOpportunities)
    ? Array.from(
        new Set(
          rawRoutine.walkingOpportunities
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim().slice(0, 80))
            .filter(Boolean),
        ),
      ).slice(0, 12)
    : defaults.routine.walkingOpportunities;

  const biggestObstacles = Array.isArray(rawRoutine.biggestObstacles)
    ? Array.from(
        new Set(
          rawRoutine.biggestObstacles
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim().slice(0, 100))
            .filter(Boolean),
        ),
      ).slice(0, 12)
    : defaults.routine.biggestObstacles;

  const interviewAnswers: DeepInterviewAnswer[] = Array.isArray(obj.interviewAnswers)
    ? obj.interviewAnswers
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object' && !Array.isArray(a)))
        .map((a) => ({
          stage: typeof a.stage === 'string' ? a.stage.trim().slice(0, 80) : '',
          questionId: typeof a.questionId === 'string' ? a.questionId.trim().slice(0, 80) : '',
          question: typeof a.question === 'string' ? a.question.trim().slice(0, 260) : '',
          answer: typeof a.answer === 'string' ? a.answer.trim().slice(0, 800) : '',
        }))
        .filter((a) => Boolean(a.questionId && a.answer))
        .slice(0, 40)
    : [];

  const interviewCompletedAt =
    typeof obj.interviewCompletedAt === 'string' && obj.interviewCompletedAt.trim()
      ? obj.interviewCompletedAt.trim().slice(0, 40)
      : undefined;

  const aiMasterBlueprintSummaryBg =
    typeof obj.aiMasterBlueprintSummaryBg === 'string' && obj.aiMasterBlueprintSummaryBg.trim()
      ? obj.aiMasterBlueprintSummaryBg.trim().slice(0, 5000)
      : undefined;

  return {
    goals: {
      primaryFocus,
      dailyStepsTarget,
      minStepsFloor,
      workoutsPerWeekTarget,
      preferredWorkoutDays,
      workoutDurationMinutes,
      gymCommuteOneWayMinutes,
      targetSleepHours,
      ...(targetWeightKg !== undefined ? { targetWeightKg } : {}),
      ...(targetBodyFatPercent !== undefined ? { targetBodyFatPercent } : {}),
      ...(targetSkeletalMuscleKg !== undefined ? { targetSkeletalMuscleKg } : {}),
      ...(targetDeadlineDate ? { targetDeadlineDate } : {}),
      customGoalStatements,
    },
    routine: {
      weekdayWakeTime: sanitizeHmString(rawRoutine.weekdayWakeTime, defaults.routine.weekdayWakeTime),
      weekdayBedTime: sanitizeHmString(rawRoutine.weekdayBedTime, defaults.routine.weekdayBedTime),
      weekendWakeTime: sanitizeHmString(rawRoutine.weekendWakeTime, defaults.routine.weekendWakeTime),
      weekendBedTime: sanitizeHmString(rawRoutine.weekendBedTime, defaults.routine.weekendBedTime),
      workOrStudyBlocks,
      ...(typeof rawRoutine.fixedObligationsNote === 'string' && rawRoutine.fixedObligationsNote.trim()
        ? { fixedObligationsNote: rawRoutine.fixedObligationsNote.trim().slice(0, 400) }
        : {}),
      preferredGymWindow,
      ...(typeof rawRoutine.gymAvoidCrowdHours === 'string' && rawRoutine.gymAvoidCrowdHours.trim()
        ? { gymAvoidCrowdHours: rawRoutine.gymAvoidCrowdHours.trim().slice(0, 60) }
        : {}),
      energyPeakWindow,
      ...(typeof rawRoutine.energyCrashTime === 'string' && rawRoutine.energyCrashTime.trim()
        ? { energyCrashTime: sanitizeHmString(rawRoutine.energyCrashTime, '14:30') }
        : {}),
      mealsPerDay: clampNumber(rawRoutine.mealsPerDay, 1, 7, defaults.routine.mealsPerDay),
      firstMealTime: sanitizeHmString(rawRoutine.firstMealTime, defaults.routine.firstMealTime),
      lastMealTime: sanitizeHmString(rawRoutine.lastMealTime, defaults.routine.lastMealTime),
      trainsFastedOrFed,
      ...(typeof rawRoutine.caffeineHabitNote === 'string' && rawRoutine.caffeineHabitNote.trim()
        ? { caffeineHabitNote: rawRoutine.caffeineHabitNote.trim().slice(0, 200) }
        : {}),
      walkingOpportunities,
      biggestObstacles,
      weekendStyle,
    },
    ...(interviewCompletedAt ? { interviewCompletedAt } : {}),
    interviewAnswers,
    ...(aiMasterBlueprintSummaryBg ? { aiMasterBlueprintSummaryBg } : {}),
  };
}

export function sanitizeDailyScheduleBlocks(raw: unknown): DailyScheduleBlock[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const cleaned: DailyScheduleBlock[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const id =
      typeof o.id === 'string' && o.id.trim()
        ? o.id.trim().slice(0, 80)
        : `blk_${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const title = typeof o.title === 'string' ? o.title.trim().slice(0, 140) : '';
    if (!title) continue;
    const category: DailyScheduleBlockCategory =
      typeof o.category === 'string' &&
      VALID_BLOCK_CATEGORIES.has(o.category as DailyScheduleBlockCategory)
        ? (o.category as DailyScheduleBlockCategory)
        : 'morning';
    const startTime = sanitizeHmString(o.startTime, '08:00');
    const endTime = sanitizeHmString(o.endTime, '08:30');
    const details = typeof o.details === 'string' ? o.details.trim().slice(0, 500) : '';
    const stepsEst = sanitizeOptionalNumber(o.stepsEst, 0, 30000, 0);
    const targetModuleId =
      typeof o.targetModuleId === 'string' && o.targetModuleId.trim()
        ? o.targetModuleId.trim().slice(0, 80)
        : undefined;
    cleaned.push({
      id,
      startTime,
      endTime,
      title,
      category,
      details,
      ...(stepsEst !== undefined && stepsEst > 0 ? { stepsEst } : {}),
      ...(targetModuleId ? { targetModuleId } : {}),
    });
    if (cleaned.length >= 20) break;
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeDailyExecutionState(raw: unknown): DailyExecutionState | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const date =
    typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date.trim())
      ? obj.date.trim()
      : '';
  if (!date) return undefined;

  const dayType: DailyExecutionDayType =
    typeof obj.dayType === 'string' && VALID_DAY_TYPES.has(obj.dayType as DailyExecutionDayType)
      ? (obj.dayType as DailyExecutionDayType)
      : 'auto';

  const completedBlockIds = Array.isArray(obj.completedBlockIds)
    ? Array.from(
        new Set(
          obj.completedBlockIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim().slice(0, 80)),
        ),
      ).slice(0, 40)
    : [];

  const customAdjustmentsNote =
    typeof obj.customAdjustmentsNote === 'string' && obj.customAdjustmentsNote.trim()
      ? obj.customAdjustmentsNote.trim().slice(0, 400)
      : undefined;

  const aiAdjustedScheduleBlocks = sanitizeDailyScheduleBlocks(obj.aiAdjustedScheduleBlocks);

  return {
    date,
    dayType,
    completedBlockIds,
    ...(customAdjustmentsNote ? { customAdjustmentsNote } : {}),
    ...(aiAdjustedScheduleBlocks ? { aiAdjustedScheduleBlocks } : {}),
  };
}

/**
 * Synchronizes legacy DiaryState goal fields (`dailyStepsGoal`, `userSettings.goal`,
 * `userSettings.nutritionGoal`, `userSettings.targetWeight`) with the new detailed profile
 * WITHOUT overwriting unrelated legacy settings or existing goals slots.
 */
export function syncLegacyFieldsFromDetailedProfile(
  prevState: DiaryState,
  nextProfile: DetailedGoalsAndRoutineProfile,
): Partial<DiaryState> {
  const focus = nextProfile.goals.primaryFocus;
  const mappedTrainingGoal: 'hypertrophy' | 'maintenance' | 'fat_loss' =
    focus === 'fat_loss'
      ? 'fat_loss'
      : focus === 'hypertrophy' || focus === 'strength'
        ? 'hypertrophy'
        : 'maintenance';
  const mappedNutritionGoal: 'recomp' | 'lean_bulk' | 'cut' =
    focus === 'fat_loss'
      ? 'cut'
      : focus === 'hypertrophy'
        ? 'lean_bulk'
        : 'recomp';

  return {
    detailedGoalsProfile: nextProfile,
    dailyStepsGoal: nextProfile.goals.dailyStepsTarget,
    userSettings: {
      ...(prevState.userSettings ?? { goal: mappedTrainingGoal }),
      goal: mappedTrainingGoal,
      nutritionGoal: mappedNutritionGoal,
      ...(nextProfile.goals.targetWeightKg !== undefined
        ? { targetWeight: nextProfile.goals.targetWeightKg }
        : {}),
    },
  };
}

// ============================================================================
// Interview Answer Parsing -> Structured Profile Hydration
// ============================================================================

function extractFirstTimeMatch(text: string): string | null {
  const m = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function extractAllTimeMatches(text: string): string[] {
  const matches = Array.from(text.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g));
  return matches.map((m) => `${m[1].padStart(2, '0')}:${m[2]}`);
}

export function applyInterviewAnswersToProfile(
  baseProfile: DetailedGoalsAndRoutineProfile,
  answers: DeepInterviewAnswer[],
  completedAtIso?: string,
): DetailedGoalsAndRoutineProfile {
  const next: DetailedGoalsAndRoutineProfile = {
    goals: {
      ...baseProfile.goals,
      preferredWorkoutDays: [...baseProfile.goals.preferredWorkoutDays],
      customGoalStatements: [...baseProfile.goals.customGoalStatements],
    },
    routine: {
      ...baseProfile.routine,
      workOrStudyBlocks: baseProfile.routine.workOrStudyBlocks.map((b) => ({ ...b })),
      walkingOpportunities: [...baseProfile.routine.walkingOpportunities],
      biggestObstacles: [...baseProfile.routine.biggestObstacles],
    },
    interviewAnswers: answers.filter((a) => a.answer.trim().length > 0),
    ...(completedAtIso
      ? { interviewCompletedAt: completedAtIso }
      : baseProfile.interviewCompletedAt
        ? { interviewCompletedAt: baseProfile.interviewCompletedAt }
        : {}),
    ...(baseProfile.aiMasterBlueprintSummaryBg
      ? { aiMasterBlueprintSummaryBg: baseProfile.aiMasterBlueprintSummaryBg }
      : {}),
  };

  const byId = new Map(next.interviewAnswers.map((a) => [a.questionId, a.answer.trim()]));

  // 1. Primary focus
  const focusAns = byId.get('q_primary_focus')?.toLowerCase() ?? '';
  if (focusAns) {
    if (/(изчиств|cut|свал|мазнин|отслаб)/i.test(focusAns) && !/рекомп/i.test(focusAns)) {
      next.goals.primaryFocus = 'fat_loss';
    } else if (/(рекомп|recomp)/i.test(focusAns)) {
      next.goals.primaryFocus = 'recomp';
    } else if (/(сил|strength|тежест|1rm)/i.test(focusAns)) {
      next.goals.primaryFocus = 'strength';
    } else if (/(здрав|vitals|дълголет|longevity)/i.test(focusAns)) {
      next.goals.primaryFocus = 'health_longevity';
    } else if (/(хипертроф|мускул|маса|hypertrophy)/i.test(focusAns)) {
      next.goals.primaryFocus = 'hypertrophy';
    }
  }

  // 2. Body metrics target
  const metricsAns = byId.get('q_body_metrics_target') ?? '';
  if (metricsAns) {
    const weightMatch = metricsAns.match(/(\d{2,3}(?:[.,]\d)?)\s*(?:кг|kg)/i);
    if (weightMatch) {
      const w = Number(weightMatch[1].replace(',', '.'));
      if (w >= 40 && w <= 180) next.goals.targetWeightKg = Math.round(w * 10) / 10;
    }
    const bfMatch = metricsAns.match(/(\d{1,2}(?:[.,]\d)?)\s*%/);
    if (bfMatch) {
      const bf = Number(bfMatch[1].replace(',', '.'));
      if (bf >= 6 && bf <= 45) next.goals.targetBodyFatPercent = Math.round(bf * 10) / 10;
    }
    const muscleMatch = metricsAns.match(/(\d{2}(?:[.,]\d)?)\s*(?:кг|kg)?\s*(?:скелет|мускул)/i);
    if (muscleMatch) {
      const sm = Number(muscleMatch[1].replace(',', '.'));
      if (sm >= 18 && sm <= 80) next.goals.targetSkeletalMuscleKg = Math.round(sm * 10) / 10;
    }
    const dateMatch = metricsAns.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (dateMatch) {
      next.goals.targetDeadlineDate = dateMatch[1];
    }
  }

  // 3. Steps targets
  const stepsAns = byId.get('q_steps_targets') ?? '';
  if (stepsAns) {
    const nums = Array.from(stepsAns.matchAll(/\b(\d{1,2}[\s,.]?\d{3})\b/g))
      .map((m) => Number(m[1].replace(/[\s,.]/g, '')))
      .filter((n) => Number.isFinite(n) && n >= 2000 && n <= 35000);
    if (nums.length >= 2) {
      next.goals.dailyStepsTarget = Math.max(nums[0], nums[1]);
      next.goals.minStepsFloor = Math.min(nums[0], nums[1]);
    } else if (nums.length === 1) {
      next.goals.dailyStepsTarget = nums[0];
      next.goals.minStepsFloor = Math.max(3500, Math.round((nums[0] * 0.65) / 500) * 500);
    }
  }

  // 4. Custom goal statement
  const customGoalAns = byId.get('q_custom_statements') ?? '';
  if (customGoalAns) {
    const clean = customGoalAns.slice(0, 240);
    if (!next.goals.customGoalStatements.includes(clean)) {
      next.goals.customGoalStatements = [clean, ...next.goals.customGoalStatements].slice(0, 8);
    }
  }

  // 5. Weekday sleep
  const weekdaySleepAns = byId.get('q_weekday_sleep') ?? '';
  if (weekdaySleepAns) {
    const times = extractAllTimeMatches(weekdaySleepAns);
    if (times[0]) next.routine.weekdayWakeTime = times[0];
    if (times[1]) next.routine.weekdayBedTime = times[1];
  }

  // 6. Weekend sleep & target hours
  const weekendSleepAns = byId.get('q_weekend_sleep') ?? '';
  if (weekendSleepAns) {
    const times = extractAllTimeMatches(weekendSleepAns);
    if (times[0]) next.routine.weekendWakeTime = times[0];
    if (times[1]) next.routine.weekendBedTime = times[1];
    const hrsMatch = weekendSleepAns.match(/(\d(?:[.,]\d)?)\s*(?:ч|час|h)/i);
    if (hrsMatch) {
      const h = Number(hrsMatch[1].replace(',', '.'));
      if (h >= 5.5 && h <= 10.5) next.goals.targetSleepHours = Math.round(h * 10) / 10;
    }
  }

  // 7. Energy peak
  const peakAns = byId.get('q_energy_peak')?.toLowerCase() ?? '';
  if (peakAns) {
    if (peakAns.includes('сутрин')) next.routine.energyPeakWindow = 'morning';
    else if (peakAns.includes('вечер')) next.routine.energyPeakWindow = 'evening';
    else if (peakAns.includes('следобед') || peakAns.includes('обед')) {
      next.routine.energyPeakWindow = 'afternoon';
    }
  }

  // 8. Energy crash
  const crashAns = byId.get('q_energy_crash') ?? '';
  if (crashAns) {
    const t = extractFirstTimeMatch(crashAns);
    if (t) next.routine.energyCrashTime = t;
    else if (/нямам/i.test(crashAns)) next.routine.energyCrashTime = undefined;
  }

  // 9. Work/study blocks + activity level
  const workAns = byId.get('q_work_hours') ?? '';
  const workActAns = byId.get('q_work_activity')?.toLowerCase() ?? '';
  let detectedActivity: RoutineActivityLevel =
    next.routine.workOrStudyBlocks[0]?.activityLevel ?? 'sitting';
  if (workActAns) {
    if (/(крак|активн|ходене)/i.test(workActAns)) detectedActivity = 'standing_walking';
    else if (/(смесен)/i.test(workActAns)) detectedActivity = 'mixed';
    else if (/(седнал|бюро|компютър)/i.test(workActAns)) detectedActivity = 'sitting';
  }
  if (workAns) {
    const ranges = Array.from(
      workAns.matchAll(/([01]?\d|2[0-3])[:.]([0-5]\d)\s*[-–—до]+\s*([01]?\d|2[0-3])[:.]([0-5]\d)/g),
    );
    if (ranges.length > 0) {
      next.routine.workOrStudyBlocks = ranges.slice(0, 4).map((m, idx) => ({
        label: ranges.length === 1 ? 'Работа / Учене' : idx === 0 ? 'Сутрешен работен блок' : `Работен блок ${idx + 1}`,
        start: `${m[1].padStart(2, '0')}:${m[2]}`,
        end: `${m[3].padStart(2, '0')}:${m[4]}`,
        activityLevel: detectedActivity,
      }));
    } else if (next.routine.workOrStudyBlocks.length > 0) {
      next.routine.workOrStudyBlocks = next.routine.workOrStudyBlocks.map((b) => ({
        ...b,
        activityLevel: detectedActivity,
      }));
    }
  } else if (workActAns && next.routine.workOrStudyBlocks.length > 0) {
    next.routine.workOrStudyBlocks = next.routine.workOrStudyBlocks.map((b) => ({
      ...b,
      activityLevel: detectedActivity,
    }));
  }

  // 10. Fixed obligations
  const obligAns = byId.get('q_commute_and_obligations') ?? '';
  if (obligAns) {
    next.routine.fixedObligationsNote = obligAns.slice(0, 350);
  }

  // 11. Workouts/week & preferred days
  const wpwAns = byId.get('q_workouts_per_week') ?? '';
  if (wpwAns) {
    const countMatch = wpwAns.match(/\b([1-7])\b/);
    if (countMatch) next.goals.workoutsPerWeekTarget = Number(countMatch[1]);
    const foundDays: string[] = [];
    for (const d of WEEKDAY_SHORT_LABELS) {
      if (new RegExp(`(^|[^а-яА-Я])${d}`, 'i').test(wpwAns)) {
        foundDays.push(d);
      }
    }
    if (foundDays.length > 0) {
      next.goals.preferredWorkoutDays = foundDays;
      if (!countMatch) next.goals.workoutsPerWeekTarget = foundDays.length;
    }
  }

  // 12. Gym window & avoid crowd
  const gymWinAns = byId.get('q_gym_window') ?? '';
  if (gymWinAns) {
    const lower = gymWinAns.toLowerCase();
    if (lower.includes('сутрин')) next.routine.preferredGymWindow = 'morning';
    else if (lower.includes('обед')) next.routine.preferredGymWindow = 'midday';
    else if (lower.includes('следобед')) next.routine.preferredGymWindow = 'afternoon';
    else if (lower.includes('вечер')) next.routine.preferredGymWindow = 'evening';
    else if (lower.includes('гъвкав')) next.routine.preferredGymWindow = 'flexible';

    const crowdRange = gymWinAns.match(
      /избягв[^\d]*([01]?\d|2[0-3])[:.]?([0-5]\d)?\s*[-–—]\s*([01]?\d|2[0-3])[:.]?([0-5]\d)?/i,
    );
    if (crowdRange) {
      const s = `${crowdRange[1].padStart(2, '0')}:${crowdRange[2] ?? '00'}`;
      const e = `${crowdRange[3].padStart(2, '0')}:${crowdRange[4] ?? '00'}`;
      next.routine.gymAvoidCrowdHours = `${s}-${e}`;
    }
  }

  // 13. Gym duration & commute
  const durAns = byId.get('q_gym_duration_commute') ?? '';
  if (durAns) {
    const minNums = Array.from(durAns.matchAll(/(\d{1,3})\s*(?:мин|m)/gi))
      .map((m) => Number(m[1]))
      .filter((n) => Number.isFinite(n));
    if (minNums[0] !== undefined && minNums[0] >= 20 && minNums[0] <= 180) {
      next.goals.workoutDurationMinutes = minNums[0];
    }
    if (minNums[1] !== undefined && minNums[1] >= 0 && minNums[1] <= 90) {
      next.goals.gymCommuteOneWayMinutes = minNums[1];
    }
  }

  // 14. Meals per day, first & last meal
  const mealAns = byId.get('q_meal_window') ?? '';
  if (mealAns) {
    const countM = mealAns.match(/\b([2-6])\s*(?:хран|яден|път)/i);
    if (countM) next.routine.mealsPerDay = Number(countM[1]);
    const times = extractAllTimeMatches(mealAns);
    if (times[0]) next.routine.firstMealTime = times[0];
    if (times[1]) next.routine.lastMealTime = times[1];
  }

  // 15. Fasted or fed
  const fedAns = byId.get('q_preworkout_fed')?.toLowerCase() ?? '';
  if (fedAns) {
    if (fedAns.includes('гладно')) next.routine.trainsFastedOrFed = 'fasted';
    else if (fedAns.includes('пълноцен')) next.routine.trainsFastedOrFed = 'full_meal';
    else if (fedAns.includes('лека') || fedAns.includes('закуск')) {
      next.routine.trainsFastedOrFed = 'light_snack';
    }
  }

  // 16. Caffeine
  const cafAns = byId.get('q_caffeine_habit') ?? '';
  if (cafAns) {
    next.routine.caffeineHabitNote = cafAns.slice(0, 180);
  }

  // 17. Walking opportunities
  const walkAns = byId.get('q_walking_opportunities') ?? '';
  if (walkAns) {
    const parts = walkAns
      .split(/[,;•|\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      next.routine.walkingOpportunities = Array.from(new Set(parts)).slice(0, 10);
    }
  }

  // 18. Biggest obstacles
  const obsAns = byId.get('q_biggest_obstacles') ?? '';
  if (obsAns) {
    const parts = obsAns
      .split(/[,;•|\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      next.routine.biggestObstacles = Array.from(new Set(parts)).slice(0, 10);
    }
  }

  // 19. Weekend style
  const wkndAns = byId.get('q_weekend_style')?.toLowerCase() ?? '';
  if (wkndAns) {
    if (wkndAns.includes('делник') || wkndAns.includes('строг')) {
      next.routine.weekendStyle = 'same_as_weekday';
    } else if (wkndAns.includes('почивка') || wkndAns.includes('разходк')) {
      next.routine.weekendStyle = 'active_walks_rest';
    } else if (wkndAns.includes('гъвкав')) {
      next.routine.weekendStyle = 'more_flexible_gym';
    }
  }

  return sanitizeDetailedGoalsProfile(next) ?? next;
}

// ============================================================================
// Context Formatting for AI Coach, Local Brain & Gemini Exporter
// ============================================================================

export function formatDetailedGoalsAndRoutineContextBlock(
  profile?: DetailedGoalsAndRoutineProfile,
  execution?: DailyExecutionState,
): string {
  if (!profile) return '';
  const g = profile.goals;
  const r = profile.routine;
  const lines: string[] = [
    'ПОДРОБНИ ЦЕЛИ И РЕАЛЕН ГРАФИК НА ПОТРЕБИТЕЛЯ (съобразявай се стриктно с тези часове и ограничения):',
    `- Главен фокус: ${PRIMARY_FOCUS_LABELS[g.primaryFocus]} | Тренировки: ${g.workoutsPerWeekTarget}x/седм (${g.preferredWorkoutDays.join(', ') || 'гъвкави'}) · ${g.workoutDurationMinutes} мин + ${g.gymCommuteOneWayMinutes} мин път`,
    `- Крачки: цел ${g.dailyStepsTarget.toLocaleString('bg-BG')}/ден (минимум в зает ден: ${g.minStepsFloor.toLocaleString('bg-BG')}) | Цел сън: ${g.targetSleepHours} ч`,
  ];

  const targets: string[] = [];
  if (g.targetWeightKg !== undefined) targets.push(`тегло ${g.targetWeightKg} кг`);
  if (g.targetBodyFatPercent !== undefined) targets.push(`мазнини ${g.targetBodyFatPercent}%`);
  if (g.targetSkeletalMuscleKg !== undefined) targets.push(`скелетен мускул ${g.targetSkeletalMuscleKg} кг`);
  if (g.targetDeadlineDate) targets.push(`срок ${g.targetDeadlineDate}`);
  if (targets.length > 0) {
    lines.push(`- Измерими телесни цели: ${targets.join(' | ')}`);
  }
  if (g.customGoalStatements.length > 0) {
    lines.push(`- Лични формулирани цели: ${g.customGoalStatements.join(' ; ')}`);
  }

  lines.push(
    `- Сън и ритъм: Делник ${r.weekdayWakeTime}–${r.weekdayBedTime} | Уикенд ${r.weekendWakeTime}–${r.weekendBedTime} (${WEEKEND_STYLE_LABELS[r.weekendStyle]})`,
  );
  if (r.workOrStudyBlocks.length > 0) {
    lines.push(
      `- Работа/учене: ${r.workOrStudyBlocks.map((b) => `${b.label} ${b.start}–${b.end} (${ACTIVITY_LEVEL_LABELS[b.activityLevel]})`).join(' ; ')}`,
    );
  }
  lines.push(
    `- Зала: ${GYM_WINDOW_LABELS[r.preferredGymWindow]}${r.gymAvoidCrowdHours ? ` (избягва пик ${r.gymAvoidCrowdHours})` : ''} | Пик на енергия: ${ENERGY_PEAK_LABELS[r.energyPeakWindow]}${r.energyCrashTime ? ` | Спад ~${r.energyCrashTime}` : ''}`,
  );
  lines.push(
    `- Хранене: ${r.mealsPerDay} хранения (${r.firstMealTime}–${r.lastMealTime}) | Тренира: ${TRAINS_FED_LABELS[r.trainsFastedOrFed]}${r.caffeineHabitNote ? ` | Кофеин: ${r.caffeineHabitNote}` : ''}`,
  );
  if (r.walkingOpportunities.length > 0) {
    lines.push(`- Възможности за крачки: ${r.walkingOpportunities.join(', ')}`);
  }
  if (r.biggestObstacles.length > 0) {
    lines.push(`- Главни пречки: ${r.biggestObstacles.join(', ')}`);
  }
  if (r.fixedObligationsNote) {
    lines.push(`- Твърди ангажименти: ${r.fixedObligationsNote}`);
  }
  if (profile.aiMasterBlueprintSummaryBg) {
    lines.push(
      `- Синтезирана стратегия (Master Blueprint): ${profile.aiMasterBlueprintSummaryBg.slice(0, 600)}`,
    );
  }
  if (execution) {
    lines.push(
      `- Днешно изпълнение (${execution.date}): режим ${DAY_TYPE_LABELS[execution.dayType]}, отметнати ${execution.completedBlockIds.length} блока${execution.customAdjustmentsNote ? `, корекция за днес: „${execution.customAdjustmentsNote}“` : ''}.`,
    );
  }
  return lines.join('\n');
}

export function extractRoutineBrainRules(
  profile: DetailedGoalsAndRoutineProfile,
  existingRules: LocalBrainRule[],
): LocalBrainRule[] {
  const g = profile.goals;
  const r = profile.routine;
  const candidateRules: Array<{
    text: string;
    domain: 'sport' | 'health';
    category: LocalBrainRule['category'];
  }> = [
    {
      text: `Основен фитнес фокус: ${PRIMARY_FOCUS_LABELS[g.primaryFocus]}, ${g.workoutsPerWeekTarget}x/седм (${g.preferredWorkoutDays.join(', ')}), цел ${g.dailyStepsTarget} крачки (мин. ${g.minStepsFloor}).`,
      domain: 'sport',
      category: 'training',
    },
    {
      text: `Реален график за сън и енергия: делник ${r.weekdayWakeTime}–${r.weekdayBedTime}, цел ${g.targetSleepHours}ч сън, пик на енергия ${ENERGY_PEAK_LABELS[r.energyPeakWindow]}${r.caffeineHabitNote ? `, кофеин: ${r.caffeineHabitNote}` : ''}.`,
      domain: 'health',
      category: 'biometrics',
    },
    {
      text: `Логистика за зала и хранене: предпочитан прозорец ${GYM_WINDOW_LABELS[r.preferredGymWindow]} (${g.workoutDurationMinutes} мин + ${g.gymCommuteOneWayMinutes} мин път), ${r.mealsPerDay} хранения (${r.firstMealTime}–${r.lastMealTime}), тренира ${TRAINS_FED_LABELS[r.trainsFastedOrFed]}.`,
      domain: 'sport',
      category: 'training',
    },
  ];
  if (r.biggestObstacles.length > 0) {
    candidateRules.push({
      text: `Главни пречки в графика на потребителя: ${r.biggestObstacles.join(', ')}. Предлагай конкретни буфери срещу тях.`,
      domain: 'health',
      category: 'biometrics',
    });
  }

  let working = [...existingRules];
  for (const item of candidateRules) {
    const res = upsertLocalBrainRuleUnlimited(working, {
      text: item.text,
      keywords: [],
      domain: item.domain,
      category: item.category,
      weight: 8,
      hits: 1,
      source: 'manual',
      verified: true,
    });
    working = res.nextRules;
  }
  return working;
}

// ============================================================================
// Master Blueprint Generation (0-API Local + Free-Tier Gemini Waterfall)
// ============================================================================

export function buildLocalMasterBlueprintSummaryBg(
  profile: DetailedGoalsAndRoutineProfile,
  dailyLogs: DailyBiometricLog[] = [],
  painInjuries: PainInjuryEntry[] = [],
): string {
  const g = profile.goals;
  const r = profile.routine;
  const activeInjuries = painInjuries.filter(
    (p) => p.status === 'active' || p.status === 'improving',
  );
  const latestLog = [...dailyLogs].sort((a, b) => b.date.localeCompare(a.date))[0];
  const avgStepsRecent = (() => {
    const recent = [...dailyLogs]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 7)
      .map((l) => l.steps)
      .filter((s): s is number => typeof s === 'number' && Number.isFinite(s) && s > 0);
    return recent.length > 0 ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : null;
  })();

  const stepsChunks = Math.max(2, Math.min(4, r.walkingOpportunities.length || 3));
  const perChunkSteps = Math.round(g.dailyStepsTarget / stepsChunks / 100) * 100;
  const totalGymTime = g.workoutDurationMinutes + g.gymCommuteOneWayMinutes * 2;

  const lines: string[] = [
    `1) Стратегия за целта (${PRIMARY_FOCUS_LABELS[g.primaryFocus]}):`,
    `Работиш с ${g.workoutsPerWeekTarget} тренировки седмично (${g.preferredWorkoutDays.join(', ') || 'по избор'}), като всяка сесия заема ~${totalGymTime} мин с пътя (${GYM_WINDOW_LABELS[r.preferredGymWindow]}). ${g.customGoalStatements[0] ? `Водещ ориентир: „${g.customGoalStatements[0]}“. ` : ''}${activeInjuries.length > 0 ? `Внимание за стави: пази ${activeInjuries.map((p) => PAIN_ZONE_META[p.zone]?.labelBg ?? p.zone).join(', ')} с 5–8 мин целева загрявка.` : 'Запази RIR 1–2 на основните движения без излишен junk volume.'}`,
    '',
    `2) Как стигаш ${g.dailyStepsTarget.toLocaleString('bg-BG')} крачки без да се усеща като тежест:`,
    `Раздели ги на ${stepsChunks} къси блока по ~${perChunkSteps.toLocaleString('bg-BG')} крачки (${r.walkingOpportunities.slice(0, 3).join(' → ') || 'сутрин → обяд → вечер'}). В натоварен ден пази пода от ${g.minStepsFloor.toLocaleString('bg-BG')} крачки, вместо „всичко или нищо“.${avgStepsRecent !== null ? ` Текущата ти 7-дневна средна е ${avgStepsRecent.toLocaleString('bg-BG')} крачки.` : ''}`,
    '',
    `3) Хранене, енергия и сън (${g.targetSleepHours} ч):`,
    `Дръж ${r.mealsPerDay} хранения между ${r.firstMealTime} и ${r.lastMealTime} ч (приключване поне 2–2.5 ч преди ${r.weekdayBedTime}). ${r.caffeineHabitNote ? `Кофеин правило: ${r.caffeineHabitNote}. ` : ''}${r.energyCrashTime ? `Около ${r.energyCrashTime} планирай 10–15 мин движение + вода с електролити вместо късно кафе.` : ''} При лош сън (<6 ч) или Vitals червен флаг намали обема с 30% или превключи на режим „Възстановяване“.`,
  ];

  if (r.biggestObstacles.length > 0) {
    lines.push(
      '',
      `4) Защита срещу твоите пречки (${r.biggestObstacles.slice(0, 3).join(', ')}):`,
      `Проверявай сайта за 60 секунди сутрин след ${r.weekdayWakeTime} (Vitals + план), веднъж преди/след тренировка и в 19:30–20:30 ч за крачки/протеин — така няма да оставяш дефицита за 22:00 ч.${latestLog?.sleepHours !== undefined ? ` Последен записан сън: ${latestLog.sleepHours} ч.` : ''}`,
    );
  }

  return lines.join('\n');
}

export async function generateMasterBlueprintWithAi(params: {
  profile: DetailedGoalsAndRoutineProfile;
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  painInjuries: PainInjuryEntry[];
  geminiApiKey?: string;
  aiModelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  onQuotaStateChange?: (next: ApiQuotaState) => void;
  geminiApiEnabled?: boolean;
}): Promise<{ summaryBg: string; usedGemini: boolean; modelUsed?: string }> {
  const localFallback = buildLocalMasterBlueprintSummaryBg(
    params.profile,
    params.dailyLogs,
    params.painInjuries,
  );

  const cleanKey = (params.geminiApiKey ?? '').trim();
  if (!cleanKey || params.geminiApiEnabled === false) {
    return { summaryBg: localFallback, usedGemini: false };
  }

  const contextBlock = formatDetailedGoalsAndRoutineContextBlock(params.profile);
  const interviewLines = params.profile.interviewAnswers
    .slice(0, 24)
    .map((a) => `- [${a.stage}] ${a.question} => ${a.answer}`)
    .join('\n');

  const systemInstruction = [
    'Ти си личен фитнес треньор, специалист по възстановяване и организация на ежедневието.',
    'Пиши САМО на естествен, конкретен български език — без празни клишета, без любовни/дейтинг теми.',
    'Задача: Синтезирай реалистична стратегия (Master Blueprint) в 4 кратки номерирани точки (до 1800 символа общо):',
    '1) Тренировъчен ритъм и прогрес спрямо реалния график;',
    '2) Как да удря дневните крачки (и минимума в зает ден) без напрежение;',
    '3) Хранене, кофеин и защита на съня и Vitals;',
    '4) Конкретна контра-мярка срещу най-големите пречки на потребителя.',
  ].join('\n');

  const userPrompt = [
    contextBlock,
    interviewLines ? `\nОТГОВОРИ ОТ ДЪЛБОКОТО ИНТЕРВЮ:\n${interviewLines}` : '',
    '\nСъздай практичната стратегия (Master Blueprint) на български.',
  ].join('\n');

  try {
    const res = await callGeminiWaterfallText({
      apiKey: cleanKey,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      modelSelection: params.aiModelSelection,
      apiQuotaState: params.apiQuotaState,
      onQuotaStateChange: params.onQuotaStateChange,
      generationConfig: { temperature: 0.45, maxOutputTokens: 900 },
    });
    return {
      summaryBg: res.text.trim() || localFallback,
      usedGemini: true,
      modelUsed: res.modelName,
    };
  } catch {
    return { summaryBg: localFallback, usedGemini: false };
  }
}

// ============================================================================
// Custom Adjustment Time Range Parser (e.g. "Днес съм на среща 14-16ч")
// ============================================================================

export interface ParsedBusyWindow {
  startMin: number;
  endMin: number;
  label: string;
}

export function parseBusyRangesFromNote(note?: string): ParsedBusyWindow[] {
  if (!note || !note.trim()) return [];
  const results: ParsedBusyWindow[] = [];
  const regex =
    /\b([01]?\d|2[0-3])(?:[:.]([0-5]\d))?\s*(?:-|–|—|до)\s*([01]?\d|2[0-3])(?:[:.]([0-5]\d))?\s*(?:ч|h)?\b/gi;
  for (const match of note.matchAll(regex)) {
    const sh = Number(match[1]);
    const sm = match[2] ? Number(match[2]) : 0;
    const eh = Number(match[3]);
    const em = match[4] ? Number(match[4]) : 0;
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (endMin > startMin && endMin - startMin <= 600) {
      results.push({
        startMin,
        endMin,
        label: note.trim().slice(0, 70),
      });
    }
  }
  return results;
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

// ============================================================================
// Deterministic Daily Execution Schedule Generator (0 API)
// ============================================================================

export interface DailyScheduleGenerationParams {
  profile: DetailedGoalsAndRoutineProfile;
  execution?: DailyExecutionState;
  todayKey: string;
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  illnessEpisodes?: IllnessEpisode[];
  painInjuries?: PainInjuryEntry[];
  nowMinutes?: number;
}

export interface DailySchedulePlanSummary {
  effectiveDayType: 'weekday' | 'weekend' | 'busy_day' | 'recovery_day';
  isWorkoutDay: boolean;
  vitalsDowngradedWorkout: boolean;
  vitalsStatusLabelBg: string;
  vitalsTone: 'green' | 'amber' | 'red';
  targetStepsToday: number;
  loggedStepsToday: number;
  remainingStepsToday: number;
  plannedStepsTotal: number;
  blocks: DailyScheduleBlock[];
  activeBlockId: string | null;
}

export function generateDeterministicDailySchedule(
  params: DailyScheduleGenerationParams,
): DailySchedulePlanSummary {
  const {
    profile,
    execution,
    todayKey,
    dailyLogs,
    hevyWorkouts,
    illnessEpisodes = [],
    painInjuries = [],
  } = params;
  const nowMinutes = params.nowMinutes ?? getCurrentLocalMinutes();
  const g = profile.goals;
  const r = profile.routine;

  const isWeekend = isWeekendDateIso(todayKey);
  const weekdayShort = getWeekdayShortBg(todayKey);

  // Inspect live Vitals / illness / sleep readiness
  const baselines = computeVitalsBaselines(dailyLogs, hevyWorkouts, todayKey);
  const latestVitals = extractLatestVitalsSnapshot(dailyLogs, todayKey);
  const activeIllness = illnessEpisodes.find(
    (ep) => ep.status === 'active' || ep.status === 'recovering',
  );
  const todayLog = dailyLogs.find((l) => l.date === todayKey);
  const todayWorkouts = hevyWorkouts.filter((w) => w.date === todayKey);
  const activeInjuries = painInjuries.filter(
    (p) => p.status === 'active' || p.status === 'improving',
  );

  const highTemp =
    latestVitals.bodyTempC !== undefined && latestVitals.bodyTempC >= 37.4;
  const severeVitalsAlert =
    Boolean(activeIllness && activeIllness.status === 'active') ||
    highTemp ||
    (baselines.rhrDeltaBpm !== null && baselines.rhrDeltaBpm >= 6 && baselines.hrvDropPercent !== null && baselines.hrvDropPercent >= 18);
  const moderateFatigueAlert =
    !severeVitalsAlert &&
    ((todayLog?.sleepHours !== undefined && todayLog.sleepHours < 6.0) ||
      (baselines.hrvDropPercent !== null && baselines.hrvDropPercent >= 15) ||
      (baselines.rhrDeltaBpm !== null && baselines.rhrDeltaBpm >= 4) ||
      Boolean(activeIllness && activeIllness.status === 'recovering'));

  let effectiveDayType: 'weekday' | 'weekend' | 'busy_day' | 'recovery_day';
  const requestedDayType = execution?.dayType ?? 'auto';
  if (requestedDayType === 'auto') {
    if (severeVitalsAlert) {
      effectiveDayType = 'recovery_day';
    } else {
      effectiveDayType = isWeekend ? 'weekend' : 'weekday';
    }
  } else {
    effectiveDayType = requestedDayType;
  }

  const vitalsTone: 'green' | 'amber' | 'red' = severeVitalsAlert
    ? 'red'
    : moderateFatigueAlert
      ? 'amber'
      : 'green';
  const vitalsStatusLabelBg = severeVitalsAlert
    ? activeIllness
      ? 'Активно възстановяване / боледуване — залата е заменена с покой и лека хидратация'
      : 'Червен Vitals сигнал (темп./пулс/HRV) — препоръчва се почивка и ранен сън'
    : moderateFatigueAlert
      ? 'Умерена умора по Vitals/сън — тренирай с 20–30% по-нисък обем (RIR 2–3)'
      : 'Зелена Vitals готовност — пълен работен и тренировъчен капацитет';

  const wakeMin = parseHmToMinutes(
    effectiveDayType === 'weekend' ? r.weekendWakeTime : r.weekdayWakeTime,
    effectiveDayType === 'weekend' ? 540 : 450,
  );
  let bedMin = parseHmToMinutes(
    effectiveDayType === 'weekend' ? r.weekendBedTime : r.weekdayBedTime,
    effectiveDayType === 'weekend' ? 30 : 1410,
  );
  if (bedMin <= wakeMin) bedMin += 1440; // past midnight

  const preferredWorkoutDay =
    g.preferredWorkoutDays.length > 0
      ? g.preferredWorkoutDays.includes(weekdayShort)
      : !isWeekend || r.weekendStyle !== 'active_walks_rest';

  const vitalsDowngradedWorkout =
    preferredWorkoutDay && (severeVitalsAlert || effectiveDayType === 'recovery_day');

  const isWorkoutDay =
    effectiveDayType !== 'recovery_day' &&
    !severeVitalsAlert &&
    !(effectiveDayType === 'weekend' && r.weekendStyle === 'active_walks_rest') &&
    (preferredWorkoutDay || todayWorkouts.length > 0);

  const targetStepsToday =
    effectiveDayType === 'busy_day' || effectiveDayType === 'recovery_day' || severeVitalsAlert
      ? g.minStepsFloor
      : g.dailyStepsTarget;

  const loggedStepsToday = typeof todayLog?.steps === 'number' && Number.isFinite(todayLog.steps)
    ? Math.max(0, Math.round(todayLog.steps))
    : 0;
  const remainingStepsToday = Math.max(0, targetStepsToday - loggedStepsToday);

  // If user already has AI-adjusted blocks for today and hasn't reset them, use them
  if (
    execution?.date === todayKey &&
    Array.isArray(execution.aiAdjustedScheduleBlocks) &&
    execution.aiAdjustedScheduleBlocks.length > 0
  ) {
    const blocks = execution.aiAdjustedScheduleBlocks;
    const plannedStepsTotal = blocks.reduce((acc, b) => acc + (b.stepsEst ?? 0), 0);
    const activeBlock = blocks.find((b) => {
      const s = parseHmToMinutes(b.startTime, 0);
      let e = parseHmToMinutes(b.endTime, s + 30);
      if (e <= s) e += 1440;
      const nm = nowMinutes < wakeMin - 120 ? nowMinutes + 1440 : nowMinutes;
      return nm >= s && nm < e;
    });
    return {
      effectiveDayType,
      isWorkoutDay,
      vitalsDowngradedWorkout,
      vitalsStatusLabelBg,
      vitalsTone,
      targetStepsToday,
      loggedStepsToday,
      remainingStepsToday,
      plannedStepsTotal,
      blocks,
      activeBlockId: activeBlock?.id ?? null,
    };
  }

  // Parse custom busy windows from today's note
  const customBusyWindows = parseBusyRangesFromNote(execution?.customAdjustmentsNote);

  interface RawBlock {
    id: string;
    startMin: number;
    endMin: number;
    title: string;
    category: DailyScheduleBlockCategory;
    details: string;
    stepsEst?: number;
    targetModuleId?: string;
  }

  const rawBlocks: RawBlock[] = [];
  const busyIntervals: Array<{ start: number; end: number }> = [];

  // 1. Morning wake + hydration + Vitals check-in
  const morningEnd = wakeMin + 25;
  rawBlocks.push({
    id: 'morning-vitals-start',
    startMin: wakeMin,
    endMin: morningEnd,
    title: 'Сутрешен старт, вода и Vitals чекин (2 мин)',
    category: 'morning',
    details:
      '500 мл вода с щипка сол/електролити, дневна светлина 5–10 мин и запис на сън, RHR, HRV и тегло в сайта.',
    targetModuleId: 'checkin-body-sleep',
  });

  // 2. Work / Study blocks (weekday & busy_day), trimmed around customBusyWindows so there are no duplicate overlapping rows
  if (effectiveDayType === 'weekday' || effectiveDayType === 'busy_day') {
    for (let i = 0; i < r.workOrStudyBlocks.length; i += 1) {
      const wb = r.workOrStudyBlocks[i];
      const ws = parseHmToMinutes(wb.start, 540);
      const we = parseHmToMinutes(wb.end, 780);
      if (we <= ws) continue;
      busyIntervals.push({ start: ws, end: we });

      // Subtract any custom busy windows from this work block
      let segments: Array<{ start: number; end: number }> = [{ start: ws, end: we }];
      for (const cw of customBusyWindows) {
        const nextSegments: Array<{ start: number; end: number }> = [];
        for (const seg of segments) {
          if (!rangesOverlap(seg.start, seg.end, cw.startMin, cw.endMin)) {
            nextSegments.push(seg);
          } else {
            if (cw.startMin - seg.start >= 25) {
              nextSegments.push({ start: seg.start, end: cw.startMin });
            }
            if (seg.end - cw.endMin >= 25) {
              nextSegments.push({ start: cw.endMin, end: seg.end });
            }
          }
        }
        segments = nextSegments;
      }

      const microWalkNote =
        wb.activityLevel === 'sitting'
          ? 'Ставай по 3–4 мин на всеки 60–90 мин за раздвижване и ~400 крачки.'
          : wb.activityLevel === 'mixed'
            ? 'Поддържай равномерен ритъм и хидратация (1 чаша вода на час).'
            : 'Активен блок на крак — трупаш естествени крачки, добави електролити.';

      segments.forEach((seg, segIdx) => {
        const workSteps =
          wb.activityLevel === 'standing_walking'
            ? Math.round(((seg.end - seg.start) / 60) * 900)
            : wb.activityLevel === 'mixed'
              ? Math.round(((seg.end - seg.start) / 60) * 450)
              : Math.round(((seg.end - seg.start) / 60) * 200);
        rawBlocks.push({
          id: segIdx === 0 ? `work-block-${i + 1}` : `work-block-${i + 1}-${segIdx + 1}`,
          startMin: seg.start,
          endMin: seg.end,
          title: wb.label,
          category: 'work_focus',
          details: `${ACTIVITY_LEVEL_LABELS[wb.activityLevel]}. ${microWalkNote}`,
          stepsEst: workSteps > 0 ? workSteps : undefined,
        });
      });
    }
  }

  // Add custom busy windows as explicit protected blocks
  customBusyWindows.forEach((cw, idx) => {
    busyIntervals.push({ start: cw.startMin, end: cw.endMin });
    rawBlocks.push({
      id: `custom-busy-${idx + 1}`,
      startMin: cw.startMin,
      endMin: cw.endMin,
      title: `Личен ангажимент (${formatMinutesToHm(cw.startMin)}–${formatMinutesToHm(cw.endMin)})`,
      category: 'work_focus',
      details: `Фиксиран ангажимент от бележката за днес: „${cw.label}“. Тренировката и крачките са съобразени около него.`,
    });
  });

  // 3. First meal & Lunch / Nutrition anchors
  let firstMealMin = Math.max(morningEnd + 5, parseHmToMinutes(r.firstMealTime, wakeMin + 60));
  const earliestWorkStart =
    effectiveDayType === 'weekday' || effectiveDayType === 'busy_day'
      ? Math.min(...(r.workOrStudyBlocks.map((b) => parseHmToMinutes(b.start, 540)) || [540]))
      : Infinity;
  // Avoid exact collision with work start (e.g. both at 09:00) if there is room 30 min earlier
  if (firstMealMin === earliestWorkStart && earliestWorkStart - morningEnd >= 35) {
    firstMealMin = earliestWorkStart - 30;
  }
  const lastMealMin = parseHmToMinutes(r.lastMealTime, Math.min(bedMin - 150, 1230));

  rawBlocks.push({
    id: 'nutrition-first-meal',
    startMin: firstMealMin,
    endMin: firstMealMin + 25,
    title: 'Първо хранене (висок протеин)',
    category: 'nutrition',
    details: `Прицели се в 35–45 г протеин за стабилна ситост и енергия.${r.caffeineHabitNote ? ` Кофеин: ${r.caffeineHabitNote}.` : ''}`,
    targetModuleId: 'checkin-nutrition-steps',
  });

  // Midday lunch + walk break
  const lunchStart = Math.max(firstMealMin + 180, 750); // >= 12:30
  const hasMiddayWalk = r.walkingOpportunities.some((w) => /обед|работа/i.test(w)) || r.walkingOpportunities.length === 0;
  const middayWalkSteps = Math.round(
    (effectiveDayType === 'busy_day' ? 1600 : 2400) * (hasMiddayWalk ? 1 : 0.7),
  );
  rawBlocks.push({
    id: 'midday-lunch-walk',
    startMin: lunchStart,
    endMin: lunchStart + (effectiveDayType === 'busy_day' ? 30 : 45),
    title: 'Обяд + кратка разходка след хранене',
    category: 'walk_steps',
    details: `Балансиран обяд (протеин + бавни въглехидрати) и 15–20 мин ходене на въздух за стабилна кръвна захар${r.energyCrashTime ? ` и защита преди спада в ${r.energyCrashTime}` : ''}.`,
    stepsEst: middayWalkSteps,
    targetModuleId: 'checkin-nutrition-steps',
  });

  // 4. Workout OR Recovery Walk block
  const effectiveDuration =
    effectiveDayType === 'busy_day'
      ? Math.max(35, Math.min(45, g.workoutDurationMinutes))
      : moderateFatigueAlert
        ? Math.max(40, Math.round(g.workoutDurationMinutes * 0.8))
        : g.workoutDurationMinutes;
  const totalGymBlockMin = effectiveDuration + g.gymCommuteOneWayMinutes * 2;

  const preferredStartByWindow: Record<PreferredGymWindow, number> = {
    morning: Math.max(morningEnd + 15, wakeMin + 45),
    midday: 750,
    afternoon: 960, // 16:00
    evening: 1095, // 18:15
    flexible: r.energyPeakWindow === 'morning' ? wakeMin + 60 : r.energyPeakWindow === 'afternoon' ? 990 : 1080,
  };

  let gymStartMin =
    effectiveDayType === 'weekend' && r.weekendStyle === 'more_flexible_gym'
      ? Math.max(wakeMin + 90, 630) // ~10:30 on flexible weekend
      : preferredStartByWindow[r.preferredGymWindow];

  // Try to avoid overlapping with busy intervals (work + custom busy note)
  const findFreeSlot = (desiredStart: number, duration: number): number => {
    const candidates = [
      desiredStart,
      desiredStart + 30,
      desiredStart + 60,
      desiredStart - 60,
      1110, // 18:30
      1050, // 17:30
      wakeMin + 40,
      1140, // 19:00
    ];
    for (const c of candidates) {
      if (c < wakeMin + 20 || c + duration > bedMin - 90) continue;
      const clashes = busyIntervals.some((bi) => rangesOverlap(c, c + duration, bi.start, bi.end));
      if (!clashes) return c;
    }
    return Math.min(Math.max(desiredStart, wakeMin + 30), bedMin - duration - 90);
  };

  if (isWorkoutDay) {
    gymStartMin = findFreeSlot(gymStartMin, totalGymBlockMin);
    const injuryNote =
      activeInjuries.length > 0
        ? ` Задължителна 6-мин загрявка за: ${activeInjuries.map((p) => PAIN_ZONE_META[p.zone]?.labelBg ?? p.zone).join(', ')}.`
        : '';
    const fatigueNote = moderateFatigueAlert
      ? ' Днешните Vitals показват умора — свали обема с ~25% и спри 2 повторения преди отказ.'
      : '';
    const fedNote =
      r.trainsFastedOrFed === 'fasted'
        ? 'На гладно + електролити.'
        : r.trainsFastedOrFed === 'light_snack'
          ? 'Лека закуска 45–60 мин по-рано.'
          : 'След пълноценно хранене 90 мин по-рано.';
    const crowdNote = r.gymAvoidCrowdHours
      ? ` Пикови часове за избягване: ${r.gymAvoidCrowdHours}.`
      : '';
    const gymWalkSteps = g.gymCommuteOneWayMinutes > 0 ? Math.min(2200, g.gymCommuteOneWayMinutes * 90) : 600;

    rawBlocks.push({
      id: 'main-workout-session',
      startMin: gymStartMin,
      endMin: gymStartMin + totalGymBlockMin,
      title:
        todayWorkouts.length > 0
          ? `Тренировка (записана в Hevy: ${todayWorkouts[0].title})`
          : effectiveDayType === 'busy_day'
            ? `Експресна тренировка (${effectiveDuration} мин)`
            : `Основна тренировка (${effectiveDuration} мин + път)`,
      category: 'workout',
      details: `${fedNote}${crowdNote}${fatigueNote}${injuryNote} Отвори „Какво да тренирам днес“ преди старта и запиши сериите в Hevy.`,
      stepsEst: gymWalkSteps,
      targetModuleId: 'hevy-today-lift',
    });
  } else {
    const recoveryWalkStart = findFreeSlot(
      effectiveDayType === 'weekend' ? Math.max(wakeMin + 90, 660) : 1080,
      40,
    );
    rawBlocks.push({
      id: 'recovery-active-walk',
      startMin: recoveryWalkStart,
      endMin: recoveryWalkStart + 40,
      title: severeVitalsAlert
        ? 'Лека възстановителна разходка или покой (Vitals защита)'
        : 'Активна разходка и мобилност (ден без зала)',
      category: 'walk_steps',
      details: severeVitalsAlert
        ? 'Залата е отменена за защита на имунитета и нервната система. Ако имаш температура >37.4°C — пълна почивка и течности.'
        : '35–40 мин умерено ходене на открито + 5 мин разтягане за кръвообращение и възстановяване.',
      stepsEst: severeVitalsAlert ? 1800 : 3800,
      targetModuleId: severeVitalsAlert ? 'vitals-illness-triage' : 'checkin-nutrition-steps',
    });
  }

  // 5. Morning walk (if room before work & user likes morning walks)
  const firstWorkStart =
    effectiveDayType === 'weekday' || effectiveDayType === 'busy_day'
      ? Math.min(...(r.workOrStudyBlocks.map((b) => parseHmToMinutes(b.start, 540)) || [540]))
      : wakeMin + 120;
  const likesMorningWalk = r.walkingOpportunities.some((w) => /сутреш/i.test(w));
  if (likesMorningWalk && firstWorkStart - morningEnd >= 25) {
    const mwDur = Math.min(25, firstWorkStart - morningEnd - 5);
    rawBlocks.push({
      id: 'morning-walk-steps',
      startMin: morningEnd + 5,
      endMin: morningEnd + 5 + mwDur,
      title: 'Сутрешна разходка за циркаден старт',
      category: 'walk_steps',
      details: `${mwDur} мин на естествена светлина — залагаш сутрешен буфер крачки и настройваш биологичния часовник.`,
      stepsEst: Math.round((mwDur / 20) * 2100),
      targetModuleId: 'checkin-nutrition-steps',
    });
  }

  // 6. Dinner / Last meal
  const dinnerStart = Math.max(lastMealMin - 30, 1140); // ~19:00-20:30
  rawBlocks.push({
    id: 'nutrition-dinner',
    startMin: dinnerStart,
    endMin: dinnerStart + 35,
    title: `Последно хранене (до ${r.lastMealTime})`,
    category: 'nutrition',
    details: 'Затвори дневния протеин и макроси поне 2–2.5 часа преди сън, за да падне нощният пулс (RHR) по-бързо.',
    targetModuleId: 'checkin-nutrition-steps',
  });

  // 7. Evening steps top-up walk if still needed to reach targetStepsToday
  const alreadyPlannedSteps = rawBlocks.reduce((acc, b) => acc + (b.stepsEst ?? 0), 0);
  const stepsGap = Math.max(0, targetStepsToday - alreadyPlannedSteps);
  if (stepsGap >= 800 && !severeVitalsAlert) {
    const minsNeeded = Math.max(15, Math.min(40, Math.round((stepsGap / 105) / 5) * 5));
    const eveningWalkStart = Math.min(bedMin - 95, dinnerStart + 40);
    rawBlocks.push({
      id: 'evening-steps-topup',
      startMin: eveningWalkStart,
      endMin: eveningWalkStart + minsNeeded,
      title: `Вечерна разходка за затваряне на крачките (~${stepsGap.toLocaleString('bg-BG')})`,
      category: 'walk_steps',
      details: `Спокойно ходене ${minsNeeded} мин след вечеря за храносмилане и достигане на целта от ${targetStepsToday.toLocaleString('bg-BG')} крачки.`,
      stepsEst: stepsGap,
      targetModuleId: 'checkin-nutrition-steps',
    });
  }

  // 8. Evening site wrap-up & Sleep Wind-down
  const checkinStart = Math.min(bedMin - 65, Math.max(dinnerStart + 65, 1260));
  rawBlocks.push({
    id: 'evening-site-checkin',
    startMin: checkinStart,
    endMin: checkinStart + 15,
    title: 'Вечерен запис в сайта (2 мин)',
    category: 'site_checkin',
    details: 'Запиши финалните крачки, калории, протеин, навици и 1 изречение бележка. Провери плана за утре.',
    targetModuleId: 'checkin-habits',
  });

  const windDownStart = bedMin - 45;
  rawBlocks.push({
    id: 'sleep-wind-down',
    startMin: windDownStart,
    endMin: bedMin,
    title: `Подготовка за сън → лягане в ${formatMinutesToHm(bedMin)} (цел ${g.targetSleepHours}ч)`,
    category: 'recovery_sleep',
    details: 'Приглуши светлините, спри екраните и работните мисли, проветри спалнята (18–19°C).',
    targetModuleId: 'checkin-body-sleep',
  });

  // Sort chronologically
  rawBlocks.sort((a, b) => a.startMin - b.startMin);

  const blocks: DailyScheduleBlock[] = rawBlocks.map((b) => ({
    id: b.id,
    startTime: formatMinutesToHm(b.startMin),
    endTime: formatMinutesToHm(b.endMin),
    title: b.title,
    category: b.category,
    details: b.details,
    ...(b.stepsEst && b.stepsEst > 0 ? { stepsEst: b.stepsEst } : {}),
    ...(b.targetModuleId ? { targetModuleId: b.targetModuleId } : {}),
  }));

  const plannedStepsTotal = blocks.reduce((acc, b) => acc + (b.stepsEst ?? 0), 0);
  const adjustedNow = nowMinutes < wakeMin - 120 ? nowMinutes + 1440 : nowMinutes;
  const activeRaw = rawBlocks.find((b) => adjustedNow >= b.startMin && adjustedNow < b.endMin);

  return {
    effectiveDayType,
    isWorkoutDay,
    vitalsDowngradedWorkout,
    vitalsStatusLabelBg,
    vitalsTone,
    targetStepsToday,
    loggedStepsToday,
    remainingStepsToday,
    plannedStepsTotal,
    blocks,
    activeBlockId: activeRaw?.id ?? null,
  };
}

// ============================================================================
// Optional Free-Tier Gemini Schedule Re-Optimizer (NO google_search)
// ============================================================================

export async function optimizeDailyScheduleWithAi(params: {
  profile: DetailedGoalsAndRoutineProfile;
  execution: DailyExecutionState;
  baselinePlan: DailySchedulePlanSummary;
  todayKey: string;
  geminiApiKey?: string;
  aiModelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  onQuotaStateChange?: (next: ApiQuotaState) => void;
  geminiApiEnabled?: boolean;
}): Promise<{ blocks: DailyScheduleBlock[]; usedGemini: boolean; modelUsed?: string }> {
  const cleanKey = (params.geminiApiKey ?? '').trim();
  if (!cleanKey || params.geminiApiEnabled === false) {
    return { blocks: params.baselinePlan.blocks, usedGemini: false };
  }

  const systemInstruction = [
    'Ти си личен фитнес и здравен планировчик.',
    'Върни САМО валиден JSON масив от часови блокове за днешния ден (без markdown обвивка, без обяснения извън JSON).',
    'Всеки елемент има полета: id (string), startTime ("HH:MM"), endTime ("HH:MM"), title (string на български), category ("morning"|"work_focus"|"walk_steps"|"workout"|"nutrition"|"recovery_sleep"|"site_checkin"), details (string на български, 1-2 изречения), stepsEst (number, опционално), targetModuleId (string, опционално измежду "checkin-body-sleep", "checkin-nutrition-steps", "checkin-habits", "hevy-today-lift", "vitals-illness-triage").',
    'Задължително съобрази Vitals статуса, свободните часове, личната бележка за корекции днес и целта за крачки.',
  ].join('\n');

  const userPrompt = [
    `Дата: ${params.todayKey} | Режим: ${DAY_TYPE_LABELS[params.execution.dayType]}`,
    `Vitals статус: ${params.baselinePlan.vitalsStatusLabelBg}`,
    `Цел крачки днес: ${params.baselinePlan.targetStepsToday} (вече записани: ${params.baselinePlan.loggedStepsToday})`,
    params.execution.customAdjustmentsNote
      ? `СПЕЦИАЛНА КОРЕКЦИЯ ЗА ДНЕС: ${params.execution.customAdjustmentsNote}`
      : 'Няма специални корекции за днес.',
    '',
    formatDetailedGoalsAndRoutineContextBlock(params.profile, params.execution),
    '',
    `Базов график за референция (${params.baselinePlan.blocks.length} блока):`,
    JSON.stringify(params.baselinePlan.blocks),
  ].join('\n');

  try {
    const res = await callGeminiWaterfallText({
      apiKey: cleanKey,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      modelSelection: params.aiModelSelection,
      apiQuotaState: params.apiQuotaState,
      onQuotaStateChange: params.onQuotaStateChange,
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 1600,
        responseMimeType: 'application/json',
      },
    });
    const cleaned = res.text
      .trim()
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as unknown;
    const blocks = sanitizeDailyScheduleBlocks(parsed);
    if (blocks && blocks.length >= 4) {
      return { blocks, usedGemini: true, modelUsed: res.modelName };
    }
    return { blocks: params.baselinePlan.blocks, usedGemini: false };
  } catch {
    return { blocks: params.baselinePlan.blocks, usedGemini: false };
  }
}

// ============================================================================
// Module 3 Engine: „⏱️ Кога да влизам в сайта & Какво да гледам/записвам“
// Live "СЕГА" indicator + Auto-Checkoff from database.json + 1-Click Teleport
// ============================================================================

export interface SiteUsageActionLink {
  label: string;
  moduleId: string;
}

export interface SiteUsageTouchpoint {
  id: string;
  windowLabel: string;
  startMin: number;
  endMin: number;
  title: string;
  durationEstimateBg: string;
  whatToLookAtBg: string;
  whatToLogBg: string;
  isNow: boolean;
  timeStatus: 'now' | 'upcoming' | 'past';
  autoDone: boolean;
  autoStatusTextBg: string;
  actions: SiteUsageActionLink[];
}

export interface SiteUsageGuideSummary {
  nowHm: string;
  completedCount: number;
  totalCount: number;
  activeTouchpointId: string | null;
  touchpoints: SiteUsageTouchpoint[];
}

export function computeSiteUsageTouchpoints(params: {
  profile: DetailedGoalsAndRoutineProfile;
  execution?: DailyExecutionState;
  todayKey: string;
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  intradayHealthCheckins?: IntradayHealthCheckin[];
  illnessEpisodes?: IllnessEpisode[];
  autoProteinConfig?: AutoProteinConfig;
  nowMinutes?: number;
}): SiteUsageGuideSummary {
  const {
    profile,
    execution,
    todayKey,
    dailyLogs,
    hevyWorkouts,
    intradayHealthCheckins = [],
    illnessEpisodes = [],
    autoProteinConfig,
  } = params;
  const nowMin = params.nowMinutes ?? getCurrentLocalMinutes();
  const isWeekend = isWeekendDateIso(todayKey);
  const g = profile.goals;
  const r = profile.routine;

  const wakeMin = parseHmToMinutes(
    isWeekend ? r.weekendWakeTime : r.weekdayWakeTime,
    isWeekend ? 540 : 450,
  );
  let bedMin = parseHmToMinutes(
    isWeekend ? r.weekendBedTime : r.weekdayBedTime,
    isWeekend ? 30 : 1410,
  );
  if (bedMin <= wakeMin) bedMin += 1440;

  const todayLog = dailyLogs.find((l) => l.date === todayKey);
  const todayWorkouts = hevyWorkouts.filter((w) => w.date === todayKey);
  const todayIntraday = intradayHealthCheckins.filter((c) => c.date === todayKey);
  const hasActiveIllness = illnessEpisodes.some(
    (ep) => ep.status === 'active' || ep.status === 'recovering',
  );
  const completedPlanIds = new Set(
    execution?.date === todayKey ? execution.completedBlockIds : [],
  );

  // Auto-checkoff signals strictly from database.json
  const hasMorningBiometrics = Boolean(
    todayLog &&
      (todayLog.sleepHours !== undefined ||
        todayLog.restingHr !== undefined ||
        todayLog.hrv !== undefined ||
        todayLog.weightKg !== undefined),
  );
  const morningLoggedBits: string[] = [];
  if (todayLog?.sleepHours !== undefined) morningLoggedBits.push(`сън ${todayLog.sleepHours}ч`);
  if (todayLog?.hrv !== undefined) morningLoggedBits.push(`HRV ${todayLog.hrv}`);
  if (todayLog?.restingHr !== undefined) morningLoggedBits.push(`RHR ${todayLog.restingHr}`);
  if (todayLog?.weightKg !== undefined) morningLoggedBits.push(`${todayLog.weightKg} кг`);

  const hasIntradayOrPlanChecked =
    todayIntraday.length > 0 || completedPlanIds.size >= 2;

  const hasWorkoutLogged = todayWorkouts.length > 0 || completedPlanIds.has('main-workout-session');

  const stepsVal = todayLog?.steps ?? 0;
  const hasNutritionOrSteps = Boolean(
    todayLog &&
      (stepsVal >= g.minStepsFloor ||
        todayLog.proteinGrams !== undefined ||
        todayLog.caloriesKcal !== undefined),
  );
  const eveningNutritionBits: string[] = [];
  if (todayLog?.steps !== undefined) {
    eveningNutritionBits.push(`${todayLog.steps.toLocaleString('bg-BG')} кр.`);
  }
  if (todayLog?.proteinGrams !== undefined) {
    eveningNutritionBits.push(
      `${todayLog.proteinGrams} г протеин${todayLog.proteinAutoFilled ? ' (авто)' : ''}`,
    );
  }
  if (todayLog?.caloriesKcal !== undefined) eveningNutritionBits.push(`${todayLog.caloriesKcal} kcal`);

  const hasHabitsOrNotes = Boolean(
    todayLog &&
      ((todayLog.completedHabits?.length ?? 0) > 0 ||
        Boolean(todayLog.notes?.trim()) ||
        completedPlanIds.has('evening-site-checkin')),
  );

  // Compute adaptive time windows anchored to user's real routine
  const morningStart = wakeMin;
  const morningEnd = wakeMin + 90;

  const middayStart = Math.max(morningEnd + 60, 720); // >= 12:00
  const middayEnd = middayStart + 150; // ~14:30

  const gymBaseStart =
    r.preferredGymWindow === 'morning'
      ? Math.max(wakeMin + 45, morningStart + 45)
      : r.preferredGymWindow === 'midday'
        ? 750
        : r.preferredGymWindow === 'afternoon'
          ? 930
          : 1050; // 17:30
  const gymCheckStart = Math.max(middayEnd, gymBaseStart - 30);
  const gymCheckEnd = gymCheckStart + g.workoutDurationMinutes + g.gymCommuteOneWayMinutes * 2 + 45;

  const eveningStart = Math.max(gymCheckEnd, 1170); // ~19:30
  const eveningEnd = Math.min(bedMin - 60, Math.max(eveningStart + 90, 1290)); // ~21:30

  const sleepStart = Math.max(eveningEnd, bedMin - 75);
  const sleepEnd = bedMin;

  const rawItems: Array<Omit<SiteUsageTouchpoint, 'isNow' | 'timeStatus'>> = [
    {
      id: 'touch-morning-start',
      windowLabel: `${formatMinutesToHm(morningStart)}–${formatMinutesToHm(morningEnd)}`,
      startMin: morningStart,
      endMin: morningEnd,
      title: '1. Сутрешен старт (Vitals & План на деня)',
      durationEstimateBg: '2 мин',
      whatToLookAtBg:
        'Провери Vitals готовността (сън, RHR/HRV спрямо 14д база) и часовия план на деня.',
      whatToLogBg:
        'Запиши днешния сън, тегло и сутрешен пулс/HRV (или импортирай от Huawei Health).',
      autoDone: hasMorningBiometrics,
      autoStatusTextBg: hasMorningBiometrics
        ? `Записано в базата (${morningLoggedBits.join(' · ')})`
        : 'Очаква сутрешен запис за днес',
      actions: [
        { label: 'Сън и Vitals', moduleId: 'checkin-body-sleep' },
        { label: 'План на деня', moduleId: 'daily-execution-planner' },
        ...(hasActiveIllness
          ? [{ label: 'Vitals Триаж', moduleId: 'vitals-illness-triage' }]
          : []),
      ],
    },
    {
      id: 'touch-midday-pulse',
      windowLabel: `${formatMinutesToHm(middayStart)}–${formatMinutesToHm(middayEnd)}`,
      startMin: middayStart,
      endMin: middayEnd,
      title: '2. Обедна сверка (Крачки & Енергия)',
      durationEstimateBg: '1 мин',
      whatToLookAtBg: hasActiveIllness
        ? 'Провери почасовия Vitals статус и температурата/симптомите.'
        : 'Виж колко крачки остават до целта и отметни сутрешните блокове.',
      whatToLogBg: hasActiveIllness
        ? 'Добави почасов здравен чекин (усещане, температура, течности).'
        : 'Въведи междинните крачки или бележка ако графикът следобед се е променил.',
      autoDone: hasIntradayOrPlanChecked,
      autoStatusTextBg: hasIntradayOrPlanChecked
        ? todayIntraday.length > 0
          ? `Отчетен почасов чекин (${todayIntraday.length})`
          : `Отметнати ${completedPlanIds.size} блока в плана`
        : 'Бърза обедна проверка (по избор)',
      actions: [
        { label: 'План на деня', moduleId: 'daily-execution-planner' },
        {
          label: hasActiveIllness ? 'Почасов Vitals чекин' : 'Крачки и храна',
          moduleId: hasActiveIllness ? 'intraday-health-chat' : 'checkin-nutrition-steps',
        },
      ],
    },
    {
      id: 'touch-workout-window',
      windowLabel: `${formatMinutesToHm(gymCheckStart)}–${formatMinutesToHm(gymCheckEnd)}`,
      startMin: gymCheckStart,
      endMin: gymCheckEnd,
      title: '3. Тренировъчен прозорец (Преди и след зала)',
      durationEstimateBg: '2 мин',
      whatToLookAtBg:
        'Преди зала отвори „Какво да тренирам днес“ и Анти-травма напомнянията за целеви тежести.',
      whatToLogBg:
        'След зала синхронизирай или импортирай тренировката от Hevy.',
      autoDone: hasWorkoutLogged,
      autoStatusTextBg:
        todayWorkouts.length > 0
          ? `Импортирана тренировка: ${todayWorkouts[0].title} (${todayWorkouts[0].totalSets} серии)`
          : completedPlanIds.has('main-workout-session')
            ? 'Отметната тренировка в дневния план'
            : 'Очаква Hevy тренировка (или почивен ден)',
      actions: [
        { label: 'Какво да тренирам днес', moduleId: 'hevy-today-lift' },
        { label: 'Hevy тренировки', moduleId: 'hevy-workouts' },
      ],
    },
    {
      id: 'touch-evening-macros',
      windowLabel: `${formatMinutesToHm(eveningStart)}–${formatMinutesToHm(eveningEnd)}`,
      startMin: eveningStart,
      endMin: eveningEnd,
      title: '4. Вечерен баланс (Крачки, Протеин & Калории)',
      durationEstimateBg: '2 мин',
      whatToLookAtBg: `Провери дали си ударил поне ${g.minStepsFloor.toLocaleString('bg-BG')} / ${g.dailyStepsTarget.toLocaleString('bg-BG')} крачки и дневния протеин преди последното хранене.`,
      whatToLogBg: autoProteinConfig?.enabled
        ? `Запиши крайните крачки и калории (протеинът се авто-попълва на ${autoProteinConfig.defaultProteinGrams} г при пропуск).`
        : 'Запиши крайните крачки, калории и протеин за деня.',
      autoDone: hasNutritionOrSteps,
      autoStatusTextBg: hasNutritionOrSteps
        ? `Записано (${eveningNutritionBits.join(' · ')})`
        : 'Очаква крачки / протеин за днес',
      actions: [
        { label: 'Хранене и крачки', moduleId: 'checkin-nutrition-steps' },
        { label: 'Графики активност', moduleId: 'checkin-activity-charts' },
      ],
    },
    {
      id: 'touch-pre-sleep-close',
      windowLabel: `${formatMinutesToHm(sleepStart)}–${formatMinutesToHm(sleepEnd)}`,
      startMin: sleepStart,
      endMin: sleepEnd,
      title: '5. Затваряне на деня преди сън',
      durationEstimateBg: '1 мин',
      whatToLookAtBg:
        'Отметни дневните навици/добавки и затвори екраните поне 30–45 мин преди сън.',
      whatToLogBg:
        'Отметни навиците и добави 1 кратък ред бележка, ако има нещо важно за утре.',
      autoDone: hasHabitsOrNotes,
      autoStatusTextBg: hasHabitsOrNotes
        ? `Отметнати ${todayLog?.completedHabits?.length ?? 0} навика`
        : 'Очаква вечерно приключване',
      actions: [
        { label: 'Навици и добавки', moduleId: 'checkin-habits' },
        { label: 'Цели и график', moduleId: 'detailed-goals-interview' },
      ],
    },
  ];

  const adjustedNow = nowMin < wakeMin - 120 ? nowMin + 1440 : nowMin;
  let activeTouchpointId: string | null = null;

  const touchpoints: SiteUsageTouchpoint[] = rawItems.map((item) => {
    const isNow = adjustedNow >= item.startMin && adjustedNow < item.endMin;
    if (isNow && !activeTouchpointId) {
      activeTouchpointId = item.id;
    }
    const timeStatus: 'now' | 'upcoming' | 'past' = isNow
      ? 'now'
      : adjustedNow < item.startMin
        ? 'upcoming'
        : 'past';
    return {
      ...item,
      isNow,
      timeStatus,
    };
  });

  // If between windows during the day, highlight the next upcoming window so user always sees the next step
  const completedCount = touchpoints.filter((t) => t.autoDone).length;

  return {
    nowHm: formatMinutesToHm(nowMin),
    completedCount,
    totalCount: touchpoints.length,
    activeTouchpointId,
    touchpoints,
  };
}
