import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  ExternalLink,
  Gauge,
  Pencil,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type { AiModelSelection, ApiQuotaState } from '../types/fitness';
import {
  DEFAULT_AI_MODEL_SELECTION,
  getMergedModelCatalog,
} from '../utils/aiModelRegistry';
import {
  getModelQuotaSummary,
  getNextPacificResetInfo,
  loadLocalApiQuotaState,
  mergeApiQuotaStates,
  resetModelQuotaFlags,
  saveLocalApiQuotaState,
  setModelCustomLimits,
  subscribeApiQuotaUpdates,
} from '../utils/quotaTracker';

interface ApiQuotaTrackerPanelProps {
  apiQuotaState?: ApiQuotaState;
  modelSelection?: AiModelSelection;
  onSaveApiQuotaState: (next: ApiQuotaState) => void | Promise<void>;
  onSelectModel?: (modelId: string) => void;
}

export function ApiQuotaTrackerPanel({
  apiQuotaState,
  modelSelection,
  onSaveApiQuotaState,
  onSelectModel,
}: ApiQuotaTrackerPanelProps) {
  const [quota, setQuota] = useState<ApiQuotaState>(() =>
    mergeApiQuotaStates(apiQuotaState, loadLocalApiQuotaState()),
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [editRpd, setEditRpd] = useState('');
  const [editRpm, setEditRpm] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setQuota(mergeApiQuotaStates(apiQuotaState, loadLocalApiQuotaState()));
  }, [apiQuotaState]);

  useEffect(() => {
    return subscribeApiQuotaUpdates((next) => {
      setQuota((prev) => mergeApiQuotaStates(next, prev));
    });
  }, []);

  // Live 1-second countdown ticker
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const resetInfo = useMemo(() => getNextPacificResetInfo(nowMs), [nowMs]);
  const effectiveSelection = modelSelection ?? DEFAULT_AI_MODEL_SELECTION;
  const catalog = useMemo(
    () => getMergedModelCatalog(effectiveSelection),
    [effectiveSelection],
  );

  const rows = useMemo(() => {
    return catalog.map((entry) => ({
      entry,
      summary: getModelQuotaSummary(entry.id, quota, nowMs),
    }));
  }, [catalog, quota, nowMs]);

  const totals = useMemo(() => {
    let usedToday = 0;
    let tokensEstToday = 0;
    let exhaustedCount = 0;
    for (const row of rows) {
      usedToday += row.summary.usedToday;
      tokensEstToday += row.summary.tokensEstToday;
      if (row.summary.exhaustedUntilReset) exhaustedCount += 1;
    }
    return { usedToday, tokensEstToday, exhaustedCount };
  }, [rows]);

  function commitQuotaUpdate(next: ApiQuotaState, msg?: string) {
    const saved = saveLocalApiQuotaState(next, Date.now());
    setQuota(saved);
    void onSaveApiQuotaState(saved);
    if (msg) {
      setFeedback(msg);
      window.setTimeout(() => setFeedback(null), 4000);
    }
  }

  function startEditing(modelId: string, currentRpd: number, currentRpm: number) {
    setEditingModelId(modelId);
    setEditRpd(String(currentRpd));
    setEditRpm(String(currentRpm));
  }

  function saveEditing(modelId: string) {
    const parsedRpd = Number.parseInt(editRpd, 10);
    const parsedRpm = Number.parseInt(editRpm, 10);
    if (!Number.isFinite(parsedRpd) || parsedRpd < 1 || !Number.isFinite(parsedRpm) || parsedRpm < 1) {
      return;
    }
    const next = setModelCustomLimits(quota, modelId, {
      rpd: parsedRpd,
      rpm: parsedRpm,
    });
    commitQuotaUpdate(next, `Запазени лимити за ${modelId}: ${parsedRpd}/ден · ${parsedRpm}/мин.`);
    setEditingModelId(null);
  }

  function handleResetFlags(modelId?: string) {
    const next = resetModelQuotaFlags(quota, modelId, false);
    commitQuotaUpdate(
      next,
      modelId
        ? `Флагът за пауза/изчерпване на ${modelId} е изчистен.`
        : 'Изчистени са всички флагове за пауза/изчерпване.',
    );
  }

  return (
    <section
      data-module-id="ai-quota-tracker"
      data-testid="ai-quota-tracker-panel"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-white">
              Реален тракер на Gemini квотата и обратно броене
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Следи реално дневните заявки (RPD), минутния трафик (RPM за последните 60 сек.) и
            паузите при 429/503 поотделно за всеки модел. Нулирането следва точно полунощ в{' '}
            <span className="font-mono text-slate-300">America/Los_Angeles</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://ai.dev/rate-limit"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-[#131924] px-3 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap"
          >
            <span>ai.dev/rate-limit</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>

          {totals.exhaustedCount > 0 && (
            <button
              type="button"
              data-testid="quota-reset-all-flags-btn"
              onClick={() => handleResetFlags(undefined)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-3 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/20 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Изчисти флаговете</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI лента с живо обратно броене */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-[#131924] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Clock className="h-3.5 w-3.5 text-sky-400 shrink-0" aria-hidden="true" />
            <span>Нулиране на дневната квота след</span>
          </div>
          <div
            data-testid="quota-reset-countdown"
            className="mt-1 font-mono text-2xl font-bold tabular-nums tracking-tight text-white"
          >
            {resetInfo.countdownLabel}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Възстановяване в{' '}
            <span className="font-mono font-semibold text-sky-300">
              {resetInfo.localResetTimeLabel}
            </span>{' '}
            местно време · Pacific дата:{' '}
            <span className="font-mono text-slate-300">{resetInfo.pacificDateKey}</span>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#131924] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Activity className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Общо заявки днес (всички модели)</span>
          </div>
          <div
            data-testid="quota-total-requests-today"
            className="mt-1 font-mono text-2xl font-bold tabular-nums text-white"
          >
            {totals.usedToday}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
            Ориент. токени днес: ~{totals.tokensEstToday.toLocaleString('bg-BG')}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#131924] p-3.5">
          <div className="text-[11px] font-medium text-slate-400">
            Текуща стратегия за избор
          </div>
          <div className="mt-1 truncate font-mono text-sm font-bold text-white">
            {effectiveSelection.mode === 'auto'
              ? '🤖 Авто (умен избор)'
              : effectiveSelection.selectedModelId}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400">
            {effectiveSelection.allowFallbackOnLimit
              ? 'Резервно превключване при 429/503: ВКЛ'
              : 'Резервно превключване при 429/503: ИЗКЛ (стриктен)'}
          </div>
        </div>
      </div>

      {feedback && (
        <p
          role="status"
          data-testid="quota-tracker-feedback"
          className="text-xs font-medium text-emerald-300"
        >
          {feedback}
        </p>
      )}

      {/* Таблица по модели */}
      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0B1019]/70">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-[11px] font-semibold text-slate-400">
              <th className="px-3.5 py-2.5">Модел</th>
              <th className="px-3 py-2.5">Оставаща квота (RPD)</th>
              <th className="px-3 py-2.5">Последни 60с (RPM)</th>
              <th className="px-3 py-2.5">Статус</th>
              <th className="px-3 py-2.5 text-right">Токени</th>
              <th className="px-3.5 py-2.5 text-right">Лимити</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {rows.map(({ entry, summary }) => {
              const pctUsed = Math.min(
                100,
                Math.round((summary.usedToday / Math.max(1, summary.rpdLimit)) * 100),
              );
              const isEditing = editingModelId === entry.id;
              const isSelectedManual =
                effectiveSelection.mode === 'manual' &&
                effectiveSelection.selectedModelId === entry.id;

              const barColor =
                summary.status === 'exhausted'
                  ? 'bg-rose-500'
                  : summary.status === 'cooldown' || summary.status === 'low'
                    ? 'bg-amber-400'
                    : 'bg-emerald-400';

              return (
                <tr
                  key={entry.id}
                  data-testid={`quota-row-${entry.id}`}
                  className={`transition-colors hover:bg-white/[0.025] ${
                    isSelectedManual ? 'bg-[var(--accent)]/[0.06]' : ''
                  }`}
                >
                  <td className="px-3.5 py-3 align-middle">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectModel?.(entry.id)}
                        title="Избери този модел"
                        className="font-mono text-xs font-semibold text-white hover:text-[var(--accent-text)] text-left"
                      >
                        {entry.id}
                      </button>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          entry.tier === 'pro'
                            ? 'bg-violet-500/20 text-violet-200'
                            : entry.tier === 'lite'
                              ? 'bg-emerald-500/15 text-emerald-200'
                              : 'bg-sky-500/15 text-sky-200'
                        }`}
                      >
                        {entry.tier}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {entry.descriptionBg}
                    </p>
                  </td>

                  <td className="px-3 py-3 align-middle">
                    <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                      <span className="font-semibold text-white">
                        {summary.remainingRpd}/{summary.rpdLimit}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        ползв. {summary.usedToday}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-32 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${pctUsed}%` }}
                      />
                    </div>
                  </td>

                  <td className="px-3 py-3 align-middle font-mono tabular-nums text-slate-300">
                    {summary.usedLastMinute}/{summary.rpmLimit}
                  </td>

                  <td className="px-3 py-3 align-middle">
                    {summary.status === 'exhausted' ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                          🔴 Изчерпан до {resetInfo.localResetTimeLabel}
                        </span>
                        <div>
                          <button
                            type="button"
                            onClick={() => handleResetFlags(entry.id)}
                            className="text-[10px] text-slate-400 underline hover:text-white"
                          >
                            Изчисти флага
                          </button>
                        </div>
                      </div>
                    ) : summary.status === 'cooldown' ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber-200">
                        ⏳ Пауза {summary.cooldownSecondsLeft > 0 ? `${summary.cooldownSecondsLeft}с` : 'RPM'}
                      </span>
                    ) : summary.status === 'low' ? (
                      <span className="inline-flex items-center rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                        Ниска квота
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                        Наличен
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-3 align-middle text-right font-mono tabular-nums text-slate-300">
                    {summary.tokensEstToday > 0
                      ? `~${summary.tokensEstToday.toLocaleString('bg-BG')}`
                      : '0'}
                  </td>

                  <td className="px-3.5 py-3 align-middle text-right">
                    {isEditing ? (
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          aria-label={`Дневен лимит (RPD) за ${entry.id}`}
                          data-testid={`quota-edit-rpd-${entry.id}`}
                          value={editRpd}
                          onChange={(e) => setEditRpd(e.target.value)}
                          className="h-7 w-16 rounded border border-white/20 bg-[#131924] px-1.5 font-mono text-[11px] tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                        />
                        <span className="text-[10px] text-slate-500">/</span>
                        <input
                          type="number"
                          min={1}
                          max={5000}
                          aria-label={`Минутен лимит (RPM) за ${entry.id}`}
                          data-testid={`quota-edit-rpm-${entry.id}`}
                          value={editRpm}
                          onChange={(e) => setEditRpm(e.target.value)}
                          className="h-7 w-12 rounded border border-white/20 bg-[#131924] px-1.5 font-mono text-[11px] tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          data-testid={`quota-save-limit-${entry.id}`}
                          onClick={() => saveEditing(entry.id)}
                          aria-label="Запази лимитите"
                          className="inline-flex h-7 w-7 items-center justify-center rounded bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/35"
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingModelId(null)}
                          aria-label="Отказ"
                          className="inline-flex h-7 w-7 items-center justify-center rounded bg-white/5 text-slate-400 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid={`quota-edit-btn-${entry.id}`}
                        onClick={() =>
                          startEditing(entry.id, summary.rpdLimit, summary.rpmLimit)
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#131924] px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white"
                      >
                        <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Редакция</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
