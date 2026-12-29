import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceCrawlCursor,
  buildPrioritizedTopicQueue,
  formatStudySessionReport,
  getCrawlCursor,
  getCrawlCursorsSummary,
  loadCrawlCursors,
  resetCrawlCursors,
} from './crawlCursors';
import { parseDiaryPayload } from './fitnessMath';
import { AUTONOMOUS_STUDY_TOPICS } from './freeWebResearcher';
import { clearWebKnowledgeForTests, saveWebKnowledgeItems } from './imageVault';
import {
  parsePipedOrInvidiousSearch,
  parsePullPushSubmissionsJson,
  researchMultiSourceFitnessHealth,
  runMultiSourceStudySession,
} from './youtubeLearner';

test('Topic pool has 60+ concrete Fitness & Vitals topics strictly in sport & health', () => {
  const domains = Object.keys(AUTONOMOUS_STUDY_TOPICS).sort();
  assert.deepEqual(domains, ['health', 'sport']);
  assert.ok(
    AUTONOMOUS_STUDY_TOPICS.sport.length >= 30,
    `Expected >= 30 sport topics, got ${AUTONOMOUS_STUDY_TOPICS.sport.length}`,
  );
  assert.ok(
    AUTONOMOUS_STUDY_TOPICS.health.length >= 30,
    `Expected >= 30 health topics, got ${AUTONOMOUS_STUDY_TOPICS.health.length}`,
  );
  const allTopics = [...AUTONOMOUS_STUDY_TOPICS.sport, ...AUTONOMOUS_STUDY_TOPICS.health];
  assert.ok(allTopics.length >= 60);
  // Ensure no dating/sexology terms leaked into the autonomous pool
  for (const topic of allTopics) {
    assert.ok(!/(dating|flirt|romance|erect|sexology|attachment)/i.test(topic), `Unexpected topic: ${topic}`);
  }
});

test('Crawl cursors advance 1 -> 2 -> 3, prioritize least-explored topics, reset cleanly, and preserve database.json compatibility', () => {
  resetCrawlCursors();
  assert.equal(getCrawlCursor('openalex', 'creatine hydration'), 1);

  const p2 = advanceCrawlCursor('openalex', 'creatine hydration');
  assert.equal(p2, 2);
  const p3 = advanceCrawlCursor('openalex', 'creatine hydration');
  assert.equal(p3, 3);
  assert.equal(getCrawlCursor('openalex', 'creatine hydration'), 3);

  const summary = getCrawlCursorsSummary();
  assert.equal(summary.trackedKeys, 1);
  assert.equal(summary.maxPage, 3);
  assert.equal(summary.totalAdvances, 2);

  // buildPrioritizedTopicQueue puts lowest-cursor topics before higher-cursor ones
  const cursors = loadCrawlCursors();
  advanceCrawlCursor('openalex', 'topic A', 4, cursors);
  advanceCrawlCursor('europepmc', 'topic A', 4, cursors);
  advanceCrawlCursor('openalex', 'topic B', 1, cursors);
  advanceCrawlCursor('europepmc', 'topic B', 1, cursors);

  const queue = buildPrioritizedTopicQueue({
    topicPools: {
      sport: ['topic A', 'topic B', 'topic C'],
      health: ['health 1'],
    },
    domains: ['sport'],
    cursors,
    cursorSources: ['openalex', 'europepmc'],
    rng: () => 0.5,
  });
  assert.equal(queue[0].topic, 'topic C', 'Cursor 1 topic should be first');
  assert.equal(queue[1].topic, 'topic B', 'Cursor 2 topic should be second');
  assert.equal(queue[2].topic, 'topic A', 'Cursor 5 topic should be last');

  // Reset clears everything
  resetCrawlCursors();
  assert.equal(getCrawlCursor('openalex', 'creatine hydration'), 1);
  assert.equal(getCrawlCursorsSummary().trackedKeys, 0);

  // database.json backward compatibility with optional crawlCursors
  const parsed = parseDiaryPayload(
    JSON.stringify({
      logs: [],
      dailyLogs: [],
      webAutoLearnSettings: {
        enabled: true,
        autoResearchInChat: true,
        autoAskGeminiWhenUnsure: true,
        crawlCursors: {
          'openalex:mechanical tension': 3,
          'stackexchange:hrv recovery': 2,
          'invalid:zero': 0,
        },
      },
    }),
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.state.webAutoLearnSettings?.crawlCursors?.['openalex:mechanical tension'], 3);
    assert.equal(parsed.state.webAutoLearnSettings?.crawlCursors?.['stackexchange:hrv recovery'], 2);
    assert.equal(parsed.state.webAutoLearnSettings?.crawlCursors?.['invalid:zero'], undefined);
  }
});

test('Parsers: parsePipedOrInvidiousSearch and parsePullPushSubmissionsJson extract valid Fitness & Health items', () => {
  const pipedItems = parsePipedOrInvidiousSearch(
    {
      items: [
        {
          url: '/watch?v=AbCdEfGh123',
          title: 'Lengthened Partials vs Full ROM Meta-Analysis',
          uploaderName: 'Jeff Nippard',
          shortDescription:
            'New randomized controlled trial compares stretch-mediated hypertrophy across 12 weeks of resistance training.',
        },
      ],
    },
    'stretch mediated hypertrophy',
    'sport',
  );
  assert.equal(pipedItems.length, 1);
  assert.equal(pipedItems[0].sourceName, 'YouTube');
  assert.equal(pipedItems[0].url, 'https://www.youtube.com/watch?v=AbCdEfGh123');

  const ppItems = parsePullPushSubmissionsJson(
    {
      data: [
        {
          id: 'pp123',
          title: 'Tracking resting heart rate and HRV before respiratory infection',
          selftext:
            'My nocturnal RHR jumped +6 bpm and HRV dropped 22 ms 36 hours before sore throat symptoms appeared.',
          score: 142,
          num_comments: 31,
          permalink: '/r/sleep/comments/pp123/rhr_hrv/',
          subreddit: 'sleep',
          created_utc: 1767225600,
        },
      ],
    },
    'resting heart rate illness',
    'health',
    'sleep',
  );
  assert.equal(ppItems.length, 1);
  assert.equal(ppItems[0].sourceName, 'Reddit');
  assert.equal(ppItems[0].domain, 'health');
});

test('formatStudySessionReport: formats success, duplicate-only, offline failure, abort, and limit block without 0 €', () => {
  const okMsg = formatStudySessionReport({
    addedCount: 16,
    duplicateCount: 9,
    failedOrTimeoutCount: 1,
    totalLibraryCount: 396,
  });
  assert.ok(okMsg.includes('✅ Интензивната сесия завърши: +16 нови (9 вече научени • 1 таймаута) • Общо: 396 • Безплатно (0 API)'));
  assert.ok(!okMsg.includes('0 €'));

  const dupMsg = formatStudySessionReport({
    addedCount: 0,
    duplicateCount: 24,
    failedOrTimeoutCount: 0,
    totalLibraryCount: 380,
  });
  assert.ok(dupMsg.includes('⚠️ Всички 24 проверени резултата вече са научени'));
  assert.ok(dupMsg.includes('курсорите са преместени'));
  assert.ok(dupMsg.includes('Безплатно (0 API)'));
  assert.ok(!dupMsg.includes('0 €'));

  const netMsg = formatStudySessionReport({
    addedCount: 0,
    duplicateCount: 0,
    failedOrTimeoutCount: 8,
    totalLibraryCount: 380,
  });
  assert.ok(netMsg.includes('🌐 Източниците не отговориха'));
  assert.ok(!netMsg.includes('0 €'));

  const limitMsg = formatStudySessionReport({
    addedCount: 0,
    duplicateCount: 0,
    failedOrTimeoutCount: 0,
    totalLibraryCount: 380,
    blockedByLimitReason: 'Лимитът за знания (50 MB) е запълнен — самообучението е на пауза.',
  });
  assert.ok(limitMsg.startsWith('⛔ Спряно:'));
  assert.ok(limitMsg.includes('50 MB'));
  assert.ok(!limitMsg.includes('0 €'));
});

test('Paginated fetching + auto-skip duplicates + PullPush fallback + AbortController cancellation', async () => {
  await clearWebKnowledgeForTests();
  resetCrawlCursors();

  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  let reqSeq = 0;

  try {
    // Seed a duplicate record matching page 1 OpenAlex
    await saveWebKnowledgeItems([
      {
        id: 'existing_oa_p1',
        domain: 'sport',
        topic: 'creatine dosing',
        title: 'Duplicate Page 1 OpenAlex Study',
        summary: 'Already stored study from page 1.',
        sourceName: 'OpenAlex',
        url: 'https://doi.org/10.1000/dup-page-1',
        keywords: ['creatine'],
        learnedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      reqSeq += 1;
      const seq = reqSeq;

      if (url.includes('api.openalex.org')) {
        const page = Number(new URL(url).searchParams.get('page') ?? '1');
        return new Response(
          JSON.stringify({
            results: [
              page === 1
                ? {
                    display_name: 'Duplicate Page 1 OpenAlex Study',
                    doi: 'https://doi.org/10.1000/dup-page-1',
                    publication_year: 2024,
                    cited_by_count: 100,
                    abstract_inverted_index: {
                      Creatine: [0],
                      supplementation: [1],
                      increases: [2],
                      strength: [3],
                      and: [4],
                      hydration: [5],
                      in: [6],
                      resistance: [7],
                      trained: [8],
                      adults: [9],
                      significantly: [10],
                    },
                  }
                : {
                    display_name: `Fresh Page ${page} OpenAlex Study #${seq}`,
                    doi: `https://doi.org/10.1000/fresh-oa-p${page}-${seq}`,
                    publication_year: 2025,
                    cited_by_count: 42,
                    abstract_inverted_index: {
                      Fresh: [0],
                      hypertrophy: [1],
                      and: [2],
                      recovery: [3],
                      evidence: [4],
                      from: [5],
                      page: [6],
                      [`p${page}seq${seq}`]: [7],
                      with: [8],
                      measurable: [9],
                      gains: [10],
                    },
                  },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('europepmc')) {
        const page = Number(new URL(url).searchParams.get('page') ?? '1');
        return new Response(
          JSON.stringify({
            resultList: {
              result: [
                {
                  pmid: `EPMC_${page}_${seq}`,
                  title: `EuropePMC Study Page ${page} #${seq}`,
                  pubYear: '2025',
                  citedByCount: 25,
                  abstractText: `Trial ${seq} (page ${page}): Randomized clinical trial demonstrating significant improvements in strength, HRV, and sleep recovery across ${10 + seq} weeks.`,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('api.stackexchange.com')) {
        const page = Number(new URL(url).searchParams.get('page') ?? '1');
        return new Response(
          JSON.stringify({
            items: [
              {
                question_id: 7000 + page * 100 + seq,
                title: `StackExchange Q&A Page ${page} #${seq}`,
                body: `<p>Answer #${seq} (page ${page}): Evidence-based guidance for progressive overload, RIR tracking, and tendon recovery protocols.</p>`,
                score: 22,
                answer_count: 3,
                is_answered: true,
                link: `https://fitness.stackexchange.com/q/${7000 + page * 100 + seq}`,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('reddit.com')) {
        // Simulate Reddit blocking so PullPush fallback triggers!
        return new Response('Forbidden', { status: 403 });
      }

      if (url.includes('api.pullpush.io')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: `pp_${seq}`,
                title: `PullPush Fitness Discussion #${seq}`,
                selftext: `Discussion #${seq}: Long-term resistance training volume between 12 and 18 weekly sets produced steady hypertrophy and healthy HRV recovery.`,
                score: 95,
                num_comments: 21,
                permalink: `/r/Fitness/comments/pp_${seq}/discussion/`,
                subreddit: 'Fitness',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      // Wikipedia or YouTube empty 200
      return new Response(JSON.stringify({ query: { search: [] }, items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    // 1) First call on 'creatine dosing' hits page=1 with sort=cited_by_count:desc & sort=votes & t=month
    const cursors = loadCrawlCursors();
    const run1 = await researchMultiSourceFitnessHealth({
      query: 'creatine dosing',
      domain: 'sport',
      sources: ['science', 'stackexchange', 'reddit'],
      cursors,
    });
    assert.ok(run1.duplicateCount >= 1, 'Page 1 OpenAlex duplicate should be counted');
    assert.ok(run1.addedCount >= 2, 'Should add fresh EuropePMC + StackExchange + PullPush fallback items');
    assert.ok(
      requestedUrls.some((u) => u.includes('api.openalex.org') && u.includes('page=1') && u.includes('sort=cited_by_count:desc')),
      'OpenAlex run 1 must request page=1 sorted by citations',
    );
    assert.ok(
      requestedUrls.some((u) => u.includes('api.stackexchange.com') && u.includes('page=1') && u.includes('sort=votes')),
      'StackExchange run 1 must request page=1 sorted by votes',
    );
    assert.ok(
      requestedUrls.some((u) => u.includes('reddit.com') && u.includes('t=month')),
      'Reddit run 1 must use t=month',
    );
    assert.ok(
      requestedUrls.some((u) => u.includes('api.pullpush.io')),
      'PullPush fallback must be invoked when Reddit returns 403',
    );

    // 2) Second call on SAME topic MUST advance to page=2 with rotated sorts & time window t=year!
    requestedUrls.length = 0;
    const run2 = await researchMultiSourceFitnessHealth({
      query: 'creatine dosing',
      domain: 'sport',
      sources: ['science', 'stackexchange', 'reddit'],
      cursors,
    });
    assert.ok(run2.addedCount >= 3, 'Page 2 must bring fresh studies including OpenAlex page 2');
    assert.ok(
      requestedUrls.some((u) => u.includes('api.openalex.org') && u.includes('page=2') && u.includes('sort=publication_year:desc')),
      'OpenAlex run 2 must request page=2 sorted by publication_year:desc',
    );
    assert.ok(
      requestedUrls.some((u) => u.includes('api.stackexchange.com') && u.includes('page=2') && u.includes('sort=activity')),
      'StackExchange run 2 must request page=2 sorted by activity',
    );
    assert.ok(
      requestedUrls.some((u) => u.includes('reddit.com') && u.includes('t=year')),
      'Reddit run 2 must rotate to t=year',
    );

    // 3) Intensive session reaches targetCount cleanly with auto-skipping and diagnostic counters
    const sessionRes = await runMultiSourceStudySession({
      domain: 'all',
      targetCount: 6,
      sources: ['science', 'stackexchange'],
      pauseMsOverride: 0,
    });
    assert.ok(sessionRes.addedCount >= 6, `Expected >= 6 added, got ${sessionRes.addedCount}`);
    assert.equal(sessionRes.failedOrTimeoutCount, 0);
    assert.equal(sessionRes.blockedByLimitReason, undefined);

    // 4) AbortController immediately cancels cleanly
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    const abortedRes = await runMultiSourceStudySession({
      domain: 'sport',
      targetCount: 15,
      sources: ['science'],
      pauseMsOverride: 0,
      signal: abortCtrl.signal,
    });
    assert.equal(abortedRes.aborted, true);
    assert.equal(abortedRes.addedCount, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await clearWebKnowledgeForTests();
    resetCrawlCursors();
  }
});
