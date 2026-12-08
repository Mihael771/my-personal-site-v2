import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatingProfile, DatingProfileInteraction } from '../types/fitness';
import {
  HANDBRAKE_WARNING_MESSAGE,
  computeReciprocitySummary,
} from './datingReciprocity';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';
import { buildExternalGeminiPacket, sanitizeDatingProfiles } from './liveAiCoach';

test('computeReciprocitySummary calculates balanced 50/50 split and skewed over-investment split', () => {
  const balancedInteractions: DatingProfileInteraction[] = [
    {
      id: 'i1',
      date: '2026-12-06',
      initiator: 'her',
      suggestedMeetup: 'her',
      effortLevel: 'balanced',
    },
    {
      id: 'i2',
      date: '2026-12-04',
      initiator: 'me',
      suggestedMeetup: 'me',
      effortLevel: 'balanced',
    },
  ];
  const balanced = computeReciprocitySummary(balancedInteractions);
  assert.equal(balanced.totalCount, 2);
  assert.equal(balanced.mySharePct, 50);
  assert.equal(balanced.herSharePct, 50);
  assert.equal(balanced.status, 'balanced');
  assert.equal(balanced.shouldPullHandbrake, false);
  assert.equal(balanced.handbrakeMessage, null);

  const skewedInteractions: DatingProfileInteraction[] = [
    {
      id: 's1',
      date: '2026-12-07',
      initiator: 'me',
      suggestedMeetup: 'me',
      effortLevel: 'chasing',
    },
    {
      id: 's2',
      date: '2026-12-05',
      initiator: 'me',
      suggestedMeetup: 'none',
      effortLevel: 'balanced',
    },
    {
      id: 's3',
      date: '2026-12-02',
      initiator: 'her',
      suggestedMeetup: 'none',
      effortLevel: 'low',
    },
  ];
  const skewed = computeReciprocitySummary(skewedInteractions);
  assert.ok(skewed.mySharePct >= 70);
  assert.equal(skewed.mySharePct + skewed.herSharePct, 100);
  assert.equal(skewed.status, 'over_investing');
  assert.equal(skewed.shouldPullHandbrake, false); // only 2 consecutive one-sided
});

test('computeReciprocitySummary triggers exact handbrake warning on 3 consecutive me-initiated or chasing interactions', () => {
  const chasingStreak: DatingProfileInteraction[] = [
    {
      id: 'c3',
      date: '2026-12-07',
      initiator: 'mutual',
      suggestedMeetup: 'me',
      effortLevel: 'chasing',
    },
    {
      id: 'c2',
      date: '2026-12-05',
      initiator: 'me',
      suggestedMeetup: 'me',
      effortLevel: 'balanced',
    },
    {
      id: 'c1',
      date: '2026-12-03',
      initiator: 'me',
      suggestedMeetup: 'none',
      effortLevel: 'low',
    },
    {
      id: 'c0',
      date: '2026-12-01',
      initiator: 'her',
      suggestedMeetup: 'her',
      effortLevel: 'balanced',
    },
  ];

  const report = computeReciprocitySummary(chasingStreak);
  assert.equal(report.consecutiveOneSidedCount, 3);
  assert.equal(report.shouldPullHandbrake, true);
  assert.equal(report.handbrakeMessage, HANDBRAKE_WARNING_MESSAGE);
  assert.equal(
    report.handbrakeMessage,
    'Внимание: 3 поредни хода са само от теб — дръпни ръчната и остави пространство',
  );

  // Adding a newer entry initiated by her resets the streak immediately
  const resetStreak = computeReciprocitySummary([
    {
      id: 'c4',
      date: '2026-12-08',
      initiator: 'her',
      suggestedMeetup: 'none',
      effortLevel: 'balanced',
    },
    ...chasingStreak,
  ]);
  assert.equal(resetStreak.consecutiveOneSidedCount, 0);
  assert.equal(resetStreak.shouldPullHandbrake, false);
});

test('datingProfiles.interactions round-trips through sanitizeDatingProfiles and parseDiaryPayload while remaining backward compatible', () => {
  const base = createInitialDiaryState();

  const legacyProfile: DatingProfile = {
    id: 'dp_legacy',
    name: 'Мария',
    stage: 'Запознанство',
    memoryContext: 'Стар профил без interactions',
  };

  const enrichedProfile: DatingProfile = {
    id: 'dp_new',
    name: 'Елена',
    stage: 'Първи срещи',
    memoryContext: 'Харесва джаз и разходки',
    interactions: [
      {
        id: 'int_1',
        date: '2026-12-07',
        initiator: 'her',
        suggestedMeetup: 'her',
        effortLevel: 'balanced',
        note: 'Писа първа и предложи вино в петък',
      },
    ],
  };

  const sanitized = sanitizeDatingProfiles([legacyProfile, enrichedProfile]);
  assert.equal(sanitized?.length, 2);
  assert.equal(sanitized?.[0].interactions, undefined);
  assert.equal(sanitized?.[1].interactions?.length, 1);
  assert.equal(sanitized?.[1].interactions?.[0].initiator, 'her');

  const parsed = parseDiaryPayload(
    JSON.stringify({
      ...base,
      datingProfiles: sanitized,
    }),
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.state?.datingProfiles?.[1].interactions?.length, 1);
  assert.equal(
    parsed.state?.datingProfiles?.[1].interactions?.[0].note,
    'Писа първа и предложи вино в петък',
  );

  // Full Gemini packet includes reciprocity summary when interactions exist
  const packet = buildExternalGeminiPacket({
    type: 'dating',
    mode: 'full',
    profile: parsed.state?.datingProfiles?.[1],
    dailyLogs: [],
  });
  assert.match(packet, /РЕЦИПРОЧНОСТ \(1 записа\):/);
});
