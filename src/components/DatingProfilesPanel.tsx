import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Link2,
  Loader2,
  Lock,
  Plus,
  Save,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AiToneMode,
  ChatMessage,
  DailyBiometricLog,
  DatingInteractionEffortLevel,
  DatingInteractionInitiator,
  DatingInteractionMeetupSuggestion,
  DatingProfile,
  DatingProfileInteraction,
  DatingProfileNote,
  HevyWorkout,
  LocalBrainRule,
  WebKnowledgeItem,
} from '../types/fitness';
import {
  EFFORT_LEVEL_LABELS,
  INITIATOR_LABELS,
  MEETUP_SUGGESTION_LABELS,
  computeReciprocitySummary,
  sortInteractionsNewestFirst,
} from '../utils/datingReciprocity';
import {
  PRESET_GREEN_FLAGS,
  PRESET_RED_FLAGS,
  addCustomFlagToTracker,
  computeReliabilityIndex,
  toggleFlagInTracker,
} from '../utils/datingFlags';
import {
  DEFAULT_GEMINI_APP_URL,
  askLiveAiCoach,
  appendGeminiSummaryToProfile,
  buildExternalGeminiPacket,
  resolveExternalGeminiTargetUrl,
  sanitizeExternalGeminiUrl,
  type ExternalGeminiPacketMode,
} from '../utils/liveAiCoach';
import { compressImageFile, saveImageToVault } from '../utils/imageVault';
import { retrieveRelevantRules } from '../utils/localBrain';
import { resourceGuard } from '../utils/resourceGuard';
import { decideExecutionPlan } from '../utils/smartRouter';
import { AiMessageMetaBar } from './AiMessageMetaBar';

export interface DatingAttachedImage {
  imageId: string;
  base64: string;
  mimeType: string;
  dataUrl: string;
  sizeKb: number;
}

export interface DatingProfilesPanelProps {
  profiles: DatingProfile[];
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts?: HevyWorkout[];
  geminiApiKey?: string;
  aiToneMode?: AiToneMode;
  autopilotEnabled?: boolean;
  localBrainRules?: LocalBrainRule[];
  webKnowledge?: WebKnowledgeItem[];
  onSaveProfile: (profile: DatingProfile) => Promise<void>;
  onDeleteProfile: (profileId: string) => Promise<void>;
  expandFlagsRadarSeq?: number;
  onOpenLightbox?: (src: string, caption?: string) => void;
  onSendImagesToCoach?: (imgs: DatingAttachedImage[], draftText: string) => void;
  onOpenGeminiChatImport?: (profileId?: string) => void;
}

const STAGE_OPTIONS = [
  'Запознанство',
  'Първи срещи',
  'Регулярни срещи',
  'Връзка',
  'Пауза / Архив',
];

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function DatingProfilesPanel({
  profiles,
  dailyLogs,
  hevyWorkouts = [],
  geminiApiKey = '',
  aiToneMode = 'human',
  autopilotEnabled = true,
  localBrainRules = [],
  webKnowledge = [],
  onSaveProfile,
  onDeleteProfile,
  expandFlagsRadarSeq = 0,
  onOpenLightbox,
  onSendImagesToCoach,
  onOpenGeminiChatImport,
}: DatingProfilesPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => profiles[0]?.id ?? null,
  );
  const [creatingNew, setCreatingNew] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newStage, setNewStage] = useState(STAGE_OPTIONS[0]);
  const [newChatUrl, setNewChatUrl] = useState('');
  const [newMemory, setNewMemory] = useState('');
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Selected profile editing state
  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === selectedId) ?? profiles[0] ?? null,
    [profiles, selectedId],
  );

  const [nameDraft, setNameDraft] = useState('');
  const [stageDraft, setStageDraft] = useState(STAGE_OPTIONS[0]);
  const [urlDraft, setUrlDraft] = useState('');
  const [memoryDraft, setMemoryDraft] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);

  // Situation draft & 0-API bridge controls
  const [situationDraft, setSituationDraft] = useState('');
  const [packetMode, setPacketMode] = useState<ExternalGeminiPacketMode>('update');
  const [requestSyncSummary, setRequestSyncSummary] = useState(true);
  const [bridgeToast, setBridgeToast] = useState<string | null>(null);
  const [inlineAiLoading, setInlineAiLoading] = useState(false);
  const [inlineAiError, setInlineAiError] = useState<string | null>(null);
  const inlineAiAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      inlineAiAbortRef.current?.abort();
    };
  }, []);

  // Image attachments (1-4 screenshots/photos, stored locally in IndexedDB)
  const [attachedImages, setAttachedImages] = useState<DatingAttachedImage[]>([]);
  const [imageDragOver, setImageDragOver] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  async function handleAskInlineProfileAi() {
    if (!activeProfile || inlineAiLoading) return;
    const cleanDraft = situationDraft.trim();
    if (!cleanDraft && attachedImages.length === 0) return;
    if (!geminiApiKey.trim()) {
      setInlineAiError(
        'Въведи Gemini API ключ в „API Ключ / Настройки“ горе или използвай „Отвори в Gemini Pro (0 API)“.',
      );
      return;
    }

    const questionText =
      cleanDraft || `Анализирай прикачените снимки в контекста на ${activeProfile.name} и предложи естествен следващ ход.`;

    setInlineAiError(null);
    setInlineAiLoading(true);
    const controller = new AbortController();
    inlineAiAbortRef.current = controller;

    try {
      const importantNotes = (activeProfile.notes ?? [])
        .filter((n) => n.important)
        .slice(0, 3)
        .map((n) => `- [${n.date}] ${n.text}`)
        .join('\n');

      const profileContext = [
        `ПРОФИЛ ЗА СОЦИАЛНА ДИНАМИКА: ${activeProfile.name} (Етап: ${activeProfile.stage})`,
        activeProfile.memoryContext.trim()
          ? `ПАМЕТ ЗА ${activeProfile.name}:\n${activeProfile.memoryContext.trim().slice(0, 2200)}`
          : '',
        importantNotes ? `ВАЖНИ БЕЛЕЖКИ:\n${importantNotes}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const matchedLocalRules = retrieveRelevantRules(
        questionText,
        'sexology_love',
        localBrainRules,
        8,
      );
      const plan = decideExecutionPlan(
        questionText,
        attachedImages.length > 0,
        matchedLocalRules,
        webKnowledge.filter((w) => w.domain === 'sexology_love').slice(0, 6),
        resourceGuard.getRouterResourceState(),
        {
          explicitDomain: 'sexology_love',
          autopilotEnabled,
        },
      );

      const priorHistory = (activeProfile.aiChatMessages ?? []).slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const result = await askLiveAiCoach({
        apiKey: geminiApiKey.trim(),
        mode: 'lover',
        question: questionText,
        history: priorHistory,
        dailyLogs,
        hevyWorkouts,
        localBrainRules,
        webKnowledge: webKnowledge.filter((w) => w.domain === 'sexology_love').slice(0, 6),
        expertDomain: 'sexology_love',
        images: attachedImages.map((img) => ({
          base64: img.base64,
          mimeType: img.mimeType,
        })),
        toneMode: aiToneMode,
        deepMode: plan.usedDeepMode,
        preferProModel: plan.preferProModel,
        extraContextBlock: profileContext,
        signal: controller.signal,
      });

      const now = new Date();
      const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const userMsg: ChatMessage = {
        id: `dp_u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: questionText,
        timestampHm: hm,
        createdAt: now.toISOString(),
      };
      const aiMsg: ChatMessage = {
        id: `dp_m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'model',
        text: result.answer,
        question: questionText,
        timestampHm: hm,
        createdAt: now.toISOString(),
        aiMeta: {
          usedGemini: true,
          modelName: result.modelUsed,
          fallbackUsed: result.fallbackUsed,
          toneUsed: result.toneUsed,
          routingTrace: {
            ...plan.routingTrace,
            usedLocalRulesCount: result.usedRuleIds?.length ?? matchedLocalRules.length,
            usedGemini: true,
          },
        },
      };

      const nextMessages = [...(activeProfile.aiChatMessages ?? []), userMsg, aiMsg].slice(-40);
      await onSaveProfile({
        ...activeProfile,
        aiChatMessages: nextMessages,
        updatedAt: now.toISOString(),
      });
      setSituationDraft('');
      setAttachedImages([]);
    } catch (err) {
      setInlineAiError(
        err instanceof Error ? err.message : 'Грешка при заявка към Gemini API.',
      );
    } finally {
      inlineAiAbortRef.current = null;
      setInlineAiLoading(false);
    }
  }

  // Paste summary from Gemini into profile memory
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [pasteSummaryDraft, setPasteSummaryDraft] = useState('');
  const [pastingBusy, setPastingBusy] = useState(false);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  // Quick note state
  const [noteDraft, setNoteDraft] = useState('');
  const [noteImportant, setNoteImportant] = useState(true);
  const [noteSaving, setNoteSaving] = useState(false);

  // Discrete chemistry & intimacy notes (collapsed by default)
  const [intimacyOpen, setIntimacyOpen] = useState(false);
  const [intimacyDraft, setIntimacyDraft] = useState('');
  const [savingIntimacy, setSavingIntimacy] = useState(false);
  const [intimacyFeedback, setIntimacyFeedback] = useState<string | null>(null);

  // Reciprocity & Effort Gauge quick-log state
  const [interactionInitiator, setInteractionInitiator] =
    useState<DatingInteractionInitiator>('mutual');
  const [interactionMeetup, setInteractionMeetup] =
    useState<DatingInteractionMeetupSuggestion>('none');
  const [interactionEffort, setInteractionEffort] =
    useState<DatingInteractionEffortLevel>('balanced');
  const [interactionNote, setInteractionNote] = useState('');
  const [interactionSaving, setInteractionSaving] = useState(false);

  // Green & Red Flags Radar (collapsible block per profile)
  const [flagsRadarOpen, setFlagsRadarOpen] = useState(
    () => expandFlagsRadarSeq > 0,
  );
  const [customFlagKind, setCustomFlagKind] = useState<'green' | 'red'>('green');
  const [customFlagDraft, setCustomFlagDraft] = useState('');
  const [flagSaving, setFlagSaving] = useState(false);

  const orderedInteractions = useMemo(
    () => sortInteractionsNewestFirst(activeProfile?.interactions ?? []),
    [activeProfile?.interactions],
  );
  const reciprocity = useMemo(
    () => computeReciprocitySummary(activeProfile?.interactions ?? []),
    [activeProfile?.interactions],
  );
  const reliability = useMemo(
    () => computeReliabilityIndex(activeProfile?.flagsTracker),
    [activeProfile?.flagsTracker],
  );

  useEffect(() => {
    if (!selectedId && profiles[0]) {
      setSelectedId(profiles[0].id);
    } else if (selectedId && !profiles.some((p) => p.id === selectedId)) {
      setSelectedId(profiles[0]?.id ?? null);
    }
  }, [profiles, selectedId]);

  useEffect(() => {
    if (expandFlagsRadarSeq > 0) {
      setFlagsRadarOpen(true);
    }
  }, [expandFlagsRadarSeq]);

  useEffect(() => {
    setIntimacyOpen(false);
    setIntimacyFeedback(null);
    setCustomFlagDraft('');
  }, [activeProfile?.id]);

  useEffect(() => {
    if (!activeProfile) return;
    setNameDraft(activeProfile.name);
    setStageDraft(activeProfile.stage || STAGE_OPTIONS[0]);
    setUrlDraft(activeProfile.externalGeminiChatUrl ?? '');
    setMemoryDraft(activeProfile.memoryContext ?? '');
    setIntimacyDraft(activeProfile.intimacyNotes ?? '');
    setSettingsFeedback(null);
    setPasteFeedback(null);
  }, [
    activeProfile?.id,
    activeProfile?.name,
    activeProfile?.stage,
    activeProfile?.externalGeminiChatUrl,
    activeProfile?.memoryContext,
    activeProfile?.intimacyNotes,
  ]);

  async function handleCreateProfile(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      setCreateError('Въведи име на профила.');
      return;
    }
    const cleanUrl = sanitizeExternalGeminiUrl(newChatUrl);
    if (newChatUrl.trim() && !cleanUrl) {
      setCreateError('Въведи валиден линк (напр. https://gemini.google.com/app/...).');
      return;
    }

    setCreatingBusy(true);
    setCreateError(null);
    try {
      const created: DatingProfile = {
        id: `dp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        stage: newStage.trim() || STAGE_OPTIONS[0],
        memoryContext: newMemory.trim(),
        ...(cleanUrl ? { externalGeminiChatUrl: cleanUrl } : {}),
        updatedAt: new Date().toISOString(),
      };
      await onSaveProfile(created);
      setSelectedId(created.id);
      setCreatingNew(false);
      setNewName('');
      setNewStage(STAGE_OPTIONS[0]);
      setNewChatUrl('');
      setNewMemory('');
    } catch {
      setCreateError('Грешка при запис на профила в database.json.');
    } finally {
      setCreatingBusy(false);
    }
  }

  async function handleSaveProfileDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProfile) return;
    const cleanName = nameDraft.trim();
    if (!cleanName) {
      setSettingsFeedback('Името не може да е празно.');
      return;
    }
    const cleanUrl = sanitizeExternalGeminiUrl(urlDraft);
    if (urlDraft.trim() && !cleanUrl) {
      setSettingsFeedback(
        'Невалиден URL. Използвай линк от вида https://gemini.google.com/app/...',
      );
      return;
    }

    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const next: DatingProfile = {
        ...activeProfile,
        name: cleanName,
        stage: stageDraft.trim() || STAGE_OPTIONS[0],
        memoryContext: memoryDraft.trim(),
        ...(cleanUrl ? { externalGeminiChatUrl: cleanUrl } : {}),
        updatedAt: new Date().toISOString(),
      };
      if (!cleanUrl) {
        delete next.externalGeminiChatUrl;
      }
      await onSaveProfile(next);
      setSettingsFeedback('Профилът и Gemini линкът са запазени в database.json.');
    } catch {
      setSettingsFeedback('Грешка при запис в database.json.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveIntimacyNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProfile) return;
    setSavingIntimacy(true);
    setIntimacyFeedback(null);
    try {
      const cleaned = intimacyDraft.trim();
      const next: DatingProfile = {
        ...activeProfile,
        ...(cleaned ? { intimacyNotes: cleaned } : {}),
        updatedAt: new Date().toISOString(),
      };
      if (!cleaned) {
        delete next.intimacyNotes;
      }
      await onSaveProfile(next);
      setIntimacyFeedback('Картата на химията е запазена локално в database.json.');
    } catch {
      setIntimacyFeedback('Грешка при запис в database.json.');
    } finally {
      setSavingIntimacy(false);
    }
  }

  async function handleAttachImageFiles(files: FileList | File[]) {
    const fileArray = Array.from(files).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (fileArray.length === 0) return;

    const remainingSlots = Math.max(0, 4 - attachedImages.length);
    if (remainingSlots === 0) {
      setImageUploadError('Можеш да прикачиш до 4 снимки едновременно.');
      return;
    }

    setImageUploadError(null);
    const toProcess = fileArray.slice(0, remainingSlots);
    const added: DatingAttachedImage[] = [];

    for (const file of toProcess) {
      try {
        const compressed = await compressImageFile(file);
        const saved = await saveImageToVault({
          base64: compressed.base64,
          mimeType: compressed.mimeType,
          width: compressed.width,
          height: compressed.height,
          sizeKb: compressed.sizeKb,
          label: 'Лично / Отношения',
        });
        added.push({
          imageId: saved.id,
          base64: compressed.base64,
          mimeType: compressed.mimeType,
          dataUrl: `data:${compressed.mimeType};base64,${compressed.base64}`,
          sizeKb: compressed.sizeKb,
        });
      } catch {
        setImageUploadError('Грешка при обработката на снимката.');
      }
    }

    if (added.length > 0) {
      setAttachedImages((prev) => [...prev, ...added].slice(0, 4));
    }
  }

  function handleSituationPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedImages: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) pastedImages.push(file);
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      void handleAttachImageFiles(pastedImages);
    }
  }

  function handleSendAttachedToCoach() {
    if (!activeProfile || !onSendImagesToCoach || attachedImages.length === 0) {
      return;
    }
    const baseText = situationDraft.trim()
      ? `Профил „${activeProfile.name}“ (${activeProfile.stage}): ${situationDraft.trim()}`
      : `Профил „${activeProfile.name}“ (${activeProfile.stage}): Анализирай прикачения скрийншот/снимка и дай конкретен отговор и оценка на динамиката.`;
    onSendImagesToCoach(attachedImages, baseText);
    setAttachedImages([]);
  }

  async function handleOpenInExternalGemini() {
    if (!activeProfile) return;
    const effectiveProfile: DatingProfile = {
      ...activeProfile,
      name: nameDraft.trim() || activeProfile.name,
      stage: stageDraft.trim() || activeProfile.stage,
      memoryContext: memoryDraft,
      externalGeminiChatUrl:
        sanitizeExternalGeminiUrl(urlDraft) ?? activeProfile.externalGeminiChatUrl,
    };

    const packet = buildExternalGeminiPacket({
      type: 'dating',
      mode: packetMode,
      dailyLogs,
      profile: effectiveProfile,
      userDraftText: situationDraft,
      requestSyncSummary,
    });

    const targetUrl = resolveExternalGeminiTargetUrl(
      effectiveProfile.externalGeminiChatUrl,
    );

    const copyPromise = copyTextSafe(packet);
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    await copyPromise;

    const toastMessage =
      attachedImages.length > 0
        ? 'Промптът е копиран — натисни Ctrl+V в Gemini Pro, за да добавиш и снимката.'
        : 'Контекстът е копиран! Натисни Ctrl + V в отворения Gemini чат.';

    setBridgeToast(toastMessage);
    window.setTimeout(() => {
      setBridgeToast((prev) => (prev === toastMessage ? null : prev));
    }, 6000);
  }

  async function handleOpenPasteSummary() {
    setPasteFeedback(null);
    setPasteBoxOpen((prev) => !prev);
    if (!pasteBoxOpen) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
          const clip = (await navigator.clipboard.readText()).trim();
          if (clip && !pasteSummaryDraft.trim()) {
            setPasteSummaryDraft(clip);
          }
        }
      } catch {
        // User can paste manually with Ctrl+V
      }
    }
  }

  async function handleSavePastedSummary(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProfile || !pasteSummaryDraft.trim()) return;
    setPastingBusy(true);
    setPasteFeedback(null);
    try {
      const baseProfile: DatingProfile = {
        ...activeProfile,
        memoryContext: memoryDraft,
      };
      const updated = appendGeminiSummaryToProfile(
        baseProfile,
        pasteSummaryDraft.trim(),
        getLocalTodayIso(),
      );
      await onSaveProfile(updated);
      setMemoryDraft(updated.memoryContext);
      setPasteSummaryDraft('');
      setPasteBoxOpen(false);
      setPasteFeedback('Резюмето от Gemini е запазено в паметта и бележките.');
    } catch {
      setPasteFeedback('Грешка при запазване на резюмето.');
    } finally {
      setPastingBusy(false);
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProfile || !noteDraft.trim()) return;
    setNoteSaving(true);
    try {
      const newNote: DatingProfileNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        date: getLocalTodayIso(),
        text: noteDraft.trim(),
        important: noteImportant,
        source: 'manual',
      };
      await onSaveProfile({
        ...activeProfile,
        notes: [newNote, ...(activeProfile.notes ?? [])],
        updatedAt: new Date().toISOString(),
      });
      setNoteDraft('');
    } finally {
      setNoteSaving(false);
    }
  }

  async function handleToggleNoteImportant(noteId: string) {
    if (!activeProfile) return;
    const nextNotes = (activeProfile.notes ?? []).map((n) =>
      n.id === noteId ? { ...n, important: !n.important } : n,
    );
    await onSaveProfile({
      ...activeProfile,
      notes: nextNotes,
      updatedAt: new Date().toISOString(),
    });
  }

  async function handleDeleteNote(noteId: string) {
    if (!activeProfile) return;
    const nextNotes = (activeProfile.notes ?? []).filter((n) => n.id !== noteId);
    await onSaveProfile({
      ...activeProfile,
      notes: nextNotes.length > 0 ? nextNotes : undefined,
      updatedAt: new Date().toISOString(),
    });
  }

  async function handleAddInteraction(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProfile) return;
    setInteractionSaving(true);
    try {
      const cleanNote = interactionNote.trim();
      const newInteraction: DatingProfileInteraction = {
        id: `int_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        date: getLocalTodayIso(),
        initiator: interactionInitiator,
        suggestedMeetup: interactionMeetup,
        effortLevel: interactionEffort,
        ...(cleanNote ? { note: cleanNote } : {}),
      };
      await onSaveProfile({
        ...activeProfile,
        interactions: [newInteraction, ...(activeProfile.interactions ?? [])],
        updatedAt: new Date().toISOString(),
      });
      setInteractionNote('');
    } finally {
      setInteractionSaving(false);
    }
  }

  async function handleDeleteInteraction(interactionId: string) {
    if (!activeProfile) return;
    const nextInteractions = (activeProfile.interactions ?? []).filter(
      (i) => i.id !== interactionId,
    );
    await onSaveProfile({
      ...activeProfile,
      interactions: nextInteractions.length > 0 ? nextInteractions : undefined,
      updatedAt: new Date().toISOString(),
    });
  }

  async function handleToggleFlag(kind: 'green' | 'red', flagText: string) {
    if (!activeProfile || flagSaving) return;
    setFlagSaving(true);
    try {
      const nextTracker = toggleFlagInTracker(
        activeProfile.flagsTracker,
        kind,
        flagText,
      );
      const nextProfile: DatingProfile = {
        ...activeProfile,
        ...(nextTracker ? { flagsTracker: nextTracker } : {}),
        updatedAt: new Date().toISOString(),
      };
      if (!nextTracker) {
        delete nextProfile.flagsTracker;
      }
      await onSaveProfile(nextProfile);
    } finally {
      setFlagSaving(false);
    }
  }

  async function handleAddCustomFlag(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProfile || flagSaving || !customFlagDraft.trim()) return;
    setFlagSaving(true);
    try {
      const nextTracker = addCustomFlagToTracker(
        activeProfile.flagsTracker,
        customFlagKind,
        customFlagDraft.trim(),
      );
      const nextProfile: DatingProfile = {
        ...activeProfile,
        ...(nextTracker ? { flagsTracker: nextTracker } : {}),
        updatedAt: new Date().toISOString(),
      };
      if (!nextTracker) {
        delete nextProfile.flagsTracker;
      }
      await onSaveProfile(nextProfile);
      setCustomFlagDraft('');
    } finally {
      setFlagSaving(false);
    }
  }

  async function handleDeleteActiveProfile() {
    if (!activeProfile) return;
    const idToDelete = activeProfile.id;
    await onDeleteProfile(idToDelete);
  }

  return (
    <div
      data-testid="dating-profiles-panel"
      data-module-id="dating-profiles"
      className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      {/* Лява колона: Списък с профили */}
      <aside className="space-y-3 lg:col-span-4">
        <div className="rounded-2xl border border-white/10 bg-[#0F141F] p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Users
                className="h-4 w-4 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-white">
                Профили ({profiles.length})
              </h2>
            </div>
            <button
              type="button"
              data-testid="dating-new-profile-btn"
              onClick={() => {
                setCreatingNew((prev) => !prev);
                setCreateError(null);
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              {creatingNew ? (
                <>
                  <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Отказ</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Нов профил</span>
                </>
              )}
            </button>
          </div>

          {creatingNew && (
            <form
              onSubmit={handleCreateProfile}
              data-testid="dating-create-profile-form"
              className="mt-3 space-y-2.5 rounded-xl border border-white/10 bg-[#131924] p-3.5"
            >
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Име
                </label>
                <input
                  type="text"
                  data-testid="dating-new-name-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="напр. Елена"
                  className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Етап
                </label>
                <select
                  data-testid="dating-new-stage-select"
                  value={newStage}
                  onChange={(e) => setNewStage(e.target.value)}
                  className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
                >
                  {STAGE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Линк към Gemini чат (по избор)
                </label>
                <input
                  type="url"
                  data-testid="dating-new-url-input"
                  value={newChatUrl}
                  onChange={(e) => setNewChatUrl(e.target.value)}
                  placeholder="https://gemini.google.com/app/..."
                  className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-3 font-mono text-[11px] text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Начална памет / контекст (по избор)
                </label>
                <textarea
                  rows={2}
                  data-testid="dating-new-memory-input"
                  value={newMemory}
                  onChange={(e) => setNewMemory(e.target.value)}
                  placeholder="Къде се запознахте, интереси, важни детайли…"
                  className="w-full resize-y rounded-lg border border-white/15 bg-[#0F141F] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {createError && (
                <p className="text-[11px] font-medium text-rose-300">
                  {createError}
                </p>
              )}

              <button
                type="submit"
                data-testid="dating-create-submit-btn"
                disabled={creatingBusy}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{creatingBusy ? 'Запис…' : 'Създай профил'}</span>
              </button>
            </form>
          )}

          {profiles.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs text-slate-400">
                Все още нямаш добавени профили. Създай профил, за да свържеш
                личния ѝ Gemini Pro чат (0 API) и да пазиш контекст в{' '}
                <code className="font-mono text-slate-300">database.json</code>.
              </p>
              {onOpenGeminiChatImport && (
                <button
                  type="button"
                  data-testid="dating-empty-gemini-import-btn"
                  onClick={() => onOpenGeminiChatImport(undefined)}
                  className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition-colors hover:border-amber-300/60 hover:bg-amber-500/25 hover:text-white whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                  <span>Импортирай чат от Gemini (.txt / текст)</span>
                </button>
              )}
            </div>
          ) : (
            <div className="mt-3 space-y-1.5">
              {profiles.map((profile) => {
                const isSelected = activeProfile?.id === profile.id;
                const hasUrl = Boolean(profile.externalGeminiChatUrl);
                const profileRec =
                  profile.interactions && profile.interactions.length > 0
                    ? computeReciprocitySummary(profile.interactions)
                    : null;
                const profileRel = computeReliabilityIndex(profile.flagsTracker);
                return (
                  <button
                    key={profile.id}
                    type="button"
                    data-testid={`dating-profile-item-${profile.id}`}
                    onClick={() => setSelectedId(profile.id)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--accent)]/60 bg-[var(--accent)]/12 text-white'
                        : 'border-white/[0.07] bg-[#131924] text-slate-300 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">
                        {profile.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {profileRec?.shouldPullHandbrake && (
                          <AlertTriangle
                            className="h-3.5 w-3.5 text-amber-400 shrink-0"
                            aria-label="3 поредни хода са само от теб"
                          />
                        )}
                        {hasUrl && (
                          <Link2
                            className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                            aria-label="Свързан Gemini чат"
                          />
                        )}
                      </div>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="truncate">
                        {profile.stage}
                        {profileRel.score !== null && (
                          <span
                            className={`ml-1.5 font-semibold ${
                              profileRel.tier === 'high'
                                ? 'text-emerald-300'
                                : profileRel.tier === 'mixed'
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                            }`}
                          >
                            · {profileRel.score}% {profileRel.shortLabel}
                          </span>
                        )}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        {profileRec
                          ? `${profileRec.mySharePct}/${profileRec.herSharePct} · `
                          : ''}
                        {profile.notes?.length ?? 0} бел.
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Дясна колона: Активен профил + Мост към Gemini Pro (0 API) */}
      <div className="space-y-4 lg:col-span-8">
        {!activeProfile ? (
          <div className="rounded-2xl border border-white/10 bg-[#0F141F] px-6 py-14 text-center">
            <Users
              className="mx-auto h-8 w-8 text-slate-500"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-base font-semibold text-white">
              Социална динамика · Профили и Gemini Pro мост (0 API)
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
              Всеки профил пази своя етап, памет, важни бележки и директен линк
              към отделния чат в{' '}
              <code className="font-mono text-slate-300">gemini.google.com</code>
              . При 1 клик сайтът копира контекста + твоето днешно състояние и
              отваря чата.
            </p>
            <button
              type="button"
              onClick={() => setCreatingNew(true)}
              className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Добави първи профил</span>
            </button>
          </div>
        ) : (
          <>
            {/* Блок 1: Бърз Мост към Gemini Pro (0 API) за този профил */}
            <div className="rounded-2xl border border-emerald-500/25 bg-[#0F141F] p-5">
              <div className="flex flex-col gap-3 border-b border-white/[0.08] pb-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h3 className="text-sm font-semibold text-white">
                      Мост към Gemini Pro чат · {activeProfile.name}
                    </h3>
                    <span className="text-xs text-slate-400">
                      ({activeProfile.stage})
                    </span>
                    <span
                      data-testid="dating-stage-reliability-indicator"
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        reliability.tier === 'high'
                          ? 'text-emerald-300'
                          : reliability.tier === 'mixed'
                            ? 'text-amber-300'
                            : reliability.tier === 'risk'
                              ? 'text-rose-300'
                              : 'text-slate-400'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          reliability.tier === 'high'
                            ? 'bg-emerald-400'
                            : reliability.tier === 'mixed'
                              ? 'bg-amber-400'
                              : reliability.tier === 'risk'
                                ? 'bg-rose-400'
                                : 'bg-slate-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        {reliability.score !== null
                          ? `${reliability.score}% · ${reliability.label}`
                          : 'Радар: без сигнали'}
                      </span>
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Копира профила + днешното ти физическо/ментално състояние и
                    отваря чата (0 API токена).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  {onOpenGeminiChatImport && (
                    <button
                      type="button"
                      data-testid="dating-open-gemini-import-btn"
                      onClick={() => onOpenGeminiChatImport(activeProfile.id)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition-colors hover:border-amber-300/60 hover:bg-amber-500/25 hover:text-white whitespace-nowrap shrink-0"
                    >
                      <FileText
                        className="h-3.5 w-3.5 text-amber-300 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Импортирай чат от Gemini (.txt / текст)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="dating-paste-summary-toggle"
                    onClick={() => void handleOpenPasteSummary()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-400/60 hover:text-white whitespace-nowrap shrink-0"
                  >
                    <ClipboardPaste
                      className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Постави резюме от Gemini в паметта</span>
                  </button>
                </div>
              </div>

              {/* Inline форма за поставяне на резюме от Gemini обратно в паметта */}
              {pasteBoxOpen && (
                <form
                  onSubmit={handleSavePastedSummary}
                  data-testid="dating-paste-summary-form"
                  className="mt-3.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 space-y-2.5"
                >
                  <label className="block text-xs font-semibold text-emerald-200">
                    Постави 2–3 реда резюме от Gemini Pro (ще се добави в
                    паметта и важните бележки):
                  </label>
                  <textarea
                    rows={3}
                    data-testid="dating-paste-summary-input"
                    value={pasteSummaryDraft}
                    onChange={(e) => setPasteSummaryDraft(e.target.value)}
                    placeholder="Натисни Ctrl + V с резюмето от Gemini…"
                    className="w-full resize-y rounded-lg border border-white/15 bg-[#0F141F] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      data-testid="dating-paste-summary-save-btn"
                      disabled={pastingBusy || !pasteSummaryDraft.trim()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-45"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {pastingBusy ? 'Запис…' : 'Запази в паметта'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPasteBoxOpen(false)}
                      className="inline-flex h-9 items-center rounded-lg border border-white/12 bg-[#131924] px-3 text-xs font-medium text-slate-300 hover:text-white"
                    >
                      Затвори
                    </button>
                  </div>
                </form>
              )}

              {pasteFeedback && (
                <p
                  role="status"
                  data-testid="dating-paste-feedback"
                  className="mt-3 text-xs font-medium text-emerald-300"
                >
                  {pasteFeedback}
                </p>
              )}

              {/* Поле за текуща ситуация / въпрос + снимки (📷 / Drag & Drop / Ctrl+V) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setImageDragOver(true);
                }}
                onDragLeave={() => setImageDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setImageDragOver(false);
                  if (e.dataTransfer?.files?.length) {
                    void handleAttachImageFiles(e.dataTransfer.files);
                  }
                }}
                className={`mt-4 space-y-3 rounded-xl transition-colors ${
                  imageDragOver
                    ? 'ring-2 ring-emerald-400/70 bg-emerald-950/20 p-2'
                    : ''
                }`}
              >
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  data-testid="dating-image-file-input"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void handleAttachImageFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />

                {attachedImages.length > 0 && (
                  <div
                    data-testid="dating-attached-thumbnails"
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#131924] p-2.5"
                  >
                    {attachedImages.map((img, idx) => (
                      <div
                        key={img.imageId}
                        className="relative h-16 w-16 overflow-hidden rounded-lg border border-white/15 bg-black/40"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLightbox?.(
                              img.dataUrl,
                              `Скрийншот ${idx + 1} · ${activeProfile.name}`,
                            )
                          }
                          aria-label={`Преглед на прикачена снимка ${idx + 1}`}
                          className="h-full w-full"
                        >
                          <img
                            src={img.dataUrl}
                            alt={`Прикачена снимка ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                        <button
                          type="button"
                          data-testid={`dating-remove-image-${idx}`}
                          onClick={() =>
                            setAttachedImages((prev) =>
                              prev.filter((item) => item.imageId !== img.imageId),
                            )
                          }
                          aria-label="Премахни снимката"
                          className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/80 text-white hover:bg-rose-600"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-slate-400">
                        {attachedImages.length}/4 снимки
                      </span>
                      {onSendImagesToCoach && (
                        <button
                          type="button"
                          data-testid="dating-analyze-screenshot-coach-btn"
                          onClick={handleSendAttachedToCoach}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25 hover:text-white whitespace-nowrap"
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Анализирай с AI Коуча</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {imageUploadError && (
                  <p className="text-xs text-rose-300">{imageUploadError}</p>
                )}

                <textarea
                  rows={3}
                  data-testid="dating-situation-input"
                  value={situationDraft}
                  onChange={(e) => setSituationDraft(e.target.value)}
                  onPaste={handleSituationPaste}
                  placeholder={`Опиши ситуацията, полученото съобщение или постави скрийншот с Ctrl+V за ${activeProfile.name}…`}
                  aria-label="Ситуация или въпрос за профила"
                  className="w-full resize-y rounded-xl border border-white/12 bg-[#131924] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />

                {/* Контроли за 0 API мост: снимка + превключвател + отметка + главен бутон */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      data-testid="dating-attach-image-btn"
                      onClick={() => imageInputRef.current?.click()}
                      disabled={attachedImages.length >= 4}
                      title="Прикачи скрийншот или снимка (или Ctrl+V / Drag & Drop)"
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-400/50 hover:text-white disabled:opacity-40 whitespace-nowrap"
                    >
                      <Camera className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                      <span>Снимка ({attachedImages.length}/4)</span>
                    </button>

                    <div
                      role="group"
                      aria-label="Обем на контекста за Gemini Pro"
                      className="inline-flex rounded-lg border border-white/12 bg-[#131924] p-0.5"
                    >
                      <button
                        type="button"
                        data-testid="dating-bridge-mode-update"
                        aria-pressed={packetMode === 'update'}
                        onClick={() => setPacketMode('update')}
                        className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          packetMode === 'update'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Само новото
                      </button>
                      <button
                        type="button"
                        data-testid="dating-bridge-mode-full"
                        aria-pressed={packetMode === 'full'}
                        onClick={() => setPacketMode('full')}
                        className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          packetMode === 'full'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Пълен контекст
                      </button>
                    </div>

                    <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-2 text-xs text-slate-300 select-none">
                      <input
                        type="checkbox"
                        data-testid="dating-bridge-sync-summary"
                        checked={requestSyncSummary}
                        onChange={(e) => setRequestSyncSummary(e.target.checked)}
                        className="h-4 w-4 rounded border-white/25 bg-[#131924] accent-emerald-500"
                      />
                      <span>+ искай кратко резюме</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="dating-inline-ai-btn"
                      disabled={
                        inlineAiLoading ||
                        (!situationDraft.trim() && attachedImages.length === 0)
                      }
                      onClick={() => void handleAskInlineProfileAi()}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      {inlineAiLoading ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                          <span>Мисля…</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Бърз AI съвет</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      data-testid="dating-open-gemini-btn"
                      onClick={() => void handleOpenInExternalGemini()}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-300 hover:bg-emerald-500/25 hover:text-white whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Отвори в Gemini Pro (0 API)</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {inlineAiError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/35 bg-rose-950/35 px-3.5 py-2 text-xs text-rose-200"
                  >
                    {inlineAiError}
                  </div>
                )}

                {bridgeToast && (
                  <div
                    role="status"
                    data-testid="dating-bridge-toast"
                    className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/45 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
                  >
                    <Check
                      className="h-4 w-4 text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{bridgeToast}</span>
                  </div>
                )}

                {/* Директен AI чат за профила с видим Gemini модел и Автопилот бадж */}
                {(activeProfile.aiChatMessages ?? []).length > 0 && (
                  <div
                    data-testid="dating-inline-ai-history"
                    className="space-y-3 border-t border-white/10 pt-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-300">
                        AI съвети за {activeProfile.name} (
                        {(activeProfile.aiChatMessages ?? []).filter((m) => m.role === 'model').length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void onSaveProfile({
                            ...activeProfile,
                            aiChatMessages: undefined,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="text-[11px] text-slate-500 hover:text-rose-300"
                      >
                        Изчисти чата
                      </button>
                    </div>

                    <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                      {(activeProfile.aiChatMessages ?? []).map((msg) => (
                        <div
                          key={msg.id}
                          className={`rounded-xl border p-3 text-xs space-y-2 ${
                            msg.role === 'user'
                              ? 'border-white/10 bg-[#131924] text-slate-200'
                              : 'border-indigo-400/20 bg-[#0B1019] text-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="font-semibold">
                              {msg.role === 'user' ? 'Ти' : `AI Коуч · ${activeProfile.name}`}
                            </span>
                            {msg.timestampHm && (
                              <span className="font-mono">{msg.timestampHm}</span>
                            )}
                          </div>
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                          {msg.role === 'model' && (
                            <AiMessageMetaBar aiMeta={msg.aiMeta} messageId={msg.id} />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Блок 1.5: Измерител на реципрочността (Reciprocity & Effort Gauge) */}
            <section
              data-testid="dating-reciprocity-gauge"
              data-module-id="dating-reciprocity-gauge"
              aria-label="Измерител на реципрочността"
              className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.08] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Scale
                      className="h-4 w-4 text-[var(--accent-text)] shrink-0"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-white">
                      Измерител на реципрочността · {activeProfile.name}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Следи реалния баланс на инициатива и инвестиция при важни контакти и срещи.
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap shrink-0">
                  <span
                    className={`font-semibold ${
                      reciprocity.status === 'over_investing'
                        ? 'text-rose-300'
                        : reciprocity.status === 'slightly_me'
                          ? 'text-amber-300'
                          : reciprocity.status === 'balanced' ||
                              reciprocity.status === 'her_leading'
                            ? 'text-emerald-300'
                            : 'text-slate-400'
                    }`}
                  >
                    {reciprocity.statusLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {reciprocity.totalCount} ходове
                  </span>
                </div>
              </div>

              {/* Предупредителен банер при 3+ поредни хода само от потребителя или chasing */}
              {reciprocity.shouldPullHandbrake && reciprocity.handbrakeMessage && (
                <div
                  role="alert"
                  data-testid="reciprocity-handbrake-warning"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-400/50 bg-amber-950/35 px-3.5 py-3 text-xs font-semibold text-amber-100"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 text-amber-300 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{reciprocity.handbrakeMessage}</span>
                </div>
              )}

              {/* Визуален индикатор за баланса на инвестиция */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span
                    data-testid="reciprocity-balance-text"
                    className="font-mono text-sm font-bold tabular-nums text-white"
                  >
                    {reciprocity.mySharePct}% Ти / {reciprocity.herSharePct}% Тя
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {reciprocity.totalCount > 0
                      ? `Инициатива: ${reciprocity.initiatorCounts.me} ти · ${reciprocity.initiatorCounts.mutual} взаимно · ${reciprocity.initiatorCounts.her} тя`
                      : 'Цел: 45–55% баланс'}
                  </span>
                </div>

                <div
                  role="img"
                  aria-label={`Баланс на инвестицията: ${reciprocity.mySharePct}% Ти срещу ${reciprocity.herSharePct}% Тя`}
                  className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
                >
                  <div
                    className={`h-full transition-all duration-200 ${
                      reciprocity.status === 'over_investing'
                        ? 'bg-rose-400'
                        : reciprocity.status === 'slightly_me'
                          ? 'bg-amber-400'
                          : 'bg-[var(--accent)]'
                    }`}
                    style={{ width: `${reciprocity.mySharePct}%` }}
                  />
                  <div
                    className="h-full bg-emerald-400/85 transition-all duration-200"
                    style={{ width: `${reciprocity.herSharePct}%` }}
                  />
                </div>

                <p className="text-xs text-slate-300">
                  {reciprocity.summaryText}
                </p>
              </div>

              {/* Компактна лента с 3 бързи групи бутони за запис */}
              <form
                onSubmit={handleAddInteraction}
                data-testid="reciprocity-log-form"
                className="space-y-3 border-t border-white/[0.08] pt-4"
              >
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {/* Група 1: Кой инициира? */}
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-slate-300">
                      Кой инициира?
                    </span>
                    <div
                      role="group"
                      aria-label="Кой инициира?"
                      className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#131924] p-0.5"
                    >
                      {(['me', 'her', 'mutual'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          data-testid={`rec-initiator-${opt}`}
                          aria-pressed={interactionInitiator === opt}
                          onClick={() => setInteractionInitiator(opt)}
                          className={`min-h-[34px] rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                            interactionInitiator === opt
                              ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                              : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          {INITIATOR_LABELS[opt]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Група 2: Кой предложи среща? */}
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-slate-300">
                      Кой предложи среща?
                    </span>
                    <div
                      role="group"
                      aria-label="Кой предложи среща?"
                      className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#131924] p-0.5"
                    >
                      {(['me', 'her', 'none'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          data-testid={`rec-meetup-${opt}`}
                          aria-pressed={interactionMeetup === opt}
                          onClick={() => setInteractionMeetup(opt)}
                          className={`min-h-[34px] rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                            interactionMeetup === opt
                              ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                              : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          {MEETUP_SUGGESTION_LABELS[opt]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Група 3: Твоята инвестиция */}
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-slate-300">
                      Твоята инвестиция
                    </span>
                    <div
                      role="group"
                      aria-label="Твоята инвестиция"
                      className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#131924] p-0.5"
                    >
                      {(['low', 'balanced', 'chasing'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          data-testid={`rec-effort-${opt}`}
                          aria-pressed={interactionEffort === opt}
                          onClick={() => setInteractionEffort(opt)}
                          className={`min-h-[34px] rounded-md px-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                            interactionEffort === opt
                              ? opt === 'chasing'
                                ? 'bg-rose-500/85 text-white'
                                : 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                              : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          {EFFORT_LEVEL_LABELS[opt]}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    data-testid="rec-note-input"
                    value={interactionNote}
                    onChange={(e) => setInteractionNote(e.target.value)}
                    placeholder="Кратка бележка за контакта/срещата (по избор)…"
                    className="h-9 flex-1 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="rec-submit-btn"
                    disabled={interactionSaving}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{interactionSaving ? 'Запис…' : 'Запиши контакт'}</span>
                  </button>
                </div>
              </form>

              {/* Последни записани контакти */}
              {orderedInteractions.length > 0 && (
                <ul
                  data-testid="reciprocity-history-list"
                  className="divide-y divide-white/[0.07] border-t border-white/[0.07]"
                >
                  {orderedInteractions.slice(0, 6).map((item) => (
                    <li
                      key={item.id}
                      data-testid={`rec-item-${item.id}`}
                      className="flex items-start justify-between gap-3 py-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          <span className="font-mono tabular-nums text-slate-300">
                            {item.date}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Инициира:{' '}
                            <strong
                              className={
                                item.initiator === 'her'
                                  ? 'text-emerald-300'
                                  : item.initiator === 'me'
                                    ? 'text-amber-200'
                                    : 'text-slate-200'
                              }
                            >
                              {INITIATOR_LABELS[item.initiator]}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Среща: {MEETUP_SUGGESTION_LABELS[item.suggestedMeetup]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              item.effortLevel === 'chasing'
                                ? 'font-semibold text-rose-300'
                                : 'text-slate-300'
                            }
                          >
                            {EFFORT_LEVEL_LABELS[item.effortLevel]}
                          </span>
                        </div>
                        {item.note && (
                          <p className="text-xs text-slate-200">{item.note}</p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDeleteInteraction(item.id)}
                        aria-label="Изтрий записа за контакт"
                        className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-200 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Блок 1.75: Радар за Зелени и Червени флагове (сгъваем блок) */}
            <section
              data-testid="dating-flags-radar"
              data-module-id="dating-flags-radar"
              aria-label="Радар: Надеждност и Сигнали"
              className="rounded-2xl border border-white/10 bg-[#0F141F] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Flag
                      className={`h-4 w-4 shrink-0 ${
                        reliability.tier === 'high'
                          ? 'text-emerald-400'
                          : reliability.tier === 'mixed'
                            ? 'text-amber-400'
                            : reliability.tier === 'risk'
                              ? 'text-rose-400'
                              : 'text-[var(--accent-text)]'
                      }`}
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-white">
                      Радар: Надеждност и Сигнали · {activeProfile.name}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                    <span
                      data-testid="dating-reliability-score"
                      className={`font-mono font-bold tabular-nums ${
                        reliability.tier === 'high'
                          ? 'text-emerald-300'
                          : reliability.tier === 'mixed'
                            ? 'text-amber-300'
                            : reliability.tier === 'risk'
                              ? 'text-rose-300'
                              : 'text-slate-400'
                      }`}
                    >
                      {reliability.score !== null
                        ? `Индекс на надеждност: ${reliability.score}%`
                        : 'Индекс на надеждност: —'}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span
                      data-testid="dating-reliability-label"
                      className={`font-semibold ${
                        reliability.tier === 'high'
                          ? 'text-emerald-200'
                          : reliability.tier === 'mixed'
                            ? 'text-amber-200'
                            : reliability.tier === 'risk'
                              ? 'text-rose-200'
                              : 'text-slate-400'
                      }`}
                    >
                      {reliability.label}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      <span className="text-emerald-300">
                        +{reliability.greenCount} зелени
                      </span>{' '}
                      /{' '}
                      <span className="text-rose-300">
                        -{reliability.redCount} червени
                      </span>
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="dating-flags-radar-toggle-btn"
                  aria-expanded={flagsRadarOpen}
                  onClick={() => setFlagsRadarOpen((prev) => !prev)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white whitespace-nowrap shrink-0"
                >
                  {flagsRadarOpen ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Скрий</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Покажи</span>
                    </>
                  )}
                </button>
              </div>

              {/* Компактна прогрес лента (видима винаги при наличие на сигнали) */}
              {reliability.score !== null && (
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className={`h-full transition-all duration-200 ${
                      reliability.tier === 'high'
                        ? 'bg-emerald-400'
                        : reliability.tier === 'mixed'
                          ? 'bg-amber-400'
                          : 'bg-rose-400'
                    }`}
                    style={{ width: `${reliability.score}%` }}
                  />
                </div>
              )}

              {flagsRadarOpen && (() => {
                const activeGreens = activeProfile.flagsTracker?.greenFlags ?? [];
                const activeReds = activeProfile.flagsTracker?.redFlags ?? [];
                const presetGreenKeys = new Set(
                  PRESET_GREEN_FLAGS.map((f) => f.toLowerCase()),
                );
                const presetRedKeys = new Set(
                  PRESET_RED_FLAGS.map((f) => f.toLowerCase()),
                );
                const customGreens = activeGreens.filter(
                  (f) => !presetGreenKeys.has(f.toLowerCase()),
                );
                const customReds = activeReds.filter(
                  (f) => !presetRedKeys.has(f.toLowerCase()),
                );

                return (
                  <div
                    data-testid="dating-flags-radar-body"
                    className="mt-4 space-y-4 border-t border-white/[0.08] pt-4"
                  >
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Зелени флагове */}
                      <div className="space-y-2 rounded-xl border border-emerald-500/20 bg-emerald-950/15 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                            <ShieldCheck
                              className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Зелени флагове ({activeGreens.length})</span>
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Клик за добавяне/махане
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {PRESET_GREEN_FLAGS.map((flag) => {
                            const selected = activeGreens.some(
                              (item) => item.toLowerCase() === flag.toLowerCase(),
                            );
                            return (
                              <button
                                key={flag}
                                type="button"
                                disabled={flagSaving}
                                aria-pressed={selected}
                                data-testid={`green-flag-preset-${flag}`}
                                onClick={() => void handleToggleFlag('green', flag)}
                                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                                  selected
                                    ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100'
                                    : 'border-white/12 bg-[#131924] text-slate-300 hover:border-emerald-400/40 hover:text-white'
                                }`}
                              >
                                {selected ? (
                                  <Check
                                    className="h-3 w-3 text-emerald-300 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Plus
                                    className="h-3 w-3 text-slate-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>{flag}</span>
                              </button>
                            );
                          })}

                          {customGreens.map((flag) => (
                            <button
                              key={`custom-g-${flag}`}
                              type="button"
                              disabled={flagSaving}
                              onClick={() => void handleToggleFlag('green', flag)}
                              title="Премахни собствен зелен флаг"
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-emerald-400/70 bg-emerald-500/20 px-2.5 py-1 text-xs font-medium text-emerald-100 transition-colors hover:bg-emerald-500/30"
                            >
                              <span>{flag}</span>
                              <X className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Червени флагове */}
                      <div className="space-y-2 rounded-xl border border-rose-500/20 bg-rose-950/15 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                            <AlertTriangle
                              className="h-3.5 w-3.5 text-rose-400 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Червени флагове ({activeReds.length})</span>
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Клик за добавяне/махане
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {PRESET_RED_FLAGS.map((flag) => {
                            const selected = activeReds.some(
                              (item) => item.toLowerCase() === flag.toLowerCase(),
                            );
                            return (
                              <button
                                key={flag}
                                type="button"
                                disabled={flagSaving}
                                aria-pressed={selected}
                                data-testid={`red-flag-preset-${flag}`}
                                onClick={() => void handleToggleFlag('red', flag)}
                                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                                  selected
                                    ? 'border-rose-400/70 bg-rose-500/25 text-rose-100'
                                    : 'border-white/12 bg-[#131924] text-slate-300 hover:border-rose-400/40 hover:text-white'
                                }`}
                              >
                                {selected ? (
                                  <Check
                                    className="h-3 w-3 text-rose-300 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Plus
                                    className="h-3 w-3 text-slate-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>{flag}</span>
                              </button>
                            );
                          })}

                          {customReds.map((flag) => (
                            <button
                              key={`custom-r-${flag}`}
                              type="button"
                              disabled={flagSaving}
                              onClick={() => void handleToggleFlag('red', flag)}
                              title="Премахни собствен червен флаг"
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-rose-400/70 bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-100 transition-colors hover:bg-rose-500/30"
                            >
                              <span>{flag}</span>
                              <X className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Поле за добавяне на собствен флаг */}
                    <form
                      onSubmit={handleAddCustomFlag}
                      data-testid="dating-custom-flag-form"
                      className="flex flex-col gap-2 border-t border-white/[0.08] pt-3 sm:flex-row sm:items-center"
                    >
                      <div
                        role="group"
                        aria-label="Тип на собствения флаг"
                        className="inline-flex rounded-lg border border-white/12 bg-[#131924] p-0.5 shrink-0"
                      >
                        <button
                          type="button"
                          data-testid="custom-flag-kind-green"
                          aria-pressed={customFlagKind === 'green'}
                          onClick={() => setCustomFlagKind('green')}
                          className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                            customFlagKind === 'green'
                              ? 'bg-emerald-500/25 text-emerald-200'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Зелен флаг
                        </button>
                        <button
                          type="button"
                          data-testid="custom-flag-kind-red"
                          aria-pressed={customFlagKind === 'red'}
                          onClick={() => setCustomFlagKind('red')}
                          className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                            customFlagKind === 'red'
                              ? 'bg-rose-500/25 text-rose-200'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Червен флаг
                        </button>
                      </div>

                      <input
                        type="text"
                        data-testid="dating-custom-flag-input"
                        value={customFlagDraft}
                        onChange={(e) => setCustomFlagDraft(e.target.value)}
                        placeholder={
                          customFlagKind === 'green'
                            ? 'Добави собствен зелен сигнал…'
                            : 'Добави собствен червен сигнал…'
                        }
                        className="h-9 flex-1 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                      />

                      <button
                        type="submit"
                        data-testid="dating-custom-flag-submit-btn"
                        disabled={flagSaving || !customFlagDraft.trim()}
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-45 whitespace-nowrap shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Добави</span>
                      </button>
                    </form>
                  </div>
                );
              })()}
            </section>

            {/* Блок 2: Настройки на профила, външен Gemini линк и Памет */}
            <form
              onSubmit={handleSaveProfileDetails}
              className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <h3 className="text-sm font-semibold text-white">
                  Настройки на профила и памет
                </h3>
                <button
                  type="button"
                  data-testid="dating-delete-profile-btn"
                  onClick={() => void handleDeleteActiveProfile()}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#131924] px-2.5 py-1 text-xs font-medium text-slate-400 transition-colors hover:border-rose-500/45 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Изтрий профил</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  <span className="font-medium">Име</span>
                  <input
                    type="text"
                    data-testid="dating-edit-name-input"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    className="h-9 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs text-slate-300">
                  <span className="font-medium">Етап</span>
                  <select
                    data-testid="dating-edit-stage-select"
                    value={stageDraft}
                    onChange={(e) => setStageDraft(e.target.value)}
                    className="h-9 rounded-lg border border-white/15 bg-[#131924] px-2.5 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
                  >
                    {STAGE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Компактно поле за линк към външния Gemini чат */}
              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span className="font-medium flex items-center gap-1.5">
                  <Link2
                    className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Линк към външния Gemini Pro чат за този профил</span>
                </span>
                <input
                  type="url"
                  data-testid="dating-edit-url-input"
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder={`${DEFAULT_GEMINI_APP_URL}/...`}
                  className="h-9 w-full rounded-lg border border-white/15 bg-[#131924] px-3 font-mono text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </label>

              {/* Памет / Контекст */}
              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span className="font-medium">
                  Памет / Контекст (изпраща се при „Пълен контекст“)
                </span>
                <textarea
                  rows={4}
                  data-testid="dating-edit-memory-input"
                  value={memoryDraft}
                  onChange={(e) => setMemoryDraft(e.target.value)}
                  placeholder="Ключови факти, граници, интереси, динамика и запазени резюмета от Gemini…"
                  className="w-full resize-y rounded-lg border border-white/15 bg-[#131924] px-3 py-2 text-xs leading-relaxed text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  data-testid="dating-save-profile-btn"
                  disabled={savingSettings}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{savingSettings ? 'Запис…' : 'Запази промените'}</span>
                </button>

                {settingsFeedback && (
                  <span
                    role="status"
                    data-testid="dating-settings-feedback"
                    className="text-xs font-medium text-emerald-300"
                  >
                    {settingsFeedback}
                  </span>
                )}
              </div>
            </form>

            {/* Блок 2.5: Дискретна „Карта на химията и предпочитанията“ (сгъната по подразбиране) */}
            <section
              data-testid="dating-intimacy-notes-section"
              aria-label="Карта на химията и предпочитанията"
              className="rounded-2xl border border-white/10 bg-[#0F141F] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Lock
                      className="h-4 w-4 text-slate-400 shrink-0"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-white">
                      Карта на химията и предпочитанията
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400">
                    {activeProfile.intimacyNotes?.trim()
                      ? 'Скрито за дискретност · Има записани лични бележки (пазят се само локално, не влизат в Gemini пакета).'
                      : 'Скрито по подразбиране · Място за темпо, допир, детайли и атмосфера (само локално в database.json).'}
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="dating-intimacy-toggle-btn"
                  aria-expanded={intimacyOpen}
                  onClick={() => {
                    setIntimacyOpen((prev) => !prev);
                    setIntimacyFeedback(null);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white whitespace-nowrap shrink-0"
                >
                  {intimacyOpen ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Скрий</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Покажи</span>
                    </>
                  )}
                </button>
              </div>

              {intimacyOpen && (
                <form
                  onSubmit={handleSaveIntimacyNotes}
                  data-testid="dating-intimacy-form"
                  className="mt-4 space-y-3 border-t border-white/[0.08] pt-4"
                >
                  <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                    <span className="font-medium">
                      Темпо, допир, детайли и атмосфера (строго лично)
                    </span>
                    <textarea
                      rows={4}
                      data-testid="dating-intimacy-textarea"
                      value={intimacyDraft}
                      onChange={(e) => setIntimacyDraft(e.target.value)}
                      placeholder="Какво темпо и загрявка обича, на какъв допир и глас реагира най-добре, малки детайли, любима атмосфера и aftercare…"
                      className="w-full resize-y rounded-lg border border-white/15 bg-[#131924] px-3 py-2 text-xs leading-relaxed text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="submit"
                      data-testid="dating-intimacy-save-btn"
                      disabled={savingIntimacy}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {savingIntimacy ? 'Запис…' : 'Запази картата на химията'}
                      </span>
                    </button>

                    {intimacyFeedback && (
                      <span
                        role="status"
                        data-testid="dating-intimacy-feedback"
                        className="text-xs font-medium text-emerald-300"
                      >
                        {intimacyFeedback}
                      </span>
                    )}
                  </div>
                </form>
              )}
            </section>

            {/* Блок 3: Бележки (последните 2 важни влизат в „Пълен контекст“) */}
            <div className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 space-y-3.5">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Бележки ({activeProfile.notes?.length ?? 0})
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Последните 2 важни бележки (със звезда) се включват автоматично
                  при режим „Пълен контекст“.
                </p>
              </div>

              <form
                onSubmit={handleAddNote}
                className="flex flex-col gap-2 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  data-testid="dating-note-input"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Добави кратка бележка след среща или разговор…"
                  className="h-9 flex-1 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 text-xs text-slate-300 select-none shrink-0">
                  <input
                    type="checkbox"
                    checked={noteImportant}
                    onChange={(e) => setNoteImportant(e.target.checked)}
                    className="h-4 w-4 rounded border-white/25 bg-[#131924] accent-amber-400"
                  />
                  <span>Важна</span>
                </label>
                <button
                  type="submit"
                  data-testid="dating-add-note-btn"
                  disabled={noteSaving || !noteDraft.trim()}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3.5 text-xs font-semibold text-white transition-colors hover:border-[var(--accent)] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Добави</span>
                </button>
              </form>

              {(activeProfile.notes ?? []).length > 0 && (
                <ul className="divide-y divide-white/[0.07] border-t border-white/[0.07]">
                  {(activeProfile.notes ?? []).map((note) => (
                    <li
                      key={note.id}
                      data-testid={`dating-note-${note.id}`}
                      className="flex items-start justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          <span className="font-mono tabular-nums">
                            {note.date}
                          </span>
                          {note.source === 'gemini' && (
                            <span className="font-semibold text-emerald-300">
                              · От Gemini
                            </span>
                          )}
                          {note.important && (
                            <span className="font-semibold text-amber-300">
                              · Важна
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-slate-200 whitespace-pre-wrap">
                          {note.text}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleNoteImportant(note.id)}
                          aria-label={
                            note.important
                              ? 'Премахни от важни бележки'
                              : 'Отбележи като важна бележка'
                          }
                          className={`rounded-md p-1.5 transition-colors ${
                            note.important
                              ? 'text-amber-300 hover:bg-amber-500/15'
                              : 'text-slate-500 hover:bg-white/[0.06] hover:text-slate-200'
                          }`}
                        >
                          <Star
                            className="h-3.5 w-3.5"
                            fill={note.important ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteNote(note.id)}
                          aria-label="Изтрий бележката"
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
