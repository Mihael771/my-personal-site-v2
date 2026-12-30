import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Dumbbell,
  HeartPulse,
  Info,
  Scale,
  Settings2,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  CustomExerciseMappings,
  DailyBiometricLog,
  DayLog,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  MuscleGrowthSettings,
  TrainingGoalPhase,
  UserProfile,
} from '../../types/fitness';
import {
  formatBgNumericDate,
  formatGrams,
  formatNumberBg,
} from '../../utils/fitnessMath';
import {
  computeMuscleAndHealthReport,
  type MuscleAndHealthReport,
  type RecompositionStatus,
} from '../../utils/muscleAndHealthEngine';
import { MuscleGrowthModelBar } from '../MuscleGrowthModelBar';

interface MuscleAndHealthStatusCardProps {
  dailyLogs?: DailyBiometricLog[];
  hevyWorkouts?: HevyWorkout[];
  habitItems?: string[];
  profile?: UserProfile;
  todayKey: string;
  dailyStepsGoal?: number;
  trainingGoal?: TrainingGoalPhase;
  customExerciseMappings?: CustomExerciseMappings;
  illnessEpisodes?: IllnessEpisode[];
  intradayHealthCheckins?: IntradayHealthCheckin[];
  legacyLogs?: Record<string, DayLog>;
  muscleGrowthSettings?: MuscleGrowthSettings;
  onUpdateMuscleGrowthSettings?: (patch: Partial<MuscleGrowthSettings>) => void;
  /** Optional precomputed report (e.g. shared from App / GoalsSection) */
  reportOverride?: MuscleAndHealthReport;
  compact?: boolean;
}

function getRecompositionBadgeStyle(status: RecompositionStatus): string {
  switch (status) {
    case 'lean_hypertrophy':
      return 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300';
    case 'recomposition':
      return 'border-sky-500/40 bg-sky-950/35 text-sky-300';
    case 'lean_cut_preserve':
      return 'border-amber-500/40 bg-amber-950/35 text-amber-200';
    case 'catabolic_risk':
      return 'border-rose-500/45 bg-rose-950/35 text-rose-200';
    case 'maintenance':
      return 'border-white/15 bg-[#141B27] text-slate-200';
    default:
      return 'border-white/10 bg-[#141B27] text-slate-400';
  }
}

function getHealthIndexColor(score: number): {
  barClass: string;
  textClass: string;
} {
  if (score >= 80) {
    return { barClass: 'bg-emerald-500', textClass: 'text-emerald-400' };
  }
  if (score >= 60) {
    return { barClass: 'bg-sky-400', textClass: 'text-sky-300' };
  }
  if (score >= 40) {
    return { barClass: 'bg-amber-400', textClass: 'text-amber-300' };
  }
  return { barClass: 'bg-rose-500', textClass: 'text-rose-400' };
}

export function MuscleAndHealthStatusCard({
  dailyLogs = [],
  hevyWorkouts = [],
  habitItems = [],
  profile = { name: '', heightCm: '', weightKg: '' },
  todayKey,
  dailyStepsGoal,
  trainingGoal,
  customExerciseMappings,
  illnessEpisodes,
  intradayHealthCheckins,
  legacyLogs,
  muscleGrowthSettings,
  onUpdateMuscleGrowthSettings,
  reportOverride,
  compact = false,
}: MuscleAndHealthStatusCardProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const report = useMemo(
    () =>
      reportOverride ??
      computeMuscleAndHealthReport({
        dailyLogs,
        hevyWorkouts,
        habitItems,
        profile,
        todayKey,
        dailyStepsGoal,
        trainingGoal,
        customExerciseMappings,
        illnessEpisodes,
        intradayHealthCheckins,
        legacyLogs,
        muscleGrowthSettings,
      }),
    [
      reportOverride,
      dailyLogs,
      hevyWorkouts,
      habitItems,
      profile,
      todayKey,
      dailyStepsGoal,
      trainingGoal,
      customExerciseMappings,
      illnessEpisodes,
      intradayHealthCheckins,
      legacyLogs,
      muscleGrowthSettings,
    ],
  );

  const healthColors = getHealthIndexColor(report.healthIndex);
  const pt = report.todayPoint;

  const chartGeometry = useMemo(() => {
    const pts = report.series30d;
    if (pts.length === 0) return null;

    const svgW = 640;
    const svgH = 165;
    const padL = 46;
    const padR = 16;
    const padT = 18;
    const padB = 26;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;

    const cumVals = pts.map((p) => p.cumulativeMuscleChangeGrams);
    const minVal = Math.min(...cumVals);
    const maxVal = Math.max(...cumVals);
    const span = Math.max(10, maxVal - minVal);
    const yMin = minVal - span * 0.12;
    const yMax = maxVal + span * 0.12;
    const ySpan = Math.max(5, yMax - yMin);

    const coords = pts.map((p, idx) => {
      const x =
        pts.length === 1
          ? padL + plotW / 2
          : padL + (idx / (pts.length - 1)) * plotW;
      const y =
        padT + (1 - (p.cumulativeMuscleChangeGrams - yMin) / ySpan) * plotH;
      return { x, y, p, idx };
    });

    const path = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const yTicks = [0, 0.5, 1].map((t) => ({
      val: yMin + t * ySpan,
      y: padT + (1 - t) * plotH,
    }));

    return { svgW, svgH, padL, padR, padT, padB, plotH, coords, path, yTicks };
  }, [report.series30d]);

  const dailyGainSign = report.dailyMuscleChangeGrams > 0 ? '+' : '';
  const cumGainSign = report.cumulativeMuscleChangeGrams > 0 ? '+' : '';

  return (
    <section
      data-testid="muscle-and-health-status-card"
      aria-label="Мускулна маса, рекомпозиция и здравен статус"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      {/* Заглавие + статус на рекомпозицията */}
      <div className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Dumbbell
              className="h-4 w-4 text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <span>
              Динамичен модел · Данни към {formatBgNumericDate(report.anchorDate)}
            </span>
            {report.dataCoverageDays > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {report.dataCoverageDays} активни дни
                </span>
              </>
            )}
          </div>
          <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-white sm:text-xl text-balance">
            🧬 Мускулна маса, рекомпозиция и здравен статус
          </h2>
          <p className="mt-1 text-xs text-slate-300">{report.summaryExplanation}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {report.vitalsHealthState !== 'healthy' && (
            <div
              data-testid="card-vitals-warning-badge"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap ${
                report.vitalsHealthState === 'illness_severe'
                  ? 'border-rose-500/45 bg-rose-950/50 text-rose-200'
                  : report.vitalsHealthState === 'illness_mild'
                    ? 'border-amber-500/45 bg-amber-950/45 text-amber-200'
                    : 'border-sky-500/40 bg-sky-950/40 text-sky-200'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {report.vitalsHealthState === 'illness_severe'
                  ? 'Болест · 0% синтез'
                  : report.vitalsHealthState === 'illness_mild'
                    ? 'Vitals предупреждение'
                    : 'Възстановяване'}
              </span>
            </div>
          )}

          <div
            data-testid="recomposition-status-badge"
            className={`inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold whitespace-nowrap ${getRecompositionBadgeStyle(
              report.recompositionStatus,
            )}`}
          >
            {report.recompositionLabel}
          </div>

          {onUpdateMuscleGrowthSettings && (
            <button
              type="button"
              data-testid="status-card-toggle-settings-btn"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((prev) => !prev)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-border)] hover:text-white whitespace-nowrap"
            >
              <Settings2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Настройки</span>
            </button>
          )}
        </div>
      </div>

      {settingsOpen && onUpdateMuscleGrowthSettings && (
        <div className="mt-4">
          <MuscleGrowthModelBar
            report={report}
            settings={muscleGrowthSettings}
            onUpdateSettings={onUpdateMuscleGrowthSettings}
            controlsOnly
          />
        </div>
      )}

      {/* 4 основни KPI карти */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Дневна промяна в мускулната маса */}
        <div className="rounded-xl border border-white/8 bg-[#141B27] p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Дневна промяна (мускул)</span>
            {report.dailyMuscleChangeGrams >= 0 ? (
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
            )}
          </div>
          <div
            data-testid="muscle-daily-change-value"
            className={`mt-1.5 font-mono text-2xl font-extrabold tabular-nums ${
              report.dailyMuscleChangeGrams >= 6
                ? 'text-emerald-400'
                : report.dailyMuscleChangeGrams > 0
                  ? 'text-sky-300'
                  : report.dailyMuscleChangeGrams < 0
                    ? 'text-rose-400'
                    : 'text-slate-300'
            }`}
          >
            {dailyGainSign}
            {formatGrams(report.dailyMuscleChangeGrams)} г/ден
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
            7д средно: {report.avgDailyRate7dGrams >= 0 ? '+' : ''}
            {formatGrams(report.avgDailyRate7dGrams)} г/ден · Таван +{report.settingsUsed.maxDailyGainGrams} г/ден
          </div>
        </div>

        {/* 2. Кумулативна промяна в мускулната маса */}
        <div className="rounded-xl border border-white/8 bg-[#141B27] p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Кумулативна мускулна маса</span>
            <Dumbbell className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
          </div>
          <div
            data-testid="muscle-cumulative-change-value"
            className="mt-1.5 font-mono text-2xl font-extrabold tabular-nums text-white"
          >
            {cumGainSign}
            {formatGrams(report.cumulativeMuscleChangeGrams)} г
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
            {report.estimatedCurrentMuscleMassKg !== null
              ? `Текуща: ${report.estimatedCurrentMuscleMassKg.toFixed(2)} кг · `
              : ''}
            7д: {report.last7dMuscleChangeGrams >= 0 ? '+' : ''}
            {formatGrams(report.last7dMuscleChangeGrams)} г · 30д:{' '}
            {report.last30dMuscleChangeGrams >= 0 ? '+' : ''}
            {formatGrams(report.last30dMuscleChangeGrams)} г
          </div>
        </div>

        {/* 3. Здравен индекс (0–100) */}
        <div className="rounded-xl border border-white/8 bg-[#141B27] p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Здравен индекс</span>
            <HeartPulse className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              data-testid="health-index-value"
              className={`font-mono text-2xl font-extrabold tabular-nums ${healthColors.textClass}`}
            >
              {report.healthIndex} / 100
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              7д ср.: {report.avgHealthIndex7d}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all ${healthColors.barClass}`}
              style={{ width: `${report.healthIndex}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-400">{report.healthLabel}</div>
        </div>

        {/* 4. 7-дневна пълзяща средна на теглото и водни колебания */}
        <div className="rounded-xl border border-white/8 bg-[#141B27] p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Тегло (7-дн. пълзяща)</span>
            <Scale className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          </div>
          <div
            data-testid="rolling-weight-value"
            className="mt-1.5 font-mono text-2xl font-extrabold tabular-nums text-white"
          >
            {pt.rolling7dWeightKg !== null
              ? `${pt.rolling7dWeightKg.toFixed(1)} кг`
              : pt.rawWeightKg !== null
                ? `${pt.rawWeightKg.toFixed(1)} кг`
                : '—'}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
            {pt.weightTrend7dDeltaKg !== null
              ? `Тренд: ${pt.weightTrend7dDeltaKg >= 0 ? '+' : ''}${pt.weightTrend7dDeltaKg.toFixed(2)} кг/седм.`
              : 'Нужни са 2 седмици за тренд'}
            {pt.waterFluctuationKg !== null && Math.abs(pt.waterFluctuationKg) >= 0.2
              ? ` · Вода: ${pt.waterFluctuationKg >= 0 ? '+' : ''}${pt.waterFluctuationKg.toFixed(1)} кг`
              : ''}
          </div>
        </div>
      </div>

      {/* Под-индикатори на здравето и стимула */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-lg border border-white/8 bg-[#121824] px-3 py-2">
          <div className="text-[11px] text-slate-400">Силов стимул (48 ч.)</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
            {pt.stimulusScore}/100
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400">
            {pt.workingSets48h} с. · {formatNumberBg(pt.tonnageKg48h)} кг
          </div>
        </div>

        <div className="rounded-lg border border-white/8 bg-[#121824] px-3 py-2">
          <div className="text-[11px] text-slate-400">Протеин & Енергия</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
            {pt.proteinPerKg !== null ? `${pt.proteinPerKg.toFixed(2)} г/кг` : '—'}
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400">
            {pt.energyBalanceKcal !== null
              ? `${pt.energyBalanceKcal >= 0 ? '+' : ''}${pt.energyBalanceKcal} kcal`
              : 'Няма TDEE баланс'}
          </div>
        </div>

        <div className="rounded-lg border border-white/8 bg-[#121824] px-3 py-2">
          <div className="text-[11px] text-slate-400">Сън & Фази</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
            {pt.healthSubScores.sleepScore}/100
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400">
            {pt.sleepHours !== null ? `${formatNumberBg(pt.sleepHours)} ч` : '—'}
            {pt.deepSleepMins !== null ? ` · D ${pt.deepSleepMins}м` : ''}
            {pt.remSleepMins !== null ? ` · R ${pt.remSleepMins}м` : ''}
          </div>
        </div>

        <div className="rounded-lg border border-white/8 bg-[#121824] px-3 py-2">
          <div className="text-[11px] text-slate-400">HRV & Пулс (RHR)</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
            {pt.healthSubScores.autonomicScore}/100
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400">
            {pt.hrv !== null ? `${pt.hrv} ms` : '—'} ·{' '}
            {pt.restingHr !== null ? `${pt.restingHr} bpm` : '—'}
          </div>
        </div>

        <div className="rounded-lg border border-white/8 bg-[#121824] px-3 py-2 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-400">Навици</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
            {pt.habitsPct !== null ? `${pt.habitsPct}%` : '—'}
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400">
            {pt.habitsCompletedCount}/{pt.habitsTotalCount} полезни
            {pt.harmfulHabitsCount > 0 ? ` · ${pt.harmfulHabitsCount} вредни` : ''}
          </div>
        </div>
      </div>

      {/* 30-дневна графика на кумулативната мускулна маса */}
      {!compact && chartGeometry && report.series30d.length >= 2 && (
        <div className="mt-5 rounded-xl border border-white/8 bg-[#111723] p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <Activity className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Кумулативна промяна в мускулната маса (последни {report.series30d.length} дни)</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              Общо за периода: {report.last30dMuscleChangeGrams >= 0 ? '+' : ''}
              {formatGrams(report.last30dMuscleChangeGrams)} г
            </span>
          </div>

          <svg
            viewBox={`0 0 ${chartGeometry.svgW} ${chartGeometry.svgH}`}
            role="img"
            aria-label="Графика на кумулативната промяна в мускулната маса"
            className="h-auto w-full"
          >
            {chartGeometry.yTicks.map((t, i) => (
              <g key={i}>
                <line
                  x1={chartGeometry.padL}
                  x2={chartGeometry.svgW - chartGeometry.padR}
                  y1={t.y}
                  y2={t.y}
                  stroke="rgba(148,163,184,0.12)"
                  strokeDasharray="3 3"
                />
                <text
                  x={chartGeometry.padL - 6}
                  y={t.y + 3}
                  textAnchor="end"
                  fill="#64748B"
                  fontSize="9.5"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {formatGrams(t.val)} г
                </text>
              </g>
            ))}

            <path
              d={chartGeometry.path}
              fill="none"
              stroke="#10B981"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {chartGeometry.coords.map((c, idx) => {
              const step = Math.max(1, Math.ceil(chartGeometry.coords.length / 6));
              const showX =
                idx === 0 ||
                idx === chartGeometry.coords.length - 1 ||
                idx % step === 0;
              return (
                <g key={c.p.date}>
                  {showX && (
                    <text
                      x={c.x}
                      y={chartGeometry.svgH - 6}
                      textAnchor="middle"
                      fill="#64748B"
                      fontSize="9.5"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {c.p.shortDate}
                    </text>
                  )}
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={c.p.dailyMuscleChangeGrams < 0 ? '3' : '2.6'}
                    fill={c.p.dailyMuscleChangeGrams < 0 ? '#FB7185' : '#34D399'}
                  >
                    <title>{`${c.p.date}: ${c.p.dailyMuscleChangeGrams >= 0 ? '+' : ''}${formatGrams(c.p.dailyMuscleChangeGrams)} г/ден (кумул. ${formatGrams(c.p.cumulativeMuscleChangeGrams)} г, Здраве ${c.p.healthIndex}/100)`}</title>
                  </circle>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Конкретно обяснение на български кои фактори днес подпомагат или ограничават прогреса */}
      <div
        data-testid="muscle-health-factors-grid"
        className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2"
      >
        {/* Подпомагащи фактори */}
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/10 p-4">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Какво подпомага прогреса днес ({report.helpingFactors.length})</span>
          </div>
          {report.helpingFactors.length === 0 ? (
            <p className="text-xs text-slate-400">
              Все още няма ясно изразен положителен фактор за избрания ден — добави силова тренировка, достатъчно протеин или добър сън.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {report.helpingFactors.map((f) => (
                <li
                  key={f.id}
                  className="rounded-lg border border-white/8 bg-[#121926]/80 px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                      {f.direction === 'neutral' ? (
                        <Info className="h-3.5 w-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2
                          className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>{f.label}</span>
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-300 whitespace-nowrap shrink-0">
                      {f.impactText}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                    {f.detail}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Ограничаващи фактори */}
        <div className="rounded-xl border border-amber-500/25 bg-[#141822] p-4">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Какво ограничава прогреса днес ({report.limitingFactors.length})</span>
          </div>
          {report.limitingFactors.length === 0 ? (
            <p className="text-xs text-emerald-300/90">
              Няма засечени спирачки днес — стимулът, протеинът, възстановяването и навиците работят в синхрон.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {report.limitingFactors.map((f) => (
                <li
                  key={f.id}
                  className="rounded-lg border border-white/8 bg-[#121926]/80 px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                      <AlertTriangle
                        className="h-3.5 w-3.5 text-amber-300 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{f.label}</span>
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-300 whitespace-nowrap shrink-0">
                      {f.impactText}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                    {f.detail}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
