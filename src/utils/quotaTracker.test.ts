import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyApiQuotaState,
  getModelQuotaSummary,
  getNextPacificResetInfo,
  getPacificDateKey,
  normalizeApiQuotaState,
  recordModelError,
  recordModelSuccess,
  resetModelQuotaFlags,
  sanitizeApiQuotaState,
  setModelCustomLimits,
} from './quotaTracker';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';

test('getPacificDateKey & getNextPacificResetInfo handle PST/PDT accurately', () => {
  // Winter (PST = UTC-8): 2026-01-15T07:59:30Z is 2026-01-14 23:59:30 in LA
  const winterBeforeMidnight = Date.parse('2026-01-15T07:59:30Z');
  assert.equal(getPacificDateKey(winterBeforeMidnight), '2026-01-14');
  const winterInfo = getNextPacificResetInfo(winterBeforeMidnight, 'Europe/Sofia');
  assert.equal(winterInfo.nextResetDateKey, '2026-01-15');
  assert.equal(winterInfo.hours, 0);
  assert.equal(winterInfo.minutes, 0);
  assert.equal(winterInfo.seconds, 30);
  // 08:00 UTC in Jan = 10:00 EET (Europe/Sofia)
  assert.equal(winterInfo.localResetTimeLabel, '10:00');

  // Summer (PDT = UTC-7): 2026-07-15T06:59:00Z is 2026-07-14 23:59:00 in LA
  const summerBeforeMidnight = Date.parse('2026-07-15T06:59:00Z');
  assert.equal(getPacificDateKey(summerBeforeMidnight), '2026-07-14');
  const summerInfo = getNextPacificResetInfo(summerBeforeMidnight, 'Europe/Sofia');
  assert.equal(summerInfo.nextResetDateKey, '2026-07-15');
  assert.equal(summerInfo.minutes, 1);
  // 07:00 UTC in July = 10:00 EEST (Europe/Sofia)
  assert.equal(summerInfo.localResetTimeLabel, '10:00');
});

test('quotaTracker tracks RPD, 60s sliding RPM, 429 daily exhaustion vs RPM cooldown, and resets on new Pacific day', () => {
  const t0 = Date.parse('2026-06-10T15:00:00Z'); // 08:00 PDT on 2026-06-10
  let state = createEmptyApiQuotaState(t0);

  // Record 4 successful calls on gemini-2.5-flash (default RPD=20, RPM=10)
  for (let i = 0; i < 4; i += 1) {
    state = recordModelSuccess(state, 'gemini-2.5-flash', 500, t0 + i * 5000);
  }
  let summary = getModelQuotaSummary('gemini-2.5-flash', state, t0 + 20_000, 'Europe/Sofia');
  assert.equal(summary.usedToday, 4);
  assert.equal(summary.remainingRpd, 16);
  assert.equal(summary.usedLastMinute, 4);
  assert.equal(summary.tokensEstToday, 2000);
  assert.equal(summary.dropdownSuffixBg, '16/20 остават');

  // After 70 seconds, RPM sliding window should clear while RPD stays 4
  summary = getModelQuotaSummary('gemini-2.5-flash', state, t0 + 90_000, 'Europe/Sofia');
  assert.equal(summary.usedLastMinute, 0);
  assert.equal(summary.usedToday, 4);

  // Per-minute 429 sets cooldown, not daily exhaustion
  state = recordModelError(
    state,
    'gemini-2.5-flash',
    { httpStatus: 429, retryAfterSeconds: 45, errorMessage: 'Rate limit exceeded per minute' },
    t0 + 91_000,
  );
  summary = getModelQuotaSummary('gemini-2.5-flash', state, t0 + 92_000, 'Europe/Sofia');
  assert.equal(summary.status, 'cooldown');
  assert.equal(summary.exhaustedUntilReset, false);
  assert.ok(summary.cooldownSecondsLeft >= 43 && summary.cooldownSecondsLeft <= 45);

  // Daily 429 sets exhaustedUntilReset
  state = recordModelError(
    state,
    'gemini-2.5-pro',
    { httpStatus: 429, errorMessage: 'GenerateRequestsPerDayPerProjectPerModel exceeded' },
    t0 + 93_000,
  );
  const proSummary = getModelQuotaSummary('gemini-2.5-pro', state, t0 + 94_000, 'Europe/Sofia');
  assert.equal(proSummary.status, 'exhausted');
  assert.equal(proSummary.exhaustedUntilReset, true);
  assert.match(proSummary.dropdownSuffixBg, /🔴 Изчерпан до 10:00/);

  // Custom limit edit + manual reset flag
  state = setModelCustomLimits(state, 'gemini-2.5-flash', { rpd: 100, rpm: 25 }, t0 + 95_000);
  assert.equal(getModelQuotaSummary('gemini-2.5-flash', state, t0 + 95_000).rpdLimit, 100);

  state = resetModelQuotaFlags(state, 'gemini-2.5-pro', false, t0 + 96_000);
  assert.equal(getModelQuotaSummary('gemini-2.5-pro', state, t0 + 96_000).exhaustedUntilReset, false);

  // Next Pacific day automatically resets daily counters while keeping customLimits
  const nextPacificDay = Date.parse('2026-06-11T08:05:00Z'); // 01:05 PDT on 2026-06-11
  const normalized = normalizeApiQuotaState(state, nextPacificDay);
  assert.equal(normalized.lastPacificResetDate, '2026-06-11');
  assert.equal(getModelQuotaSummary('gemini-2.5-flash', normalized, nextPacificDay).usedToday, 0);
  assert.equal(getModelQuotaSummary('gemini-2.5-flash', normalized, nextPacificDay).rpdLimit, 100);
});

test('parseDiaryPayload preserves apiQuotaState and stays backward compatible with legacy DBs', () => {
  const legacy = createInitialDiaryState();
  const legacyParsed = parseDiaryPayload(JSON.stringify(legacy));
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.state.apiQuotaState, undefined);
    assert.equal(legacyParsed.state.aiModelSelection, undefined);
  }

  const quota = sanitizeApiQuotaState({
    lastPacificResetDate: '2026-06-10',
    customLimits: { 'gemini-2.5-flash': { rpd: 40, rpm: 12 } },
    usageByModel: {
      'gemini-2.5-flash': {
        usedToday: 7,
        recentTimestampsMs: [Date.now()],
        tokensEstToday: 3400,
      },
    },
  });
  const enriched = JSON.stringify({
    ...legacy,
    apiQuotaState: quota,
    aiModelSelection: {
      mode: 'manual',
      selectedModelId: 'gemini-2.5-pro',
      allowFallbackOnLimit: false,
    },
  });
  const parsed = parseDiaryPayload(enriched);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.state.apiQuotaState?.usageByModel['gemini-2.5-flash']?.usedToday, 7);
    assert.equal(parsed.state.apiQuotaState?.customLimits?.['gemini-2.5-flash']?.rpd, 40);
    assert.equal(parsed.state.aiModelSelection?.mode, 'manual');
    assert.equal(parsed.state.aiModelSelection?.selectedModelId, 'gemini-2.5-pro');
    assert.equal(parsed.state.aiModelSelection?.allowFallbackOnLimit, false);
  }
});
