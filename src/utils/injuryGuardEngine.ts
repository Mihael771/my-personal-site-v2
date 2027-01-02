import type {
  CustomExerciseMappings,
  DailyBiometricLog,
  DetailedMuscleId,
  HevyWorkout,
  PainInjuryCheckin,
  PainInjuryEntry,
  PainInjurySide,
  PainInjuryStatus,
  PainInjuryType,
  PainInjuryZone,
} from '../types/fitness';
import { resolveExerciseMuscles } from './exerciseMuscleEngine';

export type JointClusterId =
  | 'shoulders_chest'
  | 'elbows_wrists'
  | 'spine_lower_back'
  | 'knees_hips_ankles';

export interface PainZoneMeta {
  zone: PainInjuryZone;
  labelBg: string;
  shortBg: string;
  clusterId: JointClusterId | 'other';
  defaultRehabWarmupBg: string;
  safeAlternatives: string[];
  highStressKeywords: string[];
  moderateStressKeywords: string[];
  highStressMuscles: DetailedMuscleId[];
}

export const PAIN_ZONE_META: Record<PainInjuryZone, PainZoneMeta> = {
  shoulder: {
    zone: 'shoulder',
    labelBg: 'Рамо / Ротаторен маншон',
    shortBg: 'Рамо',
    clusterId: 'shoulders_chest',
    defaultRehabWarmupBg:
      'Band pull-aparts (2×15) + външна ротация с ластик (2×12) + избягвай дълбоко разтягане под 90°',
    safeAlternatives: [
      'Neutral-Grip Dumbbell Floor Press',
      'Landmine Press',
      'Cable Face Pull',
      'Chest-Supported Row',
    ],
    highStressKeywords: [
      'overhead press',
      'military press',
      'shoulder press',
      'arnold press',
      'bench press',
      'incline bench',
      'incline dumbbell',
      'dip',
      'dips',
      'upright row',
      'lateral raise',
      'fly',
      'flye',
      'pec deck',
      'раменна преса',
      'лежанка',
      'кофички',
      'флайс',
      'бокс',
      'boxing',
      'спаринг',
    ],
    moderateStressKeywords: [
      'push up',
      'push-up',
      'pull up',
      'pull-up',
      'chin up',
      'lat pulldown',
      'chest press',
      'front raise',
      'лицеви опори',
      'набирания',
      'скрипец',
    ],
    highStressMuscles: ['front_delts', 'side_delts'],
  },
  elbow: {
    zone: 'elbow',
    labelBg: 'Лакът / Сухожилие (голф/тенис лакът)',
    shortBg: 'Лакът',
    clusterId: 'elbows_wrists',
    defaultRehabWarmupBg:
      'Леки изометрични екстензии/флексии за предмишница (2×30 сек) + неутрален хват без заключване',
    safeAlternatives: [
      'Rope Triceps Pushdown (контролирано)',
      'Hammer Curl (неутрален хват)',
      'Machine Chest Press',
      'Cable Straight-Arm Pulldown',
    ],
    highStressKeywords: [
      'skullcrusher',
      'skull crusher',
      'french press',
      'overhead triceps',
      'tricep extension',
      'triceps extension',
      'preacher curl',
      'barbell curl',
      'ez bar curl',
      'chin up',
      'chin-up',
      'pull up',
      'pull-up',
      'dip',
      'dips',
      'френско',
      'бицепс с щанга',
      'набирания',
      'кофички',
    ],
    moderateStressKeywords: [
      'bench press',
      'row',
      'pulldown',
      'curl',
      'pushdown',
      'гребане',
      'лежанка',
    ],
    highStressMuscles: ['triceps', 'biceps', 'forearms'],
  },
  wrist: {
    zone: 'wrist',
    labelBg: 'Китка / Длан',
    shortBg: 'Китка',
    clusterId: 'elbows_wrists',
    defaultRehabWarmupBg:
      'Кръгове за китки + неутрален хват (дъмбели / паралетки / фитили), избягвай силна екстензия под товар',
    safeAlternatives: [
      'Neutral-Grip Dumbbell Press',
      'Push-Ups on Parallettes / Dumbbells',
      'Hammer Curl',
      'Machine Pec Deck / Cable Fly (с маншети)',
    ],
    highStressKeywords: [
      'front squat',
      'barbell curl',
      'wrist curl',
      'bench press',
      'overhead press',
      'push up',
      'push-up',
      'handstand',
      'преден клек',
      'лежанка',
      'бицепс с щанга',
      'лицеви опори',
      'бокс',
      'boxing',
      'чувал',
    ],
    moderateStressKeywords: [
      'dumbbell press',
      'tricep',
      'skullcrusher',
      'dip',
      'clean',
      'дъмбели',
    ],
    highStressMuscles: ['forearms'],
  },
  lower_back: {
    zone: 'lower_back',
    labelBg: 'Кръст / Лумбална зона',
    shortBg: 'Кръст',
    clusterId: 'spine_lower_back',
    defaultRehabWarmupBg:
      'McGill Big 3 (Curl-up, Side Plank, Bird-Dog) + Cat-Cow (2 рунда) преди товар; пази неутрален гръбнак',
    safeAlternatives: [
      'Bulgarian Split Squat',
      'Chest-Supported Row',
      'Leg Press (контролирана дълбочина)',
      'Cable Pull-Through / Glute Bridge',
    ],
    highStressKeywords: [
      'deadlift',
      'romanian deadlift',
      'rdl',
      'good morning',
      'barbell row',
      'bent over row',
      'pendlay row',
      'back squat',
      'barbell squat',
      'squat (barbell)',
      't-bar row',
      'hyperextension',
      'мъртва тяга',
      'тяга',
      'клек с щанга',
      'гребане с щанга',
    ],
    moderateStressKeywords: [
      'squat',
      'overhead press',
      'kettlebell swing',
      'lunge',
      'leg press',
      'клек',
      'раменна преса',
    ],
    highStressMuscles: ['lower_back'],
  },
  upper_back_neck: {
    zone: 'upper_back_neck',
    labelBg: 'Горен гръб / Врат / Трапец',
    shortBg: 'Горен гръб / Врат',
    clusterId: 'spine_lower_back',
    defaultRehabWarmupBg:
      'Торакални ротации + Scapular Wall Slides + леки Chin Tucks (2×10); избягвай свиване на раменете към ушите',
    safeAlternatives: [
      'Seated Cable Row (ниски рамене)',
      'Incline Dumbbell Press (умерен ъгъл)',
      'Belt Squat / Goblet Squat',
      'Face Pull (леко)',
    ],
    highStressKeywords: [
      'shrug',
      'upright row',
      'back squat',
      'behind the neck',
      'overhead press',
      'deadlift',
      'farmer',
      'трапец',
      'повдигане на рамене',
      'клек с щанга',
    ],
    moderateStressKeywords: [
      'row',
      'pull up',
      'lat pulldown',
      'face pull',
      'гребане',
      'набирания',
    ],
    highStressMuscles: ['traps_upper_back', 'rear_delts'],
  },
  knee: {
    zone: 'knee',
    labelBg: 'Коляно / Пателарно сухожилие',
    shortBg: 'Коляно',
    clusterId: 'knees_hips_ankles',
    defaultRehabWarmupBg:
      'Изометричен Wall Sit (3×30–45 сек) + Spanish Squat / Terminal Knee Extensions (2×15) за смазване на сухожилието',
    safeAlternatives: [
      'Romanian Deadlift (RDL)',
      'Hip Thrust / Glute Bridge',
      'Box Squat (до паралел, контролирано)',
      'Seated Leg Curl',
    ],
    highStressKeywords: [
      'squat',
      'lunge',
      'split squat',
      'bulgarian',
      'leg extension',
      'step up',
      'step-up',
      'sissy squat',
      'hack squat',
      'jump',
      'plyo',
      'клек',
      'напад',
      'бедрено разгъване',
      'бягане',
      'running',
    ],
    moderateStressKeywords: [
      'leg press',
      'deadlift',
      'calf raise',
      'лег преса',
      'тяга',
    ],
    highStressMuscles: ['quads'],
  },
  hip: {
    zone: 'hip',
    labelBg: 'Тазобедрена става / Аддуктор',
    shortBg: 'Таз / Бедро',
    clusterId: 'knees_hips_ankles',
    defaultRehabWarmupBg:
      '90/90 тазови ротации + Copenhagen Plank (леко) + Glute Bridges (2×15)',
    safeAlternatives: [
      'Seated Leg Curl',
      'Leg Extension (умерено)',
      'Upper Body Push / Pull',
      'Glute Bridge (къс обхват)',
    ],
    highStressKeywords: [
      'sumo deadlift',
      'deep squat',
      'squat',
      'bulgarian',
      'split squat',
      'lunge',
      'hip thrust',
      'adductor',
      'abductor',
      'leg press',
      'клек',
      'напад',
      'сумо тяга',
    ],
    moderateStressKeywords: [
      'deadlift',
      'rdl',
      'romanian',
      'running',
      'бягане',
      'преход',
    ],
    highStressMuscles: ['glutes', 'quads', 'hamstrings'],
  },
  ankle: {
    zone: 'ankle',
    labelBg: 'Глезен / Ахилесово сухожилие',
    shortBg: 'Глезен / Ахилес',
    clusterId: 'knees_hips_ankles',
    defaultRehabWarmupBg:
      'Бавни изометрични/ексцентрични повдигания за прасци (2×12) + мобилност коляно-към-стена, без скокове',
    safeAlternatives: [
      'Leg Extension',
      'Leg Curl',
      'Seated Upper Body Lifts',
      'Hip Thrust (с плоски стъпала)',
    ],
    highStressKeywords: [
      'calf',
      'jump',
      'skipping',
      'jump rope',
      'running',
      'sprint',
      'box jump',
      'lunge',
      'прасец',
      'въже',
      'бягане',
      'скок',
    ],
    moderateStressKeywords: [
      'squat',
      'deadlift',
      'step up',
      'hiking',
      'клек',
      'преход',
      'бокс',
      'boxing',
    ],
    highStressMuscles: ['calves'],
  },
  chest_pec: {
    zone: 'chest_pec',
    labelBg: 'Гърди / Пекторално сухожилие',
    shortBg: 'Гърди',
    clusterId: 'shoulders_chest',
    defaultRehabWarmupBg:
      'Леки кабелни флайсове с малък обхват + скапуларна ретракция; избягвай прекомерно долно разтягане',
    safeAlternatives: [
      'Dumbbell Floor Press (ограничена дълбочина)',
      'Machine Chest Press (намален обхват)',
      'Cable Triceps Pushdown',
      'Pull / Back Exercises',
    ],
    highStressKeywords: [
      'bench press',
      'incline bench',
      'decline bench',
      'dumbbell press',
      'chest press',
      'fly',
      'flye',
      'pec deck',
      'dip',
      'dips',
      'push up',
      'push-up',
      'лежанка',
      'флайс',
      'кофички',
      'лицеви опори',
    ],
    moderateStressKeywords: [
      'pullover',
      'overhead press',
      'cable crossover',
      'пуловър',
    ],
    highStressMuscles: ['chest'],
  },
  other: {
    zone: 'other',
    labelBg: 'Друга зона',
    shortBg: 'Друго',
    clusterId: 'other',
    defaultRehabWarmupBg:
      'Загрей зоната прогресивно с 2 леки серии без болка; спри при остра или нарастваща болка (> 3/10)',
    safeAlternatives: ['Изометрична работа без болка', 'Алтернативна машина с контролирана траектория'],
    highStressKeywords: [],
    moderateStressKeywords: [],
    highStressMuscles: [],
  },
};

export const PAIN_ZONE_LIST: PainInjuryZone[] = [
  'shoulder',
  'elbow',
  'wrist',
  'lower_back',
  'upper_back_neck',
  'knee',
  'hip',
  'ankle',
  'chest_pec',
  'other',
];

export const PAIN_SIDE_LABELS: Record<PainInjurySide, string> = {
  left: 'Ляво',
  right: 'Дясно',
  both: 'Двустранно',
  center: 'Централно',
};

export const PAIN_TYPE_LABELS: Record<PainInjuryType, string> = {
  sharp: 'Остра / пробождаща',
  dull_ache: 'Тъпа / постоянна',
  stiffness: 'Скованост / схващане',
  tendon_pull: 'Опъване на сухожилие',
};

export const PAIN_STATUS_LABELS: Record<PainInjuryStatus, string> = {
  active: 'Активна',
  improving: 'Подобрява се',
  resolved: 'Отшумяла',
};

const VALID_STATUSES = new Set<PainInjuryStatus>(['active', 'improving', 'resolved']);
const VALID_ZONES = new Set<PainInjuryZone>(PAIN_ZONE_LIST);
const VALID_SIDES = new Set<PainInjurySide>(['left', 'right', 'both', 'center']);
const VALID_TYPES = new Set<PainInjuryType>([
  'sharp',
  'dull_ache',
  'stiffness',
  'tendon_pull',
]);

function isValidYmd(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function clampSeverity(value: unknown, fallback = 5): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(10, Math.round(value)));
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Sanitizes persisted painInjuries from database.json or backup imports.
 * Ensures 100% backward compatibility with older database.json files.
 */
export function sanitizePainInjuries(raw: unknown): PainInjuryEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: PainInjuryEntry[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim().slice(0, 80)
        : `pain_${cleaned.length + 1}`;
    if (seenIds.has(id)) continue;

    const dateStarted = isValidYmd(obj.dateStarted) ? obj.dateStarted.trim() : null;
    if (!dateStarted) continue;

    const status: PainInjuryStatus =
      typeof obj.status === 'string' && VALID_STATUSES.has(obj.status as PainInjuryStatus)
        ? (obj.status as PainInjuryStatus)
        : 'active';

    const zone: PainInjuryZone =
      typeof obj.zone === 'string' && VALID_ZONES.has(obj.zone as PainInjuryZone)
        ? (obj.zone as PainInjuryZone)
        : 'other';

    const side: PainInjurySide =
      typeof obj.side === 'string' && VALID_SIDES.has(obj.side as PainInjurySide)
        ? (obj.side as PainInjurySide)
        : 'center';

    const painType: PainInjuryType =
      typeof obj.painType === 'string' && VALID_TYPES.has(obj.painType as PainInjuryType)
        ? (obj.painType as PainInjuryType)
        : 'dull_ache';

    const severity1to10 = clampSeverity(obj.severity1to10, 5);

    const dateResolved = isValidYmd(obj.dateResolved)
      ? obj.dateResolved.trim()
      : undefined;

    const triggerSet = new Set<string>();
    const triggerExercises: string[] = [];
    if (Array.isArray(obj.triggerExercises)) {
      for (const ex of obj.triggerExercises) {
        if (typeof ex !== 'string') continue;
        const trimmed = ex.trim().slice(0, 120);
        const key = normalizeText(trimmed);
        if (!trimmed || triggerSet.has(key)) continue;
        triggerSet.add(key);
        triggerExercises.push(trimmed);
        if (triggerExercises.length >= 25) break;
      }
    }

    const rehabOrWarmupNote =
      typeof obj.rehabOrWarmupNote === 'string' && obj.rehabOrWarmupNote.trim().length > 0
        ? obj.rehabOrWarmupNote.trim().slice(0, 500)
        : undefined;

    let checkins: PainInjuryCheckin[] | undefined;
    if (Array.isArray(obj.checkins)) {
      const validCheckins: PainInjuryCheckin[] = [];
      for (const chk of obj.checkins) {
        if (!chk || typeof chk !== 'object') continue;
        const c = chk as Record<string, unknown>;
        if (!isValidYmd(c.date)) continue;
        const note =
          typeof c.note === 'string' && c.note.trim().length > 0
            ? c.note.trim().slice(0, 260)
            : undefined;
        validCheckins.push({
          date: c.date.trim(),
          severity1to10: clampSeverity(c.severity1to10, severity1to10),
          ...(note ? { note } : {}),
        });
      }
      if (validCheckins.length > 0) {
        validCheckins.sort((a, b) => a.date.localeCompare(b.date));
        checkins = validCheckins.slice(-60);
      }
    }

    seenIds.add(id);
    cleaned.push({
      id,
      dateStarted,
      ...(dateResolved ? { dateResolved } : {}),
      status,
      zone,
      side,
      severity1to10,
      painType,
      triggerExercises,
      ...(rehabOrWarmupNote ? { rehabOrWarmupNote } : {}),
      ...(checkins ? { checkins } : {}),
    });

    if (cleaned.length >= 120) break;
  }

  cleaned.sort((a, b) => {
    const rank = (s: PainInjuryStatus) => (s === 'active' ? 0 : s === 'improving' ? 1 : 2);
    const diff = rank(a.status) - rank(b.status);
    if (diff !== 0) return diff;
    return b.dateStarted.localeCompare(a.dateStarted);
  });

  return cleaned.length > 0 ? cleaned : undefined;
}

export function getEffectivePainSeverity(entry: PainInjuryEntry): number {
  if (entry.checkins && entry.checkins.length > 0) {
    const sorted = [...entry.checkins].sort((a, b) => b.date.localeCompare(a.date));
    return clampSeverity(sorted[0].severity1to10, entry.severity1to10);
  }
  return clampSeverity(entry.severity1to10, 5);
}

export function getActiveAndImprovingInjuries(
  painInjuries: PainInjuryEntry[] = [],
): PainInjuryEntry[] {
  return (painInjuries ?? []).filter(
    (entry) => entry.status === 'active' || entry.status === 'improving',
  );
}

export type ExerciseInjuryRiskLevel = 'safe' | 'caution' | 'blocked';

export interface ExerciseInjuryEvaluation {
  exerciseTitle: string;
  risk: ExerciseInjuryRiskLevel;
  loadCapMultiplier: number; // 1.0 = no cap, 0.8 = -20%, 0 = swap/skip
  maxRpe: number | null;
  matchingEntries: PainInjuryEntry[];
  reasonsBg: string[];
  safeAlternatives: string[];
  warmupNotes: string[];
}

function matchesTriggerExercise(exerciseTitle: string, triggers: string[]): string | null {
  const normTitle = normalizeText(exerciseTitle);
  if (!normTitle) return null;
  for (const trigger of triggers) {
    const normTrigger = normalizeText(trigger);
    if (!normTrigger || normTrigger.length < 3) continue;
    if (
      normTitle === normTrigger ||
      normTitle.includes(normTrigger) ||
      normTrigger.includes(normTitle)
    ) {
      return trigger;
    }
  }
  return null;
}

function matchesAnyKeyword(normTitle: string, keywords: string[]): boolean {
  return keywords.some((kw) => normTitle.includes(kw));
}

function classifyZoneStressForExercise(
  exerciseTitle: string,
  zone: PainInjuryZone,
  customExerciseMappings?: CustomExerciseMappings,
): 'high' | 'moderate' | 'none' {
  const meta = PAIN_ZONE_META[zone];
  const normTitle = normalizeText(exerciseTitle);
  if (!normTitle) return 'none';

  if (matchesAnyKeyword(normTitle, meta.highStressKeywords)) {
    return 'high';
  }
  if (matchesAnyKeyword(normTitle, meta.moderateStressKeywords)) {
    return 'moderate';
  }

  // Fallback to exerciseMuscleEngine primary/secondary muscles
  const profile = resolveExerciseMuscles(exerciseTitle, customExerciseMappings);
  if (profile.primary.some((m) => meta.highStressMuscles.includes(m))) {
    return 'high';
  }
  if (profile.secondary.some((m) => meta.highStressMuscles.includes(m))) {
    return 'moderate';
  }

  return 'none';
}

/**
 * Evaluates a single exercise against all active & improving PainInjuryEntry records.
 * Pure, deterministic, 100% local anti-injury guard.
 */
export function evaluateExerciseAgainstInjuries(
  exerciseTitle: string,
  painInjuries: PainInjuryEntry[] = [],
  customExerciseMappings?: CustomExerciseMappings,
): ExerciseInjuryEvaluation {
  const relevant = getActiveAndImprovingInjuries(painInjuries);
  if (relevant.length === 0 || !exerciseTitle.trim()) {
    return {
      exerciseTitle,
      risk: 'safe',
      loadCapMultiplier: 1,
      maxRpe: null,
      matchingEntries: [],
      reasonsBg: [],
      safeAlternatives: [],
      warmupNotes: [],
    };
  }

  let risk: ExerciseInjuryRiskLevel = 'safe';
  let loadCapMultiplier = 1;
  let maxRpe: number | null = null;
  const matchingEntries: PainInjuryEntry[] = [];
  const reasonsBg: string[] = [];
  const warmupSet = new Set<string>();
  const altSet = new Set<string>();

  const promoteRisk = (next: ExerciseInjuryRiskLevel) => {
    if (next === 'blocked') risk = 'blocked';
    else if (next === 'caution' && risk === 'safe') risk = 'caution';
  };

  const applyCap = (mult: number, rpe: number | null) => {
    loadCapMultiplier = Math.min(loadCapMultiplier, mult);
    if (rpe !== null) {
      maxRpe = maxRpe === null ? rpe : Math.min(maxRpe, rpe);
    }
  };

  for (const entry of relevant) {
    const severity = getEffectivePainSeverity(entry);
    const meta = PAIN_ZONE_META[entry.zone];
    const zoneSideLabel = `${meta.shortBg} (${PAIN_SIDE_LABELS[entry.side].toLowerCase()}, ${severity}/10)`;
    const matchedTrigger = matchesTriggerExercise(exerciseTitle, entry.triggerExercises);

    if (matchedTrigger) {
      matchingEntries.push(entry);
      const isSevereOrSharp =
        entry.status === 'active' &&
        (severity >= 5 || entry.painType === 'sharp' || entry.painType === 'tendon_pull');

      if (isSevereOrSharp) {
        promoteRisk('blocked');
        applyCap(0, 6);
        reasonsBg.push(
          `Записано като тригер за ${zoneSideLabel} (${PAIN_TYPE_LABELS[entry.painType].toLowerCase()}) → препоръчителна замяна днес.`,
        );
      } else {
        promoteRisk('caution');
        applyCap(entry.status === 'active' ? 0.8 : 0.88, 7);
        reasonsBg.push(
          `Тригер в дневника за ${zoneSideLabel} (${PAIN_STATUS_LABELS[entry.status].toLowerCase()}) → намали тежестта и пази контрол.`,
        );
      }

      if (entry.rehabOrWarmupNote) warmupSet.add(entry.rehabOrWarmupNote);
      else warmupSet.add(meta.defaultRehabWarmupBg);
      meta.safeAlternatives.forEach((alt) => altSet.add(alt));
      continue;
    }

    const stress = classifyZoneStressForExercise(
      exerciseTitle,
      entry.zone,
      customExerciseMappings,
    );
    if (stress === 'none') continue;

    if (stress === 'high') {
      matchingEntries.push(entry);
      const shouldBlock =
        entry.status === 'active' &&
        (severity >= 7 ||
          (severity >= 5 && (entry.painType === 'sharp' || entry.painType === 'tendon_pull')));

      if (shouldBlock) {
        promoteRisk('blocked');
        applyCap(0, 6);
        reasonsBg.push(
          `Висок стрес върху ${zoneSideLabel} (${PAIN_TYPE_LABELS[entry.painType].toLowerCase()}) → по-добре замени с щадяща алтернатива.`,
        );
      } else if (entry.status === 'active' && severity >= 4) {
        promoteRisk('caution');
        applyCap(0.8, 7);
        reasonsBg.push(
          `Директно натоварва ${zoneSideLabel} → ограничи тежестта до ~80% и макс. RPE 7.`,
        );
      } else {
        promoteRisk('caution');
        applyCap(0.9, 7.5);
        reasonsBg.push(
          `Зона ${zoneSideLabel} е в режим „${PAIN_STATUS_LABELS[entry.status]}“ → прогресирай внимателно (до RPE 7.5).`,
        );
      }

      if (entry.rehabOrWarmupNote) warmupSet.add(entry.rehabOrWarmupNote);
      else warmupSet.add(meta.defaultRehabWarmupBg);
      meta.safeAlternatives.forEach((alt) => altSet.add(alt));
    } else if (stress === 'moderate' && entry.status === 'active' && severity >= 4) {
      matchingEntries.push(entry);
      promoteRisk('caution');
      applyCap(severity >= 6 ? 0.85 : 0.92, severity >= 6 ? 7.5 : 8);
      reasonsBg.push(
        `Умерено натоварване върху ${zoneSideLabel} → тествай в загрявката и спри при дискомфорт > 3/10.`,
      );
      if (entry.rehabOrWarmupNote) warmupSet.add(entry.rehabOrWarmupNote);
      else warmupSet.add(meta.defaultRehabWarmupBg);
      meta.safeAlternatives.forEach((alt) => altSet.add(alt));
    }
  }

  // Filter out alternatives that match the exercise itself or an explicit active trigger
  const normCurrent = normalizeText(exerciseTitle);
  const allActiveTriggers = relevant.flatMap((e) => e.triggerExercises);
  const safeAlternatives = Array.from(altSet)
    .filter((alt) => {
      const normAlt = normalizeText(alt);
      if (normAlt === normCurrent) return false;
      if (matchesTriggerExercise(alt, allActiveTriggers)) return false;
      return true;
    })
    .slice(0, 4);

  return {
    exerciseTitle,
    risk,
    loadCapMultiplier,
    maxRpe,
    matchingEntries,
    reasonsBg,
    safeAlternatives,
    warmupNotes: Array.from(warmupSet),
  };
}

// ============================================================================
// 21-ДНЕВЕН МОНИТОР ЗА СТАВИ И СУХОЖИЛИЯ (КОЛАГЕНОВ ЦИКЪЛ)
// ============================================================================

export interface JointClusterStatus {
  id: JointClusterId;
  labelBg: string;
  stressScore: number; // 0-100
  workingSets21d: number;
  heavySets21d: number;
  activeInjuriesCount: number;
  maxPainSeverity: number;
  status: 'green' | 'caution' | 'overload';
  noteBg: string;
}

export interface JointTendon21DayReport {
  cycleWindowDays: 21;
  anchorDate: string;
  overallStressScore: number; // 0-100
  status: 'green' | 'caution' | 'overload';
  statusLabelBg: string;
  headlineBg: string;
  recommendationBg: string;
  workouts21d: number;
  totalWorkingSets21d: number;
  heavySets21d: number;
  activePainCount: number;
  improvingPainCount: number;
  resolvedPainCount: number;
  clusters: JointClusterStatus[];
}

function parseYmdMs(ymd: string): number | null {
  if (!isValidYmd(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function daysBetween(olderYmd: string, newerYmd: string): number | null {
  const a = parseYmdMs(olderYmd);
  const b = parseYmdMs(newerYmd);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000);
}

const CLUSTER_META: Record<
  JointClusterId,
  { labelBg: string; zones: PainInjuryZone[]; heavyThreshold21d: number }
> = {
  shoulders_chest: {
    labelBg: 'Рамене & Гръдна капсула',
    zones: ['shoulder', 'chest_pec'],
    heavyThreshold21d: 26,
  },
  elbows_wrists: {
    labelBg: 'Лакти & Китки',
    zones: ['elbow', 'wrist'],
    heavyThreshold21d: 28,
  },
  spine_lower_back: {
    labelBg: 'Кръст & Гръбнак',
    zones: ['lower_back', 'upper_back_neck'],
    heavyThreshold21d: 22,
  },
  knees_hips_ankles: {
    labelBg: 'Колене, Таз & Глезени',
    zones: ['knee', 'hip', 'ankle'],
    heavyThreshold21d: 26,
  },
};

const CLUSTER_ORDER: JointClusterId[] = [
  'shoulders_chest',
  'elbows_wrists',
  'spine_lower_back',
  'knees_hips_ankles',
];

function classifyExerciseClusters(
  exerciseTitle: string,
  customExerciseMappings?: CustomExerciseMappings,
): JointClusterId[] {
  const hits = new Set<JointClusterId>();
  const norm = normalizeText(exerciseTitle);

  for (const clusterId of CLUSTER_ORDER) {
    for (const zone of CLUSTER_META[clusterId].zones) {
      const zMeta = PAIN_ZONE_META[zone];
      if (matchesAnyKeyword(norm, zMeta.highStressKeywords)) {
        hits.add(clusterId);
      }
    }
  }

  const profile = resolveExerciseMuscles(exerciseTitle, customExerciseMappings);
  for (const muscle of profile.primary) {
    if (muscle === 'front_delts' || muscle === 'side_delts' || muscle === 'chest') {
      hits.add('shoulders_chest');
    }
    if (muscle === 'biceps' || muscle === 'triceps' || muscle === 'forearms') {
      hits.add('elbows_wrists');
    }
    if (muscle === 'lower_back' || muscle === 'traps_upper_back' || muscle === 'lats') {
      hits.add('spine_lower_back');
    }
    if (
      muscle === 'quads' ||
      muscle === 'hamstrings' ||
      muscle === 'glutes' ||
      muscle === 'calves'
    ) {
      hits.add('knees_hips_ankles');
    }
  }

  return Array.from(hits);
}

/**
 * Computes the 21-day Joint & Tendon Stress Cycle monitor.
 * Muscles recover in 48-72h, while tendons & ligaments remodel over ~21 days.
 */
export function compute21DayJointTendonMonitor(params: {
  hevyWorkouts: HevyWorkout[];
  dailyLogs?: DailyBiometricLog[];
  painInjuries?: PainInjuryEntry[];
  todayKey: string;
  customExerciseMappings?: CustomExerciseMappings;
}): JointTendon21DayReport {
  const {
    hevyWorkouts,
    dailyLogs = [],
    painInjuries = [],
    todayKey,
    customExerciseMappings,
  } = params;

  const recentWorkouts = hevyWorkouts.filter((w) => {
    const diff = daysBetween(w.date, todayKey);
    return diff !== null && diff >= 0 && diff < 21;
  });

  const workingSetsByCluster: Record<JointClusterId, number> = {
    shoulders_chest: 0,
    elbows_wrists: 0,
    spine_lower_back: 0,
    knees_hips_ankles: 0,
  };
  const heavySetsByCluster: Record<JointClusterId, number> = {
    shoulders_chest: 0,
    elbows_wrists: 0,
    spine_lower_back: 0,
    knees_hips_ankles: 0,
  };

  let totalWorkingSets21d = 0;
  let heavySets21d = 0;

  for (const workout of recentWorkouts) {
    for (const ex of workout.exercises) {
      const workingSets = ex.sets.filter((s) => {
        const t = (s.setType ?? 'normal').toLowerCase();
        return t !== 'warmup';
      });
      if (workingSets.length === 0) continue;

      const heavyInExercise = workingSets.filter((s) => {
        const isHighRpe = typeof s.rpe === 'number' && s.rpe >= 8.5;
        const isLowRepHeavy =
          typeof s.weightKg === 'number' &&
          s.weightKg > 0 &&
          typeof s.reps === 'number' &&
          s.reps > 0 &&
          s.reps <= 6;
        const isFailure = (s.setType ?? '').toLowerCase() === 'failure';
        return isHighRpe || isLowRepHeavy || isFailure;
      }).length;

      totalWorkingSets21d += workingSets.length;
      heavySets21d += heavyInExercise;

      const clusters = classifyExerciseClusters(ex.title, customExerciseMappings);
      for (const cid of clusters) {
        workingSetsByCluster[cid] += workingSets.length;
        heavySetsByCluster[cid] += heavyInExercise;
      }
    }
  }

  // Sleep recovery modifier over last 14-21 days
  const recentLogs = dailyLogs.filter((l) => {
    const diff = daysBetween(l.date, todayKey);
    return diff !== null && diff >= 0 && diff < 21;
  });
  const sleepHoursSamples = recentLogs
    .map((l) => l.sleepHours)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const avgSleep21d =
    sleepHoursSamples.length > 0
      ? sleepHoursSamples.reduce((s, v) => s + v, 0) / sleepHoursSamples.length
      : null;
  const sleepPenalty = avgSleep21d !== null && avgSleep21d < 6.5 ? 10 : avgSleep21d !== null && avgSleep21d < 7.0 ? 5 : 0;

  let activePainCount = 0;
  let improvingPainCount = 0;
  let resolvedPainCount = 0;
  for (const entry of painInjuries) {
    if (entry.status === 'active') activePainCount += 1;
    else if (entry.status === 'improving') improvingPainCount += 1;
    else resolvedPainCount += 1;
  }

  const clusters: JointClusterStatus[] = CLUSTER_ORDER.map((cid) => {
    const meta = CLUSTER_META[cid];
    const workSets = workingSetsByCluster[cid];
    const heavySets = heavySetsByCluster[cid];

    const matchingPains = painInjuries.filter(
      (p) =>
        (p.status === 'active' || p.status === 'improving') &&
        meta.zones.includes(p.zone),
    );
    const activeInCluster = matchingPains.filter((p) => p.status === 'active');
    const maxPainSeverity = matchingPains.reduce(
      (max, p) => Math.max(max, getEffectivePainSeverity(p)),
      0,
    );

    // Mechanical tendon load score (0-68) + Pain penalty (up to +55) + sleep penalty
    const mechScore = Math.min(
      68,
      Math.round((heavySets / meta.heavyThreshold21d) * 48 + (workSets / (meta.heavyThreshold21d * 3.5)) * 20),
    );
    const painPenalty =
      activeInCluster.length > 0
        ? Math.round(20 + maxPainSeverity * 4.5)
        : matchingPains.length > 0
          ? Math.round(10 + maxPainSeverity * 2.5)
          : 0;

    const stressScore = Math.min(100, mechScore + painPenalty + (workSets > 0 ? sleepPenalty : 0));
    const status: 'green' | 'caution' | 'overload' =
      stressScore >= 70 || (activeInCluster.length > 0 && maxPainSeverity >= 6)
        ? 'overload'
        : stressScore >= 45 || matchingPains.length > 0
          ? 'caution'
          : 'green';

    let noteBg = 'Стабилен 21-дневен колагенов тонус.';
    if (activeInCluster.length > 0) {
      noteBg = `Активна болка (${maxPainSeverity}/10) — избягвай тригерите и дръж изометрия/контрол.`;
    } else if (matchingPains.length > 0) {
      noteBg = `Възстановяваща се зона (${maxPainSeverity}/10) — увеличавай тежестта плавно.`;
    } else if (status === 'overload') {
      noteBg = `Висока плътност на тежки серии (${heavySets} за 21 д.) — обмисли 4–7 дни облекчение.`;
    } else if (status === 'caution') {
      noteBg = `Натрупано натоварване (${workSets} сер. / ${heavySets} тежки за 21 д.) — пази техниката.`;
    }

    return {
      id: cid,
      labelBg: meta.labelBg,
      stressScore,
      workingSets21d: workSets,
      heavySets21d: heavySets,
      activeInjuriesCount: activeInCluster.length,
      maxPainSeverity,
      status,
      noteBg,
    };
  });

  // Also factor any active pain in 'other' zone
  const otherActivePains = painInjuries.filter(
    (p) => p.zone === 'other' && (p.status === 'active' || p.status === 'improving'),
  );
  const otherMaxSev = otherActivePains.reduce(
    (m, p) => Math.max(m, getEffectivePainSeverity(p)),
    0,
  );

  const maxClusterScore = clusters.reduce((m, c) => Math.max(m, c.stressScore), 0);
  const avgClusterScore =
    clusters.length > 0
      ? Math.round(clusters.reduce((s, c) => s + c.stressScore, 0) / clusters.length)
      : 0;
  const overallStressScore = Math.min(
    100,
    Math.max(
      Math.round(maxClusterScore * 0.65 + avgClusterScore * 0.35),
      otherActivePains.length > 0 ? Math.min(100, 35 + otherMaxSev * 5) : 0,
    ),
  );

  const hasHighActivePain = painInjuries.some(
    (p) => p.status === 'active' && getEffectivePainSeverity(p) >= 6,
  );
  const status: 'green' | 'caution' | 'overload' =
    overallStressScore >= 70 || hasHighActivePain
      ? 'overload'
      : overallStressScore >= 45 || activePainCount > 0 || improvingPainCount > 0
        ? 'caution'
        : 'green';

  const statusLabelBg =
    status === 'overload'
      ? 'Висок ставен стрес'
      : status === 'caution'
        ? 'Повишено внимание'
        : 'Здрави стави и сухожилия';

  const headlineBg =
    status === 'overload'
      ? `21-дневен цикъл: Сухожилията са под висок стрес (${overallStressScore}/100)`
      : status === 'caution'
        ? `21-дневен цикъл: Умерено натоварване на ставите (${overallStressScore}/100)`
        : `21-дневен цикъл: Ставите и сухожилията са в зелената зона (${overallStressScore}/100)`;

  const recommendationBg =
    status === 'overload'
      ? 'Сухожилията се адаптират по-бавно от мускулите (~21 дни). Намали тежките серии на RPE ≥ 8.5, активирай Анти-травма филтъра в Hevy и включи изометрична загрявка.'
      : status === 'caution'
        ? 'Следи сигналите в проблемните зони. Поддържай контрол в ексцентричната фаза и избягвай резки скокове в тежестта над +2.5 kg.'
        : 'Добър баланс между тежки серии и време за колагеново възстановяване. Можеш да прогресираш по стандартния план.';

  return {
    cycleWindowDays: 21,
    anchorDate: todayKey,
    overallStressScore,
    status,
    statusLabelBg,
    headlineBg,
    recommendationBg,
    workouts21d: recentWorkouts.length,
    totalWorkingSets21d,
    heavySets21d,
    activePainCount,
    improvingPainCount,
    resolvedPainCount,
    clusters,
  };
}

// ============================================================================
// ФОРМАТИРАНЕ ЗА LIVE AI COACH, VITALS И GEMINI EXPORTER
// ============================================================================

export function formatActiveInjuriesContext(
  painInjuries: PainInjuryEntry[] = [],
): string {
  const active = getActiveAndImprovingInjuries(painInjuries);
  if (active.length === 0) return '';

  const parts = active.map((entry) => {
    const sev = getEffectivePainSeverity(entry);
    const meta = PAIN_ZONE_META[entry.zone];
    const triggers =
      entry.triggerExercises.length > 0
        ? `, тригери: ${entry.triggerExercises.join(', ')}`
        : '';
    const rehab = entry.rehabOrWarmupNote ? `, рехаб: ${entry.rehabOrWarmupNote}` : '';
    return `${meta.shortBg} (${PAIN_SIDE_LABELS[entry.side]}, ${PAIN_STATUS_LABELS[entry.status]}, болка ${sev}/10, ${PAIN_TYPE_LABELS[entry.painType]}${triggers}${rehab})`;
  });

  return `АКТИВНИ БОЛКИ/СТАВНИ СИГНАЛИ (${active.length}): ${parts.join(' | ')}`;
}
