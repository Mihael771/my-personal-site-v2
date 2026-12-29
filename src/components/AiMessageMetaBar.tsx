import { ChevronDown, ChevronUp, Cloud, Database, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { AiAnswerSourceKind, AiMessageMeta } from '../types/fitness';
import { AI_TONE_META } from '../utils/expertDomains';

export function resolveAiAnswerSource(aiMeta: AiMessageMeta): AiAnswerSourceKind {
  if (aiMeta.answerSource === 'api' || aiMeta.answerSource === 'local_db') {
    return aiMeta.answerSource;
  }
  return aiMeta.usedGemini ? 'api' : 'local_db';
}

export interface AiAnswerSourceFooterProps {
  source: AiAnswerSourceKind;
  modelName?: string;
  switchedFromModel?: string;
  fallbackUsed?: boolean;
  detailText?: string;
  testId?: string;
  compact?: boolean;
}

/**
 * Reusable explicit indicator rendered directly under every AI reply across the app.
 * Clearly distinguishes external Gemini API usage ("Използван API") vs
 * 100% local database/brain answers ("От собствената база данни (0 API)").
 */
export function AiAnswerSourceFooter({
  source,
  modelName,
  switchedFromModel,
  fallbackUsed,
  detailText,
  testId = 'ai-answer-source-footer',
  compact = false,
}: AiAnswerSourceFooterProps) {
  const isApi = source === 'api';

  return (
    <div
      data-testid={testId}
      data-answer-source={source}
      className={`flex flex-wrap items-center gap-1.5 ${
        compact ? 'mt-2 pt-2 border-t border-white/[0.07]' : 'mt-3 pt-2.5 border-t border-white/[0.08]'
      }`}
    >
      {isApi ? (
        <span
          data-testid="ai-source-badge-api"
          title={
            switchedFromModel && modelName
              ? `Използван външен Gemini API (автоматично превключен: ${switchedFromModel} → ${modelName})`
              : fallbackUsed && modelName
                ? `Използван външен Gemini API (резервен модел ${modelName} след 503/429)`
                : modelName
                  ? `Отговорът е генериран чрез външен Gemini API (${modelName})`
                  : 'Отговорът е генериран чрез външен Gemini API'
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-indigo-400/45 bg-indigo-500/18 px-2 py-0.5 text-[11px] font-semibold text-indigo-100"
        >
          <Cloud className="h-3 w-3 shrink-0 text-indigo-300" aria-hidden="true" />
          <span>Използван API</span>
          {modelName && (
            <span className="font-mono text-[10px] font-normal text-indigo-200/95">
              ·{' '}
              {switchedFromModel
                ? `${switchedFromModel} → ${modelName}`
                : modelName}
            </span>
          )}
          {fallbackUsed && !switchedFromModel && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-200">
              <RefreshCw className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              <span>резервен</span>
            </span>
          )}
        </span>
      ) : (
        <span
          data-testid="ai-source-badge-local-db"
          title="Отговорът е изчислен 100% локално от собствената база данни (0 API заявки)"
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/45 bg-emerald-500/18 px-2 py-0.5 text-[11px] font-semibold text-emerald-100"
        >
          <Database className="h-3 w-3 shrink-0 text-emerald-300" aria-hidden="true" />
          <span>От собствената база данни (0 API)</span>
        </span>
      )}

      {detailText && (
        <span className="text-[10px] text-slate-400">
          {detailText}
        </span>
      )}
    </div>
  );
}

interface AiMessageMetaBarProps {
  aiMeta?: AiMessageMeta;
  messageId?: string;
}

/**
 * Compact footer strip rendered under every AI reply in Live Coach.
 * Always displays an unmistakable source indicator:
 *  - "Използван API" (Gemini model + failover details), OR
 *  - "От собствената база данни (0 API)" (local rules, IndexedDB knowledge, Vitals),
 * plus Autopilot routing trace badges, tone used, and clickable autoDecisionReason breakdown.
 */
export function AiMessageMetaBar({ aiMeta, messageId }: AiMessageMetaBarProps) {
  const [expanded, setExpanded] = useState(false);

  if (!aiMeta) return null;

  const source = resolveAiAnswerSource(aiMeta);
  const isApi = source === 'api';
  const trace = aiMeta.routingTrace;
  const toneMeta = aiMeta.toneUsed ? AI_TONE_META[aiMeta.toneUsed] : null;
  const hasReason = Boolean(trace?.autoDecisionReason);

  return (
    <div
      data-testid={messageId ? `ai-meta-bar-${messageId}` : 'ai-meta-bar'}
      data-answer-source={source}
      className="border-t border-white/[0.07] pt-2.5 space-y-2"
    >
      <button
        type="button"
        disabled={!hasReason}
        aria-expanded={hasReason ? expanded : undefined}
        onClick={() => {
          if (hasReason) setExpanded((prev) => !prev);
        }}
        className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0B1019]/80 px-2.5 py-1.5 text-left text-[11px] transition ${
          hasReason ? 'cursor-pointer hover:border-white/20 hover:bg-[#101725]' : 'cursor-default'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {isApi ? (
            <span
              data-testid="ai-meta-model-badge"
              data-source="api"
              title={
                aiMeta.switchedFromModel && aiMeta.modelName
                  ? `Използван API (автоматично превключен при лимит: избран ${aiMeta.switchedFromModel} → превключен на ${aiMeta.modelName})`
                  : aiMeta.fallbackUsed && aiMeta.modelName
                    ? 'Използван API (превключен автоматично след 503/429 към резервен наличен модел)'
                    : aiMeta.modelName
                      ? `Използван Gemini API (${aiMeta.modelName})`
                      : 'Използван Gemini API'
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-400/45 bg-indigo-500/18 px-2 py-0.5 text-[11px] font-semibold text-indigo-100"
            >
              <Cloud className="h-3 w-3 shrink-0 text-indigo-300" aria-hidden="true" />
              <span>Използван API</span>
              {aiMeta.modelName && (
                <span className="font-mono text-[10px] font-normal text-indigo-200/95">
                  ·{' '}
                  {aiMeta.switchedFromModel
                    ? `избран ${aiMeta.switchedFromModel} → превключен на ${aiMeta.modelName}`
                    : `Gemini: ${aiMeta.modelName}`}
                </span>
              )}
              {aiMeta.fallbackUsed && !aiMeta.switchedFromModel && (
                <span
                  data-testid="ai-meta-fallback-indicator"
                  className="inline-flex items-center gap-0.5 text-[10px] font-sans font-medium text-amber-200"
                  title="превключен автоматично след 503/429"
                >
                  <RefreshCw className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  <span>резервен</span>
                </span>
              )}
            </span>
          ) : (
            <span
              data-testid="ai-meta-local-db-badge"
              data-source="local_db"
              title="Отговорът е генериран 100% локално от собствената база данни без външна API заявка"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/45 bg-emerald-500/18 px-2 py-0.5 text-[11px] font-semibold text-emerald-100"
            >
              <Database className="h-3 w-3 shrink-0 text-emerald-300" aria-hidden="true" />
              <span>От собствената база данни (0 API)</span>
            </span>
          )}

          {!isApi && aiMeta.localSourceDetail && (
            <span className="inline-flex items-center rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
              {aiMeta.localSourceDetail}
            </span>
          )}

          {trace && (trace.usedInternet || trace.webSourcesCount > 0) && (
            <span className="inline-flex items-center rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 font-medium text-sky-200">
              🌐 {trace.webSourcesCount} {trace.webSourcesCount === 1 ? 'източник' : 'източника'}
            </span>
          )}

          {trace && trace.usedLocalRulesCount > 0 && (
            <span className="inline-flex items-center rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-200">
              🧠 {trace.usedLocalRulesCount} {trace.usedLocalRulesCount === 1 ? 'правило' : 'правила'}
            </span>
          )}

          {trace?.usedDeepMode && (
            <span className="inline-flex items-center rounded-md border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 font-medium text-violet-200">
              🎯 Дълбок режим
            </span>
          )}

          {toneMeta && (
            <span className="inline-flex items-center rounded-md border border-white/10 bg-slate-900/80 px-2 py-0.5 text-slate-300">
              {toneMeta.label}
            </span>
          )}
        </div>

        {hasReason && (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 shrink-0">
            <span>{isApi ? 'Автопилот' : 'Детайли'}</span>
            {expanded ? (
              <ChevronUp className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
          </span>
        )}
      </button>

      {expanded && trace?.autoDecisionReason && (
        <div
          data-testid="ai-meta-decision-reason"
          className="rounded-lg border border-white/10 bg-[#0B1019] px-3 py-2 text-[11px] leading-relaxed text-slate-300 space-y-1"
        >
          <p>{trace.autoDecisionReason}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
            <span>Локална увереност: {trace.confidenceScore}%</span>
            {isApi && aiMeta.fallbackUsed && (
              <span className="text-amber-300">
                {aiMeta.switchedFromModel
                  ? `· избран ${aiMeta.switchedFromModel} → превключен на ${aiMeta.modelName}`
                  : `· Превключен автоматично след 503/429 към ${aiMeta.modelName}`}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
