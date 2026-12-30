import assert from 'node:assert/strict';
import test from 'node:test';
import type { LearningSessionProgress } from '../types/fitness';
import { resetCrawlCursors } from './crawlCursors';
import { parseDiaryPayload } from './fitnessMath';
import { clearWebKnowledgeForTests } from './imageVault';
import {
  formatDurationCompactBg,
  formatElapsedClock,
  LearningSessionEtaTracker,
  LearningSessionPauseController,
  MAX_BATCH_TARGET,
  resolveBackgroundLearningConfig,
  sanitizeBackgroundLearningConfig,
  sanitizeBatchTarget,
} from './learningSessionProgress';
import { resourceGuard } from './resourceGuard';
import {
  MAX_CONSECUTIVE_ZERO_NEW_STEPS,
  runMultiSourceStudySession,
} from './youtubeLearner';

test('BackgroundLearningConfig: supports arbitrary targets (1..10000) without 50 cap and preserves database.json compatibility', () => {
  assert.equal(sanitizeBatchTarget(1), 1);
  assert.equal(sanitizeBatchTarget(75), 75);
  assert.equal(sanitizeBatchTarget(250), 250);
  assert.equal(sanitizeBatchTarget(1500), 1500);
  assert.equal(sanitizeBatchTarget(10000), MAX_BATCH_TARGET);
  assert.equal(sanitizeBatchTarget(999999), MAX_BATCH_TARGET);
  assert.equal(sanitizeBatchTarget(0, 15), 15);
  assert.equal(sanitizeBatchTarget(-5, 30), 30);

  const cfg = sanitizeBackgroundLearningConfig({
    customBatchTarget: 350,
    itemsPerCycle: 12,
    dailyMaxItems: 500,
  });
  assert.deepEqual(cfg, {
    customBatchTarget: 350,
    itemsPerCycle: 12,
    dailyMaxItems: 500,
  });

  // Backward compatibility: legacy database.json without backgroundLearningConfig
  const legacyParsed = parseDiaryPayload(JSON.stringify({ logs: [], dailyLogs: [] }));
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.state.backgroundLearningConfig, undefined);
    const resolved = resolveBackgroundLearningConfig(
      legacyParsed.state.webAutoLearnSettings?.backgroundLearningConfig,
    );
    assert.equal(resolved.customBatchTarget, 15);
    assert.equal(resolved.itemsPerCycle, 4);
    assert.equal(resolved.dailyMaxItems, 50);
  }

  // Enriched database.json with customBatchTarget > 50, itemsPerCycle, dailyMaxItems
  const enrichedParsed = parseDiaryPayload(
    JSON.stringify({
      logs: [],
      dailyLogs: [],
      backgroundLearningConfig: {
        customBatchTarget: 400,
        itemsPerCycle: 15,
        dailyMaxItems: 600,
      },
      webAutoLearnSettings: {
        enabled: true,
        autoResearchInChat: true,
        autoAskGeminiWhenUnsure: true,
        backgroundLearningConfig: {
          customBatchTarget: 250,
          itemsPerCycle: 10,
          dailyMaxItems: 300,
        },
      },
    }),
  );
  assert.equal(enrichedParsed.ok, true);
  if (enrichedParsed.ok) {
    assert.equal(enrichedParsed.state.backgroundLearningConfig?.customBatchTarget, 400);
    assert.equal(
      enrichedParsed.state.webAutoLearnSettings?.backgroundLearningConfig?.customBatchTarget,
      250,
    );
    assert.equal(
      enrichedParsed.state.webAutoLearnSettings?.backgroundLearningConfig?.itemsPerCycle,
      10,
    );
    assert.equal(
      enrichedParsed.state.webAutoLearnSettings?.backgroundLearningConfig?.dailyMaxItems,
      300,
    );
  }
});

test('LearningSessionEtaTracker: EMA ETA calculation excludes paused time cleanly', () => {
  let fakeNow = 1_700_000_000_000;
  const tracker = new LearningSessionEtaTracker({
    targetCount: 100,
    now: () => fakeNow,
    emaAlpha: 0.5,
  });

  // Step 1: 10 seconds elapsed -> 10 items added (1000 ms/item -> 60 items/min)
  fakeNow += 10_000;
  const snap1 = tracker.recordStep({
    added: 10,
    duplicates: 2,
    failed: 0,
    sourceLabel: 'OpenAlex (стр. 1) • hypertrophy',
  });
  assert.equal(snap1.addedCount, 10);
  assert.equal(snap1.activeElapsedMs, 10_000);
  assert.equal(snap1.emaMsPerAddedItem, 1000);
  assert.equal(snap1.etaRemainingMs, 90_000);
  assert.equal(snap1.itemsPerMinute, 60);
  assert.equal(snap1.estimatedFinishTimestampMs, fakeNow + 90_000);

  // Pause for 2 FULL MINUTES (120_000 ms) — activeElapsedMs and ETA MUST NOT drift!
  const pausedSnap = tracker.pause();
  assert.equal(pausedSnap.status, 'paused');
  assert.equal(pausedSnap.estimatedFinishTimestampMs, null);

  fakeNow += 120_000;
  const stillPaused = tracker.snapshot();
  assert.equal(stillPaused.activeElapsedMs, 10_000, 'Paused time must be excluded from activeElapsedMs');
  assert.equal(stillPaused.etaRemainingMs, 90_000, 'Paused time must not distort ETA');

  // Resume, advance 5 seconds, add 5 items (still 1000 ms/item)
  const resumedSnap = tracker.resume();
  assert.equal(resumedSnap.status, 'running');
  fakeNow += 5_000;
  const snap2 = tracker.recordStep({
    added: 5,
    duplicates: 0,
    failed: 0,
  });
  assert.equal(snap2.activeElapsedMs, 15_000);
  assert.equal(snap2.addedCount, 15);
  assert.equal(snap2.etaRemainingMs, 85_000);
  assert.equal(snap2.itemsPerMinute, 60);

  // Bulgarian duration & clock formatting
  assert.equal(formatDurationCompactBg(null), 'Изчисляване…');
  assert.equal(formatDurationCompactBg(45_000), '~45 сек');
  assert.equal(formatDurationCompactBg(135_000), '~2 мин 15 сек');
  assert.equal(formatDurationCompactBg(3_900_000), '~1 ч 5 мин');
  assert.equal(formatElapsedClock(75_000), '01:15');
});

test('runMultiSourceStudySession: handles large target (>50), Pause/Resume, and emits live LearningSessionProgress', async () => {
  await clearWebKnowledgeForTests();
  resetCrawlCursors();

  const originalFetch = globalThis.fetch;
  let seq = 0;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      seq += 1;
      const cur = seq;

      if (url.includes('api.stackexchange.com')) {
        return new Response(
          JSON.stringify({
            items: Array.from({ length: 5 }, (_, k) => ({
              question_id: cur * 100 + k,
              title: `Batch Study StackExchange Q #${cur}-${k} on resistance training`,
              body: `<p>Unique physiological study #${cur}-${k} evaluating mechanical tension, RIR, HRV recovery, and protein distribution across 16 weeks.</p>`,
              score: 20 + k,
              answer_count: 3,
              is_answered: true,
              link: `https://fitness.stackexchange.com/q/${cur * 100 + k}`,
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify({ results: [], items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const pauseCtrl = new LearningSessionPauseController();
    const events: LearningSessionProgress[] = [];
    let didPauseOnce = false;
    let sawPausedEvent = false;

    const result = await runMultiSourceStudySession({
      domain: 'sport',
      targetCount: 75, // strictly above old 50 cap!
      sources: ['stackexchange'],
      pauseMsOverride: 0,
      pauseController: pauseCtrl,
      onSessionProgress: (prog) => {
        events.push(prog);
        if (prog.status === 'paused') {
          sawPausedEvent = true;
        }
        // Trigger a real mid-session Pause after >= 15 items, then resume after 25ms
        if (!didPauseOnce && prog.addedCount >= 15 && prog.status === 'running') {
          didPauseOnce = true;
          pauseCtrl.pause();
          setTimeout(() => {
            pauseCtrl.resume();
          }, 25);
        }
      },
    });

    assert.ok(result.addedCount >= 75, `Expected >= 75 added (above 50 cap), got ${result.addedCount}`);
    assert.equal(result.finalProgress?.status, 'completed');
    assert.equal(didPauseOnce, true, 'Session should have been paused mid-run');
    assert.equal(sawPausedEvent, true, 'Pause event should have been emitted');
    assert.ok(
      events.some((e) => e.etaRemainingMs !== null && e.itemsPerMinute > 0 && e.currentSourceLabel.includes('StackExchange')),
      'Should emit live ETA, speed, and source label',
    );
  } finally {
    globalThis.fetch = originalFetch;
    await clearWebKnowledgeForTests();
    resetCrawlCursors();
  }
});

test('runMultiSourceStudySession: stops automatically after 15 consecutive zero-new steps (infinite-loop protection)', async () => {
  await clearWebKnowledgeForTests();
  resetCrawlCursors();

  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  try {
    // Always return the exact same single item so step 1 adds 1 and steps 2..16 are all duplicates (0 new)
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      fetchCalls += 1;
      if (url.includes('api.stackexchange.com')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                question_id: 999999,
                title: 'Static Repeated Question About Creatine Hydration',
                body: '<p>Repeated identical body text for testing infinite loop duplicate protection.</p>',
                score: 30,
                answer_count: 2,
                is_answered: true,
                link: 'https://fitness.stackexchange.com/q/999999',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ results: [], items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const result = await runMultiSourceStudySession({
      domain: 'sport',
      targetCount: 200,
      sources: ['stackexchange'],
      pauseMsOverride: 0,
    });

    assert.equal(result.addedCount, 1);
    assert.ok(result.duplicateCount >= MAX_CONSECUTIVE_ZERO_NEW_STEPS);
    assert.equal(result.finalProgress?.status, 'stopped');
    assert.ok(
      result.stopReason?.includes('15 поредни заявки'),
      `Expected 15-consecutive-zero-new stopReason, got: ${result.stopReason}`,
    );
    assert.ok(fetchCalls < 100, `Loop must stop cleanly after 15 zero-new steps, got ${fetchCalls} calls`);
  } finally {
    globalThis.fetch = originalFetch;
    await clearWebKnowledgeForTests();
    resetCrawlCursors();
  }
});

test('runMultiSourceStudySession: stops cleanly mid-session when RAM Emergency Brake triggers at every-10-items check', async () => {
  await clearWebKnowledgeForTests();
  resetCrawlCursors();

  const originalFetch = globalThis.fetch;
  let seq = 0;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      seq += 1;
      const cur = seq;
      if (url.includes('api.stackexchange.com')) {
        return new Response(
          JSON.stringify({
            items: Array.from({ length: 4 }, (_, k) => ({
              question_id: 50000 + cur * 10 + k,
              title: `RAM Brake Check Item #${cur}-${k} on sleep and HRV`,
              body: `<p>Unique item #${cur}-${k} testing every-10-items RAM brake enforcement during a large study batch.</p>`,
              score: 18,
              answer_count: 2,
              is_answered: true,
              link: `https://medicalsciences.stackexchange.com/q/${50000 + cur * 10 + k}`,
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ results: [], items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    resourceGuard.resumeBackgroundMode('eco');
    let triggeredBrake = false;

    const result = await runMultiSourceStudySession({
      domain: 'health',
      targetCount: 100,
      sources: ['stackexchange'],
      pauseMsOverride: 0,
      onSessionProgress: (prog) => {
        if (!triggeredBrake && prog.addedCount >= 10) {
          triggeredBrake = true;
          // Push RAM above the configured limit so ResourceGuard engages the emergency brake
          const currentLimit = resourceGuard.getSnapshot().ramLimitMb;
          resourceGuard.recordSampleAndEvaluate({
            ramUsedMb: currentLimit + 128,
            cpuLagMs: 10,
            ramIsEstimated: false,
          });
        }
      },
    });

    assert.equal(triggeredBrake, true);
    assert.ok(result.addedCount >= 10 && result.addedCount < 100, `Expected early stop after >=10 items, got ${result.addedCount}`);
    assert.ok(result.blockedByLimitReason, 'Must report exact RAM limit stop reason');
    assert.equal(result.finalProgress?.status, 'stopped');
  } finally {
    resourceGuard.recordSampleAndEvaluate({ ramUsedMb: 90, cpuLagMs: 5, ramIsEstimated: false });
    resourceGuard.resumeBackgroundMode('eco');
    globalThis.fetch = originalFetch;
    await clearWebKnowledgeForTests();
    resetCrawlCursors();
  }
});
