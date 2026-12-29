import {
  Activity,
  AlertTriangle,
  Cpu,
  Database,
  HardDrive,
  Play,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  BackgroundResourceMode,
  DiaryState,
  SiteLimitsConfig,
  StorageFullPolicy,
} from '../types/fitness';
import {
  BACKGROUND_MODE_META,
  SITE_RAM_PRESETS_MB,
  SITE_STORAGE_PRESETS_MB,
  resolveSiteLimitsConfig,
  resourceGuard,
  type ResourceGuardSnapshot,
} from '../utils/resourceGuard';
import {
  computeSiteStorageLimitsReport,
  computeStorageDiagnostics,
  enforceKnowledgeStorageLimit,
  formatBytesCompact,
  type StorageDiagnosticsReport,
} from '../utils/storageDiagnostics';

interface ResourceGuardPanelProps {
  snapshot: ResourceGuardSnapshot;
  diaryState?: Partial<DiaryState>;
  siteLimitsConfig?: SiteLimitsConfig;
  actualStartupLoadMs?: number | null;
  onSaveSiteLimitsConfig?: (next: SiteLimitsConfig) => Promise<void> | void;
  onKnowledgePruned?: () => Promise<void> | void;
}

const MODE_ORDER: BackgroundResourceMode[] = ['paused', 'eco', 'normal', 'turbo'];

export function ResourceGuardPanel({
  snapshot,
  diaryState,
  siteLimitsConfig,
  actualStartupLoadMs,
  onSaveSiteLimitsConfig,
  onKnowledgePruned,
}: ResourceGuardPanelProps) {
  const [diskReport, setDiskReport] = useState<StorageDiagnosticsReport | null>(null);
  const [diskLoading, setDiskLoading] = useState(false);
  const [enforcingLimit, setEnforcingLimit] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const effectiveLimits = useMemo<SiteLimitsConfig>(
    () => resolveSiteLimitsConfig(siteLimitsConfig ?? snapshot.siteLimits, snapshot.settings),
    [siteLimitsConfig, snapshot.siteLimits, snapshot.settings],
  );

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

  const storageLimitsReport = useMemo(
    () => (diskReport ? computeSiteStorageLimitsReport(diskReport, effectiveLimits) : null),
    [diskReport, effectiveLimits],
  );

  function applySiteLimitsPatch(patch: Partial<SiteLimitsConfig>) {
    const next = resourceGuard.updateSiteLimits(patch);
    if (onSaveSiteLimitsConfig) {
      void onSaveSiteLimitsConfig(next);
    }
  }

  const barPct = Math.max(4, Math.min(100, snapshot.ramPercentOfLimit));
  const barColorClass =
    snapshot.ramLevel === 'red'
      ? 'bg-rose-500'
      : snapshot.ramLevel === 'yellow' || snapshot.ramSoftWarningActive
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

  async function handleEnforceStorageLimitNow() {
    if (enforcingLimit) return;
    setEnforcingLimit(true);
    try {
      const res = await enforceKnowledgeStorageLimit({
        limits: {
          ...effectiveLimits,
          onStorageFullPolicy: 'auto_prune_least_used',
        },
        databaseJsonBytes: diskReport?.databaseJsonBytes ?? 0,
      });
      await onKnowledgePruned?.();
      await refreshDiskStats();
      if (res.prunedCount > 0) {
        setActionFeedback(
          `🧹 Почистени ${res.prunedCount} най-рядко ползвани знания (${formatBytesCompact(res.freedBytes)} освободени, закачените 📌 са запазени).`,
        );
      } else if (!res.allowed && res.reason) {
        setActionFeedback(`⚠️ ${res.reason}`);
      } else {
        setActionFeedback(
          `✅ Всички файлове са в рамките на зададения лимит (${storageLimitsReport ? `${storageLimitsReport.total.usedMb.toFixed(2)} / ${effectiveLimits.maxTotalStorageMb} MB` : 'ОК'}).`,
        );
      }
    } finally {
      setEnforcingLimit(false);
    }
  }

  const bucketBarColor = (level: 'good' | 'warning' | 'over') =>
    level === 'over' ? 'bg-rose-500' : level === 'warning' ? 'bg-amber-400' : 'bg-emerald-400';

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
              Контрол на ресурсите, RAM лимит &amp; Лимит за файлове
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Пълен контрол над оперативната памет (RAM 128–2048 MB), дисковия обем на файловете с информация (database.json + IndexedDB знания и снимки) и фоновото обучение.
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
              {snapshot.ramPercentOfLimit}% (праг {effectiveLimits.ramSoftWarningPercent}%)
            </span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-white">
            {Math.round(snapshot.ramUsedMb)} / {effectiveLimits.maxSiteRamMb} MB
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
              style={{ width: `${barPct}%` }}
            />
          </div>
          {snapshot.ramSoftWarningActive ? (
            <p className="text-[10px] leading-snug font-medium text-amber-300">
              ⚠️ Мек RAM праг ({effectiveLimits.ramSoftWarningPercent}%) активен — кешовете се чистят автоматично.
            </p>
          ) : snapshot.ramEstimateNote ? (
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
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              <span>database.json</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              таван {effectiveLimits.maxDatabaseJsonMb} MB
            </span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-white">
            {diskReport ? formatBytesCompact(diskReport.databaseJsonBytes) : '…'}
          </div>
          {storageLimitsReport && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${bucketBarColor(storageLimitsReport.databaseJson.level)}`}
                style={{ width: `${Math.max(4, Math.min(100, storageLimitsReport.databaseJson.percent))}%` }}
              />
            </div>
          )}
          <p className="text-[11px] text-slate-400">
            Лек файл за дневник, Vitals и настройки (без тежки знания/снимки)
          </p>
        </div>

        {/* Total Storage vs Limit */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/65 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>Общо файлове</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {storageLimitsReport ? `${storageLimitsReport.total.percent}%` : '…'}
            </span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-white">
            {storageLimitsReport
              ? `${storageLimitsReport.total.usedMb.toFixed(2)} / ${effectiveLimits.maxTotalStorageMb} MB`
              : '…'}
          </div>
          {storageLimitsReport && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${bucketBarColor(storageLimitsReport.total.level)}`}
                style={{ width: `${Math.max(4, Math.min(100, storageLimitsReport.total.percent))}%` }}
              />
            </div>
          )}
          <p className="text-[11px] text-slate-400">
            {diskReport
              ? `${diskReport.webKnowledgeCount} знания · ${diskReport.imagesCount} снимки в IndexedDB`
              : 'Зареждане на диагностиката…'}
          </p>
        </div>
      </div>

      {/* Warning Banner if any file storage limit exceeded */}
      {storageLimitsReport?.warningMessage && (
        <div
          role="alert"
          data-testid="storage-limit-warning"
          className="flex items-start gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/12 px-4 py-3 text-xs text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <span>{storageLimitsReport.warningMessage}</span>
        </div>
      )}

      {/* Part 1A: RAM Limit Controls + Background Mode */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* RAM limit selector + slider + soft warning */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-white">
              1. Лимит на оперативната памет (RAM) на сайта
            </h3>
            <span
              data-testid="active-ram-limit-value"
              className="font-mono text-xs font-bold text-sky-200"
            >
              {effectiveLimits.maxSiteRamMb} MB
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="RAM лимит">
            {SITE_RAM_PRESETS_MB.map((presetMb) => {
              const active = effectiveLimits.maxSiteRamMb === presetMb;
              return (
                <button
                  key={presetMb}
                  type="button"
                  data-testid={`ram-limit-btn-${presetMb}`}
                  aria-pressed={active}
                  onClick={() => applySiteLimitsPatch({ maxSiteRamMb: presetMb })}
                  className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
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

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <label htmlFor="site-ram-limit-slider">Плъзгач RAM лимит (128 – 2048 MB)</label>
              <span className="font-mono text-slate-200">{effectiveLimits.maxSiteRamMb} MB</span>
            </div>
            <input
              id="site-ram-limit-slider"
              data-testid="site-ram-limit-slider"
              type="range"
              min={128}
              max={2048}
              step={64}
              value={effectiveLimits.maxSiteRamMb}
              onChange={(e) => applySiteLimitsPatch({ maxSiteRamMb: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>

          <div className="space-y-1 border-t border-white/8 pt-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <label htmlFor="ram-soft-warning-slider">
                Мек праг за освобождаване на кеш &amp; забавяне
              </label>
              <span className="font-mono text-amber-200">
                {effectiveLimits.ramSoftWarningPercent}% (
                {Math.round((effectiveLimits.maxSiteRamMb * effectiveLimits.ramSoftWarningPercent) / 100)} MB)
              </span>
            </div>
            <input
              id="ram-soft-warning-slider"
              data-testid="ram-soft-warning-slider"
              type="range"
              min={50}
              max={95}
              step={5}
              value={effectiveLimits.ramSoftWarningPercent}
              onChange={(e) =>
                applySiteLimitsPatch({ ramSoftWarningPercent: Number(e.target.value) })
              }
              className="w-full accent-amber-400"
            />
          </div>
        </div>

        {/* Background mode switcher */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-white">
              Фонов режим на самообучението (Фитнес &amp; Здраве)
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

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/8 bg-slate-900/70 px-3 py-2 text-xs font-semibold text-slate-100 select-none">
            <input
              type="checkbox"
              data-testid="resource-auto-brake-toggle"
              checked={effectiveLimits.autoRamBrakeEnabled}
              onChange={(e) =>
                applySiteLimitsPatch({ autoRamBrakeEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-emerald-500"
            />
            <span>🛡️ Аварийна RAM спирачка (авто-стоп при превишаване)</span>
          </label>
        </div>
      </div>

      {/* Part 1B: File Storage Volume Limits (database.json + IndexedDB Knowledge + Images) */}
      <div
        data-testid="file-storage-limits-section"
        className="rounded-2xl border border-violet-400/20 bg-slate-950/65 p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-violet-300" aria-hidden="true" />
            <h3 className="text-xs font-bold text-white">
              2. Лимит на дисковата памет за файловете с информация
            </h3>
          </div>
          <span
            data-testid="active-total-storage-limit-value"
            className="font-mono text-xs font-bold text-violet-200"
          >
            Общ таван: {effectiveLimits.maxTotalStorageMb} MB
          </span>
        </div>

        {/* Total storage presets + slider */}
        <div className="space-y-2">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Общ файлов лимит в MB"
          >
            {SITE_STORAGE_PRESETS_MB.map((presetMb) => {
              const active = effectiveLimits.maxTotalStorageMb === presetMb;
              return (
                <button
                  key={presetMb}
                  type="button"
                  data-testid={`storage-limit-btn-${presetMb}`}
                  aria-pressed={active}
                  onClick={() => {
                    const nextKnowledge = Math.min(
                      effectiveLimits.maxKnowledgeDbMb,
                      presetMb,
                    );
                    const nextImages = Math.min(effectiveLimits.maxImagesVaultMb, presetMb);
                    const nextDb = Math.min(effectiveLimits.maxDatabaseJsonMb, presetMb);
                    applySiteLimitsPatch({
                      maxTotalStorageMb: presetMb,
                      maxKnowledgeDbMb: nextKnowledge,
                      maxImagesVaultMb: nextImages,
                      maxDatabaseJsonMb: nextDb,
                    });
                  }}
                  className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                    active
                      ? 'border-violet-400/60 bg-violet-500/20 text-white'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {presetMb} MB
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <label htmlFor="total-storage-slider">
                Плъзгач общ обем (database.json + IndexedDB знания + снимки: 10 – 1024 MB)
              </label>
              <span className="font-mono text-slate-200">{effectiveLimits.maxTotalStorageMb} MB</span>
            </div>
            <input
              id="total-storage-slider"
              data-testid="total-storage-slider"
              type="range"
              min={10}
              max={1024}
              step={10}
              value={effectiveLimits.maxTotalStorageMb}
              onChange={(e) => {
                const nextTotal = Number(e.target.value);
                applySiteLimitsPatch({
                  maxTotalStorageMb: nextTotal,
                  maxKnowledgeDbMb: Math.min(effectiveLimits.maxKnowledgeDbMb, nextTotal),
                  maxImagesVaultMb: Math.min(effectiveLimits.maxImagesVaultMb, nextTotal),
                  maxDatabaseJsonMb: Math.min(effectiveLimits.maxDatabaseJsonMb, nextTotal),
                });
              }}
              className="w-full accent-violet-400"
            />
          </div>
        </div>

        {/* Sub-limits + Live Breakdown Bars */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {/* Knowledge DB sub-limit */}
          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="knowledge-limit-slider" className="font-semibold text-sky-200">
                IndexedDB Знания
              </label>
              <span className="font-mono text-slate-200">
                {storageLimitsReport
                  ? `${storageLimitsReport.knowledgeDb.usedMb.toFixed(2)} / ${effectiveLimits.maxKnowledgeDbMb} MB`
                  : `${effectiveLimits.maxKnowledgeDbMb} MB`}
              </span>
            </div>
            {storageLimitsReport && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${bucketBarColor(storageLimitsReport.knowledgeDb.level)}`}
                  style={{
                    width: `${Math.max(4, Math.min(100, storageLimitsReport.knowledgeDb.percent))}%`,
                  }}
                />
              </div>
            )}
            <input
              id="knowledge-limit-slider"
              data-testid="knowledge-limit-slider"
              type="range"
              min={2}
              max={effectiveLimits.maxTotalStorageMb}
              step={2}
              value={effectiveLimits.maxKnowledgeDbMb}
              onChange={(e) => applySiteLimitsPatch({ maxKnowledgeDbMb: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
            <p className="text-[10px] text-slate-400">
              YouTube, Reddit, Stack Exchange и научни статии (само в IndexedDB)
            </p>
          </div>

          {/* Images Vault sub-limit */}
          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="images-limit-slider" className="font-semibold text-emerald-200">
                IndexedDB Снимки
              </label>
              <span className="font-mono text-slate-200">
                {storageLimitsReport
                  ? `${storageLimitsReport.imagesVault.usedMb.toFixed(2)} / ${effectiveLimits.maxImagesVaultMb} MB`
                  : `${effectiveLimits.maxImagesVaultMb} MB`}
              </span>
            </div>
            {storageLimitsReport && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${bucketBarColor(storageLimitsReport.imagesVault.level)}`}
                  style={{
                    width: `${Math.max(4, Math.min(100, storageLimitsReport.imagesVault.percent))}%`,
                  }}
                />
              </div>
            )}
            <input
              id="images-limit-slider"
              data-testid="images-limit-slider"
              type="range"
              min={2}
              max={effectiveLimits.maxTotalStorageMb}
              step={1}
              value={effectiveLimits.maxImagesVaultMb}
              onChange={(e) => applySiteLimitsPatch({ maxImagesVaultMb: Number(e.target.value) })}
              className="w-full accent-emerald-400"
            />
            <p className="text-[10px] text-slate-400">
              Снимки от галерията и чата (компресирани, никога в database.json)
            </p>
          </div>

          {/* database.json warning ceiling */}
          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="dbjson-limit-slider" className="font-semibold text-violet-200">
                database.json таван
              </label>
              <span className="font-mono text-slate-200">
                {storageLimitsReport
                  ? `${storageLimitsReport.databaseJson.usedMb.toFixed(2)} / ${effectiveLimits.maxDatabaseJsonMb} MB`
                  : `${effectiveLimits.maxDatabaseJsonMb} MB`}
              </span>
            </div>
            {storageLimitsReport && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${bucketBarColor(storageLimitsReport.databaseJson.level)}`}
                  style={{
                    width: `${Math.max(4, Math.min(100, storageLimitsReport.databaseJson.percent))}%`,
                  }}
                />
              </div>
            )}
            <input
              id="dbjson-limit-slider"
              data-testid="dbjson-limit-slider"
              type="range"
              min={1}
              max={Math.min(100, effectiveLimits.maxTotalStorageMb)}
              step={1}
              value={effectiveLimits.maxDatabaseJsonMb}
              onChange={(e) => applySiteLimitsPatch({ maxDatabaseJsonMb: Number(e.target.value) })}
              className="w-full accent-violet-400"
            />
            <p className="text-[10px] text-slate-400">
              Предупредителен таван за бързо отваряне на файла
            </p>
          </div>
        </div>

        {/* Policy on storage full + 1-click enforce button */}
        <div className="flex flex-col gap-3 border-t border-white/8 pt-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-200">
              Поведение при запълване на лимита за файлове:
            </div>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Политика при запълнен файлов лимит"
            >
              {(
                [
                  {
                    id: 'auto_prune_least_used',
                    label: 'Автоматично трий най-рядко ползваните (пази 📌)',
                    testId: 'storage-policy-auto-prune',
                  },
                  {
                    id: 'pause_learning',
                    label: 'Паузирай самообучението при пълен лимит',
                    testId: 'storage-policy-pause',
                  },
                ] as Array<{ id: StorageFullPolicy; label: string; testId: string }>
              ).map((opt) => {
                const active = effectiveLimits.onStorageFullPolicy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={opt.testId}
                    aria-pressed={active}
                    onClick={() => applySiteLimitsPatch({ onStorageFullPolicy: opt.id })}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-violet-400/60 bg-violet-500/20 text-white'
                        : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            data-testid="enforce-storage-limit-btn"
            disabled={enforcingLimit}
            onClick={() => void handleEnforceStorageLimitNow()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:opacity-50 shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Почисти според лимита сега</span>
          </button>
        </div>
      </div>

      {/* Action Buttons Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-950/60 p-3.5">
        <span className="text-xs text-slate-300">
          Бързи защитни команди (0 API):
        </span>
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
