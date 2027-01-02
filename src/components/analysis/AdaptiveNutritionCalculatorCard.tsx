import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Dumbbell,
  Flame,
  Info,
  Minus,
  Moon,
  Plus,
  Scale,
  Zap,
} from 'lucide-react';
import type {
  AutoProteinConfig,
  DailyBiometricLog,
  HevyWorkout,
  NutritionGoal,
  UserProfile,
} from '../../types/fitness';
import {
  formatAutoProteinSummaryBg,
  resolveAutoProteinConfig,
} from '../../utils/autoProteinEngine';
import {
  NUTRITION_GOAL_OPTIONS,
  computeAdaptiveNutritionPlan,
  type DayMacroPlan,
} from '../../utils/adaptiveNutrition';
import { formatBgNumericDate, formatNumberBg } from '../../utils/fitnessMath';
import {
  DEFAULT_NUTRITION_GOAL,
  DEFAULT_TARGET_PROTEIN_PER_KG,
} from '../../utils/hiddenProgressAndEnvironment';

interface AdaptiveNutritionCalculatorCardProps {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  profile: UserProfile;
  todayKey: string;
  analysisManualWeightKg?: number;
  nutritionGoal?: NutritionGoal;
  targetProteinPerKg?: number;
  onSaveNutritionSettings: (patch: {
    nutritionGoal?: NutritionGoal;
    targetProteinPerKg?: number;
  }) => Promise<void>;
  autoProteinConfig?: AutoProteinConfig;
  onSaveAutoProteinConfig?: (
    next: AutoProteinConfig,
    options?: { fromDateOverride?: string },
  ) => Promise<{ filledCount: number; updatedCount: number }>;
}

function DayMacroPlanCard({ plan }: { plan: DayMacroPlan }) {
  const isTraining = plan.dayType === 'training';
  const Icon = isTraining ? Dumbbell : Moon;
  const totalOffset = plan.goalOffsetKcal + plan.adaptiveAdjustmentKcal;

  return (
    <div
      data-testid={`macro-plan-${plan.dayType}`}
      className={`rounded-xl border p-4 sm:p-5 ${
        isTraining
          ? 'border-[var(--accent)]/35 bg-[#121928]'
          : 'border-white/10 bg-[#141B27]'
      }`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Icon
              className={`h-4 w-4 ${
                isTraining ? 'text-[var(--accent-text)]' : 'text-sky-400'
              }`}
              aria-hidden="true"
            />
            <h3 className="font-display text-sm font-bold text-white sm:text-base">
              {plan.label}
            </h3>
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
            Базов TDEE: {formatNumberBg(plan.baseMaintenanceKcal)} kcal{' '}
            {totalOffset !== 0
              ? `(${totalOffset > 0 ? '+' : ''}${totalOffset} kcal)`
              : '(баланс)'}
          </p>
        </div>

        <div className="text-right">
          <div
            data-testid={`macro-kcal-${plan.dayType}`}
            className="font-mono text-2xl font-extrabold tabular-nums text-white"
          >
            {formatNumberBg(plan.caloriesKcal)}
            <span className="ml-1 text-xs font-medium text-slate-400">kcal</span>
          </div>
          {plan.adaptiveAdjustmentKcal !== 0 && (
            <div
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                plan.adaptiveAdjustmentKcal > 0
                  ? 'text-sky-300'
                  : 'text-amber-300'
              }`}
            >
              вкл. {plan.adaptiveAdjustmentKcal > 0 ? '+' : ''}
              {plan.adaptiveAdjustmentKcal} kcal корекция
            </div>
          )}
        </div>
      </div>

      {/* 3 макронутриента */}
      <div className="mt-3.5 grid grid-cols-3 gap-2.5">
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-950/15 px-3 py-2.5">
          <div className="text-[11px] font-medium text-emerald-300">Протеин</div>
          <div
            data-testid={`macro-protein-${plan.dayType}`}
            className="mt-1 font-mono text-lg font-bold tabular-nums text-white"
          >
            {plan.proteinGrams} г
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400">
            {plan.proteinPerKg.toFixed(1)} г/кг · {plan.proteinPct}%
          </div>
        </div>

        <div className="rounded-lg border border-sky-500/20 bg-sky-950/15 px-3 py-2.5">
          <div className="text-[11px] font-medium text-sky-300">Въглехидрати</div>
          <div
            data-testid={`macro-carbs-${plan.dayType}`}
            className="mt-1 font-mono text-lg font-bold tabular-nums text-white"
          >
            {plan.carbsGrams} г
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400">
            {plan.carbsPerKg.toFixed(1)} г/кг · {plan.carbsPct}%
          </div>
        </div>

        <div className="rounded-lg border border-amber-500/20 bg-amber-950/15 px-3 py-2.5">
          <div className="text-[11px] font-medium text-amber-300">Мазнини</div>
          <div
            data-testid={`macro-fat-${plan.dayType}`}
            className="mt-1 font-mono text-lg font-bold tabular-nums text-white"
          >
            {plan.fatGrams} г
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400">
            {plan.fatPerKg.toFixed(1)} г/кг · {plan.fatPct}%
          </div>
        </div>
      </div>

      {/* Пропорционална лента */}
      <div
        className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-white/10"
        aria-hidden="true"
      >
        <div
          className="h-full bg-emerald-400"
          style={{ width: `${plan.proteinPct}%` }}
        />
        <div
          className="h-full bg-sky-400"
          style={{ width: `${plan.carbsPct}%` }}
        />
        <div
          className="h-full bg-amber-400"
          style={{ width: `${plan.fatPct}%` }}
        />
      </div>
    </div>
  );
}

export function AdaptiveNutritionCalculatorCard({
  dailyLogs,
  hevyWorkouts,
  profile,
  todayKey,
  analysisManualWeightKg,
  nutritionGoal = DEFAULT_NUTRITION_GOAL,
  targetProteinPerKg = DEFAULT_TARGET_PROTEIN_PER_KG,
  onSaveNutritionSettings,
  autoProteinConfig,
  onSaveAutoProteinConfig,
}: AdaptiveNutritionCalculatorCardProps) {
  const [saving, setSaving] = useState(false);
  const [autoProteinNotice, setAutoProteinNotice] = useState<string | null>(null);

  const report = useMemo(
    () =>
      computeAdaptiveNutritionPlan({
        dailyLogs,
        hevyWorkouts,
        profile,
        todayKey,
        nutritionGoal,
        targetProteinPerKg,
        analysisManualWeightKg,
      }),
    [
      dailyLogs,
      hevyWorkouts,
      profile,
      todayKey,
      nutritionGoal,
      targetProteinPerKg,
      analysisManualWeightKg,
    ],
  );

  async function handleSelectGoal(nextGoal: NutritionGoal) {
    if (saving || nextGoal === report.nutritionGoal) return;
    setSaving(true);
    try {
      await onSaveNutritionSettings({
        nutritionGoal: nextGoal,
        targetProteinPerKg: report.targetProteinPerKg,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleStepProtein(delta: number) {
    if (saving) return;
    const next = Math.round(
      Math.min(3.0, Math.max(1.4, report.targetProteinPerKg + delta)) * 10,
    ) / 10;
    if (next === report.targetProteinPerKg) return;
    setSaving(true);
    try {
      await onSaveNutritionSettings({
        nutritionGoal: report.nutritionGoal,
        targetProteinPerKg: next,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyAsAutoProtein() {
    if (saving || !onSaveAutoProteinConfig || !report.trainingDay || !report.restDay) {
      return;
    }
    setSaving(true);
    setAutoProteinNotice(null);
    try {
      const current = resolveAutoProteinConfig(autoProteinConfig);
      const trainP = report.trainingDay.proteinGrams;
      const restP = report.restDay.proteinGrams;
      const hasDistinctSplit = Math.abs(trainP - restP) >= 5;
      const res = await onSaveAutoProteinConfig({
        ...current,
        enabled: true,
        defaultProteinGrams: trainP,
        ...(hasDistinctSplit
          ? {
              useSplitForWorkoutDays: true,
              workoutDayProteinGrams: trainP,
              restDayProteinGrams: restP,
            }
          : {
              useSplitForWorkoutDays: false,
            }),
        enabledSinceDate: current.enabledSinceDate ?? todayKey,
      });
      const total = res.filledCount + res.updatedCount;
      setAutoProteinNotice(
        total > 0
          ? `Активно (${trainP} г) · попълнени ${total} ${total === 1 ? 'ден' : 'дни'}.`
          : `Авто-протеинът е зададен на ${trainP} г/ден.`,
      );
    } finally {
      setSaving(false);
    }
  }

  const trend = report.weightTrend;
  const trendStyles =
    trend.status === 'on_track'
      ? {
          container: 'border-emerald-500/35 bg-emerald-950/20',
          badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
          Icon: CheckCircle2,
          iconClass: 'text-emerald-400',
        }
      : trend.status === 'adjust_up'
        ? {
            container: 'border-sky-500/35 bg-sky-950/20',
            badge: 'bg-sky-500/20 text-sky-200 border-sky-500/35',
            Icon: ArrowUpRight,
            iconClass: 'text-sky-400',
          }
        : trend.status === 'adjust_down'
          ? {
              container: 'border-amber-500/40 bg-amber-950/20',
              badge: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
              Icon: ArrowDownRight,
              iconClass: 'text-amber-400',
            }
          : {
              container: 'border-white/10 bg-[#141B27]',
              badge: 'bg-white/5 text-slate-300 border-white/15',
              Icon: Info,
              iconClass: 'text-slate-400',
            };

  const TrendIcon = trendStyles.Icon;

  return (
    <section
      data-testid="adaptive-nutrition-calculator-card"
      aria-label="Адаптивен калкулатор за калории и макроси (Auto-Recomp)"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      {/* Заглавна лента */}
      <div className="flex flex-col gap-4 border-b border-white/10 pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Flame className="h-4 w-4 text-orange-400" aria-hidden="true" />
            <span>
              Последно тегло:{' '}
              <strong className="font-mono tabular-nums text-slate-200">
                {report.latestWeightKg !== null
                  ? `${report.latestWeightKg.toFixed(1)} кг`
                  : '—'}
              </strong>
              {report.latestWeightDate
                ? ` (${formatBgNumericDate(report.latestWeightDate)})`
                : ''}
            </span>
            <span aria-hidden="true">·</span>
            <span>{report.tdeeSourceLabel}</span>
          </div>

          <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-white sm:text-xl">
            🎯 Адаптивен калкулатор за калории и макроси (Auto-Recomp)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {report.goalMeta.description} Целево темпо: {report.goalMeta.targetPaceLabel}.
          </p>
        </div>

        {/* Избор на хранителна цел + целеви протеин г/кг */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Хранителна цел"
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141B27] p-1"
          >
            {NUTRITION_GOAL_OPTIONS.map((opt) => {
              const active = report.nutritionGoal === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={saving}
                  data-testid={`nutrition-goal-${opt.id}`}
                  onClick={() => void handleSelectGoal(opt.id)}
                  className={`h-8 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>

          <div
            data-testid="nutrition-protein-stepper"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/10 bg-[#141B27] px-2"
          >
            <span className="text-[11px] text-slate-400 pl-1">Протеин:</span>
            <button
              type="button"
              disabled={saving || report.targetProteinPerKg <= 1.4}
              data-testid="protein-per-kg-minus"
              aria-label="Намали целевия протеин на килограм"
              onClick={() => void handleStepProtein(-0.1)}
              className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/[0.06] text-slate-200 transition-colors hover:bg-white/15 disabled:opacity-35 cursor-pointer"
            >
              <Minus className="h-3 w-3" aria-hidden="true" />
            </button>
            <span
              data-testid="protein-per-kg-value"
              className="min-w-[54px] text-center font-mono text-xs font-bold tabular-nums text-emerald-300"
            >
              {report.targetProteinPerKg.toFixed(1)} г/кг
            </span>
            <button
              type="button"
              disabled={saving || report.targetProteinPerKg >= 3.0}
              data-testid="protein-per-kg-plus"
              aria-label="Увеличи целевия протеин на килограм"
              onClick={() => void handleStepProtein(0.1)}
              className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/[0.06] text-slate-200 transition-colors hover:bg-white/15 disabled:opacity-35 cursor-pointer"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {!report.hasWeightData ? (
        <div className="mt-4 rounded-xl border border-white/10 bg-[#141B27] p-5 text-center text-sm text-slate-300">
          Въведи тегло в „Дневен запис“ или в профила си, за да изчислим персоналните ти калории и макроси за тренировъчен и почивен ден.
        </div>
      ) : (
        <>
          {/* Умен индикатор по 14-дневната пълзяща средна на теглото */}
          <div
            data-testid="nutrition-weight-trend-indicator"
            data-trend-status={trend.status}
            className={`mt-4 rounded-xl border p-4 ${trendStyles.container}`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <TrendIcon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${trendStyles.iconClass}`}
                  aria-hidden="true"
                />
                <div>
                  <div className="text-sm font-bold text-white">
                    {trend.headline}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                    {trend.detail}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 sm:flex-col sm:items-end">
                <span
                  data-testid="nutrition-adjustment-badge"
                  className={`inline-flex h-7 items-center rounded-md border px-2.5 font-mono text-xs font-bold tabular-nums whitespace-nowrap ${trendStyles.badge}`}
                >
                  {trend.badgeLabel}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  14д пълзяща:{' '}
                  <strong className="text-slate-200">
                    {trend.rolling14dAvgKg !== null
                      ? `${trend.rolling14dAvgKg.toFixed(2)} кг`
                      : '—'}
                  </strong>
                  {trend.previousAvgKg !== null
                    ? ` (предх.: ${trend.previousAvgKg.toFixed(2)} кг)`
                    : ''}
                </span>
              </div>
            </div>
          </div>

          {/* Две колони: Тренировъчен ден vs Почивен ден */}
          {report.trainingDay && report.restDay && (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <DayMacroPlanCard plan={report.trainingDay} />
              <DayMacroPlanCard plan={report.restDay} />
            </div>
          )}

          {/* Компактна референтна лента: BMR, поддържащ TDEE и реален 14д прием */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#121824] px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <Scale className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>
                  BMR:{' '}
                  <strong className="text-slate-200">
                    {report.bmrKcal ? `${formatNumberBg(report.bmrKcal)} kcal` : '—'}
                  </strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>
                  Поддържащ TDEE:{' '}
                  <strong className="text-slate-200">
                    {report.avgMaintenanceTdeeKcal
                      ? `${formatNumberBg(report.avgMaintenanceTdeeKcal)} kcal`
                      : '—'}
                  </strong>
                </span>
              </span>
              <span>
                Седм. средно (цел):{' '}
                <strong className="text-white">
                  {report.weeklyAvgCaloriesKcal
                    ? `${formatNumberBg(report.weeklyAvgCaloriesKcal)} kcal/д`
                    : '—'}
                </strong>
              </span>
            </div>

            {report.avgIntakeCalories14d !== null && (
              <span>
                Реален прием (14д):{' '}
                <strong className="text-sky-300">
                  {formatNumberBg(report.avgIntakeCalories14d)} kcal
                </strong>
                {report.avgIntakeProtein14d !== null
                  ? ` · ${report.avgIntakeProtein14d} г П`
                  : ''}
              </span>
            )}
          </div>

          {/* 1-клик връзка с Авто-протеин */}
          {onSaveAutoProteinConfig && report.trainingDay && (
            <div
              data-testid="macro-auto-protein-bridge"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#131926] px-4 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2 text-slate-300">
                <Zap
                  className={`h-3.5 w-3.5 shrink-0 ${
                    autoProteinConfig?.enabled ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  Авто-протеин при пропуск:{' '}
                  <strong
                    className={`font-mono tabular-nums ${
                      autoProteinConfig?.enabled ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {formatAutoProteinSummaryBg(autoProteinConfig)}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {autoProteinNotice && (
                  <span className="text-[11px] font-medium text-emerald-300">
                    {autoProteinNotice}
                  </span>
                )}
                <button
                  type="button"
                  disabled={saving}
                  data-testid="macro-apply-auto-protein-btn"
                  onClick={() => void handleApplyAsAutoProtein()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Zap className="h-3 w-3" aria-hidden="true" />
                  <span>
                    Задай {report.trainingDay.proteinGrams} г като Авто-протеин
                  </span>
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
