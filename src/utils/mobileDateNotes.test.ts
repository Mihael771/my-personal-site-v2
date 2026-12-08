import test from 'node:test';
import assert from 'node:assert/strict';
import type { DailyBiometricLog, DatingProfile } from '../types/fitness';
import { buildMobileNotesChecklist } from './mobileDateNotes';
import { buildExternalGeminiPacket, sanitizeDatingProfiles } from './liveAiCoach';
import { parseDiaryPayload } from './fitnessMath';

test('buildMobileNotesChecklist includes 20-second checklist and detects caffeine/nicotine today', () => {
  const dailyLogs: DailyBiometricLog[] = [
    {
      date: '2026-12-08',
      completedHabits: ['2 еспресо кафе сутринта', 'IQOS никотин'],
      sleepHours: 7.4,
      hrv: 62,
    },
  ];

  const result = buildMobileNotesChecklist({
    dailyLogs,
    todayKey: '2026-12-08',
    selectedProfile: null,
  });

  assert.equal(result.hasActiveStimulants, true);
  assert.deepEqual(result.detectedStimulants, ['кофеин', 'никотин']);
  assert.match(result.text, /20-СЕКУНДЕН ЧЕКЛИСТ/);
  assert.match(result.text, /5с бавно вдишване/);
  assert.match(result.text, /7–8\/10/);
  assert.match(result.text, /10–15 мин/);
  assert.match(result.text, /кофеин \+ никотин/);
  assert.match(result.text, /вода/);
  assert.equal(result.profileLine, null);
});

test('buildMobileNotesChecklist detects vascularStressors flag and short sleep fallback', () => {
  const vascularRes = buildMobileNotesChecklist({
    dailyLogs: [
      {
        date: '2026-12-08',
        completedHabits: [],
        vascularStressors: true,
        sleepHours: 7.5,
      },
    ],
    todayKey: '2026-12-08',
  });
  assert.equal(vascularRes.hasActiveStimulants, true);
  assert.match(vascularRes.dynamicBiometricsLine, /съдови стресори/);

  const shortSleepRes = buildMobileNotesChecklist({
    dailyLogs: [
      {
        date: '2026-12-08',
        completedHabits: [],
        sleepHours: 5.5,
      },
    ],
    todayKey: '2026-12-08',
  });
  assert.equal(shortSleepRes.hasActiveStimulants, false);
  assert.match(shortSleepRes.dynamicBiometricsLine, /по-кратък сън \(5\.5 ч\)/);
});

test('buildMobileNotesChecklist appends selected profile stage and first memory line without leaking intimacyNotes', () => {
  const profile: DatingProfile = {
    id: 'dp_elena',
    name: 'Елена',
    stage: 'Регулярни срещи',
    memoryContext: '- Обича тихи джаз барове и сухо бяло вино\n- Втори ред памет',
    intimacyNotes: 'СТРОГО ЛИЧНО: бавно темпо и топла светлина',
    updatedAt: '2026-12-08T10:00:00.000Z',
  };

  const result = buildMobileNotesChecklist({
    dailyLogs: [
      {
        date: '2026-12-08',
        completedHabits: [],
        sleepHours: 7.8,
        hrv: 68,
      },
    ],
    todayKey: '2026-12-08',
    selectedProfile: profile,
  });

  assert.equal(result.hasActiveStimulants, false);
  assert.ok(result.profileLine);
  assert.match(result.profileLine, /Елена \(Регулярни срещи\)/);
  assert.match(result.profileLine, /Обича тихи джаз барове/);
  assert.doesNotMatch(result.text, /Втори ред памет/);
  assert.doesNotMatch(result.text, /СТРОГО ЛИЧНО/);
});

test('DatingProfile.intimacyNotes round-trips through sanitizeDatingProfiles and parseDiaryPayload and never leaks into Gemini packet', () => {
  const legacyProfile = {
    id: 'dp_legacy',
    name: 'Мария',
    stage: 'Първи срещи',
    memoryContext: 'Запознахме се на изложба.',
    updatedAt: '2026-12-01T12:00:00.000Z',
  };

  const enrichedProfile: DatingProfile = {
    id: 'dp_enriched',
    name: 'Елена',
    stage: 'Връзка',
    memoryContext: 'Обича планински разходки.',
    intimacyNotes: '  Бавно темпо, мек тон, 15 мин aftercare.  ',
    updatedAt: '2026-12-08T12:00:00.000Z',
  };

  const sanitized = sanitizeDatingProfiles([legacyProfile, enrichedProfile]);
  assert.ok(sanitized);
  assert.equal(sanitized.length, 2);
  assert.equal(sanitized[0].intimacyNotes, undefined);
  assert.equal(
    sanitized[1].intimacyNotes,
    'Бавно темпо, мек тон, 15 мин aftercare.',
  );

  const parsed = parseDiaryPayload(
    JSON.stringify({
      version: 3,
      logs: [],
      dailyLogs: [],
      datingProfiles: sanitized,
    }),
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.state?.datingProfiles?.length, 2);
  assert.equal(parsed.state?.datingProfiles?.[0].intimacyNotes, undefined);
  assert.equal(
    parsed.state?.datingProfiles?.[1].intimacyNotes,
    'Бавно темпо, мек тон, 15 мин aftercare.',
  );

  const packet = buildExternalGeminiPacket({
    type: 'dating',
    mode: 'full',
    dailyLogs: [],
    profile: parsed.state?.datingProfiles?.[1],
    userDraftText: 'Как да планирам петък вечер?',
    requestSyncSummary: false,
  });
  assert.doesNotMatch(packet, /15 мин aftercare/);
  assert.match(packet, /Обича планински разходки/);
});
