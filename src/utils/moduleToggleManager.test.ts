import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DiaryState, WebKnowledgeItem } from '../types/fitness';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';
import {
  ALL_FEATURE_TOGGLE_KEYS,
  DEFAULT_FEATURE_TOGGLES,
  applyModulePreset,
  buildSelectiveStateCleanupPatch,
  computeSelectiveCleanupSummary,
  countEnabledFeatures,
  detectMatchingPreset,
  isAnyLiveCoachFeatureEnabled,
  isLegendModuleEnabled,
  isPageEnabled,
  resolveFeatureToggles,
  sanitizeSiteUiMode,
  selectWebKnowledgeIdsForCleanup,
  toggleSingleFeature,
} from './moduleToggleManager';

function makeSampleDiaryState(): DiaryState {
  const base = createInitialDiaryState();
  return {
    ...base,
    profile: { name: 'Иван', heightCm: 180, weightKg: 82 },
    logs: {
      '2026-04-01': {
        date: '2026-04-01',
        sleepHours: 7.5,
        weightKg: 82,
        muscles: ['chest'],
      },
    },
    dailyLogs: [
      {
        date: '2026-04-01',
        weightKg: 82,
        sleepHours: 7.5,
        restingHr: 54,
        hrv: 68,
        bodyTempC: 36.6,
        spo2Percent: 98,
        respiratoryRate: 14,
        bloodPressureSys: 118,
        bloodPressureDia: 76,
        completedHabits: ['Креатин 5г'],
      },
    ],
    hevyWorkouts: [
      {
        id: 'w1',
        title: 'Push A',
        startTime: '2026-04-01T10:00:00Z',
        endTime: '2026-04-01T11:00:00Z',
        date: '2026-04-01',
        exercises: [],
        totalVolumeKg: 4500,
        maxWeightKg: 100,
        totalSets: 12,
        importedAt: '2026-04-01T11:05:00Z',
      },
    ],
    habitItems: ['Креатин 5г', 'Магнезий'],
    supplementCycles: {
      creatine: {
        name: 'Креатин',
        mode: 'continuous',
        onWeeks: 8,
        offWeeks: 0,
        startDate: '2026-03-01',
      },
    },
    illnessEpisodes: [
      {
        id: 'ep1',
        startDate: '2026-03-20',
        status: 'resolved',
        primaryClassification: 'illness',
        estimatedRecoveryDays: 3,
        summary: 'Лека настинка',
        symptoms: ['Гърло'],
        dailyCheckins: [],
      },
    ],
    intradayHealthCheckins: [
      {
        id: 'ihc1',
        timestampIso: '2026-04-01T09:00:00Z',
        date: '2026-04-01',
        feelingScore1to10: 8,
        symptoms: [],
        takenActionsOrMeds: [],
        source: 'quick_bar',
      },
    ],
    mediaGallery: [
      {
        id: 'img1',
        date: '2026-04-01',
        tag: 'Форма / Спорт',
        note: 'Прогрес април',
        imageId: 'idb_img_1',
      },
    ],
    localBrainRules: [
      {
        id: 'r_manual',
        text: 'Спя най-добре на 19 градуса',
        keywords: ['сън'],
        domain: 'health',
        category: 'biometrics',
        weight: 8,
        hits: 3,
        verified: true,
        source: 'manual',
        updatedAt: '2026-04-01T09:00:00Z',
      },
      {
        id: 'r_auto',
        text: 'Автоматично правило от чат',
        keywords: ['чат'],
        domain: 'sport',
        category: 'training',
        weight: 4,
        hits: 1,
        verified: false,
        source: 'chat_auto',
        updatedAt: '2026-04-01T09:00:00Z',
      },
    ],
    savedCoachProtocols: [
      {
        id: 'p1',
        date: '2026-04-01',
        mode: 'training',
        question: 'Колко серии за гърди?',
        answer: '12–16 серии седмично.',
      },
    ],
    brainTelemetry: {
      thumbsUp: 5,
      thumbsDown: 1,
      visualAnalysesCount: 3,
      geminiConsultationsCount: 2,
    },
    webAutoLearnSettings: {
      enabled: true,
      autoResearchInChat: true,
      autoAskGeminiWhenUnsure: false,
      crawlCursors: { youtube: 2 },
    },
  };
}

function makeSampleWebKnowledge(): WebKnowledgeItem[] {
  return [
    {
      id: 'wk_yt_1',
      domain: 'sport',
      topic: 'hypertrophy',
      title: 'Hypertrophy Volume',
      summary: '10-20 sets/week',
      sourceName: 'YouTube',
      url: 'https://youtube.com/watch?v=1',
      keywords: ['hypertrophy'],
      confidence: 88,
      learnedAt: '2026-04-01T10:00:00Z',
    },
    {
      id: 'wk_rd_1',
      domain: 'health',
      topic: 'sleep',
      title: 'Sleep debt recovery',
      summary: 'Consistent wake time',
      sourceName: 'Reddit',
      url: 'https://reddit.com/r/sleep/1',
      keywords: ['sleep'],
      confidence: 75,
      learnedAt: '2026-04-01T10:00:00Z',
    },
    {
      id: 'wk_se_1',
      domain: 'sport',
      topic: 'protein',
      title: 'Protein timing',
      summary: 'Total daily intake matters most',
      sourceName: 'StackExchange',
      url: 'https://fitness.stackexchange.com/q/1',
      keywords: ['protein'],
      confidence: 82,
      learnedAt: '2026-04-01T10:00:00Z',
    },
    {
      id: 'wk_oa_1',
      domain: 'health',
      topic: 'hrv',
      title: 'HRV and illness detection',
      summary: 'HRV drops before fever',
      sourceName: 'OpenAlex',
      url: 'https://openalex.org/W1',
      keywords: ['hrv'],
      confidence: 95,
      learnedAt: '2026-04-01T10:00:00Z',
    },
    {
      id: 'wk_gm_1',
      domain: 'health',
      topic: 'recovery',
      title: 'Electrolytes protocol',
      summary: 'Sodium + potassium',
      sourceName: 'GeminiMentor',
      url: '',
      keywords: ['electrolytes'],
      confidence: 92,
      learnedAt: '2026-04-01T10:00:00Z',
    },
  ];
}

describe('moduleToggleManager', () => {
  it('defaults every toggle to true when siteUiMode is absent (backward compatibility)', () => {
    const resolved = resolveFeatureToggles(undefined);
    for (const key of ALL_FEATURE_TOGGLE_KEYS) {
      assert.equal(resolved[key], true, `Expected ${key} to default to true`);
    }
    assert.deepEqual(resolved, DEFAULT_FEATURE_TOGGLES);
    assert.equal(detectMatchingPreset(resolved), 'full');
  });

  it('resolves partial configs safely and detects custom vs preset states', () => {
    const partial = {
      featureToggles: {
        aiGeminiApiEngine: false,
        aiBackgroundWebLearning: false,
      },
    };
    const resolved = resolveFeatureToggles(partial);
    assert.equal(resolved.aiGeminiApiEngine, false);
    assert.equal(resolved.aiBackgroundWebLearning, false);
    assert.equal(resolved.aiVitalsTriageAndChat, true);
    assert.equal(resolved.moduleHevyWorkouts, true);
    assert.equal(detectMatchingPreset(resolved), 'custom');
  });

  it('applies presets cleanly including vitals_local_only (Vitals ON, Gemini API OFF)', () => {
    const vitalsOnly = applyModulePreset('vitals_local_only', '2026-04-01T12:00:00Z');
    const resolved = resolveFeatureToggles(vitalsOnly);
    assert.equal(vitalsOnly.preset, 'vitals_local_only');
    assert.equal(resolved.aiVitalsTriageAndChat, true);
    assert.equal(resolved.aiGeminiApiEngine, false);
    assert.equal(resolved.aiGeneralFitnessCoach, false);
    assert.equal(resolved.aiBackgroundWebLearning, false);
    assert.equal(resolved.moduleVitals14dMonitor, true);
    assert.equal(isLegendModuleEnabled('vitals-illness-triage', resolved), true);
    assert.equal(isLegendModuleEnabled('live-ai-coach', resolved), false);
    assert.equal(isLegendModuleEnabled('ai-quota-tracker', resolved), false);
  });

  it('disables LiveCoachPage when all AI/coach panels hosted on it are toggled off', () => {
    const noAi = applyModulePreset('fitness_no_ai');
    const toggles = resolveFeatureToggles(noAi);
    // Gallery and UiAdaptation are still on, so live-coach stays accessible unless those are off too
    assert.equal(isAnyLiveCoachFeatureEnabled(toggles), true);

    const minimal = applyModulePreset('minimal_tracker');
    const minToggles = resolveFeatureToggles(minimal);
    assert.equal(isAnyLiveCoachFeatureEnabled(minToggles), false);
    assert.equal(isPageEnabled('live-coach', minToggles), false);
    assert.equal(isPageEnabled('checkin', minToggles), true);
    assert.equal(isPageEnabled('analysis', minToggles), true);
    assert.equal(isPageEnabled('hevy', minToggles), true);
    assert.equal(isPageEnabled('overview', minToggles), false);
    assert.equal(isPageEnabled('muscles', minToggles), false);
    assert.equal(isLegendModuleEnabled('extended-vitals-monitor', minToggles), true);
    assert.equal(isLegendModuleEnabled('checkin-activity-charts', minToggles), false);
  });

  it('toggles single feature and updates counts accurately', () => {
    const next = toggleSingleFeature(undefined, 'aiVitalsTriageAndChat', false);
    const resolved = resolveFeatureToggles(next);
    assert.equal(resolved.aiVitalsTriageAndChat, false);
    assert.equal(next.preset, 'custom');
    const counts = countEnabledFeatures(resolved);
    assert.equal(counts.enabledTotal, ALL_FEATURE_TOGGLE_KEYS.length - 1);
    assert.equal(counts.enabledAi, 6);
  });

  it('preserves siteUiMode through parseDiaryPayload and keeps legacy DBs untouched', () => {
    const legacy = parseDiaryPayload(JSON.stringify(createInitialDiaryState()));
    assert.equal(legacy.ok, true);
    if (legacy.ok) {
      assert.equal(legacy.state.siteUiMode, undefined);
    }

    const withUiMode: DiaryState = {
      ...createInitialDiaryState(),
      siteUiMode: toggleSingleFeature(undefined, 'aiGeminiApiEngine', false, '2026-04-01T08:00:00Z'),
    };
    const parsed = parseDiaryPayload(JSON.stringify(withUiMode));
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.state.siteUiMode?.featureToggles?.aiGeminiApiEngine, false);
      assert.equal(parsed.state.siteUiMode?.featureToggles?.aiVitalsTriageAndChat, true);
    }
    assert.equal(sanitizeSiteUiMode('invalid'), undefined);
  });

  it('selectively cleans ONLY AI knowledge buckets and NEVER deletes user fitness/health/vitals/gallery data', () => {
    const state = makeSampleDiaryState();
    const webKnowledge = makeSampleWebKnowledge();

    const summary = computeSelectiveCleanupSummary(state, webKnowledge);
    assert.equal(summary.totalWebKnowledgeCount, 5);
    assert.equal(summary.totalRulesCount, 2);
    assert.equal(summary.totalProtocolsCount, 1);

    // 1. Selectively filter webKnowledge IDs (YouTube + Reddit only)
    const idsToDelete = selectWebKnowledgeIdsForCleanup(webKnowledge, [
      'web_youtube',
      'web_reddit',
    ]);
    assert.deepEqual(idsToDelete, ['wk_yt_1', 'wk_rd_1']);

    // 2. Selectively clean auto rules + saved protocols + telemetry/cursors (keep manual verified rule!)
    const patchResult = buildSelectiveStateCleanupPatch(state, [
      'rules_auto',
      'saved_protocols',
      'telemetry_and_cursors',
    ]);
    assert.equal(patchResult.stateChanged, true);
    assert.equal(patchResult.removedRulesCount, 1);
    assert.equal(patchResult.removedProtocolsCount, 1);
    assert.equal(patchResult.resetTelemetry, true);
    assert.equal(patchResult.resetCursors, true);
    assert.equal(patchResult.nextState.localBrainRules?.length, 1);
    assert.equal(patchResult.nextState.localBrainRules?.[0].id, 'r_manual');
    assert.deepEqual(patchResult.nextState.savedCoachProtocols, []);
    assert.equal(patchResult.nextState.brainTelemetry, undefined);
    assert.equal(patchResult.nextState.webAutoLearnSettings?.crawlCursors, undefined);

    // CRITICAL DATA PROTECTION ASSERTIONS:
    assert.deepEqual(patchResult.nextState.logs, state.logs);
    assert.deepEqual(patchResult.nextState.dailyLogs, state.dailyLogs);
    assert.deepEqual(patchResult.nextState.hevyWorkouts, state.hevyWorkouts);
    assert.deepEqual(patchResult.nextState.illnessEpisodes, state.illnessEpisodes);
    assert.deepEqual(
      patchResult.nextState.intradayHealthCheckins,
      state.intradayHealthCheckins,
    );
    assert.deepEqual(patchResult.nextState.habitItems, state.habitItems);
    assert.deepEqual(patchResult.nextState.supplementCycles, state.supplementCycles);
    assert.deepEqual(patchResult.nextState.goals, state.goals);
    assert.deepEqual(patchResult.nextState.mediaGallery, state.mediaGallery);
    assert.deepEqual(patchResult.nextState.profile, state.profile);
  });
});
