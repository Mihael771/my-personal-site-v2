import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  History,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import type {
  AutoProteinApplyTrigger,
  AutoProteinConfig,
} from '../types/fitness';
import {
  DEFAULT_AUTO_PROTEIN_AFTER_HOUR,
  formatAutoProteinSummaryBg,
  resolveAutoProteinConfig,
} from '../utils/autoProteinEngine';
import { shiftDateKey } from '../utils/fitnessMath';

export interface AutoProteinSettingsStripProps {
  config?: AutoProteinConfig;
  todayKey: string;
  suggestedGrams?: number;
  onSaveConfig: (
    next: AutoProteinConfig,
    options?: { fromDateOverride?: string },
  ) => Promise<{ filledCount: number; updatedCount: number }>;
}

const TRIGGER_OPTIONS: ReadonlyArray<{
  id: AutoProteinApplyTrigger;
  label: string;
  hint: string;
}> = [
  {
    id: 'immediately_today',
    label: 'Веднага за днес',
    hint: 'Попълва днешния и пропуснатите дни автоматично',
  },
  {
    id: 'after_hour',
    label: 'След час',
    hint: 'Попълва днес само след избрания час (плюс пропуснатите)',
  },
  {
    id: 'missed_days_only',
    label: 'Само пропуснати',
    hint: 'Не пипа днес; попълва автоматично вчера и пропуснати дни',
  },
];

function parsePositiveGrams(raw: string, fallback: number): number {
  const n = Number(raw.trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 10) return fallback;
  return Math.min(600, Math.round(n));
}

export function AutoProteinSettingsStrip({
  config,
  todayKey,
  suggestedGrams,
  onSaveConfig,
}: AutoProteinSettingsStripProps) {
  const resolved = resolveAutoProteinConfig(config, suggestedGrams);
  const [expanded, setExpanded] = useState(false);
  const [enabled, setEnabled] = useState<boolean>(resolved.enabled);
  const [defaultGramsStr, setDefaultGramsStr] = useState<string>(
    String(resolved.defaultProteinGrams),
  );
  const [useSplit, setUseSplit] = useState<boolean>(
    Boolean(resolved.useSplitForWorkoutDays),
  );
  const [workoutGramsStr, setWorkoutGramsStr] = useState<string>(
    String(resolved.workoutDayProteinGrams ?? resolved.defaultProteinGrams + 10),
  );
  const [restGramsStr, setRestGramsStr] = useState<string>(
    String(resolved.restDayProteinGrams ?? Math.max(10, resolved.defaultProteinGrams - 10)),
  );
  const [applyTrigger, setApplyTrigger] = useState<AutoProteinApplyTrigger>(
    resolved.applyTrigger,
  );
  const [afterHour, setAfterHour] = useState<number>(
    resolved.applyAfterHour ?? DEFAULT_AUTO_PROTEIN_AFTER_HOUR,
  );
  const [pauseOnIllness, setPauseOnIllness] = useState<boolean>(
    Boolean(resolved.pauseOnActiveIllness),
  );
  const [enabledSinceDate, setEnabledSinceDate] = useState<string>(
    resolved.enabledSinceDate ?? todayKey,
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const next = resolveAutoProteinConfig(config, suggestedGrams);
    setEnabled(next.enabled);
    setDefaultGramsStr(String(next.defaultProteinGrams));
    setUseSplit(Boolean(next.useSplitForWorkoutDays));
    setWorkoutGramsStr(
      String(next.workoutDayProteinGrams ?? next.defaultProteinGrams + 10),
    );
    setRestGramsStr(
      String(next.restDayProteinGrams ?? Math.max(10, next.defaultProteinGrams - 10)),
    );
    setApplyTrigger(next.applyTrigger);
    setAfterHour(next.applyAfterHour ?? DEFAULT_AUTO_PROTEIN_AFTER_HOUR);
    setPauseOnIllness(Boolean(next.pauseOnActiveIllness));
    setEnabledSinceDate(next.enabledSinceDate ?? todayKey);
  }, [config, suggestedGrams, todayKey]);

  function buildConfigDraft(overrideEnabled?: boolean): AutoProteinConfig {
    const nextEnabled =
      overrideEnabled !== undefined ? overrideEnabled : enabled;
    const baseGrams = parsePositiveGrams(
      defaultGramsStr,
      resolved.defaultProteinGrams,
    );
    const workoutGrams = parsePositiveGrams(
      workoutGramsStr,
      Math.min(600, baseGrams + 10),
    );
    const restGrams = parsePositiveGrams(
      restGramsStr,
      Math.max(10, baseGrams - 10),
    );

    return {
      enabled: nextEnabled,
      defaultProteinGrams: baseGrams,
      ...(useSplit
        ? {
            useSplitForWorkoutDays: true,
            workoutDayProteinGrams: workoutGrams,
            restDayProteinGrams: restGrams,
          }
        : {}),
      applyTrigger,
      ...(applyTrigger === 'after_hour' ? { applyAfterHour: afterHour } : {}),
      ...(pauseOnIllness ? { pauseOnActiveIllness: true } : {}),
      enabledSinceDate:
        enabledSinceDate && /^\d{4}-\d{2}-\d{2}$/.test(enabledSinceDate)
          ? enabledSinceDate
          : todayKey,
    };
  }

  async function handleQuickToggle() {
    if (saving) return;
    const nextEnabled = !resolved.enabled;
    setEnabled(nextEnabled);
    setSaving(true);
    setNotice(null);
    try {
      const draft = buildConfigDraft(nextEnabled);
      const res = await onSaveConfig(draft);
      if (nextEnabled) {
        const total = res.filledCount + res.updatedCount;
        setNotice(
          total > 0
            ? `Включено · автоматично попълнени ${total} ${total === 1 ? 'ден' : 'дни'}.`
            : 'Авто-протеинът е включен.',
        );
      } else {
        setNotice('Авто-протеинът е изключен.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveForm(fromDateOverride?: string) {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const draft = buildConfigDraft(fromDateOverride ? true : enabled);
      if (fromDateOverride) {
        setEnabled(true);
      }
      const res = await onSaveConfig(draft, { fromDateOverride });
      if (!draft.enabled) {
        setNotice('Настройките са запазени (изключено).');
      } else if (res.filledCount > 0 || res.updatedCount > 0) {
        const parts: string[] = [];
        if (res.filledCount > 0) {
          parts.push(
            `попълнени ${res.filledCount} ${res.filledCount === 1 ? 'пропуснат ден' : 'пропуснати дни'}`,
          );
        }
        if (res.updatedCount > 0) {
          parts.push(`обновени ${res.updatedCount} авто-записа`);
        }
        setNotice(`Запазено · ${parts.join(', ')}.`);
      } else {
        setNotice(
          'Запазено · няма пропуснати дни за попълване (ръчните записи са защитени).',
        );
      }
    } finally {
      setSaving(false);
    }
  }

  const summaryText = formatAutoProteinSummaryBg(config);
  const isActive = Boolean(config?.enabled);

  return (
    <div
      data-testid="auto-protein-settings-strip"
      className={`mt-3 rounded-xl border transition-colors ${
        isActive
          ? 'border-emerald-500/30 bg-emerald-950/15'
          : 'border-white/10 bg-[#131926]'
      }`}
    >
      {/* Компактен 1-редов хедър */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          data-testid="auto-protein-expand-btn"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
        >
          <Zap
            className={`h-3.5 w-3.5 shrink-0 ${
              isActive ? 'text-emerald-400' : 'text-slate-400'
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <span className="text-xs font-semibold text-slate-200">
              Авто-протеин при пропуск
            </span>
            <span className="mx-1.5 text-slate-600">·</span>
            <span
              data-testid="auto-protein-status-summary"
              className={`font-mono text-[11px] tabular-nums ${
                isActive ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              {summaryText}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            data-testid="auto-protein-quick-toggle"
            onClick={() => void handleQuickToggle()}
            className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isActive
                ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'border-white/15 bg-[#141B27] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            {isActive ? 'Вкл.' : 'Изкл.'}
          </button>

          <button
            type="button"
            aria-expanded={expanded}
            data-testid="auto-protein-settings-btn"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-[#141B27] px-2 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:text-white cursor-pointer"
          >
            <span>Настройки</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Разгънат панел за настройки */}
      {expanded && (
        <div
          data-testid="auto-protein-settings-panel"
          className="space-y-3 border-t border-white/10 px-3.5 py-3 text-xs"
        >
          <p className="text-[11px] leading-relaxed text-slate-400">
            Ако пропуснеш да въведеш протеин за деня, приложението автоматично записва
            стандартната ти стойност директно в полето <strong className="text-slate-200">Протеин (g)</strong>.
            Ръчно въведените числа никога не се презаписват.
          </p>

          {/* Ред 1: Включено + Стандартен протеин + Активно от дата */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="auto-protein-default-input"
                className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-300"
              >
                <span>Стандартен протеин (g)</span>
                {suggestedGrams !== undefined &&
                  suggestedGrams > 0 &&
                  String(suggestedGrams) !== defaultGramsStr && (
                    <button
                      type="button"
                      onClick={() => {
                        setDefaultGramsStr(String(suggestedGrams));
                        setWorkoutGramsStr(String(Math.min(600, suggestedGrams + 10)));
                        setRestGramsStr(String(Math.max(10, suggestedGrams - 10)));
                      }}
                      className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[var(--accent-text)] hover:underline cursor-pointer"
                    >
                      <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>{suggestedGrams} г</span>
                    </button>
                  )}
              </label>
              <input
                id="auto-protein-default-input"
                data-testid="auto-protein-default-input"
                type="number"
                inputMode="numeric"
                min={10}
                max={600}
                step={1}
                value={defaultGramsStr}
                onChange={(e) => setDefaultGramsStr(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-sm tabular-nums text-white focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="auto-protein-since-date"
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Попълвай пропуски от дата
              </label>
              <input
                id="auto-protein-since-date"
                data-testid="auto-protein-since-date"
                type="date"
                max={todayKey}
                value={enabledSinceDate}
                onChange={(e) => setEnabledSinceDate(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)]"
              />
            </div>

            <div className="flex items-end">
              <label className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-[#0F141F] px-2.5 text-xs text-slate-200">
                <input
                  type="checkbox"
                  data-testid="auto-protein-enabled-checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-white/25 bg-[#141B27] accent-emerald-500"
                />
                <span className="font-medium">Активно авто-попълване</span>
              </label>
            </div>
          </div>

          {/* Ред 2: Тригер кога да се попълва */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
              <span>Кога да се попълва днешният ден</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {TRIGGER_OPTIONS.map((opt) => {
                const active = applyTrigger === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`auto-protein-trigger-${opt.id}`}
                    onClick={() => setApplyTrigger(opt.id)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 text-white'
                        : 'border-white/10 bg-[#0F141F] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>

            {applyTrigger === 'after_hour' && (
              <div className="mt-2 flex items-center gap-2">
                <label
                  htmlFor="auto-protein-after-hour"
                  className="text-[11px] text-slate-300"
                >
                  Попълвай днешния ден след час:
                </label>
                <select
                  id="auto-protein-after-hour"
                  data-testid="auto-protein-after-hour"
                  value={afterHour}
                  onChange={(e) => setAfterHour(Number(e.target.value))}
                  className="h-8 rounded-lg border border-white/15 bg-[#0F141F] px-2 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)]"
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00 ч.
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Ред 3: Опционални разделяния и защита при болест */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-[#0F141F] px-3 py-2 text-xs text-slate-200">
              <input
                type="checkbox"
                data-testid="auto-protein-split-checkbox"
                checked={useSplit}
                onChange={(e) => setUseSplit(e.target.checked)}
                className="h-4 w-4 rounded border-white/25 bg-[#141B27] accent-[var(--accent)]"
              />
              <Dumbbell className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Различен за тренировъчен / почивен ден</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-[#0F141F] px-3 py-2 text-xs text-slate-200">
              <input
                type="checkbox"
                data-testid="auto-protein-illness-checkbox"
                checked={pauseOnIllness}
                onChange={(e) => setPauseOnIllness(e.target.checked)}
                className="h-4 w-4 rounded border-white/25 bg-[#141B27] accent-amber-400"
              />
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
              <span>Пауза при активна болест / темп. ≥ 37.5°C</span>
            </label>
          </div>

          {useSplit && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-white/10 bg-[#0F141F] p-2.5">
              <div>
                <label
                  htmlFor="auto-protein-workout-input"
                  className="mb-1 block text-[11px] font-medium text-emerald-300"
                >
                  Тренировъчен ден (g)
                </label>
                <input
                  id="auto-protein-workout-input"
                  data-testid="auto-protein-workout-input"
                  type="number"
                  inputMode="numeric"
                  min={10}
                  max={600}
                  step={1}
                  value={workoutGramsStr}
                  onChange={(e) => setWorkoutGramsStr(e.target.value)}
                  className="h-8 w-full rounded-md border border-white/15 bg-[#141B27] px-2 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label
                  htmlFor="auto-protein-rest-input"
                  className="mb-1 block text-[11px] font-medium text-sky-300"
                >
                  Почивен ден (g)
                </label>
                <input
                  id="auto-protein-rest-input"
                  data-testid="auto-protein-rest-input"
                  type="number"
                  inputMode="numeric"
                  min={10}
                  max={600}
                  step={1}
                  value={restGramsStr}
                  onChange={(e) => setRestGramsStr(e.target.value)}
                  className="h-8 w-full rounded-md border border-white/15 bg-[#141B27] px-2 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)]"
                />
              </div>
            </div>
          )}

          {/* Действия */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                data-testid="auto-protein-save-btn"
                onClick={() => void handleSaveForm()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saving ? 'Записване…' : 'Запази и приложи'}</span>
              </button>

              <button
                type="button"
                disabled={saving}
                data-testid="auto-protein-backfill-7d-btn"
                onClick={() => void handleSaveForm(shiftDateKey(todayKey, -6))}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Попълни посл. 7 пропуснати дни</span>
              </button>
            </div>

            {notice && (
              <span
                data-testid="auto-protein-feedback"
                className="text-[11px] font-medium text-emerald-300"
              >
                {notice}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
