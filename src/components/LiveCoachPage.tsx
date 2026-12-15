import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  Copy,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  HeartPulse,
  KeyRound,
  Link2,
  Loader2,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  DailyBiometricLog,
  DatingProfile,
  HevyWorkout,
  LiveAiCoachMode,
  LiveAiCoachSource,
  LocalBrainRule,
  SavedCoachProtocol,
  UiAdaptationState,
} from '../types/fitness';
import {
  DEFAULT_GEMINI_APP_URL,
  askLiveAiCoach,
  buildExternalGeminiPacket,
  buildUserBiometricContext,
  computeNextMessageWaitSeconds,
  extractRetryAfterSeconds,
  GeminiApiError,
  getTimeUntilQuotaReset,
  loadCoachQuotaState,
  pruneQuotaState,
  recordCoachQuotaRequest,
  resolveExternalGeminiTargetUrl,
  sanitizeExternalGeminiUrl,
  setCoachQuotaCooldown,
  updateCoachQuotaLimits,
  type ExternalGeminiPacketMode,
  type LiveAiCoachHistoryMessage,
  type LiveCoachQuotaState,
} from '../utils/liveAiCoach';
import { DateBlueprintPlannerCard } from './DateBlueprintPlannerCard';
import { DatingProfilesPanel } from './DatingProfilesPanel';
import { LocalBrainCard } from './LocalBrainCard';
import { UiAdaptationPanel } from './UiAdaptationPanel';
import { AdaptiveModuleStack } from './AdaptiveModuleStack';
import type { ModuleFocusRequest } from '../utils/moduleSearchIndex';
import { DEFAULT_PROSTATE_ERECTION_QUESTION } from '../utils/prostateVascular';
import {
  applyLocalFeedback,
  learnFromChatMessageLocally,
} from '../utils/localBrain';

export interface LiveCoachPendingPrompt {
  mode: LiveAiCoachMode;
  question: string;
  seq: number;
}

interface LiveCoachPageProps {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  geminiApiKey: string;
  externalGeminiFitnessUrl: string;
  savedProtocols: SavedCoachProtocol[];
  datingProfiles: DatingProfile[];
  localBrainRules: LocalBrainRule[];
  onSaveGeminiApiKey: (nextKey: string) => Promise<void>;
  onSaveExternalGeminiFitnessUrl: (nextUrl: string) => Promise<void>;
  onSaveProtocol: (protocol: SavedCoachProtocol) => Promise<void>;
  onDeleteProtocol: (protocolId: string) => Promise<void>;
  onSaveDatingProfile: (profile: DatingProfile) => Promise<void>;
  onDeleteDatingProfile: (profileId: string) => Promise<void>;
  onSaveLocalBrainRules: (nextRules: LocalBrainRule[]) => Promise<void>;
  uiAdaptation: UiAdaptationState;
  onUpdateUiAdaptation: (next: UiAdaptationState) => void;
  onResetUiAdaptation: () => void;
  onJumpToModule?: (moduleId: string) => void;
  moduleFocusRequest?: ModuleFocusRequest | null;
  pendingPrompt?: LiveCoachPendingPrompt | null;
  onConsumePendingPrompt?: () => void;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  mode: LiveAiCoachMode;
  text: string;
  question?: string;
  sources?: LiveAiCoachSource[];
  timestampHm: string;
  usedBiometrics?: boolean;
  usedRuleIds?: string[];
  feedbackRating?: 'up' | 'down';
}

interface CoachErrorInfo {
  title: string;
  message: string;
}

interface ModeDefinition {
  id: LiveAiCoachMode;
  label: string;
  shortDesc: string;
  starters: string[];
}

const COACH_MODES: ModeDefinition[] = [
  {
    id: 'training',
    label: 'Сила & Хипертрофия',
    shortDesc: 'Програмиране, обем, биомеханика и Hevy прогресия',
    starters: [
      'Оптимизирай следващата ми тренировка според Hevy и HRV',
      'Имам ли признаци на ЦНС преумора?',
      'Най-добри научно доказани упражнения за изоставаща група',
    ],
  },
  {
    id: 'lover',
    label: 'Любовник & Издръжливост',
    shortDesc: 'Кръвоток, тазово дъно, издръжливост и контрол на НС',
    starters: [
      'Пълен протокол за максимална издръжливост довечера',
      'Как тренировките ми тази седмица влияят на ерекцията и кръвотока?',
      'Техники за контрол на възбудата и тазовото дъно',
    ],
  },
  {
    id: 'recovery',
    label: 'Сън, Хранене & Хормони',
    shortDesc: 'Deep/REM сън, циркаден ритъм, тестостерон и ЦНС',
    starters: [
      'Как да вдигна Deep съня и сутрешния тестостерон?',
      'Кои добавки реално работят според последните проучвания?',
    ],
  },
  {
    id: 'research',
    label: 'Научно търсене',
    shortDesc: 'Проверка на проучвания, мета-анализи и митове онлайн',
    starters: [
      'Какво показват последните мета-анализи за креатин, цитрулин и магнезий?',
      'Провери научно: влияе ли въздържанието от 5–7 дни реално върху тестостерона?',
      'Оптимален седмичен обем за хипертрофия според последните проучвания',
    ],
  },
];

const MODE_LABEL_MAP: Record<LiveAiCoachMode, string> = {
  training: 'Сила & Хипертрофия',
  lover: 'Любовник & Издръжливост',
  recovery: 'Сън, Хранене & Хормони',
  research: 'Научно търсене',
};

function getCurrentTimeHm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function extractHostname(uri: string): string {
  try {
    return new URL(uri).hostname.replace(/^www\./, '');
  } catch {
    return uri;
  }
}

function renderInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedAnswer({ text }: { text: string }) {
  const blocks = useMemo(() => {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const result: Array<
      | { type: 'heading'; content: string }
      | { type: 'list'; ordered: boolean; items: string[] }
      | { type: 'paragraph'; content: string }
    > = [];

    let listBuffer: { ordered: boolean; items: string[] } | null = null;
    let paraBuffer: string[] = [];

    const flushPara = () => {
      if (paraBuffer.length > 0) {
        result.push({ type: 'paragraph', content: paraBuffer.join(' ') });
        paraBuffer = [];
      }
    };

    const flushList = () => {
      if (listBuffer && listBuffer.items.length > 0) {
        result.push({ type: 'list', ...listBuffer });
        listBuffer = null;
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        flushPara();
        flushList();
        continue;
      }

      const headingMatch = /^#{1,4}\s+(.+)$/.exec(line);
      if (headingMatch) {
        flushPara();
        flushList();
        result.push({ type: 'heading', content: headingMatch[1].trim() });
        continue;
      }

      const bulletMatch = /^[-*•]\s+(.+)$/.exec(line);
      if (bulletMatch) {
        flushPara();
        if (!listBuffer || listBuffer.ordered) {
          flushList();
          listBuffer = { ordered: false, items: [] };
        }
        listBuffer.items.push(bulletMatch[1].trim());
        continue;
      }

      const orderedMatch = /^\d+[.)]\s+(.+)$/.exec(line);
      if (orderedMatch) {
        flushPara();
        if (!listBuffer || !listBuffer.ordered) {
          flushList();
          listBuffer = { ordered: true, items: [] };
        }
        listBuffer.items.push(orderedMatch[1].trim());
        continue;
      }

      flushList();
      paraBuffer.push(line);
    }

    flushPara();
    flushList();
    return result;
  }, [text]);

  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-slate-200 max-w-[74ch]">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <h4
              key={idx}
              className="pt-1 text-base font-semibold tracking-tight text-white"
            >
              {renderInlineBold(block.content)}
            </h4>
          );
        }
        if (block.type === 'list') {
          if (block.ordered) {
            return (
              <ol
                key={idx}
                className="list-decimal space-y-1.5 pl-5 text-slate-200 marker:text-slate-400"
              >
                {block.items.map((item, i) => (
                  <li key={i} className="pl-1">
                    {renderInlineBold(item)}
                  </li>
                ))}
              </ol>
            );
          }
          return (
            <ul
              key={idx}
              className="list-disc space-y-1.5 pl-5 text-slate-200 marker:text-slate-500"
            >
              {block.items.map((item, i) => (
                <li key={i} className="pl-1">
                  {renderInlineBold(item)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="text-slate-200">
            {renderInlineBold(block.content)}
          </p>
        );
      })}
    </div>
  );
}

export function LiveCoachPage({
  dailyLogs,
  hevyWorkouts,
  geminiApiKey,
  externalGeminiFitnessUrl,
  savedProtocols,
  datingProfiles,
  localBrainRules,
  onSaveGeminiApiKey,
  onSaveExternalGeminiFitnessUrl,
  onSaveProtocol,
  onDeleteProtocol,
  onSaveDatingProfile,
  onDeleteDatingProfile,
  onSaveLocalBrainRules,
  uiAdaptation,
  onUpdateUiAdaptation,
  onResetUiAdaptation,
  onJumpToModule,
  moduleFocusRequest,
  pendingPrompt,
  onConsumePendingPrompt,
}: LiveCoachPageProps) {
  const [activeMode, setActiveMode] = useState<LiveAiCoachMode>(
    pendingPrompt?.mode ?? 'training',
  );
  const [activeView, setActiveView] = useState<'chat' | 'dating' | 'saved'>(
    pendingPrompt ? 'chat' : (moduleFocusRequest?.subAction?.liveCoachView ?? 'chat'),
  );
  const lastConsumedPromptSeqRef = useRef<number>(0);

  const [apiPanelOpen, setApiPanelOpen] = useState(
    Boolean(moduleFocusRequest?.subAction?.openApiPanel),
  );
  const [flagsRadarExpandSeq, setFlagsRadarExpandSeq] = useState(
    moduleFocusRequest?.subAction?.openFlagsRadar ? 1 : 0,
  );

  useEffect(() => {
    if (!moduleFocusRequest?.seq || !moduleFocusRequest.subAction) return;
    if (moduleFocusRequest.subAction.liveCoachView) {
      setActiveView(moduleFocusRequest.subAction.liveCoachView);
    }
    if (moduleFocusRequest.subAction.openApiPanel) {
      setApiPanelOpen(true);
    }
    if (moduleFocusRequest.subAction.openFlagsRadar) {
      setFlagsRadarExpandSeq((prev) => prev + 1);
    }
  }, [moduleFocusRequest?.seq, moduleFocusRequest?.subAction]);
  const [apiKeyDraft, setApiKeyDraft] = useState(geminiApiKey);
  const [showKeyValue, setShowKeyValue] = useState(false);
  const [apiKeySaving, setApiKeySaving] = useState(false);
  const [apiKeyFeedback, setApiKeyFeedback] = useState<string | null>(null);

  const [fitnessUrlDraft, setFitnessUrlDraft] = useState(externalGeminiFitnessUrl);
  const [fitnessUrlSaving, setFitnessUrlSaving] = useState(false);
  const [fitnessUrlFeedback, setFitnessUrlFeedback] = useState<string | null>(null);

  const [bridgeMode, setBridgeMode] = useState<ExternalGeminiPacketMode>('update');
  const [bridgeRequestSummary, setBridgeRequestSummary] = useState(true);
  const [bridgeToast, setBridgeToast] = useState<string | null>(null);

  const [pasteProtocolOpen, setPasteProtocolOpen] = useState(false);
  const [pasteProtocolTitle, setPasteProtocolTitle] = useState('');
  const [pasteProtocolMode, setPasteProtocolMode] = useState<LiveAiCoachMode>('training');
  const [pasteProtocolText, setPasteProtocolText] = useState('');
  const [pasteProtocolSaving, setPasteProtocolSaving] = useState(false);
  const [pasteProtocolFeedback, setPasteProtocolFeedback] = useState<string | null>(null);

  const [contextOpen, setContextOpen] = useState(false);
  const [includeBiometrics, setIncludeBiometrics] = useState(true);

  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorInfo, setErrorInfo] = useState<CoachErrorInfo | null>(null);

  const [quotaState, setQuotaState] = useState<LiveCoachQuotaState>(() =>
    loadCoachQuotaState(),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [dailyLimitDraft, setDailyLimitDraft] = useState<string>(() =>
    String(loadCoachQuotaState().dailyLimit),
  );
  const [rpmLimitDraft, setRpmLimitDraft] = useState<string>(() =>
    String(loadCoachQuotaState().rpmLimit),
  );

  const [savingMessageId, setSavingMessageId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [brainToast, setBrainToast] = useState<string | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState<{
    turnId: string;
    rating: 'up' | 'down';
    note: string;
  } | null>(null);

  const [protocolSearch, setProtocolSearch] = useState('');
  const [protocolModeFilter, setProtocolModeFilter] = useState<
    'all' | LiveAiCoachMode
  >('all');
  const [deletingProtocolId, setDeletingProtocolId] = useState<string | null>(
    null,
  );

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const effectiveQuota = useMemo(
    () => pruneQuotaState(quotaState, nowMs),
    [quotaState, nowMs],
  );
  const resetCountdown = useMemo(() => getTimeUntilQuotaReset(nowMs), [nowMs]);
  const nextMessageWaitSeconds = useMemo(
    () => computeNextMessageWaitSeconds(effectiveQuota, nowMs),
    [effectiveQuota, nowMs],
  );
  const remainingToday = Math.max(
    0,
    effectiveQuota.dailyLimit - effectiveQuota.dailyCount,
  );
  const usedLastMinute = effectiveQuota.recentRequestTimestamps.length;
  const isCooldownActive = nextMessageWaitSeconds > 0;
  const needsSecondTick =
    isCooldownActive || effectiveQuota.recentRequestTimestamps.length > 0;

  useEffect(() => {
    setApiKeyDraft(geminiApiKey);
  }, [geminiApiKey]);

  useEffect(() => {
    setFitnessUrlDraft(externalGeminiFitnessUrl);
  }, [externalGeminiFitnessUrl]);

  useEffect(() => {
    const intervalMs = needsSecondTick ? 1000 : 60_000;
    const timer = window.setInterval(() => {
      const tickNow = Date.now();
      setNowMs(tickNow);
      setQuotaState((prev) => {
        const pruned = pruneQuotaState(prev, tickNow);
        if (
          pruned.quotaDayKey !== prev.quotaDayKey ||
          pruned.recentRequestTimestamps.length !==
            prev.recentRequestTimestamps.length ||
          pruned.cooldownUntilMs !== prev.cooldownUntilMs
        ) {
          return pruned;
        }
        return prev;
      });
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [needsSecondTick]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (messages.length > 0 && activeView === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, isLoading, activeView]);

  const currentModeDef = useMemo(
    () => COACH_MODES.find((m) => m.id === activeMode) ?? COACH_MODES[0],
    [activeMode],
  );

  const biometricContextPreview = useMemo(
    () => buildUserBiometricContext(dailyLogs, hevyWorkouts),
    [dailyLogs, hevyWorkouts],
  );

  const hasApiKey = geminiApiKey.trim().length > 0;

  const savedKeysSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of savedProtocols) {
      set.add(`${p.mode}::${p.question.trim()}::${p.answer.trim().slice(0, 120)}`);
    }
    return set;
  }, [savedProtocols]);

  const filteredProtocols = useMemo(() => {
    const query = protocolSearch.trim().toLowerCase();
    return savedProtocols.filter((item) => {
      if (protocolModeFilter !== 'all' && item.mode !== protocolModeFilter) {
        return false;
      }
      if (!query) return true;
      const inQuestion = item.question.toLowerCase().includes(query);
      const inAnswer = item.answer.toLowerCase().includes(query);
      const inMode = MODE_LABEL_MAP[item.mode].toLowerCase().includes(query);
      const inDate = item.date.toLowerCase().includes(query);
      const inSources = (item.sources ?? []).some(
        (s) =>
          s.title.toLowerCase().includes(query) ||
          s.uri.toLowerCase().includes(query),
      );
      return inQuestion || inAnswer || inMode || inDate || inSources;
    });
  }, [savedProtocols, protocolSearch, protocolModeFilter]);

  async function handleSaveKeySubmit(e: React.FormEvent) {
    e.preventDefault();
    setApiKeySaving(true);
    setApiKeyFeedback(null);
    try {
      await onSaveGeminiApiKey(apiKeyDraft.trim());
      setApiKeyFeedback(
        apiKeyDraft.trim()
          ? 'API ключът е запазен в database.json.'
          : 'API ключът е изчистен.',
      );
      if (apiKeyDraft.trim()) {
        setErrorInfo(null);
      }
    } catch {
      setApiKeyFeedback('Грешка при запис на API ключа.');
    } finally {
      setApiKeySaving(false);
    }
  }

  async function handleClearKey() {
    setApiKeyDraft('');
    setApiKeySaving(true);
    setApiKeyFeedback(null);
    try {
      await onSaveGeminiApiKey('');
      setApiKeyFeedback('API ключът е премахнат.');
    } catch {
      setApiKeyFeedback('Грешка при изчистване на ключа.');
    } finally {
      setApiKeySaving(false);
    }
  }

  async function handleSaveFitnessUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = fitnessUrlDraft.trim();
    const cleaned = sanitizeExternalGeminiUrl(raw);
    if (raw && !cleaned) {
      setFitnessUrlFeedback(
        'Въведи валиден линк от вида https://gemini.google.com/app/...',
      );
      return;
    }

    setFitnessUrlSaving(true);
    setFitnessUrlFeedback(null);
    try {
      await onSaveExternalGeminiFitnessUrl(cleaned ?? '');
      setFitnessUrlFeedback(
        cleaned
          ? 'Линкът към Gemini Pro чата е запазен в database.json.'
          : 'Линкът е изчистен (ще се отваря gemini.google.com/app).',
      );
    } catch {
      setFitnessUrlFeedback('Грешка при запис на Gemini линка.');
    } finally {
      setFitnessUrlSaving(false);
    }
  }

  async function handleClearFitnessUrl() {
    setFitnessUrlDraft('');
    setFitnessUrlSaving(true);
    setFitnessUrlFeedback(null);
    try {
      await onSaveExternalGeminiFitnessUrl('');
      setFitnessUrlFeedback('Линкът е изчистен.');
    } catch {
      setFitnessUrlFeedback('Грешка при изчистване на линка.');
    } finally {
      setFitnessUrlSaving(false);
    }
  }

  function flashBrainToast(message: string) {
    setBrainToast(message);
    window.setTimeout(() => {
      setBrainToast((prev) => (prev === message ? null : prev));
    }, 4500);
  }

  async function handleOpenExternalGeminiCoach() {
    let effectiveRules = localBrainRules;
    if (questionInput.trim()) {
      const learned = learnFromChatMessageLocally(
        questionInput,
        localBrainRules,
        activeMode,
      );
      if (learned.learnedRule) {
        effectiveRules = learned.nextRules;
        void onSaveLocalBrainRules(learned.nextRules);
        flashBrainToast(
          learned.reinforced
            ? 'Локален Мозък подсили твое правило (0 API).'
            : 'Локален Мозък запомни ново правило от текста (0 API).',
        );
      }
    }

    const packet = buildExternalGeminiPacket({
      type: 'coach',
      mode: bridgeMode,
      dailyLogs,
      hevyWorkouts,
      userDraftText: questionInput,
      requestSyncSummary: bridgeRequestSummary,
      localBrainRules: effectiveRules,
      coachMode: activeMode,
    });

    const targetUrl = resolveExternalGeminiTargetUrl(
      externalGeminiFitnessUrl || fitnessUrlDraft,
    );

    const copyTask = (async () => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(packet);
          return;
        }
      } catch {
        // Fallback below
      }
      try {
        const el = document.createElement('textarea');
        el.value = packet;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        // Ignore restricted clipboard environments
      }
    })();

    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    await copyTask;

    const toastMessage =
      'Контекстът е копиран! Натисни Ctrl + V в отворения Gemini чат.';
    setBridgeToast(toastMessage);
    window.setTimeout(() => {
      setBridgeToast((prev) => (prev === toastMessage ? null : prev));
    }, 5500);
  }

  async function handleTogglePasteProtocol() {
    setPasteProtocolFeedback(null);
    const nextOpen = !pasteProtocolOpen;
    setPasteProtocolOpen(nextOpen);
    if (nextOpen) {
      setPasteProtocolMode(activeMode);
      try {
        if (navigator.clipboard?.readText && !pasteProtocolText.trim()) {
          const clip = (await navigator.clipboard.readText()).trim();
          if (clip) {
            setPasteProtocolText(clip);
          }
        }
      } catch {
        // User can paste manually with Ctrl+V
      }
    }
  }

  async function handleSavePastedGeminiProtocol(e: React.FormEvent) {
    e.preventDefault();
    const cleanText = pasteProtocolText.trim();
    if (!cleanText) return;

    setPasteProtocolSaving(true);
    setPasteProtocolFeedback(null);
    try {
      const protocol: SavedCoachProtocol = {
        id: `proto_gemini_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        date: getLocalTodayIso(),
        mode: pasteProtocolMode,
        question:
          pasteProtocolTitle.trim() ||
          `Резюме от Gemini Pro (${MODE_LABEL_MAP[pasteProtocolMode]})`,
        answer: cleanText,
      };
      await onSaveProtocol(protocol);
      setPasteProtocolTitle('');
      setPasteProtocolText('');
      setPasteProtocolOpen(false);
      setPasteProtocolFeedback(
        'Резюмето от Gemini е запазено в „Запазени протоколи“ (database.json).',
      );
    } catch {
      setPasteProtocolFeedback('Грешка при запис на резюмето в database.json.');
    } finally {
      setPasteProtocolSaving(false);
    }
  }

  function handleDailyLimitChange(rawValue: string) {
    setDailyLimitDraft(rawValue);
    const parsed = Number(rawValue);
    if (Number.isFinite(parsed) && parsed >= 1) {
      const now = Date.now();
      setNowMs(now);
      const updated = updateCoachQuotaLimits({ dailyLimit: parsed }, now);
      setQuotaState(updated);
    }
  }

  function handleDailyLimitBlur() {
    const parsed = Number(dailyLimitDraft);
    const now = Date.now();
    setNowMs(now);
    const updated = updateCoachQuotaLimits(
      { dailyLimit: Number.isFinite(parsed) && parsed >= 1 ? parsed : effectiveQuota.dailyLimit },
      now,
    );
    setQuotaState(updated);
    setDailyLimitDraft(String(updated.dailyLimit));
  }

  function handleRpmLimitChange(rawValue: string) {
    setRpmLimitDraft(rawValue);
    const parsed = Number(rawValue);
    if (Number.isFinite(parsed) && parsed >= 1) {
      const now = Date.now();
      setNowMs(now);
      const updated = updateCoachQuotaLimits({ rpmLimit: parsed }, now);
      setQuotaState(updated);
    }
  }

  function handleRpmLimitBlur() {
    const parsed = Number(rpmLimitDraft);
    const now = Date.now();
    setNowMs(now);
    const updated = updateCoachQuotaLimits(
      { rpmLimit: Number.isFinite(parsed) && parsed >= 1 ? parsed : effectiveQuota.rpmLimit },
      now,
    );
    setQuotaState(updated);
    setRpmLimitDraft(String(updated.rpmLimit));
  }

  async function sendQuestion(
    rawQuestion: string,
    modeOverride?: LiveAiCoachMode,
  ) {
    const cleanQuestion = rawQuestion.trim();
    const targetMode = modeOverride ?? activeMode;
    if (!cleanQuestion || isLoading || isCooldownActive) return;

    if (modeOverride && modeOverride !== activeMode) {
      setActiveMode(modeOverride);
    }

    // 100% локално самообучение от съобщението на потребителя (0 API заявки)
    let effectiveBrainRules = localBrainRules;
    const localLearn = learnFromChatMessageLocally(
      cleanQuestion,
      localBrainRules,
      targetMode,
    );
    if (localLearn.learnedRule) {
      effectiveBrainRules = localLearn.nextRules;
      void onSaveLocalBrainRules(localLearn.nextRules);
      flashBrainToast(
        localLearn.reinforced
          ? 'Локален Мозък подсили съществуващо правило (0 API).'
          : `Локален Мозък запомни: „${localLearn.learnedRule.text.slice(0, 72)}“ (0 API).`,
      );
    }

    if (!hasApiKey) {
      setActiveView('chat');
      setQuestionInput(cleanQuestion);
      setApiPanelOpen(true);
      setErrorInfo({
        title: 'Липсва Gemini API ключ',
        message:
          'Въведи своя безплатен Gemini API ключ от бутона „API Ключ / Настройки“ горе или натисни „Отвори в Gemini Pro (0 API)“, за да изпратиш въпроса с реалните ти данни.',
      });
      return;
    }

    setErrorInfo(null);
    setActiveView('chat');
    setQuestionInput('');

    const sendNow = Date.now();
    setNowMs(sendNow);
    setQuotaState(recordCoachQuotaRequest(sendNow));

    const userTurnId = `user_${sendNow}_${Math.random().toString(36).slice(2, 7)}`;
    const userTurn: ChatTurn = {
      id: userTurnId,
      role: 'user',
      mode: targetMode,
      text: cleanQuestion,
      timestampHm: getCurrentTimeHm(),
    };

    const historyForApi: LiveAiCoachHistoryMessage[] = messages.map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userTurn]);
    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await askLiveAiCoach({
        apiKey: geminiApiKey.trim(),
        mode: targetMode,
        question: cleanQuestion,
        history: historyForApi,
        dailyLogs: includeBiometrics ? dailyLogs : [],
        hevyWorkouts: includeBiometrics ? hevyWorkouts : [],
        localBrainRules: effectiveBrainRules,
        includeBiometricContext: includeBiometrics,
        signal: controller.signal,
      });

      const assistantTurn: ChatTurn = {
        id: `model_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        role: 'model',
        mode: targetMode,
        text: result.answer,
        question: cleanQuestion,
        sources: result.sources,
        timestampHm: getCurrentTimeHm(),
        usedBiometrics: includeBiometrics,
        usedRuleIds: result.usedRuleIds,
      };
      setMessages((prev) => [...prev, assistantTurn]);
    } catch (err) {
      if (err instanceof GeminiApiError) {
        if (
          err.httpStatus === 429 ||
          err.apiStatus === 'RESOURCE_EXHAUSTED' ||
          err.retryAfterSeconds !== undefined
        ) {
          const retrySeconds =
            err.retryAfterSeconds ??
            extractRetryAfterSeconds(err.serverMessage) ??
            60;
          const failNow = Date.now();
          setNowMs(failNow);
          setQuotaState(setCoachQuotaCooldown(retrySeconds, failNow));
        }

        setErrorInfo({
          title:
            err.httpStatus !== undefined
              ? `Gemini API грешка · HTTP ${err.httpStatus}${err.apiStatus ? ` (${err.apiStatus})` : ''}`
              : 'Мрежова грешка при заявка към Gemini API',
          message: err.serverMessage,
        });
      } else if (err instanceof Error) {
        setErrorInfo({
          title: 'Грешка при заявка към Gemini API',
          message: err.message || err.name,
        });
      } else {
        setErrorInfo({
          title: 'Грешка при заявка към Gemini API',
          message: String(err),
        });
      }
    } finally {
      abortControllerRef.current = null;
      setIsLoading(false);
    }
  }

  const sendQuestionRef = useRef(sendQuestion);
  sendQuestionRef.current = sendQuestion;

  useEffect(() => {
    if (!pendingPrompt || pendingPrompt.seq === lastConsumedPromptSeqRef.current) {
      return;
    }
    lastConsumedPromptSeqRef.current = pendingPrompt.seq;
    setActiveView('chat');
    setActiveMode(pendingPrompt.mode);
    onConsumePendingPrompt?.();
    void sendQuestionRef.current(pendingPrompt.question, pendingPrompt.mode);
  }, [pendingPrompt, onConsumePendingPrompt]);

  function handleStopGeneration() {
    abortControllerRef.current?.abort();
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendQuestion(questionInput);
  }

  function handleTextareaKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(questionInput);
    }
  }

  function isTurnAlreadySaved(turn: ChatTurn): boolean {
    if (turn.role !== 'model') return false;
    const key = `${turn.mode}::${(turn.question ?? '').trim()}::${turn.text
      .trim()
      .slice(0, 120)}`;
    return savedKeysSet.has(key);
  }

  async function handleSaveTurnAsProtocol(turn: ChatTurn) {
    if (turn.role !== 'model' || isTurnAlreadySaved(turn)) return;
    setSavingMessageId(turn.id);
    try {
      const protocol: SavedCoachProtocol = {
        id: `proto_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        date: getLocalTodayIso(),
        mode: turn.mode,
        question: turn.question ?? 'Консултация с AI Коуч',
        answer: turn.text,
        ...(turn.sources && turn.sources.length > 0
          ? { sources: turn.sources }
          : {}),
      };
      await onSaveProtocol(protocol);
    } catch (err) {
      setErrorInfo({
        title: 'Грешка при запис на протокола',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Неуспешно запазване на протокола в database.json.',
      });
    } finally {
      setSavingMessageId(null);
    }
  }

  async function handleCopyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  }

  async function handleLocalRateTurn(turn: ChatTurn, rating: 'up' | 'down') {
    const res = applyLocalFeedback(turn.text, rating, '', localBrainRules, {
      usedRuleIds: turn.usedRuleIds,
      activeMode: turn.mode,
    });
    if (res.adjustedCount > 0) {
      await onSaveLocalBrainRules(res.nextRules);
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === turn.id ? { ...m, feedbackRating: rating } : m,
      ),
    );
    setFeedbackDraft({ turnId: turn.id, rating, note: '' });
    flashBrainToast(
      rating === 'up'
        ? `Оценка 👍 записана локално${res.adjustedCount > 0 ? ` (${res.adjustedCount} правила подсилени)` : ''} (0 API).`
        : `Оценка 👎 записана локално${res.adjustedCount > 0 ? ` (${res.adjustedCount} правила коригирани)` : ''} — добави бележка какво да запомня (0 API).`,
    );
  }

  async function handleSubmitFeedbackNote(turn: ChatTurn, e: React.FormEvent) {
    e.preventDefault();
    if (!feedbackDraft || feedbackDraft.turnId !== turn.id) return;
    const cleanNote = feedbackDraft.note.trim();
    if (cleanNote.length < 4) return;
    const res = applyLocalFeedback(
      turn.text,
      feedbackDraft.rating,
      cleanNote,
      localBrainRules,
      {
        usedRuleIds: [],
        activeMode: turn.mode,
      },
    );
    await onSaveLocalBrainRules(res.nextRules);
    setFeedbackDraft(null);
    flashBrainToast(
      'Бележката е добавена като правило с висок приоритет в Локалния Мозък (0 API).',
    );
  }

  async function handleDeleteSavedProtocol(id: string) {
    setDeletingProtocolId(id);
    try {
      await onDeleteProtocol(id);
    } finally {
      setDeletingProtocolId(null);
    }
  }

  return (
    <section className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8">
      {/* Заглавие, статус на интернет търсене и API ключ */}
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            AI Коуч (Live)
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Интернет търсене: АКТИВНО (Google Search)</span>
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>{currentModeDef.shortDesc}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="live-coach-api-key-toggle"
            onClick={() => {
              setApiPanelOpen((prev) => !prev);
              setApiKeyFeedback(null);
            }}
            aria-expanded={apiPanelOpen}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              hasApiKey
                ? 'border-white/15 bg-[#131924] text-slate-100 hover:border-white/30'
                : 'border-amber-500/45 bg-amber-950/35 text-amber-200 hover:border-amber-400'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{hasApiKey ? 'API Ключ / Настройки' : 'API Ключ · Липсва'}</span>
          </button>

          {messages.length > 0 && activeView === 'chat' && (
            <button
              type="button"
              onClick={() => {
                abortControllerRef.current?.abort();
                setMessages([]);
                setErrorInfo(null);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#131924] px-3.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Нов разговор</span>
            </button>
          )}
        </div>
      </div>

      {/* Сгъваем панел за Gemini API ключ */}
      {apiPanelOpen && (
        <div
          data-testid="live-coach-api-panel"
          data-module-id="live-coach-api-settings"
          className="mt-4 rounded-xl border border-white/12 bg-[#0F141F] p-5"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="text-sm font-semibold text-white">
                Настройка на безплатен Gemini API ключ
              </h2>
              <p className="text-xs leading-relaxed text-slate-400">
                1. Отвори{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] underline decoration-white/25 underline-offset-2 hover:text-white"
                >
                  <span>Google AI Studio → Get API key</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
                . 2. Натисни „Create API key“ и копирай ключа. 3. Постави го тук —
                запазва се автоматично в твоя локален{' '}
                <code className="font-mono text-slate-300">database.json</code>.
              </p>
            </div>

            <form
              onSubmit={handleSaveKeySubmit}
              className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:max-w-lg"
            >
              <div className="relative flex-1">
                <input
                  type={showKeyValue ? 'text' : 'password'}
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder="AIzaSy..."
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Gemini API ключ"
                  className="h-10 w-full rounded-lg border border-white/15 bg-[#131924] pl-3 pr-10 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyValue((v) => !v)}
                  aria-label={showKeyValue ? 'Скрий ключа' : 'Покажи ключа'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-white"
                >
                  {showKeyValue ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  disabled={apiKeySaving}
                  className="inline-flex h-10 items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {apiKeySaving ? 'Запис…' : 'Запази ключ'}
                </button>
                {hasApiKey && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    disabled={apiKeySaving}
                    className="inline-flex h-10 items-center justify-center rounded-lg border border-white/12 bg-[#131924] px-3 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:text-rose-200 whitespace-nowrap shrink-0"
                  >
                    Изчисти
                  </button>
                )}
              </div>
            </form>
          </div>

          {apiKeyFeedback && (
            <p className="mt-3 text-xs font-medium text-emerald-300">
              {apiKeyFeedback}
            </p>
          )}

          {/* Настройки за локален тракер на квотата */}
          <div className="mt-4 border-t border-white/10 pt-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span className="font-medium text-slate-300">
                  Дневен лимит съобщения
                </span>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  data-testid="live-coach-daily-limit-input"
                  value={dailyLimitDraft}
                  onChange={(e) => handleDailyLimitChange(e.target.value)}
                  onBlur={handleDailyLimitBlur}
                  className="h-9 w-28 rounded-lg border border-white/15 bg-[#131924] px-3 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span className="font-medium text-slate-300">
                  Лимит в минута (RPM)
                </span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  data-testid="live-coach-rpm-limit-input"
                  value={rpmLimitDraft}
                  onChange={(e) => handleRpmLimitChange(e.target.value)}
                  onBlur={handleRpmLimitBlur}
                  className="h-9 w-28 rounded-lg border border-white/15 bg-[#131924] px-3 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>
            </div>

            <div className="text-xs text-slate-400">
              <span>Провери реалната квота за своя ключ в </span>
              <a
                href="https://ai.dev/rate-limit"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] underline decoration-white/25 underline-offset-2 hover:text-white"
              >
                <span>ai.dev/rate-limit</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
              <span>.</span>
            </div>
          </div>

          {/* Мост към външния Gemini Pro чат (0 API) */}
          <div className="mt-4 border-t border-white/10 pt-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1 max-w-xl">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                <Link2
                  className="h-4 w-4 text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <span>Мост към моя Gemini Pro чат (0 API)</span>
              </h2>
              <p className="text-xs leading-relaxed text-slate-400">
                Постави линка към основния си чат за тренировки, здраве и либидо в{' '}
                <code className="font-mono text-slate-300">gemini.google.com</code>.
                При клик върху „Отвори в Gemini Pro (0 API)“ данните ти се копират
                и се отваря директно този чат (ако е празно — отваря{' '}
                <code className="font-mono text-slate-300">gemini.google.com/app</code>
                ).
              </p>
            </div>

            <form
              onSubmit={handleSaveFitnessUrlSubmit}
              className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:max-w-lg"
            >
              <input
                type="url"
                data-testid="live-coach-external-url-input"
                value={fitnessUrlDraft}
                onChange={(e) => setFitnessUrlDraft(e.target.value)}
                placeholder={`${DEFAULT_GEMINI_APP_URL}/...`}
                autoComplete="off"
                spellCheck={false}
                aria-label="Линк към външния Gemini Pro чат за тренировки и здраве"
                className="h-10 flex-1 rounded-lg border border-white/15 bg-[#131924] px-3 font-mono text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  data-testid="live-coach-save-external-url-btn"
                  disabled={fitnessUrlSaving}
                  className="inline-flex h-10 items-center justify-center rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-300 hover:bg-emerald-500/25 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {fitnessUrlSaving ? 'Запис…' : 'Запази линк'}
                </button>
                {externalGeminiFitnessUrl && (
                  <button
                    type="button"
                    onClick={handleClearFitnessUrl}
                    disabled={fitnessUrlSaving}
                    className="inline-flex h-10 items-center justify-center rounded-lg border border-white/12 bg-[#131924] px-3 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:text-rose-200 whitespace-nowrap shrink-0"
                  >
                    Изчисти
                  </button>
                )}
              </div>
            </form>
          </div>

          {fitnessUrlFeedback && (
            <p
              role="status"
              data-testid="live-coach-external-url-feedback"
              className="mt-2.5 text-xs font-medium text-emerald-300"
            >
              {fitnessUrlFeedback}
            </p>
          )}
        </div>
      )}

      {/* Горен ред с 4-те режима + превключвател Чат / Запазени протоколи */}
      <div className="mt-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div
          role="tablist"
          aria-label="Режим на AI коуча"
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0F141F] p-1.5"
        >
          {COACH_MODES.map((modeDef) => {
            const active = activeMode === modeDef.id;
            return (
              <button
                key={modeDef.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`live-coach-mode-${modeDef.id}`}
                onClick={() => {
                  setActiveMode(modeDef.id);
                  setActiveView('chat');
                }}
                className={`min-h-[40px] flex-1 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:flex-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {modeDef.label}
              </button>
            );
          })}
        </div>

        <div
          role="tablist"
          aria-label="Изглед на раздела"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#0F141F] p-1.5 self-start xl:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'chat'}
            data-testid="live-coach-tab-chat"
            onClick={() => setActiveView('chat')}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeView === 'chat'
                ? 'bg-white/10 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Чат на живо</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'dating'}
            data-testid="live-coach-tab-dating"
            onClick={() => setActiveView('dating')}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              activeView === 'dating'
                ? 'bg-white/10 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Социална динамика ({datingProfiles.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'saved'}
            data-testid="live-coach-tab-saved"
            onClick={() => setActiveView('saved')}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              activeView === 'saved'
                ? 'bg-white/10 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Запазени протоколи ({savedProtocols.length})</span>
          </button>
        </div>
      </div>

      {/* Сгъваем преглед: Какви твои данни вижда коучът днес (само за Чат на живо) */}
      {activeView === 'chat' && (
        <div className="mt-4 rounded-xl border border-white/10 bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <button
              type="button"
              data-testid="live-coach-context-toggle"
              aria-expanded={contextOpen}
              onClick={() => setContextOpen((prev) => !prev)}
              className="inline-flex min-h-[36px] items-center gap-2 text-left text-xs font-semibold text-slate-200 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-md"
            >
              <Database
                className="h-4 w-4 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <span>Какви твои данни вижда коучът днес</span>
              {contextOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
              )}
            </button>

            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs text-slate-300 select-none">
              <input
                type="checkbox"
                data-testid="live-coach-include-data-toggle"
                checked={includeBiometrics}
                onChange={(e) => setIncludeBiometrics(e.target.checked)}
                className="h-4 w-4 rounded border-white/25 bg-[#131924] accent-[var(--accent)]"
              />
              <span className="font-medium">
                Включи моите данни от базата
              </span>
            </label>
          </div>

          {contextOpen && (
            <div className="border-t border-white/[0.08] px-4 py-4 sm:px-5">
              {!includeBiometrics && (
                <p className="mb-3 text-xs font-medium text-amber-300">
                  Превключвателят е изключен — при следващия въпрос коучът няма да
                  получава тези лични биометрични данни.
                </p>
              )}
              <pre
                className={`overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed tabular-nums ${
                  includeBiometrics ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {biometricContextPreview}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Основна работна област: Чат на живо */}
      {activeView === 'chat' && (
        <div data-module-id="live-ai-coach" className="mt-5 space-y-5">
          {/* Бързи стартови въпроси според активния режим */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Бързи въпроси ·{' '}
                <span className="font-medium text-slate-200">
                  {currentModeDef.label}
                </span>
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {currentModeDef.starters.map((promptText) => (
                <button
                  key={promptText}
                  type="button"
                  disabled={isLoading || isCooldownActive}
                  onClick={() => void sendQuestion(promptText)}
                  className="min-h-[44px] rounded-xl border border-white/10 bg-[#0F141F] px-4 py-3 text-left text-xs font-medium leading-snug text-slate-200 transition-colors hover:border-[var(--accent)]/60 hover:bg-[#131924] hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  {promptText}
                </button>
              ))}
            </div>
          </div>

          {/* Чат прозорец */}
          <div className="rounded-2xl border border-white/10 bg-[#0F141F]">
            <div className="min-h-[340px] max-h-[640px] overflow-y-auto px-4 py-5 sm:px-6">
              {messages.length === 0 ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center text-center px-4">
                  <MessageSquare
                    className="h-8 w-8 text-slate-500"
                    aria-hidden="true"
                  />
                  <h2 className="mt-3 text-base font-semibold text-white">
                    Готов за въпроси в режим „{currentModeDef.label}“
                  </h2>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                    Избери бърз стартов въпрос по-горе или напиши свой въпрос
                    отдолу. Коучът комбинира твоите реални данни от последните 7
                    дни с актуално търсене в Google.
                  </p>
                  {!hasApiKey && (
                    <button
                      type="button"
                      onClick={() => setApiPanelOpen(true)}
                      className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
                    >
                      <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Въведи безплатен Gemini API ключ</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.08]">
                  {messages.map((turn) => {
                    const isUser = turn.role === 'user';
                    const alreadySaved = isTurnAlreadySaved(turn);
                    const isSavingThis = savingMessageId === turn.id;
                    const isCopiedThis = copiedId === turn.id;

                    return (
                      <article
                        key={turn.id}
                        className="py-5 first:pt-1 last:pb-2"
                      >
                        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                          <span
                            className={`font-semibold ${
                              isUser ? 'text-white' : 'text-[var(--accent-text)]'
                            }`}
                          >
                            {isUser ? 'Ти' : `AI Коуч · ${MODE_LABEL_MAP[turn.mode]}`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500">
                            {turn.timestampHm}
                          </span>
                          {!isUser && turn.usedBiometrics !== undefined && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[11px] text-slate-500">
                                {turn.usedBiometrics
                                  ? 'С твоите данни (7д)'
                                  : 'Без лични данни'}
                              </span>
                            </>
                          )}
                        </div>

                        {isUser ? (
                          <p className="text-[15px] font-medium leading-relaxed text-white max-w-[74ch]">
                            {turn.text}
                          </p>
                        ) : (
                          <div className="space-y-4">
                            <FormattedAnswer text={turn.text} />

                            {/* Проверени източници от интернет */}
                            {turn.sources && turn.sources.length > 0 && (
                              <div className="border-t border-white/[0.07] pt-3.5">
                                <h3 className="text-xs font-semibold text-slate-300">
                                  Проверени източници от интернет
                                </h3>
                                <ul className="mt-2 space-y-1.5">
                                  {turn.sources.map((src, sIdx) => (
                                    <li key={`${src.uri}-${sIdx}`}>
                                      <a
                                        href={src.uri}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="group inline-flex max-w-full items-center gap-1.5 text-xs text-slate-300 transition-colors hover:text-[var(--accent-text)]"
                                      >
                                        <ExternalLink
                                          className="h-3.5 w-3.5 text-slate-500 transition-colors group-hover:text-[var(--accent-text)] shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span className="truncate underline decoration-white/15 underline-offset-2 group-hover:decoration-[var(--accent-text)]">
                                          {src.title}
                                        </span>
                                        <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                                          · {extractHostname(src.uri)}
                                        </span>
                                      </a>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {/* Бутони за запазване и копиране */}
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                data-testid={`save-protocol-btn-${turn.id}`}
                                disabled={alreadySaved || isSavingThis}
                                onClick={() => void handleSaveTurnAsProtocol(turn)}
                                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                  alreadySaved
                                    ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-300 cursor-default'
                                    : 'border-white/15 bg-[#131924] text-slate-200 hover:border-[var(--accent)] hover:text-white'
                                }`}
                              >
                                {alreadySaved ? (
                                  <BookmarkCheck
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Bookmark
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  {alreadySaved
                                    ? 'Запазено в протоколи'
                                    : isSavingThis
                                      ? 'Записване…'
                                      : 'Запази протокол'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleCopyText(turn.id, turn.text)}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#131924] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
                              >
                                {isCopiedThis ? (
                                  <Check
                                    className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Copy
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>{isCopiedThis ? 'Копирано' : 'Копирай'}</span>
                              </button>

                              {/* 100% локална обратна връзка 👍 / 👎 (0 API) */}
                              <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#131924] p-0.5">
                                <button
                                  type="button"
                                  data-testid={`feedback-up-btn-${turn.id}`}
                                  aria-label="Харесвам отговора (локално обучение)"
                                  aria-pressed={turn.feedbackRating === 'up'}
                                  onClick={() => void handleLocalRateTurn(turn, 'up')}
                                  className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                                    turn.feedbackRating === 'up'
                                      ? 'bg-emerald-500/25 text-emerald-200'
                                      : 'text-slate-400 hover:bg-white/5 hover:text-emerald-200'
                                  }`}
                                >
                                  <ThumbsUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`feedback-down-btn-${turn.id}`}
                                  aria-label="Не ми харесва отговорът (локално обучение)"
                                  aria-pressed={turn.feedbackRating === 'down'}
                                  onClick={() => void handleLocalRateTurn(turn, 'down')}
                                  className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                                    turn.feedbackRating === 'down'
                                      ? 'bg-rose-500/25 text-rose-200'
                                      : 'text-slate-400 hover:bg-white/5 hover:text-rose-200'
                                  }`}
                                >
                                  <ThumbsDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            {/* Опционална 1-редова бележка към 👍/👎 за Локалния Мозък */}
                            {feedbackDraft && feedbackDraft.turnId === turn.id && (
                              <form
                                onSubmit={(e) => void handleSubmitFeedbackNote(turn, e)}
                                className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#131924] p-2.5 sm:flex-row sm:items-center"
                              >
                                <input
                                  type="text"
                                  data-testid={`feedback-note-input-${turn.id}`}
                                  value={feedbackDraft.note}
                                  onChange={(e) =>
                                    setFeedbackDraft((prev) =>
                                      prev ? { ...prev, note: e.target.value } : null,
                                    )
                                  }
                                  placeholder={
                                    feedbackDraft.rating === 'down'
                                      ? 'Какво да променя занапред? (напр. „Без общи съвети, само числа“)'
                                      : 'Какво ти хареса да запомня? (опционално)'
                                  }
                                  className="h-9 flex-1 rounded-lg border border-white/12 bg-[#0B0F17] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                                />
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="submit"
                                    disabled={feedbackDraft.note.trim().length < 4}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)] disabled:opacity-45"
                                  >
                                    <Brain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span>Запази (0 API)</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setFeedbackDraft(null)}
                                    className="inline-flex h-9 items-center rounded-lg border border-white/10 px-2.5 text-xs text-slate-400 hover:text-white"
                                  >
                                    Скрий
                                  </button>
                                </div>
                              </form>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}

                  {isLoading && (
                    <div className="py-5 flex items-center gap-2.5 text-xs text-slate-300">
                      <Loader2
                        className="h-4 w-4 animate-spin text-[var(--accent-text)] shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Анализирам данните и проверявам източници в Google Search…
                      </span>
                    </div>
                  )}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {errorInfo && (
              <div
                role="alert"
                data-testid="live-coach-error-banner"
                className="border-t border-rose-500/30 bg-rose-950/30 px-4 py-3 text-xs text-rose-200 sm:px-6 space-y-1"
              >
                <p className="font-semibold text-rose-100">{errorInfo.title}</p>
                <p className="font-mono text-[11px] leading-relaxed text-rose-200/95 break-words whitespace-pre-wrap select-text">
                  {errorInfo.message}
                </p>
              </div>
            )}

            {/* Лента за статус на квотата на живо */}
            <div
              data-testid="live-coach-quota-bar"
              className="border-t border-white/10 bg-[#0B1019]/80 px-4 py-2.5 sm:px-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs tabular-nums">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
                  <span>
                    Оставащи днес:{' '}
                    <strong
                      className={`font-semibold ${
                        remainingToday === 0
                          ? 'text-rose-300'
                          : remainingToday <= 3
                            ? 'text-amber-300'
                            : 'text-white'
                      }`}
                    >
                      ~{remainingToday} / {effectiveQuota.dailyLimit}
                    </strong>{' '}
                    съобщения
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>
                    За тази минута:{' '}
                    <strong
                      className={`font-semibold ${
                        usedLastMinute >= effectiveQuota.rpmLimit
                          ? 'text-amber-300'
                          : 'text-white'
                      }`}
                    >
                      {usedLastMinute} / {effectiveQuota.rpmLimit}
                    </strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {isCooldownActive && (
                    <span
                      data-testid="live-coach-cooldown-timer"
                      className="inline-flex items-center gap-1.5 font-semibold text-amber-300"
                    >
                      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Следващо съобщение след: {nextMessageWaitSeconds} сек
                      </span>
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                    <span>
                      Пълно нулиране на лимита след:{' '}
                      <strong className="font-medium text-slate-200">
                        {resetCountdown.formatted}
                      </strong>{' '}
                      (в 10:00 ч.)
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Поле за въвеждане + Мост към Gemini Pro (0 API) */}
            <form
              onSubmit={handleFormSubmit}
              className="border-t border-white/10 p-3 sm:p-4 space-y-3"
            >
              {brainToast && (
                <div
                  role="status"
                  data-testid="live-coach-brain-toast"
                  className="flex items-center gap-2 rounded-lg border border-violet-400/35 bg-violet-500/12 px-3 py-2 text-xs font-medium text-violet-200"
                >
                  <Brain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{brainToast}</span>
                </div>
              )}

              {/* Бърз промпт над текстовото поле */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="live-coach-quick-erection-prompt-btn"
                  disabled={isLoading || isCooldownActive}
                  onClick={() =>
                    void sendQuestion(DEFAULT_PROSTATE_ERECTION_QUESTION, 'lover')
                  }
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-1 text-[11px] font-semibold text-rose-200 transition-colors hover:border-rose-300/60 hover:bg-rose-500/20 hover:text-white disabled:opacity-45"
                >
                  <HeartPulse className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>План за максимална ерекция &amp; кръвоток днес</span>
                </button>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                <textarea
                  ref={textareaRef}
                  value={questionInput}
                  onChange={(e) => setQuestionInput(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  rows={2}
                  placeholder={`Попитай коуча в режим „${currentModeDef.label}“… (Enter за изпращане, Shift+Enter за нов ред)`}
                  aria-label="Въпрос към AI Коуча"
                  className="min-h-[56px] flex-1 resize-y rounded-xl border border-white/12 bg-[#131924] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isLoading ? (
                    <button
                      type="button"
                      onClick={handleStopGeneration}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 px-5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-900/50 whitespace-nowrap shrink-0"
                    >
                      <Square className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Спри</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      data-testid="live-coach-send-btn"
                      disabled={!questionInput.trim() || isCooldownActive}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0 tabular-nums"
                    >
                      {isCooldownActive ? (
                        <>
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Изчакай ({nextMessageWaitSeconds}с)</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Изпрати</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="live-coach-open-gemini-btn"
                    onClick={() => void handleOpenExternalGeminiCoach()}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-300 hover:bg-emerald-500/25 hover:text-white whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Отвори в Gemini Pro (0 API)</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Компактни опции за 0 API моста */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.06] pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <div
                    role="group"
                    aria-label="Режим на пакета за Gemini Pro"
                    className="inline-flex rounded-lg border border-white/12 bg-[#131924] p-0.5"
                  >
                    <button
                      type="button"
                      data-testid="coach-bridge-mode-update"
                      aria-pressed={bridgeMode === 'update'}
                      onClick={() => setBridgeMode('update')}
                      className={`min-h-[30px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        bridgeMode === 'update'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Само новото
                    </button>
                    <button
                      type="button"
                      data-testid="coach-bridge-mode-full"
                      aria-pressed={bridgeMode === 'full'}
                      onClick={() => setBridgeMode('full')}
                      className={`min-h-[30px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        bridgeMode === 'full'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Пълен контекст
                    </button>
                  </div>

                  <label className="inline-flex min-h-[30px] cursor-pointer items-center gap-2 text-xs text-slate-300 select-none">
                    <input
                      type="checkbox"
                      data-testid="coach-bridge-sync-summary"
                      checked={bridgeRequestSummary}
                      onChange={(e) => setBridgeRequestSummary(e.target.checked)}
                      className="h-4 w-4 rounded border-white/25 bg-[#131924] accent-emerald-500"
                    />
                    <span>+ искай кратко резюме</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => setApiPanelOpen(true)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 transition-colors hover:text-emerald-300"
                >
                  <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    {externalGeminiFitnessUrl
                      ? 'Външен Gemini чат: свързан'
                      : 'Задай линк към моя Gemini чат'}
                  </span>
                </button>
              </div>

              {bridgeToast && (
                <div
                  role="status"
                  data-testid="live-coach-bridge-toast"
                  className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/45 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
                >
                  <Check
                    className="h-4 w-4 text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{bridgeToast}</span>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Под-таб: Социална динамика (профили + реципрочност + генератор на срещи, 0 API) */}
      {activeView === 'dating' && (
        <>
          <DatingProfilesPanel
            profiles={datingProfiles}
            dailyLogs={dailyLogs}
            onSaveProfile={onSaveDatingProfile}
            onDeleteProfile={onDeleteDatingProfile}
            expandFlagsRadarSeq={flagsRadarExpandSeq}
          />
          <DateBlueprintPlannerCard />
        </>
      )}

      {/* Под-таб: Запазени протоколи */}
      {activeView === 'saved' && (
        <div data-module-id="live-coach-saved-protocols" className="mt-5 space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#0F141F] p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={protocolSearch}
                  onChange={(e) => setProtocolSearch(e.target.value)}
                  placeholder="Търси в запазените протоколи…"
                  aria-label="Търсене в запазените протоколи"
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#131924] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="saved-paste-gemini-toggle"
                  onClick={() => void handleTogglePasteProtocol()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-300 hover:bg-emerald-500/25 hover:text-white whitespace-nowrap shrink-0"
                >
                  <ClipboardPaste
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Постави резюме от Gemini в паметта</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
              <button
                type="button"
                onClick={() => setProtocolModeFilter('all')}
                className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  protocolModeFilter === 'all'
                    ? 'bg-white/12 text-white'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                Всички
              </button>
              {COACH_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setProtocolModeFilter(m.id)}
                  className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    protocolModeFilter === m.id
                      ? 'bg-white/12 text-white'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {pasteProtocolOpen && (
              <form
                onSubmit={handleSavePastedGeminiProtocol}
                data-testid="saved-paste-gemini-form"
                className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="flex flex-col gap-1 text-xs text-slate-300 sm:col-span-2">
                    <span className="font-medium text-emerald-200">
                      Заглавие / тема (по избор)
                    </span>
                    <input
                      type="text"
                      data-testid="saved-paste-title-input"
                      value={pasteProtocolTitle}
                      onChange={(e) => setPasteProtocolTitle(e.target.value)}
                      placeholder="напр. Протокол за сън и HRV от Gemini Pro"
                      className="h-9 rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-slate-300">
                    <span className="font-medium text-emerald-200">Категория</span>
                    <select
                      data-testid="saved-paste-mode-select"
                      value={pasteProtocolMode}
                      onChange={(e) =>
                        setPasteProtocolMode(e.target.value as LiveAiCoachMode)
                      }
                      className="h-9 rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    >
                      {COACH_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  <span className="font-medium text-emerald-200">
                    Резюме / важни изводи от външния Gemini чат:
                  </span>
                  <textarea
                    rows={3}
                    data-testid="saved-paste-text-input"
                    value={pasteProtocolText}
                    onChange={(e) => setPasteProtocolText(e.target.value)}
                    placeholder="Натисни Ctrl + V, за да поставиш важните 2–3 реда от Gemini Pro…"
                    className="w-full resize-y rounded-lg border border-white/15 bg-[#0F141F] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    data-testid="saved-paste-submit-btn"
                    disabled={pasteProtocolSaving || !pasteProtocolText.trim()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-45"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {pasteProtocolSaving ? 'Запис…' : 'Запази в database.json'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasteProtocolOpen(false)}
                    className="inline-flex h-9 items-center rounded-lg border border-white/12 bg-[#131924] px-3 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Отказ
                  </button>
                </div>
              </form>
            )}

            {pasteProtocolFeedback && (
              <p
                role="status"
                data-testid="saved-paste-feedback"
                className="text-xs font-medium text-emerald-300"
              >
                {pasteProtocolFeedback}
              </p>
            )}
          </div>

          {filteredProtocols.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0F141F] px-6 py-12 text-center">
              <Bookmark
                className="mx-auto h-7 w-7 text-slate-500"
                aria-hidden="true"
              />
              <h2 className="mt-3 text-sm font-semibold text-white">
                {savedProtocols.length === 0
                  ? 'Все още нямаш запазени протоколи'
                  : 'Няма протоколи, съвпадащи с търсенето'}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {savedProtocols.length === 0
                  ? 'Натисни „Запази протокол“ под отговор в чата или „Постави резюме от Gemini в паметта“ по-горе, за да остане в database.json.'
                  : 'Опитай с друга ключова дума или превключи филтъра на „Всички“.'}
              </p>
              {savedProtocols.length === 0 && (
                <button
                  type="button"
                  onClick={() => setActiveView('chat')}
                  className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
                >
                  Обратно към чата
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredProtocols.map((protocol) => {
                const isCopied = copiedId === protocol.id;
                const isDeleting = deletingProtocolId === protocol.id;

                return (
                  <article
                    key={protocol.id}
                    data-testid={`saved-protocol-${protocol.id}`}
                    className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
                  >
                    <div className="flex flex-col gap-3 border-b border-white/[0.08] pb-3.5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                          <span className="font-medium text-[var(--accent-text)]">
                            {MODE_LABEL_MAP[protocol.mode]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {protocol.date}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold leading-snug text-white">
                          {protocol.question}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(protocol.id, protocol.answer)
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#131924] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
                        >
                          {isCopied ? (
                            <Check
                              className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{isCopied ? 'Копирано' : 'Копирай'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() =>
                            void handleDeleteSavedProtocol(protocol.id)
                          }
                          aria-label="Изтрий протокола"
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#131924] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/45 hover:bg-rose-950/30 hover:text-rose-200 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{isDeleting ? 'Изтриване…' : 'Изтрий'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-4">
                      <FormattedAnswer text={protocol.answer} />
                    </div>

                    {protocol.sources && protocol.sources.length > 0 && (
                      <div className="mt-4 border-t border-white/[0.07] pt-3.5">
                        <h4 className="text-xs font-semibold text-slate-300">
                          Проверени източници от интернет
                        </h4>
                        <ul className="mt-2 space-y-1.5">
                          {protocol.sources.map((src, idx) => (
                            <li key={`${src.uri}-${idx}`}>
                              <a
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group inline-flex max-w-full items-center gap-1.5 text-xs text-slate-300 transition-colors hover:text-[var(--accent-text)]"
                              >
                                <ExternalLink
                                  className="h-3.5 w-3.5 text-slate-500 transition-colors group-hover:text-[var(--accent-text)] shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate underline decoration-white/15 underline-offset-2 group-hover:decoration-[var(--accent-text)]">
                                  {src.title}
                                </span>
                                <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                                  · {extractHostname(src.uri)}
                                </span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Локален Мозък (0 API) + Адаптация на интерфейса — винаги достъпни в таб AI Коуч & Система */}
      <AdaptiveModuleStack
        adaptation={uiAdaptation}
        className="mt-6 space-y-6"
        items={[
          {
            id: 'local-self-learning-brain',
            node: (
              <LocalBrainCard
                rules={localBrainRules}
                dailyLogs={dailyLogs}
                hevyWorkouts={hevyWorkouts}
                onSaveRules={onSaveLocalBrainRules}
              />
            ),
          },
          {
            id: 'ui-adaptation-panel',
            node: (
              <UiAdaptationPanel
                uiAdaptation={uiAdaptation}
                onUpdateAdaptation={onUpdateUiAdaptation}
                onResetAdaptation={onResetUiAdaptation}
                onJumpToModule={onJumpToModule}
              />
            ),
          },
        ]}
      />
    </section>
  );
}
