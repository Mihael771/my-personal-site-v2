import { useMemo, useState } from 'react';
import {
  Clock,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Unlock,
} from 'lucide-react';
import type { UiAdaptationState } from '../types/fitness';
import {
  DECAY_START_DAYS,
  captureLockedOrder,
  computePersonalScore,
  getAverageFindTimeSec,
  getDaysSinceLastUse,
} from '../utils/adaptiveUiEngine';
import { LEGEND_MODULES } from '../utils/moduleSearchIndex';

interface UiAdaptationPanelProps {
  uiAdaptation: UiAdaptationState;
  onUpdateAdaptation: (next: UiAdaptationState) => void;
  onResetAdaptation: () => void;
  onJumpToModule?: (moduleId: string) => void;
}

interface AdaptationTableRow {
  moduleId: string;
  title: string;
  clicks: number;
  searchHits: number;
  avgFindTimeSec: number;
  dwellSeconds: number;
  personalScore: number;
  isDecaying: boolean;
}

export function UiAdaptationPanel({
  uiAdaptation,
  onUpdateAdaptation,
  onResetAdaptation,
  onJumpToModule,
}: UiAdaptationPanelProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  const rows = useMemo<AdaptationTableRow[]>(() => {
    const nowMs = Date.now();
    const moduleMap = new Map(LEGEND_MODULES.map((m) => [m.id, m]));
    const list: AdaptationTableRow[] = [];

    for (const [moduleId, stat] of Object.entries(uiAdaptation.stats)) {
      const score = computePersonalScore(stat, nowMs);
      if (score <= 0 && stat.clicks === 0 && stat.searchHits === 0) continue;
      const meta = moduleMap.get(moduleId);
      list.push({
        moduleId,
        title: meta?.title ?? moduleId,
        clicks: stat.clicks,
        searchHits: stat.searchHits,
        avgFindTimeSec: getAverageFindTimeSec(stat),
        dwellSeconds: Math.round(stat.dwellSeconds),
        personalScore: score,
        isDecaying: getDaysSinceLastUse(stat.lastUsedAt, nowMs) > DECAY_START_DAYS,
      });
    }

    list.sort((a, b) => {
      if (b.personalScore !== a.personalScore) {
        return b.personalScore - a.personalScore;
      }
      if (b.searchHits !== a.searchHits) return b.searchHits - a.searchHits;
      return b.clicks - a.clicks;
    });

    return list;
  }, [uiAdaptation.stats]);

  const summary = useMemo(() => {
    let totalClicks = 0;
    let totalSearches = 0;
    let findSamplesTotal = 0;
    let findTimeMsTotal = 0;

    for (const stat of Object.values(uiAdaptation.stats)) {
      totalClicks += stat.clicks;
      totalSearches += stat.searchHits;
      findSamplesTotal += stat.findSamples;
      findTimeMsTotal += stat.totalFindTimeMs;
    }

    const avgFindAllSec =
      findSamplesTotal > 0
        ? Math.round((findTimeMsTotal / findSamplesTotal / 1000) * 10) / 10
        : 0;

    return {
      trackedModules: rows.length,
      totalClicks,
      totalSearches,
      avgFindAllSec,
    };
  }, [rows.length, uiAdaptation.stats]);

  function handleToggleEnabled() {
    onUpdateAdaptation({
      ...uiAdaptation,
      enabled: !uiAdaptation.enabled,
    });
  }

  function handleToggleLock() {
    if (uiAdaptation.lockedLayout) {
      onUpdateAdaptation({
        ...uiAdaptation,
        lockedLayout: false,
        lockedOrder: undefined,
      });
    } else {
      const allIds = LEGEND_MODULES.map((m) => m.id);
      const lockedOrder = captureLockedOrder(allIds, uiAdaptation.stats);
      onUpdateAdaptation({
        ...uiAdaptation,
        lockedLayout: true,
        lockedOrder,
      });
    }
  }

  function handleConfirmReset() {
    setConfirmReset(false);
    onResetAdaptation();
  }

  return (
    <section
      data-module-id="ui-adaptation-panel"
      aria-label="Адаптация на интерфейса"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent-text)] shrink-0">
              <SlidersHorizontal className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold tracking-tight text-white">
                Адаптация на интерфейса
              </h3>
              <p className="text-xs text-slate-400">
                Локална поведенческа подредба (0 API) — измерва търсенията, времето за намиране и активното ползване.
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Automatic Reordering */}
          <button
            type="button"
            role="switch"
            aria-checked={uiAdaptation.enabled}
            data-testid="ui-adaptation-toggle-enabled"
            onClick={handleToggleEnabled}
            className={`inline-flex h-9 items-center gap-2.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              uiAdaptation.enabled
                ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-white'
                : 'border-white/15 bg-[#131924] text-slate-300 hover:border-white/30'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>Автоматично подреждане според мен</span>
            <span
              className={`ml-1 inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                uiAdaptation.enabled ? 'bg-[var(--accent)] justify-end' : 'bg-slate-700 justify-start'
              }`}
              aria-hidden="true"
            >
              <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
            </span>
          </button>

          {/* Lock / Unlock Current Order */}
          <button
            type="button"
            data-testid="ui-adaptation-toggle-lock"
            onClick={handleToggleLock}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              uiAdaptation.lockedLayout
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/20'
                : 'border-white/15 bg-[#131924] text-slate-200 hover:border-white/30 hover:text-white'
            }`}
          >
            {uiAdaptation.lockedLayout ? (
              <>
                <Unlock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Отключи подредбата</span>
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Заключи текущата подредба</span>
              </>
            )}
          </button>

          {/* Reset Stats */}
          {!confirmReset ? (
            <button
              type="button"
              data-testid="ui-adaptation-reset-btn"
              onClick={() => setConfirmReset(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-semibold text-rose-200 transition-colors hover:border-rose-400/50 hover:bg-rose-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Нулирай статистиката</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-2.5 py-1">
              <span className="text-[11px] font-medium text-rose-200">Сигурен ли си?</span>
              <button
                type="button"
                data-testid="ui-adaptation-reset-confirm"
                onClick={handleConfirmReset}
                className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-400"
              >
                Да, нулирай
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-white/15 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
              >
                Отказ
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compact Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#131924] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Измерени модули</div>
          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-white">
            {summary.trackedModules}
            <span className="ml-1 text-xs font-normal text-slate-500">
              / {LEGEND_MODULES.length}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#131924] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Общо отваряния</div>
          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-white">
            {summary.totalClicks}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#131924] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Намерени чрез търсене</div>
          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-300">
            {summary.totalSearches}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#131924] px-3.5 py-2.5">
          <div className="flex items-center gap-1 text-[11px] text-slate-400">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Ср. време за намиране</span>
          </div>
          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-sky-300">
            {summary.avgFindAllSec > 0 ? `${summary.avgFindAllSec.toFixed(1)} сек` : '—'}
          </div>
        </div>
      </div>

      {/* Clean Ranked Table */}
      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#131924]">
        {rows.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-400">
            Още няма натрупана статистика. Превключвай табове, търси с <kbd className="rounded border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">Ctrl+K</kbd> и кликвай по картите — подредбата ще се настрои автоматично.
          </div>
        ) : (
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#0F141F]/80 text-[11px] font-semibold text-slate-400">
                <th className="px-3.5 py-2.5">Име на модула</th>
                <th className="px-3 py-2.5 text-right">Брой ползвания</th>
                <th className="px-3 py-2.5 text-right">Търсения</th>
                <th className="px-3 py-2.5 text-right">Средно време за намиране (сек)</th>
                <th className="px-3.5 py-2.5 text-right">Личен индекс</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {rows.slice(0, 20).map((row, idx) => (
                <tr
                  key={row.moduleId}
                  className="transition-colors hover:bg-white/[0.03]"
                >
                  <td className="px-3.5 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 shrink-0 font-mono text-[10.5px] tabular-nums text-slate-500">
                        {idx + 1}.
                      </span>
                      {onJumpToModule ? (
                        <button
                          type="button"
                          onClick={() => onJumpToModule(row.moduleId)}
                          className="truncate text-left font-medium text-slate-100 hover:text-[var(--accent-text)] transition-colors"
                        >
                          {row.title}
                        </button>
                      ) : (
                        <span className="truncate font-medium text-slate-100">
                          {row.title}
                        </span>
                      )}
                      {row.isDecaying && (
                        <span
                          title="Неизползван над 14 дни — плавно затихване на индекса"
                          className="shrink-0 text-[10px] text-slate-500"
                        >
                          (затихва)
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">
                    {row.clicks}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-300">
                    {row.searchHits}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                      row.avgFindTimeSec > 5 ? 'text-amber-300 font-semibold' : 'text-slate-300'
                    }`}
                  >
                    {row.avgFindTimeSec > 0 ? `${row.avgFindTimeSec.toFixed(1)} сек` : '—'}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-[var(--accent-text)]">
                    {row.personalScore.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Subtle Formula & Batching Explanation */}
      <p className="text-[11px] leading-relaxed text-slate-500">
        Подредбата се изчислява локално по формула (ползвания × 3 + търсения × 5 + бонус при намиране &gt; 5 сек + активно време) с плавно затихване след 14 дни без употреба. Данните се натрупват в паметта и се синхронизират пакетно в <span className="font-mono text-slate-400">database.json</span> на 45 сек или при смяна на таб.
      </p>
    </section>
  );
}
