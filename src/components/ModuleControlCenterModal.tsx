import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cpu,
  Layers,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { DiaryState, SiteUiModeConfig, WebKnowledgeItem } from '../types/fitness';
import { getAllWebKnowledge } from '../utils/imageVault';
import {
  MODULE_PRESETS,
  TOGGLEABLE_FEATURES_CATALOG,
  applyModulePreset,
  computeSelectiveCleanupSummary,
  countEnabledFeatures,
  detectMatchingPreset,
  resolveFeatureToggles,
  toggleSingleFeature,
  type FeatureToggleKey,
  type SelectiveCleanupTargetId,
} from '../utils/moduleToggleManager';

interface ModuleControlCenterModalProps {
  open: boolean;
  onClose: () => void;
  diaryState: DiaryState;
  siteUiMode?: SiteUiModeConfig;
  onSaveSiteUiMode: (next: SiteUiModeConfig) => Promise<void>;
  onSelectiveKnowledgeCleanup: (
    targets: SelectiveCleanupTargetId[],
    webKnowledgeSnapshot: WebKnowledgeItem[],
  ) => Promise<{
    deletedWebCount: number;
    removedRulesCount: number;
    removedProtocolsCount: number;
    resetTelemetry: boolean;
    resetCursors: boolean;
  }>;
}

type ControlCenterTab = 'ai' | 'site' | 'cleanup';

export function ModuleControlCenterModal({
  open,
  onClose,
  diaryState,
  siteUiMode,
  onSaveSiteUiMode,
  onSelectiveKnowledgeCleanup,
}: ModuleControlCenterModalProps) {
  const [activeTab, setActiveTab] = useState<ControlCenterTab>('ai');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Selective cleanup state
  const [webKnowledge, setWebKnowledge] = useState<WebKnowledgeItem[]>([]);
  const [loadingKnowledge, setLoadingKnowledge] = useState(false);
  const [selectedTargets, setSelectedTargets] = useState<SelectiveCleanupTargetId[]>([]);
  const [confirmingCleanup, setConfirmingCleanup] = useState(false);
  const [cleaningUp, setCleaningUp] = useState(false);

  const toggles = useMemo(() => resolveFeatureToggles(siteUiMode), [siteUiMode]);
  const counts = useMemo(() => countEnabledFeatures(toggles), [toggles]);
  const activePreset = useMemo(() => detectMatchingPreset(toggles), [toggles]);

  const aiFeatures = useMemo(
    () => TOGGLEABLE_FEATURES_CATALOG.filter((f) => f.group === 'ai'),
    [],
  );
  const siteFeatures = useMemo(
    () => TOGGLEABLE_FEATURES_CATALOG.filter((f) => f.group === 'site'),
    [],
  );

  const cleanupSummary = useMemo(
    () => computeSelectiveCleanupSummary(diaryState, webKnowledge),
    [diaryState, webKnowledge],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingKnowledge(true);
    void getAllWebKnowledge()
      .then((items) => {
        if (!cancelled) setWebKnowledge(items);
      })
      .catch(() => {
        if (!cancelled) setWebKnowledge([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingKnowledge(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleToggle(key: FeatureToggleKey) {
    if (savingKey) return;
    setSavingKey(key);
    setStatusNote(null);
    try {
      const nextVal = !toggles[key];
      const nextConfig = toggleSingleFeature(siteUiMode, key, nextVal);
      await onSaveSiteUiMode(nextConfig);
      if (key === 'aiGeminiApiEngine' && !nextVal) {
        setStatusNote(
          'Gemini API е изключен — останалите включени AI функции работят 100% локално с 0 API.',
        );
      } else if (key === 'aiBackgroundWebLearning' && !nextVal) {
        setStatusNote(
          'Фоновото уеб учене е спряно незабавно. Вече научените знания остават запазени.',
        );
      }
    } finally {
      setSavingKey(null);
    }
  }

  async function handleApplyPreset(
    presetId: 'full' | 'vitals_local_only' | 'fitness_no_ai' | 'minimal_tracker',
  ) {
    if (savingKey) return;
    setSavingKey(`preset:${presetId}`);
    setStatusNote(null);
    try {
      const nextConfig = applyModulePreset(presetId);
      await onSaveSiteUiMode(nextConfig);
      const found = MODULE_PRESETS.find((p) => p.id === presetId);
      setStatusNote(
        `Приложен режим „${found?.label ?? presetId}“. Всички лични фитнес и Vitals данни са запазени.`,
      );
    } finally {
      setSavingKey(null);
    }
  }

  function toggleCleanupTarget(id: SelectiveCleanupTargetId) {
    setConfirmingCleanup(false);
    setSelectedTargets((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      // If user picks rules_all, uncheck rules_auto (covered by rules_all); vice versa
      if (id === 'rules_all') {
        return [...prev.filter((item) => item !== 'rules_auto'), id];
      }
      if (id === 'rules_auto') {
        return [...prev.filter((item) => item !== 'rules_all'), id];
      }
      return [...prev, id];
    });
  }

  function handleSelectAllWebBuckets() {
    setConfirmingCleanup(false);
    const webIds: SelectiveCleanupTargetId[] = [
      'web_youtube',
      'web_reddit',
      'web_stackexchange',
      'web_science',
      'web_gemini_mentor',
    ];
    const nonEmptyWebIds = cleanupSummary.buckets
      .filter((b) => webIds.includes(b.id) && b.itemCount > 0)
      .map((b) => b.id);
    const targetIds = nonEmptyWebIds.length > 0 ? nonEmptyWebIds : webIds;
    const allSelected = targetIds.every((id) => selectedTargets.includes(id));
    if (allSelected) {
      setSelectedTargets((prev) => prev.filter((id) => !webIds.includes(id)));
    } else {
      setSelectedTargets((prev) => Array.from(new Set([...prev, ...targetIds])));
    }
  }

  const selectedBucketsInfo = cleanupSummary.buckets.filter((b) =>
    selectedTargets.includes(b.id),
  );
  const selectedTotalItems = selectedBucketsInfo.reduce(
    (sum, b) => sum + b.itemCount,
    0,
  );
  const selectedTotalKb =
    Math.round(
      selectedBucketsInfo.reduce((sum, b) => sum + b.estimatedKb, 0) * 10,
    ) / 10;

  async function handleConfirmCleanup() {
    if (cleaningUp || selectedTargets.length === 0) return;
    setCleaningUp(true);
    setStatusNote(null);
    try {
      const result = await onSelectiveKnowledgeCleanup(selectedTargets, webKnowledge);
      const refreshed = await getAllWebKnowledge();
      setWebKnowledge(refreshed);
      setSelectedTargets([]);
      setConfirmingCleanup(false);

      const parts: string[] = [];
      if (result.deletedWebCount > 0) {
        parts.push(`${result.deletedWebCount} уеб знания`);
      }
      if (result.removedRulesCount > 0) {
        parts.push(`${result.removedRulesCount} правила`);
      }
      if (result.removedProtocolsCount > 0) {
        parts.push(`${result.removedProtocolsCount} AI протокола`);
      }
      if (result.resetTelemetry || result.resetCursors) {
        parts.push('Bot IQ телеметрия / курсори');
      }
      setStatusNote(
        parts.length > 0
          ? `Изчистени: ${parts.join(', ')}. Фитнес, здравните, Vitals данните и снимките в Галерията са непокътнати.`
          : 'Нямаше записи за изчистване в избраните категории.',
      );
    } finally {
      setCleaningUp(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="module-control-center-title"
      data-testid="module-control-center-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0F141F] shadow-2xl">
        {/* Sticky Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-[#0B0F17] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <SlidersHorizontal
                className="h-5 w-5 text-[var(--accent)] shrink-0"
                aria-hidden="true"
              />
              <h2
                id="module-control-center-title"
                className="font-display text-base font-bold tracking-tight text-white sm:text-xl"
              >
                Контролен център за модули
              </h2>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-400">
                {counts.enabledTotal}/{counts.total} активни
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Избери сам кое да остане и кое да махнеш. Изключването само скрива модула — никога не трие фитнес, здравни, Vitals данни или снимки.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {counts.enabledTotal < counts.total && (
              <button
                type="button"
                data-testid="mcc-enable-all-btn"
                disabled={savingKey !== null}
                onClick={() => void handleApplyPreset('full')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 sm:px-3"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Включи всички</span>
                <span className="sm:hidden">Всички</span>
              </button>
            )}
            <button
              type="button"
              data-testid="mcc-close-btn"
              onClick={onClose}
              aria-label="Затвори контролния център"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-[#131924] text-slate-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0F141F] px-5 py-3">
          <div
            role="tablist"
            aria-label="Раздели в контролния център"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#131924] p-1"
          >
            <button
              type="button"
              role="tab"
              data-testid="mcc-tab-ai"
              aria-selected={activeTab === 'ai'}
              onClick={() => setActiveTab('ai')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors tabular-nums ${
                activeTab === 'ai'
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                AI функции ({counts.enabledAi}/{counts.totalAi})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="mcc-tab-site"
              aria-selected={activeTab === 'site'}
              onClick={() => setActiveTab('site')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors tabular-nums ${
                activeTab === 'site'
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Модули на сайта ({counts.enabledSite}/{counts.totalSite})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="mcc-tab-cleanup"
              aria-selected={activeTab === 'cleanup'}
              onClick={() => setActiveTab('cleanup')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors tabular-nums ${
                activeTab === 'cleanup'
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Избирателно чистене на знания</span>
            </button>
          </div>

          <span className="text-[11px] text-slate-400">
            Промените се запазват автоматично в <code className="font-mono text-slate-300">database.json</code>
          </span>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {statusNote && (
            <div
              role="status"
              data-testid="mcc-status-note"
              className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs font-medium text-emerald-100"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{statusNote}</span>
            </div>
          )}

          {/* TAB 1: AI FEATURES + QUICK PRESETS */}
          {activeTab === 'ai' && (
            <div className="space-y-5">
              {/* Quick Presets */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Бързи готови режими (с 1 клик)
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Текущ:{' '}
                    <strong className="text-slate-200">
                      {activePreset === 'custom'
                        ? 'Персонален избор'
                        : MODULE_PRESETS.find((p) => p.id === activePreset)?.label}
                    </strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {MODULE_PRESETS.map((preset) => {
                    const isActive = activePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`mcc-preset-${preset.id}`}
                        disabled={savingKey !== null}
                        onClick={() => void handleApplyPreset(preset.id)}
                        className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors disabled:opacity-50 ${
                          isActive
                            ? 'border-[var(--accent)] bg-[var(--accent)]/12'
                            : 'border-white/10 bg-[#131924] hover:border-white/25'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {preset.label}
                          </span>
                          {isActive && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-text)]">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Активен
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                          {preset.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 0-API local mode notice when aiGeminiApiEngine is OFF */}
              {!toggles.aiGeminiApiEngine && (
                <div
                  data-testid="mcc-local-zero-api-notice"
                  className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100"
                >
                  <strong>100% Локален режим (0 API) е активен:</strong> Вграденият Gemini API е изключен. Всички останали включени AI функции (като Vitals прегледа и дневния чат) работят изцяло в браузъра без нито една външна API заявка.
                </div>
              )}

              {/* Individual AI Feature Switches */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Индивидуални AI и умни функции
                </h3>
                <div className="divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/10 bg-[#131924]">
                  {aiFeatures.map((feat) => {
                    const enabled = toggles[feat.key];
                    const busy = savingKey === feat.key;
                    return (
                      <div
                        key={feat.key}
                        data-testid={`mcc-row-${feat.key}`}
                        className="flex items-start justify-between gap-4 px-4 py-3.5"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-white">
                              {feat.label}
                            </span>
                            <span
                              className={`text-[11px] font-semibold ${
                                enabled ? 'text-emerald-400' : 'text-slate-500'
                              }`}
                            >
                              {enabled ? 'Включено' : 'Скрито'}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-300">
                            {feat.shortDescription}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {feat.impactWhenOff}
                          </p>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={feat.label}
                          data-testid={`mcc-switch-${feat.key}`}
                          disabled={busy}
                          onClick={() => void handleToggle(feat.key)}
                          className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50 ${
                            enabled
                              ? 'border-emerald-400/60 bg-emerald-500'
                              : 'border-white/15 bg-slate-800'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              enabled ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SEPARATE SITE MODULES */}
          {activeTab === 'site' && (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/25 bg-emerald-500/8 px-4 py-3 text-xs text-emerald-100">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>
                  Основният дневен формуляр („Днес“), Vitals записите и бекъпът на{' '}
                  <code className="font-mono">database.json</code> („Анализ“) винаги остават достъпни. Скриването на модул по-долу само опростява интерфейса, без да изтрива данни.
                </span>
              </div>

              <div className="divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/10 bg-[#131924]">
                {siteFeatures.map((feat) => {
                  const enabled = toggles[feat.key];
                  const busy = savingKey === feat.key;
                  return (
                    <div
                      key={feat.key}
                      data-testid={`mcc-row-${feat.key}`}
                      className="flex items-start justify-between gap-4 px-4 py-3.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white">
                            {feat.label}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              enabled ? 'text-emerald-400' : 'text-slate-500'
                            }`}
                          >
                            {enabled ? 'Видим' : 'Скрит'}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-300">
                          {feat.shortDescription}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {feat.impactWhenOff}
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={feat.label}
                        data-testid={`mcc-switch-${feat.key}`}
                        disabled={busy}
                        onClick={() => void handleToggle(feat.key)}
                        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50 ${
                          enabled
                            ? 'border-emerald-400/60 bg-emerald-500'
                            : 'border-white/15 bg-slate-800'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            enabled ? 'translate-x-5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: SELECTIVE KNOWLEDGE CLEANUP */}
          {activeTab === 'cleanup' && (
            <div className="space-y-4">
              {/* Strict data protection banner */}
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold text-white">
                    Защита на личните данни: чистенето засяга САМО AI знания
                  </p>
                  <p className="leading-relaxed text-emerald-100/90">
                    Никога не се трият: дневни логове, Hevy тренировки, сън, HRV, RHR, температура, SpO2, дишане, кръвно налягане, епизоди на боледуване, почасови здравни чекини, навици, добавки, цели или снимките в Галерията (<code className="font-mono">IndexedDB → images</code>).
                  </p>
                </div>
              </div>

              {/* Group A: IndexedDB Web Knowledge */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Уеб знания в браузъра (IndexedDB · общо{' '}
                    <span className="tabular-nums text-slate-200">
                      {loadingKnowledge ? '…' : cleanupSummary.totalWebKnowledgeCount}
                    </span>
                    )
                  </h3>
                  <button
                    type="button"
                    data-testid="mcc-select-all-web-btn"
                    onClick={handleSelectAllWebBuckets}
                    className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
                  >
                    Избери / премахни всички уеб знания
                  </button>
                </div>

                <div className="divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/10 bg-[#131924]">
                  {cleanupSummary.buckets
                    .filter((b) => b.group === 'web_knowledge')
                    .map((bucket) => {
                      const checked = selectedTargets.includes(bucket.id);
                      return (
                        <label
                          key={bucket.id}
                          data-testid={`mcc-cleanup-row-${bucket.id}`}
                          className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-white/[0.02]"
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCleanupTarget(bucket.id)}
                              className="mt-1 h-4 w-4 rounded border-white/25 bg-[#0F141F] text-[var(--accent)] focus:ring-[var(--accent)]"
                            />
                            <div className="space-y-0.5">
                              <div className="text-sm font-medium text-white">
                                {bucket.label}
                              </div>
                              <div className="text-xs text-slate-400">
                                {bucket.description}
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                            <div className="font-semibold text-slate-200">
                              {bucket.itemCount} бр.
                            </div>
                            <div className="text-[11px] text-slate-500">
                              ~{bucket.estimatedKb} KB
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>

              {/* Group B: Brain state in database.json */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Локален мозък и AI история в database.json
                </h3>
                <div className="divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/10 bg-[#131924]">
                  {cleanupSummary.buckets
                    .filter((b) => b.group === 'brain_state')
                    .map((bucket) => {
                      const checked = selectedTargets.includes(bucket.id);
                      return (
                        <label
                          key={bucket.id}
                          data-testid={`mcc-cleanup-row-${bucket.id}`}
                          className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-white/[0.02]"
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCleanupTarget(bucket.id)}
                              className="mt-1 h-4 w-4 rounded border-white/25 bg-[#0F141F] text-[var(--accent)] focus:ring-[var(--accent)]"
                            />
                            <div className="space-y-0.5">
                              <div className="text-sm font-medium text-white">
                                {bucket.label}
                              </div>
                              <div className="text-xs text-slate-400">
                                {bucket.description}
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                            <div className="font-semibold text-slate-200">
                              {bucket.id === 'telemetry_and_cursors'
                                ? bucket.itemCount > 0
                                  ? 'Активна'
                                  : 'Празна'
                                : `${bucket.itemCount} бр.`}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              ~{bucket.estimatedKb} KB
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>

              {/* Cleanup Action Bar (inline 2-step confirmation) */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B0F17] px-4 py-3.5">
                <div className="text-xs text-slate-300 tabular-nums">
                  {selectedTargets.length === 0 ? (
                    <span>Избери една или повече категории AI знания за изчистване.</span>
                  ) : (
                    <span>
                      Избрани:{' '}
                      <strong className="text-white">{selectedTargets.length}</strong>{' '}
                      категории ·{' '}
                      <strong className="text-white">{selectedTotalItems}</strong> записа
                      (~{selectedTotalKb} KB)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!confirmingCleanup ? (
                    <button
                      type="button"
                      data-testid="mcc-cleanup-start-btn"
                      disabled={selectedTargets.length === 0 || cleaningUp}
                      onClick={() => setConfirmingCleanup(true)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Изчисти избраните знания</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-testid="mcc-cleanup-cancel-btn"
                        disabled={cleaningUp}
                        onClick={() => setConfirmingCleanup(false)}
                        className="inline-flex min-h-[38px] items-center rounded-lg border border-white/15 bg-[#131924] px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
                      >
                        Отказ
                      </button>
                      <button
                        type="button"
                        data-testid="mcc-cleanup-confirm-btn"
                        disabled={cleaningUp}
                        onClick={() => void handleConfirmCleanup()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {cleaningUp
                            ? 'Изчистване…'
                            : 'Потвърди изчистването (само AI знания)'}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
