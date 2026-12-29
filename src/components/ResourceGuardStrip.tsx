import { Play, ShieldAlert, Square, X } from 'lucide-react';
import { useState } from 'react';
import {
  BACKGROUND_MODE_META,
  formatMemoryMb,
  resourceGuard,
  type ResourceGuardSnapshot,
} from '../utils/resourceGuard';

interface ResourceGuardStripProps {
  snapshot: ResourceGuardSnapshot;
  onOpenResourcePanel?: () => void;
}

/**
 * Persistent compact resource monitor strip rendered directly inside AI Coach.
 * Shows live RAM (MB / limit + color bar), CPU status, background mode, and 1-click 🧹 / 🛑 controls,
 * plus the non-blocking Emergency RAM Brake alert banner when triggered.
 */
export function ResourceGuardStrip({
  snapshot,
  onOpenResourcePanel,
}: ResourceGuardStripProps) {
  const [releaseFlash, setReleaseFlash] = useState<string | null>(null);

  const barPct = Math.max(4, Math.min(100, snapshot.ramPercentOfLimit));
  const barColorClass =
    snapshot.ramLevel === 'red'
      ? 'bg-rose-500'
      : snapshot.ramLevel === 'yellow'
        ? 'bg-amber-400'
        : 'bg-emerald-400';
  const ramTextClass =
    snapshot.ramLevel === 'red'
      ? 'text-rose-300'
      : snapshot.ramLevel === 'yellow'
        ? 'text-amber-200'
        : 'text-emerald-200';
  const cpuTextClass =
    snapshot.cpuLevel === 'red'
      ? 'text-rose-300'
      : snapshot.cpuLevel === 'yellow'
        ? 'text-amber-200'
        : 'text-slate-200';

  const isPaused = snapshot.settings.backgroundMode === 'paused';
  const modeMeta = BACKGROUND_MODE_META[snapshot.settings.backgroundMode];

  function handleQuickReleaseRam() {
    const res = resourceGuard.releaseMemoryNow();
    const totalCleared = res.revokedUrls + res.clearedVaultImages + res.clearedVaultWeb + res.ranCleanupHooks;
    const msg = totalCleared > 0 ? `Изчистени ${totalCleared} буфера` : 'RAM кешът е чист';
    setReleaseFlash(msg);
    window.setTimeout(() => {
      setReleaseFlash((curr) => (curr === msg ? null : curr));
    }, 2600);
  }

  function handleToggleBackgroundStop() {
    if (isPaused) {
      resourceGuard.resumeBackgroundMode('eco');
    } else {
      resourceGuard.stopAllBackgroundNow();
    }
  }

  return (
    <div className="space-y-2">
      {/* Compact live telemetry strip */}
      <div
        data-testid="resource-guard-strip"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B1019]/90 px-3 py-2 text-[11px]"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {/* RAM with color bar */}
          <button
            type="button"
            onClick={onOpenResourcePanel}
            title={
              snapshot.ramEstimateNote
                ? `RAM (${snapshot.ramEstimateNote}) — кликни за пълния панел`
                : 'Кликни за пълния панел Контрол на ресурсите'
            }
            className="inline-flex items-center gap-2 text-left hover:opacity-90"
          >
            <span className="font-mono tabular-nums font-semibold text-slate-300">
              RAM:{' '}
              <span className={ramTextClass}>
                {Math.round(snapshot.ramUsedMb)} MB /{' '}
                {formatMemoryMb(snapshot.ramLimitMb, snapshot.siteLimits?.ramInputUnit)}
              </span>
              {snapshot.ramIsEstimated && (
                <span className="ml-1 font-sans text-[10px] font-normal text-slate-500">
                  (~)
                </span>
              )}
            </span>
            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
              <span
                className={`block h-full rounded-full transition-all duration-300 ${barColorClass}`}
                style={{ width: `${barPct}%` }}
              />
            </span>
          </button>

          <span aria-hidden="true" className="text-slate-700">
            •
          </span>

          {/* CPU status */}
          <span className="font-medium text-slate-400">
            CPU:{' '}
            <strong className={`font-semibold ${cpuTextClass}`}>
              {snapshot.cpuStatus}
            </strong>
          </span>

          <span aria-hidden="true" className="text-slate-700">
            •
          </span>

          {/* Background mode */}
          <span className="font-medium text-slate-400">
            Фон:{' '}
            <strong
              data-testid="resource-strip-bg-mode"
              className={`font-semibold ${
                isPaused ? 'text-amber-300' : 'text-sky-200'
              }`}
            >
              {modeMeta.shortLabel}
            </strong>
            {snapshot.activeTaskCount > 0 && (
              <span className="ml-1 font-mono text-[10px] text-emerald-300">
                ({snapshot.activeTaskCount} акт.)
              </span>
            )}
          </span>

          {releaseFlash && (
            <span className="text-[10px] font-semibold text-emerald-300">
              · {releaseFlash}
            </span>
          )}
        </div>

        {/* Quick 🧹 and 🛑 / ▶️ controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="resource-strip-release-ram-btn"
            onClick={handleQuickReleaseRam}
            title="Освободи RAM кешовете сега"
            aria-label="Освободи RAM сега"
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/12 bg-[#131924] px-2 text-[11px] font-semibold text-slate-200 transition hover:border-emerald-400/45 hover:text-emerald-200"
          >
            <span aria-hidden="true">🧹</span>
            <span className="hidden sm:inline">RAM</span>
          </button>

          <button
            type="button"
            data-testid="resource-strip-toggle-bg-btn"
            onClick={handleToggleBackgroundStop}
            title={
              isPaused
                ? 'Пусни фоновото обучение (Икономичен режим)'
                : 'СТОП на всички фонови задачи'
            }
            aria-label={isPaused ? 'Пусни фоновите задачи' : 'Спри фоновите задачи'}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition ${
              isPaused
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-rose-400/35 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
            }`}
          >
            {isPaused ? (
              <>
                <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Пусни</span>
              </>
            ) : (
              <>
                <Square className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>СТОП</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Non-blocking Emergency RAM Brake alert banner */}
      {snapshot.emergencyBrake?.active && (
        <div
          role="alert"
          data-testid="resource-emergency-brake-banner"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-rose-500/45 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-100"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong className="font-semibold text-white">
                🛡️ Аварийната RAM защита спря фоновите задачи (достигнати{' '}
                {snapshot.emergencyBrake.usedMb} MB / лимит{' '}
                {formatMemoryMb(snapshot.emergencyBrake.limitMb)}),
                за да не забие компютърът.
              </strong>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="resource-emergency-restart-btn"
              onClick={() => resourceGuard.resumeBackgroundMode('eco')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              <span>Рестартирай фона</span>
            </button>
            <button
              type="button"
              aria-label="Скрий известието"
              onClick={() => resourceGuard.dismissEmergencyBanner()}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-rose-200 hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
