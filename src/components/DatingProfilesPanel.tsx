import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  ExternalLink,
  Link2,
  Plus,
  Save,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  DailyBiometricLog,
  DatingProfile,
  DatingProfileNote,
} from '../types/fitness';
import {
  DEFAULT_GEMINI_APP_URL,
  appendGeminiSummaryToProfile,
  buildExternalGeminiPacket,
  resolveExternalGeminiTargetUrl,
  sanitizeExternalGeminiUrl,
  type ExternalGeminiPacketMode,
} from '../utils/liveAiCoach';

export interface DatingProfilesPanelProps {
  profiles: DatingProfile[];
  dailyLogs: DailyBiometricLog[];
  onSaveProfile: (profile: DatingProfile) => Promise<void>;
  onDeleteProfile: (profileId: string) => Promise<void>;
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
  onSaveProfile,
  onDeleteProfile,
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

  // Paste summary from Gemini into profile memory
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [pasteSummaryDraft, setPasteSummaryDraft] = useState('');
  const [pastingBusy, setPastingBusy] = useState(false);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  // Quick note state
  const [noteDraft, setNoteDraft] = useState('');
  const [noteImportant, setNoteImportant] = useState(true);
  const [noteSaving, setNoteSaving] = useState(false);

  useEffect(() => {
    if (!selectedId && profiles[0]) {
      setSelectedId(profiles[0].id);
    } else if (selectedId && !profiles.some((p) => p.id === selectedId)) {
      setSelectedId(profiles[0]?.id ?? null);
    }
  }, [profiles, selectedId]);

  useEffect(() => {
    if (!activeProfile) return;
    setNameDraft(activeProfile.name);
    setStageDraft(activeProfile.stage || STAGE_OPTIONS[0]);
    setUrlDraft(activeProfile.externalGeminiChatUrl ?? '');
    setMemoryDraft(activeProfile.memoryContext ?? '');
    setSettingsFeedback(null);
    setPasteFeedback(null);
  }, [
    activeProfile?.id,
    activeProfile?.name,
    activeProfile?.stage,
    activeProfile?.externalGeminiChatUrl,
    activeProfile?.memoryContext,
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

    setBridgeToast(
      'Контекстът е копиран! Натисни Ctrl + V в отворения Gemini чат.',
    );
    window.setTimeout(() => {
      setBridgeToast((prev) =>
        prev ===
        'Контекстът е копиран! Натисни Ctrl + V в отворения Gemini чат.'
          ? null
          : prev,
      );
    }, 5500);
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

  async function handleDeleteActiveProfile() {
    if (!activeProfile) return;
    const idToDelete = activeProfile.id;
    await onDeleteProfile(idToDelete);
  }

  return (
    <div
      data-testid="dating-profiles-panel"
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
            </div>
          ) : (
            <div className="mt-3 space-y-1.5">
              {profiles.map((profile) => {
                const isSelected = activeProfile?.id === profile.id;
                const hasUrl = Boolean(profile.externalGeminiChatUrl);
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
                      {hasUrl && (
                        <Link2
                          className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                          aria-label="Свързан Gemini чат"
                        />
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="truncate">{profile.stage}</span>
                      <span className="font-mono tabular-nums shrink-0">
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
                  <h3 className="text-sm font-semibold text-white">
                    Мост към Gemini Pro чат · {activeProfile.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Копира профила + днешното ти физическо/ментално състояние и
                    отваря чата (0 API токена).
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="dating-paste-summary-toggle"
                  onClick={() => void handleOpenPasteSummary()}
                  className="inline-flex min-h-[36px] self-start sm:self-auto items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-400/60 hover:text-white whitespace-nowrap shrink-0"
                >
                  <ClipboardPaste
                    className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Постави резюме от Gemini в паметта</span>
                </button>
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

              {/* Поле за текуща ситуация / въпрос */}
              <div className="mt-4 space-y-3">
                <textarea
                  rows={3}
                  data-testid="dating-situation-input"
                  value={situationDraft}
                  onChange={(e) => setSituationDraft(e.target.value)}
                  placeholder={`Опиши ситуацията, полученото съобщение или въпроса за ${activeProfile.name}…`}
                  aria-label="Ситуация или въпрос за профила"
                  className="w-full resize-y rounded-xl border border-white/12 bg-[#131924] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />

                {/* Контроли за 0 API мост: превключвател + отметка + главен бутон */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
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
              </div>
            </div>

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
