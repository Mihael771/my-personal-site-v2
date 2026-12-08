import type {
  DailyBiometricLog,
  HevyWorkout,
  ProstateVascularHabits,
} from '../types/fitness';

export type ProstateHabitKey = keyof ProstateVascularHabits;

export interface ProstateHabitDef {
  key: ProstateHabitKey;
  label: string;
  shortHint: string;
}

export const EMPTY_PROSTATE_VASCULAR_HABITS: ProstateVascularHabits = {
  breakSitting: false,
  pelvicRelaxation: false,
  electrolytesHydration: false,
  nitricOxideZincFood: false,
  noVasoconstrictors: false,
};

export const PROSTATE_VASCULAR_HABIT_DEFS: ProstateHabitDef[] = [
  {
    key: 'breakSitting',
    label: 'Прекъсване на седенето на 45–60 мин',
    shortHint: '2–3 мин ставане/разходка за декомпресия на таза и простатата',
  },
  {
    key: 'pelvicRelaxation',
    label: 'Отпускане на тазовото дъно / мобилност',
    shortHint: 'Обратен Кегел + дълбоко коремно дишане и отваряне на тазобедрените',
  },
  {
    key: 'electrolytesHydration',
    label: 'Вода + електролити за кръвен обем',
    shortHint: 'Оптимален плазмен обем и микроциркулация без дехидратация',
  },
  {
    key: 'nitricOxideZincFood',
    label: 'Храна за NO и цинк',
    shortHint: 'Цвекло/рукола/цитрулин/нар + тиквени семки, яйца или червено месо',
  },
  {
    key: 'noVasoconstrictors',
    label: 'Без никотин / съдосвиващи вечер',
    shortHint: 'Чист ендотел без вазоконстрикция в часовете преди интимност и сън',
  },
];

export interface GoldenProstateRule {
  id: string;
  title: string;
  detail: string;
}

export const GOLDEN_PROSTATE_RULES: GoldenProstateRule[] = [
  {
    id: 'balanced-rhythm',
    title: 'Балансиран ритъм на еякулация без крайности',
    detail:
      'Редовното, спокойно разтоварване (без компулсивно порно и без месеци пълен застой) поддържа простатния дренаж, свежата допаминова чувствителност и стабилния тонус.',
  },
  {
    id: 'pelvis-warmth',
    title: 'Пазене на таза и кръста от студ',
    detail:
      'Избягвай седене върху студени повърхности, мокри дрехи след тренировка и преохлаждане в областта на кръста и перинеума — студът свива тазовите съдове и дразни простатата.',
  },
  {
    id: 'regular-movement',
    title: 'Редовно движение и край на дългото застояване',
    detail:
      'Продължителното седене притиска пудендалния нерв и забавя венозния отток в малкия таз. Ставай на всеки 45–60 мин, прави кратки разходки и поддържай дневни крачки.',
  },
  {
    id: 'reverse-kegel-after-heavy',
    title: 'Отпускане на тазовото дъно (Обратен Кегел) след тежки базови упражнения',
    detail:
      'Тежки клекове, тяга и хип тръст вдигат вътрекоремното налягане и стягат тазовото дъно (хипертонус). 2–3 мин Обратен Кегел + дълбок клек на почивка връщат кръвотока и мекотата на съдовете.',
  },
];

export const DEFAULT_PROSTATE_ERECTION_QUESTION =
  'Анализирай днешните ми данни (сън, HRV, тренировки, стимуланти и навици за простата и кръвоток) и ми дай точен план стъпка по стъпка за максимална ерекция, съдов кръвоток и баланс на нервната система в следващите часове.';

export type VascularPotentialTier = 'peak' | 'good' | 'moderate' | 'caution';

export interface VascularFactorChip {
  id: string;
  label: string;
  tone: 'positive' | 'neutral' | 'warning';
}

export interface HeavyWorkoutImpact {
  hasHeavyWorkoutToday: boolean;
  hasHeavyLowerBodyToday: boolean;
  workoutTitle: string | null;
  totalSets: number;
  totalVolumeKg: number;
}

export interface VascularPotentialReport {
  score: number; // 0-100
  tier: VascularPotentialTier;
  tierLabel: string;
  summary: string;
  completedHabitsCount: number;
  totalHabits: number;
  habits: ProstateVascularHabits;
  todaySleepHours: number | null;
  latestHrv: number | null;
  baselineHrv: number | null;
  todayNicotineTime: string | null;
  todayCaffeineTime: string | null;
  hasVascularStressorsToday: boolean;
  heavyWorkout: HeavyWorkoutImpact;
  factors: VascularFactorChip[];
}

const LOWER_BODY_OR_BACK_REGEX =
  /(squat|deadlift|rdl|romanian|leg\s*press|lunge|split\s*squat|bulgarian|hip\s*thrust|glute|hamstring|quad|leg\s*curl|leg\s*extension|calf|calves|good\s*morning|hyperextension|back\s*extension|lower\s*body|legs|клек|тяга|крака|бедра|глутеус|седалище|кръст|напад|прасц)/i;

const NICOTINE_HABIT_REGEX =
  /(никотин|цигар|вейп|айкос|iqos|снус|пауч|тютюн|nicotine|cig|vape|snus|zyns?|pouch)/i;
const NICOTINE_NEGATED_REGEX =
  /(без\s+(никотин|цигар|вейп|снус|тютюн)|0\s*никотин|no\s+nicotine|nicotine[-\s]?free)/i;

const CAFFEINE_HABIT_REGEX =
  /(кофеин|кафе|еспресо|енергийн|предтренировъч|caffeine|coffee|espresso|energy\s*drink|pre[-\s]?workout)/i;
const CAFFEINE_NEGATED_REGEX =
  /(без\s+(кофеин|кафе|енергийн)|0\s*(кофеин|кафе)|decaf|no\s+caffeine)/i;

function parseTimeHmToMinutes(timeHm: string | undefined): number | null {
  if (!timeHm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeHm.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

export function normalizeProstateHabits(
  raw?: Partial<ProstateVascularHabits>,
): ProstateVascularHabits {
  return {
    breakSitting: Boolean(raw?.breakSitting),
    pelvicRelaxation: Boolean(raw?.pelvicRelaxation),
    electrolytesHydration: Boolean(raw?.electrolytesHydration),
    nitricOxideZincFood: Boolean(raw?.nitricOxideZincFood),
    noVasoconstrictors: Boolean(raw?.noVasoconstrictors),
  };
}

export function countCompletedProstateHabits(
  raw?: Partial<ProstateVascularHabits>,
): number {
  const habits = normalizeProstateHabits(raw);
  return PROSTATE_VASCULAR_HABIT_DEFS.reduce(
    (acc, def) => acc + (habits[def.key] ? 1 : 0),
    0,
  );
}

export function detectHeavyWorkoutForDate(
  hevyWorkouts: HevyWorkout[],
  targetDateKey: string,
): HeavyWorkoutImpact {
  const dayWorkouts = hevyWorkouts.filter((w) => w.date === targetDateKey);
  if (dayWorkouts.length === 0) {
    return {
      hasHeavyWorkoutToday: false,
      hasHeavyLowerBodyToday: false,
      workoutTitle: null,
      totalSets: 0,
      totalVolumeKg: 0,
    };
  }

  let totalSets = 0;
  let totalVolumeKg = 0;
  let hasLowerBodyMatch = false;
  let heavyTitle: string | null = null;

  for (const w of dayWorkouts) {
    totalSets += w.totalSets ?? 0;
    totalVolumeKg += w.totalVolumeKg ?? 0;
    const titleMatchesLower = LOWER_BODY_OR_BACK_REGEX.test(w.title ?? '');
    const exMatchesLower = (w.exercises ?? []).some((ex) =>
      LOWER_BODY_OR_BACK_REGEX.test(ex.title ?? ''),
    );
    if (titleMatchesLower || exMatchesLower) {
      hasLowerBodyMatch = true;
      heavyTitle = w.title;
    } else if (!heavyTitle) {
      heavyTitle = w.title;
    }
  }

  const hasHeavyWorkoutToday = totalSets >= 14 || totalVolumeKg >= 4500;
  const hasHeavyLowerBodyToday =
    hasLowerBodyMatch && (totalSets >= 8 || totalVolumeKg >= 2000);

  return {
    hasHeavyWorkoutToday,
    hasHeavyLowerBodyToday,
    workoutTitle: heavyTitle,
    totalSets,
    totalVolumeKg,
  };
}

function logHasPattern(
  log: DailyBiometricLog | undefined,
  positive: RegExp,
  negated: RegExp,
): boolean {
  if (!log) return false;
  const snippets = [
    ...(Array.isArray(log.completedHabits) ? log.completedHabits : []),
    ...(log.notes ? [log.notes] : []),
  ];
  for (const raw of snippets) {
    const text = raw.trim();
    if (!text) continue;
    if (negated.test(text)) continue;
    if (positive.test(text)) return true;
  }
  return false;
}

export function computeVascularPotentialToday(params: {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  todayKey: string;
}): VascularPotentialReport {
  const { dailyLogs, hevyWorkouts, todayKey } = params;
  const sortedDesc = [...dailyLogs].sort((a, b) => b.date.localeCompare(a.date));
  const todayLog = sortedDesc.find((l) => l.date === todayKey);

  const habits = normalizeProstateHabits(todayLog?.prostateVascularHabits);
  const completedHabitsCount = countCompletedProstateHabits(habits);

  const latestSleepLog =
    todayLog && typeof todayLog.sleepHours === 'number'
      ? todayLog
      : sortedDesc.find((l) => typeof l.sleepHours === 'number');
  const todaySleepHours =
    latestSleepLog && typeof latestSleepLog.sleepHours === 'number'
      ? latestSleepLog.sleepHours
      : null;

  const hrvLogs = sortedDesc.filter(
    (l): l is DailyBiometricLog & { hrv: number } =>
      typeof l.hrv === 'number' && Number.isFinite(l.hrv),
  );
  const latestHrv =
    todayLog && typeof todayLog.hrv === 'number'
      ? todayLog.hrv
      : hrvLogs[0]?.hrv ?? null;
  const baselineSamples = hrvLogs.slice(0, 14).map((l) => l.hrv);
  const baselineHrv =
    baselineSamples.length >= 3
      ? Math.round(
          (baselineSamples.reduce((s, v) => s + v, 0) / baselineSamples.length) * 10,
        ) / 10
      : null;

  const todayNicotineTime = todayLog?.lastNicotineTime ?? null;
  const todayCaffeineTime = todayLog?.lastCaffeineTime ?? null;
  const nicotineInTodayHabits = logHasPattern(
    todayLog,
    NICOTINE_HABIT_REGEX,
    NICOTINE_NEGATED_REGEX,
  );
  const hasVascularStressorsToday =
    todayLog?.vascularStressors === true ||
    Boolean(todayNicotineTime) ||
    nicotineInTodayHabits;

  const heavyWorkout = detectHeavyWorkoutForDate(hevyWorkouts, todayKey);

  // Score breakdown (max 100):
  // 1) 5 daily prostate/vascular habits: 0..45 pts (9 pts each)
  let score = completedHabitsCount * 9;
  const factors: VascularFactorChip[] = [];

  factors.push({
    id: 'habits',
    label: `Навици днес: ${completedHabitsCount}/5`,
    tone:
      completedHabitsCount >= 4
        ? 'positive'
        : completedHabitsCount >= 2
          ? 'neutral'
          : 'warning',
  });

  // 2) Sleep: 0..20 pts
  if (todaySleepHours !== null) {
    if (todaySleepHours >= 7.5) {
      score += 20;
      factors.push({
        id: 'sleep',
        label: `Сън ${todaySleepHours.toFixed(1).replace(/\.0$/, '')} ч (оптимален)`,
        tone: 'positive',
      });
    } else if (todaySleepHours >= 6.5) {
      score += 13;
      factors.push({
        id: 'sleep',
        label: `Сън ${todaySleepHours.toFixed(1).replace(/\.0$/, '')} ч (умерен)`,
        tone: 'neutral',
      });
    } else {
      score += 4;
      factors.push({
        id: 'sleep',
        label: `Сън ${todaySleepHours.toFixed(1).replace(/\.0$/, '')} ч (дефицит)`,
        tone: 'warning',
      });
    }
  } else {
    score += 12;
  }

  // 3) HRV vs personal baseline: 0..17 pts
  if (latestHrv !== null) {
    if (baselineHrv !== null) {
      const ratio = latestHrv / baselineHrv;
      if (ratio >= 0.96) {
        score += 17;
        factors.push({
          id: 'hrv',
          label: `HRV ${Math.round(latestHrv)} ms (свежа НС)`,
          tone: 'positive',
        });
      } else if (ratio >= 0.85) {
        score += 11;
        factors.push({
          id: 'hrv',
          label: `HRV ${Math.round(latestHrv)} ms (леко под база ${Math.round(baselineHrv)})`,
          tone: 'neutral',
        });
      } else {
        score += 4;
        factors.push({
          id: 'hrv',
          label: `HRV ${Math.round(latestHrv)} ms (умора vs ${Math.round(baselineHrv)})`,
          tone: 'warning',
        });
      }
    } else if (latestHrv >= 55) {
      score += 15;
      factors.push({
        id: 'hrv',
        label: `HRV ${Math.round(latestHrv)} ms`,
        tone: 'positive',
      });
    } else {
      score += 9;
      factors.push({
        id: 'hrv',
        label: `HRV ${Math.round(latestHrv)} ms`,
        tone: 'neutral',
      });
    }
  } else {
    score += 10;
  }

  // 4) Training fatigue (especially heavy lower body / lower back today): 0..8 pts
  if (heavyWorkout.hasHeavyLowerBodyToday) {
    // Reward if user already completed pelvic relaxation after heavy lower body
    score += habits.pelvicRelaxation ? 5 : 1;
    factors.push({
      id: 'workout',
      label: habits.pelvicRelaxation
        ? 'Тежки крака/кръст днес (отпуснато тазово дъно)'
        : 'Тежки крака/кръст днес — нужен Обратен Кегел',
      tone: habits.pelvicRelaxation ? 'neutral' : 'warning',
    });
  } else if (heavyWorkout.hasHeavyWorkoutToday) {
    score += 5;
    factors.push({
      id: 'workout',
      label: `Тежка тренировка днес (${heavyWorkout.totalSets} с)`,
      tone: 'neutral',
    });
  } else {
    score += 8;
    factors.push({
      id: 'workout',
      label: 'Без тежка тазова умора днес',
      tone: 'positive',
    });
  }

  // 5) Stimulants / vasoconstrictors: -14 .. +10 pts
  const nicMinutes = parseTimeHmToMinutes(todayNicotineTime ?? undefined);
  const cafMinutes = parseTimeHmToMinutes(todayCaffeineTime ?? undefined);

  if (todayNicotineTime) {
    const isLateNicotine = nicMinutes !== null && nicMinutes >= 15 * 60;
    score += isLateNicotine ? -14 : -8;
    factors.push({
      id: 'nicotine',
      label: `Никотин в ${todayNicotineTime} (${isLateNicotine ? 'силно съдосвиване' : 'съдосвиващ фактор'})`,
      tone: 'warning',
    });
  } else if (todayLog?.vascularStressors || nicotineInTodayHabits) {
    score -= 9;
    factors.push({
      id: 'vasoconstrictor',
      label: 'Отбелязани съдови стресори днес',
      tone: 'warning',
    });
  } else {
    score += 10;
  }

  if (todayCaffeineTime) {
    const isLateCaffeine = cafMinutes !== null && cafMinutes >= 15 * 60;
    if (isLateCaffeine) {
      score -= 6;
      factors.push({
        id: 'caffeine',
        label: `Късен кофеин в ${todayCaffeineTime} (симпатиков тонус)`,
        tone: 'warning',
      });
    } else {
      factors.push({
        id: 'caffeine',
        label: `Кофеин в ${todayCaffeineTime} (ранен прозорец)`,
        tone: 'neutral',
      });
    }
  } else if (logHasPattern(todayLog, CAFFEINE_HABIT_REGEX, CAFFEINE_NEGATED_REGEX)) {
    factors.push({
      id: 'caffeine-habit',
      label: 'Кофеин днес (въведи час за точност)',
      tone: 'neutral',
    });
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

  let tier: VascularPotentialTier;
  let tierLabel: string;
  let summary: string;

  if (clampedScore >= 80) {
    tier = 'peak';
    tierLabel = 'Пиков кръвоток';
    summary =
      'Отлична съдова база, чист ендотел и балансирана нервна система — оптимални условия за максимална твърдост и контрол.';
  } else if (clampedScore >= 60) {
    tier = 'good';
    tierLabel = 'Стабилен потенциал';
    summary =
      'Добра основа за днес. Отмятането на оставащите навици (вода + електролити и отпускане на тазовото дъно) ще те качи в пиковата зона.';
  } else if (clampedScore >= 40) {
    tier = 'moderate';
    tierLabel = 'Има резерв за вдигане';
    summary =
      'Има 1–2 активни спирачки (неизпълнени навици, умора или стимуланти). Фокусирай се върху хидратация, движение и Обратен Кегел.';
  } else {
    tier = 'caution';
    tierLabel = 'Потиснат съдов тонус';
    summary =
      'Комбинация от съдосвиващи фактори, умора или пропуснати навици. Приоритет: спри никотина/кофеина, 500 мл вода с електролити и 3 мин бавно дишане.';
  }

  return {
    score: clampedScore,
    tier,
    tierLabel,
    summary,
    completedHabitsCount,
    totalHabits: PROSTATE_VASCULAR_HABIT_DEFS.length,
    habits,
    todaySleepHours,
    latestHrv,
    baselineHrv,
    todayNicotineTime,
    todayCaffeineTime,
    hasVascularStressorsToday,
    heavyWorkout,
    factors,
  };
}

export function buildProstateGeminiProPacket(params: {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  todayKey: string;
  question?: string;
}): string {
  const { dailyLogs, hevyWorkouts, todayKey, question } = params;
  const report = computeVascularPotentialToday({ dailyLogs, hevyWorkouts, todayKey });
  const sortedDesc = [...dailyLogs].sort((a, b) => b.date.localeCompare(a.date));
  const todayLog = sortedDesc.find((l) => l.date === todayKey);

  const lines: string[] = [
    `ПРОТОКОЛ ПРОСТАТА & МАКСИМАЛЕН КРЪВОТОК (${todayKey})`,
    `- Съдов потенциал днес: ${report.score}/100 (${report.tierLabel})`,
  ];

  // Biometrics
  const bioParts: string[] = [];
  if (report.todaySleepHours !== null) {
    bioParts.push(`Сън ${report.todaySleepHours.toFixed(1).replace(/\.0$/, '')}ч`);
  }
  if (typeof todayLog?.deepSleepSecs === 'number' && todayLog.deepSleepSecs > 0) {
    bioParts.push(`Deep ${Math.round(todayLog.deepSleepSecs / 60)}м`);
  }
  if (typeof todayLog?.remSleepSecs === 'number' && todayLog.remSleepSecs > 0) {
    bioParts.push(`REM ${Math.round(todayLog.remSleepSecs / 60)}м`);
  }
  if (report.latestHrv !== null) {
    bioParts.push(
      `HRV ${Math.round(report.latestHrv)}ms${
        report.baselineHrv !== null ? ` (база ${Math.round(report.baselineHrv)}ms)` : ''
      }`,
    );
  }
  if (typeof todayLog?.restingHr === 'number') {
    bioParts.push(`RHR ${Math.round(todayLog.restingHr)}bpm`);
  }
  if (typeof todayLog?.steps === 'number') {
    bioParts.push(`Крачки ${todayLog.steps.toLocaleString('bg-BG')}`);
  }
  lines.push(`- Биометрия днес: ${bioParts.length > 0 ? bioParts.join(' | ') : 'няма въведени данни'}`);

  // Libido / erection / ejaculation
  const lastEjac = sortedDesc.find(
    (l) => (l.sexCount ?? 0) + (l.masturbationCount ?? 0) > 0,
  );
  const sexParts: string[] = [];
  if (todayLog?.morningErection) {
    const map = { strong: 'силна', moderate: 'слаба/умерена', none: 'липсва' } as const;
    sexParts.push(`Сутрешна ерекция: ${map[todayLog.morningErection]}`);
  }
  if (typeof todayLog?.libidoScore === 'number') {
    sexParts.push(`Либидо: ${todayLog.libidoScore}/5`);
  }
  if (lastEjac) {
    sexParts.push(`Последна еякулация: ${lastEjac.date}`);
  }
  if (sexParts.length > 0) {
    lines.push(`- Мъжки маркери: ${sexParts.join(' | ')}`);
  }

  // Prostate & vascular habits
  const doneLabels = PROSTATE_VASCULAR_HABIT_DEFS.filter((d) => report.habits[d.key]).map(
    (d) => d.label,
  );
  const missedLabels = PROSTATE_VASCULAR_HABIT_DEFS.filter(
    (d) => !report.habits[d.key],
  ).map((d) => d.label);

  lines.push(
    `- Навици за простата/кръвоток (${report.completedHabitsCount}/5):`,
  );
  lines.push(`  * Изпълнени: ${doneLabels.length > 0 ? doneLabels.join('; ') : 'нито един все още'}`);
  if (missedLabels.length > 0) {
    lines.push(`  * Пропуснати: ${missedLabels.join('; ')}`);
  }

  // Stimulants
  const stimParts: string[] = [];
  if (report.todayNicotineTime) stimParts.push(`Последен никотин: ${report.todayNicotineTime}`);
  if (report.todayCaffeineTime) stimParts.push(`Последен кофеин: ${report.todayCaffeineTime}`);
  if (todayLog?.vascularStressors) stimParts.push('Отбелязани съдови стресори днес');
  lines.push(
    `- Стимуланти днес: ${stimParts.length > 0 ? stimParts.join(' | ') : 'няма отбелязани'}`,
  );

  // Workouts
  const recentWorkouts = [...hevyWorkouts]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
  if (report.heavyWorkout.hasHeavyLowerBodyToday) {
    lines.push(
      `- Тренировка днес: ТЕЖКА за долна част/кръст („${report.heavyWorkout.workoutTitle}“, ${report.heavyWorkout.totalSets} серии, ${Math.round(report.heavyWorkout.totalVolumeKg)} кг) — вероятен хипертонус на тазовото дъно.`,
    );
  } else if (recentWorkouts.length > 0) {
    const wSummary = recentWorkouts
      .map((w) => `${w.date} ${w.title} (${w.totalSets}с, ${Math.round(w.totalVolumeKg)}кг)`)
      .join(' | ');
    lines.push(`- Последни Hevy тренировки: ${wSummary}`);
  } else {
    lines.push('- Hevy тренировки: няма данни');
  }

  lines.push('');
  lines.push('ВЪПРОС:');
  lines.push((question ?? DEFAULT_PROSTATE_ERECTION_QUESTION).trim());

  return lines.join('\n');
}
