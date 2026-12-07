import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  DailyBiometricLog,
  DatingProfile,
  HevyWorkout,
} from '../types/fitness';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';
import {
  DEFAULT_GEMINI_APP_URL,
  EXTERNAL_GEMINI_SYNC_SUMMARY_LINE,
  appendGeminiSummaryToProfile,
  buildExternalGeminiPacket,
  resolveExternalGeminiTargetUrl,
  sanitizeDatingProfiles,
  sanitizeExternalGeminiUrl,
} from './liveAiCoach';

const sampleLogs: DailyBiometricLog[] = [
  {
    date: '2026-12-05',
    sleepHours: 7.2,
    deepSleepSecs: 5400, // 90 min
    remSleepSecs: 6000, // 100 min
    sleepQuality: 4,
    hrv: 64,
    restingHr: 52,
    steps: 9800,
    sexCount: 1,
    libidoScore: 4,
    completedHabits: ['Кафе сутрин'],
  },
  {
    date: '2026-12-07',
    sleepHours: 7.8,
    deepSleepSecs: 6300, // 105 min
    remSleepSecs: 6600, // 110 min
    sleepQuality: 5,
    hrv: 72,
    restingHr: 50,
    steps: 11400,
    libidoScore: 5,
    morningErection: 'strong',
    completedHabits: ['Еспресо', 'Никотин пауч'],
  },
];

const sampleWorkouts: HevyWorkout[] = [
  {
    id: 'w1',
    title: 'Upper Strength',
    startTime: '2026-12-07T10:00:00Z',
    date: '2026-12-07',
    exercises: [
      {
        title: 'Weighted Pull Up',
        sets: [{ setIndex: 1, weightKg: 20, reps: 6 }],
        totalVolumeKg: 600,
        maxWeightKg: 20,
      },
    ],
    totalVolumeKg: 4200,
    maxWeightKg: 95,
    totalSets: 16,
    importedAt: '2026-12-07T12:00:00Z',
  },
  {
    id: 'w2',
    title: 'Legs & Core',
    startTime: '2026-12-05T10:00:00Z',
    date: '2026-12-05',
    exercises: [],
    totalVolumeKg: 5800,
    maxWeightKg: 130,
    totalSets: 18,
    importedAt: '2026-12-05T12:00:00Z',
  },
  {
    id: 'w3',
    title: 'Boxing & Conditioning',
    startTime: '2026-12-03T18:00:00Z',
    date: '2026-12-03',
    exercises: [],
    totalVolumeKg: 0,
    maxWeightKg: 0,
    totalSets: 10,
    importedAt: '2026-12-03T20:00:00Z',
  },
  {
    id: 'w4',
    title: 'Older Push Day',
    startTime: '2026-11-30T10:00:00Z',
    date: '2026-11-30',
    exercises: [],
    totalVolumeKg: 3500,
    maxWeightKg: 80,
    totalSets: 14,
    importedAt: '2026-11-30T12:00:00Z',
  },
];

const sampleProfile: DatingProfile = {
  id: 'girl_1',
  name: 'Елена',
  stage: 'Първи срещи',
  memoryContext:
    'Запознахме се на изложба. Обича планина, сухо чувство за хумор и спокойна комуникация.',
  externalGeminiChatUrl: 'https://gemini.google.com/app/abc123xyz',
  notes: [
    {
      id: 'n1',
      date: '2026-12-01',
      text: 'Стара важна бележка (трябва да отпадне пред по-новите)',
      important: true,
    },
    {
      id: 'n2',
      date: '2026-12-04',
      text: 'Първа среща в кафене — силен зрителен контакт и лекота',
      important: true,
    },
    {
      id: 'n3',
      date: '2026-12-05',
      text: 'Обикновена бележка без флаг важно',
      important: false,
    },
    {
      id: 'n4',
      date: '2026-12-06',
      text: 'Предложи разходка на Витоша този уикенд',
      important: true,
    },
  ],
};

test('buildExternalGeminiPacket (coach) includes biometrics, last 3 Hevy workouts, ejaculation streak, libido, stimulants, draft and sync summary', () => {
  const updatePacket = buildExternalGeminiPacket({
    type: 'coach',
    mode: 'update',
    dailyLogs: sampleLogs,
    hevyWorkouts: sampleWorkouts,
    userDraftText: 'Да правя ли тежък лег днес?',
    requestSyncSummary: true,
  });

  assert.match(updatePacket, /Сън:/);
  assert.match(updatePacket, /Deep 105м/);
  assert.match(updatePacket, /REM 110м/);
  assert.match(updatePacket, /HRV 72ms/);
  assert.match(updatePacket, /RHR 50bpm/);
  assert.match(updatePacket, /Крачки/);
  assert.match(updatePacket, /Без еякулация: 2д/);
  assert.match(updatePacket, /Либидо: 5\/5/);
  assert.match(updatePacket, /Никотин/);
  assert.match(updatePacket, /Кофеин/);
  assert.match(updatePacket, /Upper Strength/);
  assert.match(updatePacket, /Legs & Core/);
  assert.match(updatePacket, /Boxing & Conditioning/);
  assert.ok(!updatePacket.includes('Older Push Day'), 'Should include at most last 3 Hevy workouts');
  assert.match(updatePacket, /Да правя ли тежък лег днес\?/);
  assert.ok(updatePacket.endsWith(EXTERNAL_GEMINI_SYNC_SUMMARY_LINE));

  const fullPacket = buildExternalGeminiPacket({
    type: 'coach',
    mode: 'full',
    dailyLogs: sampleLogs,
    hevyWorkouts: sampleWorkouts,
    userDraftText: 'Оцени 7-дневния ми тренд',
    requestSyncSummary: false,
  });

  assert.match(fullPacket, /БИОМЕТРИЯ 7д/);
  assert.match(fullPacket, /Оцени 7-дневния ми тренд/);
  assert.ok(!fullPacket.includes(EXTERNAL_GEMINI_SYNC_SUMMARY_LINE));
});

test('buildExternalGeminiPacket (dating) distinguishes update vs full modes and selects last 2 important notes', () => {
  const updatePacket = buildExternalGeminiPacket({
    type: 'dating',
    mode: 'update',
    dailyLogs: sampleLogs,
    profile: sampleProfile,
    userDraftText: 'Писа ми за събота вечер — как да отговоря кратко и уверено?',
    requestSyncSummary: true,
  });

  assert.match(updatePacket, /ПРОФИЛ: Елена \| Етап: Първи срещи/);
  assert.match(updatePacket, /Моето състояние днес \(2026-12-07\):/);
  assert.match(updatePacket, /Сън 7\.8ч/);
  assert.match(updatePacket, /HRV 72ms/);
  assert.match(updatePacket, /Писа ми за събота вечер/);
  assert.ok(
    !updatePacket.includes('Запознахме се на изложба'),
    'update mode must stay concise and omit memoryContext',
  );
  assert.ok(updatePacket.endsWith(EXTERNAL_GEMINI_SYNC_SUMMARY_LINE));

  const fullPacket = buildExternalGeminiPacket({
    type: 'dating',
    mode: 'full',
    dailyLogs: sampleLogs,
    profile: sampleProfile,
    userDraftText: 'Дай стратегия за втората среща',
    requestSyncSummary: false,
  });

  assert.match(fullPacket, /ПРОФИЛ: Елена \| Етап: Първи срещи/);
  assert.match(fullPacket, /ПАМЕТ \/ КОНТЕКСТ:/);
  assert.match(fullPacket, /Запознахме се на изложба/);
  assert.match(fullPacket, /Предложи разходка на Витоша този уикенд/);
  assert.match(fullPacket, /Първа среща в кафене/);
  assert.ok(
    !fullPacket.includes('Стара важна бележка'),
    'Should include only the latest 2 important notes',
  );
  assert.ok(!fullPacket.includes('Обикновена бележка без флаг важно'));
  assert.ok(!fullPacket.includes(EXTERNAL_GEMINI_SYNC_SUMMARY_LINE));
});

test('external Gemini URL sanitization and fallback work safely', () => {
  assert.equal(
    sanitizeExternalGeminiUrl('  gemini.google.com/app/chat-42  '),
    'https://gemini.google.com/app/chat-42',
  );
  assert.equal(
    sanitizeExternalGeminiUrl('https://gemini.google.com/app/abc'),
    'https://gemini.google.com/app/abc',
  );
  assert.equal(sanitizeExternalGeminiUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeExternalGeminiUrl(''), undefined);

  assert.equal(resolveExternalGeminiTargetUrl(undefined), DEFAULT_GEMINI_APP_URL);
  assert.equal(resolveExternalGeminiTargetUrl('   '), DEFAULT_GEMINI_APP_URL);
  assert.equal(
    resolveExternalGeminiTargetUrl('https://gemini.google.com/app/my-fitness'),
    'https://gemini.google.com/app/my-fitness',
  );
});

test('appendGeminiSummaryToProfile appends to memoryContext and adds an important note', () => {
  const updated = appendGeminiSummaryToProfile(
    sampleProfile,
    'Дръж спокойно темпо и предложи конкретен час за събота.',
    '2026-12-07',
  );
  assert.match(updated.memoryContext, /\[2026-12-07 · Gemini\] Дръж спокойно темпо/);
  assert.equal(updated.notes?.[0].source, 'gemini');
  assert.equal(updated.notes?.[0].important, true);
  assert.equal(updated.notes?.[0].date, '2026-12-07');
});

test('parseDiaryPayload stays 100% backward compatible and preserves externalGeminiFitnessUrl and datingProfiles', () => {
  const legacyBase = createInitialDiaryState();
  const legacyParsed = parseDiaryPayload(JSON.stringify(legacyBase));
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.state.externalGeminiFitnessUrl, undefined);
    assert.equal(legacyParsed.state.datingProfiles, undefined);
  }

  const sanitizedProfiles = sanitizeDatingProfiles([sampleProfile]);
  assert.equal(sanitizedProfiles?.length, 1);

  const enrichedPayload = JSON.stringify({
    ...legacyBase,
    externalGeminiFitnessUrl: 'https://gemini.google.com/app/fitness-main',
    datingProfiles: sanitizedProfiles,
  });
  const parsed = parseDiaryPayload(enrichedPayload);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(
      parsed.state.externalGeminiFitnessUrl,
      'https://gemini.google.com/app/fitness-main',
    );
    assert.equal(parsed.state.datingProfiles?.length, 1);
    assert.equal(
      parsed.state.datingProfiles?.[0].externalGeminiChatUrl,
      'https://gemini.google.com/app/abc123xyz',
    );
    assert.equal(parsed.state.datingProfiles?.[0].notes?.length, 4);
  }
});
