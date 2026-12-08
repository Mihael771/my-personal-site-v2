import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Smartphone } from 'lucide-react';
import type { DailyBiometricLog, DatingProfile } from '../types/fitness';
import { buildMobileNotesChecklist } from '../utils/mobileDateNotes';

export interface MobileNotesChecklistCardProps {
  dailyLogs: DailyBiometricLog[];
  todayKey: string;
  datingProfiles: DatingProfile[];
}

async function copyToClipboardSafe(text: string): Promise<boolean> {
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

export function MobileNotesChecklistCard({
  dailyLogs,
  todayKey,
  datingProfiles,
}: MobileNotesChecklistCardProps) {
  const sortedProfiles = useMemo(
    () =>
      [...datingProfiles].sort((a, b) =>
        (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
      ),
    [datingProfiles],
  );

  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    () => sortedProfiles[0]?.id ?? '',
  );
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (
      selectedProfileId &&
      !sortedProfiles.some((p) => p.id === selectedProfileId)
    ) {
      setSelectedProfileId(sortedProfiles[0]?.id ?? '');
    }
  }, [sortedProfiles, selectedProfileId]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const selectedProfile = useMemo(
    () => sortedProfiles.find((p) => p.id === selectedProfileId) ?? null,
    [sortedProfiles, selectedProfileId],
  );

  const checklist = useMemo(
    () =>
      buildMobileNotesChecklist({
        dailyLogs,
        todayKey,
        selectedProfile,
      }),
    [dailyLogs, todayKey, selectedProfile],
  );

  async function handleCopyChecklist() {
    await copyToClipboardSafe(checklist.text);
    setCopiedNotice(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopiedNotice(false);
    }, 4500);
  }

  return (
    <section
      data-testid="mobile-notes-checklist-card"
      data-module-id="mobile-notes-checklist"
      aria-label="Карта за телефона (Notes) — 1-клик копиране"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-col gap-3 border-b border-white/[0.08] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <Smartphone
              className="h-4 w-4 text-[var(--accent-text)] shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-bold text-white sm:text-lg">
              Карта за телефона (Notes) — 1-клик копиране
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            20-секунден мобилен чеклист + днешен контекст от{' '}
            <code className="font-mono text-slate-300">database.json</code> (0 API).
          </p>
        </div>

        <button
          type="button"
          data-testid="mobile-notes-copy-btn"
          onClick={() => void handleCopyChecklist()}
          className="inline-flex min-h-[40px] self-start sm:self-auto items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
        >
          {copiedNotice ? (
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>Копирай чеклист за телефона (Notes)</span>
        </button>
      </div>

      {copiedNotice && (
        <div
          role="status"
          data-testid="mobile-notes-copied-toast"
          className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-200"
        >
          <Check className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>Копирано! Постави го в Notes на телефона си.</span>
        </div>
      )}

      {/* Избор на профил за контекст (по избор) + жива индикация */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex flex-col gap-1 text-xs text-slate-300 sm:flex-row sm:items-center sm:gap-2.5">
          <span className="font-medium text-slate-400 whitespace-nowrap">
            Профил за контекст:
          </span>
          <select
            data-testid="mobile-notes-profile-select"
            value={selectedProfileId}
            onChange={(e) => setSelectedProfileId(e.target.value)}
            className="h-9 min-w-[200px] rounded-lg border border-white/15 bg-[#131924] px-2.5 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="">Без избран профил</option>
            {sortedProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name} · {profile.stage}
              </option>
            ))}
          </select>
        </label>

        <div className="text-xs text-slate-400">
          {checklist.hasActiveStimulants ? (
            <span className="font-medium text-amber-300">
              Засечено днес: {checklist.detectedStimulants.join(', ')}
            </span>
          ) : (
            <span className="text-emerald-300">
              Днес няма отбелязан кофеин/никотин
            </span>
          )}
        </div>
      </div>

      {/* Преглед на генерирания текст за Notes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
          <span>Преглед на текста за Apple Notes / Google Keep</span>
          <span className="font-mono tabular-nums text-slate-500">
            {checklist.text.length} знака
          </span>
        </div>
        <pre
          data-testid="mobile-notes-preview"
          className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-white/[0.08] bg-[#131924] p-3.5 font-mono text-xs leading-relaxed text-slate-200"
        >
          {checklist.text}
        </pre>
      </div>
    </section>
  );
}
