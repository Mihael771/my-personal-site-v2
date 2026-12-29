import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GEMINI_MODELS,
  fetchAvailableGeminiModels,
  filterAndSortGeminiApiModels,
  resolveModelExecutionOrder,
} from './aiModelRegistry';
import { callGeminiWaterfallText, GeminiApiError } from './liveAiCoach';
import { createEmptyApiQuotaState, recordModelError } from './quotaTracker';

test('filterAndSortGeminiApiModels keeps only generateContent chat models and sorts by generation & power', () => {
  const filtered = filterAndSortGeminiApiModels([
    { name: 'models/text-embedding-004', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/imagen-3.0-generate-001', displayName: 'Imagen 3', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/aqa', displayName: 'AQA', supportedGenerationMethods: ['generateAnswer'] },
    { name: 'models/gemini-2.5-flash-tts', displayName: 'TTS', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash-Lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3-flash-preview', displayName: 'Gemini 3 Flash Preview', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3-pro-preview', displayName: 'Gemini 3 Pro Preview', supportedGenerationMethods: ['generateContent'] },
  ]);

  assert.deepEqual(
    filtered.map((m) => m.id),
    [
      'gemini-3-pro-preview',
      'gemini-3-flash-preview',
      'gemini-2.5-pro',
      'gemini-2.5-flash-lite',
    ],
  );
  assert.equal(filtered[0].tier, 'pro');
  assert.equal(filtered[1].tier, 'flash');
  assert.equal(filtered[3].tier, 'lite');
});

test('DEFAULT_GEMINI_MODELS includes popular Gemini 2.5, 3, and 3.5 series', () => {
  const ids = DEFAULT_GEMINI_MODELS.map((m) => m.id);
  for (const expected of [
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-3-pro-preview',
    'gemini-3-flash-preview',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
  ]) {
    assert.ok(ids.includes(expected), `Expected built-in catalog to include ${expected}`);
  }
});

test('resolveModelExecutionOrder honors manual strict mode, manual fallback mode, and auto quota-aware mode', () => {
  const nowMs = Date.parse('2026-06-10T16:00:00Z');
  let quota = createEmptyApiQuotaState(nowMs);
  quota = recordModelError(
    quota,
    'gemini-3.5-flash-lite',
    { httpStatus: 429, isDailyLimit: true, errorMessage: 'daily quota exceeded' },
    nowMs,
  );

  // 1. Auto skips exhausted gemini-3.5-flash-lite and picks gemini-2.5-flash-lite first
  const autoPlan = resolveModelExecutionOrder({
    selection: { mode: 'auto', selectedModelId: 'gemini-2.5-flash', allowFallbackOnLimit: true },
    quotaState: quota,
    nowMs,
  });
  assert.equal(autoPlan.modelsToTry[0], 'gemini-2.5-flash-lite');

  // 2. Manual with allowFallbackOnLimit = false tries ONLY the selected model
  const strictManual = resolveModelExecutionOrder({
    selection: { mode: 'manual', selectedModelId: 'gemini-2.5-pro', allowFallbackOnLimit: false },
    quotaState: quota,
    nowMs,
  });
  assert.deepEqual(strictManual.modelsToTry, ['gemini-2.5-pro']);

  // 3. Manual with allowFallbackOnLimit = true tries selected first, then healthy backups
  const fallbackManual = resolveModelExecutionOrder({
    selection: { mode: 'manual', selectedModelId: 'gemini-3-pro-preview', allowFallbackOnLimit: true },
    quotaState: quota,
    nowMs,
  });
  assert.equal(fallbackManual.modelsToTry[0], 'gemini-3-pro-preview');
  assert.ok(fallbackManual.modelsToTry.length >= 3);
  assert.equal(fallbackManual.modelsToTry[1], 'gemini-2.5-flash-lite');
});

test('callGeminiWaterfallText respects manual strict mode (no silent switch) and manual fallback (reports switchedFromModel) without paid google_search', async () => {
  const originalFetch = globalThis.fetch;
  try {
    // A) Manual strict mode: 429 on selected model must NOT switch to another model
    const strictUrls: string[] = [];
    let sentBodyStr = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      strictUrls.push(String(input));
      sentBodyStr = String(init?.body ?? '');
      return new Response(
        JSON.stringify({ error: { message: 'Quota exceeded for gemini-2.5-pro', status: 'RESOURCE_EXHAUSTED' } }),
        { status: 429, statusText: 'Too Many Requests' },
      );
    }) as typeof fetch;

    await assert.rejects(
      () =>
        callGeminiWaterfallText({
          apiKey: 'test-key',
          systemInstruction: 'Тест',
          contents: [{ role: 'user', parts: [{ text: 'Здравей' }] }],
          modelSelection: {
            mode: 'manual',
            selectedModelId: 'gemini-2.5-pro',
            allowFallbackOnLimit: false,
          },
          apiQuotaState: createEmptyApiQuotaState(),
        }),
      (err: unknown) => {
        assert.ok(err instanceof GeminiApiError);
        assert.match(err.serverMessage, /gemini-2\.5-pro/);
        return true;
      },
    );
    assert.equal(strictUrls.length, 1);
    assert.ok(strictUrls[0].includes('gemini-2.5-pro'));
    assert.ok(!sentBodyStr.includes('google_search'), 'Must never send paid google_search tool');

    // B) Manual with allowFallbackOnLimit=true: 429 on selected -> switches & reports switchedFromModel
    const fallbackUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fallbackUrls.push(String(input));
      if (fallbackUrls.length === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'Overloaded', status: 'UNAVAILABLE' } }),
          { status: 503, statusText: 'Service Unavailable' },
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Успешен отговор от резервен модел' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const res = await callGeminiWaterfallText({
      apiKey: 'test-key',
      systemInstruction: 'Тест',
      contents: [{ role: 'user', parts: [{ text: 'Здравей' }] }],
      modelSelection: {
        mode: 'manual',
        selectedModelId: 'gemini-3-pro-preview',
        allowFallbackOnLimit: true,
      },
      apiQuotaState: createEmptyApiQuotaState(),
    });
    assert.equal(fallbackUrls.length, 2);
    assert.ok(fallbackUrls[0].includes('gemini-3-pro-preview'));
    assert.equal(res.fallbackUsed, true);
    assert.equal(res.switchedFromModel, 'gemini-3-pro-preview');
    assert.notEqual(res.modelName, 'gemini-3-pro-preview');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchAvailableGeminiModels queries v1beta/models and returns filtered list', async () => {
  const originalFetch = globalThis.fetch;
  try {
    let calledUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrl = String(input);
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/embedding-001', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const res = await fetchAvailableGeminiModels('my-secret-key');
    assert.ok(calledUrl.includes('/v1beta/models?key=my-secret-key'));
    assert.equal(res.models.length, 1);
    assert.equal(res.models[0].id, 'gemini-2.5-flash');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
