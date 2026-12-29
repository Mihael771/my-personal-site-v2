import type {
  AiRoutingTrace,
  ExpertDomain,
  ExpertDomainSelection,
  LocalBrainRule,
  WebKnowledgeItem,
} from '../types/fitness';
import {
  EXPERT_DOMAIN_META,
  resolveEffectiveDomains,
} from './expertDomains';
import { evaluateKnowledgeConfidence } from './localBrain';
import type { RouterResourceState } from './resourceGuard';

export interface SmartRouterOptions {
  explicitDomain?: ExpertDomainSelection;
  autopilotEnabled?: boolean;
  forceDeepMode?: boolean;
  forceMentor?: boolean;
  manualAllowInternet?: boolean;
  manualAutoAskMentor?: boolean;
  hasConflictingBiometrics?: boolean;
}

export interface ExecutionPlan {
  domains: ExpertDomain[];
  primaryDomain: ExpertDomain;
  confidenceScore: number;
  shouldSearchInternet: boolean;
  preferProModel: boolean;
  usedDeepMode: boolean;
  shouldConsultMentor: boolean;
  isEverydayChat: boolean;
  isComplexQuery: boolean;
  routingTrace: AiRoutingTrace;
}

const SCIENTIFIC_RESEARCH_SIGNAL_RX =
  /(проучван|научн|механиз|протокол|доза|дозиров|добавк|суплемент|веществ|съединен|пептид|креатин|цитрулин|магнез|цинк|витамин|ашваганд|тадалафил|силимарин|омега|кортизол|тестостерон|допамин|окситоцин|пролактин|естрадиол|щитовидн|хормон|симптом|болка|възпален|кръвно|изследван|кръвна|биомаркер|метаанализ|ефект от|страничн|взаимодейств|как действа|защо научно|какво е\s+[а-яa-z0-9-]{4,}|protocol|mechanism|supplement|study|dosage|peptide|bloodwork)/i;

const EVERYDAY_CHAT_SIGNAL_RX =
  /(писа ми|тя ми писа|отговори ми|как да ѝ отговоря|как да отговоря|какво да ѝ напиша|какво да напиша|реплика|съобщение от|чат с|среща довечера|видяхме се|днешната тренировка|как да тренирам днес|колко серии днес|кво да правя днес|бърз съвет|накратко|кажи ми набързо|добро утро|здравей|как си)/i;

const STRATEGIC_COMPLEX_SIGNAL_RX =
  /(стратеги|дългосроч|противореч|дилема|конфликт|манипулац|охладн|дистанцира|криза|раздяла|доверие|ревни|граници|плато|стагнац|претрениран|комбинация|пълен план|периодизац|мезоцикъл|рекомпозиц|диагноза|сравни|анализирай подробно|дълбок анализ|биометрич|hrv.*пада|лош сън.*тренировка)/i;

/**
 * Smart Autopilot execution planner across Sport, Health, and Sexology & Love.
 * Decides automatically:
 * 1) Domain(s)
 * 2) Whether free internet science search (`freeWebResearcher.ts`) is actually needed
 * 3) Which Gemini model tier to try first (Pro/Thinking vs fast)
 * 4) Whether 2-step Internal Critic (Deep Mode) should run
 */
export function decideExecutionPlan(
  query: string,
  hasImages: boolean,
  localMatches: LocalBrainRule[],
  webMatches: WebKnowledgeItem[],
  resourceState: RouterResourceState,
  options?: SmartRouterOptions,
): ExecutionPlan {
  const cleanQuery = query.trim();
  const autopilotEnabled = options?.autopilotEnabled ?? true;
  const explicitDomain = options?.explicitDomain ?? 'auto';
  const forceDeepMode = Boolean(options?.forceDeepMode);
  const forceMentor = Boolean(options?.forceMentor);

  const resolvedDomains = resolveEffectiveDomains(
    explicitDomain,
    cleanQuery,
    hasImages,
  );
  const domains = resolvedDomains.activeDomains;
  const primaryDomain = resolvedDomains.primary;

  const confidence = evaluateKnowledgeConfidence(
    cleanQuery,
    localMatches,
    webMatches,
    { hasImage: hasImages },
  );

  const hasScientificSignal = SCIENTIFIC_RESEARCH_SIGNAL_RX.test(cleanQuery);
  const matchesEverydayPattern = EVERYDAY_CHAT_SIGNAL_RX.test(cleanQuery);
  const isShortQuery = cleanQuery.length <= 135;
  const isEverydayChat =
    !hasImages &&
    !hasScientificSignal &&
    (matchesEverydayPattern || (isShortQuery && !STRATEGIC_COMPLEX_SIGNAL_RX.test(cleanQuery)));

  const hasStrategicSignal = STRATEGIC_COMPLEX_SIGNAL_RX.test(cleanQuery);
  const isLongQuery = cleanQuery.length >= 145;
  const isMultiDomain = domains.length >= 2;
  const isComplexQuery = Boolean(
    forceDeepMode ||
      hasImages ||
      isLongQuery ||
      hasStrategicSignal ||
      options?.hasConflictingBiometrics ||
      (isMultiDomain && cleanQuery.length >= 70),
  );

  // Internet research decision (0 € via freeWebResearcher.ts — NEVER paid google_search)
  let shouldSearchInternet = false;
  let internetReason = '';

  if (!resourceState.allowNetwork || resourceState.emergencyBrakeActive) {
    shouldSearchInternet = false;
    internetReason = resourceState.emergencyBrakeActive
      ? 'интернет търсенето е пропуснато (активна RAM защита)'
      : 'интернет търсенето е пропуснато (високо RAM/CPU натоварване)';
  } else if (autopilotEnabled) {
    if (
      confidence.score < 65 &&
      hasScientificSignal &&
      !isEverydayChat
    ) {
      shouldSearchInternet = true;
      internetReason = `автоматично безплатно научно търсене (локалната увереност е ${confidence.score}% < 65% и въпросът засяга вещество/механизъм/протокол)`;
    } else if (isEverydayChat) {
      shouldSearchInternet = false;
      internetReason = 'пропуснат интернет за мигновен, естествен отговор (ежедневен/практичен чат)';
    } else if (confidence.score >= 65) {
      shouldSearchInternet = false;
      internetReason = `достатъчно локално покритие (${confidence.score}% увереност)`;
    } else {
      shouldSearchInternet = false;
      internetReason = 'въпросът не изисква външна научна справка';
    }
  } else {
    shouldSearchInternet = Boolean(
      options?.manualAllowInternet && webMatches.length < 2,
    );
    internetReason = shouldSearchInternet
      ? 'ръчен режим: включено безплатно научно търсене'
      : 'ръчен режим: без интернет търсене';
  }

  const preferProModel = autopilotEnabled
    ? isComplexQuery || forceMentor
    : forceDeepMode || hasImages || forceMentor;

  const usedDeepMode = autopilotEnabled
    ? isComplexQuery
    : forceDeepMode;

  const shouldConsultMentor = Boolean(
    forceMentor ||
      (autopilotEnabled
        ? confidence.score < 58 && !isEverydayChat
        : options?.manualAutoAskMentor && confidence.isUnsure),
  );

  const domainLabels = domains.map((d) => EXPERT_DOMAIN_META[d].shortLabel).join(' + ');
  const modelTierReason = preferProModel
    ? 'Избран Pro/Thinking приоритет във водопада (сложен/стратегически или визуален казус)'
    : 'Избран бърз модел първо (кратък/рутинен въпрос — пести квота и време)';
  const deepReason = usedDeepMode
    ? 'активиран 2-стъпков Вътрешен критик за пречистване на отговора'
    : 'директен отговор без излишно забавяне';

  const autoDecisionReason = [
    `${autopilotEnabled ? 'Автопилот' : 'Ръчен режим'} · Сфера: ${domainLabels}.`,
    `${modelTierReason};`,
    `${internetReason};`,
    `${deepReason}.`,
  ].join(' ');

  const routingTrace: AiRoutingTrace = {
    usedInternet: shouldSearchInternet,
    webSourcesCount: webMatches.length,
    usedLocalRulesCount: localMatches.length,
    usedGemini: true,
    usedDeepMode,
    confidenceScore: confidence.score,
    autoDecisionReason,
  };

  return {
    domains,
    primaryDomain,
    confidenceScore: confidence.score,
    shouldSearchInternet,
    preferProModel,
    usedDeepMode,
    shouldConsultMentor,
    isEverydayChat,
    isComplexQuery,
    routingTrace,
  };
}
