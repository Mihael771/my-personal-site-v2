import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  HevyWorkout,
  PainInjuryEntry,
  PainInjurySide,
  PainInjuryStatus,
  PainInjuryType,
  PainInjuryZone,
} from '../../types/fitness';
import { formatBgDate, getLocalDateKey } from '../../utils/fitnessMath';
import { extractUniqueHevyExercises } from '../../utils/hevyParser';
import {
  PAIN_SIDE_LABELS,
  PAIN_STATUS_LABELS,
  PAIN_TYPE_LABELS,
  PAIN_ZONE_LIST,
  PAIN_ZONE_META,
  getEffectivePainSeverity,
} from '../../utils/injuryGuardEngine';

interface PainInjuryDiarySectionProps {
  painInjuries: PainInjuryEntry[];
  hevyWorkouts: HevyWorkout[];
  todayKey?: string;
  onUpdatePainInjuries: (next: PainInjuryEntry[]) => Promise<void>;
  compact?: boolean;
  hideHeader?: boolean;
}

interface PainFormState {
  id: string | null;
  zone: PainInjuryZone;
  side: PainInjurySide;
  painType: PainInjuryType;
  status: PainInjuryStatus;
  severity1to10: number;
  dateStarted: string;
  triggerExercises: string[];
  triggerInput: string;
  rehabOrWarmupNote: string;
}

function createEmptyForm(todayKey: string): PainFormState {
  return {
    id: null,
    zone: 'shoulder',
    side: 'right',
    painType: 'tendon_pull',
    status: 'active',
    severity1to10: 5,
    dateStarted: todayKey,
    triggerExercises: [],
    triggerInput: '',
    rehabOrWarmupNote: '',
  };
}

function severityTextClass(sev: number): string {
  if (sev >= 7) return 'text-rose-400';
  if (sev >= 4) return 'text-amber-300';
  return 'text-emerald-400';
}

export function PainInjuryDiarySection({
  painInjuries,
  hevyWorkouts,
  todayKey: providedTodayKey,
  onUpdatePainInjuries,
  compact = false,
  hideHeader = false,
}: PainInjuryDiarySectionProps) {
  const todayKey = providedTodayKey ?? getLocalDateKey();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<PainFormState>(() => createEmptyForm(todayKey));
  const [saving, setSaving] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [checkinTargetId, setCheckinTargetId] = useState<string | null>(null);
  const [checkinSeverity, setCheckinSeverity] = useState<number>(4);
  const [checkinNote, setCheckinNote] = useState<string>('');

  const hevyExercises = useMemo(
    () => extractUniqueHevyExercises(hevyWorkouts).map((item) => item.title),
    [hevyWorkouts],
  );

  const activeAndImproving = useMemo(
    () =>
      painInjuries.filter(
        (p) => p.status === 'active' || p.status === 'improving',
      ),
    [painInjuries],
  );

  const resolvedEntries = useMemo(
    () => painInjuries.filter((p) => p.status === 'resolved'),
    [painInjuries],
  );

  const filteredExerciseSuggestions = useMemo(() => {
    const q = form.triggerInput.trim().toLowerCase();
    const existingLower = new Set(form.triggerExercises.map((t) => t.toLowerCase()));
    const pool = hevyExercises.filter((ex) => !existingLower.has(ex.toLowerCase()));
    if (!q) return pool.slice(0, 8);
    return pool.filter((ex) => ex.toLowerCase().includes(q)).slice(0, 8);
  }, [hevyExercises, form.triggerInput, form.triggerExercises]);

  function openNewForm() {
    setForm(createEmptyForm(todayKey));
    setShowForm(true);
  }

  function openEditForm(entry: PainInjuryEntry) {
    setForm({
      id: entry.id,
      zone: entry.zone,
      side: entry.side,
      painType: entry.painType,
      status: entry.status,
      severity1to10: getEffectivePainSeverity(entry),
      dateStarted: entry.dateStarted,
      triggerExercises: [...entry.triggerExercises],
      triggerInput: '',
      rehabOrWarmupNote: entry.rehabOrWarmupNote ?? '',
    });
    setShowForm(true);
  }

  function addTriggerExercise(rawValue: string) {
    const parts = rawValue
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setForm((prev) => {
      const existing = new Set(prev.triggerExercises.map((t) => t.toLowerCase()));
      const next = [...prev.triggerExercises];
      for (const p of parts) {
        if (!existing.has(p.toLowerCase())) {
          existing.add(p.toLowerCase());
          next.push(p);
        }
      }
      return { ...prev, triggerExercises: next, triggerInput: '' };
    });
  }

  function removeTriggerExercise(title: string) {
    setForm((prev) => ({
      ...prev,
      triggerExercises: prev.triggerExercises.filter((t) => t !== title),
    }));
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const extraTriggers = form.triggerInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const mergedTriggers = Array.from(
        new Set([...form.triggerExercises, ...extraTriggers]),
      );

      const existing = form.id
        ? painInjuries.find((p) => p.id === form.id)
        : undefined;

      const entry: PainInjuryEntry = {
        id:
          form.id ??
          `pain_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        dateStarted: form.dateStarted || todayKey,
        ...(form.status === 'resolved'
          ? { dateResolved: existing?.dateResolved ?? todayKey }
          : {}),
        status: form.status,
        zone: form.zone,
        side: form.side,
        severity1to10: form.severity1to10,
        painType: form.painType,
        triggerExercises: mergedTriggers,
        ...(form.rehabOrWarmupNote.trim()
          ? { rehabOrWarmupNote: form.rehabOrWarmupNote.trim() }
          : {}),
        ...(existing?.checkins ? { checkins: existing.checkins } : {}),
      };

      const nextList = form.id
        ? painInjuries.map((p) => (p.id === form.id ? entry : p))
        : [entry, ...painInjuries];

      await onUpdatePainInjuries(nextList);
      setShowForm(false);
      setForm(createEmptyForm(todayKey));
    } finally {
      setSaving(false);
    }
  }

  async function handleChangeStatus(
    entry: PainInjuryEntry,
    nextStatus: PainInjuryStatus,
  ) {
    setSaving(true);
    try {
      const nextList = painInjuries.map((p) => {
        if (p.id !== entry.id) return p;
        const updated: PainInjuryEntry = {
          ...p,
          status: nextStatus,
          ...(nextStatus === 'resolved' ? { dateResolved: todayKey } : {}),
        };
        if (nextStatus !== 'resolved') {
          delete updated.dateResolved;
        }
        return updated;
      });
      await onUpdatePainInjuries(nextList);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCheckin(entry: PainInjuryEntry) {
    setSaving(true);
    try {
      const nextCheckins = [
        ...(entry.checkins ?? []).filter((c) => c.date !== todayKey),
        {
          date: todayKey,
          severity1to10: checkinSeverity,
          ...(checkinNote.trim() ? { note: checkinNote.trim() } : {}),
        },
      ];
      const nextStatus: PainInjuryStatus =
        checkinSeverity <= 2 && entry.status === 'active'
          ? 'improving'
          : entry.status;
      const nextList = painInjuries.map((p) =>
        p.id === entry.id
          ? {
              ...p,
              severity1to10: checkinSeverity,
              status: nextStatus,
              checkins: nextCheckins,
            }
          : p,
      );
      await onUpdatePainInjuries(nextList);
      setCheckinTargetId(null);
      setCheckinNote('');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(entryId: string) {
    setSaving(true);
    try {
      await onUpdatePainInjuries(painInjuries.filter((p) => p.id !== entryId));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-testid="pain-injury-diary-section" className="space-y-4">
      {/* Header & Add button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {hideHeader ? (
          <div className="text-xs text-slate-400">
            {activeAndImproving.length === 0
              ? 'Няма активни болки — филтърът е в нормален режим.'
              : activeAndImproving.length === 1
                ? '1 активен запис — Анти-травма филтърът пази рисковите упражнения.'
                : `${activeAndImproving.length} активни записа — Анти-травма филтърът пази рисковите упражнения.`}
          </div>
        ) : (
          <div>
            <h3 className="font-display text-base font-bold text-white">
              🩹 Дневник на болки &amp; Анти-травма филтър
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Всяка активна или подобряваща се болка автоматично филтрира упражненията в Hevy („Какво да вдигам днес?“), Делоуд плана и AI Коуч контекста.
            </p>
          </div>
        )}

        <button
          type="button"
          data-testid="pain-diary-add-btn"
          onClick={() => (showForm ? setShowForm(false) : openNewForm())}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap cursor-pointer"
        >
          {showForm ? (
            <>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Откажи</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Запиши болка / схващане</span>
            </>
          )}
        </button>
      </div>

      {/* Add / Edit Form */}
      {showForm && (
        <form
          data-testid="pain-diary-form"
          onSubmit={(e) => void handleSubmitForm(e)}
          className="rounded-xl border border-white/15 bg-[#141B27] p-4 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-white/8 pb-2.5">
            <span className="text-xs font-semibold text-white">
              {form.id ? 'Редакция на запис за болка' : 'Нов запис в дневника на болките'}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {form.dateStarted}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="pain-zone-select"
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Зона / Става
              </label>
              <select
                id="pain-zone-select"
                data-testid="pain-zone-select"
                value={form.zone}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    zone: e.target.value as PainInjuryZone,
                  }))
                }
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-xs text-white focus:border-[var(--accent)]"
              >
                {PAIN_ZONE_LIST.map((z) => (
                  <option key={z} value={z}>
                    {PAIN_ZONE_META[z].labelBg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="pain-side-select"
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Страна
              </label>
              <select
                id="pain-side-select"
                data-testid="pain-side-select"
                value={form.side}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    side: e.target.value as PainInjurySide,
                  }))
                }
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-xs text-white focus:border-[var(--accent)]"
              >
                {(Object.keys(PAIN_SIDE_LABELS) as PainInjurySide[]).map((s) => (
                  <option key={s} value={s}>
                    {PAIN_SIDE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="pain-type-select"
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Тип болка
              </label>
              <select
                id="pain-type-select"
                data-testid="pain-type-select"
                value={form.painType}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    painType: e.target.value as PainInjuryType,
                  }))
                }
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-xs text-white focus:border-[var(--accent)]"
              >
                {(Object.keys(PAIN_TYPE_LABELS) as PainInjuryType[]).map((t) => (
                  <option key={t} value={t}>
                    {PAIN_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="pain-status-select"
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Статус
              </label>
              <select
                id="pain-status-select"
                data-testid="pain-status-select"
                value={form.status}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    status: e.target.value as PainInjuryStatus,
                  }))
                }
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-xs text-white focus:border-[var(--accent)]"
              >
                {(Object.keys(PAIN_STATUS_LABELS) as PainInjuryStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {PAIN_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Severity + Date started */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-8">
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <label htmlFor="pain-severity-range" className="font-medium text-slate-300">
                  Интензивност на болката (1 = лек дискомфорт, 10 = силна остра болка)
                </label>
                <span
                  data-testid="pain-severity-value"
                  className={`font-mono text-sm font-bold tabular-nums ${severityTextClass(
                    form.severity1to10,
                  )}`}
                >
                  {form.severity1to10}/10
                </span>
              </div>
              <input
                id="pain-severity-range"
                data-testid="pain-severity-range"
                type="range"
                min={1}
                max={10}
                step={1}
                value={form.severity1to10}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    severity1to10: Number(e.target.value),
                  }))
                }
                className="w-full accent-[var(--accent)] cursor-pointer"
              />
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="pain-date-started"
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Начална дата
              </label>
              <input
                id="pain-date-started"
                type="date"
                value={form.dateStarted}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, dateStarted: e.target.value }))
                }
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-xs text-white focus:border-[var(--accent)]"
              />
            </div>
          </div>

          {/* Trigger Exercises */}
          <div>
            <label
              htmlFor="pain-trigger-input"
              className="mb-1 block text-[11px] font-medium text-slate-300"
            >
              Тригер упражнения (които провокират болката)
            </label>
            <div className="flex gap-2">
              <input
                id="pain-trigger-input"
                data-testid="pain-trigger-input"
                type="text"
                value={form.triggerInput}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, triggerInput: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTriggerExercise(form.triggerInput);
                  }
                }}
                placeholder="напр. Incline Bench Press, Dips…"
                className="h-9 flex-1 rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)]"
              />
              <button
                type="button"
                data-testid="pain-add-trigger-btn"
                onClick={() => addTriggerExercise(form.triggerInput)}
                className="h-9 rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs font-medium text-slate-200 hover:border-white/30 hover:text-white cursor-pointer"
              >
                Добави
              </button>
            </div>

            {form.triggerExercises.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {form.triggerExercises.map((tr) => (
                  <span
                    key={tr}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-950/30 px-2 py-0.5 text-[11px] text-rose-200"
                  >
                    <span>{tr}</span>
                    <button
                      type="button"
                      onClick={() => removeTriggerExercise(tr)}
                      aria-label={`Премахни ${tr}`}
                      className="text-rose-300 hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {filteredExerciseSuggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-slate-500">От Hevy:</span>
                {filteredExerciseSuggestions.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => addTriggerExercise(ex)}
                    className="rounded-md border border-white/10 bg-[#0F141F] px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-[var(--accent)] hover:text-white cursor-pointer"
                  >
                    + {ex}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Rehab / Warmup Note */}
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="pain-rehab-note"
                className="text-[11px] font-medium text-slate-300"
              >
                Рехабилитация / Загрявка / Ограничение
              </label>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    rehabOrWarmupNote: PAIN_ZONE_META[prev.zone].defaultRehabWarmupBg,
                  }))
                }
                className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Попълни стандартна загрявка за {PAIN_ZONE_META[form.zone].shortBg}</span>
              </button>
            </div>
            <textarea
              id="pain-rehab-note"
              data-testid="pain-rehab-note"
              rows={2}
              value={form.rehabOrWarmupNote}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, rehabOrWarmupNote: e.target.value }))
              }
              placeholder="напр. Band pull-aparts + външна ротация, без долна позиция под 90°"
              className="w-full rounded-lg border border-white/15 bg-[#0F141F] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="h-9 rounded-lg border border-white/15 bg-[#0F141F] px-3.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Отказ
            </button>
            <button
              type="submit"
              data-testid="pain-diary-submit-btn"
              disabled={saving}
              className="h-9 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Запазване…' : form.id ? 'Запази промените' : 'Запази в дневника'}
            </button>
          </div>
        </form>
      )}

      {/* Active & Improving entries */}
      {activeAndImproving.length === 0 ? (
        <div
          data-testid="pain-diary-empty"
          className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-4 text-xs text-emerald-200 flex items-center gap-3"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>
            Няма активни болки или травми. Анти-травма филтърът е в нормален режим — всички упражнения са отключени.
          </span>
        </div>
      ) : (
        <div
          data-testid="pain-diary-active-list"
          className={`grid grid-cols-1 gap-3 ${compact ? '' : 'lg:grid-cols-2'}`}
        >
          {activeAndImproving.map((entry) => {
            const sev = getEffectivePainSeverity(entry);
            const meta = PAIN_ZONE_META[entry.zone];
            const isSevere = entry.status === 'active' && (sev >= 6 || entry.painType === 'sharp');
            const isCheckingIn = checkinTargetId === entry.id;

            return (
              <article
                key={entry.id}
                data-testid={`pain-entry-${entry.id}`}
                className={`rounded-xl border p-4 ${
                  isSevere
                    ? 'border-rose-500/40 bg-rose-950/15'
                    : 'border-amber-500/35 bg-amber-950/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                      <span
                        className={`font-semibold ${
                          entry.status === 'active' ? 'text-rose-300' : 'text-amber-300'
                        }`}
                      >
                        {PAIN_STATUS_LABELS[entry.status]}
                      </span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className="text-slate-300">{PAIN_SIDE_LABELS[entry.side]}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className="text-slate-400">{PAIN_TYPE_LABELS[entry.painType]}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className="font-mono text-slate-400">
                        от {formatBgDate(entry.dateStarted)}
                      </span>
                    </div>
                    <h4 className="mt-1 font-display text-sm font-bold text-white flex items-center gap-1.5">
                      {isSevere ? (
                        <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
                      )}
                      <span>{meta.labelBg}</span>
                    </h4>
                  </div>

                  <div className="shrink-0 text-right">
                    <div
                      className={`font-mono text-lg font-bold tabular-nums leading-none ${severityTextClass(
                        sev,
                      )}`}
                    >
                      {sev}/10
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400">болка</div>
                  </div>
                </div>

                {entry.triggerExercises.length > 0 && (
                  <div className="mt-2.5 text-xs text-slate-300">
                    <span className="text-slate-400">Тригери: </span>
                    <span className="font-medium text-rose-200">
                      {entry.triggerExercises.join(', ')}
                    </span>
                  </div>
                )}

                <div className="mt-2 rounded-lg border border-white/8 bg-[#0F141F]/80 px-3 py-2 text-xs text-slate-300">
                  <span className="font-medium text-slate-200">Загрявка / Рехаб: </span>
                  {entry.rehabOrWarmupNote || meta.defaultRehabWarmupBg}
                </div>

                {entry.checkins && entry.checkins.length > 0 && (
                  <div className="mt-2 text-[11px] font-mono text-slate-400">
                    Последен чекин ({formatBgDate(entry.checkins[entry.checkins.length - 1].date)}):{' '}
                    {entry.checkins[entry.checkins.length - 1].severity1to10}/10
                    {entry.checkins[entry.checkins.length - 1].note
                      ? ` — ${entry.checkins[entry.checkins.length - 1].note}`
                      : ''}
                  </div>
                )}

                {/* Inline Daily Check-in */}
                {isCheckingIn && (
                  <div className="mt-3 rounded-lg border border-white/15 bg-[#0F141F] p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-200">
                        Днешен чекин на болката ({todayKey})
                      </span>
                      <span className={`font-mono font-bold ${severityTextClass(checkinSeverity)}`}>
                        {checkinSeverity}/10
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={checkinSeverity}
                      onChange={(e) => setCheckinSeverity(Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                    <input
                      type="text"
                      value={checkinNote}
                      onChange={(e) => setCheckinNote(e.target.value)}
                      placeholder="Кратък коментар (напр. по-добре след загрявка)…"
                      className="h-8 w-full rounded-md border border-white/15 bg-[#141B27] px-2.5 text-xs text-white placeholder:text-slate-500"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setCheckinTargetId(null)}
                        className="h-7 rounded-md border border-white/15 px-2.5 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                      >
                        Отказ
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveCheckin(entry)}
                        className="h-7 rounded-md bg-[var(--accent)] px-3 text-[11px] font-semibold text-[var(--accent-contrast)] cursor-pointer"
                      >
                        Запази чекин
                      </button>
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCheckinTargetId(isCheckingIn ? null : entry.id);
                        setCheckinSeverity(sev);
                        setCheckinNote('');
                      }}
                      className="h-7 rounded-md border border-white/15 bg-[#141B27] px-2.5 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white cursor-pointer"
                    >
                      Днешен чекин
                    </button>

                    {entry.status === 'active' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleChangeStatus(entry, 'improving')}
                        className="h-7 rounded-md border border-amber-500/35 bg-amber-950/30 px-2.5 text-[11px] font-medium text-amber-200 hover:border-amber-400 cursor-pointer"
                      >
                        Подобрява се
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`pain-resolve-btn-${entry.id}`}
                      disabled={saving}
                      onClick={() => void handleChangeStatus(entry, 'resolved')}
                      className="h-7 rounded-md border border-emerald-500/35 bg-emerald-950/30 px-2.5 text-[11px] font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer"
                    >
                      Отшумяла ✓
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      aria-label="Редактирай записа"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0F141F] text-slate-400 hover:border-white/25 hover:text-white cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(entry.id)}
                      aria-label="Изтрий записа"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0F141F] text-slate-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Resolved History */}
      {resolvedEntries.length > 0 && (
        <div className="border-t border-white/8 pt-3">
          <button
            type="button"
            onClick={() => setShowResolved((prev) => !prev)}
            className="text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
          >
            {showResolved
              ? `Скрий отшумелите записи (${resolvedEntries.length})`
              : `Покажи архив с отшумели болки (${resolvedEntries.length})`}
          </button>

          {showResolved && (
            <div className="mt-2.5 space-y-2">
              {resolvedEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#121826] px-3 py-2 text-xs text-slate-400"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-200">
                      {PAIN_ZONE_META[entry.zone].labelBg}
                    </span>{' '}
                    ({PAIN_SIDE_LABELS[entry.side]}) · {formatBgDate(entry.dateStarted)}
                    {entry.dateResolved ? ` → ${formatBgDate(entry.dateResolved)}` : ''}
                    {entry.triggerExercises.length > 0
                      ? ` · Тригери: ${entry.triggerExercises.join(', ')}`
                      : ''}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleChangeStatus(entry, 'active')}
                      title="Активирай отново"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-white/15 px-2 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Отвори</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDelete(entry.id)}
                      aria-label="Изтрий архивния запис"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 text-slate-500 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
