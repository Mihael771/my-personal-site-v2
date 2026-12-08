import type {
  DecisionCategory,
  DecisionLogEntry,
  DecisionMentalState,
  DecisionReviewDays,
} from '../types/fitness';

export interface DecisionOptionMeta<T extends string | number> {
  id: T;
  label: string;
  shortLabel: string;
}

export const DECISION_CATEGORY_OPTIONS: DecisionOptionMeta<DecisionCategory>[] = [
  { id: 'dating', label: 'Отношения / Жени', shortLabel: 'Отношения' },
  { id: 'training', label: 'Тренировки / Здраве', shortLabel: 'Тренировки' },
  { id: 'finance', label: 'Финанси / Покупки', shortLabel: 'Финанси' },
  { id: 'personal', label: 'Лично / Проекти', shortLabel: 'Лично' },
];

export const DECISION_CATEGORY_LABELS: Record<DecisionCategory, string> = {
  dating: 'Отношения / Жени',
  training: 'Тренировки / Здраве',
  finance: 'Финанси / Покупки',
  personal: 'Лично / Проекти',
};

export const DECISION_MENTAL_STATE_OPTIONS: DecisionOptionMeta<DecisionMentalState>[] = [
  { id: 'calm_logic', label: 'Спокоен и логичен', shortLabel: 'Спокоен' },
  { id: 'gut_feeling', label: 'Чиста интуиция', shortLabel: 'Интуиция' },
  {
    id: 'emotional_impulse',
    label: 'Под емоция / кортизол',
    shortLabel: 'Под емоция',
  },
];

export const DECISION_MENTAL_STATE_LABELS: Record<DecisionMentalState, string> = {
  calm_logic: 'Спокоен и логичен',
  gut_feeling: 'Чиста интуиция',
  emotional_impulse: 'Под емоция / кортизол',
};

export const DECISION_REVIEW_DAYS_OPTIONS: DecisionOptionMeta<DecisionReviewDays>[] = [
  { id: 7, label: '7 дни', shortLabel: '7д' },
  { id: 14, label: '14 дни', shortLabel: '14д' },
  { id: 30, label: '30 дни', shortLabel: '30д' },
];

const VALID_CATEGORIES = new Set<DecisionCategory>([
  'dating',
  'training',
  'finance',
  'personal',
]);
const VALID_MENTAL_STATES = new Set<DecisionMentalState>([
  'calm_logic',
  'gut_feeling',
  'emotional_impulse',
]);
const VALID_REVIEW_DAYS = new Set<DecisionReviewDays>([7, 14, 30]);

function isIsoDateKey(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

/**
 * Pure UTC-safe date shift (avoids circular dependency with fitnessMath.ts).
 */
export function addDaysToIsoDate(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function sanitizeDecisionLogs(raw: unknown): DecisionLogEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: DecisionLogEntry[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
    const date = isIsoDateKey(obj.date) ? obj.date.trim() : '';
    const decision =
      typeof obj.decision === 'string' ? obj.decision.trim().slice(0, 600) : '';
    const expectedOutcome =
      typeof obj.expectedOutcome === 'string'
        ? obj.expectedOutcome.trim().slice(0, 600)
        : '';

    if (!id || !date || !decision || !expectedOutcome || seenIds.has(id)) {
      continue;
    }

    const category: DecisionCategory = VALID_CATEGORIES.has(
      obj.category as DecisionCategory,
    )
      ? (obj.category as DecisionCategory)
      : 'personal';

    const mentalState: DecisionMentalState = VALID_MENTAL_STATES.has(
      obj.mentalState as DecisionMentalState,
    )
      ? (obj.mentalState as DecisionMentalState)
      : 'calm_logic';

    const rawReviewDays = Number(obj.reviewDays);
    const reviewDays: DecisionReviewDays = VALID_REVIEW_DAYS.has(
      rawReviewDays as DecisionReviewDays,
    )
      ? (rawReviewDays as DecisionReviewDays)
      : 14;

    const reviewDate = isIsoDateKey(obj.reviewDate)
      ? obj.reviewDate.trim()
      : addDaysToIsoDate(date, reviewDays);

    const actualOutcome =
      typeof obj.actualOutcome === 'string' && obj.actualOutcome.trim()
        ? obj.actualOutcome.trim().slice(0, 600)
        : undefined;

    const wasRight = typeof obj.wasRight === 'boolean' ? obj.wasRight : undefined;

    seenIds.add(id);
    cleaned.push({
      id,
      date,
      category,
      decision,
      expectedOutcome,
      mentalState,
      reviewDays,
      reviewDate,
      ...(actualOutcome !== undefined ? { actualOutcome } : {}),
      ...(wasRight !== undefined ? { wasRight } : {}),
    });
  }

  return cleaned.length > 0 ? cleaned.slice(0, 300) : undefined;
}

export function createDecisionLogEntry(params: {
  date: string;
  category: DecisionCategory;
  decision: string;
  expectedOutcome: string;
  mentalState: DecisionMentalState;
  reviewDays: DecisionReviewDays;
}): DecisionLogEntry | null {
  const cleanDecision = params.decision.trim().slice(0, 600);
  const cleanExpected = params.expectedOutcome.trim().slice(0, 600);
  if (!cleanDecision || !cleanExpected || !isIsoDateKey(params.date)) {
    return null;
  }

  return {
    id: `dec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    date: params.date,
    category: params.category,
    decision: cleanDecision,
    expectedOutcome: cleanExpected,
    mentalState: params.mentalState,
    reviewDays: params.reviewDays,
    reviewDate: addDaysToIsoDate(params.date, params.reviewDays),
  };
}

export interface DecisionAccuracyBucket {
  rightCount: number;
  totalCount: number;
  accuracyPct: number | null;
}

export interface DecisionJournalReport {
  totalCount: number;
  dueForReview: DecisionLogEntry[];
  upcoming: DecisionLogEntry[];
  reviewed: DecisionLogEntry[];
  overall: DecisionAccuracyBucket;
  calmOrGut: DecisionAccuracyBucket;
  calmLogic: DecisionAccuracyBucket;
  gutFeeling: DecisionAccuracyBucket;
  emotionalImpulse: DecisionAccuracyBucket;
  comparisonInsight: string;
}

function buildBucket(entries: DecisionLogEntry[]): DecisionAccuracyBucket {
  const totalCount = entries.length;
  const rightCount = entries.filter((e) => e.wasRight === true).length;
  const accuracyPct =
    totalCount > 0 ? Math.round((rightCount / totalCount) * 100) : null;
  return { rightCount, totalCount, accuracyPct };
}

/**
 * Pure computational accuracy & pending review analyzer for the Decision Journal.
 */
export function computeDecisionJournalReport(
  decisionLogs: DecisionLogEntry[] = [],
  todayKey: string,
): DecisionJournalReport {
  const dueForReview: DecisionLogEntry[] = [];
  const upcoming: DecisionLogEntry[] = [];
  const reviewed: DecisionLogEntry[] = [];

  for (const entry of decisionLogs) {
    if (entry.wasRight === undefined) {
      if (entry.reviewDate <= todayKey) {
        dueForReview.push(entry);
      } else {
        upcoming.push(entry);
      }
    } else {
      reviewed.push(entry);
    }
  }

  // Due for review: oldest due first; upcoming: soonest first; reviewed: newest first
  dueForReview.sort((a, b) => a.reviewDate.localeCompare(b.reviewDate));
  upcoming.sort((a, b) => a.reviewDate.localeCompare(b.reviewDate));
  reviewed.sort(
    (a, b) => b.reviewDate.localeCompare(a.reviewDate) || b.date.localeCompare(a.date),
  );

  const overall = buildBucket(reviewed);
  const calmLogic = buildBucket(
    reviewed.filter((e) => e.mentalState === 'calm_logic'),
  );
  const gutFeeling = buildBucket(
    reviewed.filter((e) => e.mentalState === 'gut_feeling'),
  );
  const calmOrGut = buildBucket(
    reviewed.filter(
      (e) => e.mentalState === 'calm_logic' || e.mentalState === 'gut_feeling',
    ),
  );
  const emotionalImpulse = buildBucket(
    reviewed.filter((e) => e.mentalState === 'emotional_impulse'),
  );

  let comparisonInsight: string;
  if (reviewed.length === 0) {
    comparisonInsight =
      dueForReview.length > 0
        ? `Имаш ${dueForReview.length} ${dueForReview.length === 1 ? 'решение' : 'решения'} за проверка — оцени реалния развой, за да калибрираш интуицията си.`
        : 'Запиши ключово решение за 30 сек — след 7, 14 или 30 дни ще проверим колко точна е била преценката ти.';
  } else if (
    calmOrGut.accuracyPct !== null &&
    emotionalImpulse.accuracyPct !== null
  ) {
    const diff = calmOrGut.accuracyPct - emotionalImpulse.accuracyPct;
    if (diff >= 15) {
      comparisonInsight = `На спокойна глава / интуиция си с +${diff}% по-точен (${calmOrGut.accuracyPct}% срещу ${emotionalImpulse.accuracyPct}% под емоция). Избягвай импулсивни ходове при висок кортизол.`;
    } else if (diff <= -15) {
      comparisonInsight = `Под емоция имаш ${emotionalImpulse.accuracyPct}% точност срещу ${calmOrGut.accuracyPct}% на спокойна глава — провери дали не преанализираш спокойните решения.`;
    } else {
      comparisonInsight = `Близка точност между спокойна глава / интуиция (${calmOrGut.accuracyPct}%) и емоционални решения (${emotionalImpulse.accuracyPct}%). Продължавай да събираш данни.`;
    }
  } else if (calmOrGut.accuracyPct !== null) {
    comparisonInsight = `Дотук всички проверени решения са на спокойна глава / интуиция (${calmOrGut.accuracyPct}% точност, ${calmOrGut.rightCount}/${calmOrGut.totalCount}).`;
  } else {
    comparisonInsight = `Проверените ти решения дотук са взети под емоция (${emotionalImpulse.accuracyPct}% точност, ${emotionalImpulse.rightCount}/${emotionalImpulse.totalCount}).`;
  }

  return {
    totalCount: decisionLogs.length,
    dueForReview,
    upcoming,
    reviewed,
    overall,
    calmOrGut,
    calmLogic,
    gutFeeling,
    emotionalImpulse,
    comparisonInsight,
  };
}
