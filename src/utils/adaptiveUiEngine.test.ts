import assert from 'node:assert/strict';
import test from 'node:test';
import type { UiAdaptationState } from '../types/fitness';
import {
  DEFAULT_UI_ADAPTATION,
  captureLockedOrder,
  computePersonalScore,
  getAverageFindTimeSec,
  getTopAdaptedModules,
  mergeUiAdaptationStates,
  recordModuleDwell,
  recordModuleInteraction,
  sanitizeUiAdaptation,
  sortItemsByUiAdaptation,
} from './adaptiveUiEngine';

test('computePersonalScore matches exact formula and applies >5s search-difficulty bonus', () => {
  const now = Date.parse('2026-12-15T12:00:00.000Z');
  const fastScore = computePersonalScore(
    {
      clicks: 4,
      searchHits: 2,
      totalFindTimeMs: 8_000,
      findSamples: 2,
      dwellSeconds: 90,
      lastUsedAt: '2026-12-15T10:00:00.000Z',
    },
    now,
  );
  assert.equal(fastScore, 25);

  const slowScore = computePersonalScore(
    {
      clicks: 4,
      searchHits: 2,
      totalFindTimeMs: 20_000,
      findSamples: 2,
      dwellSeconds: 90,
      lastUsedAt: '2026-12-15T10:00:00.000Z',
    },
    now,
  );
  assert.equal(slowScore, 40);
});

test('recordModuleInteraction excludes AFK find times over 60 seconds', () => {
  let state: UiAdaptationState = { ...DEFAULT_UI_ADAPTATION, stats: {} };
  state = recordModuleInteraction(state, {
    moduleId: 'checkin-body-sleep',
    viaSearch: true,
    findTimeMs: 95_000,
    nowIso: '2026-12-15T12:00:00.000Z',
  });

  const statAfterAfk = state.stats['checkin-body-sleep'];
  assert.equal(statAfterAfk.clicks, 1);
  assert.equal(statAfterAfk.searchHits, 1);
  assert.equal(statAfterAfk.findSamples, 0);
  assert.equal(statAfterAfk.totalFindTimeMs, 0);

  state = recordModuleInteraction(state, {
    moduleId: 'checkin-body-sleep',
    viaSearch: false,
    findTimeMs: 8_400,
    nowIso: '2026-12-15T12:01:00.000Z',
  });
  const statAfterValid = state.stats['checkin-body-sleep'];
  assert.equal(statAfterValid.findSamples, 1);
  assert.equal(getAverageFindTimeSec(statAfterValid), 8.4);
});

test('computePersonalScore smoothly decays modules unused for more than 14 days', () => {
  const now = Date.parse('2026-12-31T12:00:00.000Z');
  const recent = computePersonalScore(
    {
      clicks: 10,
      searchHits: 0,
      totalFindTimeMs: 0,
      findSamples: 0,
      dwellSeconds: 0,
      lastUsedAt: '2026-12-20T12:00:00.000Z',
    },
    now,
  );
  const stale = computePersonalScore(
    {
      clicks: 10,
      searchHits: 0,
      totalFindTimeMs: 0,
      findSamples: 0,
      dwellSeconds: 0,
      lastUsedAt: '2026-11-25T12:00:00.000Z',
    },
    now,
  );

  assert.equal(recent, 30);
  assert.ok(stale < recent, `expected stale (${stale}) < recent (${recent})`);
  assert.ok(stale >= 30 * 0.25, 'decay respects floor multiplier');
});

test('sortItemsByUiAdaptation respects enabled, lockedLayout, and score ordering', () => {
  const now = Date.parse('2026-12-15T12:00:00.000Z');
  let state: UiAdaptationState = { ...DEFAULT_UI_ADAPTATION, stats: {} };
  state = recordModuleInteraction(state, {
    moduleId: 'c',
    viaSearch: true,
    findTimeMs: 9_000,
    nowIso: '2026-12-15T11:50:00.000Z',
  });
  state = recordModuleDwell(state, 'b', 60, '2026-12-15T11:55:00.000Z');

  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  const autoSorted = sortItemsByUiAdaptation(items, (x) => x.id, state, now);
  assert.deepEqual(
    autoSorted.map((x) => x.id),
    ['c', 'b', 'a'],
  );

  const disabledSorted = sortItemsByUiAdaptation(
    items,
    (x) => x.id,
    { ...state, enabled: false },
    now,
  );
  assert.deepEqual(
    disabledSorted.map((x) => x.id),
    ['a', 'b', 'c'],
  );

  const lockedOrder = captureLockedOrder(['a', 'b', 'c'], state.stats, now);
  let lockedState: UiAdaptationState = { ...state, lockedLayout: true, lockedOrder };
  for (let i = 0; i < 10; i++) {
    lockedState = recordModuleInteraction(lockedState, {
      moduleId: 'a',
      viaSearch: true,
      nowIso: '2026-12-15T11:59:00.000Z',
    });
  }
  const frozenSorted = sortItemsByUiAdaptation(items, (x) => x.id, lockedState, now);
  assert.deepEqual(
    frozenSorted.map((x) => x.id),
    ['c', 'b', 'a'],
  );

  const top = getTopAdaptedModules(lockedState.stats, undefined, 2, now);
  assert.equal(top[0].moduleId, 'a');
});

test('sanitizeUiAdaptation and mergeUiAdaptationStates handle legacy & reset states safely', () => {
  assert.equal(sanitizeUiAdaptation(undefined), undefined);

  const disk = sanitizeUiAdaptation({
    enabled: true,
    lockedLayout: false,
    resetAt: '2026-12-15T12:05:00.000Z',
    stats: {},
  });
  const staleCache = sanitizeUiAdaptation({
    enabled: true,
    lockedLayout: false,
    stats: {
      'checkin-body-sleep': {
        clicks: 9,
        searchHits: 3,
        totalFindTimeMs: 12000,
        findSamples: 2,
        dwellSeconds: 45,
        lastUsedAt: '2026-12-15T12:00:00.000Z',
      },
    },
  });

  const merged = mergeUiAdaptationStates(disk, staleCache ?? null);
  assert.deepEqual(merged.stats, {});
});
