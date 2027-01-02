import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Circle, Clock } from 'lucide-react';
import type {
  AutoProteinConfig,
  DailyBiometricLog,
  DailyExecutionState,
  DetailedGoalsAndRoutineProfile,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
} from '../types/fitness';
import {
  computeSiteUsageTouchpoints,
  getCurrentLocalMinutes,
} from '../utils/dailyPlannerEngine';

export interface SiteUsageGuideCardProps {
  todayKey: string;
  profile: DetailedGoalsAndRoutineProfile;
  execution?: DailyExecutionState;
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  intradayHealthCheckins?: IntradayHealthCheckin[];
  illnessEpisodes?: IllnessEpisode[];
  autoProteinConfig?: AutoProteinConfig;
  onJumpToModule?: (moduleId: string) => void;
}

export function SiteUsageGuideCard({
  todayKey,
  profile,
  execution,
  dailyLogs,
  hevyWorkouts,
  intradayHealthCheckins = [],
  illnessEpisodes = [],
  autoProteinConfig,
  onJumpToModule,
}: SiteUsageGuideCardProps) {
  const [nowMinutes, setNowMinutes] = useState<number>(() => getCurrentLocalMinutes());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMinutes(getCurrentLocalMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const guide = useMemo(
    () =>
      computeSiteUsageTouchpoints({
        profile,
        execution,
        todayKey,
        dailyLogs,
        hevyWorkouts,
        intradayHealthCheckins,
        illnessEpisodes,
        autoProteinConfig,
        nowMinutes,
      }),
    [profile, execution, todayKey, dailyLogs, hevyWorkouts, intradayHealthCheckins, illnessEpisodes, autoProteinConfig, nowMinutes],
  );

  return (
    <section
      data-module-id="site-usage-guide"
      data-testid="site-usage-guide-card"
      className="scroll-mt-36 rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold tracking-tight text-white">
            ⏱️ Кога да влизам в сайта & Какво да гледам/записвам
          </h2>
          <p className="text-xs text-slate-400">
            Жив ритъм за 1–2 минутни влизания с автоматично отмятане от database.json и 1-клик телепорт.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-300">
          <span className="inline-flex items-center gap-1.5 text-white">
            <Clock className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Сега: {guide.nowHm}</span>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Авто-отметнати:{' '}
            <strong className="text-emerald-300">
              {guide.completedCount}/{guide.totalCount}
            </strong>
          </span>
        </div>
      </div>

      {/* Touchpoints List */}
      <div className="mt-4 space-y-2.5">
        {guide.touchpoints.map((tp) => {
          return (
            <div
              key={tp.id}
              data-testid={`site-guide-${tp.id}`}
              data-is-now={tp.isNow ? 'true' : 'false'}
              data-auto-done={tp.autoDone ? 'true' : 'false'}
              className={`rounded-xl border p-3.5 transition-colors ${
                tp.isNow
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                  : tp.autoDone
                    ? 'border-emerald-500/30 bg-[#141B27]'
                    : 'border-white/10 bg-[#141B27]'
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    {tp.autoDone ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-400"
                        aria-label="Автоматично отчетено"
                      />
                    ) : (
                      <Circle
                        className="h-4 w-4 shrink-0 text-slate-500"
                        aria-label="Очаква запис"
                      />
                    )}
                    <span className="font-mono font-bold tabular-nums text-white">
                      {tp.windowLabel}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      ({tp.durationEstimateBg})
                    </span>
                    {tp.isNow && (
                      <span
                        data-testid="site-guide-now-indicator"
                        className="font-mono text-[11px] font-bold tracking-wider text-[var(--accent-text)]"
                      >
                        • СЕГА
                      </span>
                    )}
                  </div>

                  <div className="text-sm font-semibold text-white">{tp.title}</div>

                  <div className="grid grid-cols-1 gap-1 text-xs leading-relaxed text-slate-300 sm:grid-cols-2 sm:gap-3">
                    <div>
                      <span className="font-semibold text-slate-400">Погледни: </span>
                      <span>{tp.whatToLookAtBg}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-400">Запиши: </span>
                      <span>{tp.whatToLogBg}</span>
                    </div>
                  </div>

                  <div
                    className={`text-xs font-medium ${
                      tp.autoDone ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {tp.autoStatusTextBg}
                  </div>
                </div>

                {/* 1-Click Teleport Actions */}
                {onJumpToModule && tp.actions.length > 0 && (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-col sm:items-end">
                    {tp.actions.map((act) => (
                      <button
                        key={`${tp.id}-${act.moduleId}`}
                        type="button"
                        data-testid={`site-guide-jump-${tp.id}-${act.moduleId}`}
                        onClick={() => onJumpToModule(act.moduleId)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white whitespace-nowrap"
                      >
                        <span>{act.label}</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
