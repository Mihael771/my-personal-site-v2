import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileJson,
  FileText,
  Filter,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type {
  DiaryState,
  GeminiCustomExportConfig,
  GeminiExportChatHistoryScope,
  GeminiExportFileFormat,
  GeminiExportKnowledgeDetailLevel,
  GeminiExportKnowledgeSource,
  GeminiExportScopeMode,
  WebKnowledgeItem,
} from '../types/fitness';
import {
  buildCustomGeminiExport,
  DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
  GEMINI_EXPORT_PRESETS,
  GEMINI_QUICK_DAY_OPTIONS,
  GEMINI_SECTION_KEYS,
  GEMINI_SECTION_META,
  KNOWLEDGE_DETAIL_OPTIONS,
  KNOWLEDGE_SOURCE_OPTIONS,
  loadGeminiExportPrefsFromLocalStorage,
  mergeGeminiCustomExportConfig,
  saveGeminiExportPrefsToLocalStorage,
  triggerCustomGeminiDownload,
  type ExportableChatTurn,
  type GeminiSectionKey,
  type GeminiSectionMeta,
} from '../utils/geminiFileExporter';
import { getAllWebKnowledge } from '../utils/imageVault';

export interface GeminiExportPanelProps {
  diaryState?: DiaryState;
  webKnowledge?: WebKnowledgeItem[];
  liveChatTurns?: ExportableChatTurn[];
  onSaveExportPrefs?: (next: GeminiCustomExportConfig) => Promise<void> | void;
}

const SECTION_GROUPS: ReadonlyArray<GeminiSectionMeta['groupBg']> = [
  'Сън, Vitals & Боледуване',
  'Тренировки, Хранене & Тяло',
  'Навици, Бележки & Галерия',
  'AI Мозък, Знания & Чатове',
];

const PREVIEW_CHAR_LIMIT = 14_000;

function getTodayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysAgoYmd(daysAgo: number): string {
  const now = new Date();
  now.setDate(now.getDate() - daysAgo);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatRecordCountBg(count: number): string {
  if (count === 1) return '1 запис';
  return `${count.toLocaleString('bg-BG')} записа`;
}

export const GeminiExportPanel: React.FC<GeminiExportPanelProps> = ({
  diaryState,
  webKnowledge: externalWebKnowledge,
  liveChatTurns,
  onSaveExportPrefs,
}) => {
  const [config, setConfig] = useState<GeminiCustomExportConfig>(() => {
    const initial =
      diaryState?.geminiExportPrefs ?? loadGeminiExportPrefsFromLocalStorage();
    return mergeGeminiCustomExportConfig(initial);
  });

  const [fallbackKnowledge, setFallbackKnowledge] = useState<WebKnowledgeItem[]>([]);
  const [knowledgeLoading, setKnowledgeLoading] = useState<boolean>(false);
  const [customDaysInput, setCustomDaysInput] = useState<string>(() =>
    String(
      (diaryState?.geminiExportPrefs ?? loadGeminiExportPrefsFromLocalStorage())
        ?.lastNDays ?? DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.lastNDays,
    ),
  );
  const [copiedFeedback, setCopiedFeedback] = useState<'idle' | 'copied' | 'error'>('idle');
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState<boolean>(false);
  const [showFullPreview, setShowFullPreview] = useState<boolean>(false);

  const hydratedFromDbRef = useRef<boolean>(Boolean(diaryState?.geminiExportPrefs));
  const saveTimerRef = useRef<number | null>(null);
  const onSaveRef = useRef(onSaveExportPrefs);
  onSaveRef.current = onSaveExportPrefs;

  // Hydrate once if diaryState.geminiExportPrefs arrives asynchronously from database.json
  useEffect(() => {
    if (!hydratedFromDbRef.current && diaryState?.geminiExportPrefs) {
      hydratedFromDbRef.current = true;
      const merged = mergeGeminiCustomExportConfig(diaryState.geminiExportPrefs);
      setConfig(merged);
      setCustomDaysInput(String(merged.lastNDays));
      saveGeminiExportPrefsToLocalStorage(merged);
    }
  }, [diaryState?.geminiExportPrefs]);

  // Fallback IndexedDB load if parent didn't pass webKnowledge
  useEffect(() => {
    if (externalWebKnowledge !== undefined) return;
    let cancelled = false;
    setKnowledgeLoading(true);
    getAllWebKnowledge()
      .then((items) => {
        if (!cancelled) setFallbackKnowledge(items);
      })
      .catch(() => {
        if (!cancelled) setFallbackKnowledge([]);
      })
      .finally(() => {
        if (!cancelled) setKnowledgeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [externalWebKnowledge]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const effectiveWebKnowledge = externalWebKnowledge ?? fallbackKnowledge;

  function updateConfig(
    updater:
      | GeminiCustomExportConfig
      | ((prev: GeminiCustomExportConfig) => GeminiCustomExportConfig),
  ) {
    setConfig((prev) => {
      const nextRaw = typeof updater === 'function' ? updater(prev) : updater;
      const next = mergeGeminiCustomExportConfig(nextRaw);
      saveGeminiExportPrefsToLocalStorage(next);
      if (onSaveRef.current) {
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
        }
        saveTimerRef.current = window.setTimeout(() => {
          onSaveRef.current?.(next);
        }, 450);
      }
      return next;
    });
  }

  const exportPayload = useMemo(() => {
    if (!diaryState) return null;
    return buildCustomGeminiExport(diaryState, config, {
      webKnowledge: effectiveWebKnowledge,
      liveChatTurns,
    });
  }, [diaryState, config, effectiveWebKnowledge, liveChatTurns]);

  const groupedSections = useMemo(() => {
    return SECTION_GROUPS.map((groupBg) => ({
      groupBg,
      items: GEMINI_SECTION_META.filter((m) => m.groupBg === groupBg),
    }));
  }, []);

  const hasAnyContent = Boolean(
    exportPayload &&
      (exportPayload.stats.enabledSectionsCount > 0 ||
        config.includeGeminiInstructions ||
        config.includeExecutiveSummary),
  );

  function handleScopeModeChange(mode: GeminiExportScopeMode) {
    updateConfig((prev) => {
      if (mode === 'custom_range') {
        return {
          ...prev,
          scopeMode: mode,
          customStartDate: prev.customStartDate || getDaysAgoYmd(6),
          customEndDate: prev.customEndDate || getTodayYmd(),
        };
      }
      return { ...prev, scopeMode: mode };
    });
  }

  function handleQuickDaysClick(days: number) {
    setCustomDaysInput(String(days));
    updateConfig((prev) => ({
      ...prev,
      scopeMode: 'last_n_days',
      lastNDays: days,
    }));
  }

  function handleCustomDaysChange(rawValue: string) {
    setCustomDaysInput(rawValue);
    const parsed = Math.round(Number(rawValue));
    if (Number.isFinite(parsed) && parsed >= 1) {
      const clamped = Math.min(3650, parsed);
      updateConfig((prev) => ({
        ...prev,
        scopeMode: 'last_n_days',
        lastNDays: clamped,
      }));
    }
  }

  function handleCustomDaysBlur() {
    const parsed = Math.round(Number(customDaysInput));
    if (!Number.isFinite(parsed) || parsed < 1) {
      setCustomDaysInput(String(config.lastNDays));
    } else if (parsed > 3650) {
      setCustomDaysInput('3650');
    }
  }

  function handleFormatChange(fileFormat: GeminiExportFileFormat) {
    updateConfig((prev) => ({ ...prev, fileFormat }));
  }

  function handleToggleSection(key: GeminiSectionKey) {
    updateConfig((prev) => ({
      ...prev,
      sections: {
        ...prev.sections,
        [key]: !prev.sections[key],
      },
    }));
  }

  function handleToggleGroup(keys: GeminiSectionKey[], enableAll: boolean) {
    updateConfig((prev) => {
      const nextSections = { ...prev.sections };
      for (const k of keys) {
        nextSections[k] = enableAll;
      }
      return { ...prev, sections: nextSections };
    });
  }

  function handleSelectAllSections(value: boolean) {
    updateConfig((prev) => {
      const nextSections = { ...prev.sections };
      for (const key of GEMINI_SECTION_KEYS) {
        nextSections[key] = value;
      }
      return { ...prev, sections: nextSections };
    });
  }

  function handleResetDefault() {
    const next = mergeGeminiCustomExportConfig(DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG);
    setCustomDaysInput(String(next.lastNDays));
    updateConfig(next);
  }

  function handleApplyPreset(presetId: string) {
    const preset = GEMINI_EXPORT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    updateConfig((prev) => preset.apply(prev));
  }

  function handleToggleBrainDomain(domain: 'sport' | 'health') {
    updateConfig((prev) => {
      const current = prev.brainRulesFilter?.domains ?? ['sport', 'health'];
      const exists = current.includes(domain);
      const nextDomains = exists
        ? current.filter((d) => d !== domain)
        : [...current, domain];
      return {
        ...prev,
        brainRulesFilter: {
          domains: nextDomains.length > 0 ? nextDomains : [domain],
          verifiedOnly: Boolean(prev.brainRulesFilter?.verifiedOnly),
        },
      };
    });
  }

  function handleToggleBrainVerifiedOnly() {
    updateConfig((prev) => ({
      ...prev,
      brainRulesFilter: {
        domains: prev.brainRulesFilter?.domains ?? ['sport', 'health'],
        verifiedOnly: !prev.brainRulesFilter?.verifiedOnly,
      },
    }));
  }

  function handleKnowledgeDetailChange(detailLevel: GeminiExportKnowledgeDetailLevel) {
    updateConfig((prev) => ({
      ...prev,
      knowledgeLibraryOptions: {
        detailLevel,
        sources: prev.knowledgeLibraryOptions?.sources ?? [
          'science',
          'youtube',
          'reddit',
          'stackexchange',
          'manual',
        ],
        domains: prev.knowledgeLibraryOptions?.domains ?? ['sport', 'health'],
      },
    }));
  }

  function handleToggleKnowledgeSource(src: GeminiExportKnowledgeSource) {
    updateConfig((prev) => {
      const current = prev.knowledgeLibraryOptions?.sources ?? [
        'science',
        'youtube',
        'reddit',
        'stackexchange',
        'manual',
      ];
      const exists = current.includes(src);
      const nextSources = exists
        ? current.filter((s) => s !== src)
        : [...current, src];
      return {
        ...prev,
        knowledgeLibraryOptions: {
          detailLevel: prev.knowledgeLibraryOptions?.detailLevel ?? 'compact_index',
          sources: nextSources.length > 0 ? nextSources : [src],
          domains: prev.knowledgeLibraryOptions?.domains ?? ['sport', 'health'],
        },
      };
    });
  }

  function handleToggleKnowledgeDomain(domain: 'sport' | 'health') {
    updateConfig((prev) => {
      const current = prev.knowledgeLibraryOptions?.domains ?? ['sport', 'health'];
      const exists = current.includes(domain);
      const nextDomains = exists
        ? current.filter((d) => d !== domain)
        : [...current, domain];
      return {
        ...prev,
        knowledgeLibraryOptions: {
          detailLevel: prev.knowledgeLibraryOptions?.detailLevel ?? 'compact_index',
          sources: prev.knowledgeLibraryOptions?.sources ?? [
            'science',
            'youtube',
            'reddit',
            'stackexchange',
            'manual',
          ],
          domains: nextDomains.length > 0 ? nextDomains : [domain],
        },
      };
    });
  }

  function handleChatScopeChange(scope: GeminiExportChatHistoryScope) {
    updateConfig((prev) => ({ ...prev, chatHistoryScope: scope }));
  }

  function handleDownload() {
    if (!exportPayload || !hasAnyContent) return;
    triggerCustomGeminiDownload(exportPayload);
    setDownloadFeedback(`Изтеглен: ${exportPayload.filename}`);
    window.setTimeout(() => setDownloadFeedback(null), 3200);
  }

  async function handleCopy() {
    if (!exportPayload || !hasAnyContent) return;
    try {
      await navigator.clipboard.writeText(exportPayload.content);
      setCopiedFeedback('copied');
      window.setTimeout(() => setCopiedFeedback('idle'), 2400);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = exportPayload.content;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopiedFeedback('copied');
        window.setTimeout(() => setCopiedFeedback('idle'), 2400);
      } catch {
        setCopiedFeedback('error');
        window.setTimeout(() => setCopiedFeedback('idle'), 2400);
      }
    }
  }

  if (!diaryState || !exportPayload) {
    return null;
  }

  const { stats } = exportPayload;
  const previewTruncated =
    exportPayload.content.length > PREVIEW_CHAR_LIMIT && !showFullPreview;
  const previewText = previewTruncated
    ? `${exportPayload.content.slice(0, PREVIEW_CHAR_LIMIT)}\n\n... [показани са първите ${PREVIEW_CHAR_LIMIT.toLocaleString('bg-BG')} от ${exportPayload.content.length.toLocaleString('bg-BG')} знака]`
    : exportPayload.content;

  const progressBarTone =
    stats.warningLevel === 'very_large'
      ? 'bg-rose-500'
      : stats.warningLevel === 'large'
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  const brainDomains = config.brainRulesFilter?.domains ?? ['sport', 'health'];
  const brainVerifiedOnly = Boolean(config.brainRulesFilter?.verifiedOnly);
  const kbDetail = config.knowledgeLibraryOptions?.detailLevel ?? 'compact_index';
  const kbSources = config.knowledgeLibraryOptions?.sources ?? [
    'science',
    'youtube',
    'reddit',
    'stackexchange',
    'manual',
  ];
  const kbDomains = config.knowledgeLibraryOptions?.domains ?? ['sport', 'health'];
  const chatScope = config.chatHistoryScope ?? 'all_chats';

  return (
    <section
      data-module-id="gemini-file-export"
      data-testid="gemini-custom-exporter"
      className="scroll-mt-36 rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6 shadow-[0_12px_36px_rgba(0,0,0,0.32)]"
    >
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between border-b border-white/10 pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 shrink-0 text-[var(--accent)]" />
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-50">
              Персонализиран конструктор за файл за Gemini
            </h2>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-400 max-w-2xl">
            Свободен избор с тикчета какво точно да влезе във файла, за кой период и в какъв формат — готов за директен ъплоуд в Gemini.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-300/90 shrink-0 pt-0.5">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>0 API ключове · 0 Base64 · само Фитнес &amp; Здраве</span>
        </div>
      </div>

      {/* Live File Size & Token Counter Strip */}
      <div
        data-testid="gemini-live-stats"
        className="mt-4 rounded-xl border border-white/10 bg-[#131926] p-3.5 sm:p-4"
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Размер на файла
            </div>
            <div
              data-testid="gemini-stat-size"
              className="mt-0.5 text-lg sm:text-xl font-semibold text-slate-50 tabular-nums"
            >
              {stats.sizeLabel}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Оценка токени
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span
                data-testid="gemini-stat-tokens"
                className="text-lg sm:text-xl font-semibold text-slate-50 tabular-nums"
              >
                ~{stats.approxTokens.toLocaleString('bg-BG')}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                ({stats.contextWindowPct}% от 1M)
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Избрани категории
            </div>
            <div
              data-testid="gemini-stat-sections"
              className="mt-0.5 text-lg sm:text-xl font-semibold text-slate-50 tabular-nums"
            >
              {stats.enabledSectionsCount}
              <span className="text-sm font-normal text-slate-400">
                {' '}
                / {stats.totalSectionsCount}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Активен период
            </div>
            <div
              data-testid="gemini-stat-scope"
              className="mt-0.5 text-xs sm:text-sm font-medium text-slate-200 leading-snug"
            >
              {stats.scopeLabelBg}
            </div>
          </div>
        </div>

        {/* Context Window Utilization Bar */}
        <div className="mt-3">
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${progressBarTone}`}
              style={{
                width: `${Math.min(100, Math.max(stats.approxTokens > 0 ? 1.5 : 0, stats.contextWindowPct))}%`,
              }}
            />
          </div>
        </div>

        {stats.warningMessageBg && (
          <div
            role="status"
            className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
              stats.warningLevel === 'very_large'
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                : 'border-amber-400/35 bg-amber-400/10 text-amber-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{stats.warningMessageBg}</span>
          </div>
        )}
      </div>

      {/* Step 1 & Step 2 Grid: Scope + Format/Structure */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Time Scope */}
        <div className="rounded-xl border border-white/10 bg-[#131926]/80 p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            1. Времеви обхват
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-lg bg-[#0B0F19] p-1 border border-white/10">
            {(
              [
                { id: 'last_n_days', label: 'Последните N дни' },
                { id: 'custom_range', label: 'Произволен период' },
                { id: 'all', label: 'Цялата база' },
              ] as const
            ).map((opt) => {
              const active = config.scopeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`scope-mode-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => handleScopeModeChange(opt.id)}
                  className={`rounded-md px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {config.scopeMode === 'last_n_days' && (
            <div className="mt-3 space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {GEMINI_QUICK_DAY_OPTIONS.map((days) => {
                  const active = config.lastNDays === days;
                  return (
                    <button
                      key={days}
                      type="button"
                      data-testid={`quick-days-${days}`}
                      aria-pressed={active}
                      onClick={() => handleQuickDaysClick(days)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                          : 'border-white/10 bg-[#0B0F19] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {days === 1 ? '1 ден' : `${days} дни`}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2.5">
                <label
                  htmlFor="gemini-custom-days-input"
                  className="text-xs text-slate-400 shrink-0"
                >
                  Произволен брой дни:
                </label>
                <input
                  id="gemini-custom-days-input"
                  data-testid="custom-days-input"
                  type="number"
                  min={1}
                  max={3650}
                  step={1}
                  value={customDaysInput}
                  onChange={(e) => handleCustomDaysChange(e.target.value)}
                  onBlur={handleCustomDaysBlur}
                  className="w-24 rounded-lg border border-white/15 bg-[#0B0F19] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
                <span className="text-[11px] text-slate-500">дни назад</span>
              </div>
            </div>
          )}

          {config.scopeMode === 'custom_range' && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-[11px] text-slate-400 mb-1">От дата</span>
                <input
                  data-testid="custom-start-date"
                  type="date"
                  value={config.customStartDate ?? ''}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      scopeMode: 'custom_range',
                      customStartDate: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B0F19] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-slate-400 mb-1">До дата</span>
                <input
                  data-testid="custom-end-date"
                  type="date"
                  value={config.customEndDate ?? ''}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      scopeMode: 'custom_range',
                      customEndDate: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B0F19] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
              </label>
            </div>
          )}

          {config.scopeMode === 'all' && (
            <p className="mt-3 text-xs text-slate-400 leading-relaxed">
              Експортира всички налични дневни логове, тренировки, боледувания и бележки от самото начало на базата до днес.
            </p>
          )}
        </div>

        {/* 2. Format & Structure */}
        <div className="rounded-xl border border-white/10 bg-[#131926]/80 p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            2. Формат и структура
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-lg bg-[#0B0F19] p-1 border border-white/10">
            {(
              [
                { id: 'md', label: 'Markdown (.md)', icon: FileCode2 },
                { id: 'txt', label: 'Текст (.txt)', icon: FileText },
                { id: 'json', label: 'JSON (.json)', icon: FileJson },
              ] as const
            ).map((fmt) => {
              const Icon = fmt.icon;
              const active = config.fileFormat === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  data-testid={`format-${fmt.id}`}
                  aria-pressed={active}
                  onClick={() => handleFormatChange(fmt.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{fmt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 space-y-2">
            <label className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0B0F19]/80 px-3 py-2 cursor-pointer hover:border-white/20 transition-colors">
              <input
                type="checkbox"
                data-testid="toggle-gemini-instructions"
                checked={config.includeGeminiInstructions}
                onChange={() =>
                  updateConfig((prev) => ({
                    ...prev,
                    includeGeminiInstructions: !prev.includeGeminiInstructions,
                  }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-[var(--accent)] cursor-pointer"
              />
              <span className="text-xs leading-snug">
                <span className="font-medium text-slate-100 block">
                  Включи <code className="text-[11px] text-sky-300">&lt;gemini_instructions&gt;</code> блок
                </span>
                <span className="text-slate-400">
                  Инструктира Gemini как да анализира данните научно на български език
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0B0F19]/80 px-3 py-2 cursor-pointer hover:border-white/20 transition-colors">
              <input
                type="checkbox"
                data-testid="toggle-executive-summary"
                checked={config.includeExecutiveSummary}
                onChange={() =>
                  updateConfig((prev) => ({
                    ...prev,
                    includeExecutiveSummary: !prev.includeExecutiveSummary,
                  }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-[var(--accent)] cursor-pointer"
              />
              <span className="text-xs leading-snug">
                <span className="font-medium text-slate-100 block">
                  Включи <code className="text-[11px] text-sky-300">&lt;executive_analytics&gt;</code> обобщение
                </span>
                <span className="text-slate-400">
                  Предварително сметнати 14д / 30д / общи средни, 14д Vitals база и топ PRs
                </span>
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Step 3: Presets */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-y border-white/10 py-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
          Бързи шаблони:
        </span>
        {GEMINI_EXPORT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`preset-${preset.id}`}
            title={preset.descriptionBg}
            onClick={() => handleApplyPreset(preset.id)}
            className="rounded-lg border border-white/10 bg-[#131926] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[var(--accent)] hover:text-white transition-colors cursor-pointer"
          >
            {preset.labelBg}
          </button>
        ))}
      </div>

      {/* Step 4: 14 Category Checkboxes Grouped Clearly */}
      <div className="mt-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            3. Избери категории данни ({stats.enabledSectionsCount} от {stats.totalSectionsCount} активни)
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              data-testid="select-all-sections"
              onClick={() => handleSelectAllSections(true)}
              className="text-slate-300 hover:text-white underline-offset-2 hover:underline cursor-pointer"
            >
              Избери всички
            </button>
            <span className="text-slate-600">·</span>
            <button
              type="button"
              data-testid="clear-all-sections"
              onClick={() => handleSelectAllSections(false)}
              className="text-slate-300 hover:text-white underline-offset-2 hover:underline cursor-pointer"
            >
              Изчисти всички
            </button>
            <span className="text-slate-600">·</span>
            <button
              type="button"
              data-testid="reset-default-config"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>По подразбиране</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {groupedSections.map(({ groupBg, items }) => {
            const groupKeys = items.map((i) => i.key);
            const allGroupOn = groupKeys.every((k) => config.sections[k]);
            return (
              <div
                key={groupBg}
                className="rounded-xl border border-white/10 bg-[#131926]/65 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-white/5">
                  <h3 className="text-xs font-semibold text-slate-200">{groupBg}</h3>
                  <button
                    type="button"
                    onClick={() => handleToggleGroup(groupKeys, !allGroupOn)}
                    className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {allGroupOn ? 'Изключи групата' : 'Включи групата'}
                  </button>
                </div>

                <div className="space-y-2">
                  {items.map((meta) => {
                    const checked = config.sections[meta.key];
                    const st = stats.sectionStats[meta.key];
                    return (
                      <div
                        key={meta.key}
                        className={`rounded-lg border transition-colors ${
                          checked
                            ? 'border-[var(--accent)]/40 bg-[#0D1320]'
                            : 'border-white/5 bg-[#0B0F19]/60 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 px-3 py-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            data-testid={`section-checkbox-${meta.key}`}
                            checked={checked}
                            onChange={() => handleToggleSection(meta.key)}
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-600 accent-[var(--accent)] cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs font-medium text-slate-100 leading-snug">
                                {meta.labelBg}
                              </span>
                              <span
                                className={`text-[11px] tabular-nums shrink-0 ${
                                  st.itemCount > 0 ? 'text-emerald-300/90' : 'text-slate-500'
                                }`}
                              >
                                {formatRecordCountBg(st.itemCount)}
                                {checked && st.approxTokens > 0
                                  ? ` · ~${st.approxTokens.toLocaleString('bg-BG')} т.`
                                  : ''}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-400 leading-snug">
                              {meta.shortDescBg}
                            </p>
                          </div>
                        </label>

                        {/* Sub-filter: personalBrainRules */}
                        {checked && meta.key === 'personalBrainRules' && (
                          <div
                            data-testid="subfilter-personalBrainRules"
                            className="border-t border-white/10 bg-[#090D16] px-3 py-2.5 space-y-2 rounded-b-lg"
                          >
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                              <Filter className="w-3 h-3 text-[var(--accent)]" />
                              <span>Филтър за лични правила</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                              <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  data-testid="brain-domain-sport"
                                  checked={brainDomains.includes('sport')}
                                  onChange={() => handleToggleBrainDomain('sport')}
                                  className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                                />
                                <span>Спорт</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  data-testid="brain-domain-health"
                                  checked={brainDomains.includes('health')}
                                  onChange={() => handleToggleBrainDomain('health')}
                                  className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                                />
                                <span>Здраве</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  data-testid="brain-verified-only"
                                  checked={brainVerifiedOnly}
                                  onChange={handleToggleBrainVerifiedOnly}
                                  className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                                />
                                <span>Само потвърдени правила</span>
                              </label>
                            </div>
                          </div>
                        )}

                        {/* Sub-filter: webKnowledgeLibrary */}
                        {checked && meta.key === 'webKnowledgeLibrary' && (
                          <div
                            data-testid="subfilter-webKnowledgeLibrary"
                            className="border-t border-white/10 bg-[#090D16] px-3 py-2.5 space-y-2.5 rounded-b-lg"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                                <Filter className="w-3 h-3 text-[var(--accent)]" />
                                <span>Филтър за Web &amp; научна библиотека</span>
                              </div>
                              {knowledgeLoading && (
                                <span className="text-[11px] text-slate-400">
                                  Зареждане от IndexedDB…
                                </span>
                              )}
                            </div>

                            {/* Detail Level */}
                            <div>
                              <div className="text-[11px] text-slate-400 mb-1">
                                Ниво на детайлност:
                              </div>
                              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0F141F] p-1 border border-white/10">
                                {KNOWLEDGE_DETAIL_OPTIONS.map((opt) => {
                                  const active = kbDetail === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      data-testid={`kb-detail-${opt.id}`}
                                      aria-pressed={active}
                                      title={opt.hintBg}
                                      onClick={() => handleKnowledgeDetailChange(opt.id)}
                                      className={`rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                        active
                                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                                      }`}
                                    >
                                      {opt.labelBg}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Sources */}
                            <div>
                              <div className="text-[11px] text-slate-400 mb-1">
                                Източници:
                              </div>
                              <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs">
                                {KNOWLEDGE_SOURCE_OPTIONS.map((src) => (
                                  <label
                                    key={src.id}
                                    className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      data-testid={`kb-source-${src.id}`}
                                      checked={kbSources.includes(src.id)}
                                      onChange={() => handleToggleKnowledgeSource(src.id)}
                                      className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                                    />
                                    <span>{src.labelBg}</span>
                                  </label>
                                ))}
                              </div>
                            </div>

                            {/* Domains */}
                            <div className="flex items-center gap-4 text-xs pt-0.5">
                              <span className="text-[11px] text-slate-400">Области:</span>
                              <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  data-testid="kb-domain-sport"
                                  checked={kbDomains.includes('sport')}
                                  onChange={() => handleToggleKnowledgeDomain('sport')}
                                  className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                                />
                                <span>Спорт</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  data-testid="kb-domain-health"
                                  checked={kbDomains.includes('health')}
                                  onChange={() => handleToggleKnowledgeDomain('health')}
                                  className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                                />
                                <span>Здраве</span>
                              </label>
                            </div>
                          </div>
                        )}

                        {/* Sub-filter: aiChatHistory */}
                        {checked && meta.key === 'aiChatHistory' && (
                          <div
                            data-testid="subfilter-aiChatHistory"
                            className="border-t border-white/10 bg-[#090D16] px-3 py-2.5 space-y-1.5 rounded-b-lg"
                          >
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                              <Filter className="w-3 h-3 text-[var(--accent)]" />
                              <span>Обхват на AI чатовете</span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#0F141F] p-1 border border-white/10 max-w-xs">
                              {(
                                [
                                  { id: 'vitals_only', label: 'Само Vitals чатове' },
                                  { id: 'all_chats', label: 'Всички фитнес/здравни' },
                                ] as const
                              ).map((opt) => {
                                const active = chatScope === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    data-testid={`chat-scope-${opt.id}`}
                                    aria-pressed={active}
                                    onClick={() => handleChatScopeChange(opt.id)}
                                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Action Bar */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-white/10 pt-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-testid="gemini-download-btn"
            disabled={!hasAnyContent}
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Изтегли файл (.{config.fileFormat})</span>
          </button>

          <button
            type="button"
            data-testid="gemini-copy-btn"
            disabled={!hasAnyContent}
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#131926] px-3.5 py-2.5 text-sm font-medium text-slate-100 hover:border-white/30 hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {copiedFeedback === 'copied' ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-300">Копирано</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>
                  {copiedFeedback === 'error' ? 'Грешка при копиране' : 'Копирай текста'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="gemini-preview-toggle"
            aria-expanded={showPreview}
            onClick={() => setShowPreview((prev) => !prev)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-transparent px-3.5 py-2.5 text-sm font-medium text-slate-300 hover:border-white/25 hover:text-white transition-colors cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            <span>{showPreview ? 'Скрий прегледа' : 'Преглед на файла'}</span>
            {showPreview ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="text-xs text-slate-400 truncate max-w-full sm:max-w-xs">
          {downloadFeedback ? (
            <span className="text-emerald-300 font-medium">{downloadFeedback}</span>
          ) : !hasAnyContent ? (
            <span className="text-amber-300">Избери поне 1 категория за експорт</span>
          ) : (
            <span title={exportPayload.filename} className="font-mono text-[11px]">
              {exportPayload.filename}
            </span>
          )}
        </div>
      </div>

      {/* Expandable Live Preview */}
      {showPreview && (
        <div
          data-testid="gemini-preview-panel"
          className="mt-4 rounded-xl border border-white/10 bg-[#080B12] overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0D121D] px-3.5 py-2 text-[11px] text-slate-400">
            <span className="font-mono text-slate-200">{exportPayload.filename}</span>
            <span className="tabular-nums">
              {stats.sizeLabel} · ~{stats.approxTokens.toLocaleString('bg-BG')} токена ·{' '}
              {stats.charCount.toLocaleString('bg-BG')} знака
            </span>
          </div>
          <pre
            data-testid="gemini-preview-content"
            className="max-h-96 overflow-auto p-3.5 text-[11px] leading-relaxed font-mono text-slate-200 whitespace-pre-wrap break-words"
          >
            {previewText}
          </pre>
          {previewTruncated && (
            <div className="border-t border-white/10 bg-[#0D121D] px-3.5 py-2 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Показана е съкратена извадка за плавна работа на браузъра.
              </span>
              <button
                type="button"
                onClick={() => setShowFullPreview(true)}
                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                Покажи целия файл
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
