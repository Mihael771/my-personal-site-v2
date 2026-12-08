import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ExternalLink,
  Target,
} from 'lucide-react';
import type {
  DailyBiometricLog,
  DiaryState,
  HevyWorkout,
  PersonalWinEntry,
  UserProfile,
} from '../../types/fitness';
import { formatBgDate, formatBgNumericDate } from '../../utils/fitnessMath';
import { resolveExternalGeminiTargetUrl } from '../../utils/liveAiCoach';
import type { AppPage } from '../../utils/navigation';
import { generateWeeklyAudit } from '../../utils/weeklyAudit';
import {
  computeWeeklyScorecardReport,
  type WeeklyComparisonItem,
} from '../../utils/weeklyScorecard';

interface WeeklyScorecardPanelProps {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  habitItems: string[];
  profile: UserProfile;
  todayKey: string;
  dailyStepsGoal?: number;
  personalWins?: PersonalWinEntry[];
  userSettings?: DiaryState['userSettings'];
  externalGeminiFitnessUrl?: string;
  onNavigate?: (page: AppPage) => void;
  embedded?: boolean;
}

function getScoreStrokeColor(score: number, hasAnyData: boolean): string {
  if (!hasAnyData) return '#475569';
  if (score >= 82) return '#10b981';
  if (score >= 68) return '#38bdf8';
  if (score >= 50) return '#f59e0b';
  return '#f43f5e';
}

function getScoreTextColor(score: number, hasAnyData: boolean): string {
  if (!hasAnyData) return 'text-slate-400';
  if (score >= 82) return 'text-emerald-400';
  if (score >= 68) return 'text-sky-400';
  if (score >= 50) return 'text-amber-300';
  return 'text-rose-400';
}

function getDeltaToneClass(item: WeeklyComparisonItem): string {
  if (item.direction === 'flat') return 'text-slate-400';
  if (item.sentiment === 'positive') return 'text-emerald-400';
  if (item.sentiment === 'negative') return 'text-rose-400';
  return 'text-amber-300';
}

function getDirectionArrow(direction: WeeklyComparisonItem['direction']): string {
  if (direction === 'up') return '▲';
  if (direction === 'down') return '▼';
  return '—';
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
  } catch {
    return false;
  }
  return false;
}

export function WeeklyScorecardPanel({
  dailyLogs,
  hevyWorkouts,
  habitItems,
  profile,
  todayKey,
  dailyStepsGoal = 10000,
  personalWins = [],
  userSettings,
  externalGeminiFitnessUrl,
  onNavigate,
  embedded = false,
}: WeeklyScorecardPanelProps) {
  const [auditCopied, setAuditCopied] = useState(false);
  const [showAuditPreview, setShowAuditPreview] = useState(false);

  const report = useMemo(
    () =>
      computeWeeklyScorecardReport({
        dailyLogs,
        hevyWorkouts,
        habitItems,
        profile,
        todayKey,
        dailyStepsGoal,
      }),
    [dailyLogs, hevyWorkouts, habitItems, profile, todayKey, dailyStepsGoal],
  );

  const weeklyAudit = useMemo(
    () =>
      generateWeeklyAudit({
        dailyLogs,
        hevyWorkouts,
        personalWins,
        profile,
        userSettings,
        todayKey,
      }),
    [dailyLogs, hevyWorkouts, personalWins, profile, userSettings, todayKey],
  );

  const geminiTargetUrl = useMemo(
    () =>
      resolveExternalGeminiTargetUrl(
        externalGeminiFitnessUrl ?? userSettings?.externalGeminiFitnessUrl,
      ),
    [externalGeminiFitnessUrl, userSettings?.externalGeminiFitnessUrl],
  );

  async function handleCopyWeeklyAudit() {
    const ok = await copyTextToClipboard(weeklyAudit.clipboardText);
    if (ok) {
      setAuditCopied(true);
      window.setTimeout(() => setAuditCopied(false), 2600);
    }
  }

  const gaugeRadius = 54;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset =
    gaugeCircumference - (report.overallScore / 100) * gaugeCircumference;
  const strokeColor = getScoreStrokeColor(report.overallScore, report.hasAnyData);

  const breakdownRows = [
    { label: 'Сън и свежест', value: report.scoreBreakdown.sleep },
    { label: 'Силови тренировки', value: report.scoreBreakdown.training },
    { label: 'Дисциплина и навици', value: report.scoreBreakdown.discipline },
    { label: 'Крачки и енергия', value: report.scoreBreakdown.activityEnergy },
    {
      label: 'Готовност и тестостерон',
      value: report.scoreBreakdown.readinessHormonal,
    },
  ];

  return (
    <section
      id="weekly"
      data-testid="weekly-scorecard-page"
      aria-label="Неделен обзор"
      className={embedded ? '' : 'mx-auto max-w-[1280px] px-4 py-8 sm:px-6'}
    >
      {/* Заглавна лента */}
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-400">
            <CalendarCheck2
              className="h-4 w-4 text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <span>Завършена седмица: {formatBgDate(report.currentWeek.startDate)} – {formatBgDate(report.currentWeek.endDate)}</span>
            <span aria-hidden="true">·</span>
            <span>Спрямо: {formatBgDate(report.previousWeek.startDate)} – {formatBgDate(report.previousWeek.endDate)}</span>
          </div>
          {embedded ? (
            <h2 className="mt-1.5 font-display text-xl font-bold tracking-tight text-white">
              🏆 Неделен обзор (Weekly Scorecard)
            </h2>
          ) : (
            <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl text-balance">
              Неделен обзор (Weekly Scorecard)
            </h1>
          )}
          <p className="mt-1 max-w-2xl text-xs sm:text-sm text-slate-400">
            Сравнение на последните 7 приключени дни (от вчера назад, без днешния незавършен ден) спрямо предходната седмица по ключови показатели и Авто-Одит.
          </p>
        </div>

        {onNavigate && !embedded && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('checkin')}
              className="inline-flex h-9 items-center rounded-lg border border-white/15 bg-[#141B27] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
            >
              Отвори Дневен запис
            </button>
            <button
              type="button"
              onClick={() => onNavigate('coach')}
              className="inline-flex h-9 items-center rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Към Интелигентен треньор
            </button>
          </div>
        )}
      </div>

      {/* Компактна карта: Седмичен „Авто-Одит“ (0 API) с бутон за копиране към Gemini Pro */}
      <div
        data-testid="weekly-auto-audit-card"
        data-module-id="weekly-auto-audit"
        className="mt-5 rounded-2xl border border-white/12 bg-[#0F141F] p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 border-b border-white/10 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-400">
              <span>Седмичен „Авто-Одит“ · 0 API</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-300">
                {formatBgNumericDate(weeklyAudit.current.startDate)} –{' '}
                {formatBgNumericDate(weeklyAudit.current.endDate)} vs предх. 7 д.
              </span>
            </div>
            <h3 className="mt-0.5 font-display text-base font-bold text-white">
              📋 Сравнителен седмичен отчет за Gemini Pro
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="copy-weekly-audit-btn"
              onClick={() => void handleCopyWeeklyAudit()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                auditCopied
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-[var(--accent)] text-[var(--accent-contrast)] hover:opacity-90'
              }`}
            >
              {auditCopied ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {auditCopied ? 'Отчетът е копиран ✓' : 'Копирай седмичния отчет'}
              </span>
            </button>

            <a
              href={geminiTargetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap"
            >
              <span>Gemini Pro</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>

            <button
              type="button"
              data-testid="toggle-weekly-audit-preview-btn"
              onClick={() => setShowAuditPreview((prev) => !prev)}
              aria-expanded={showAuditPreview}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white whitespace-nowrap cursor-pointer"
            >
              <span>{showAuditPreview ? 'Скрий' : 'Преглед'}</span>
              {showAuditPreview ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* 6 компактни сравнителни показателя */}
        <div className="mt-3.5 grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
          {/* 1. Тренировки и обем */}
          <div className="rounded-xl border border-white/8 bg-[#141B27] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">Тренировки & обем</div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
              {weeklyAudit.current.workoutsCount} тр. ·{' '}
              {weeklyAudit.current.totalVolumeKg.toLocaleString('bg-BG')} кг
            </div>
            <div
              className={`mt-0.5 font-mono text-[10px] tabular-nums ${
                weeklyAudit.deltas.volumeDeltaKg > 0
                  ? 'text-emerald-400'
                  : weeklyAudit.deltas.volumeDeltaKg < 0
                    ? 'text-amber-300'
                    : 'text-slate-400'
              }`}
            >
              {weeklyAudit.deltas.workoutsDelta >= 0 ? '+' : ''}
              {weeklyAudit.deltas.workoutsDelta} тр. ·{' '}
              {weeklyAudit.deltas.volumeDeltaPct !== null
                ? `${weeklyAudit.deltas.volumeDeltaPct >= 0 ? '+' : ''}${weeklyAudit.deltas.volumeDeltaPct.toFixed(1)}%`
                : `${weeklyAudit.deltas.volumeDeltaKg >= 0 ? '+' : ''}${weeklyAudit.deltas.volumeDeltaKg} кг`}
            </div>
          </div>

          {/* 2. Среден сън */}
          <div className="rounded-xl border border-white/8 bg-[#141B27] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">Среден сън</div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
              {weeklyAudit.current.avgSleepHours !== null
                ? `${weeklyAudit.current.avgSleepHours.toFixed(1)} ч`
                : '—'}
            </div>
            <div
              className={`mt-0.5 font-mono text-[10px] tabular-nums ${
                (weeklyAudit.deltas.sleepDeltaHours ?? 0) > 0.05
                  ? 'text-emerald-400'
                  : (weeklyAudit.deltas.sleepDeltaHours ?? 0) < -0.15
                    ? 'text-rose-400'
                    : 'text-slate-400'
              }`}
            >
              {weeklyAudit.deltas.sleepDeltaHours !== null
                ? `${weeklyAudit.deltas.sleepDeltaHours >= 0 ? '+' : ''}${weeklyAudit.deltas.sleepDeltaHours.toFixed(1)} ч vs предх.`
                : 'Няма база предх. 7д'}
            </div>
          </div>

          {/* 3. Среден HRV и RHR */}
          <div className="rounded-xl border border-white/8 bg-[#141B27] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">HRV / RHR</div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
              {weeklyAudit.current.avgHrvMs !== null
                ? `${weeklyAudit.current.avgHrvMs.toFixed(0)} ms`
                : '—'}{' '}
              /{' '}
              {weeklyAudit.current.avgRhrBpm !== null
                ? `${weeklyAudit.current.avgRhrBpm.toFixed(0)} bpm`
                : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-400">
              {weeklyAudit.deltas.hrvDeltaMs !== null
                ? `HRV ${weeklyAudit.deltas.hrvDeltaMs >= 0 ? '+' : ''}${weeklyAudit.deltas.hrvDeltaMs.toFixed(1)}`
                : 'HRV —'}
              {' · '}
              {weeklyAudit.deltas.rhrDeltaBpm !== null
                ? `RHR ${weeklyAudit.deltas.rhrDeltaBpm >= 0 ? '+' : ''}${weeklyAudit.deltas.rhrDeltaBpm.toFixed(1)}`
                : 'RHR —'}
            </div>
          </div>

          {/* 4. % Дни без пороци */}
          <div className="rounded-xl border border-white/8 bg-[#141B27] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">Дни без пороци</div>
            <div
              className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                (weeklyAudit.current.viceFreePct ?? 0) >= 85
                  ? 'text-emerald-400'
                  : (weeklyAudit.current.viceFreePct ?? 100) < 60
                    ? 'text-rose-400'
                    : 'text-white'
              }`}
            >
              {weeklyAudit.current.viceFreePct !== null
                ? `${weeklyAudit.current.viceFreePct}%`
                : '—'}
              {weeklyAudit.current.loggedHabitDays > 0 && (
                <span className="ml-1 text-[11px] font-normal text-slate-400">
                  ({weeklyAudit.current.viceFreeDays}/{weeklyAudit.current.loggedHabitDays})
                </span>
              )}
            </div>
            <div
              className={`mt-0.5 font-mono text-[10px] tabular-nums ${
                (weeklyAudit.deltas.viceFreePctDelta ?? 0) > 0
                  ? 'text-emerald-400'
                  : (weeklyAudit.deltas.viceFreePctDelta ?? 0) < 0
                    ? 'text-rose-400'
                    : 'text-slate-400'
              }`}
            >
              {weeklyAudit.deltas.viceFreePctDelta !== null
                ? `${weeklyAudit.deltas.viceFreePctDelta >= 0 ? '+' : ''}${weeklyAudit.deltas.viceFreePctDelta}% vs предх.`
                : 'Няма предх. база'}
            </div>
          </div>

          {/* 5. Най-чест саботьор */}
          <div className="rounded-xl border border-white/8 bg-[#141B27] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">Най-чест саботьор</div>
            <div
              className={`mt-1 truncate text-xs font-bold ${
                weeklyAudit.current.topSaboteur
                  ? 'text-amber-300'
                  : 'text-emerald-400'
              }`}
              title={weeklyAudit.current.topSaboteur?.label ?? 'Няма'}
            >
              {weeklyAudit.current.topSaboteur
                ? weeklyAudit.current.topSaboteur.label
                : weeklyAudit.current.loggedHabitDays > 0
                  ? 'Няма (чисто)'
                  : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-400">
              {weeklyAudit.current.topSaboteur
                ? `${weeklyAudit.current.topSaboteur.count}× за 7 дни`
                : weeklyAudit.previous.topSaboteur
                  ? `Предх.: ${weeklyAudit.previous.topSaboteur.label}`
                  : '0 отбелязани пороци'}
            </div>
          </div>

          {/* 6. Лични победи */}
          <div className="rounded-xl border border-white/8 bg-[#141B27] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">Лични победи</div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
              {weeklyAudit.current.personalWins.length}{' '}
              <span className="text-[11px] font-normal text-slate-400">
                ({weeklyAudit.deltas.personalWinsDelta >= 0 ? '+' : ''}
                {weeklyAudit.deltas.personalWinsDelta})
              </span>
            </div>
            <div
              className="mt-0.5 truncate text-[10px] text-slate-400"
              title={weeklyAudit.current.personalWins[0]?.text ?? ''}
            >
              {weeklyAudit.current.personalWins[0]
                ? weeklyAudit.current.personalWins[0].text
                : 'Запиши долу в Моментум'}
            </div>
          </div>
        </div>

        {/* Разгъваем преглед на точния текст за Gemini Pro */}
        {showAuditPreview && (
          <pre
            data-testid="weekly-audit-preview-text"
            className="mt-3.5 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-[#0A0E16] p-3.5 font-mono text-[11px] leading-relaxed text-slate-200"
          >
            {weeklyAudit.clipboardText}
          </pre>
        )}
      </div>

      {/* Фокусен блок: Обща оценка (0–100) + Един главен фокус за новата седмица */}
      <div className="mt-6 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Лява колона: SVG радиална оценка + разбивка */}
        <div
          data-testid="weekly-overall-score-card"
          className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0F141F] p-6 lg:col-span-5"
        >
          <div className="flex items-center gap-5">
            <div className="relative shrink-0">
              <svg
                width={132}
                height={132}
                viewBox="0 0 132 132"
                role="img"
                aria-label={`Обща оценка на седмицата: ${report.overallScore} от 100`}
              >
                <circle
                  cx={66}
                  cy={66}
                  r={gaugeRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth={10}
                />
                <circle
                  cx={66}
                  cy={66}
                  r={gaugeRadius}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={10}
                  strokeLinecap="round"
                  strokeDasharray={gaugeCircumference}
                  strokeDashoffset={gaugeOffset}
                  transform="rotate(-90 66 66)"
                />
                <text
                  x={66}
                  y={64}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={28}
                  fontWeight={800}
                  className="font-mono tabular-nums"
                >
                  {report.overallScore}
                </text>
                <text
                  x={66}
                  y={84}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize={11}
                  className="font-mono"
                >
                  от 100
                </text>
              </svg>
            </div>

            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-400">
                Обща оценка на седмицата
              </div>
              <div
                className={`mt-1 font-display text-xl font-bold ${getScoreTextColor(
                  report.overallScore,
                  report.hasAnyData,
                )}`}
              >
                {report.scoreTierLabel}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {report.currentWeek.loggedDaysCount}/7 записани дни ·{' '}
                {report.currentWeek.workoutSessions} тренировки ·{' '}
                {report.currentWeek.cleanDaysCount} чисти дни
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-white/8 pt-4">
            {breakdownRows.map((row) => (
              <div key={row.label} className="flex items-center gap-3 text-xs">
                <span className="w-40 shrink-0 text-slate-400">{row.label}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/8">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${report.hasAnyData ? row.value : 0}%`,
                      backgroundColor: getScoreStrokeColor(row.value, report.hasAnyData),
                    }}
                  />
                </div>
                <span className="w-8 shrink-0 text-right font-mono font-semibold tabular-nums text-slate-200">
                  {report.hasAnyData ? row.value : '—'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Дясна колона: Един главен фокус за новата седмица */}
        <div
          data-testid="weekly-main-focus-card"
          className="flex flex-col justify-between rounded-2xl border border-white/15 bg-[#121826] p-6 lg:col-span-7"
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
              <Target
                className="h-4 w-4 text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <span>Един главен фокус за новата седмица</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-300">{report.mainFocus.category}</span>
            </div>

            <h2 className="mt-3 font-display text-xl font-bold leading-snug text-white sm:text-2xl text-balance">
              {report.mainFocus.headline}
            </h2>

            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              {report.mainFocus.rationale}
            </p>
          </div>

          <div className="mt-6 border-t border-white/10 pt-4">
            <div className="text-xs font-medium text-slate-400">
              Конкретна стъпка за следващите 7 дни
            </div>
            <p className="mt-1.5 text-sm font-medium text-slate-100">
              {report.mainFocus.actionLine}
            </p>
          </div>
        </div>
      </div>

      {/* 6 сравнителни ключови показателя */}
      <div className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-white">
            Сравнение на 6-те ключови показателя
          </h2>
          <span className="font-mono text-xs tabular-nums text-slate-400">
            Последна седмица vs. Предходна седмица
          </span>
        </div>

        <div
          data-testid="weekly-comparisons-grid"
          className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
        >
          {report.comparisons.map((item) => {
            const arrow = getDirectionArrow(item.direction);
            const deltaTone = getDeltaToneClass(item);
            return (
              <article
                key={item.id}
                data-testid={`weekly-metric-${item.id}`}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0F141F] p-5"
              >
                <div>
                  <div className="text-xs font-medium text-slate-400">
                    {item.title}
                  </div>
                  <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
                    {item.primaryValue}
                  </div>
                  <div className="mt-1 text-xs text-slate-300">
                    {item.secondaryValue}
                  </div>
                </div>

                <div className="mt-4 border-t border-white/8 pt-3">
                  <div
                    className={`flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums ${deltaTone}`}
                  >
                    <span aria-hidden="true">{arrow}</span>
                    <span>{item.deltaText}</span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                    {item.previousText}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
