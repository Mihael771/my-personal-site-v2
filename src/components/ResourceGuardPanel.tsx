import {
  Activity,
  Cpu,
  HardDrive,
  Play,
  RefreshCw,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  BackgroundResourceMode,
  DiaryState,
} from '../types/fitness';
import {
  BACKGROUND_MODE_META,
  RAM_LIMIT_PRESETS,
  resourceGuard,
  type ResourceGuardSnapshot,
} from '../utils/resourceGuard';
import {
  computeStorageDiagnostics,
  formatBytesCompact,
  type StorageDiagnosticsReport,
} from '../utils/storageDiagnostics';

interface ResourceGuardPanelProps {
  snapshot: ResourceGuardSnapshot;
  diaryState?: Partial<DiaryState>;
  actualStartupLoadMs?: number | null;
}

const MODE_ORDER: BackgroundResourceMode[] = ['paused', 'eco', 'normal', 'turbo'];

export function ResourceGuardPanel({
  snapshot,
  diaryState,
  actualStartupLoadMs,
}: ResourceGuardPanelProps) {
  const [diskReport, setDiskReport] = useState<StorageDiagnosticsReport | null>(null);
  const [diskLoading, setDiskLoading] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const refreshDiskStats = useCallback(async () => {
    setDiskLoading(true);
    try {
      const report = await computeStorageDiagnostics(diaryState ?? {}, {
        actualStartupLoadMs,
      });
      setDiskReport(report);
    } finally {
      setDiskLoading(false);
    }
  }, [diaryState, actualStartupLoadMs]);

  useEffect(() => {
    void refreshDiskStats();
  }, [refreshDiskStats]);

  const barPct = Math.max(4, Math.min(100, snapshot.ramPercentOfLimit));
  const barColorClass =
    snapshot.ramLevel === 'red'
      ? 'bg-rose-500'
      : snapshot.ramLevel === 'yellow'
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  function handleReleaseNow() {
    const res = resourceGuard.releaseMemoryNow();
    setActionFeedback(
      `Освободена RAM: изчистени ${res.clearedVaultImages + res.clearedVaultWeb} кеш буфера, ${res.revokedUrls} blob URL-а и ${res.ranCleanupHooks} модула.`,
    );
  }

  function handleStopAll() {
    const res = resourceGuard.stopAllBackgroundNow();
    setActionFeedback(
      res.abortedCount > 0
        ? `🛑 Спрени ${res.abortedCount} активни фонови задачи. Фоновият режим е поставен на Пауза.`
        : '🛑 Всички фонови задачи са спрени и режимът е поставен на Пауза.',
    );
  }

  return (
    <section
      data-module-id="resource-guard-panel"
      data-testid="resource-guard-panel"
      className="rounded-3xl border border-white/10 bg-slate-900/75 p-5 shadow-xl space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold text-white">
              Контрол на ресурсите &amp; Аварийна RAM защита
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Жив контрол над RAM паметта, CPU лага и фоновото научно обучение — защитава компютъра от претоварване и забиване.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshDiskStats()}
          disabled={diskLoading}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/12 bg-slate-950/70 px-3 text-xs font-medium text-slate-300 transition hover:border-white/25 hover:text-white disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${diskLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Обнови диска</span>
        </button>
      </div>

      {/* Live Metrics Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* RAM */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/65 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Activity className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>RAM памет</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {snapshot.ramPercentOfLimit}%
            </span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-white">
            {Math.round(snapshot.ramUsedMb)} / {snapshot.ramLimitMb} MB
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
              style={{ width: `${barPct}%` }}
            />
          </div>
          {snapshot.ramEstimateNote ? (
            <p className="text-[10px] leading-snug text-amber-200/80">
              {snapshot.ramEstimateNote}
            </p>
          ) : (
            snapshot.jsHeapLimitMb && (
              <p className="text-[10px] text-slate-400">
                Браузърен heap таван: {snapshot.jsHeapLimitMb} MB
              </p>
            )
          )}
        </div>

        {/* CPU Lag */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/65 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Cpu className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>CPU / Event Loop</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {snapshot.cpuLagMs} ms
            </span>
          </div>
          <div
            className={`text-lg font-bold ${
              snapshot.cpuLevel === 'red'
                ? 'text-rose-300'
                : snapshot.cpuLevel === 'yellow'
                  ? 'text-amber-200'
                  : 'text-emerald-200'
            }`}
          >
            {snapshot.cpuStatus}
          </div>
          <p className="text-[11px] text-slate-400">
            Активни фонови задачи:{' '}
            <strong className="font-mono text-white">{snapshot.activeTaskCount}</strong>
            {' · '}Праг: {snapshot.settings.maxCpuLagMs} ms
          </p>
        </div>

        {/* database.json */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/65 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <HardDrive className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            <span>database.json</span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-white">
            {diskReport ? formatBytesCompact(diskReport.databaseJsonBytes) : '…'}
          </div>
          <p className="text-[11px] text-slate-400">
            Локален файл с дневник, настройки и лични правила
          </p>
        </div>

        {/* IndexedDB */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/65 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <HardDrive className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>IndexedDB (Наука &amp; Снимки)</span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-white">
            {diskReport ? formatBytesCompact(diskReport.indexedDbTotalBytes) : '…'}
          </div>
          <p className="text-[11px] text-slate-400">
            {diskReport
              ? `${diskReport.webKnowledgeCount} научни записа · ${diskReport.imagesCount} снимки`
              : 'Зареждане на диагностиката…'}
          </p>
        </div>
      </div>

      {/* Controls: RAM Limit + Background Mode */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* RAM limit selector */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-white">
              Максимален RAM лимит за защита
            </h3>
            <span className="font-mono text-[11px] text-sky-200">
              Активен: {snapshot.settings.maxRamLimitMb} MB
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="RAM лимит">
            {RAM_LIMIT_PRESETS.map((presetMb) => {
              const active = snapshot.settings.maxRamLimitMb === presetMb;
              return (
                <button
                  key={presetMb}
                  type="button"
                  data-testid={`ram-limit-btn-${presetMb}`}
                  aria-pressed={active}
                  onClick={() => resourceGuard.updateSettings({ maxRamLimitMb: presetMb })}
                  className={`rounded-xl border px-2.5 py-2 font-mono text-xs font-semibold transition ${
                    active
                      ? 'border-sky-400/55 bg-sky-500/20 text-white'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {presetMb} MB
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400">
            При надвишаване на лимита или 75% от браузърния таван аварийната спирачка спира фоновите задачи и чисти кешовете.
          </p>
        </div>

        {/* Background mode switcher */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-white">
              Фонов режим на самообучението
            </h3>
            <span className="text-[11px] font-medium text-emerald-300">
              {BACKGROUND_MODE_META[snapshot.settings.backgroundMode].label}
            </span>
          </div>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            role="group"
            aria-label="Фонов режим"
          >
            {MODE_ORDER.map((modeId) => {
              const meta = BACKGROUND_MODE_META[modeId];
              const active = snapshot.settings.backgroundMode === modeId;
              return (
                <button
                  key={modeId}
                  type="button"
                  data-testid={`bg-mode-btn-${modeId}`}
                  aria-pressed={active}
                  onClick={() => resourceGuard.updateSettings({ backgroundMode: modeId })}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    active
                      ? modeId === 'paused'
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                        : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400">
            {BACKGROUND_MODE_META[snapshot.settings.backgroundMode].description}
          </p>
        </div>
      </div>

      {/* Emergency Brake toggle + Action buttons */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950/60 p-4 lg:flex-row lg:items-center lg:justify-between">
        <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-100 select-none">
          <input
            type="checkbox"
            data-testid="resource-auto-brake-toggle"
            checked={snapshot.settings.autoEmergencyBrake}
            onChange={(e) =>
              resourceGuard.updateSettings({ autoEmergencyBrake: e.target.checked })
            }
            className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-emerald-500"
          />
          <span>🛡️ Аварийна RAM спирачка (авто-стоп против забиване)</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="resource-panel-release-ram-btn"
            onClick={handleReleaseNow}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25"
          >
            <span>🧹 Освободи RAM сега</span>
          </button>

          <button
            type="button"
            data-testid="resource-panel-stop-all-btn"
            onClick={handleStopAll}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-400/45 bg-rose-500/15 px-3.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/25"
          >
            <span>🛑 СТОП на всички фонови задачи</span>
          </button>

          {snapshot.settings.backgroundMode === 'paused' && (
            <button
              type="button"
              data-testid="resource-panel-resume-btn"
              onClick={() => {
                resourceGuard.resumeBackgroundMode('eco');
                setActionFeedback('Фоновите задачи са възстановени в Икономичен режим.');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/25"
            >
              <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Възобнови (Икономичен)</span>
            </button>
          )}
        </div>
      </div>

      {actionFeedback && (
        <div
          role="status"
          data-testid="resource-panel-feedback"
          className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-3.5 py-2 text-xs text-sky-100"
        >
          {actionFeedback}
        </div>
      )}

      {/* Recent background actions & emergency stops log */}
      <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">
            Последни фонови действия и спирания ({snapshot.recentEvents.length})
          </h3>
          {snapshot.emergencyBrake?.active && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Аварийна спирачка активна</span>
            </span>
          )}
        </div>
        {snapshot.recentEvents.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            Все още няма регистрирани фонови задачи или спирания в тази сесия.
          </p>
        ) : (
          <ul className="max-h-36 space-y-1 overflow-y-auto pr-1 text-[11px]">
            {snapshot.recentEvents.slice(0, 10).map((ev) => (
              <li
                key={ev.id}
                className="flex items-start gap-2 rounded-lg border border-white/[0.05] bg-slate-900/70 px-2.5 py-1.5"
              >
                <span className="font-mono text-[10px] text-slate-500 shrink-0">
                  {ev.timestampHm}
                </span>
                <span
                  className={
                    ev.kind === 'brake' || ev.kind === 'stop'
                      ? 'text-rose-200'
                      : ev.kind === 'release'
                        ? 'text-emerald-200'
                        : 'text-slate-300'
                  }
                >
                  {ev.message}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
