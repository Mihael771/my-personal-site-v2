import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  CustomExerciseMappings,
  DailyBiometricLog,
  DecisionLogEntry,
  HevyWorkout,
  PersonalWinCategory,
  PersonalWinEntry,
  UserProfile,
} from '../../types/fitness';
import { computeDecisionJournalReport } from '../../utils/decisionJournal';
import { computeDetailedWeeklyEffectiveVolume } from '../../utils/exerciseMuscleEngine';
import {
  diffCalendarDays,
  formatBgDate,
  isValidDateKey,
  shiftDateKey,
} from '../../utils/fitnessMath';
import {
  PERSONAL_WIN_CATEGORIES,
  PERSONAL_WIN_CATEGORY_LABELS,
  computePersonalMomentumReport,
  createPersonalWinEntry,
} from '../../utils/personalMomentumEngine';
import { DecisionJournalPanel } from './DecisionJournalPanel';

interface WeeklySetsAndPrsPanelProps {
  hevyWorkouts: HevyWorkout[];
  dailyLogs: DailyBiometricLog[];
  profile: UserProfile;
  todayKey: string;
  customExerciseMappings?: CustomExerciseMappings;
  personalWins?: PersonalWinEntry[];
  onAddPersonalWin?: (win: PersonalWinEntry) => Promise<void>;
  onDeletePersonalWin?: (winId: string) => Promise<void>;
  decisionLogs?: DecisionLogEntry[];
  onSaveDecisionLog?: (entry: DecisionLogEntry) => Promise<void>;
  onDeleteDecisionLog?: (decisionId: string) => Promise<void>;
  requestedRightTab?: 'wins' | 'decisions';
  requestSeq?: number;
}

export function WeeklySetsAndPrsPanel({
  hevyWorkouts,
  dailyLogs,
  profile,
  todayKey,
  customExerciseMappings,
  personalWins = [],
  onAddPersonalWin,
  onDeletePersonalWin,
  decisionLogs = [],
  onSaveDecisionLog,
  onDeleteDecisionLog,
  requestedRightTab,
  requestSeq,
}: WeeklySetsAndPrsPanelProps) {
  const [rightPanelTab, setRightPanelTab] = useState<'wins' | 'decisions'>(
    requestedRightTab ?? 'wins',
  );
  const [winText, setWinText] = useState('');
  const [winCategory, setWinCategory] = useState<PersonalWinCategory>('discipline');
  const [savingWin, setSavingWin] = useState(false);
  const [deletingWinId, setDeletingWinId] = useState<string | null>(null);
  const [winFeedback, setWinFeedback] = useState<string | null>(null);
  const [showAllWins, setShowAllWins] = useState(false);

  useEffect(() => {
    if (requestedRightTab && requestSeq) {
      setRightPanelTab(requestedRightTab);
    }
  }, [requestedRightTab, requestSeq]);

  const decisionSummary = useMemo(
    () => computeDecisionJournalReport(decisionLogs, todayKey),
    [decisionLogs, todayKey],
  );

  const { startDate, endDate } = useMemo(() => {
    const yesterday = shiftDateKey(todayKey, -1);
    const validDates = hevyWorkouts
      .map((w) => w.date)
      .filter((d) => isValidDateKey(d))
      .sort();
    let end = yesterday;
    if (validDates.length > 0) {
      const latest = validDates[validDates.length - 1];
      if (Math.abs(diffCalendarDays(latest, todayKey)) > 14) {
        end = latest;
      }
    }
    return { startDate: shiftDateKey(end, -6), endDate: end };
  }, [hevyWorkouts, todayKey]);

  const weeklyMuscleVolume = useMemo(
    () =>
      computeDetailedWeeklyEffectiveVolume({
        hevyWorkouts,
        startDate,
        endDate,
        customExerciseMappings,
      }),
    [hevyWorkouts, startDate, endDate, customExerciseMappings],
  );

  const bodyWeightKg = useMemo(() => {
    const sorted = [...dailyLogs]
      .filter((d) => typeof d.weightKg === 'number' && d.weightKg >= 30)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (sorted.length > 0) return sorted[0].weightKg as number;
    return typeof profile.weightKg === 'number' ? profile.weightKg : null;
  }, [dailyLogs, profile.weightKg]);

  const momentum = useMemo(
    () =>
      computePersonalMomentumReport({
        dailyLogs,
        hevyWorkouts,
        personalWins,
        todayKey,
        bodyWeightKg,
        weeklyPrStartDate: startDate,
        weeklyPrEndDate: endDate,
      }),
    [dailyLogs, hevyWorkouts, personalWins, todayKey, bodyWeightKg, startDate, endDate],
  );

  const maxSets = useMemo(
    () => Math.max(16, ...weeklyMuscleVolume.map((m) => m.effectiveSets)),
    [weeklyMuscleVolume],
  );

  const displayedPrs =
    momentum.weeklyPrs.length > 0
      ? momentum.weeklyPrs.slice(0, 5)
      : momentum.recentPrs.slice(0, 4);

  const sortedWins = useMemo(
    () => [...personalWins].sort((a, b) => b.date.localeCompare(a.date)),
    [personalWins],
  );
  const visibleWins = showAllWins ? sortedWins : sortedWins.slice(0, 3);

  const activeCategoryMeta =
    PERSONAL_WIN_CATEGORIES.find((c) => c.id === winCategory) ??
    PERSONAL_WIN_CATEGORIES[1];

  async function handleSubmitWin(e: FormEvent) {
    e.preventDefault();
    if (!onAddPersonalWin || savingWin) return;
    const entry = createPersonalWinEntry({
      text: winText,
      category: winCategory,
      date: todayKey,
    });
    if (!entry) return;

    setSavingWin(true);
    setWinFeedback(null);
    try {
      await onAddPersonalWin(entry);
      setWinText('');
      setWinFeedback('Записано в database.json');
    } catch {
      setWinFeedback('Неуспешен запис — опитай отново.');
    } finally {
      setSavingWin(false);
    }
  }

  async function handleRemoveWin(winId: string) {
    if (!onDeletePersonalWin || deletingWinId) return;
    setDeletingWinId(winId);
    setWinFeedback(null);
    try {
      await onDeletePersonalWin(winId);
    } finally {
      setDeletingWinId(null);
    }
  }

  return (
    <div
      data-testid="weekly-sets-and-prs-panel"
      className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
    >
      {/* Седмични ефективни серии по мускулни групи */}
      <div className="rounded-xl border border-white/10 bg-[#0F141F] p-5 lg:col-span-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              Седмични серии по мускулни групи
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Ефективни серии (1.0 основни + 0.5 вторични) за {formatBgDate(startDate)} – {formatBgDate(endDate)}
            </p>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            Оптимум: 10–18 сер.
          </span>
        </div>

        <div className="mt-4 space-y-2.5">
          {weeklyMuscleVolume.map((item) => {
            const pct = Math.min(100, Math.round((item.effectiveSets / maxSets) * 100));
            const barColor =
              item.effectiveSets >= 18
                ? 'bg-amber-400'
                : item.effectiveSets >= 8
                  ? 'bg-emerald-400'
                  : item.effectiveSets > 0
                    ? 'bg-sky-400'
                    : 'bg-white/15';

            return (
              <div key={item.id} className="flex items-center gap-3 text-xs">
                <span className="w-36 shrink-0 truncate text-slate-300">
                  {item.label}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-20 shrink-0 text-right font-mono font-semibold tabular-nums text-white">
                  {item.effectiveSets.toFixed(1)} сер.
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Разширена карта: Личен Моментум и Увереност (PR рекорди, чисти серии, сън/HRV, лични победи) */}
      <div
        data-testid="personal-momentum-card"
        data-module-id={rightPanelTab === 'decisions' ? 'decision-journal' : 'personal-momentum'}
        className="rounded-xl border border-white/10 bg-[#0F141F] p-5 lg:col-span-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              {rightPanelTab === 'wins'
                ? 'Личен Моментум и Увереност'
                : 'Дневник на решенията и интуицията'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {rightPanelTab === 'wins'
                ? 'Рекорди от Hevy, чисти серии без пороци, силен сън/HRV и лични победи'
                : 'Записвай ключови решения за 30 сек и проверявай реалната точност на преценката си'}
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-emerald-400">
            {rightPanelTab === 'wins'
              ? `${momentum.weeklyPrs.length} PR седм. · ${sortedWins.length} ${sortedWins.length === 1 ? 'победа' : 'победи'}`
              : decisionSummary.overall.accuracyPct !== null
                ? `${decisionSummary.overall.accuracyPct}% точност · ${decisionSummary.totalCount} зап.`
                : `${decisionSummary.totalCount} записа`}
          </span>
        </div>

        {/* Под-табове вътре в картата: Лични победи и PR | Дневник на решенията */}
        <div
          role="tablist"
          aria-label="Лични победи и дневник на решенията"
          className="mt-3.5 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#141B27] p-1"
        >
          <button
            type="button"
            role="tab"
            data-testid="momentum-subtab-wins"
            aria-selected={rightPanelTab === 'wins'}
            onClick={() => setRightPanelTab('wins')}
            className={`min-h-[36px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
              rightPanelTab === 'wins'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            Лични победи и PR ({sortedWins.length})
          </button>

          <button
            type="button"
            role="tab"
            data-testid="momentum-subtab-decisions"
            aria-selected={rightPanelTab === 'decisions'}
            onClick={() => setRightPanelTab('decisions')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
              rightPanelTab === 'decisions'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <span className="truncate">Дневник на решенията</span>
            {decisionSummary.dueForReview.length > 0 && (
              <span
                data-testid="momentum-decisions-due-tab-badge"
                className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                  rightPanelTab === 'decisions'
                    ? 'text-[var(--accent-contrast)] underline'
                    : 'text-amber-300'
                }`}
              >
                · Чака проверка ({decisionSummary.dueForReview.length})
              </span>
            )}
          </button>
        </div>

        {rightPanelTab === 'decisions' ? (
          <DecisionJournalPanel
            decisionLogs={decisionLogs}
            todayKey={todayKey}
            onSaveDecisionLog={onSaveDecisionLog}
            onDeleteDecisionLog={onDeleteDecisionLog}
          />
        ) : (
          <>
        {/* Автоматично напомняне при по-нисък днешен HRV или енергия */}
        {momentum.isLowDay && momentum.resilienceReminders.length > 0 && (
          <div
            data-testid="momentum-low-day-reminder"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3.5 py-3"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs">
              <span className="font-semibold text-amber-200">
                Напомняне за постигнатия напредък
              </span>
              {momentum.lowDayReasonText && (
                <span className="font-mono text-[11px] tabular-nums text-amber-300/80">
                  {momentum.lowDayReasonText}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              По-ниската енергия днес е временен физиологичен спад — фактите ти показват реална инерция:
            </p>
            <div className="mt-2.5 divide-y divide-amber-500/15">
              {momentum.resilienceReminders.map((item) => (
                <div
                  key={item.id}
                  className="py-2 first:pt-0.5 last:pb-0"
                >
                  <div className="flex items-baseline justify-between gap-2 text-[11px] text-slate-400">
                    <span>{item.sourceLabel}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatBgDate(item.date)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-white">
                    {item.title}
                  </div>
                  {item.detail && item.source !== 'win' && (
                    <div className="mt-0.5 text-[11px] text-emerald-300">
                      {item.detail}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3 компактни автоматично извлечени показателя */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-b border-white/[0.08] pb-4 sm:grid-cols-3 sm:divide-x sm:divide-white/[0.08]">
          <div className="sm:pr-3">
            <div className="text-[11px] text-slate-400">Серия без пороци</div>
            <div
              data-testid="momentum-vice-free-streak"
              className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-400"
            >
              {momentum.viceFreeStreakDays}{' '}
              <span className="text-xs font-normal text-slate-400">
                {momentum.viceFreeStreakDays === 1 ? 'ден' : 'дни'}
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
              {momentum.cleanDaysLast14}/{momentum.loggedDaysLast14} чисти (14д)
              {momentum.pornFreeStreakDays !== null
                ? ` · чист доп.: ${momentum.pornFreeStreakDays}д`
                : ''}
            </div>
          </div>

          <div className="sm:px-3">
            <div className="text-[11px] text-slate-400">Висок сън / HRV (30д)</div>
            <div
              data-testid="momentum-high-sleep-hrv-days"
              className="mt-1 font-mono text-lg font-bold tabular-nums text-sky-400"
            >
              {momentum.highSleepHrvDays30d}{' '}
              <span className="text-xs font-normal text-slate-400">
                / {momentum.loggedDays30d} д.
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-500">
              {momentum.topSleepHrvDays[0]
                ? `Пик: ${momentum.topSleepHrvDays[0].summary}`
                : momentum.baselineHrv30d !== null
                  ? `База HRV: ${momentum.baselineHrv30d} ms`
                  : 'Очаква данни за сън/HRV'}
            </div>
          </div>

          <div className="sm:pl-3">
            <div className="text-[11px] text-slate-400">Рекорди в Hevy (PR)</div>
            <div
              data-testid="momentum-pr-count"
              className="mt-1 font-mono text-lg font-bold tabular-nums text-white"
            >
              {momentum.weeklyPrs.length}{' '}
              <span className="text-xs font-normal text-slate-400">седм.</span>
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
              Общо скорошни: {momentum.recentPrs.length}
            </div>
          </div>
        </div>

        {/* Бърз 1-редов запис на лична победа извън залата */}
        {onAddPersonalWin && (
          <form
            data-testid="personal-win-form"
            onSubmit={handleSubmitWin}
            className="mt-4 border-b border-white/[0.08] pb-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="personal-win-input"
                className="text-xs font-semibold text-slate-200"
              >
                Лична победа извън залата
              </label>

              <div
                role="group"
                aria-label="Категория на победата"
                className="flex items-center gap-1 rounded-lg bg-white/[0.05] p-0.5"
              >
                {PERSONAL_WIN_CATEGORIES.map((cat) => {
                  const active = winCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-testid={`personal-win-cat-${cat.id}`}
                      onClick={() => setWinCategory(cat.id)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <input
                id="personal-win-input"
                data-testid="personal-win-input"
                type="text"
                maxLength={180}
                value={winText}
                onChange={(e) => {
                  setWinText(e.target.value);
                  if (winFeedback) setWinFeedback(null);
                }}
                placeholder={activeCategoryMeta.placeholderHint}
                className="h-9 flex-1 min-w-0 rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="personal-win-submit-btn"
                disabled={savingWin || !winText.trim()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{savingWin ? 'Запис…' : 'Запиши'}</span>
              </button>
            </div>

            {winFeedback && (
              <div
                role="status"
                className="mt-1.5 text-[11px] text-emerald-400"
              >
                {winFeedback}
              </div>
            )}
          </form>
        )}

        {/* Списък с последните лични победи извън залата */}
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">
              Последни лични победи
            </span>
            {sortedWins.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllWins((prev) => !prev)}
                className="text-[11px] font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showAllWins ? 'Покажи по-малко' : `Всички (${sortedWins.length})`}
              </button>
            )}
          </div>

          {visibleWins.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">
              Запиши първата си 1-редова победа горе (социална, дисциплина или нагласа) — ще се пази в базата и ще те подкрепя в по-уморени дни.
            </p>
          ) : (
            <div
              data-testid="personal-wins-list"
              className="mt-2 divide-y divide-white/[0.06]"
            >
              {visibleWins.map((win) => (
                <div
                  key={win.id}
                  className="flex items-start justify-between gap-2 py-2 first:pt-0.5 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white break-words">
                      {win.text}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span>{PERSONAL_WIN_CATEGORY_LABELS[win.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatBgDate(win.date)}
                      </span>
                    </div>
                  </div>
                  {onDeletePersonalWin && (
                    <button
                      type="button"
                      disabled={deletingWinId === win.id}
                      onClick={() => void handleRemoveWin(win.id)}
                      aria-label={`Изтрий победа: ${win.text}`}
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

        {/* Постигнати лични рекорди (PR) от Hevy */}
        <div className="mt-4 border-t border-white/[0.08] pt-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">
              {momentum.weeklyPrs.length > 0
                ? 'Постигнати рекорди (PR) през седмицата'
                : 'Последни рекорди (PR) от Hevy'}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {displayedPrs.length} показани
            </span>
          </div>

          {displayedPrs.length === 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Няма записани Rep или Volume PR-и все още. Провери „⚡ Днешна готовност“ за следващата най-близка PR мишена.
            </p>
          ) : (
            <div className="mt-2 divide-y divide-white/[0.06]">
              {displayedPrs.map((ev, idx) => (
                <div
                  key={`${ev.workoutId}-${ev.exerciseTitle}-${idx}`}
                  className="py-2 first:pt-0.5 last:pb-0"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {ev.exerciseTitle}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                      {formatBgDate(ev.date)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-emerald-400">
                    {ev.summaryText}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
}
