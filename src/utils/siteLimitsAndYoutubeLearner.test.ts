import assert from 'node:assert/strict';
import test from 'node:test';
import type { SiteLimitsConfig, WebKnowledgeItem } from '../types/fitness';
import { parseDiaryPayload } from './fitnessMath';
import {
  clearWebKnowledgeForTests,
  computeWebKnowledgeStats,
  getAllWebKnowledge,
  saveWebKnowledgeItems,
} from './imageVault';
import {
  DEFAULT_SITE_LIMITS_CONFIG,
  MAX_SITE_RAM_MB,
  MIN_SITE_RAM_MB,
  MIN_TOTAL_STORAGE_MB,
  computeAutoScaledSubLimits,
  convertFromMb,
  convertToMb,
  createResourceGuard,
  formatMemoryMb,
  resolveSiteLimitsConfig,
  sanitizeSiteLimitsConfig,
} from './resourceGuard';
import { buildLocalDatabaseCoachAnswer } from './liveAiCoach';
import {
  computeSiteStorageLimitsReport,
  enforceKnowledgeStorageLimit,
} from './storageDiagnostics';
import {
  CURATED_YOUTUBE_CHANNELS,
  FITNESS_HEALTH_SUBREDDITS,
  STACK_EXCHANGE_SITES,
  coerceFitnessHealthDomain,
  extractYouTubeVideoId,
  parseRedditSearchJson,
  parseStackExchangeResponse,
  parseYouTubeAtomFeedXml,
  stripHtmlEntities,
} from './youtubeLearner';

function makeBigKnowledgeItem(
  id: string,
  sizeKb: number,
  overrides: Partial<WebKnowledgeItem> = {},
): WebKnowledgeItem {
  const padding = 'A'.repeat(Math.max(64, Math.floor(sizeKb * 1024)));
  return {
    id,
    topic: 'hypertrophy programming',
    domain: 'sport',
    title: `Knowledge Entry ${id}`,
    summary: `Summary for ${id}`,
    detailedNotes: padding,
    sourceName: 'YouTube',
    url: `https://www.youtube.com/watch?v=vid_${id}`,
    keywords: ['hypertrophy', 'training', id],
    learnedAt: '2026-01-01T10:00:00.000Z',
    usedCount: 0,
    pinned: false,
    ...overrides,
  };
}

test('SiteLimitsConfig: supports free MB/GB limits (incl. 10 GB+), autoScaleSubLimits, and database.json backward compatibility', () => {
  // Lower/upper bounds clamping
  const sanitizedBounds = sanitizeSiteLimitsConfig({
    maxSiteRamMb: 65536, // clamped to MAX_SITE_RAM_MB (32768 MB / 32 GB)
    ramInputUnit: 'GB',
    ramSoftWarningPercent: 25, // clamped to 50
    autoRamBrakeEnabled: false,
    maxTotalStorageMb: 2, // clamped to MIN_TOTAL_STORAGE_MB (5 MB)
    storageInputUnit: 'MB',
    autoScaleSubLimits: false,
    maxKnowledgeDbMb: 2000, // clamped to maxTotalStorageMb (5)
    maxImagesVaultMb: 500, // clamped to maxTotalStorageMb (5)
    maxDatabaseJsonMb: 200, // clamped to maxTotalStorageMb (5)
    onStorageFullPolicy: 'pause_learning',
  });

  assert.ok(sanitizedBounds);
  assert.equal(sanitizedBounds.maxSiteRamMb, MAX_SITE_RAM_MB);
  assert.equal(sanitizedBounds.ramInputUnit, 'GB');
  assert.equal(sanitizedBounds.ramSoftWarningPercent, 50);
  assert.equal(sanitizedBounds.autoRamBrakeEnabled, false);
  assert.equal(sanitizedBounds.maxTotalStorageMb, MIN_TOTAL_STORAGE_MB);
  assert.equal(sanitizedBounds.autoScaleSubLimits, false);
  assert.equal(sanitizedBounds.maxKnowledgeDbMb, MIN_TOTAL_STORAGE_MB);
  assert.equal(sanitizedBounds.maxImagesVaultMb, MIN_TOTAL_STORAGE_MB);
  assert.equal(sanitizedBounds.maxDatabaseJsonMb, MIN_TOTAL_STORAGE_MB);
  assert.equal(sanitizedBounds.onStorageFullPolicy, 'pause_learning');

  // Minimum RAM clamp (64 MB) and 4 GB RAM + 10 GB Storage with autoScaleSubLimits: true
  const minRam = sanitizeSiteLimitsConfig({ maxSiteRamMb: 32 });
  assert.equal(minRam?.maxSiteRamMb, MIN_SITE_RAM_MB);

  const tenGbConfig = sanitizeSiteLimitsConfig({
    maxSiteRamMb: convertToMb(4, 'GB'),
    ramInputUnit: 'GB',
    maxTotalStorageMb: convertToMb(10, 'GB'),
    storageInputUnit: 'GB',
    autoScaleSubLimits: true,
    // Even if old small sub-limits were present, autoScaleSubLimits=true scales them up so 10 GB is never blocked!
    maxKnowledgeDbMb: 30,
    maxImagesVaultMb: 15,
    maxDatabaseJsonMb: 5,
  });
  assert.ok(tenGbConfig);
  assert.equal(tenGbConfig.maxSiteRamMb, 4096);
  assert.equal(tenGbConfig.maxTotalStorageMb, 10240);
  assert.equal(tenGbConfig.autoScaleSubLimits, true);
  assert.equal(tenGbConfig.maxKnowledgeDbMb, 8192); // 80% of 10240 MB = 8 GB
  assert.equal(tenGbConfig.maxImagesVaultMb, 1843); // 18% of 10240 MB
  assert.equal(tenGbConfig.maxDatabaseJsonMb, 205); // 2% of 10240 MB
  assert.equal(
    tenGbConfig.maxKnowledgeDbMb + tenGbConfig.maxImagesVaultMb + tenGbConfig.maxDatabaseJsonMb,
    10240,
  );

  // Unit conversions & formatting
  assert.equal(convertToMb(10, 'GB'), 10240);
  assert.equal(convertFromMb(10240, 'GB'), 10);
  assert.equal(formatMemoryMb(10240, 'GB'), '10 GB');
  assert.equal(formatMemoryMb(512, 'MB'), '512 MB');
  assert.equal(formatMemoryMb(1536), '1.5 GB');

  // Auto-scale helper for 20 GB
  const scaled20 = computeAutoScaledSubLimits(20480);
  assert.equal(scaled20.maxKnowledgeDbMb, 16384);
  assert.equal(scaled20.maxDatabaseJsonMb, 410);
  assert.equal(scaled20.maxKnowledgeDbMb + scaled20.maxImagesVaultMb + scaled20.maxDatabaseJsonMb, 20480);

  // Manual sub-limits when autoScaleSubLimits === false (supports > 10 GB)
  const manualTenGb = sanitizeSiteLimitsConfig({
    maxTotalStorageMb: 20480,
    autoScaleSubLimits: false,
    maxKnowledgeDbMb: 15000,
    maxImagesVaultMb: 4000,
    maxDatabaseJsonMb: 250,
  });
  assert.ok(manualTenGb);
  assert.equal(manualTenGb.autoScaleSubLimits, false);
  assert.equal(manualTenGb.maxKnowledgeDbMb, 15000);
  assert.equal(manualTenGb.maxImagesVaultMb, 4000);
  assert.equal(manualTenGb.maxDatabaseJsonMb, 250);

  const resolvedFallback = resolveSiteLimitsConfig(undefined, {
    maxRamLimitMb: 768,
    backgroundMode: 'eco',
    autoEmergencyBrake: false,
    maxCpuLagMs: 250,
  });
  assert.equal(resolvedFallback.maxSiteRamMb, 768);
  assert.equal(resolvedFallback.autoRamBrakeEnabled, false);
  assert.equal(resolvedFallback.maxTotalStorageMb, DEFAULT_SITE_LIMITS_CONFIG.maxTotalStorageMb);

  // Legacy database.json without siteLimitsConfig
  const legacyParsed = parseDiaryPayload(JSON.stringify({ logs: [], dailyLogs: [] }));
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.state.siteLimitsConfig, undefined);
  }

  // Enriched legacy database.json with custom sub-limits and NO autoScaleSubLimits field preserves exact sub-limits
  const enrichedParsed = parseDiaryPayload(
    JSON.stringify({
      logs: [],
      dailyLogs: [],
      siteLimitsConfig: {
        maxSiteRamMb: 4096,
        ramInputUnit: 'GB',
        ramSoftWarningPercent: 85,
        autoRamBrakeEnabled: true,
        maxTotalStorageMb: 10240,
        storageInputUnit: 'GB',
        autoScaleSubLimits: true,
        maxKnowledgeDbMb: 60,
        maxImagesVaultMb: 30,
        maxDatabaseJsonMb: 10,
        onStorageFullPolicy: 'auto_prune_least_used',
      },
    }),
  );
  assert.equal(enrichedParsed.ok, true);
  if (enrichedParsed.ok) {
    assert.equal(enrichedParsed.state.siteLimitsConfig?.maxSiteRamMb, 4096);
    assert.equal(enrichedParsed.state.siteLimitsConfig?.maxTotalStorageMb, 10240);
    assert.equal(enrichedParsed.state.siteLimitsConfig?.maxKnowledgeDbMb, 8192);
    assert.equal(enrichedParsed.state.siteLimitsConfig?.onStorageFullPolicy, 'auto_prune_least_used');
  }
});

test('resourceGuard: soft RAM warning frees caches, slows background intervals, and syncs site limits', () => {
  const guard = createResourceGuard({
    maxRamLimitMb: 512,
    backgroundMode: 'normal',
    autoEmergencyBrake: true,
  });

  let cacheClears = 0;
  guard.registerCleanupCallback(() => {
    cacheClears += 1;
  });

  guard.updateSiteLimits({
    maxSiteRamMb: 1000,
    ramSoftWarningPercent: 80,
    autoRamBrakeEnabled: true,
  });

  const snapAfterUpdate = guard.getSnapshot();
  assert.equal(snapAfterUpdate.settings.maxRamLimitMb, 1000);
  assert.equal(snapAfterUpdate.siteLimits.maxSiteRamMb, 1000);
  assert.equal(snapAfterUpdate.ramSoftWarningPercent, 80);

  // Below 80% (700 MB / 1000 MB) -> no soft warning
  guard.recordSampleAndEvaluate({ ramUsedMb: 700, cpuLagMs: 12 });
  assert.equal(guard.getSnapshot().ramSoftWarningActive, false);
  const normalDelay = guard.getPauseDelayMs();
  const normalQuiet = guard.getQuietStudyIntervalMs();

  // At 85% (850 MB / 1000 MB >= 80% soft warning, < 100% hard brake)
  guard.recordSampleAndEvaluate({ ramUsedMb: 850, cpuLagMs: 12 });
  assert.equal(guard.getSnapshot().ramSoftWarningActive, true);
  assert.ok(cacheClears >= 1, 'Soft warning should trigger registered cache cleanup callbacks');
  assert.ok(
    guard.getPauseDelayMs() > normalDelay,
    'Soft warning should slow down pause delay between background steps',
  );
  assert.ok(
    guard.getQuietStudyIntervalMs() > normalQuiet,
    'Soft warning should slow down quiet background study interval',
  );

  guard.destroy();
});

test('computeSiteStorageLimitsReport & enforceKnowledgeStorageLimit: pause_learning vs auto_prune_least_used (protects pinned)', async () => {
  const report = computeSiteStorageLimitsReport(
    {
      databaseJsonBytes: 2 * 1024 * 1024,
      webKnowledgeBytes: 32 * 1024 * 1024,
      imagesBytes: 5 * 1024 * 1024,
      totalBrainBytes: 39 * 1024 * 1024,
    },
    {
      maxTotalStorageMb: 50,
      maxKnowledgeDbMb: 30,
      maxImagesVaultMb: 15,
      maxDatabaseJsonMb: 5,
      onStorageFullPolicy: 'pause_learning',
    },
  );

  assert.equal(report.knowledgeDb.level, 'over');
  assert.equal(report.total.level, 'good');
  assert.equal(report.anyOverLimit, true);
  assert.equal(report.learningPausedByLimit, true);
  assert.ok(report.warningMessage);

  // Test enforceKnowledgeStorageLimit against IndexedDB fallback store
  await clearWebKnowledgeForTests();
  const pinnedItem = makeBigKnowledgeItem('pinned_keep', 2, {
    pinned: true,
    usedCount: 0,
    learnedAt: '2024-01-01T00:00:00.000Z',
  });
  const oldUnused = makeBigKnowledgeItem('old_unused', 2, {
    pinned: false,
    usedCount: 0,
    learnedAt: '2024-02-01T00:00:00.000Z',
  });
  const activeItems = Array.from({ length: 58 }, (_, idx) =>
    makeBigKnowledgeItem(`active_${idx}`, 2, {
      pinned: false,
      usedCount: 5 + idx,
      lastUsedAt: '2026-12-20T00:00:00.000Z',
      learnedAt: `2026-06-${String((idx % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
    }),
  );

  await saveWebKnowledgeItems([pinnedItem, oldUnused, ...activeItems]);
  // Stored ~60 items (~110-150 KB). Incoming bytes push projected knowledge over the 2 MB cap.
  const incomingPushBytes = 2 * 1024 * 1024 - 40_000;

  // 1) pause_learning policy blocks writes without deleting anything
  const pauseLimits: Partial<SiteLimitsConfig> = {
    maxTotalStorageMb: 10,
    maxKnowledgeDbMb: 2,
    maxImagesVaultMb: 5,
    maxDatabaseJsonMb: 3,
    onStorageFullPolicy: 'pause_learning',
  };
  const pauseRes = await enforceKnowledgeStorageLimit({
    limits: pauseLimits,
    incomingBytes: incomingPushBytes,
  });
  assert.equal(pauseRes.allowed, false);
  assert.equal(pauseRes.prunedCount, 0);
  assert.ok(pauseRes.reason?.includes('пауза'));
  assert.equal((await getAllWebKnowledge()).length, 60);

  // 2) auto_prune_least_used prunes oldest/least-used unpinned first, NEVER deletes pinned
  const pruneLimits: Partial<SiteLimitsConfig> = {
    maxTotalStorageMb: 10,
    maxKnowledgeDbMb: 2,
    maxImagesVaultMb: 5,
    maxDatabaseJsonMb: 3,
    onStorageFullPolicy: 'auto_prune_least_used',
  };
  const pruneRes = await enforceKnowledgeStorageLimit({
    limits: pruneLimits,
    incomingBytes: incomingPushBytes,
  });
  assert.equal(pruneRes.allowed, true);
  assert.ok(pruneRes.prunedCount >= 1);
  assert.equal(pruneRes.prunedIds[0], 'old_unused', 'Oldest unused unpinned record should be pruned first');
  assert.ok(!pruneRes.prunedIds.includes('pinned_keep'), 'Pinned record must NEVER be pruned');

  const remaining = await getAllWebKnowledge();
  assert.ok(remaining.some((item) => item.id === 'pinned_keep'));
  assert.ok(!remaining.some((item) => item.id === 'old_unused'));

  await clearWebKnowledgeForTests();
});

test('youtubeLearner: extracts YouTube video IDs cleanly from all URL formats', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/abc123XYZ_-?t=90'), 'abc123XYZ_-');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/987654321ab'), '987654321ab');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/embed/1234567890A'), '1234567890A');
  assert.equal(extractYouTubeVideoId('https://m.youtube.com/live/QWERTY12345'), 'QWERTY12345');
  assert.equal(extractYouTubeVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('not a url'), null);
});

test('youtubeLearner: parses YouTube Atom RSS XML, Reddit JSON, and Stack Exchange JSON strictly for Fitness & Health', () => {
  // Domain lock check: strictly sport or health (never sexology_love)
  assert.equal(coerceFitnessHealthDomain('sport'), 'sport');
  assert.equal(coerceFitnessHealthDomain('health'), 'health');
  assert.equal(coerceFitnessHealthDomain('sexology_love'), 'health');
  assert.equal(coerceFitnessHealthDomain('style'), 'health');

  // Curated sources contain ONLY sport & health
  assert.ok(CURATED_YOUTUBE_CHANNELS.every((c) => c.domain === 'sport' || c.domain === 'health'));
  assert.deepEqual(Object.keys(FITNESS_HEALTH_SUBREDDITS).sort(), ['health', 'sport']);
  assert.deepEqual(Object.keys(STACK_EXCHANGE_SITES).sort(), ['health', 'sport']);

  // 1) YouTube Atom RSS XML parser
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
    <entry>
      <yt:videoId>Hypertro123</yt:videoId>
      <title>Optimal Weekly Volume for Muscle Hypertrophy &amp; Recovery</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=Hypertro123"/>
      <published>2026-04-12T14:00:00+00:00</published>
      <media:group>
        <media:description>10 to 20 hard sets per muscle group per week maximizes hypertrophy while preserving sleep and HRV recovery. Deload every 4 to 6 weeks when fatigue accumulates.</media:description>
      </media:group>
    </entry>
  </feed>`;

  const ytItems = parseYouTubeAtomFeedXml(sampleXml, CURATED_YOUTUBE_CHANNELS[0], 3);
  assert.equal(ytItems.length, 1);
  assert.equal(ytItems[0].sourceName, 'YouTube');
  assert.equal(ytItems[0].domain, 'sport');
  assert.equal(ytItems[0].year, 2026);
  assert.ok(ytItems[0].title.includes('Optimal Weekly Volume'));
  assert.equal(ytItems[0].url, 'https://www.youtube.com/watch?v=Hypertro123');

  // 2) Reddit Search JSON parser (filters stickied & low-score/empty posts)
  const redditPayload = {
    data: {
      children: [
        {
          data: {
            id: 'sticky1',
            title: 'Weekly Daily Questions Sticky Thread',
            selftext: 'Please post your questions here.',
            score: 500,
            stickied: true,
            subreddit: 'Fitness',
          },
        },
        {
          data: {
            id: 'low1',
            title: 'Quick question about bench press?',
            selftext: '[removed]',
            score: 2,
            stickied: false,
            subreddit: 'Fitness',
          },
        },
        {
          data: {
            id: 'good1',
            title: '16-Week Progressive Overload Analysis on Natural Hypertrophy',
            selftext:
              'Tracking RIR 1-2 across 14 weekly sets for chest and back led to steady strength gains without HRV suppression or sleep disruption.',
            score: 245,
            num_comments: 64,
            permalink: '/r/naturalbodybuilding/comments/good1/analysis/',
            subreddit: 'naturalbodybuilding',
            created_utc: 1767225600,
            stickied: false,
          },
        },
      ],
    },
  };

  const redditItems = parseRedditSearchJson(redditPayload, 'хипертрофия обем', 'sport', 'Fitness');
  assert.equal(redditItems.length, 1);
  assert.equal(redditItems[0].sourceName, 'Reddit');
  assert.equal(redditItems[0].domain, 'sport');
  assert.ok(redditItems[0].title.includes('[r/naturalbodybuilding]'));
  assert.equal(redditItems[0].citations, 245);

  // 3) Stack Exchange API v2.3 parser + HTML entity stripping
  assert.equal(stripHtmlEntities('<p>HRV &amp; RHR &gt; baseline &quot;test&quot;</p>'), 'HRV & RHR > baseline "test"');

  const sePayload = {
    items: [
      {
        question_id: 9991,
        title: 'Why does resting heart rate rise &amp; HRV drop before viral illness?',
        body: '<p>Autonomic nervous system shifts toward sympathetic dominance 24-48 hours before fever onset, raising RHR by 5-8 bpm and suppressing nocturnal HRV.</p>',
        score: 38,
        answer_count: 3,
        is_answered: true,
        link: 'https://medicalsciences.stackexchange.com/q/9991',
        tags: ['hrv', 'sleep', 'vitals'],
        creation_date: 1767225600,
      },
      {
        question_id: 9992,
        title: 'Downvoted off-topic question',
        body: '<p>Negative score should be ignored.</p>',
        score: -2,
      },
    ],
  };

  const seItems = parseStackExchangeResponse(sePayload, 'HRV пулс боледуване', 'health', 'medicalsciences');
  assert.equal(seItems.length, 1);
  assert.equal(seItems[0].sourceName, 'StackExchange');
  assert.equal(seItems[0].domain, 'health');
  assert.ok(seItems[0].title.includes('[SE:medicalsciences]'));
  assert.equal(seItems[0].confidence, 84);

  // 4) computeWebKnowledgeStats accurately tallies YouTube, Reddit, StackExchange
  const stats = computeWebKnowledgeStats([...ytItems, ...redditItems, ...seItems]);
  assert.equal(stats.total, 3);
  assert.equal(stats.bySource.YouTube, 1);
  assert.equal(stats.bySource.Reddit, 1);
  assert.equal(stats.bySource.StackExchange, 1);
});

test('buildLocalDatabaseCoachAnswer: answers strictly from own database (0 API) using biometrics, rules, and IndexedDB knowledge', () => {
  const result = buildLocalDatabaseCoachAnswer({
    question: 'Какъв обем за хипертрофия да направя при днешния ми сън и RHR?',
    todayKey: '2026-12-28',
    dailyLogs: [
      {
        date: '2026-12-28',
        weightKg: 81.2,
        sleepHours: 7.8,
        restingHr: 54,
        hrv: 68,
        completedHabits: [],
      },
    ],
    hevyWorkouts: [
      {
        id: 'w1',
        title: 'Push Hypertrophy',
        startTime: '2026-12-27T17:00:00Z',
        date: '2026-12-27',
        exercises: [],
        totalVolumeKg: 11200,
        maxWeightKg: 100,
        totalSets: 16,
        importedAt: '2026-12-27T18:30:00Z',
      },
    ],
    localBrainRules: [
      {
        id: 'r_hypertrophy',
        text: 'При сън над 7.5 ч прогресирай с +1 повторение или +2.5 кг на основните бутащи упражнения.',
        keywords: ['хипертрофия', 'обем', 'сън', 'тренировка'],
        category: 'training',
        domain: 'sport',
        weight: 8,
        hits: 3,
        updatedAt: '2026-12-20T10:00:00Z',
        source: 'manual',
      },
    ],
    webKnowledge: [
      makeBigKnowledgeItem('wk_1', 1, {
        title: 'Optimal Weekly Hypertrophy Volume',
        summary: '10–20 hard sets per muscle group per week at RIR 1–2 optimizes hypertrophy.',
      }),
    ],
  });

  assert.ok(result.answer.includes('54 bpm'));
  assert.ok(result.answer.includes('Push Hypertrophy'));
  assert.ok(result.answer.includes('Optimal Weekly Hypertrophy Volume'));
  assert.deepEqual(result.usedRuleIds, ['r_hypertrophy']);
  assert.deepEqual(result.usedWebKnowledgeIds, ['wk_1']);
  assert.ok(result.confidenceScore >= 50);
  assert.ok(result.localSourceDetail.length > 0);
});

