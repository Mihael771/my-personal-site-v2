import { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  HeartPulse,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  DailyBiometricLog,
  HevyWorkout,
  LiveAiCoachMode,
  ProstateVascularHabits,
} from '../types/fitness';
import {
  DEFAULT_PROSTATE_ERECTION_QUESTION,
  GOLDEN_PROSTATE_RULES,
  PROSTATE_VASCULAR_HABIT_DEFS,
  buildProstateGeminiProPacket,
  computeVascularPotentialToday,
  type ProstateHabitKey,
  type VascularPotentialTier,
} from '../utils/prostateVascular';

interface ProstateVascularProtocolCardProps {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  todayKey: string;
  onPatchTodayLog: (
    patch: Partial<DailyBiometricLog>,
    clearedKeys?: string[],
  ) => Promise<void>;
  onAskAiCoach?: (payload: { mode: LiveAiCoachMode; question: string }) => void;
}

const TIER_STYLES: Record<
  VascularPotentialTier,
  {
    scoreText: string;
    barFill: string;
    badgeBorder: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  peak: {
    scoreText: 'text-emerald-300',
    barFill: 'bg-emerald-400',
    badgeBorder: 'border-emerald-400/35',
    badgeBg: 'bg-emerald-500/12',
    badgeText: 'text-emerald-200',
  },
  good: {
    scoreText: 'text-sky-300',
    barFill: 'bg-sky-400',
    badgeBorder: 'border-sky-400/35',
    badgeBg: 'bg-sky-500/12',
    badgeText: 'text-sky-200',
  },
  moderate: {
    scoreText: 'text-amber-300',
    barFill: 'bg-amber-400',
    badgeBorder: 'border-amber-400/35',
    badgeBg: 'bg-amber-500/12',
    badgeText: 'text-amber-200',
  },
  caution: {
    scoreText: 'text-rose-300',
    barFill: 'bg-rose-400',
    badgeBorder: 'border-rose-400/35',
    badgeBg: 'bg-rose-500/12',
    badgeText: 'text-rose-200',
  },
};

export function ProstateVascularProtocolCard({
  dailyLogs,
  hevyWorkouts,
  todayKey,
  onPatchTodayLog,
  onAskAiCoach,
}: ProstateVascularProtocolCardProps) {
  const [rulesOpen, setRulesOpen] = useState(false);
  const [copiedFeedback, setCopiedFeedback] = useState(false);

  const report = useMemo(
    () =>
      computeVascularPotentialToday({
        dailyLogs,
        hevyWorkouts,
        todayKey,
      }),
    [dailyLogs, hevyWorkouts, todayKey],
  );

  const tierStyle = TIER_STYLES[report.tier];

  async function handleToggleHabit(key: ProstateHabitKey) {
    const nextHabits: ProstateVascularHabits = {
      ...report.habits,
      [key]: !report.habits[key],
    };
    const anyChecked = Object.values(nextHabits).some(Boolean);
    if (anyChecked) {
      await onPatchTodayLog({ prostateVascularHabits: nextHabits });
    } else {
      await onPatchTodayLog(
        { prostateVascularHabits: undefined },
        ['prostateVascularHabits'],
      );
    }
  }

  async function handleTimeChange(
    field: 'lastNicotineTime' | 'lastCaffeineTime',
    rawValue: string,
  ) {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      await onPatchTodayLog({ [field]: undefined }, [field]);
      return;
    }
    if (/^\d{2}:\d{2}$/.test(trimmed)) {
      await onPatchTodayLog({ [field]: trimmed });
    }
  }

  async function handleCopyForGeminiPro() {
    const packet = buildProstateGeminiProPacket({
      dailyLogs,
      hevyWorkouts,
      todayKey,
      question: DEFAULT_PROSTATE_ERECTION_QUESTION,
    });

    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(packet);
        copied = true;
      }
    } catch {
      // Fallback below
    }

    if (!copied) {
      try {
        const el = document.createElement('textarea');
        el.value = packet;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
        copied = true;
      } catch {
        // Ignore restricted clipboard environments
      }
    }

    if (copied) {
      setCopiedFeedback(true);
      window.setTimeout(() => setCopiedFeedback(false), 4000);
    }
  }

  function handleAskCoachNow() {
    onAskAiCoach?.({
      mode: 'lover',
      question: DEFAULT_PROSTATE_ERECTION_QUESTION,
    });
  }

  return (
    <section
      data-module-id="prostate-erection-protocol"
      data-testid="prostate-vascular-protocol-card"
      aria-label="Простата и Максимален Кръвоток"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6 space-y-5"
    >
      {/* Заглавие + Съдов потенциал днес */}
      <div className="flex flex-col gap-4 border-b border-white/8 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <HeartPulse
              className="h-4 w-4 text-[var(--accent-text)] shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold text-white">
              Простата &amp; Максимален Кръвоток
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            5 ежедневни лоста за чист ендотел, простатен дренаж и силен съдов отговор
            (запазва се веднага за днес в database.json).
          </p>
        </div>

        {/* Индикатор: Съдов потенциал днес */}
        <div
          data-testid="vascular-potential-indicator"
          className="min-w-[230px] rounded-xl border border-white/10 bg-[#131924] px-4 py-3 sm:text-right"
        >
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Съдов потенциал днес
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tierStyle.badgeBorder} ${tierStyle.badgeBg} ${tierStyle.badgeText}`}
            >
              {report.tierLabel}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-3 sm:justify-end">
            <span
              className={`font-display text-2xl font-bold tabular-nums ${tierStyle.scoreText}`}
            >
              {report.score}%
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              {report.completedHabitsCount}/{report.totalHabits} навика
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-300 ${tierStyle.barFill}`}
              style={{ width: `${report.score}%` }}
            />
          </div>
        </div>
      </div>

      {/* Кратък анализ и фактори */}
      <div className="space-y-2.5">
        <p className="text-xs leading-relaxed text-slate-300">{report.summary}</p>
        <div className="flex flex-wrap gap-2">
          {report.factors.map((factor) => {
            const cls =
              factor.tone === 'positive'
                ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                : factor.tone === 'warning'
                  ? 'border-rose-400/30 bg-rose-500/10 text-rose-200'
                  : 'border-white/10 bg-[#131924] text-slate-300';
            return (
              <span
                key={factor.id}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${cls}`}
              >
                <Activity className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
                <span>{factor.label}</span>
              </span>
            );
          })}
        </div>
      </div>

      {/* 5 интерактивни бутона / чекбокса */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {PROSTATE_VASCULAR_HABIT_DEFS.map((habit) => {
          const checked = report.habits[habit.key];
          return (
            <button
              key={habit.key}
              type="button"
              role="checkbox"
              aria-checked={checked}
              data-testid={`prostate-habit-${habit.key}`}
              onClick={() => void handleToggleHabit(habit.key)}
              className={`group flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                checked
                  ? 'border-emerald-400/45 bg-emerald-500/12 text-white'
                  : 'border-white/10 bg-[#131924] text-slate-200 hover:border-white/25 hover:bg-[#171F2D]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  checked
                    ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                    : 'border-white/25 bg-[#0B0F17] text-transparent group-hover:border-white/45'
                }`}
              >
                <Check className="h-3.5 w-3.5 stroke-[2.5]" />
              </span>
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="block text-sm font-semibold leading-snug">
                  {habit.label}
                </span>
                <span className="block text-[11px] leading-relaxed text-slate-400">
                  {habit.shortHint}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Компактен запис за последен никотин / кофеин днес */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/8 bg-[#131924]/80 px-3.5 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
          <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span>Стимуланти днес (опционално):</span>
        </span>

        <label className="inline-flex items-center gap-2 text-slate-300">
          <span className="text-[11px] text-slate-400">Последен никотин</span>
          <input
            type="time"
            aria-label="Час на последен никотин днес"
            data-testid="prostate-last-nicotine-time"
            value={report.todayNicotineTime ?? ''}
            onChange={(e) => void handleTimeChange('lastNicotineTime', e.target.value)}
            className="h-8 rounded-lg border border-white/15 bg-[#0B0F17] px-2 text-xs text-white tabular-nums focus:border-[var(--accent)] focus:outline-none"
          />
          {report.todayNicotineTime && (
            <button
              type="button"
              aria-label="Изчисти часа за никотин"
              onClick={() => void handleTimeChange('lastNicotineTime', '')}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </label>

        <label className="inline-flex items-center gap-2 text-slate-300">
          <span className="text-[11px] text-slate-400">Последен кофеин</span>
          <input
            type="time"
            aria-label="Час на последен кофеин днес"
            data-testid="prostate-last-caffeine-time"
            value={report.todayCaffeineTime ?? ''}
            onChange={(e) => void handleTimeChange('lastCaffeineTime', e.target.value)}
            className="h-8 rounded-lg border border-white/15 bg-[#0B0F17] px-2 text-xs text-white tabular-nums focus:border-[var(--accent)] focus:outline-none"
          />
          {report.todayCaffeineTime && (
            <button
              type="button"
              aria-label="Изчисти часа за кофеин"
              onClick={() => void handleTimeChange('lastCaffeineTime', '')}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </label>
      </div>

      {/* Сгъваем блок: Златни правила за простата и съдова мощ */}
      <div className="rounded-xl border border-white/10 bg-[#131924]">
        <button
          type="button"
          data-testid="prostate-golden-rules-toggle"
          aria-expanded={rulesOpen}
          onClick={() => setRulesOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.03]"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
            <ShieldCheck
              className="h-4 w-4 text-[var(--accent-text)] shrink-0"
              aria-hidden="true"
            />
            <span>Златни правила за простата и съдова мощ</span>
          </span>
          {rulesOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {rulesOpen && (
          <div className="border-t border-white/8 px-4 py-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {GOLDEN_PROSTATE_RULES.map((rule) => (
              <div
                key={rule.id}
                className="rounded-lg border border-white/8 bg-[#0B0F17]/75 p-3 space-y-1"
              >
                <div className="text-xs font-semibold text-white">{rule.title}</div>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  {rule.detail}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2 бутона за моментална консултация */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          data-testid="prostate-ask-ai-coach-btn"
          onClick={handleAskCoachNow}
          disabled={!onAskAiCoach}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Питай AI Коуча за максимална ерекция днес</span>
        </button>

        <button
          type="button"
          data-testid="prostate-copy-gemini-pro-btn"
          onClick={() => void handleCopyForGeminiPro()}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/12 px-4 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-300 hover:bg-emerald-500/20 hover:text-white"
        >
          {copiedFeedback ? (
            <>
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Копирано! Натисни Ctrl + V в Gemini Pro</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Копирай за Gemini Pro (0 API)</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
