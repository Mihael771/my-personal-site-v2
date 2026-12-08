import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DecisionCategory,
  DecisionLogEntry,
  DecisionMentalState,
  DecisionReviewDays,
} from '../../types/fitness';
import {
  DECISION_CATEGORY_LABELS,
  DECISION_CATEGORY_OPTIONS,
  DECISION_MENTAL_STATE_LABELS,
  DECISION_MENTAL_STATE_OPTIONS,
  DECISION_REVIEW_DAYS_OPTIONS,
  addDaysToIsoDate,
  computeDecisionJournalReport,
  createDecisionLogEntry,
} from '../../utils/decisionJournal';
import { formatBgDate } from '../../utils/fitnessMath';

export interface DecisionJournalPanelProps {
  decisionLogs: DecisionLogEntry[];
  todayKey: string;
  onSaveDecisionLog?: (entry: DecisionLogEntry) => Promise<void>;
  onDeleteDecisionLog?: (decisionId: string) => Promise<void>;
}

export function DecisionJournalPanel({
  decisionLogs,
  todayKey,
  onSaveDecisionLog,
  onDeleteDecisionLog,
}: DecisionJournalPanelProps) {
  const [category, setCategory] = useState<DecisionCategory>('personal');
  const [decisionText, setDecisionText] = useState('');
  const [expectedOutcomeText, setExpectedOutcomeText] = useState('');
  const [mentalState, setMentalState] = useState<DecisionMentalState>('calm_logic');
  const [reviewDays, setReviewDays] = useState<DecisionReviewDays>(14);
  const [savingNew, setSavingNew] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Per-entry actualOutcome drafts while reviewing due decisions
  const [outcomeDrafts, setOutcomeDrafts] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showAllReviewed, setShowAllReviewed] = useState(false);

  const report = useMemo(
    () => computeDecisionJournalReport(decisionLogs, todayKey),
    [decisionLogs, todayKey],
  );

  const previewReviewDate = useMemo(
    () => addDaysToIsoDate(todayKey, reviewDays),
    [todayKey, reviewDays],
  );

  async function handleSubmitDecision(e: FormEvent) {
    e.preventDefault();
    if (!onSaveDecisionLog || savingNew) return;
    const entry = createDecisionLogEntry({
      date: todayKey,
      category,
      decision: decisionText,
      expectedOutcome: expectedOutcomeText,
      mentalState,
      reviewDays,
    });
    if (!entry) return;

    setSavingNew(true);
    setFeedback(null);
    try {
      await onSaveDecisionLog(entry);
      setDecisionText('');
      setExpectedOutcomeText('');
      setFeedback(
        `Записано в database.json · Проверка на ${formatBgDate(entry.reviewDate)}.`,
      );
    } catch {
      setFeedback('Грешка при запис в database.json.');
    } finally {
      setSavingNew(false);
    }
  }

  async function handleResolveDecision(
    entry: DecisionLogEntry,
    wasRight: boolean,
  ) {
    if (!onSaveDecisionLog || reviewingId) return;
    setReviewingId(entry.id);
    try {
      const cleanOutcome = (outcomeDrafts[entry.id] ?? '').trim().slice(0, 600);
      await onSaveDecisionLog({
        ...entry,
        wasRight,
        ...(cleanOutcome ? { actualOutcome: cleanOutcome } : {}),
      });
      setOutcomeDrafts((prev) => {
        const next = { ...prev };
        delete next[entry.id];
        return next;
      });
    } finally {
      setReviewingId(null);
    }
  }

  async function handleDelete(decisionId: string) {
    if (!onDeleteDecisionLog || deletingId) return;
    setDeletingId(decisionId);
    try {
      await onDeleteDecisionLog(decisionId);
    } finally {
      setDeletingId(null);
    }
  }

  const visibleReviewed = showAllReviewed
    ? report.reviewed
    : report.reviewed.slice(0, 4);

  return (
    <div data-testid="decision-journal-panel" className="mt-4 space-y-4">
      {/* 1. Статистика на точността: Общо + Спокойна глава/Интуиция vs Под емоция */}
      <div
        data-testid="decision-accuracy-stats"
        className="border-b border-white/[0.08] pb-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:divide-x sm:divide-white/[0.08]">
          <div className="sm:pr-3">
            <div className="text-[11px] text-slate-400">Обща точност</div>
            <div
              data-testid="decision-overall-accuracy"
              className="mt-1 font-mono text-lg font-bold tabular-nums text-white"
            >
              {report.overall.accuracyPct !== null
                ? `${report.overall.accuracyPct}%`
                : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
              {report.overall.totalCount > 0
                ? `${report.overall.rightCount}/${report.overall.totalCount} верни`
                : 'Няма проверени'}
            </div>
          </div>

          <div className="sm:px-3">
            <div className="text-[11px] text-slate-400">
              Спокойна глава / Интуиция
            </div>
            <div
              data-testid="decision-calm-gut-accuracy"
              className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-400"
            >
              {report.calmOrGut.accuracyPct !== null
                ? `${report.calmOrGut.accuracyPct}%`
                : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
              {report.calmOrGut.totalCount > 0
                ? `${report.calmOrGut.rightCount}/${report.calmOrGut.totalCount} (лог.: ${report.calmLogic.totalCount}, инт.: ${report.gutFeeling.totalCount})`
                : 'Очаква данни'}
            </div>
          </div>

          <div className="sm:pl-3">
            <div className="text-[11px] text-slate-400">
              Под емоция / кортизол
            </div>
            <div
              data-testid="decision-emotional-accuracy"
              className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-300"
            >
              {report.emotionalImpulse.accuracyPct !== null
                ? `${report.emotionalImpulse.accuracyPct}%`
                : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
              {report.emotionalImpulse.totalCount > 0
                ? `${report.emotionalImpulse.rightCount}/${report.emotionalImpulse.totalCount} верни`
                : 'Очаква данни'}
            </div>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-300">
          {report.comparisonInsight}
        </p>
      </div>

      {/* 2. Автоматично напомняне: Чака проверка (X) */}
      {report.dueForReview.length > 0 && (
        <div
          data-testid="decision-due-review-section"
          className="rounded-xl border border-amber-400/45 bg-amber-950/25 p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/20 pb-2.5">
            <div className="flex items-center gap-2">
              <Clock
                className="h-4 w-4 text-amber-300 shrink-0"
                aria-hidden="true"
              />
              <span
                data-testid="decision-due-badge"
                className="text-xs font-bold text-amber-200 tabular-nums"
              >
                Чака проверка ({report.dueForReview.length})
              </span>
            </div>
            <span className="text-[11px] text-amber-200/80">
              Срокът настъпи — отбележи реалния развой
            </span>
          </div>

          <div className="divide-y divide-amber-400/15">
            {report.dueForReview.map((item) => {
              const busy = reviewingId === item.id;
              return (
                <div
                  key={item.id}
                  data-testid={`decision-due-item-${item.id}`}
                  className="py-3 first:pt-0.5 last:pb-0 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200/80">
                    <span>
                      {DECISION_CATEGORY_LABELS[item.category]} ·{' '}
                      {DECISION_MENTAL_STATE_LABELS[item.mentalState]}
                    </span>
                    <span className="font-mono tabular-nums">
                      Записано {formatBgDate(item.date)} · Срок{' '}
                      {formatBgDate(item.reviewDate)}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-white">
                      {item.decision}
                    </div>
                    <div className="text-xs text-slate-300">
                      <span className="text-slate-400">Очаквах: </span>
                      {item.expectedOutcome}
                    </div>
                  </div>

                  <input
                    type="text"
                    data-testid={`decision-outcome-input-${item.id}`}
                    value={outcomeDrafts[item.id] ?? ''}
                    onChange={(e) =>
                      setOutcomeDrafts((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    placeholder="Какъв беше реалният развой? (кратка бележка)…"
                    className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid={`decision-mark-right-${item.id}`}
                      disabled={busy}
                      onClick={() => void handleResolveDecision(item, true)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/30 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Оказах се прав</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`decision-mark-wrong-${item.id}`}
                      disabled={busy}
                      onClick={() => void handleResolveDecision(item, false)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-500/15 border border-rose-400/45 px-3 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Сгреших</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Бърза форма за запис (30 секунди) */}
      {onSaveDecisionLog && (
        <form
          data-testid="decision-log-form"
          onSubmit={handleSubmitDecision}
          className="space-y-3 border-b border-white/[0.08] pb-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">
              Нов запис (30 секунди)
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              Проверка: {formatBgDate(previewReviewDate)}
            </span>
          </div>

          {/* Категория */}
          <div
            role="group"
            aria-label="Категория на решението"
            className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#141B27] p-1"
          >
            {DECISION_CATEGORY_OPTIONS.map((opt) => {
              const active = category === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`decision-cat-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => setCategory(opt.id)}
                  className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Какво решавам + Какво очаквам */}
          <div className="space-y-2">
            <input
              type="text"
              data-testid="decision-what-input"
              maxLength={600}
              value={decisionText}
              onChange={(e) => {
                setDecisionText(e.target.value);
                if (feedback) setFeedback(null);
              }}
              placeholder="Какво решавам? (напр. „Спирам да пиша пръв 5 дни“ или „Сменям програмата“)"
              aria-label="Какво решавам"
              className="h-9 w-full rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
            />

            <input
              type="text"
              data-testid="decision-expected-input"
              maxLength={600}
              value={expectedOutcomeText}
              onChange={(e) => {
                setExpectedOutcomeText(e.target.value);
                if (feedback) setFeedback(null);
              }}
              placeholder="Какво очаквам да се случи?"
              aria-label="Какво очаквам да се случи"
              className="h-9 w-full rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {/* Състояние в момента */}
          <div className="space-y-1">
            <span className="block text-[11px] text-slate-400">
              Състояние в момента
            </span>
            <div
              role="group"
              aria-label="Състояние в момента"
              className="grid grid-cols-1 gap-1 rounded-lg border border-white/10 bg-[#141B27] p-1 sm:grid-cols-3"
            >
              {DECISION_MENTAL_STATE_OPTIONS.map((opt) => {
                const active = mentalState === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`decision-state-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => setMentalState(opt.id)}
                    className={`min-h-[34px] rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? opt.id === 'emotional_impulse'
                          ? 'bg-amber-500/85 text-slate-950 font-semibold'
                          : 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Срок за проверка + Запис */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Срок за проверка"
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141B27] p-1"
            >
              {DECISION_REVIEW_DAYS_OPTIONS.map((opt) => {
                const active = reviewDays === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`decision-days-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => setReviewDays(opt.id)}
                    className={`min-h-[32px] rounded-md px-2.5 font-mono text-xs tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              data-testid="decision-submit-btn"
              disabled={
                savingNew || !decisionText.trim() || !expectedOutcomeText.trim()
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{savingNew ? 'Запис…' : 'Запиши решение'}</span>
            </button>
          </div>

          {feedback && (
            <div
              role="status"
              data-testid="decision-form-feedback"
              className="text-[11px] font-medium text-emerald-400"
            >
              {feedback}
            </div>
          )}
        </form>
      )}

      {/* 4. Предстоящи за проверка */}
      {report.upcoming.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">
              Активни решения (чакат дата)
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {report.upcoming.length}
            </span>
          </div>

          <div
            data-testid="decision-upcoming-list"
            className="divide-y divide-white/[0.06]"
          >
            {report.upcoming.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 py-2 first:pt-0.5 last:pb-0"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-xs font-medium text-white break-words">
                    {item.decision}
                  </div>
                  <div className="text-[11px] text-slate-300 break-words">
                    <span className="text-slate-500">Прогноза: </span>
                    {item.expectedOutcome}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    <span>{DECISION_CATEGORY_LABELS[item.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{DECISION_MENTAL_STATE_LABELS[item.mentalState]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      Проверка {formatBgDate(item.reviewDate)}
                    </span>
                  </div>
                </div>
                {onDeleteDecisionLog && (
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => void handleDelete(item.id)}
                    aria-label={`Изтрий решение: ${item.decision}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-white/5 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Проверени решения (архив на интуицията) */}
      <div className="border-t border-white/[0.08] pt-3 space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">
            Проверени решения
          </span>
          {report.reviewed.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllReviewed((prev) => !prev)}
              className="text-[11px] font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showAllReviewed
                ? 'Покажи по-малко'
                : `Всички (${report.reviewed.length})`}
            </button>
          )}
        </div>

        {visibleReviewed.length === 0 ? (
          <p className="text-xs text-slate-400">
            След като оцениш първото решение при настъпване на срока му, тук ще се трупа реалната ти история на точността.
          </p>
        ) : (
          <div
            data-testid="decision-reviewed-list"
            className="divide-y divide-white/[0.06]"
          >
            {visibleReviewed.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 py-2 first:pt-0.5 last:pb-0"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`font-semibold ${
                        item.wasRight ? 'text-emerald-400' : 'text-rose-300'
                      }`}
                    >
                      {item.wasRight ? 'Оказах се прав' : 'Сгреших'}
                    </span>
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-400">
                      {DECISION_CATEGORY_LABELS[item.category]}
                    </span>
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-400">
                      {DECISION_MENTAL_STATE_LABELS[item.mentalState]}
                    </span>
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatBgDate(item.date)}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-white break-words">
                    {item.decision}
                  </div>
                  {item.actualOutcome && (
                    <div className="text-[11px] text-slate-300 break-words">
                      <span className="text-slate-500">Реален развой: </span>
                      {item.actualOutcome}
                    </div>
                  )}
                </div>
                {onDeleteDecisionLog && (
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => void handleDelete(item.id)}
                    aria-label={`Изтрий решение: ${item.decision}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-white/5 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
