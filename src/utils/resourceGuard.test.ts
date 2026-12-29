import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BACKGROUND_MODE_META,
  DEFAULT_RESOURCE_CONTROL_SETTINGS,
  createResourceGuard,
  resolveAiToneMode,
  sanitizeAiToneMode,
  sanitizeResourceControlSettings,
} from './resourceGuard';
import { parseDiaryPayload } from './fitnessMath';
import { sanitizeDatingProfiles } from './liveAiCoach';

describe('resourceGuard — RAM & CPU monitoring, throttling, and Emergency Brake', () => {
  it('provides safe defaults and sanitizes settings & tone mode', () => {
    assert.equal(DEFAULT_RESOURCE_CONTROL_SETTINGS.maxRamLimitMb, 512);
    assert.equal(DEFAULT_RESOURCE_CONTROL_SETTINGS.backgroundMode, 'eco');
    assert.equal(DEFAULT_RESOURCE_CONTROL_SETTINGS.autoEmergencyBrake, true);
    assert.equal(DEFAULT_RESOURCE_CONTROL_SETTINGS.maxCpuLagMs, 250);

    assert.equal(sanitizeAiToneMode('human'), 'human');
    assert.equal(sanitizeAiToneMode('scientific'), 'scientific');
    assert.equal(sanitizeAiToneMode('invalid'), undefined);
    assert.equal(resolveAiToneMode(undefined), 'human');

    const sanitized = sanitizeResourceControlSettings({
      maxRamLimitMb: 1024,
      backgroundMode: 'turbo',
      autoEmergencyBrake: false,
      maxCpuLagMs: 400,
    });
    assert.deepEqual(sanitized, {
      maxRamLimitMb: 1024,
      backgroundMode: 'turbo',
      autoEmergencyBrake: false,
      maxCpuLagMs: 400,
    });

    const clamped = sanitizeResourceControlSettings({
      maxRamLimitMb: 10,
      backgroundMode: 'unknown' as never,
      maxCpuLagMs: 99999,
    });
    assert.deepEqual(clamped, DEFAULT_RESOURCE_CONTROL_SETTINGS);
  });

  it('enforces background mode intervals, concurrency, and turbo 60% RAM cap', () => {
    assert.equal(BACKGROUND_MODE_META.paused.quietIntervalMs, 0);
    assert.equal(BACKGROUND_MODE_META.eco.quietIntervalMs, 3 * 3_600_000);
    assert.equal(BACKGROUND_MODE_META.eco.pauseDelayMs, 800);
    assert.equal(BACKGROUND_MODE_META.normal.quietIntervalMs, 2 * 3_600_000);
    assert.equal(BACKGROUND_MODE_META.normal.pauseDelayMs, 400);
    assert.equal(BACKGROUND_MODE_META.turbo.quietIntervalMs, 45 * 60_000);
    assert.equal(BACKGROUND_MODE_META.turbo.pauseDelayMs, 250);

    const guard = createResourceGuard({
      maxRamLimitMb: 512,
      backgroundMode: 'turbo',
      autoEmergencyBrake: true,
    });

    guard.recordSampleAndEvaluate({ ramUsedMb: 200, cpuLagMs: 10 });
    assert.equal(guard.canRunBackgroundTask().allowed, true);

    // >= 60% of 512 MB (= 307.2 MB) blocks automatic turbo tasks
    guard.recordSampleAndEvaluate({ ramUsedMb: 320, cpuLagMs: 10 });
    const turboBlocked = guard.canRunBackgroundTask();
    assert.equal(turboBlocked.allowed, false);
    assert.ok(turboBlocked.reason?.includes('60%'));

    guard.destroy();
  });

  it('aborts registered background tasks and pauses mode on stopAllBackgroundNow', () => {
    const guard = createResourceGuard({
      maxRamLimitMb: 512,
      backgroundMode: 'eco',
    });

    const controller = new AbortController();
    guard.registerTask(controller, 'Тихо научно учене');
    assert.equal(guard.getSnapshot().activeTaskCount, 1);

    const { abortedCount } = guard.stopAllBackgroundNow();
    assert.equal(abortedCount, 1);
    assert.equal(controller.signal.aborted, true);
    assert.equal(guard.getSnapshot().activeTaskCount, 0);
    assert.equal(guard.getSnapshot().settings.backgroundMode, 'paused');
    assert.equal(guard.canRunBackgroundTask().allowed, false);

    guard.destroy();
  });

  it('triggers Emergency Brake automatically when RAM exceeds maxRamLimitMb', () => {
    const guard = createResourceGuard({
      maxRamLimitMb: 512,
      backgroundMode: 'eco',
      autoEmergencyBrake: true,
    });

    const controller = new AbortController();
    guard.registerTask(controller, 'Фонов web fetch');
    let cleanupInvoked = false;
    guard.registerCleanupCallback(() => {
      cleanupInvoked = true;
    });

    const snap = guard.recordSampleAndEvaluate({
      ramUsedMb: 550,
      jsHeapLimitMb: 2048,
      cpuLagMs: 12,
    });

    assert.equal(snap.emergencyBrake?.active, true);
    assert.equal(snap.settings.backgroundMode, 'paused');
    assert.equal(controller.signal.aborted, true);
    assert.equal(cleanupInvoked, true);
    assert.equal(guard.getRouterResourceState().allowNetwork, false);

    guard.resumeBackgroundMode('eco');
    assert.equal(guard.getSnapshot().emergencyBrake, null);
    assert.equal(guard.getSnapshot().settings.backgroundMode, 'eco');

    guard.destroy();
  });

  it('triggers Emergency Brake on >75% of JS heap limit OR 3 consecutive high CPU lag readings', () => {
    const heapGuard = createResourceGuard({
      maxRamLimitMb: 2048,
      backgroundMode: 'normal',
      autoEmergencyBrake: true,
    });
    const heapSnap = heapGuard.recordSampleAndEvaluate({
      ramUsedMb: 1600,
      jsHeapLimitMb: 2000, // 80% > 75%
      cpuLagMs: 15,
    });
    assert.equal(heapSnap.emergencyBrake?.active, true);
    assert.ok(heapSnap.emergencyBrake?.reason.includes('75%'));
    heapGuard.destroy();

    const cpuGuard = createResourceGuard({
      maxRamLimitMb: 1024,
      backgroundMode: 'normal',
      autoEmergencyBrake: true,
      maxCpuLagMs: 250,
    });
    cpuGuard.recordSampleAndEvaluate({ ramUsedMb: 120, cpuLagMs: 310 });
    assert.equal(cpuGuard.getSnapshot().emergencyBrake, null);
    cpuGuard.recordSampleAndEvaluate({ ramUsedMb: 120, cpuLagMs: 330 });
    assert.equal(cpuGuard.getSnapshot().emergencyBrake, null);
    cpuGuard.recordSampleAndEvaluate({ ramUsedMb: 120, cpuLagMs: 350 });
    assert.equal(cpuGuard.getSnapshot().emergencyBrake?.active, true);
    assert.ok(cpuGuard.getSnapshot().emergencyBrake?.reason.includes('3 поредни'));
    cpuGuard.destroy();
  });

  it('keeps 100% backward compatibility in parseDiaryPayload and sanitizeDatingProfiles', () => {
    // Legacy database.json without any new fields
    const legacy = parseDiaryPayload(
      JSON.stringify({
        logs: {},
        dailyLogs: [],
      }),
    );
    assert.equal(legacy.ok, true);
    if (!legacy.ok) throw new Error('Expected ok');
    assert.equal(legacy.state.aiToneMode, undefined);
    assert.equal(legacy.state.autopilotEnabled, undefined);
    assert.equal(legacy.state.resourceControlSettings, undefined);

    // Enriched database.json with new optional fields
    const enriched = parseDiaryPayload(
      JSON.stringify({
        logs: {},
        dailyLogs: [],
        aiToneMode: 'balanced',
        autopilotEnabled: false,
        resourceControlSettings: {
          maxRamLimitMb: 1024,
          backgroundMode: 'normal',
          autoEmergencyBrake: true,
          maxCpuLagMs: 300,
        },
      }),
    );
    assert.equal(enriched.ok, true);
    if (!enriched.ok) throw new Error('Expected ok');
    assert.equal(enriched.state.aiToneMode, 'balanced');
    assert.equal(enriched.state.autopilotEnabled, false);
    assert.equal(enriched.state.resourceControlSettings?.maxRamLimitMb, 1024);
    assert.equal(enriched.state.resourceControlSettings?.backgroundMode, 'normal');

    // DatingProfile with optional aiChatMessages + aiMeta
    const profiles = sanitizeDatingProfiles([
      {
        id: 'p1',
        name: 'Елена',
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z',
        aiChatMessages: [
          {
            id: 'm1',
            role: 'model',
            text: 'Отговори ѝ спокойно и с чувство за хумор.',
            createdAt: '2026-01-01T10:05:00.000Z',
            aiMeta: {
              usedGemini: true,
              modelName: 'gemini-2.5-pro',
              fallbackUsed: true,
              toneUsed: 'human',
              routingTrace: {
                usedInternet: false,
                webSourcesCount: 0,
                usedLocalRulesCount: 2,
                usedDeepMode: true,
                confidenceScore: 72,
                autoDecisionReason: 'Автопилот тест',
              },
            },
          },
        ],
      },
    ]);
    assert.ok(profiles);
    assert.equal(profiles.length, 1);
    assert.equal(profiles[0].aiChatMessages?.length, 1);
    assert.equal(profiles[0].aiChatMessages?.[0].aiMeta?.modelName, 'gemini-2.5-pro');
    assert.equal(profiles[0].aiChatMessages?.[0].aiMeta?.fallbackUsed, true);
  });
});
