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
  createResourceGuard,
  resolveSiteLimitsConfig,
  sanitizeSiteLimitsConfig,
} from './resourceGuard';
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

test('SiteLimitsConfig: sanitizes, clamps ranges, and keeps database.json backward compatibility', () => {
  const sanitized = sanitizeSiteLimitsConfig({
    maxSiteRamMb: 4096, // clamped to 2048
    ramSoftWarningPercent: 25, // clamped to 50
    autoRamBrakeEnabled: false,
    maxTotalStorageMb: 4, // clamped to 10
    maxKnowledgeDbMb: 2000, // clamped to maxTotalStorageMb (10)
    maxImagesVaultMb: 500, // clamped to maxTotalStorageMb (10)
    maxDatabaseJsonMb: 200, // clamped to 10 (max 50 or total)
    onStorageFullPolicy: 'pause_learning',
  });

  assert.ok(sanitized);
  assert.equal(sanitized.maxSiteRamMb, 2048);
  assert.equal(sanitized.ramSoftWarningPercent, 50);
  assert.equal(sanitized.autoRamBrakeEnabled, false);
  assert.equal(sanitized.maxTotalStorageMb, 10);
  assert.equal(sanitized.maxKnowledgeDbMb, 10);
  assert.equal(sanitized.maxImagesVaultMb, 10);
  assert.equal(sanitized.maxDatabaseJsonMb, 10);
  assert.equal(sanitized.onStorageFullPolicy, 'pause_learning');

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

  // Enriched database.json with siteLimitsConfig
  const enrichedParsed = parseDiaryPayload(
    JSON.stringify({
      logs: [],
      dailyLogs: [],
      siteLimitsConfig: {
        maxSiteRamMb: 1024,
        ramSoftWarningPercent: 85,
        autoRamBrakeEnabled: true,
        maxTotalStorageMb: 100,
        maxKnowledgeDbMb: 60,
        maxImagesVaultMb: 30,
        maxDatabaseJsonMb: 10,
        onStorageFullPolicy: 'auto_prune_least_used',
      },
    }),
  );
  assert.equal(enrichedParsed.ok, true);
  if (enrichedParsed.ok) {
    assert.equal(enrichedParsed.state.siteLimitsConfig?.maxSiteRamMb, 1024);
    assert.equal(enrichedParsed.state.siteLimitsConfig?.maxTotalStorageMb, 100);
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
