import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { AiMessageMeta } from '../types/fitness';
import { AI_TONE_META } from '../utils/expertDomains';

interface AiMessageMetaBarProps {
  aiMeta?: AiMessageMeta;
  messageId?: string;
}

/**
 * Compact footer strip rendered under every AI reply (main chat & dating profiles).
 * Displays the exact Gemini model ID used (plus fallback tooltip on 503/429 failover),
 * Autopilot routing trace badges, tone used, and clickable autoDecisionReason breakdown.
 */
export function AiMessageMetaBar({ aiMeta, messageId }: AiMessageMetaBarProps) {
  const [expanded, setExpanded] = useState(false);

  if (!aiMeta) return null;

  const trace = aiMeta.routingTrace;
  const toneMeta = aiMeta.toneUsed ? AI_TONE_META[aiMeta.toneUsed] : null;
  const hasReason = Boolean(trace?.autoDecisionReason);

  return (
    <div
      data-testid={messageId ? `ai-meta-bar-${messageId}` : 'ai-meta-bar'}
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
          {aiMeta.usedGemini && aiMeta.modelName && (
            <span
              data-testid="ai-meta-model-badge"
              title={
                aiMeta.switchedFromModel
                  ? `Превключен автоматично при лимит: избран ${aiMeta.switchedFromModel} → превключен на ${aiMeta.modelName}`
                  : aiMeta.fallbackUsed
                    ? 'Превключен автоматично след 503/429 към резервен наличен модел'
                    : `Отговорът е генериран от ${aiMeta.modelName}`
              }
              className="inline-flex items-center gap-1 rounded-md border border-indigo-400/35 bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-100"
            >
              <span>
                {aiMeta.switchedFromModel
                  ? `✨ избран ${aiMeta.switchedFromModel} → превключен на ${aiMeta.modelName}`
                  : `✨ Gemini: ${aiMeta.modelName}`}
              </span>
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
            <span>Автопилот</span>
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
            {aiMeta.fallbackUsed && (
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
