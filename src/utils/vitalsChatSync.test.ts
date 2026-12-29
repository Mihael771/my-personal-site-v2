import test from 'node:test';
import assert from 'node:assert/strict';
import type { IntradayHealthCheckin } from '../types/fitness';
import { parseDiaryPayload } from './fitnessMath';
import {
  evaluateTreatmentSafety,
  extractCheckinFromChatMessage,
  formatIntradayHealthContextBlock,
  generateLocalBrowserHealthReply,
  sanitizeIntradayHealthCheckins,
  summarizeIntradayTimeline,
} from './vitalsChatSync';
import { computeVitalsBaselines } from './vitalsTriageEngine';
import { buildUserBiometricContext } from './liveAiCoach';

test('extractCheckinFromChatMessage parses Bulgarian vitals, symptoms, trend, score, and meds', () => {
  const res = extractCheckinFromChatMessage(
    'Чувствам се по-зле, 4/10, температура 37.8, пулс 92, SpO2 97%, боли ме гърлото и ме втриса, пих парацетамол 500мг и топъл чай',
    '2026-12-29T10:30:00.000Z',
    '2026-12-29',
  );

  assert.equal(res.shouldLog, true);
  assert.equal(res.confidence, 'high');
  assert.equal(res.checkin.date, '2026-12-29');
  assert.equal(res.checkin.trend, 'worse');
  assert.equal(res.checkin.feelingScore1to10, 4);
  assert.equal(res.checkin.tempC, 37.8);
  assert.equal(res.checkin.rhr, 92);
  assert.equal(res.checkin.spo2Percent, 97);
  assert.ok(res.checkin.symptoms.includes('гърло'));
  assert.ok(res.checkin.symptoms.includes('втрисане'));
  assert.ok(res.checkin.takenActionsOrMeds.some((m) => m.toLowerCase().includes('парацетамол')));
  assert.ok(res.checkin.takenActionsOrMeds.includes('Чай + мед'));
  assert.equal(res.checkin.source, 'chat_auto');
});

test('extractCheckinFromChatMessage does not auto-log hypothetical medication question as taken', () => {
  const res = extractCheckinFromChatMessage(
    'Боли ме гърлото, 38.2 температура, мисля да пия Тайлол Хот?',
    '2026-12-29T12:00:00.000Z',
    '2026-12-29',
  );

  assert.equal(res.shouldLog, true);
  assert.equal(res.checkin.tempC, 38.2);
  assert.ok(res.checkin.symptoms.includes('гърло'));
  assert.equal(res.checkin.takenActionsOrMeds.length, 0);
});

test('evaluateTreatmentSafety detects duplicate paracetamol across brand names (Парацетамол + Тайлол Хот)', () => {
  const baseTime = new Date('2026-12-29T10:00:00.000Z').getTime();
  const checkins: IntradayHealthCheckin[] = [
    {
      id: 'c1',
      timestampIso: new Date(baseTime).toISOString(),
      date: '2026-12-29',
      trend: 'worse',
      feelingScore1to10: 5,
      tempC: 37.8,
      symptoms: ['гърло'],
      takenActionsOrMeds: ['Парацетамол 500мг'],
      source: 'quick_bar',
    },
  ];

  // 2 hours later, user asks about or plans to take Tylol Hot (which contains paracetamol!)
  const safety = evaluateTreatmentSafety(
    checkins,
    'Още ме боли гърлото, мисля да пия Тайлол Хот',
    baseTime + 2 * 60 * 60 * 1000,
  );

  assert.equal(safety.hasDanger, true);
  assert.ok(
    safety.alerts.some(
      (a) => a.code === 'duplicate_ingredient' && a.titleBg.toLowerCase().includes('парацетамол'),
    ),
  );
});

test('evaluateTreatmentSafety flags NSAID stacking (Ibuprofen + Aspirin) and vitals red flags', () => {
  const baseTime = new Date('2026-12-29T09:00:00.000Z').getTime();
  const checkins: IntradayHealthCheckin[] = [
    {
      id: 'c1',
      timestampIso: new Date(baseTime).toISOString(),
      date: '2026-12-29',
      tempC: 39.2,
      spo2Percent: 92,
      symptoms: ['втрисане'],
      takenActionsOrMeds: ['Ибупрофен 400мг'],
      source: 'quick_bar',
    },
  ];

  const safety = evaluateTreatmentSafety(
    checkins,
    'Мога ли да пия и Аспирин?',
    baseTime + 3 * 60 * 60 * 1000,
  );

  assert.equal(safety.hasDanger, true);
  assert.ok(safety.alerts.some((a) => a.code === 'nsaid_stack'));
  assert.ok(safety.alerts.some((a) => a.code === 'vitals_red_flag' && a.titleBg.includes('39.2')));
  assert.ok(safety.alerts.some((a) => a.code === 'vitals_red_flag' && a.titleBg.includes('92%')));
});

test('generateLocalBrowserHealthReply works 100% offline with OTC safety + gym guidance + local brain rules', () => {
  const now = new Date('2026-12-29T14:00:00.000Z');
  const checkins: IntradayHealthCheckin[] = [
    {
      id: 'c1',
      timestampIso: '2026-12-29T11:30:00.000Z',
      date: '2026-12-29',
      trend: 'worse',
      feelingScore1to10: 5,
      tempC: 37.9,
      symptoms: ['гърло', 'втрисане'],
      takenActionsOrMeds: ['Парацетамол 500мг'],
      source: 'quick_bar',
    },
  ];

  const baselines = computeVitalsBaselines([], [], '2026-12-29');
  const reply = generateLocalBrowserHealthReply({
    userMessage: 'Мога ли да тренирам днес и да пия Тайлол Хот?',
    vitalsSnapshot: { date: '2026-12-29', bodyTempC: 37.9, restingHr: 78 },
    baselines,
    intradayCheckins: checkins,
    localBrainRules: [
      {
        id: 'r1',
        text: 'При температура над 37.5°C винаги пропускам тренировка и пия 3л вода с електролити.',
        keywords: ['температура', 'тренировка', 'електролити'],
        category: 'biometrics',
        domain: 'health',
        source: 'manual',
        weight: 10,
        hits: 2,
        updatedAt: now.toISOString(),
      },
    ],
    todayKey: '2026-12-29',
    nowMs: now.getTime(),
  });

  assert.equal(reply.safetyReport.hasDanger, true);
  assert.ok(reply.answerBg.includes('Опасно дублиране'));
  assert.ok(reply.answerBg.includes('пълен покой'));
  assert.ok(reply.answerBg.includes('100% локално'));
});

test('summarizeIntradayTimeline & buildUserBiometricContext include hourly progression', () => {
  const checkins: IntradayHealthCheckin[] = [
    {
      id: 'c1',
      timestampIso: '2026-12-29T08:00:00.000Z',
      date: '2026-12-29',
      trend: 'same',
      feelingScore1to10: 6,
      tempC: 37.2,
      symptoms: ['гърло'],
      takenActionsOrMeds: ['Гаргара'],
      source: 'quick_bar',
    },
    {
      id: 'c2',
      timestampIso: '2026-12-29T13:00:00.000Z',
      date: '2026-12-29',
      trend: 'worse',
      feelingScore1to10: 4,
      tempC: 38.0,
      symptoms: ['гърло', 'главоболие'],
      takenActionsOrMeds: ['Парацетамол 500мг'],
      source: 'chat_auto',
    },
  ];

  const summary = summarizeIntradayTimeline(checkins, '2026-12-29');
  assert.equal(summary.count, 2);
  assert.equal(summary.peakTempC, 38.0);
  assert.ok(summary.tempTrajectoryBg?.includes('37.2°C'));
  assert.ok(summary.tempTrajectoryBg?.includes('38.0°C'));

  const block = formatIntradayHealthContextBlock(checkins, '2026-12-29');
  assert.ok(block.includes('ПОЧАСОВА ХРОНОЛОГИЯ ДНЕС'));
  assert.ok(block.includes('Парацетамол 500мг'));

  const bio = buildUserBiometricContext([], [], [], checkins);
  assert.ok(bio.includes('ПОЧАСОВА ХРОНОЛОГИЯ'));
});

test('parseDiaryPayload stays 100% backward compatible with old database.json and sanitizes intradayHealthCheckins', () => {
  const legacyPayload = JSON.stringify({
    profile: { name: 'Test', heightCm: 180, weightKg: 80 },
    themeAccent: 'emerald',
    logs: {},
    goals: [],
  });
  const parsedLegacy = parseDiaryPayload(legacyPayload);
  assert.equal(parsedLegacy.ok, true);
  if (parsedLegacy.ok) {
    assert.equal(parsedLegacy.state.intradayHealthCheckins, undefined);
  }

  const sanitized = sanitizeIntradayHealthCheckins([
    {
      id: 'ok1',
      timestampIso: '2026-12-29T10:00:00.000Z',
      date: '2026-12-29',
      tempC: 37.6,
      feelingScore1to10: 6,
      symptoms: ['гърло', 'гърло'],
      takenActionsOrMeds: ['Гаргара'],
      source: 'quick_bar',
    },
    {
      id: 'bad_temp',
      timestampIso: '2026-12-29T11:00:00.000Z',
      date: '2026-12-29',
      tempC: 99,
      symptoms: [],
      takenActionsOrMeds: [],
      source: 'unknown_src',
    },
  ]);

  assert.ok(Array.isArray(sanitized));
  assert.equal(sanitized?.length, 2);
  assert.deepEqual(sanitized?.[0].symptoms, ['гърло']);
  assert.equal(sanitized?.[1].tempC, undefined);
  assert.equal(sanitized?.[1].source, 'quick_bar');
});
