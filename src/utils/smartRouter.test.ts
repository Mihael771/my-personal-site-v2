import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LocalBrainRule, WebKnowledgeItem } from '../types/fitness';
import { decideExecutionPlan } from './smartRouter';
import type { RouterResourceState } from './resourceGuard';
import {
  buildInternalCriticInstruction,
  buildToneSystemInstruction,
} from './expertDomains';
import {
  GEMINI_MODEL,
  GEMINI_PRO_MODEL,
  askLiveAiCoach,
  getModelWaterfallOrder,
} from './liveAiCoach';

const HEALTHY_RESOURCES: RouterResourceState = {
  allowNetwork: true,
  emergencyBrakeActive: false,
  ramUsedMb: 95,
  ramLimitMb: 512,
  ramRatio: 95 / 512,
  backgroundMode: 'eco',
  cpuLevel: 'green',
};

const BLOCKED_RESOURCES: RouterResourceState = {
  allowNetwork: false,
  emergencyBrakeActive: true,
  ramUsedMb: 540,
  ramLimitMb: 512,
  ramRatio: 540 / 512,
  backgroundMode: 'paused',
  cpuLevel: 'red',
};

const SAMPLE_RULES: LocalBrainRule[] = [
  {
    id: 'r1',
    text: 'Намали сериите за гърди с 20% ако сънят е под 6 часа.',
    keywords: ['гърди', 'серии', 'тренировка', 'сън'],
    category: 'training',
    domain: 'sport',
    weight: 4,
    hits: 2,
    updatedAt: '2026-01-01T10:00:00.000Z',
    source: 'manual',
  },
];

const SAMPLE_WEB: WebKnowledgeItem[] = [];

describe('smartRouter — decideExecutionPlan', () => {
  it('skips internet search and prefers fast model on everyday short chat', () => {
    const plan = decideExecutionPlan(
      'Тя ми писа „хаха добре“, как да ѝ отговоря кратко?',
      false,
      [],
      SAMPLE_WEB,
      HEALTHY_RESOURCES,
      { autopilotEnabled: true },
    );

    assert.equal(plan.isEverydayChat, true);
    assert.equal(plan.shouldSearchInternet, false);
    assert.equal(plan.preferProModel, false);
    assert.equal(plan.usedDeepMode, false);
    assert.equal(plan.routingTrace.usedInternet, false);
    assert.ok(plan.routingTrace.autoDecisionReason?.includes('Автопилот'));
  });

  it('enables free internet search when confidence < 65% and query asks about substance/mechanism/protocol', () => {
    const plan = decideExecutionPlan(
      'Какъв е механизмът на цитрулин малат и каква е оптималната дозировка преди тренировка?',
      false,
      [],
      SAMPLE_WEB,
      HEALTHY_RESOURCES,
      { autopilotEnabled: true },
    );

    assert.equal(plan.shouldSearchInternet, true);
    assert.equal(plan.routingTrace.usedInternet, true);
    assert.ok(plan.confidenceScore < 65);
    assert.ok(
      plan.routingTrace.autoDecisionReason?.includes('безплатно научно търсене'),
    );
  });

  it('disables internet search when emergency RAM brake is active even on scientific queries', () => {
    const plan = decideExecutionPlan(
      'Как действа пептид BPC-157 и какви проучвания има?',
      false,
      [],
      SAMPLE_WEB,
      BLOCKED_RESOURCES,
      { autopilotEnabled: true },
    );

    assert.equal(plan.shouldSearchInternet, false);
    assert.ok(
      plan.routingTrace.autoDecisionReason?.includes('RAM защита'),
    );
  });

  it('prefers Pro model and activates Internal Critic (Deep Mode) on complex/strategic queries or images', () => {
    const visualPlan = decideExecutionPlan(
      'Виж този скрийншот от чата',
      true,
      SAMPLE_RULES,
      SAMPLE_WEB,
      HEALTHY_RESOURCES,
      { autopilotEnabled: true },
    );
    assert.equal(visualPlan.preferProModel, true);
    assert.equal(visualPlan.usedDeepMode, true);
    assert.equal(visualPlan.routingTrace.usedDeepMode, true);

    const strategicPlan = decideExecutionPlan(
      'Имам противоречиви биометрични данни: HRV пада трети ден, а тренировъчното плато стои. Направи стратегия за рекомпозиция и периодизация.',
      false,
      SAMPLE_RULES,
      SAMPLE_WEB,
      HEALTHY_RESOURCES,
      { autopilotEnabled: true, hasConflictingBiometrics: true },
    );
    assert.equal(strategicPlan.preferProModel, true);
    assert.equal(strategicPlan.usedDeepMode, true);
    assert.equal(strategicPlan.isComplexQuery, true);
  });

  it('respects manual mode when autopilotEnabled is false', () => {
    const plan = decideExecutionPlan(
      'Какво е проучването за ашваганда и кортизол?',
      false,
      [],
      SAMPLE_WEB,
      HEALTHY_RESOURCES,
      {
        autopilotEnabled: false,
        manualAllowInternet: false,
        forceDeepMode: false,
      },
    );

    assert.equal(plan.shouldSearchInternet, false);
    assert.equal(plan.usedDeepMode, false);
    assert.ok(plan.routingTrace.autoDecisionReason?.includes('Ръчен режим'));
  });

  it('orders Gemini waterfall Pro-first for complex queries and Fast-first for routine queries', () => {
    const proFirst = getModelWaterfallOrder(true);
    const fastFirst = getModelWaterfallOrder(false);

    assert.equal(proFirst[0], GEMINI_PRO_MODEL);
    assert.equal(fastFirst[0], GEMINI_MODEL);
    assert.ok(proFirst.includes(GEMINI_MODEL));
    assert.ok(fastFirst.includes(GEMINI_PRO_MODEL));
  });

  it('builds distinct human, balanced, and scientific tone prompts plus Internal Critic instructions', () => {
    const humanPrompt = buildToneSystemInstruction('human');
    const balancedPrompt = buildToneSystemInstruction('balanced');
    const scientificPrompt = buildToneSystemInstruction('scientific');
    const criticPrompt = buildInternalCriticInstruction();

    assert.ok(humanPrompt.includes('ЧОВЕШКИ'));
    assert.ok(humanPrompt.includes('БЕЗ сух академичен жаргон'));
    assert.ok(balancedPrompt.includes('БАЛАНСИРАН'));
    assert.ok(scientificPrompt.includes('НАУЧЕН'));
    assert.ok(criticPrompt.includes('ВЪТРЕШЕН КРИТИК'));
  });

  it('returns exact modelUsed and fallbackUsed=true after HTTP 503 and never sends paid google_search tool', async () => {
    const originalFetch = globalThis.fetch;
    const requestedUrls: string[] = [];
    const requestBodies: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      requestBodies.push(typeof init?.body === 'string' ? init.body : '');

      if (requestedUrls.length === 1) {
        return new Response(
          JSON.stringify({
            error: { code: 503, message: 'Service unavailable', status: 'UNAVAILABLE' },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Пиши ѝ кратко и спокойно без излишно обясняване.' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const result = await askLiveAiCoach({
        apiKey: 'AIzaTestDummyKey1234567890',
        mode: 'training',
        question: 'Направи пълна стратегия за рекомпозиция при противоречиви биометрични данни.',
        toneMode: 'human',
        deepMode: true,
        preferProModel: true,
      });

      assert.equal(requestedUrls.length, 2);
      assert.ok(requestedUrls[0].includes(GEMINI_PRO_MODEL));
      assert.equal(result.modelUsed, 'gemini-2.5-flash');
      assert.equal(result.fallbackUsed, true);
      assert.equal(result.toneUsed, 'human');
      for (const body of requestBodies) {
        assert.equal(body.includes('google_search'), false);
        assert.equal(body.includes('ЧОВЕШКИ'), true);
        assert.equal(body.includes('ВЪТРЕШЕН КРИТИК'), true);
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

