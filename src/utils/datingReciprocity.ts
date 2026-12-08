import type {
  DatingInteractionEffortLevel,
  DatingInteractionInitiator,
  DatingInteractionMeetupSuggestion,
  DatingProfileInteraction,
} from '../types/fitness';

export type ReciprocityStatus =
  | 'no_data'
  | 'balanced'
  | 'slightly_me'
  | 'over_investing'
  | 'her_leading';

export interface ReciprocitySummary {
  totalCount: number;
  mySharePct: number;
  herSharePct: number;
  status: ReciprocityStatus;
  statusLabel: string;
  summaryText: string;
  consecutiveOneSidedCount: number;
  shouldPullHandbrake: boolean;
  handbrakeMessage: string | null;
  initiatorCounts: Record<DatingInteractionInitiator, number>;
  meetupCounts: Record<DatingInteractionMeetupSuggestion, number>;
  effortCounts: Record<DatingInteractionEffortLevel, number>;
}

export const HANDBRAKE_WARNING_MESSAGE =
  'Внимание: 3 поредни хода са само от теб — дръпни ръчната и остави пространство';

export const INITIATOR_LABELS: Record<DatingInteractionInitiator, string> = {
  me: 'Аз',
  her: 'Тя',
  mutual: 'Взаимно',
};

export const MEETUP_SUGGESTION_LABELS: Record<
  DatingInteractionMeetupSuggestion,
  string
> = {
  me: 'Аз',
  her: 'Тя',
  none: 'Няма',
};

export const EFFORT_LEVEL_LABELS: Record<DatingInteractionEffortLevel, string> = {
  low: 'Ниска',
  balanced: 'Балансирана',
  chasing: 'Прекалена',
};

/**
 * Sorts interactions newest-first by date (YYYY-MM-DD), preserving existing array
 * order (newest prepended first) for same-day entries.
 */
export function sortInteractionsNewestFirst(
  interactions: DatingProfileInteraction[] = [],
): DatingProfileInteraction[] {
  return interactions
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const dateCmp = b.item.date.localeCompare(a.item.date);
      return dateCmp !== 0 ? dateCmp : a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

export function isOneSidedOrChasingInteraction(
  interaction: DatingProfileInteraction,
): boolean {
  return interaction.initiator === 'me' || interaction.effortLevel === 'chasing';
}

/**
 * Pure computational Reciprocity & Effort Gauge for a dating profile.
 * Evaluates who initiates, who proposes meetups, and effort balance to return
 * a transparent % split (e.g., 50% Ти / 50% Тя vs 80% Ти / 20% Тя) and checks
 * whether the latest 3 consecutive interactions are one-sided or chasing.
 */
export function computeReciprocitySummary(
  interactions: DatingProfileInteraction[] = [],
): ReciprocitySummary {
  const initiatorCounts: Record<DatingInteractionInitiator, number> = {
    me: 0,
    her: 0,
    mutual: 0,
  };
  const meetupCounts: Record<DatingInteractionMeetupSuggestion, number> = {
    me: 0,
    her: 0,
    none: 0,
  };
  const effortCounts: Record<DatingInteractionEffortLevel, number> = {
    low: 0,
    balanced: 0,
    chasing: 0,
  };

  if (!Array.isArray(interactions) || interactions.length === 0) {
    return {
      totalCount: 0,
      mySharePct: 50,
      herSharePct: 50,
      status: 'no_data',
      statusLabel: 'Няма записани ходове',
      summaryText:
        'Запиши първия важен контакт или среща, за да следиш реалния баланс на инициативата.',
      consecutiveOneSidedCount: 0,
      shouldPullHandbrake: false,
      handbrakeMessage: null,
      initiatorCounts,
      meetupCounts,
      effortCounts,
    };
  }

  const ordered = sortInteractionsNewestFirst(interactions);

  let myPoints = 0;
  let herPoints = 0;

  for (const entry of ordered) {
    initiatorCounts[entry.initiator] += 1;
    meetupCounts[entry.suggestedMeetup] += 1;
    effortCounts[entry.effortLevel] += 1;

    // 1. Initiation weight (2 pts)
    if (entry.initiator === 'me') {
      myPoints += 2;
    } else if (entry.initiator === 'her') {
      herPoints += 2;
    } else {
      myPoints += 1;
      herPoints += 1;
    }

    // 2. Meetup proposal weight (1.5 pts)
    if (entry.suggestedMeetup === 'me') {
      myPoints += 1.5;
    } else if (entry.suggestedMeetup === 'her') {
      herPoints += 1.5;
    }

    // 3. Effort calibration weight (1.5 pts)
    if (entry.effortLevel === 'chasing') {
      myPoints += 1.5;
    } else if (entry.effortLevel === 'balanced') {
      myPoints += 0.5;
      herPoints += 0.5;
    } else {
      // 'low' effort from user leaves room for her investment
      herPoints += 0.5;
    }
  }

  const totalPoints = myPoints + herPoints;
  const mySharePct =
    totalPoints > 0 ? Math.round((myPoints / totalPoints) * 100) : 50;
  const herSharePct = 100 - mySharePct;

  // Count consecutive newest entries where user initiated alone or chased
  let consecutiveOneSidedCount = 0;
  for (const entry of ordered) {
    if (isOneSidedOrChasingInteraction(entry)) {
      consecutiveOneSidedCount += 1;
    } else {
      break;
    }
  }

  const shouldPullHandbrake = consecutiveOneSidedCount >= 3;

  let status: ReciprocityStatus;
  let statusLabel: string;
  let summaryText: string;

  if (shouldPullHandbrake || mySharePct >= 70) {
    status = 'over_investing';
    statusLabel = 'Прекалена инвестиция';
    summaryText = `Поемаш ${mySharePct}% от динамиката. Забави темпото и дай шанс тя да направи следващата стъпка.`;
  } else if (mySharePct >= 58) {
    status = 'slightly_me';
    statusLabel = 'Леко водиш ти';
    summaryText = `Водиш умерено (${mySharePct}% / ${herSharePct}%). Дръж ходовете си кратки и оставяй пространство за нейна инициатива.`;
  } else if (mySharePct <= 38) {
    status = 'her_leading';
    statusLabel = 'Силна инициатива от нея';
    summaryText = `Тя инвестира активно (${herSharePct}%). Отвърни спокойно с ясно предложение за среща, без да се отдалечаваш излишно.`;
  } else {
    status = 'balanced';
    statusLabel = 'Здравословен баланс';
    summaryText = `Двупосочна динамика (${mySharePct}% Ти / ${herSharePct}% Тя) с реципрочен интерес.`;
  }

  return {
    totalCount: ordered.length,
    mySharePct,
    herSharePct,
    status,
    statusLabel,
    summaryText,
    consecutiveOneSidedCount,
    shouldPullHandbrake,
    handbrakeMessage: shouldPullHandbrake ? HANDBRAKE_WARNING_MESSAGE : null,
    initiatorCounts,
    meetupCounts,
    effortCounts,
  };
}
