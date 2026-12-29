import { useEffect, useMemo, useState } from 'react';
import { Check, Cpu, RefreshCw } from 'lucide-react';
import type { AiModelSelection, ApiQuotaState } from '../types/fitness';
import {
  DEFAULT_AI_MODEL_SELECTION,
  fetchAvailableGeminiModels,
  getMergedModelCatalog,
  resolveModelExecutionOrder,
} from '../utils/aiModelRegistry';
import {
  getModelQuotaSummary,
  loadLocalApiQuotaState,
  mergeApiQuotaStates,
  subscribeApiQuotaUpdates,
} from '../utils/quotaTracker';

interface AiModelSelectorBarProps {
  modelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  geminiApiKey?: string;
  compact?: boolean;
  onSaveModelSelection: (next: AiModelSelection) => void | Promise<void>;
  testIdPrefix?: string;
}

export function AiModelSelectorBar({
  modelSelection,
  apiQuotaState,
  geminiApiKey,
  compact = false,
  onSaveModelSelection,
  testIdPrefix = 'ai-model',
}: AiModelSelectorBarProps) {
  const effectiveSelection: AiModelSelection = useMemo(
    () => ({
      ...DEFAULT_AI_MODEL_SELECTION,
      ...(modelSelection ?? {}),
    }),
    [modelSelection],
  );

  const [localQuota, setLocalQuota] = useState<ApiQuotaState>(() =>
    mergeApiQuotaStates(apiQuotaState, loadLocalApiQuotaState()),
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setLocalQuota(mergeApiQuotaStates(apiQuotaState, loadLocalApiQuotaState()));
  }, [apiQuotaState]);

  useEffect(() => {
    return subscribeApiQuotaUpdates((next) => {
      setLocalQuota((prev) => mergeApiQuotaStates(next, prev));
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  const catalog = useMemo(
    () => getMergedModelCatalog(effectiveSelection),
    [effectiveSelection],
  );

  const autoNextModelId = useMemo(() => {
    const plan = resolveModelExecutionOrder({
      selection: { ...effectiveSelection, mode: 'auto' },
      quotaState: localQuota,
      nowMs,
    });
    return plan.requestedModelId;
  }, [effectiveSelection, localQuota, nowMs]);

  const selectValue =
    effectiveSelection.mode === 'auto'
      ? '__auto__'
      : effectiveSelection.selectedModelId;

  const activeSummary = useMemo(() => {
    const targetId =
      effectiveSelection.mode === 'auto'
        ? autoNextModelId
        : effectiveSelection.selectedModelId;
    return getModelQuotaSummary(targetId, localQuota, nowMs);
  }, [effectiveSelection, autoNextModelId, localQuota, nowMs]);

  function handleSelectChange(nextValue: string) {
    if (nextValue === '__auto__') {
      void onSaveModelSelection({
        ...effectiveSelection,
        mode: 'auto',
      });
    } else {
      void onSaveModelSelection({
        ...effectiveSelection,
        mode: 'manual',
        selectedModelId: nextValue,
      });
    }
  }

  function handleToggleFallback(checked: boolean) {
    void onSaveModelSelection({
      ...effectiveSelection,
      allowFallbackOnLimit: checked,
    });
  }

  async function handleRefreshModels() {
    const cleanKey = (geminiApiKey ?? '').trim();
    if (!cleanKey) {
      setRefreshFeedback({
        tone: 'error',
        text: 'Въведи Gemini API ключ първо, за да обновиш списъка с модели.',
      });
      return;
    }
    setRefreshing(true);
    setRefreshFeedback(null);
    try {
      const result = await fetchAvailableGeminiModels(cleanKey);
      await onSaveModelSelection({
        ...effectiveSelection,
        discoveredModels: result.models,
        lastDiscoveredAt: result.fetchedAt,
      });
      setRefreshFeedback({
        tone: 'ok',
        text: `Открити ${result.models.length} Gemini модела от ключа ти.`,
      });
      window.setTimeout(() => setRefreshFeedback(null), 5000);
    } catch (err) {
      setRefreshFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Неуспешно обновяване на моделите.',
      });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div
      data-testid={`${testIdPrefix}-selector-bar`}
      className={
        compact
          ? 'rounded-xl border border-white/10 bg-[#0B1019]/90 p-2.5 space-y-2'
          : 'rounded-xl border border-white/10 bg-[#0F141F] px-3.5 py-3 space-y-2.5'
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex min-w-[260px] flex-1 items-center gap-2">
          <Cpu
            className="h-4 w-4 shrink-0 text-[var(--accent-text)]"
            aria-hidden="true"
          />
          <label
            htmlFor={`${testIdPrefix}-model-select`}
            className="text-[11px] font-semibold text-slate-300 whitespace-nowrap"
          >
            AI Модел:
          </label>
          <select
            id={`${testIdPrefix}-model-select`}
            data-testid={`${testIdPrefix}-model-select`}
            aria-label="Избор на Gemini AI модел"
            value={selectValue}
            onChange={(e) => handleSelectChange(e.target.value)}
            className="h-9 min-w-[250px] flex-1 rounded-lg border border-white/15 bg-[#131924] px-2.5 font-mono text-xs text-white focus:border-[var(--accent)] focus:outline-none sm:max-w-[440px]"
          >
            <option value="__auto__">
              {`🤖 Авто (умен избор) — ${autoNextModelId}`}
            </option>
            {catalog.map((model) => {
              const summary = getModelQuotaSummary(model.id, localQuota, nowMs);
              return (
                <option key={model.id} value={model.id}>
                  {`${model.id} — ${summary.dropdownSuffixBg}`}
                </option>
              );
            })}
          </select>
        </div>

        <label
          data-testid={`${testIdPrefix}-fallback-label`}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#131924] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 select-none hover:border-white/20"
          title="При 429/503/404 автоматично превключва към следващия свободен модел с оставаща квота"
        >
          <input
            type="checkbox"
            data-testid={`${testIdPrefix}-fallback-checkbox`}
            checked={effectiveSelection.allowFallbackOnLimit}
            onChange={(e) => handleToggleFallback(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-white/25 bg-[#0B1019] accent-[var(--accent)]"
          />
          <span className="whitespace-nowrap">
            Превключи автоматично при лимит (429/503)
          </span>
        </label>

        {!compact && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-refresh-models-btn`}
            disabled={refreshing}
            onClick={() => void handleRefreshModels()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-[#131924] px-3 text-[11px] font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {refreshing ? 'Обновяване…' : 'Обнови моделите от ключа ми'}
            </span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono tabular-nums text-slate-300">
            {effectiveSelection.mode === 'auto'
              ? `Авто → ${autoNextModelId}`
              : `Ръчен → ${effectiveSelection.selectedModelId}`}
          </span>
          <span aria-hidden="true">·</span>
          <span
            data-testid={`${testIdPrefix}-active-quota-badge`}
            className={`font-mono tabular-nums font-medium ${
              activeSummary.status === 'exhausted'
                ? 'text-rose-300'
                : activeSummary.status === 'cooldown'
                  ? 'text-amber-300'
                  : activeSummary.status === 'low'
                    ? 'text-amber-200'
                    : 'text-emerald-300'
            }`}
          >
            {activeSummary.dropdownSuffixBg}
          </span>
          {effectiveSelection.mode === 'manual' && !effectiveSelection.allowFallbackOnLimit && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300">
                Стриктен режим (без резервно превключване)
              </span>
            </>
          )}
        </div>

        {compact && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-refresh-models-btn`}
            disabled={refreshing}
            onClick={() => void handleRefreshModels()}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 underline decoration-white/20 underline-offset-2 hover:text-white disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{refreshing ? 'Обновяване…' : 'Обнови моделите'}</span>
          </button>
        )}
      </div>

      {refreshFeedback && (
        <p
          role="status"
          data-testid={`${testIdPrefix}-refresh-feedback`}
          className={`flex items-center gap-1.5 text-[11px] font-medium ${
            refreshFeedback.tone === 'ok' ? 'text-emerald-300' : 'text-amber-300'
          }`}
        >
          {refreshFeedback.tone === 'ok' && (
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{refreshFeedback.text}</span>
        </p>
      )}
    </div>
  );
}
