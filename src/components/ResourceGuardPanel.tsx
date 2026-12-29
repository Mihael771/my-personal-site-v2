import {
  Activity,
  AlertTriangle,
  Check,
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
  MemorySizeUnit,
  SiteLimitsConfig,
  StorageFullPolicy,
} from '../types/fitness';
import {
  BACKGROUND_MODE_META,
  MAX_SITE_RAM_MB,
  MAX_TOTAL_STORAGE_MB,
  MIN_SITE_RAM_MB,
  MIN_TOTAL_STORAGE_MB,
  SITE_RAM_PRESETS_MB,
  SITE_STORAGE_PRESETS_MB,
  convertFromMb,
  convertToMb,
  formatMemoryMb,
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

interface SubLimitInputProps {
  id: string;
  testIdPrefix: string;
  label: string;
  accentTextClass: string;
  valueMb: number;
  maxMb: number;
  usedText: string | null;
  percent: number;
  level: 'good' | 'warning' | 'over';
  autoScaled: boolean;
  shareHint: string;
  description: string;
  onApplyMb: (nextMb: number) => void;
}

function SubLimitCard({
  id,
  testIdPrefix,
  label,
  accentTextClass,
  valueMb,
  maxMb,
  usedText,
  percent,
  level,
  autoScaled,
  shareHint,
  description,
  onApplyMb,
}: SubLimitInputProps) {
  const [unit, setUnit] = useState<MemorySizeUnit>(valueMb >= 1024 ? 'GB' : 'MB');
  const [draft, setDraft] = useState<string>(() =>
    String(convertFromMb(valueMb, valueMb >= 1024 ? 'GB' : 'MB')),
  );

  useEffect(() => {
    const preferredUnit: MemorySizeUnit = autoScaled
      ? valueMb >= 1024
        ? 'GB'
        : 'MB'
      : unit;
    if (autoScaled) {
      setUnit(preferredUnit);
    }
    setDraft(String(convertFromMb(valueMb, preferredUnit)));
  }, [valueMb, autoScaled, unit]);

  const barColor =
    level === 'over' ? 'bg-rose-500' : level === 'warning' ? 'bg-amber-400' : 'bg-emerald-400';

  function commitValue(nextUnit: MemorySizeUnit = unit) {
    const parsed = Number(draft.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setDraft(String(convertFromMb(valueMb, nextUnit)));
      return;
    }
    const rawMb = convertToMb(parsed, nextUnit);
    const clamped = Math.max(1, Math.min(maxMb, rawMb));
    onApplyMb(clamped);
    setDraft(String(convertFromMb(clamped, nextUnit)));
  }

  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <label htmlFor={id} className={`font-semibold ${accentTextClass}`}>
          {label}
        </label>
        <span
          data-testid={`${testIdPrefix}-value`}
          className="font-mono text-slate-200 tabular-nums"
        >
          {usedText ? `${usedText} / ${formatMemoryMb(valueMb)}` : formatMemoryMb(valueMb)}
        </span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all ${barColor}`}
          style={{ width: `${Math.max(4, Math.min(100, percent))}%` }}
        />
      </div>

      {autoScaled ? (
        <div className="flex items-center justify-between rounded-lg border border-white/8 bg-slate-950/60 px-2.5 py-1.5 text-[11px]">
          <span className="text-slate-400">Авто-скалиране ({shareHint})</span>
          <span className="font-mono font-semibold text-white">{formatMemoryMb(valueMb)}</span>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <input
            id={id}
            data-testid={`${testIdPrefix}-input`}
            type="number"
            min={unit === 'GB' ? 0.01 : 1}
            step={unit === 'GB' ? 0.5 : 10}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => commitValue()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitValue();
              }
            }}
            className="h-8 w-full min-w-0 rounded-lg border border-white/15 bg-slate-950 px-2.5 font-mono text-xs text-white focus:border-violet-400 focus:outline-none"
          />
          <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-white/12 bg-slate-950">
            {(['MB', 'GB'] as const).map((u) => (
              <button
                key={u}
                type="button"
                data-testid={`${testIdPrefix}-unit-${u.toLowerCase()}`}
                onClick={() => {
                  setUnit(u);
                  setDraft(String(convertFromMb(valueMb, u)));
                }}
                className={`px-2 py-1 text-[10px] font-bold transition ${
                  unit === u
                    ? 'bg-violet-500/30 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid={`${testIdPrefix}-apply`}
            onClick={() => commitValue()}
            aria-label={`Приложи лимит за ${label}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-violet-400/40 bg-violet-500/20 text-violet-100 hover:bg-violet-500/30"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <p className="text-[10px] text-slate-400">{description}</p>
    </div>
  );
}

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
  const [ramValidationHint, setRamValidationHint] = useState<string | null>(null);
  const [storageValidationHint, setStorageValidationHint] = useState<string | null>(null);

  const effectiveLimits = useMemo<SiteLimitsConfig>(
    () => resolveSiteLimitsConfig(siteLimitsConfig ?? snapshot.siteLimits, snapshot.settings),
    [siteLimitsConfig, snapshot.siteLimits, snapshot.settings],
  );

  const ramUnit: MemorySizeUnit =
    effectiveLimits.ramInputUnit ?? (effectiveLimits.maxSiteRamMb >= 1024 ? 'GB' : 'MB');
  const storageUnit: MemorySizeUnit =
    effectiveLimits.storageInputUnit ?? (effectiveLimits.maxTotalStorageMb >= 1024 ? 'GB' : 'MB');
  const autoScaleSubLimits = effectiveLimits.autoScaleSubLimits !== false;
  const ramSoftWarningPercent = effectiveLimits.ramSoftWarningPercent ?? 80;

  const [ramDraft, setRamDraft] = useState<string>(() =>
    String(convertFromMb(effectiveLimits.maxSiteRamMb, ramUnit)),
  );
  const [storageDraft, setStorageDraft] = useState<string>(() =>
    String(convertFromMb(effectiveLimits.maxTotalStorageMb, storageUnit)),
  );

  useEffect(() => {
    setRamDraft(String(convertFromMb(effectiveLimits.maxSiteRamMb, ramUnit)));
  }, [effectiveLimits.maxSiteRamMb, ramUnit]);

  useEffect(() => {
    setStorageDraft(String(convertFromMb(effectiveLimits.maxTotalStorageMb, storageUnit)));
  }, [effectiveLimits.maxTotalStorageMb, storageUnit]);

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

  function handleCommitRamInput(unitOverride?: MemorySizeUnit) {
    const activeUnit = unitOverride ?? ramUnit;
    const parsed = Number(ramDraft.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setRamValidationHint('Въведи положително число (напр. 512 MB или 4 GB).');
      setRamDraft(String(convertFromMb(effectiveLimits.maxSiteRamMb, activeUnit)));
      return;
    }
    const rawMb = convertToMb(parsed, activeUnit);
    if (rawMb < MIN_SITE_RAM_MB) {
      setRamValidationHint(`Минимумът за RAM е ${MIN_SITE_RAM_MB} MB — стойността е приравнена.`);
    } else if (rawMb > MAX_SITE_RAM_MB) {
      setRamValidationHint(
        `Максимумът за RAM е ${formatMemoryMb(MAX_SITE_RAM_MB, 'GB')} — стойността е приравнена.`,
      );
    } else {
      setRamValidationHint(null);
    }
    const clampedMb = Math.max(MIN_SITE_RAM_MB, Math.min(MAX_SITE_RAM_MB, rawMb));
    applySiteLimitsPatch({
      maxSiteRamMb: clampedMb,
      ramInputUnit: activeUnit,
    });
    setRamDraft(String(convertFromMb(clampedMb, activeUnit)));
  }

  function handleSwitchRamUnit(nextUnit: MemorySizeUnit) {
    setRamValidationHint(null);
    applySiteLimitsPatch({ ramInputUnit: nextUnit });
    setRamDraft(String(convertFromMb(effectiveLimits.maxSiteRamMb, nextUnit)));
  }

  function handleCommitStorageInput(unitOverride?: MemorySizeUnit) {
    const activeUnit = unitOverride ?? storageUnit;
    const parsed = Number(storageDraft.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setStorageValidationHint('Въведи положително число (напр. 500 MB или 10 GB).');
      setStorageDraft(String(convertFromMb(effectiveLimits.maxTotalStorageMb, activeUnit)));
      return;
    }
    const rawMb = convertToMb(parsed, activeUnit);
    if (rawMb < MIN_TOTAL_STORAGE_MB) {
      setStorageValidationHint(
        `Минимумът за файлове е ${MIN_TOTAL_STORAGE_MB} MB — стойността е приравнена.`,
      );
    } else if (rawMb > MAX_TOTAL_STORAGE_MB) {
      setStorageValidationHint(
        `Максимумът е ${formatMemoryMb(MAX_TOTAL_STORAGE_MB, 'GB')} — стойността е приравнена.`,
      );
    } else {
      setStorageValidationHint(null);
    }
    const clampedMb = Math.max(MIN_TOTAL_STORAGE_MB, Math.min(MAX_TOTAL_STORAGE_MB, rawMb));
    applySiteLimitsPatch({
      maxTotalStorageMb: clampedMb,
      storageInputUnit: activeUnit,
      ...(autoScaleSubLimits ? { autoScaleSubLimits: true } : {}),
    });
    setStorageDraft(String(convertFromMb(clampedMb, activeUnit)));
  }

  function handleSwitchStorageUnit(nextUnit: MemorySizeUnit) {
    setStorageValidationHint(null);
    applySiteLimitsPatch({ storageInputUnit: nextUnit });
    setStorageDraft(String(convertFromMb(effectiveLimits.maxTotalStorageMb, nextUnit)));
  }

  const browserQuotaMb =
    diskReport?.browserQuotaBytes && diskReport.browserQuotaBytes > 0
      ? Math.round(diskReport.browserQuotaBytes / (1024 * 1024))
      : null;
  const exceedsBrowserQuota =
    browserQuotaMb !== null && effectiveLimits.maxTotalStorageMb > browserQuotaMb;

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
          `✅ Всички файлове са в рамките на зададения лимит (${storageLimitsReport ? `${formatBytesCompact(storageLimitsReport.total.usedBytes)} / ${formatMemoryMb(effectiveLimits.maxTotalStorageMb, storageUnit)}` : 'ОК'}).`,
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
            Свободно ръчно задаване на RAM (от 64 MB до 32 GB) и дисков обем за файлове в MB или GB (вкл. 10 GB, 20 GB, 50 GB+), с автоматично или ръчно разпределение на под-лимитите.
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
              {snapshot.ramPercentOfLimit}% (праг {ramSoftWarningPercent}%)
            </span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-white">
            {formatMemoryMb(Math.round(snapshot.ramUsedMb), 'MB')} /{' '}
            {formatMemoryMb(effectiveLimits.maxSiteRamMb, ramUnit)}
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
              style={{ width: `${barPct}%` }}
            />
          </div>
          {snapshot.ramSoftWarningActive ? (
            <p className="text-[10px] leading-snug font-medium text-amber-300">
              ⚠️ Мек RAM праг ({ramSoftWarningPercent}%) активен — кешовете се чистят автоматично.
            </p>
          ) : snapshot.ramEstimateNote ? (
            <p className="text-[10px] leading-snug text-amber-200/80">
              {snapshot.ramEstimateNote}
            </p>
          ) : (
            snapshot.jsHeapLimitMb && (
              <p className="text-[10px] text-slate-400">
                Браузърен heap таван: {formatMemoryMb(snapshot.jsHeapLimitMb)}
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
              таван {formatMemoryMb(effectiveLimits.maxDatabaseJsonMb)}
            </span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-white">
            {diskReport ? formatBytesCompact(diskReport.databaseJsonBytes) : '…'}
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
              ? `${formatBytesCompact(storageLimitsReport.total.usedBytes)} / ${formatMemoryMb(effectiveLimits.maxTotalStorageMb, storageUnit)}`
              : '…'}
          </div>
          {storageLimitsReport && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${bucketBarColor(storageLimitsReport.total.level)}`}
                style={{
                  width: `${Math.max(4, Math.min(100, storageLimitsReport.total.percent))}%`,
                }}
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

      {/* Part 1A: Free Manual RAM Limit + Background Mode */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* RAM limit free input + unit switcher + quick presets */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-white">
              1. Лимит на оперативната памет (RAM) на сайта
            </h3>
            <span
              data-testid="active-ram-limit-value"
              className="font-mono text-xs font-bold text-sky-200 tabular-nums"
            >
              {formatMemoryMb(effectiveLimits.maxSiteRamMb, ramUnit)} ({effectiveLimits.maxSiteRamMb} MB)
            </span>
          </div>

          {/* Free manual numeric input + MB/GB switcher */}
          <div className="space-y-1.5">
            <label htmlFor="site-ram-limit-input" className="text-[11px] text-slate-400">
              Свободно ръчно въвеждане (от {MIN_SITE_RAM_MB} MB до {formatMemoryMb(MAX_SITE_RAM_MB, 'GB')})
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="site-ram-limit-input"
                data-testid="site-ram-limit-input"
                type="number"
                min={ramUnit === 'GB' ? 0.06 : MIN_SITE_RAM_MB}
                max={ramUnit === 'GB' ? MAX_SITE_RAM_MB / 1024 : MAX_SITE_RAM_MB}
                step={ramUnit === 'GB' ? 0.5 : 64}
                value={ramDraft}
                onChange={(e) => setRamDraft(e.target.value)}
                onBlur={() => handleCommitRamInput()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCommitRamInput();
                  }
                }}
                className="h-9 w-36 rounded-xl border border-white/15 bg-slate-900 px-3 font-mono text-sm font-semibold text-white focus:border-sky-400 focus:outline-none"
              />
              <div
                className="inline-flex overflow-hidden rounded-xl border border-white/15 bg-slate-900"
                role="group"
                aria-label="Мерна единица за RAM"
              >
                {(['MB', 'GB'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    data-testid={`ram-unit-btn-${unit.toLowerCase()}`}
                    aria-pressed={ramUnit === unit}
                    onClick={() => handleSwitchRamUnit(unit)}
                    className={`h-9 px-3 text-xs font-bold transition ${
                      ramUnit === unit
                        ? 'bg-sky-500/25 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-testid="ram-limit-apply-btn"
                onClick={() => handleCommitRamInput()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/20 px-3 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/30"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Задай</span>
              </button>
            </div>
            {ramValidationHint && (
              <p className="text-[11px] text-amber-300">{ramValidationHint}</p>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Бързи стойности за RAM">
            {SITE_RAM_PRESETS_MB.map((presetMb) => {
              const active = effectiveLimits.maxSiteRamMb === presetMb;
              return (
                <button
                  key={presetMb}
                  type="button"
                  data-testid={`ram-limit-btn-${presetMb}`}
                  aria-pressed={active}
                  onClick={() => {
                    setRamValidationHint(null);
                    applySiteLimitsPatch({
                      maxSiteRamMb: presetMb,
                      ramInputUnit: presetMb >= 1024 ? 'GB' : 'MB',
                    });
                  }}
                  className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                    active
                      ? 'border-sky-400/55 bg-sky-500/20 text-white'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {formatMemoryMb(presetMb)}
                </button>
              );
            })}
          </div>

          <div className="space-y-1 border-t border-white/8 pt-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <label htmlFor="ram-soft-warning-slider">
                Мек праг за освобождаване на кеш &amp; забавяне
              </label>
              <span className="font-mono text-amber-200">
                {ramSoftWarningPercent}% (
                {formatMemoryMb(
                  Math.round((effectiveLimits.maxSiteRamMb * ramSoftWarningPercent) / 100),
                )}
                )
              </span>
            </div>
            <input
              id="ram-soft-warning-slider"
              data-testid="ram-soft-warning-slider"
              type="range"
              min={50}
              max={95}
              step={5}
              value={ramSoftWarningPercent}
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

      {/* Part 1B: Free Manual File Storage Volume Limits (MB / GB including 10 GB+) */}
      <div
        data-testid="file-storage-limits-section"
        className="rounded-2xl border border-violet-400/20 bg-slate-950/65 p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-violet-300" aria-hidden="true" />
            <h3 className="text-xs font-bold text-white">
              2. Лимит на дисковата памет за файловете с информация (MB / GB)
            </h3>
          </div>
          <span
            data-testid="active-total-storage-limit-value"
            className="font-mono text-xs font-bold text-violet-200 tabular-nums"
          >
            Общ таван: {formatMemoryMb(effectiveLimits.maxTotalStorageMb, storageUnit)} (
            {effectiveLimits.maxTotalStorageMb.toLocaleString('bg-BG')} MB)
          </span>
        </div>

        {/* Free numeric input + MB/GB switcher + quick GB presets */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1.5">
              <label htmlFor="total-storage-input" className="text-[11px] text-slate-400">
                Свободно въвеждане (мин. {MIN_TOTAL_STORAGE_MB} MB — спокойно поддържа 10 GB, 20 GB, 50 GB+)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="total-storage-input"
                  data-testid="total-storage-input"
                  type="number"
                  min={storageUnit === 'GB' ? 0.01 : MIN_TOTAL_STORAGE_MB}
                  max={storageUnit === 'GB' ? MAX_TOTAL_STORAGE_MB / 1024 : MAX_TOTAL_STORAGE_MB}
                  step={storageUnit === 'GB' ? 1 : 50}
                  value={storageDraft}
                  onChange={(e) => setStorageDraft(e.target.value)}
                  onBlur={() => handleCommitStorageInput()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCommitStorageInput();
                    }
                  }}
                  className="h-9 w-36 rounded-xl border border-white/15 bg-slate-900 px-3 font-mono text-sm font-semibold text-white focus:border-violet-400 focus:outline-none"
                />
                <div
                  className="inline-flex overflow-hidden rounded-xl border border-white/15 bg-slate-900"
                  role="group"
                  aria-label="Мерна единица за файлове"
                >
                  {(['MB', 'GB'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      data-testid={`storage-unit-btn-${unit.toLowerCase()}`}
                      aria-pressed={storageUnit === unit}
                      onClick={() => handleSwitchStorageUnit(unit)}
                      className={`h-9 px-3 text-xs font-bold transition ${
                        storageUnit === unit
                          ? 'bg-violet-500/30 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  data-testid="storage-limit-apply-btn"
                  onClick={() => handleCommitStorageInput()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-violet-400/50 bg-violet-500/20 px-3 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/30"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Задай</span>
                </button>
              </div>
            </div>

            {browserQuotaMb !== null && (
              <div className="rounded-xl border border-white/10 bg-slate-900/70 px-3 py-1.5 text-[11px] text-slate-300">
                Свободна квота от браузъра:{' '}
                <strong className="font-mono text-white">{formatMemoryMb(browserQuotaMb)}</strong>
              </div>
            )}
          </div>

          {storageValidationHint && (
            <p className="text-[11px] text-amber-300">{storageValidationHint}</p>
          )}
          {exceedsBrowserQuota && browserQuotaMb !== null && (
            <p className="text-[11px] text-amber-200/90">
              ℹ️ Зададеният таван ({formatMemoryMb(effectiveLimits.maxTotalStorageMb, storageUnit)}) надхвърля текущата браузърна квота ({formatMemoryMb(browserQuotaMb)}) — браузърът автоматично ще използва наличното дисково пространство.
            </p>
          )}

          {/* Quick Presets (MB & GB including 10 GB / 20 GB / 50 GB) */}
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Бързи стойности за общ файлов лимит"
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
                    setStorageValidationHint(null);
                    applySiteLimitsPatch({
                      maxTotalStorageMb: presetMb,
                      storageInputUnit: presetMb >= 1024 ? 'GB' : 'MB',
                      ...(autoScaleSubLimits ? { autoScaleSubLimits: true } : {}),
                    });
                  }}
                  className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                    active
                      ? 'border-violet-400/60 bg-violet-500/20 text-white'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {formatMemoryMb(presetMb)}
                </button>
              );
            })}
          </div>

          {/* Auto-scale sub-limits toggle */}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/75 px-3 py-2 text-xs text-slate-100 select-none">
            <span className="flex items-center gap-2.5">
              <input
                type="checkbox"
                data-testid="auto-scale-sublimits-toggle"
                checked={autoScaleSubLimits}
                onChange={(e) =>
                  applySiteLimitsPatch({ autoScaleSubLimits: e.target.checked })
                }
                className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-violet-500"
              />
              <span>
                <strong className="font-semibold text-white">
                  Автоматично разпределяй под-лимитите
                </strong>{' '}
                <span className="text-slate-400">
                  (80% Знания · 18% Снимки · 2% database.json — препоръчано при 10 GB+)
                </span>
              </span>
            </span>
            <span
              className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                autoScaleSubLimits
                  ? 'border-violet-400/40 bg-violet-500/15 text-violet-200'
                  : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              }`}
            >
              {autoScaleSubLimits ? 'Авто' : 'Ръчно'}
            </span>
          </label>
        </div>

        {/* Sub-limits + Live Breakdown Bars */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <SubLimitCard
            id="knowledge-limit-input"
            testIdPrefix="knowledge-sublimit"
            label="IndexedDB Знания"
            accentTextClass="text-sky-200"
            valueMb={effectiveLimits.maxKnowledgeDbMb}
            maxMb={effectiveLimits.maxTotalStorageMb}
            usedText={
              storageLimitsReport
                ? formatBytesCompact(storageLimitsReport.knowledgeDb.usedBytes)
                : null
            }
            percent={storageLimitsReport?.knowledgeDb.percent ?? 4}
            level={storageLimitsReport?.knowledgeDb.level ?? 'good'}
            autoScaled={autoScaleSubLimits}
            shareHint="80%"
            description="YouTube, Reddit, Stack Exchange и научни статии (само в IndexedDB)"
            onApplyMb={(nextMb) =>
              applySiteLimitsPatch({ autoScaleSubLimits: false, maxKnowledgeDbMb: nextMb })
            }
          />

          <SubLimitCard
            id="images-limit-input"
            testIdPrefix="images-sublimit"
            label="IndexedDB Снимки"
            accentTextClass="text-emerald-200"
            valueMb={effectiveLimits.maxImagesVaultMb}
            maxMb={effectiveLimits.maxTotalStorageMb}
            usedText={
              storageLimitsReport
                ? formatBytesCompact(storageLimitsReport.imagesVault.usedBytes)
                : null
            }
            percent={storageLimitsReport?.imagesVault.percent ?? 4}
            level={storageLimitsReport?.imagesVault.level ?? 'good'}
            autoScaled={autoScaleSubLimits}
            shareHint="18%"
            description="Снимки от галерията и чата (компресирани, никога в database.json)"
            onApplyMb={(nextMb) =>
              applySiteLimitsPatch({ autoScaleSubLimits: false, maxImagesVaultMb: nextMb })
            }
          />

          <SubLimitCard
            id="dbjson-limit-input"
            testIdPrefix="dbjson-sublimit"
            label="database.json таван"
            accentTextClass="text-violet-200"
            valueMb={effectiveLimits.maxDatabaseJsonMb}
            maxMb={effectiveLimits.maxTotalStorageMb}
            usedText={
              storageLimitsReport
                ? formatBytesCompact(storageLimitsReport.databaseJson.usedBytes)
                : null
            }
            percent={storageLimitsReport?.databaseJson.percent ?? 4}
            level={storageLimitsReport?.databaseJson.level ?? 'good'}
            autoScaled={autoScaleSubLimits}
            shareHint="2%"
            description="Предупредителен праг за бързо отваряне на файла"
            onApplyMb={(nextMb) =>
              applySiteLimitsPatch({ autoScaleSubLimits: false, maxDatabaseJsonMb: nextMb })
            }
          />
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
