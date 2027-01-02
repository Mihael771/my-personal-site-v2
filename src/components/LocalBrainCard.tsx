import {
  Activity,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Gauge,
  Globe,
  HardDrive,
  Loader2,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Upload,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiModelSelection,
  ApiQuotaState,
  BrainRetentionSettings,
  BrainTelemetry,
  DailyBiometricLog,
  DiaryState,
  FitnessHealthDomain,
  HevyWorkout,
  LearningSessionProgress,
  LearningSourceId,
  LocalBrainDomain,
  LocalBrainRule,
  LocalBrainSource,
  SiteLimitsConfig,
  WebAutoLearnSettings,
  WebKnowledgeItem,
  WebKnowledgeSourceName,
} from '../types/fitness';
import { EXPERT_DOMAIN_META } from '../utils/expertDomains';
import {
  exportWebKnowledgeJson,
  extractLessonsFromPastedGeminiText,
  importWebKnowledgeJson,
  type DeepStudyProgress,
} from '../utils/freeWebResearcher';
import {
  CURATED_YOUTUBE_CHANNELS,
  DEFAULT_LEARNING_SOURCES,
  learnFromYouTubeUrl,
  researchMultiSourceFitnessHealth,
  runMultiSourceStudySession,
} from '../utils/youtubeLearner';
import {
  formatStudySessionReport,
  getCrawlCursorsSummary,
  loadCrawlCursors,
  resetCrawlCursors,
} from '../utils/crawlCursors';
import {
  BATCH_TARGET_PRESETS,
  formatDurationCompactBg,
  formatElapsedClock,
  formatEstimatedClockHm,
  LearningSessionPauseController,
  MAX_BATCH_TARGET,
  MIN_BATCH_TARGET,
  resolveBackgroundLearningConfig,
  sanitizeBatchTarget,
} from '../utils/learningSessionProgress';
import {
  deleteWebKnowledgeItem,
  moveWebKnowledgeToTrashVault,
  saveWebKnowledgeItems,
  togglePinWebKnowledgeItem,
  type WebKnowledgeStats,
} from '../utils/imageVault';
import {
  DEFAULT_BRAIN_TELEMETRY,
  DEFAULT_WEB_AUTO_LEARN_SETTINGS,
  discoverStatisticalRulesLocally,
  domainToCategory,
  extractLocalKeywords,
  resolveRuleDomain,
  upsertLocalBrainRuleUnlimited,
  type BotIqResult,
} from '../utils/localBrain';
import { formatMemoryMb } from '../utils/resourceGuard';
import {
  computeStorageDiagnostics,
  evaluatePruneCandidates,
  executeBrainPrune,
  formatBytesCompact,
  formatBytesMb,
  getDaysUntilNextPrune,
  measureJsonBytes,
  resolveBrainRetentionSettings,
  type StorageDiagnosticsReport,
} from '../utils/storageDiagnostics';

interface LocalBrainCardProps {
  rules: LocalBrainRule[];
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  webKnowledge: WebKnowledgeItem[];
  webKnowledgeStats: WebKnowledgeStats;
  brainTelemetry?: BrainTelemetry;
  botIq: BotIqResult;
  webAutoLearnSettings?: WebAutoLearnSettings;
  brainRetentionSettings?: BrainRetentionSettings;
  siteLimitsConfig?: SiteLimitsConfig;
  geminiApiKey?: string;
  aiModelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  diaryState?: DiaryState;
  actualStartupLoadMs?: number | null;
  onSaveRules: (nextRules: LocalBrainRule[]) => Promise<void> | void;
  onSaveBrainTelemetry: (next: BrainTelemetry) => Promise<void> | void;
  onSaveWebAutoLearnSettings: (next: WebAutoLearnSettings) => Promise<void> | void;
  onSaveBrainRetentionSettings?: (next: BrainRetentionSettings) => Promise<void> | void;
  onSaveApiQuotaState?: (next: ApiQuotaState) => Promise<void> | void;
  onRefreshWebKnowledge: () => Promise<void> | void;
  onOpenGeminiChatImport?: () => void;
  backgroundWebLearningEnabled?: boolean;
}

const DOMAIN_META: Record<LocalBrainDomain, { label: string; badgeClass: string }> = {
  sport: {
    label: 'Спорт',
    badgeClass: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
  },
  health: {
    label: 'Здраве',
    badgeClass: 'border-sky-400/35 bg-sky-500/15 text-sky-200',
  },
  sexology_love: {
    label: 'Сексология & Любов',
    badgeClass: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
  },
  style: {
    label: 'Стил',
    badgeClass: 'border-violet-400/35 bg-violet-500/15 text-violet-200',
  },
};

const SOURCE_LABELS: Record<LocalBrainSource, string> = {
  chat_local: 'От чат',
  chat_auto: 'Авто-чат',
  stats_auto: 'Статистика',
  feedback: 'Оценка 👍/👎',
  manual: 'Ръчно',
  gemini_mentor: 'Gemini Ментор',
};

const WEB_SOURCE_META: Record<
  WebKnowledgeSourceName,
  { label: string; badgeClass: string }
> = {
  OpenAlex: {
    label: 'OpenAlex',
    badgeClass: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200',
  },
  EuropePMC: {
    label: 'EuropePMC',
    badgeClass: 'border-teal-400/35 bg-teal-500/15 text-teal-200',
  },
  Wikipedia: {
    label: 'Wikipedia',
    badgeClass: 'border-slate-400/35 bg-slate-500/15 text-slate-200',
  },
  YouTube: {
    label: 'YouTube',
    badgeClass: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
  },
  Reddit: {
    label: 'Reddit',
    badgeClass: 'border-orange-400/40 bg-orange-500/15 text-orange-200',
  },
  StackExchange: {
    label: 'Stack Exchange',
    badgeClass: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
  },
  GeminiMentor: {
    label: 'Gemini Ментор',
    badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  },
};

const LEARNING_SOURCE_OPTIONS: Array<{
  id: LearningSourceId;
  label: string;
  hint: string;
}> = [
  { id: 'science', label: 'Научни бази', hint: 'OpenAlex · EuropePMC · Wiki' },
  { id: 'youtube', label: 'YouTube', hint: 'Фитнес & Здраве канали' },
  { id: 'reddit', label: 'Reddit', hint: 'r/Fitness · r/sleep · r/nutrition' },
  { id: 'stackexchange', label: 'Stack Exchange', hint: 'Fitness · MedSci · Biology' },
];

export function LocalBrainCard({
  rules,
  dailyLogs,
  hevyWorkouts,
  webKnowledge,
  webKnowledgeStats,
  brainTelemetry,
  botIq,
  webAutoLearnSettings,
  brainRetentionSettings,
  siteLimitsConfig,
  geminiApiKey,
  aiModelSelection,
  apiQuotaState,
  diaryState,
  actualStartupLoadMs,
  onSaveRules,
  onSaveBrainTelemetry,
  onSaveWebAutoLearnSettings,
  onSaveBrainRetentionSettings,
  onSaveApiQuotaState,
  onRefreshWebKnowledge,
  onOpenGeminiChatImport,
  backgroundWebLearningEnabled = true,
}: LocalBrainCardProps) {
  const settings = useMemo<WebAutoLearnSettings>(
    () => ({
      ...DEFAULT_WEB_AUTO_LEARN_SETTINGS,
      ...(webAutoLearnSettings ?? {}),
    }),
    [webAutoLearnSettings],
  );
  const enabledSources = useMemo<LearningSourceId[]>(() => {
    const raw = settings.enabledLearningSources;
    return Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_LEARNING_SOURCES;
  }, [settings.enabledLearningSources]);

  const telemetry = useMemo<BrainTelemetry>(
    () => ({
      ...DEFAULT_BRAIN_TELEMETRY,
      ...(brainTelemetry ?? {}),
    }),
    [brainTelemetry],
  );
  const retentionSettings = useMemo<BrainRetentionSettings>(
    () => resolveBrainRetentionSettings(brainRetentionSettings),
    [brainRetentionSettings],
  );

  const [activeTab, setActiveTab] = useState<'rules' | 'library' | 'diagnostics'>('rules');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Tab 1: Personal Rules state
  const [domainFilter, setDomainFilter] = useState<LocalBrainDomain | 'all'>('all');
  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleDomain, setNewRuleDomain] = useState<LocalBrainDomain>('sport');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editingDomain, setEditingDomain] = useState<LocalBrainDomain>('sport');

  const bgLearningConfig = useMemo(
    () => resolveBackgroundLearningConfig(settings.backgroundLearningConfig),
    [settings.backgroundLearningConfig],
  );

  // Tab 2: Fitness & Health Multi-Source Library state
  const [libSearch, setLibSearch] = useState('');
  const [libSourceFilter, setLibSourceFilter] = useState<WebKnowledgeSourceName | 'all'>('all');
  const [libDomainFilter, setLibDomainFilter] = useState<FitnessHealthDomain | 'all'>('all');
  const [deepStudyDomain, setDeepStudyDomain] = useState<FitnessHealthDomain | 'all'>('all');
  const [deepStudyCount, setDeepStudyCount] = useState<number>(bgLearningConfig.customBatchTarget);
  const [deepStudyCountInput, setDeepStudyCountInput] = useState<string>(
    String(bgLearningConfig.customBatchTarget),
  );
  const [itemsPerCycleInput, setItemsPerCycleInput] = useState<string>(
    String(bgLearningConfig.itemsPerCycle),
  );
  const [dailyMaxItemsInput, setDailyMaxItemsInput] = useState<string>(
    String(bgLearningConfig.dailyMaxItems),
  );
  const [isStudying, setIsStudying] = useState(false);
  const [deepProgress, setDeepProgress] = useState<DeepStudyProgress | null>(null);
  const [sessionProgress, setSessionProgress] = useState<LearningSessionProgress | null>(null);
  const [lastProgressReceivedMs, setLastProgressReceivedMs] = useState<number>(() => Date.now());
  const [liveClockMs, setLiveClockMs] = useState<number>(() => Date.now());
  const deepStudyAbortRef = useRef<AbortController | null>(null);
  const pauseControllerRef = useRef<LearningSessionPauseController | null>(null);
  const [cursorSummary, setCursorSummary] = useState(() =>
    getCrawlCursorsSummary(loadCrawlCursors(webAutoLearnSettings?.crawlCursors)),
  );
  const [customTopicInput, setCustomTopicInput] = useState('');
  const [pasteGeminiText, setPasteGeminiText] = useState('');
  const [pasteGeminiDomain, setPasteGeminiDomain] = useState<FitnessHealthDomain>('health');
  const importFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDeepStudyCount(bgLearningConfig.customBatchTarget);
    setDeepStudyCountInput(String(bgLearningConfig.customBatchTarget));
    setItemsPerCycleInput(String(bgLearningConfig.itemsPerCycle));
    setDailyMaxItemsInput(String(bgLearningConfig.dailyMaxItems));
  }, [
    bgLearningConfig.customBatchTarget,
    bgLearningConfig.itemsPerCycle,
    bgLearningConfig.dailyMaxItems,
  ]);

  useEffect(() => {
    setCursorSummary(getCrawlCursorsSummary(loadCrawlCursors(settings.crawlCursors)));
  }, [settings.crawlCursors]);

  // Smooth 1s live timer while actively running (freezes automatically when paused)
  useEffect(() => {
    if (!isStudying || sessionProgress?.status !== 'running') return;
    setLiveClockMs(Date.now());
    const id = window.setInterval(() => {
      setLiveClockMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [isStudying, sessionProgress?.status]);

  useEffect(() => {
    return () => {
      deepStudyAbortRef.current?.abort();
      deepStudyAbortRef.current = null;
      pauseControllerRef.current = null;
    };
  }, []);

  // YouTube URL learner state
  const [ytUrlInput, setYtUrlInput] = useState('');
  const [ytDomain, setYtDomain] = useState<FitnessHealthDomain>('sport');
  const [ytNotesInput, setYtNotesInput] = useState('');
  const [ytUseGemini, setYtUseGemini] = useState(false);
  const [ytLoading, setYtLoading] = useState(false);

  // Tab 3: Storage Diagnostics & 30-Day Pruning state
  const [diagnostics, setDiagnostics] = useState<StorageDiagnosticsReport | null>(null);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [showPrunePreview, setShowPrunePreview] = useState(false);
  const [isPruning, setIsPruning] = useState(false);

  const effectiveDbForSize = useMemo<Partial<DiaryState>>(
    () =>
      diaryState ?? {
        dailyLogs,
        hevyWorkouts,
        localBrainRules: rules,
        brainTelemetry: telemetry,
        webAutoLearnSettings: settings,
        brainRetentionSettings: retentionSettings,
      },
    [diaryState, dailyLogs, hevyWorkouts, rules, telemetry, settings, retentionSettings],
  );

  const refreshDiagnostics = useCallback(async () => {
    setDiagnosticsLoading(true);
    try {
      const report = await computeStorageDiagnostics(effectiveDbForSize, {
        actualStartupLoadMs,
      });
      setDiagnostics(report);
    } finally {
      setDiagnosticsLoading(false);
    }
  }, [effectiveDbForSize, actualStartupLoadMs]);

  useEffect(() => {
    if (activeTab === 'diagnostics') {
      void refreshDiagnostics();
    }
  }, [activeTab, webKnowledge.length, rules.length, refreshDiagnostics]);

  const pruneEvaluation = useMemo(
    () => evaluatePruneCandidates(webKnowledge, retentionSettings),
    [webKnowledge, retentionSettings],
  );
  const daysUntilNextPrune = useMemo(
    () => getDaysUntilNextPrune(retentionSettings),
    [retentionSettings],
  );

  const filteredRules = useMemo(() => {
    const list =
      domainFilter === 'all'
        ? rules
        : rules.filter((r) => resolveRuleDomain(r) === domainFilter);
    return [...list].sort(
      (a, b) =>
        Number(Boolean(b.verified)) - Number(Boolean(a.verified)) ||
        b.weight - a.weight ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [rules, domainFilter]);

  const filteredLibrary = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return webKnowledge.filter((item) => {
      if (libSourceFilter !== 'all' && item.sourceName !== libSourceFilter) return false;
      if (libDomainFilter !== 'all' && item.domain !== libDomainFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
      );
    });
  }, [webKnowledge, libSearch, libSourceFilter, libDomainFilter]);

  const iqColorClass =
    botIq.totalIq >= 160
      ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
      : botIq.totalIq >= 145
        ? 'border-fuchsia-400/45 bg-fuchsia-500/15 text-fuchsia-200'
        : botIq.totalIq >= 130
          ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
          : botIq.totalIq >= 115
            ? 'border-sky-400/45 bg-sky-500/15 text-sky-200'
            : 'border-slate-500/40 bg-slate-800/70 text-slate-200';

  const iqHistory = telemetry.iqHistory ?? [];

  // Handlers — Personal Rules
  async function handleRunStatisticalDiscovery() {
    const result = discoverStatisticalRulesLocally(dailyLogs, hevyWorkouts, rules);
    if (result.discoveredCount > 0) {
      await onSaveRules(result.nextRules);
    }
    setStatusMessage(result.summary);
  }

  async function handleAddRule() {
    const clean = newRuleText.trim();
    if (clean.length < 4) return;
    const res = upsertLocalBrainRuleUnlimited(rules, {
      text: clean,
      keywords: extractLocalKeywords(clean),
      domain: newRuleDomain,
      category: domainToCategory(newRuleDomain),
      weight: 6,
      hits: 1,
      verified: true,
      source: 'manual',
    });
    await onSaveRules(res.nextRules);
    setNewRuleText('');
    setStatusMessage(
      res.merged
        ? 'Почти идентично правило беше обединено и подсилено.'
        : 'Новото лично правило е запазено и потвърдено (без лимит).',
    );
  }

  async function handleToggleVerified(ruleId: string) {
    const next = rules.map((r) =>
      r.id === ruleId
        ? { ...r, verified: !r.verified, updatedAt: new Date().toISOString() }
        : r,
    );
    await onSaveRules(next);
  }

  async function handleAdjustWeight(ruleId: string, delta: number) {
    const next = rules.map((r) => {
      if (r.id !== ruleId) return r;
      const w = Math.round(Math.max(1, Math.min(50, r.weight + delta)) * 10) / 10;
      return { ...r, weight: w, updatedAt: new Date().toISOString() };
    });
    await onSaveRules(next);
  }

  async function handleSaveEdit() {
    if (!editingRuleId) return;
    const clean = editingText.trim();
    if (clean.length < 4) return;
    const next = rules.map((r) =>
      r.id === editingRuleId
        ? {
            ...r,
            text: clean,
            domain: editingDomain,
            category: domainToCategory(editingDomain),
            keywords: extractLocalKeywords(clean),
            updatedAt: new Date().toISOString(),
          }
        : r,
    );
    await onSaveRules(next);
    setEditingRuleId(null);
    setEditingText('');
    setStatusMessage('Правилото е обновено.');
  }

  async function handleDeleteRule(ruleId: string) {
    await onSaveRules(rules.filter((r) => r.id !== ruleId));
  }

  // Handlers — Multi-Source Fitness & Health Library (YouTube, Reddit, Stack Exchange, Science)
  async function handleToggleLearningSource(sourceId: LearningSourceId) {
    const exists = enabledSources.includes(sourceId);
    const next = exists
      ? enabledSources.filter((s) => s !== sourceId)
      : [...enabledSources, sourceId];
    if (next.length === 0) {
      setStatusMessage('Остави поне 1 активен източник за самообучение.');
      return;
    }
    await onSaveWebAutoLearnSettings({
      ...settings,
      enabledLearningSources: next,
    });
  }

  async function handleSaveBatchTarget(nextTarget: number) {
    const clean = sanitizeBatchTarget(nextTarget, deepStudyCount);
    setDeepStudyCount(clean);
    setDeepStudyCountInput(String(clean));
    if (clean !== bgLearningConfig.customBatchTarget) {
      await onSaveWebAutoLearnSettings({
        ...settings,
        backgroundLearningConfig: {
          ...bgLearningConfig,
          customBatchTarget: clean,
        },
      });
    }
  }

  async function handleSaveQuietBgLimits(partial: {
    itemsPerCycle?: number;
    dailyMaxItems?: number;
  }) {
    const nextConfig = {
      ...bgLearningConfig,
      ...(partial.itemsPerCycle !== undefined
        ? { itemsPerCycle: sanitizeBatchTarget(partial.itemsPerCycle, bgLearningConfig.itemsPerCycle) }
        : {}),
      ...(partial.dailyMaxItems !== undefined
        ? { dailyMaxItems: sanitizeBatchTarget(partial.dailyMaxItems, bgLearningConfig.dailyMaxItems) }
        : {}),
    };
    setItemsPerCycleInput(String(nextConfig.itemsPerCycle));
    setDailyMaxItemsInput(String(nextConfig.dailyMaxItems));
    await onSaveWebAutoLearnSettings({
      ...settings,
      backgroundLearningConfig: nextConfig,
    });
  }

  async function handleDailyAutonomousStudy() {
    if (isStudying) return;
    const controller = new AbortController();
    const pauseCtrl = new LearningSessionPauseController();
    deepStudyAbortRef.current = controller;
    pauseControllerRef.current = pauseCtrl;
    setIsStudying(true);
    setDeepProgress(null);
    setSessionProgress(null);
    setStatusMessage(
      'Търсене за Фитнес & Здраве в активните източници (Научни бази, YouTube, Reddit, Stack Exchange • Безплатно (0 API))...',
    );
    try {
      const activeCursors = loadCrawlCursors(settings.crawlCursors);
      const res = await runMultiSourceStudySession({
        domain: 'all',
        targetCount: 8,
        sources: enabledSources,
        customTopics: settings.customTopics,
        limits: siteLimitsConfig,
        databaseJsonBytes: measureJsonBytes(effectiveDbForSize),
        cursors: activeCursors,
        pauseController: pauseCtrl,
        onSessionProgress: (prog) => {
          setSessionProgress(prog);
          setLastProgressReceivedMs(Date.now());
        },
        signal: controller.signal,
      });
      await onRefreshWebKnowledge();
      const updatedCursors = loadCrawlCursors();
      setCursorSummary(getCrawlCursorsSummary(updatedCursors));
      await onSaveWebAutoLearnSettings({
        ...settings,
        lastAutoSyncDate: new Date().toISOString().slice(0, 10),
        ...(Object.keys(updatedCursors).length > 0 ? { crawlCursors: updatedCursors } : {}),
      });
      setStatusMessage(
        formatStudySessionReport({
          ...res,
          sessionLabel: 'Самообучението',
        }),
      );
    } catch {
      setStatusMessage(
        '🌐 Източниците не отговориха (таймаут / временна мрежова грешка) • Безплатно (0 API)',
      );
    } finally {
      deepStudyAbortRef.current = null;
      pauseControllerRef.current = null;
      setSessionProgress(null);
      setIsStudying(false);
    }
  }

  async function handleDeepStudySession() {
    if (isStudying) return;
    const resolvedTarget = sanitizeBatchTarget(deepStudyCountInput, deepStudyCount);
    setDeepStudyCount(resolvedTarget);
    setDeepStudyCountInput(String(resolvedTarget));

    const controller = new AbortController();
    const pauseCtrl = new LearningSessionPauseController();
    deepStudyAbortRef.current = controller;
    pauseControllerRef.current = pauseCtrl;
    setIsStudying(true);
    setStatusMessage(null);
    const nowMs = Date.now();
    setLastProgressReceivedMs(nowMs);
    setLiveClockMs(nowMs);
    setSessionProgress({
      status: 'running',
      targetCount: resolvedTarget,
      addedCount: 0,
      duplicateCount: 0,
      failedCount: 0,
      startedAtMs: nowMs,
      activeElapsedMs: 0,
      emaMsPerAddedItem: null,
      etaRemainingMs: null,
      estimatedFinishTimestampMs: null,
      itemsPerMinute: 0,
      currentSourceLabel: 'Подготовка на безплатните източници…',
    });

    try {
      const activeCursors = loadCrawlCursors(settings.crawlCursors);
      const res = await runMultiSourceStudySession({
        domain: deepStudyDomain,
        targetCount: resolvedTarget,
        sources: enabledSources,
        customTopics: settings.customTopics,
        limits: siteLimitsConfig,
        databaseJsonBytes: measureJsonBytes(effectiveDbForSize),
        cursors: activeCursors,
        pauseController: pauseCtrl,
        onProgress: (prog) => setDeepProgress(prog),
        onSessionProgress: (prog) => {
          setSessionProgress(prog);
          setLastProgressReceivedMs(Date.now());
        },
        signal: controller.signal,
      });
      await onRefreshWebKnowledge();
      const updatedCursors = loadCrawlCursors();
      setCursorSummary(getCrawlCursorsSummary(updatedCursors));
      await onSaveWebAutoLearnSettings({
        ...settings,
        lastAutoSyncDate: new Date().toISOString().slice(0, 10),
        backgroundLearningConfig: {
          ...bgLearningConfig,
          customBatchTarget: resolvedTarget,
        },
        ...(Object.keys(updatedCursors).length > 0 ? { crawlCursors: updatedCursors } : {}),
      });
      setStatusMessage(
        formatStudySessionReport({
          ...res,
          sessionLabel: `Интензивната сесия (+${resolvedTarget})`,
        }),
      );
    } catch {
      setStatusMessage(
        '🌐 Източниците не отговориха (таймаут / липса на връзка) • Безплатно (0 API)',
      );
    } finally {
      deepStudyAbortRef.current = null;
      pauseControllerRef.current = null;
      setDeepProgress(null);
      setSessionProgress(null);
      setIsStudying(false);
    }
  }

  function handleTogglePauseDeepStudySession() {
    const ctrl = pauseControllerRef.current;
    if (!ctrl) return;
    if (ctrl.isPaused()) {
      ctrl.resume();
    } else {
      ctrl.pause();
    }
  }

  function handleStopDeepStudySession() {
    pauseControllerRef.current?.resume();
    deepStudyAbortRef.current?.abort();
  }

  async function handleResetCrawlCursors() {
    resetCrawlCursors();
    setCursorSummary({ trackedKeys: 0, maxPage: 1, totalAdvances: 0 });
    const nextSettings: WebAutoLearnSettings = { ...settings };
    delete nextSettings.crawlCursors;
    await onSaveWebAutoLearnSettings(nextSettings);
    setStatusMessage(
      '🔄 Курсорите за търсене са нулирани (всички теми започват отново от стр. 1) • Безплатно (0 API)',
    );
  }

  async function handleAddCustomTopic(alsoResearchNow = false) {
    const clean = customTopicInput.trim();
    if (clean.length < 3) return;
    const existingTopics = settings.customTopics ?? [];
    const nextTopics = Array.from(new Set([clean, ...existingTopics])).slice(0, 40);
    await onSaveWebAutoLearnSettings({
      ...settings,
      customTopics: nextTopics,
    });
    setCustomTopicInput('');

    if (alsoResearchNow) {
      setIsStudying(true);
      try {
        const targetDom: FitnessHealthDomain =
          deepStudyDomain === 'sport' ? 'sport' : 'health';
        const res = await researchMultiSourceFitnessHealth({
          query: clean,
          domain: targetDom,
          sources: enabledSources,
          limits: siteLimitsConfig,
          databaseJsonBytes: measureJsonBytes(effectiveDbForSize),
        });
        await onRefreshWebKnowledge();
        if (res.skippedReason) {
          setStatusMessage(`🛡️ ${res.skippedReason}`);
        } else {
          setStatusMessage(
            `Проучена тема „${clean}“ (${res.enQuery}): +${res.addedCount} нови знания от активните източници.`,
          );
        }
      } finally {
        setIsStudying(false);
      }
    }
  }

  async function handleLearnYouTubeVideo() {
    if (ytLoading || !ytUrlInput.trim()) return;
    setYtLoading(true);
    setStatusMessage(null);
    try {
      const res = await learnFromYouTubeUrl({
        url: ytUrlInput,
        domain: ytDomain,
        manualNotes: ytNotesInput,
        useGeminiSummary: ytUseGemini && Boolean(geminiApiKey?.trim()),
        geminiApiKey,
        modelSelection: aiModelSelection,
        apiQuotaState,
        onQuotaStateChange: (next) => {
          void onSaveApiQuotaState?.(next);
        },
        limits: siteLimitsConfig,
        databaseJsonBytes: measureJsonBytes(effectiveDbForSize),
      });
      await onRefreshWebKnowledge();
      setStatusMessage(res.message);
      if (res.ok) {
        setYtUrlInput('');
        setYtNotesInput('');
      }
    } finally {
      setYtLoading(false);
    }
  }

  async function handleRemoveCustomTopic(topic: string) {
    const nextTopics = (settings.customTopics ?? []).filter((t) => t !== topic);
    await onSaveWebAutoLearnSettings({
      ...settings,
      customTopics: nextTopics,
    });
  }

  async function handleIngestPastedGeminiAnswer() {
    const clean = pasteGeminiText.trim();
    if (clean.length < 20) {
      setStatusMessage('Постави поне 1–2 изречения от отговора на Gemini Pro.');
      return;
    }
    const lessons = extractLessonsFromPastedGeminiText(clean, pasteGeminiDomain);
    if (lessons.length === 0) return;
    const saved = await saveWebKnowledgeItems(lessons);
    await onRefreshWebKnowledge();
    await onSaveBrainTelemetry({
      ...telemetry,
      geminiConsultationsCount: telemetry.geminiConsultationsCount + 1,
    });
    setPasteGeminiText('');
    setStatusMessage(
      `Ботът усвои ${saved.added.length} нови урока от Gemini Pro (общо ${saved.totalCount} знания). Bot IQ е обновен!`,
    );
  }

  async function handleExportLibrary() {
    const json = await exportWebKnowledgeJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `site-brain-knowledge-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage(`Експортирани ${webKnowledge.length} научни записа в JSON.`);
  }

  async function handleImportLibrary(file: File) {
    const res = await importWebKnowledgeJson(file);
    await onRefreshWebKnowledge();
    if (res.error) {
      setStatusMessage(res.error);
    } else {
      setStatusMessage(
        `Импортирани +${res.addedCount} нови научни записа (общо ${res.totalCount} в IndexedDB).`,
      );
    }
  }

  async function handleDeleteStudy(id: string) {
    const target = webKnowledge.find((item) => item.id === id);
    if (target) {
      await moveWebKnowledgeToTrashVault([target], 'manual');
      setStatusMessage(
        `Преместено в Кошчето: „${target.title.slice(0, 60)}“ (IndexedDB). Можеш да го възстановиш.`,
      );
    } else {
      await deleteWebKnowledgeItem(id);
    }
    await onRefreshWebKnowledge();
  }

  async function handleTogglePinStudy(id: string) {
    const updated = await togglePinWebKnowledgeItem(id);
    await onRefreshWebKnowledge();
    if (updated) {
      setStatusMessage(
        updated.pinned
          ? `📌 Темата „${updated.title.slice(0, 60)}“ е закачена и защитена от автоматично почистване.`
          : `Темата „${updated.title.slice(0, 60)}“ е откачена.`,
      );
    }
  }

  async function handleUpdateRetentionSettings(patch: Partial<BrainRetentionSettings>) {
    if (!onSaveBrainRetentionSettings) return;
    await onSaveBrainRetentionSettings({
      ...retentionSettings,
      ...patch,
    });
  }

  async function handleRunPruneNow() {
    if (isPruning) return;
    setIsPruning(true);
    try {
      const res = await executeBrainPrune(webKnowledge, retentionSettings);
      await onRefreshWebKnowledge();
      if (onSaveBrainRetentionSettings) {
        await onSaveBrainRetentionSettings(res.nextSettings);
      }
      await refreshDiagnostics();
      if (res.removedCount > 0) {
        setStatusMessage(
          `Почистването завърши: изтрити ${res.removedCount} неизползвани теми, освободени ${formatBytesCompact(res.freedBytes)} (~${res.savedLoadMs} ms по-бързо зареждане).`,
        );
      } else {
        setStatusMessage(
          pruneEvaluation.skipReason ?? 'Няма подходящи неизползвани теми за почистване в момента.',
        );
      }
    } finally {
      setIsPruning(false);
    }
  }

  return (
    <section
      data-module-id="local-self-learning-brain"
      className="rounded-3xl border border-white/10 bg-slate-900/75 p-5 shadow-xl"
    >
      {/* Header + Live Bot IQ */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
              <Brain className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-white">
              Самообучаващ се мозък — Фитнес &amp; Здраве (100% локално)
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Самообучение от YouTube, Reddit, Stack Exchange, OpenAlex, Europe PMC и Wikipedia — заключено строго в Фитнес &amp; Здраве, съхранявано само в IndexedDB (без Ollama).
          </p>
        </div>

        <div className={`rounded-2xl border px-4 py-2.5 text-right ${iqColorClass}`}>
          <div className="text-[11px] font-semibold uppercase tracking-wider opacity-80">
            Bot IQ · {botIq.tier}
          </div>
          <div className="text-2xl font-black leading-tight">{botIq.totalIq}</div>
          <div className="text-[10px] opacity-80">
            {rules.length} правила · {webKnowledgeStats.total} знания
          </div>
        </div>
      </div>

      {/* IQ Breakdown + 2 Fitness/Health Domain Progress Bars + History */}
      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Breakdown */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-200">
            <span>Разбивка на Bot IQ</span>
            <span className="text-[11px] text-slate-400">База {botIq.breakdown.base}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl border border-white/5 bg-slate-900/70 px-2.5 py-1.5">
              <div className="text-slate-400">Лична калибрация</div>
              <div className="font-bold text-emerald-300">+{botIq.breakdown.personalCalibration} / 22</div>
            </div>
            <div className="rounded-xl border border-white/5 bg-slate-900/70 px-2.5 py-1.5">
              <div className="text-slate-400">Научна дълбочина</div>
              <div className="font-bold text-sky-300">+{botIq.breakdown.scientificDepth} / 32</div>
            </div>
            <div className="rounded-xl border border-white/5 bg-slate-900/70 px-2.5 py-1.5">
              <div className="text-slate-400">Gemini Ментор</div>
              <div className="font-bold text-amber-300">+{botIq.breakdown.geminiMentorBoost} / 12</div>
            </div>
            <div className="rounded-xl border border-white/5 bg-slate-900/70 px-2.5 py-1.5">
              <div className="text-slate-400">Оценки (👍{telemetry.thumbsUp} / 👎{telemetry.thumbsDown})</div>
              <div className={`font-bold ${botIq.breakdown.feedbackAccuracy >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                {botIq.breakdown.feedbackAccuracy >= 0 ? '+' : ''}
                {botIq.breakdown.feedbackAccuracy} / 14
              </div>
            </div>
            <div className="col-span-2 flex items-center justify-between rounded-xl border border-white/5 bg-slate-900/70 px-2.5 py-1.5">
              <span className="text-slate-400">Визуален опит ({telemetry.visualAnalysesCount} снимки)</span>
              <span className="font-bold text-violet-300">+{botIq.breakdown.visualExperience} / 10</span>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-amber-200/90">
            💡 {botIq.nextMilestoneTip}
          </p>
        </div>

        {/* 2 Strict Fitness & Health Domain Progress Bars */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5 lg:col-span-4">
          <div className="mb-2.5 flex items-center justify-between text-xs font-semibold text-slate-200">
            <span>Покритие: Фитнес &amp; Здраве</span>
            <span className="text-[10px] text-slate-400">2 заключени сфери</span>
          </div>
          <div className="space-y-3.5">
            {(['sport', 'health'] as FitnessHealthDomain[]).map((dom) => {
              const count = botIq.domainCounts[dom];
              const pct = Math.min(100, Math.round((count / 25) * 100));
              const barColor = dom === 'sport' ? 'bg-emerald-400' : 'bg-sky-400';
              const label =
                dom === 'sport'
                  ? 'Фитнес, Сила, Хипертрофия & Хранене'
                  : 'Здраве, Vitals, Сън & Възстановяване';
              return (
                <div key={dom}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-200">{label}</span>
                    <span className="font-semibold text-slate-300">{count} знания</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                      style={{ width: `${Math.max(count > 0 ? 6 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            <p className="text-[10px] leading-snug text-slate-400">
              Обхватът на самообучението е заключен строго за спорт, хранене, биометрия, сън и здраве.
            </p>
          </div>
        </div>

        {/* IQ Growth History */}
        <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-300" />
              История на IQ
            </span>
            <span className="text-[10px] text-slate-400">{iqHistory.length} дни</span>
          </div>
          {iqHistory.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              Всеки ден се записва по 1 точка в database.json, за да следиш реалния растеж на бота.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex h-16 items-end gap-1 rounded-xl border border-white/5 bg-slate-900/70 p-2">
                {iqHistory.slice(-14).map((pt) => {
                  const hPct = Math.max(12, Math.min(100, ((pt.iq - 95) / 80) * 100));
                  return (
                    <div
                      key={pt.date}
                      title={`${pt.date}: IQ ${pt.iq}`}
                      className="flex-1 rounded-t bg-gradient-to-t from-sky-500/70 to-emerald-400/90 transition-all"
                      style={{ height: `${hPct}%` }}
                    />
                  );
                })}
              </div>
              <div className="max-h-20 space-y-1 overflow-y-auto pr-1 text-[10px] text-slate-300">
                {[...iqHistory]
                  .reverse()
                  .slice(0, 5)
                  .map((pt) => (
                    <div key={pt.date} className="flex items-center justify-between">
                      <span className="text-slate-400">{pt.date}</span>
                      <span className="font-semibold text-emerald-300">IQ {pt.iq}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Tabs */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'rules'
                ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
                : 'border-white/10 bg-slate-950/60 text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            <Brain className="h-3.5 w-3.5" />
            <span>Лични правила ({rules.length} · ∞)</span>
          </button>

          <button
            type="button"
            data-testid="brain-library-tab-btn"
            onClick={() => setActiveTab('library')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'library'
                ? 'border-sky-400/45 bg-sky-500/20 text-sky-100'
                : 'border-white/10 bg-slate-950/60 text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Библиотека знания ({webKnowledgeStats.total})</span>
          </button>

          <button
            type="button"
            data-testid="brain-diagnostics-tab-btn"
            onClick={() => setActiveTab('diagnostics')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'diagnostics'
                ? 'border-violet-400/45 bg-violet-500/20 text-violet-100'
                : 'border-white/10 bg-slate-950/60 text-slate-300 hover:bg-slate-800/70'
            }`}
          >
            <Gauge className="h-3.5 w-3.5" />
            <span>Размер, Скорост &amp; Почистване (30 дни)</span>
          </button>

          {onOpenGeminiChatImport && (
            <button
              type="button"
              data-testid="brain-open-gemini-import-btn"
              onClick={onOpenGeminiChatImport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:border-amber-300/60 hover:bg-amber-500/25 hover:text-white whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              <span>Импортирай чат от Gemini (.txt / текст)</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-slate-400">
          <span className="text-rose-300">YT: {webKnowledgeStats.bySource.YouTube ?? 0}</span>
          <span>·</span>
          <span className="text-orange-300">Reddit: {webKnowledgeStats.bySource.Reddit ?? 0}</span>
          <span>·</span>
          <span className="text-cyan-300">SE: {webKnowledgeStats.bySource.StackExchange ?? 0}</span>
          <span>·</span>
          <span>
            Наука:{' '}
            {webKnowledgeStats.bySource.OpenAlex +
              webKnowledgeStats.bySource.EuropePMC +
              webKnowledgeStats.bySource.Wikipedia}
          </span>
          <span>·</span>
          <span className="text-amber-300">
            Ментор: {webKnowledgeStats.bySource.GeminiMentor}
          </span>
        </div>
      </div>

      {statusMessage && (
        <div
          data-testid="brain-study-status-banner"
          className={`mt-3 rounded-xl border px-3 py-2 text-xs font-medium ${
            statusMessage.startsWith('✅')
              ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-100'
              : statusMessage.startsWith('⛔') || statusMessage.startsWith('🌐')
                ? 'border-rose-400/40 bg-rose-500/12 text-rose-100'
                : statusMessage.startsWith('⚠️')
                  ? 'border-amber-400/40 bg-amber-500/12 text-amber-100'
                  : 'border-sky-400/30 bg-sky-500/10 text-sky-100'
          }`}
        >
          {statusMessage}
        </div>
      )}

      {/* TAB 1: PERSONAL RULES (UNLIMITED) */}
      {activeTab === 'rules' && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDomainFilter('all')}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  domainFilter === 'all'
                    ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
                    : 'border-white/10 bg-slate-950/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                Всички ({rules.length})
              </button>
              {(['sport', 'health', 'style'] as LocalBrainDomain[]).map((dom) => {
                const count = rules.filter((r) => resolveRuleDomain(r) === dom).length;
                return (
                  <button
                    key={dom}
                    type="button"
                    onClick={() => setDomainFilter(dom)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      domainFilter === dom
                        ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
                        : 'border-white/10 bg-slate-950/60 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {DOMAIN_META[dom].label} ({count})
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void handleRunStatisticalDiscovery()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Открий закономерности от данните ми ({dailyLogs.length} д.)</span>
            </button>
          </div>

          {/* Add new personal rule */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <select
              value={newRuleDomain}
              onChange={(e) => setNewRuleDomain(e.target.value as LocalBrainDomain)}
              aria-label="Сфера на правилото"
              className="rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-white outline-none focus:border-emerald-400/50 sm:col-span-3"
            >
              <option value="sport">Спорт &amp; Фитнес</option>
              <option value="health">Здраве &amp; Vitals</option>
              <option value="style">Стил на отговори</option>
            </select>
            <input
              type="text"
              value={newRuleText}
              onChange={(e) => setNewRuleText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleAddRule();
                }
              }}
              placeholder="Добави лично правило (напр. „При мен работи клек с пауза 2 сек, без клишета“)..."
              className="rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400/50 sm:col-span-7"
            />
            <button
              type="button"
              onClick={() => void handleAddRule()}
              disabled={newRuleText.trim().length < 4}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/30 disabled:opacity-40 sm:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Запази</span>
            </button>
          </div>

          {/* Rules list */}
          {filteredRules.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-slate-950/40 px-4 py-6 text-center text-xs text-slate-400">
              Няма правила в тази сфера. Пиши в чата („Запомни...“, „При мен работи...“) или натисни „Открий закономерности от данните ми“.
            </div>
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {filteredRules.map((rule) => {
                const dom = resolveRuleDomain(rule);
                const isEditing = editingRuleId === rule.id;
                return (
                  <div
                    key={rule.id}
                    className="rounded-2xl border border-white/10 bg-slate-950/65 p-3"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={editingDomain}
                            onChange={(e) => setEditingDomain(e.target.value as LocalBrainDomain)}
                            className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          >
                            <option value="sport">Спорт &amp; Фитнес</option>
                            <option value="health">Здраве &amp; Vitals</option>
                            <option value="style">Стил</option>
                          </select>
                          <input
                            type="text"
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            className="flex-1 rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingRuleId(null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                          >
                            <X className="h-3 w-3" /> Отказ
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEdit()}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-100"
                          >
                            <Check className="h-3 w-3" /> Запази
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${DOMAIN_META[dom].badgeClass}`}
                            >
                              {DOMAIN_META[dom].label}
                            </span>
                            <span className="rounded-md border border-white/10 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300">
                              {SOURCE_LABELS[rule.source] ?? rule.source}
                            </span>
                            {rule.verified && (
                              <span className="inline-flex items-center gap-0.5 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                                <CheckCircle2 className="h-3 w-3" /> Потвърдено
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">
                              тежест {rule.weight} · {rule.hits}× ползвано
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-100">{rule.text}</p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleToggleVerified(rule.id)}
                            title={rule.verified ? 'Премахни потвърждение' : 'Потвърди правило'}
                            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                              rule.verified
                                ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                                : 'border-white/10 bg-slate-900 text-slate-400 hover:text-emerald-200'
                            }`}
                          >
                            ✓
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAdjustWeight(rule.id, -1)}
                            title="Намали тежест"
                            className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
                          >
                            −
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAdjustWeight(rule.id, 1)}
                            title="Увеличи тежест"
                            className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRuleId(rule.id);
                              setEditingText(rule.text);
                              setEditingDomain(dom);
                            }}
                            title="Редактирай"
                            className="rounded-lg border border-white/10 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteRule(rule.id)}
                            title="Изтрий"
                            className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/25"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: UNLIMITED SCIENTIFIC LIBRARY (БЕЗПЛАТНО 0 API + GEMINI MENTOR) */}
      {activeTab === 'library' && (
        <div className="mt-4 space-y-4">
          {/* Controls bar: Autonomous study + Intensive Session (+15) + Export/Import */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/60 p-3 lg:col-span-8">
              <button
                type="button"
                data-testid="brain-daily-study-btn"
                disabled={isStudying}
                onClick={() => void handleDailyAutonomousStudy()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/20 px-3 py-2 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-50"
              >
                {isStudying && !deepProgress ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Globe className="h-3.5 w-3.5" />
                )}
                <span>Самообучи се сега · Безплатно (0 API)</span>
              </button>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={deepStudyDomain}
                  onChange={(e) => setDeepStudyDomain(e.target.value as FitnessHealthDomain | 'all')}
                  aria-label="Сфера за интензивна сесия"
                  className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white"
                >
                  <option value="all">Фитнес &amp; Здраве (и двете)</option>
                  <option value="sport">Фитнес, Сила &amp; Хранене</option>
                  <option value="health">Здраве, Vitals &amp; Сън</option>
                </select>

                <div
                  className="inline-flex items-center rounded-xl border border-white/10 bg-slate-900 p-0.5"
                  role="group"
                  aria-label="Бърз избор на брой теми"
                >
                  {BATCH_TARGET_PRESETS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={isStudying}
                      onClick={() => void handleSaveBatchTarget(cnt)}
                      className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                        deepStudyCount === cnt
                          ? 'bg-emerald-500/25 text-emerald-100'
                          : 'text-slate-400 hover:text-slate-200'
                      } disabled:opacity-50`}
                    >
                      +{cnt}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300">
                  <span className="text-slate-400">Брой:</span>
                  <input
                    type="number"
                    data-testid="brain-batch-target-input"
                    min={MIN_BATCH_TARGET}
                    max={MAX_BATCH_TARGET}
                    step={1}
                    disabled={isStudying}
                    value={deepStudyCountInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDeepStudyCountInput(raw);
                      const parsed = Number(raw);
                      if (Number.isFinite(parsed) && parsed >= MIN_BATCH_TARGET) {
                        setDeepStudyCount(Math.min(MAX_BATCH_TARGET, Math.floor(parsed)));
                      }
                    }}
                    onBlur={() => void handleSaveBatchTarget(Number(deepStudyCountInput))}
                    aria-label="Ръчен брой нови записи за учебната сесия"
                    className="w-16 bg-transparent font-mono text-xs font-semibold tabular-nums text-white outline-none disabled:opacity-50"
                  />
                </label>

                <button
                  type="button"
                  data-testid="brain-intensive-study-btn"
                  disabled={isStudying}
                  onClick={() => void handleDeepStudySession()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  {isStudying && (sessionProgress || deepProgress) ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Zap className="h-3.5 w-3.5" />
                  )}
                  <span>Интензивна учебна сесия (+{deepStudyCount})</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-white/10 bg-slate-950/60 p-3 lg:col-span-4">
              <button
                type="button"
                data-testid="reset-crawl-cursors-btn"
                disabled={isStudying}
                onClick={() => void handleResetCrawlCursors()}
                title={
                  cursorSummary.trackedKeys > 0
                    ? `Проследени ${cursorSummary.trackedKeys} курсора (до стр. ${cursorSummary.maxPage})`
                    : 'Нулирай страниците за търсене към стр. 1'
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 py-2 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-500/20 disabled:opacity-45"
              >
                <RefreshCw className="h-3 w-3 text-amber-300" />
                <span>Нулирай курсорите за търсене</span>
                {cursorSummary.trackedKeys > 0 && (
                  <span className="rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[10px] text-amber-200">
                    стр.{cursorSummary.maxPage}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleExportLibrary()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Експорт .json</span>
              </button>
              <input
                ref={importFileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleImportLibrary(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => importFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Импорт .json</span>
              </button>
            </div>
          </div>

          {/* Live ETA, Speed, Progress & Pause/Resume/Stop Panel during active study session */}
          {isStudying && sessionProgress && (() => {
            const isPaused = sessionProgress.status === 'paused';
            const displayElapsedMs = isPaused
              ? sessionProgress.activeElapsedMs
              : sessionProgress.activeElapsedMs + Math.max(0, liveClockMs - lastProgressReceivedMs);
            const pct = Math.min(
              100,
              Math.round((sessionProgress.addedCount / Math.max(1, sessionProgress.targetCount)) * 100),
            );
            const etaText = isPaused
              ? 'На пауза'
              : formatDurationCompactBg(sessionProgress.etaRemainingMs);
            const finishHm = isPaused
              ? null
              : formatEstimatedClockHm(sessionProgress.estimatedFinishTimestampMs);
            const speedText =
              sessionProgress.itemsPerMinute > 0
                ? `${sessionProgress.itemsPerMinute.toFixed(1)} нови/мин`
                : 'Измерване…';

            return (
              <div
                data-testid="brain-live-session-panel"
                className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
                  isPaused
                    ? 'border-amber-400/40 bg-amber-500/10'
                    : 'border-emerald-400/35 bg-emerald-500/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      data-testid="brain-session-status-badge"
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 font-semibold ${
                        isPaused
                          ? 'bg-amber-500/20 text-amber-200'
                          : 'bg-emerald-500/20 text-emerald-100'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isPaused ? 'bg-amber-300' : 'animate-pulse bg-emerald-300'
                        }`}
                      />
                      <span>{isPaused ? 'На пауза' : 'Активно учене'}</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-white">
                      {sessionProgress.addedCount} / {sessionProgress.targetCount} нови ({pct}%)
                    </span>
                    {deepProgress?.currentDomain && (
                      <span className="text-[11px] text-slate-300">
                        · {EXPERT_DOMAIN_META[deepProgress.currentDomain].shortLabel}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="brain-pause-resume-btn"
                      onClick={handleTogglePauseDeepStudySession}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        isPaused
                          ? 'border-emerald-400/45 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35'
                          : 'border-amber-400/45 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                      }`}
                    >
                      {isPaused ? (
                        <>
                          <Play className="h-3 w-3 fill-current" />
                          <span>Продължи</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3 w-3" />
                          <span>Пауза</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      data-testid="brain-stop-study-btn"
                      onClick={handleStopDeepStudySession}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-400/45 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      <span>Спри веднага</span>
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950/90">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isPaused ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>

                {/* Live ETA & Telemetry Grid */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl border border-white/10 bg-slate-950/60 px-2.5 py-2">
                    <div className="flex items-center gap-1 text-[10px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      <span>Оставащо (ETA)</span>
                    </div>
                    <div
                      data-testid="brain-eta-value"
                      className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-white"
                    >
                      {etaText}
                    </div>
                    {finishHm && (
                      <div className="font-mono text-[10px] text-emerald-200/80">
                        Край ~{finishHm}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-white/10 bg-slate-950/60 px-2.5 py-2">
                    <div className="flex items-center gap-1 text-[10px] text-slate-400">
                      <Gauge className="h-3 w-3" />
                      <span>Скорост</span>
                    </div>
                    <div
                      data-testid="brain-speed-value"
                      className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-sky-200"
                    >
                      {speedText}
                    </div>
                    <div className="text-[10px] text-slate-400">Безплатно (0 API)</div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-slate-950/60 px-2.5 py-2">
                    <div className="text-[10px] text-slate-400">Активно време</div>
                    <div
                      data-testid="brain-elapsed-value"
                      className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-white"
                    >
                      {formatElapsedClock(displayElapsedMs)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {isPaused ? 'Таймерът е спрян' : 'Без време на пауза'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-slate-950/60 px-2.5 py-2">
                    <div className="text-[10px] text-slate-400">Резултат</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-200">
                      +{sessionProgress.addedCount} нови
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-slate-400">
                      {sessionProgress.duplicateCount} дубл. · {sessionProgress.failedCount} гр.
                    </div>
                  </div>
                </div>

                <div
                  data-testid="brain-current-source-label"
                  className="truncate text-[11px] text-slate-200/90"
                >
                  Текущ източник: {sessionProgress.currentSourceLabel}
                </div>
              </div>
            );
          })()}

          {/* Multi-Source Selector (Strictly Fitness & Health, 0 Ollama) */}
          <div
            data-testid="learning-sources-panel"
            className="rounded-2xl border border-sky-400/20 bg-slate-950/65 p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                Активни безплатни източници (Фитнес &amp; Здраве · 100% в браузъра)
              </span>
              {siteLimitsConfig && (
                <span className="font-mono text-[10px] text-violet-200">
                  Лимит знания: {formatMemoryMb(siteLimitsConfig.maxKnowledgeDbMb)} ·{' '}
                  {siteLimitsConfig.onStorageFullPolicy === 'pause_learning'
                    ? 'Пауза при лимит'
                    : 'Авто-почистване'}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Източници за самообучение">
              {LEARNING_SOURCE_OPTIONS.map((src) => {
                const active = enabledSources.includes(src.id);
                return (
                  <button
                    key={src.id}
                    type="button"
                    data-testid={`source-toggle-${src.id}`}
                    aria-pressed={active}
                    onClick={() => void handleToggleLearningSource(src.id)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-sky-400/50 bg-sky-500/15 text-white'
                        : 'border-white/10 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{src.label}</span>
                      <span className="text-[10px]">{active ? '✓' : '○'}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] opacity-80">{src.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* YouTube Video & Channels Learner (Fitness & Health Only) */}
          <div
            data-testid="youtube-learner-card"
            className="rounded-2xl border border-rose-400/25 bg-rose-500/[0.04] p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-100">
                <Video className="h-4 w-4 text-rose-300" aria-hidden="true" />
                <span>Усвои знание от YouTube видео (Фитнес &amp; Здраве)</span>
              </div>
              <select
                value={ytDomain}
                onChange={(e) => setYtDomain(e.target.value as FitnessHealthDomain)}
                aria-label="Сфера на YouTube видеото"
                className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-white"
              >
                <option value="sport">Фитнес &amp; Сила</option>
                <option value="health">Здраве, Vitals &amp; Сън</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="url"
                data-testid="youtube-url-input"
                value={ytUrlInput}
                onChange={(e) => setYtUrlInput(e.target.value)}
                placeholder="Постави YouTube линк (youtube.com/watch?v=... или youtu.be/...)..."
                className="rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-rose-400/50 sm:col-span-9"
              />
              <button
                type="button"
                data-testid="youtube-learn-btn"
                disabled={ytLoading || ytUrlInput.trim().length < 6}
                onClick={() => void handleLearnYouTubeVideo()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/45 bg-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30 disabled:opacity-45 sm:col-span-3"
              >
                {ytLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Video className="h-3.5 w-3.5" />
                )}
                <span>Усвои YouTube видео</span>
              </button>
            </div>

            <textarea
              rows={2}
              data-testid="youtube-notes-input"
              value={ytNotesInput}
              onChange={(e) => setYtNotesInput(e.target.value)}
              placeholder="По избор: постави транскрипт, описание или ключови изводи от видеото за по-дълбоки точки..."
              className="w-full rounded-xl border border-white/10 bg-slate-950/80 p-2 text-xs text-white placeholder-slate-500 outline-none focus:border-rose-400/50"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
                <span>Научни канали в пула:</span>
                {CURATED_YOUTUBE_CHANNELS.map((ch) => (
                  <span
                    key={ch.id}
                    className="rounded-md border border-white/10 bg-slate-900/70 px-1.5 py-0.5 text-[10px] text-slate-300"
                  >
                    {ch.name}
                  </span>
                ))}
              </div>
              {Boolean(geminiApiKey?.trim()) && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-amber-200 select-none">
                  <input
                    type="checkbox"
                    checked={ytUseGemini}
                    onChange={(e) => setYtUseGemini(e.target.checked)}
                    className="h-3.5 w-3.5 accent-amber-400"
                  />
                  <span>Обобщи с Gemini (по избор)</span>
                </label>
              )}
            </div>
          </div>

          {/* Automation Toggles */}
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            <div
              className={`rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-xs space-y-2 ${
                backgroundWebLearningEnabled ? '' : 'opacity-60'
              }`}
            >
              <label
                className={`flex items-start gap-2.5 ${
                  backgroundWebLearningEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  checked={backgroundWebLearningEnabled && settings.enabled}
                  disabled={!backgroundWebLearningEnabled}
                  onChange={(e) =>
                    void onSaveWebAutoLearnSettings({ ...settings, enabled: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-emerald-500"
                />
                <div>
                  <div className="font-semibold text-slate-100">
                    Автоматично тихо учене на всеки {settings.backgroundIntervalHours ?? 2} ч.
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {backgroundWebLearningEnabled
                      ? `Сваля по ${bgLearningConfig.itemsPerCycle} записа на цикъл (макс. ${bgLearningConfig.dailyMaxItems}/ден · Безплатно 0 API).`
                      : 'Спряно от Контролния център за модули (фоновото уеб учене е изключено).'}
                  </div>
                </div>
              </label>

              <div className="flex flex-wrap items-center gap-2 pl-6">
                <label className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
                  <span className="text-slate-400">На цикъл:</span>
                  <input
                    type="number"
                    data-testid="quiet-items-per-cycle-input"
                    min={MIN_BATCH_TARGET}
                    max={MAX_BATCH_TARGET}
                    step={1}
                    disabled={!backgroundWebLearningEnabled}
                    value={itemsPerCycleInput}
                    onChange={(e) => setItemsPerCycleInput(e.target.value)}
                    onBlur={() =>
                      void handleSaveQuietBgLimits({ itemsPerCycle: Number(itemsPerCycleInput) })
                    }
                    className="w-14 bg-transparent font-mono text-xs font-semibold tabular-nums text-white outline-none"
                  />
                </label>
                <label className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
                  <span className="text-slate-400">Дневен макс:</span>
                  <input
                    type="number"
                    data-testid="quiet-daily-max-input"
                    min={MIN_BATCH_TARGET}
                    max={MAX_BATCH_TARGET}
                    step={1}
                    disabled={!backgroundWebLearningEnabled}
                    value={dailyMaxItemsInput}
                    onChange={(e) => setDailyMaxItemsInput(e.target.value)}
                    onBlur={() =>
                      void handleSaveQuietBgLimits({ dailyMaxItems: Number(dailyMaxItemsInput) })
                    }
                    className="w-16 bg-transparent font-mono text-xs font-semibold tabular-nums text-white outline-none"
                  />
                </label>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-xs">
              <input
                type="checkbox"
                checked={settings.autoResearchInChat}
                onChange={(e) =>
                  void onSaveWebAutoLearnSettings({
                    ...settings,
                    autoResearchInChat: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 accent-sky-500"
              />
              <div>
                <div className="font-semibold text-slate-100">
                  Интернет наука при въпрос · Безплатно (0 API)
                </div>
                <div className="text-[11px] text-slate-400">
                  Търси в YouTube, Reddit, Stack Exchange и научни бази (Фитнес &amp; Здраве) и записва в IndexedDB.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-xs">
              <input
                type="checkbox"
                checked={settings.autoAskGeminiWhenUnsure}
                onChange={(e) =>
                  void onSaveWebAutoLearnSettings({
                    ...settings,
                    autoAskGeminiWhenUnsure: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 accent-amber-500"
              />
              <div>
                <div className="font-semibold text-slate-100">
                  Авто-питане към Gemini при несигурност
                </div>
                <div className="text-[11px] text-slate-400">
                  При увереност &lt;60% активира „Gemini Ментор“ и дистилира научени уроци.
                </div>
              </div>
            </label>
          </div>

          {/* Custom Topics + Paste Gemini Pro Response Ingester */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {/* Custom Topics */}
            <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5">
              <div className="text-xs font-semibold text-slate-100">
                Лични теми за автономно проучване
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={customTopicInput}
                  onChange={(e) => setCustomTopicInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddCustomTopic(false);
                    }
                  }}
                  placeholder="Напр. креатин и сън, HRV при претрениране, RIR хипертрофия..."
                  className="flex-1 rounded-xl border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder-slate-500"
                />
                <button
                  type="button"
                  onClick={() => void handleAddCustomTopic(false)}
                  className="rounded-xl border border-white/15 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  + Тема
                </button>
                <button
                  type="button"
                  disabled={isStudying || customTopicInput.trim().length < 3}
                  onClick={() => void handleAddCustomTopic(true)}
                  className="rounded-xl border border-sky-400/35 bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 disabled:opacity-40"
                >
                  Проучи сега
                </button>
              </div>
              {(settings.customTopics ?? []).length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {(settings.customTopics ?? []).map((topic) => (
                    <span
                      key={topic}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-100"
                    >
                      {topic}
                      <button
                        type="button"
                        onClick={() => void handleRemoveCustomTopic(topic)}
                        className="text-sky-300 hover:text-rose-300"
                        aria-label={`Премахни ${topic}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Paste Gemini Pro Answer (0 API Mentor Ingestion) */}
            <div className="rounded-2xl border border-amber-400/25 bg-amber-500/5 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-200">
                  Постави отговор от Gemini, за да го усвои ботът (0 API)
                </span>
                <select
                  value={pasteGeminiDomain}
                  onChange={(e) => setPasteGeminiDomain(e.target.value as FitnessHealthDomain)}
                  aria-label="Сфера на поставения отговор"
                  className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-white"
                >
                  <option value="sport">Фитнес &amp; Сила</option>
                  <option value="health">Здраве &amp; Vitals</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={pasteGeminiText}
                onChange={(e) => setPasteGeminiText(e.target.value)}
                placeholder="Копирай полезен отговор от Gemini Pro и го постави тук — ботът ще извлече уроците локално и ще повиши Bot IQ..."
                className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950/80 p-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400/50"
              />
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  disabled={pasteGeminiText.trim().length < 20}
                  onClick={() => void handleIngestPastedGeminiAnswer()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/30 disabled:opacity-40"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Усвои като Gemini Ментор (+IQ)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Search & Source/Domain Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder="Търси в библиотеката (заглавие, извод, ключови думи)..."
                className="w-full rounded-xl border border-white/10 bg-slate-950/80 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400/50"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  'all',
                  'YouTube',
                  'Reddit',
                  'StackExchange',
                  'OpenAlex',
                  'EuropePMC',
                  'Wikipedia',
                  'GeminiMentor',
                ] as const
              ).map((src) => (
                <button
                  key={src}
                  type="button"
                  data-testid={`lib-source-filter-${src}`}
                  onClick={() => setLibSourceFilter(src)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    libSourceFilter === src
                      ? 'border-sky-400/45 bg-sky-500/20 text-sky-100'
                      : 'border-white/10 bg-slate-950/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {src === 'all'
                    ? 'Всички'
                    : src === 'GeminiMentor'
                      ? 'Ментор'
                      : src === 'StackExchange'
                        ? 'StackEx'
                        : src}
                </button>
              ))}
            </div>

            <select
              value={libDomainFilter}
              onChange={(e) => setLibDomainFilter(e.target.value as FitnessHealthDomain | 'all')}
              aria-label="Филтър по сфера"
              className="rounded-xl border border-white/10 bg-slate-950/80 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">Фитнес &amp; Здраве</option>
              <option value="sport">Фитнес &amp; Сила</option>
              <option value="health">Здраве &amp; Vitals</option>
            </select>
          </div>

          {/* Studies List */}
          {filteredLibrary.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-slate-950/40 px-4 py-6 text-center text-xs text-slate-400">
              Научната библиотека все още е празна (или няма съвпадения за филтъра). Натисни <span className="font-semibold text-emerald-300">„Интензивна учебна сесия (+15)“</span> или <span className="font-semibold text-sky-300">„Самообучи се сега · Безплатно (0 API)“</span>.
            </div>
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {filteredLibrary.slice(0, 120).map((item) => {
                const srcMeta = WEB_SOURCE_META[item.sourceName];
                const domMeta = EXPERT_DOMAIN_META[item.domain];
                const usedCount = item.usedCount ?? 0;
                const isPinned = item.pinned === true;
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3 ${
                      isPinned
                        ? 'border-amber-400/35 bg-amber-500/5'
                        : 'border-white/10 bg-slate-950/65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${srcMeta.badgeClass}`}
                          >
                            {srcMeta.label}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${domMeta.badgeClass}`}
                          >
                            {domMeta.shortLabel}
                          </span>
                          {item.year && (
                            <span className="text-[10px] text-slate-400">{item.year}</span>
                          )}
                          {typeof item.citations === 'number' && item.citations > 0 && (
                            <span className="text-[10px] text-slate-400">
                              · {item.citations} цит.
                            </span>
                          )}
                          <span
                            title={
                              item.lastUsedAt
                                ? `Последно ползвана: ${item.lastUsedAt.slice(0, 10)}`
                                : 'Все още не е ползвана в чат'
                            }
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                              usedCount > 0
                                ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                                : 'border-white/10 bg-slate-900/70 text-slate-400'
                            }`}
                          >
                            Ползвана: {usedCount} пъти
                          </span>
                          {isPinned && (
                            <span className="rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                              📌 Защитена
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <p className="text-[11px] leading-relaxed text-slate-300">
                          {item.summary}
                        </p>
                        {Array.isArray(item.keyTakeaways) && item.keyTakeaways.length > 0 && (
                          <ul className="mt-1 space-y-0.5 border-l-2 border-sky-500/35 pl-2.5 text-[10px] text-slate-300/90">
                            {item.keyTakeaways.slice(0, 3).map((tk, idx) => (
                              <li key={idx}>• {tk}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleTogglePinStudy(item.id)}
                          title={
                            isPinned
                              ? 'Откачи (позволи автоматично почистване)'
                              : 'Закачи 📌 (защити от автоматично почистване)'
                          }
                          aria-label={isPinned ? 'Откачи тема' : 'Закачи тема'}
                          className={`rounded-lg border p-1.5 transition ${
                            isPinned
                              ? 'border-amber-400/45 bg-amber-500/20 text-amber-200'
                              : 'border-white/10 bg-slate-900 text-slate-400 hover:text-amber-200'
                          }`}
                        >
                          <Pin className="h-3 w-3" />
                        </button>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            title="Отвори оригиналния източник"
                            className="rounded-lg border border-white/10 bg-slate-900 p-1.5 text-sky-300 hover:bg-slate-800"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteStudy(item.id)}
                          title="Изтрий запис"
                          className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/25"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {filteredLibrary.length > 120 && (
                <div className="py-2 text-center text-[11px] text-slate-400">
                  Показани са първите 120 от {filteredLibrary.length} записа. Използвай търсачката за прецизен филтър.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STORAGE SIZE, LOAD SPEED & 30-DAY AUTO PRUNING */}
      {activeTab === 'diagnostics' && (
        <div className="mt-4 space-y-4" data-testid="brain-diagnostics-panel">
          {/* Large Speed & Load Banner */}
          {(() => {
            const level = diagnostics?.loadLevel ?? 'good';
            const bannerClasses =
              level === 'heavy'
                ? 'border-rose-400/45 bg-rose-500/15 text-rose-100'
                : level === 'moderate'
                  ? 'border-amber-400/45 bg-amber-500/15 text-amber-100'
                  : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100';
            const dotClass =
              level === 'heavy'
                ? 'bg-rose-400'
                : level === 'moderate'
                  ? 'bg-amber-400'
                  : 'bg-emerald-400';

            return (
              <div className={`rounded-2xl border p-4 ${bannerClasses}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-block h-2.5 w-2.5 rounded-full ${dotClass}`} />
                      <span className="text-[11px] font-bold uppercase tracking-wider opacity-90">
                        Скорост на зареждане · {diagnostics?.loadLevelLabel ?? 'Изчисляване…'}
                      </span>
                    </div>
                    <div className="text-base font-black leading-snug text-white">
                      {diagnostics
                        ? `При толкова запазена информация времето за зареждане на сайта ще е ~${diagnostics.estimatedLoadSeconds.toFixed(2)} сек.`
                        : 'Изчислявам точния размер и времето за зареждане…'}
                    </div>
                    {diagnostics && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs opacity-90">
                        <span>
                          Последно реално отваряне:{' '}
                          <strong className="font-mono text-white">
                            {diagnostics.actualStartupLoadMs !== null
                              ? `${diagnostics.actualStartupLoadMs} ms`
                              : 'н/д'}
                          </strong>
                        </span>
                        <span>
                          Търсене в мозъка:{' '}
                          <strong className="font-mono text-white">
                            ~{diagnostics.estimatedSearchMs} ms
                          </strong>
                        </span>
                        <span>
                          Прогноза при 2× база:{' '}
                          <strong className="font-mono text-white">
                            ~{diagnostics.estimatedLoadSecondsAt2x.toFixed(2)} сек.
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={diagnosticsLoading}
                    onClick={() => void refreshDiagnostics()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-slate-950/60 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-900 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${diagnosticsLoading ? 'animate-spin' : ''}`}
                    />
                    <span>Обнови</span>
                  </button>
                </div>

                {diagnostics && (
                  <div className="mt-3 rounded-xl border border-white/10 bg-slate-950/55 px-3 py-2 font-mono text-[11px] text-slate-200">
                    {diagnostics.sizeStatusText}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Exact File & IndexedDB Size Breakdown with Progress Bars */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            {(() => {
              const total = Math.max(1, diagnostics?.totalBrainBytes ?? 1);
              const cards = [
                {
                  key: 'db',
                  title: 'database.json (Отваряне)',
                  bytes: diagnostics?.databaseJsonBytes ?? 0,
                  sub: `${rules.length} правила · ${dailyLogs.length} дни · ${hevyWorkouts.length} Hevy`,
                  barClass: 'bg-emerald-400',
                  pct: Math.min(100, Math.round(((diagnostics?.databaseJsonBytes ?? 0) / total) * 100)),
                },
                {
                  key: 'web',
                  title: 'Научна база (IndexedDB)',
                  bytes: diagnostics?.webKnowledgeBytes ?? 0,
                  sub: `${diagnostics?.webKnowledgeCount ?? webKnowledge.length} научни записа`,
                  barClass: 'bg-sky-400',
                  pct: Math.min(100, Math.round(((diagnostics?.webKnowledgeBytes ?? 0) / total) * 100)),
                },
                {
                  key: 'img',
                  title: 'Снимки (IndexedDB)',
                  bytes: diagnostics?.imagesBytes ?? 0,
                  sub: `${diagnostics?.imagesCount ?? 0} запазени снимки`,
                  barClass: 'bg-violet-400',
                  pct: Math.min(100, Math.round(((diagnostics?.imagesBytes ?? 0) / total) * 100)),
                },
                {
                  key: 'total',
                  title: 'Общ обем на мозъка',
                  bytes: diagnostics?.totalBrainBytes ?? 0,
                  sub:
                    diagnostics?.browserQuotaBytes && diagnostics.browserQuotaBytes > 0
                      ? `Квота на браузъра: ${formatBytesMb(diagnostics.browserUsageBytes ?? diagnostics.totalBrainBytes)} / ${(diagnostics.browserQuotaBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
                      : `IndexedDB общо: ${formatBytesCompact(diagnostics?.indexedDbTotalBytes ?? 0)}`,
                  barClass: 'bg-amber-400',
                  pct:
                    diagnostics?.browserQuotaBytes && diagnostics.browserQuotaBytes > 0
                      ? Math.max(
                          2,
                          Math.min(
                            100,
                            Math.round(
                              ((diagnostics.browserUsageBytes ?? diagnostics.totalBrainBytes) /
                                diagnostics.browserQuotaBytes) *
                                100,
                            ),
                          ),
                        )
                      : 100,
                },
              ];

              return cards.map((card) => (
                <div
                  key={card.key}
                  className="rounded-2xl border border-white/10 bg-slate-950/65 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <HardDrive className="h-3.5 w-3.5 text-slate-400" />
                      {card.title}
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-lg font-black text-white">
                    {formatBytesCompact(card.bytes)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {formatBytesMb(card.bytes)} · {card.sub}
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${card.barClass}`}
                      style={{ width: `${Math.max(card.bytes > 0 ? 5 : 0, card.pct)}%` }}
                    />
                  </div>
                </div>
              ));
            })()}
          </div>

          {/* 30-Day Automatic Cleanup Controls */}
          <div className="rounded-2xl border border-white/10 bg-slate-950/65 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <ShieldCheck className="h-4 w-4 text-sky-300" />
                  <span>Автоматично 30-дневно почистване на неизползвани теми</span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Изчиства неизползваните научни записи (&gt;{retentionSettings.unusedThresholdDays} дни без употреба), гарантира минимум {retentionSettings.minPrunePercent}% поддръжка и никога не трие закачените с 📌 теми (нито при &lt;20 записа).
                </p>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-100">
                <Clock className="h-3.5 w-3.5 text-sky-300" />
                <span>
                  {retentionSettings.autoPruneEnabled
                    ? daysUntilNextPrune > 0
                      ? `Следващо почистване след ${daysUntilNextPrune} дни`
                      : 'Готово за почистване днес'
                    : 'Авто-почистването е изключено'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2.5 text-xs md:col-span-6">
                <input
                  type="checkbox"
                  checked={retentionSettings.autoPruneEnabled}
                  onChange={(e) =>
                    void handleUpdateRetentionSettings({ autoPruneEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-500"
                />
                <div>
                  <div className="font-semibold text-slate-100">
                    Автоматично почистване на всеки 30 дни
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {retentionSettings.lastPruneDate
                      ? `Последна проверка/почистване: ${retentionSettings.lastPruneDate}`
                      : 'Ще започне броене от днес'}
                  </div>
                </div>
              </label>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2.5 md:col-span-6">
                <span className="text-xs font-semibold text-slate-200">
                  Минимален процент за чистене:
                </span>
                <div className="inline-flex items-center gap-1">
                  {([5, 10, 15] as const).map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => void handleUpdateRetentionSettings({ minPrunePercent: pct })}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                        retentionSettings.minPrunePercent === pct
                          ? 'border-sky-400/50 bg-sky-500/25 text-sky-100'
                          : 'border-white/10 bg-slate-950 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Action Buttons: Preview & Prune Now */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="brain-preview-prune-btn"
                  onClick={() => setShowPrunePreview((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>
                    Прегледай кои теми ще се изтрият ({retentionSettings.minPrunePercent}%) ·{' '}
                    {pruneEvaluation.candidates.length} бр.
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="brain-prune-now-btn"
                  disabled={isPruning || pruneEvaluation.candidates.length === 0}
                  onClick={() => void handleRunPruneNow()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/45 bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30 disabled:opacity-45"
                >
                  {isPruning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>Почисти неизползваните сега</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-400">
                Защитени (📌): <strong className="text-amber-200">{pruneEvaluation.pinnedCount}</strong> · Незакачени:{' '}
                <strong className="text-slate-200">{pruneEvaluation.unpinnedCount}</strong>
                {pruneEvaluation.candidates.length > 0 && (
                  <>
                    {' '}
                    · Ще се освободят:{' '}
                    <strong className="text-emerald-300">
                      {formatBytesCompact(pruneEvaluation.estimatedFreedBytes)}
                    </strong>
                  </>
                )}
              </div>
            </div>

            {/* Preview Candidates List */}
            {showPrunePreview && (
              <div className="rounded-xl border border-amber-400/25 bg-slate-900/70 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-200">
                  <span>
                    Кандидати за почистване ({pruneEvaluation.candidates.length} от{' '}
                    {pruneEvaluation.totalItems} теми)
                  </span>
                  <span className="text-[11px] font-normal text-slate-400">
                    Натисни „📌 Запази“, за да защитиш важна тема
                  </span>
                </div>

                {pruneEvaluation.candidates.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {pruneEvaluation.skipReason ?? 'Няма теми за почистване в момента.'}
                  </p>
                ) : (
                  <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {pruneEvaluation.candidates.map((cand) => (
                      <div
                        key={cand.item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-slate-100">
                            {cand.item.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                            <span>{cand.reason}</span>
                            <span>·</span>
                            <span>
                              Последно ползвана:{' '}
                              {cand.item.lastUsedAt ? cand.item.lastUsedAt.slice(0, 10) : 'никога'}
                            </span>
                            <span>·</span>
                            <span>{formatBytesCompact(cand.estimatedBytes)}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleTogglePinStudy(cand.item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-500/25 whitespace-nowrap shrink-0"
                        >
                          <Pin className="h-3 w-3" />
                          <span>📌 Запази</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Cleanup History */}
            <div className="border-t border-white/10 pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Activity className="h-3.5 w-3.5 text-violet-300" />
                <span>История на почистванията</span>
              </div>
              {(retentionSettings.pruneHistory ?? []).length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  Все още няма извършени автоматични или ръчни почиствания.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {(retentionSettings.pruneHistory ?? []).slice(0, 6).map((entry, idx) => (
                    <div
                      key={`${entry.date}_${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-slate-900/60 px-3 py-1.5 text-[11px]"
                    >
                      <span className="font-mono text-slate-300">{entry.date}</span>
                      <span className="text-slate-200">
                        Изтрити <strong>{entry.removedCount}</strong> теми
                      </span>
                      <span className="font-mono text-emerald-300">
                        Освободени {formatBytesCompact(entry.freedKb * 1024)} (~{entry.savedLoadMs} ms)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
