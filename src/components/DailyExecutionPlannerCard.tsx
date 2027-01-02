import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type {
  AiModelSelection,
  ApiQuotaState,
  DailyBiometricLog,
  DailyExecutionDayType,
  DailyExecutionState,
  DailyScheduleBlockCategory,
  DetailedGoalsAndRoutineProfile,
  HevyWorkout,
  IllnessEpisode,
  PainInjuryEntry,
} from '../types/fitness';
import {
  DAY_TYPE_LABELS,
  generateDeterministicDailySchedule,
  getCurrentLocalMinutes,
  optimizeDailyScheduleWithAi,
} from '../utils/dailyPlannerEngine';

export interface DailyExecutionPlannerCardProps {
  todayKey: string;
  profile: DetailedGoalsAndRoutineProfile;
  execution?: DailyExecutionState;
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  illnessEpisodes?: IllnessEpisode[];
  painInjuries?: PainInjuryEntry[];
  geminiApiKey?: string;
  aiModelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  geminiApiEnabled?: boolean;
  hasCompletedInterview: boolean;
  onSaveApiQuotaState?: (next: ApiQuotaState) => Promise<void> | void;
  onSaveExecution: (next: DailyExecutionState) => Promise<void> | void;
  onJumpToModule?: (moduleId: string) => void;
}

const CATEGORY_LABELS: Record<DailyScheduleBlockCategory, string> = {
  morning: 'Сутрин',
  work_focus: 'Фокус',
  walk_steps: 'Крачки',
  workout: 'Тренировка',
  nutrition: 'Хранене',
  recovery_sleep: 'Сън / Релакс',
  site_checkin: 'Сайт чекин',
};

const CATEGORY_TEXT_COLORS: Record<DailyScheduleBlockCategory, string> = {
  morning: 'text-sky-300',
  work_focus: 'text-slate-300',
  walk_steps: 'text-emerald-300',
  workout: 'text-amber-300',
  nutrition: 'text-cyan-300',
  recovery_sleep: 'text-indigo-300',
  site_checkin: 'text-[var(--accent-text)]',
};

const MODULE_BUTTON_LABELS: Record<string, string> = {
  'checkin-body-sleep': 'Сън и Vitals',
  'checkin-nutrition-steps': 'Крачки и храна',
  'checkin-habits': 'Навици',
  'hevy-today-lift': 'Какво да тренирам',
  'vitals-illness-triage': 'Vitals Триаж',
};

export function DailyExecutionPlannerCard({
  todayKey,
  profile,
  execution,
  dailyLogs,
  hevyWorkouts,
  illnessEpisodes = [],
  painInjuries = [],
  geminiApiKey,
  aiModelSelection,
  apiQuotaState,
  geminiApiEnabled = true,
  hasCompletedInterview,
  onSaveApiQuotaState,
  onSaveExecution,
  onJumpToModule,
}: DailyExecutionPlannerCardProps) {
  const effectiveExecution: DailyExecutionState = useMemo(() => {
    if (execution && execution.date === todayKey) {
      return execution;
    }
    return {
      date: todayKey,
      dayType: 'auto',
      completedBlockIds: [],
    };
  }, [execution, todayKey]);

  const [nowMinutes, setNowMinutes] = useState<number>(() => getCurrentLocalMinutes());
  const [noteDraft, setNoteDraft] = useState<string>(effectiveExecution.customAdjustmentsNote ?? '');
  const [optimizing, setOptimizing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setNoteDraft(effectiveExecution.customAdjustmentsNote ?? '');
  }, [effectiveExecution.customAdjustmentsNote, todayKey]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMinutes(getCurrentLocalMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const plan = useMemo(
    () =>
      generateDeterministicDailySchedule({
        profile,
        execution: effectiveExecution,
        todayKey,
        dailyLogs,
        hevyWorkouts,
        illnessEpisodes,
        painInjuries,
        nowMinutes,
      }),
    [profile, effectiveExecution, todayKey, dailyLogs, hevyWorkouts, illnessEpisodes, painInjuries, nowMinutes],
  );

  const completedSet = useMemo(
    () => new Set(effectiveExecution.completedBlockIds),
    [effectiveExecution.completedBlockIds],
  );
  const completedCount = plan.blocks.filter((b) => completedSet.has(b.id)).length;
  const completionPct =
    plan.blocks.length > 0 ? Math.round((completedCount / plan.blocks.length) * 100) : 0;

  async function handleSelectDayType(nextType: DailyExecutionDayType) {
    setStatusMessage(null);
    await onSaveExecution({
      ...effectiveExecution,
      date: todayKey,
      dayType: nextType,
      aiAdjustedScheduleBlocks: undefined,
    });
  }

  async function handleApplyNote(e: React.FormEvent) {
    e.preventDefault();
    setStatusMessage(null);
    const trimmed = noteDraft.trim();
    await onSaveExecution({
      ...effectiveExecution,
      date: todayKey,
      customAdjustmentsNote: trimmed || undefined,
      aiAdjustedScheduleBlocks: undefined,
    });
    setStatusMessage(
      trimmed
        ? 'Графикът е преизчислен локално спрямо бележката за днес.'
        : 'Бележката е изчистена и графикът е обновен.',
    );
  }

  async function handleToggleBlock(blockId: string) {
    const nextIds = completedSet.has(blockId)
      ? effectiveExecution.completedBlockIds.filter((id) => id !== blockId)
      : [...effectiveExecution.completedBlockIds, blockId];
    await onSaveExecution({
      ...effectiveExecution,
      date: todayKey,
      completedBlockIds: nextIds,
    });
  }

  async function handleOptimizeWithAi() {
    setOptimizing(true);
    setStatusMessage(null);
    try {
      const nextExec: DailyExecutionState = {
        ...effectiveExecution,
        date: todayKey,
        customAdjustmentsNote: noteDraft.trim() || undefined,
      };
      const basePlan = generateDeterministicDailySchedule({
        profile,
        execution: { ...nextExec, aiAdjustedScheduleBlocks: undefined },
        todayKey,
        dailyLogs,
        hevyWorkouts,
        illnessEpisodes,
        painInjuries,
        nowMinutes,
      });
      const res = await optimizeDailyScheduleWithAi({
        profile,
        execution: nextExec,
        baselinePlan: basePlan,
        todayKey,
        geminiApiKey,
        aiModelSelection,
        apiQuotaState,
        onQuotaStateChange: (nextQ) => {
          void onSaveApiQuotaState?.(nextQ);
        },
        geminiApiEnabled,
      });
      await onSaveExecution({
        ...nextExec,
        aiAdjustedScheduleBlocks: res.usedGemini ? res.blocks : undefined,
      });
      setStatusMessage(
        res.usedGemini
          ? `Днешният план е оптимизиран с ${res.modelUsed}.`
          : 'Преизчислено 100% локално (0 API) спрямо Vitals, графика и бележката за днес.',
      );
    } finally {
      setOptimizing(false);
    }
  }

  async function handleResetAiBlocks() {
    setStatusMessage(null);
    await onSaveExecution({
      ...effectiveExecution,
      date: todayKey,
      aiAdjustedScheduleBlocks: undefined,
    });
  }

  const vitalsToneClass =
    plan.vitalsTone === 'red'
      ? 'border-rose-500/35 bg-rose-950/25 text-rose-200'
      : plan.vitalsTone === 'amber'
        ? 'border-amber-500/35 bg-amber-950/25 text-amber-200'
        : 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200';

  return (
    <section
      data-module-id="daily-execution-planner"
      data-testid="daily-execution-planner-card"
      className="scroll-mt-36 rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold tracking-tight text-white">
            🗓️ План на деня: Как да ми мине денят
          </h2>
          <p className="text-xs text-slate-400">
            Почасова карта за крачки, тренировка, хранене и сън спрямо реалния ти график и днешните Vitals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-300">
          <span>
            Изпълнени:{' '}
            <strong className="text-white">
              {completedCount}/{plan.blocks.length}
            </strong>{' '}
            ({completionPct}%)
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Крачки днес:{' '}
            <strong className="text-white">
              {plan.loggedStepsToday.toLocaleString('bg-BG')}
            </strong>
            /{plan.targetStepsToday.toLocaleString('bg-BG')}
          </span>
          {onJumpToModule && (
            <button
              type="button"
              data-testid="planner-open-interview-btn"
              onClick={() => onJumpToModule('detailed-goals-interview')}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-3 font-sans text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{hasCompletedInterview ? 'Редактирай графика' : 'Попълни AI интервю'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Vitals Readiness Banner */}
      <div className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs ${vitalsToneClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{plan.vitalsStatusLabelBg}</span>
          <span className="font-mono text-[11px] tabular-nums opacity-90">
            Активен режим: {DAY_TYPE_LABELS[plan.effectiveDayType]} · Планирани ~
            {plan.plannedStepsTotal.toLocaleString('bg-BG')} кр.
          </span>
        </div>
      </div>

      {/* Day Type Selector + Custom Adjustments */}
      <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Тип на деня">
          {(Object.keys(DAY_TYPE_LABELS) as DailyExecutionDayType[]).map((typeKey) => {
            const active = effectiveExecution.dayType === typeKey;
            return (
              <button
                key={typeKey}
                type="button"
                data-testid={`planner-daytype-${typeKey}`}
                aria-pressed={active}
                onClick={() => void handleSelectDayType(typeKey)}
                className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                    : 'border-white/12 bg-[#141B27] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {DAY_TYPE_LABELS[typeKey]}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleApplyNote} className="flex flex-1 flex-wrap items-center gap-2 lg:max-w-xl">
          <input
            type="text"
            data-testid="planner-adjustment-note-input"
            aria-label="Днешна корекция на графика"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Корекция за днес (напр. Среща 14-16ч)…"
            className="h-9 min-w-[200px] flex-1 rounded-lg border border-white/12 bg-[#0B101A] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            data-testid="planner-apply-note-btn"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Приложи</span>
          </button>
          <button
            type="button"
            data-testid="planner-ai-optimize-btn"
            disabled={optimizing}
            onClick={() => void handleOptimizeWithAi()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{optimizing ? 'Оптимизирам…' : 'Оптимизирай'}</span>
          </button>
          {effectiveExecution.aiAdjustedScheduleBlocks && (
            <button
              type="button"
              onClick={() => void handleResetAiBlocks()}
              title="Върни базовия детерминистичен график"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/12 bg-[#141B27] px-2.5 text-xs text-slate-400 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </form>
      </div>

      {statusMessage && (
        <div
          role="status"
          data-testid="planner-status-msg"
          className="mt-3 rounded-lg border border-white/10 bg-[#141B27] px-3.5 py-2 text-xs text-slate-200"
        >
          {statusMessage}
        </div>
      )}

      {/* Completion Progress Bar */}
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full bg-emerald-400 transition-all duration-200"
          style={{ width: `${completionPct}%` }}
        />
      </div>

      {/* Hourly Timeline Blocks */}
      <div className="mt-4 divide-y divide-white/8 rounded-xl border border-white/10 bg-[#141B27]">
        {plan.blocks.map((block) => {
          const isDone = completedSet.has(block.id);
          const isNow = plan.activeBlockId === block.id;
          return (
            <div
              key={block.id}
              data-testid={`planner-block-${block.id}`}
              className={`flex flex-col gap-2.5 p-3.5 transition-colors sm:flex-row sm:items-start sm:justify-between ${
                isNow ? 'bg-[var(--accent-soft)]/50' : isDone ? 'opacity-70' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  data-testid={`planner-check-${block.id}`}
                  aria-pressed={isDone}
                  aria-label={`Отметни блок ${block.title}`}
                  onClick={() => void handleToggleBlock(block.id)}
                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    isDone
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-white/20 bg-[#0F141F] text-transparent hover:border-white/40'
                  }`}
                >
                  <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                </button>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                    <span className="font-mono font-bold tabular-nums text-white">
                      {block.startTime}–{block.endTime}
                    </span>
                    <span className={`font-semibold ${CATEGORY_TEXT_COLORS[block.category]}`}>
                      {CATEGORY_LABELS[block.category]}
                    </span>
                    {isNow && (
                      <span className="font-mono text-[11px] font-bold tracking-wide text-[var(--accent-text)]">
                        • СЕГА
                      </span>
                    )}
                    {block.stepsEst !== undefined && block.stepsEst > 0 && (
                      <span className="font-mono text-[11px] tabular-nums text-emerald-300">
                        +{block.stepsEst.toLocaleString('bg-BG')} кр.
                      </span>
                    )}
                  </div>

                  <div
                    className={`text-sm font-semibold ${
                      isDone ? 'text-slate-400 line-through' : 'text-white'
                    }`}
                  >
                    {block.title}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-400">{block.details}</p>
                </div>
              </div>

              {block.targetModuleId && onJumpToModule && (
                <button
                  type="button"
                  data-testid={`planner-jump-${block.id}`}
                  onClick={() => onJumpToModule(block.targetModuleId!)}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 self-start rounded-lg border border-white/12 bg-[#0F141F] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white whitespace-nowrap"
                >
                  <span>{MODULE_BUTTON_LABELS[block.targetModuleId] ?? 'Отвори'}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
