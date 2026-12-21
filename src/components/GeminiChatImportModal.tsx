import {
  AlertTriangle,
  Check,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DatingProfile } from '../types/fitness';
import {
  importGeminiChatToVault,
  parseGeminiChatIntoKnowledgeBlocks,
  type GeminiImportDomainChoice,
} from '../utils/geminiChatImporter';
import { appendGeminiSummaryToProfile } from '../utils/liveAiCoach';

export type GeminiImportDefaultTarget =
  | { type: 'domain'; domain: GeminiImportDomainChoice }
  | { type: 'profile'; profileId: string };

export interface GeminiChatImportModalProps {
  open: boolean;
  onClose: () => void;
  datingProfiles: DatingProfile[];
  defaultTarget?: GeminiImportDefaultTarget;
  currentBotIq?: number;
  onSaveDatingProfile?: (profile: DatingProfile) => Promise<void> | void;
  onRefreshWebKnowledge: () => Promise<void> | void;
  onImportComplete?: (summary: {
    addedCount: number;
    skippedDuplicatesCount: number;
    totalVaultCount: number;
    targetLabel: string;
    profileUpdated: boolean;
  }) => void;
}

const DOMAIN_OPTIONS: Array<{ id: GeminiImportDomainChoice; label: string }> = [
  { id: 'general', label: 'Общо (Авто)' },
  { id: 'sport', label: 'Спорт' },
  { id: 'health', label: 'Здраве' },
  { id: 'sexology_love', label: 'Сексология & Любов' },
];

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function isSupportedTextFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    file.type === 'text/plain' ||
    file.type === 'text/markdown'
  );
}

export function GeminiChatImportModal({
  open,
  onClose,
  datingProfiles,
  defaultTarget,
  currentBotIq,
  onSaveDatingProfile,
  onRefreshWebKnowledge,
  onImportComplete,
}: GeminiChatImportModalProps) {
  const [domainChoice, setDomainChoice] = useState<GeminiImportDomainChoice>('general');
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [topicHint, setTopicHint] = useState('');
  const [rawText, setRawText] = useState('');
  const [loadedFileMeta, setLoadedFileMeta] = useState<{
    name: string;
    sizeKb: number;
  } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [resultBanner, setResultBanner] = useState<{
    addedCount: number;
    skippedDuplicatesCount: number;
    totalVaultCount: number;
    targetLabel: string;
    profileUpdated: boolean;
    iqBefore?: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Sync defaults whenever the modal opens
  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setResultBanner(null);
    if (defaultTarget?.type === 'profile' && defaultTarget.profileId) {
      setSelectedProfileId(defaultTarget.profileId);
      setDomainChoice('sexology_love');
    } else if (defaultTarget?.type === 'domain') {
      setSelectedProfileId('');
      setDomainChoice(defaultTarget.domain);
    } else {
      setSelectedProfileId('');
      setDomainChoice('general');
    }
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, defaultTarget]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isImporting, onClose]);

  const selectedProfile = useMemo(
    () => datingProfiles.find((p) => p.id === selectedProfileId) ?? null,
    [datingProfiles, selectedProfileId],
  );

  const preview = useMemo(() => {
    if (rawText.trim().length < 20) return null;
    return parseGeminiChatIntoKnowledgeBlocks(rawText, {
      domainChoice: selectedProfile ? 'sexology_love' : domainChoice,
      profileName: selectedProfile?.name,
      topicHint: topicHint.trim() || undefined,
    });
  }, [rawText, domainChoice, selectedProfile, topicHint]);

  if (!open) return null;

  async function handleReadTextFile(file: File) {
    setErrorMsg(null);
    if (!isSupportedTextFile(file)) {
      setErrorMsg('Поддържат се текстови файлове (.txt или .md).');
      return;
    }
    try {
      const content = await file.text();
      if (!content.trim()) {
        setErrorMsg('Избраният файл е празен.');
        return;
      }
      setRawText(content);
      setLoadedFileMeta({
        name: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
      });
      if (!topicHint.trim()) {
        const stem = file.name.replace(/\.(txt|md)$/i, '').replace(/[_-]+/g, ' ').trim();
        if (stem) setTopicHint(stem.slice(0, 80));
      }
      setResultBanner(null);
    } catch {
      setErrorMsg('Грешка при четене на файла. Провери кодировката (UTF-8) и опитай отново.');
    }
  }

  async function handleImport() {
    if (rawText.trim().length < 20 || isImporting) return;
    setIsImporting(true);
    setErrorMsg(null);
    const iqBefore = currentBotIq;
    try {
      const res = await importGeminiChatToVault(rawText, {
        domainChoice: selectedProfile ? 'sexology_love' : domainChoice,
        profileName: selectedProfile?.name,
        topicHint: topicHint.trim() || undefined,
      });

      let profileUpdated = false;
      if (
        selectedProfile &&
        onSaveDatingProfile &&
        res.addedCount > 0 &&
        res.profileSummaryText
      ) {
        const updatedProfile = appendGeminiSummaryToProfile(
          selectedProfile,
          res.profileSummaryText,
          getLocalTodayIso(),
        );
        await onSaveDatingProfile(updatedProfile);
        profileUpdated = true;
      }

      await onRefreshWebKnowledge();

      const targetLabel = selectedProfile
        ? `Профил „${selectedProfile.name}“`
        : DOMAIN_OPTIONS.find((o) => o.id === domainChoice)?.label ?? 'Общо';

      setResultBanner({
        addedCount: res.addedCount,
        skippedDuplicatesCount: res.skippedDuplicatesCount,
        totalVaultCount: res.totalVaultCount,
        targetLabel,
        profileUpdated,
        iqBefore,
      });
      setRawText('');
      setLoadedFileMeta(null);

      onImportComplete?.({
        addedCount: res.addedCount,
        skippedDuplicatesCount: res.skippedDuplicatesCount,
        totalVaultCount: res.totalVaultCount,
        targetLabel,
        profileUpdated,
      });
    } catch {
      setErrorMsg('Възникна грешка при запис на знанията в локалния IndexedDB.');
    } finally {
      setIsImporting(false);
    }
  }

  const charCount = rawText.trim().length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gemini-chat-import-title"
      data-testid="gemini-chat-import-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isImporting) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0F141F] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
              <h2
                id="gemini-chat-import-title"
                className="text-base font-semibold tracking-tight text-white"
              >
                Импортирай чат от Gemini (.txt / текст)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              100% локално (0 API) · нарязва текста на смислови блокове до 600 знака, премахва дубликатите и ги записва в IndexedDB.
            </p>
          </div>
          <button
            type="button"
            data-testid="gemini-import-close-btn"
            disabled={isImporting}
            onClick={onClose}
            aria-label="Затвори прозореца"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#131924] text-slate-300 transition-colors hover:border-white/25 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Target Selector: Domain OR Dating Profile */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">
                Сфера на знанията
              </span>
              {selectedProfile && (
                <span className="text-[11px] text-emerald-300">
                  Активен профил: {selectedProfile.name} · IndexedDB + кратко резюме в паметта
                </span>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div
                role="group"
                aria-label="Избор на сфера"
                className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#131924] p-1 sm:flex-1 sm:flex-nowrap"
              >
                {DOMAIN_OPTIONS.map((opt) => {
                  const isActive = !selectedProfile && domainChoice === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`gemini-import-domain-${opt.id}`}
                      aria-pressed={isActive}
                      onClick={() => {
                        setSelectedProfileId('');
                        setDomainChoice(opt.id);
                      }}
                      className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-amber-500/20 text-amber-100 ring-1 ring-amber-400/45'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="sm:w-48 sm:shrink-0">
                <div className="relative flex items-center">
                  <User
                    className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                  <select
                    data-testid="gemini-import-profile-select"
                    aria-label="Или избери профил от Социална динамика"
                    value={selectedProfileId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedProfileId(val);
                      if (val) setDomainChoice('sexology_love');
                    }}
                    disabled={datingProfiles.length === 0}
                    className={`h-[42px] w-full rounded-xl border bg-[#131924] pl-8 pr-2.5 text-xs font-medium text-white focus:border-amber-400/60 focus:outline-none disabled:opacity-45 ${
                      selectedProfile
                        ? 'border-emerald-400/60 text-emerald-100'
                        : 'border-white/10'
                    }`}
                  >
                    <option value="">
                      {datingProfiles.length > 0
                        ? 'Профил (по избор)…'
                        : 'Няма профили'}
                    </option>
                    {datingProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name} ({profile.stage})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* File Upload + Optional Topic Row */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,text/plain,text/markdown"
                data-testid="gemini-import-file-input"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleReadTextFile(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                data-testid="gemini-import-file-btn"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#131924] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-400/50 hover:text-white whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span>Качи .txt / .md файл</span>
              </button>
            </div>

            <div className="sm:col-span-7">
              <input
                type="text"
                data-testid="gemini-import-topic-input"
                value={topicHint}
                onChange={(e) => setTopicHint(e.target.value)}
                placeholder="Кратко заглавие / тема на чата (по избор)…"
                aria-label="Кратко заглавие или тема на чата"
                className="h-10 w-full rounded-xl border border-white/12 bg-[#131924] px-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
              />
            </div>
          </div>

          {loadedFileMeta && (
            <div
              data-testid="gemini-import-file-meta"
              className="flex items-center justify-between gap-2 text-xs text-slate-300"
            >
              <span className="truncate font-mono tabular-nums">
                Зареден файл: {loadedFileMeta.name} · {loadedFileMeta.sizeKb} KB
              </span>
              <button
                type="button"
                onClick={() => {
                  setLoadedFileMeta(null);
                  setRawText('');
                }}
                className="text-xs text-slate-400 underline-offset-2 hover:text-white hover:underline whitespace-nowrap shrink-0"
              >
                Изчисти
              </button>
            </div>
          )}

          {/* Textarea with Drag & Drop */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer?.files?.[0];
              if (file) void handleReadTextFile(file);
            }}
            className={`rounded-xl transition-colors ${
              dragOver ? 'ring-2 ring-amber-400/70 bg-amber-950/15' : ''
            }`}
          >
            <textarea
              ref={textareaRef}
              rows={8}
              data-testid="gemini-import-textarea"
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (resultBanner) setResultBanner(null);
              }}
              placeholder="Постави тук дълъг копиран разговор от Gemini (Ctrl + V) или пусни .txt / .md файл…"
              aria-label="Текст от Gemini чат за импорт"
              className="w-full resize-y rounded-xl border border-white/12 bg-[#131924] px-3.5 py-3 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
          </div>

          {/* Live Local Analysis Preview (Unboxed Tabular Metadata) */}
          <div
            data-testid="gemini-import-preview"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-white/[0.08] pt-3 text-xs text-slate-400"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
              <span>{charCount.toLocaleString('bg-BG')} знака</span>
              <span aria-hidden="true">·</span>
              <span className={preview && preview.items.length > 0 ? 'font-semibold text-amber-200' : ''}>
                {preview ? `${preview.items.length} смислови блока` : '0 блока'}
              </span>
              {preview && preview.internalDuplicatesRemoved > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-400">
                    {preview.internalDuplicatesRemoved} дубликата премахнати
                  </span>
                </>
              )}
            </div>

            {preview && preview.items.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono tabular-nums text-slate-300">
                <span>Спорт: {preview.byDomain.sport}</span>
                <span aria-hidden="true">·</span>
                <span>Здраве: {preview.byDomain.health}</span>
                <span aria-hidden="true">·</span>
                <span>Любов: {preview.byDomain.sexology_love}</span>
              </div>
            )}
          </div>

          {/* Error State */}
          {errorMsg && (
            <div
              role="alert"
              data-testid="gemini-import-error"
              className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Success Result Banner */}
          {resultBanner && (
            <div
              role="status"
              data-testid="gemini-import-success"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-3.5 py-3 text-xs text-emerald-100"
            >
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <div className="space-y-1">
                <div className="font-semibold">
                  {resultBanner.addedCount > 0
                    ? `Научени са ${resultBanner.addedCount} нови блока в ${resultBanner.targetLabel}.`
                    : 'Всички блокове от този чат вече са в библиотеката (0 нови).'}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 font-mono text-[11px] tabular-nums text-emerald-200/85">
                  <span>Общо в IndexedDB: {resultBanner.totalVaultCount}</span>
                  {resultBanner.skippedDuplicatesCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Пропуснати дубликати: {resultBanner.skippedDuplicatesCount}</span>
                    </>
                  )}
                  {currentBotIq !== undefined && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Bot IQ:{' '}
                        {resultBanner.iqBefore !== undefined && resultBanner.iqBefore !== currentBotIq
                          ? `${resultBanner.iqBefore} → ${currentBotIq}`
                          : currentBotIq}
                      </span>
                    </>
                  )}
                </div>
                {resultBanner.profileUpdated && (
                  <div className="text-[11px] text-emerald-200/90">
                    Добавено е и кратко резюме в паметта и бележките на профила (database.json).
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3.5">
          <span className="text-[11px] text-slate-400">
            Запис в SiteBrainVault → GeminiMentor · 0 API токена
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isImporting}
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-white/12 bg-[#131924] px-4 text-xs font-semibold text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap"
            >
              {resultBanner ? 'Готово' : 'Отказ'}
            </button>
            <button
              type="button"
              data-testid="gemini-import-submit-btn"
              disabled={isImporting || !preview || preview.items.length === 0}
              onClick={() => void handleImport()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/20 px-4 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-500/30 hover:text-white disabled:opacity-40 whitespace-nowrap"
            >
              {isImporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isImporting
                  ? 'Импортиране…'
                  : preview && preview.items.length > 0
                    ? `Импортирай ${preview.items.length} блока (+IQ)`
                    : 'Импортирай знанията (0 API)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
