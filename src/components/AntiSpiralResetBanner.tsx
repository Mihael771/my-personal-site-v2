import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wind,
  X,
} from 'lucide-react';

export interface AntiSpiralResetBannerProps {
  todayKey: string;
  active: boolean;
  onToggle: (nextActive: boolean) => Promise<void> | void;
  /** When true, renders the compact inactive trigger bar too (used on DailyCheckInPage) */
  showInactiveBar?: boolean;
  /** Attach data-module-id="anti-spiral-reset" (only on the canonical DailyCheckInPage instance) */
  registerModuleId?: boolean;
}

interface RescueMinimumItem {
  id: 'water_electrolytes' | 'calm_walk_stretch' | 'no_screens_sleep';
  label: string;
  detail: string;
}

const RESCUE_MINIMUMS: readonly RescueMinimumItem[] = [
  {
    id: 'water_electrolytes',
    label: '500 мл вода + електролити',
    detail: 'Възстановява обема и намалява кортизоловия шум за 15 мин.',
  },
  {
    id: 'calm_walk_stretch',
    label: '15 мин спокойна разходка / разтягане',
    detail: 'Разтоварва напрежението без да натоварва ЦНС.',
  },
  {
    id: 'no_screens_sleep',
    label: 'Лягане без екрани до 23:00 ч.',
    detail: 'Гарантира рестарт на съня и ясна преценка утре сутрин.',
  },
];

const TOTAL_BREATH_SECONDS = 60;
const CYCLE_DURATION_SECONDS = 10; // 2.5s first inhale + 1.5s top-up inhale + 6.0s long exhale

function getChecksStorageKey(dateKey: string): string {
  return `fizioprogres_anti_spiral_checks_v1_${dateKey}`;
}

function readStoredChecks(dateKey: string): Record<string, boolean> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(getChecksStorageKey(dateKey));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, boolean>;
  } catch {
    return {};
  }
}

interface BreathPhaseInfo {
  phase: 'inhale_1' | 'inhale_2' | 'exhale';
  title: string;
  cue: string;
  cycleIndex: number;
  totalCycles: number;
  phaseProgressPct: number;
}

function getBreathPhaseInfo(elapsedDeciSec: number): BreathPhaseInfo {
  const elapsedSec = elapsedDeciSec / 10;
  const totalCycles = Math.round(TOTAL_BREATH_SECONDS / CYCLE_DURATION_SECONDS);
  const clamped = Math.min(elapsedSec, TOTAL_BREATH_SECONDS - 0.01);
  const cycleIndex = Math.min(
    totalCycles,
    Math.floor(clamped / CYCLE_DURATION_SECONDS) + 1,
  );
  const inCycle = clamped % CYCLE_DURATION_SECONDS;

  if (inCycle < 2.5) {
    return {
      phase: 'inhale_1',
      title: '1. Вдишай през носа',
      cue: 'Плавно напълни гърдите (~70%)',
      cycleIndex,
      totalCycles,
      phaseProgressPct: Math.min(100, Math.round((inCycle / 2.5) * 100)),
    };
  }
  if (inCycle < 4.0) {
    return {
      phase: 'inhale_2',
      title: '2. Кратко второ вдишване през носа',
      cue: 'Допълни дробовете догоре (физиологична въздишка)',
      cycleIndex,
      totalCycles,
      phaseProgressPct: Math.min(100, Math.round(((inCycle - 2.5) / 1.5) * 100)),
    };
  }
  return {
    phase: 'exhale',
    title: '3. Дълго бавно издишване',
    cue: 'Издишай бавно през устата и отпусни раменете',
    cycleIndex,
    totalCycles,
    phaseProgressPct: Math.min(100, Math.round(((inCycle - 4.0) / 6.0) * 100)),
  };
}

export function AntiSpiralResetBanner({
  todayKey,
  active,
  onToggle,
  showInactiveBar = false,
  registerModuleId = false,
}: AntiSpiralResetBannerProps) {
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState<Record<string, boolean>>(() =>
    readStoredChecks(todayKey),
  );

  // 60-second calming breathing timer (tracked in tenths of a second for smooth phase cues)
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedDeciSec, setElapsedDeciSec] = useState(0);

  useEffect(() => {
    setChecks(readStoredChecks(todayKey));
  }, [todayKey]);

  useEffect(() => {
    if (!active) {
      setTimerRunning(false);
    }
  }, [active]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedDeciSec((prev) => {
        const next = prev + 1;
        if (next >= TOTAL_BREATH_SECONDS * 10) {
          setTimerRunning(false);
          return TOTAL_BREATH_SECONDS * 10;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const completedCount = useMemo(
    () => RESCUE_MINIMUMS.filter((item) => Boolean(checks[item.id])).length,
    [checks],
  );

  const remainingSeconds = Math.max(
    0,
    Math.ceil((TOTAL_BREATH_SECONDS * 10 - elapsedDeciSec) / 10),
  );
  const breathCompleted = elapsedDeciSec >= TOTAL_BREATH_SECONDS * 10;
  const breathPhase = useMemo(
    () => getBreathPhaseInfo(elapsedDeciSec),
    [elapsedDeciSec],
  );
  const overallBreathPct = Math.min(
    100,
    Math.round((elapsedDeciSec / (TOTAL_BREATH_SECONDS * 10)) * 100),
  );

  function handleToggleCheck(itemId: RescueMinimumItem['id']) {
    setChecks((prev) => {
      const next = { ...prev, [itemId]: !prev[itemId] };
      try {
        window.localStorage.setItem(
          getChecksStorageKey(todayKey),
          JSON.stringify(next),
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  async function handleToggleMode(nextActive: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await onToggle(nextActive);
    } finally {
      setBusy(false);
    }
  }

  function handleStartPauseBreath() {
    if (breathCompleted) {
      setElapsedDeciSec(0);
      setTimerRunning(true);
      return;
    }
    setTimerRunning((prev) => !prev);
  }

  function handleResetBreath() {
    setTimerRunning(false);
    setElapsedDeciSec(0);
  }

  const moduleAttr = registerModuleId
    ? { 'data-module-id': 'anti-spiral-reset' }
    : {};

  if (!active) {
    if (!showInactiveBar) return null;
    return (
      <section
        {...moduleAttr}
        data-testid="anti-spiral-inactive-bar"
        aria-label="Протокол Анти-спирала"
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/20 bg-[#0F141F] px-4 py-3"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/10 text-amber-300">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-200">
              Протокол „Анти-спирала“
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Тежък ден, лош сън или емоционално напрежение? Активирай 1-клик кризисен рестарт с 3 минимума и 60-сек дишане.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="anti-spiral-activate-btn"
          disabled={busy}
          onClick={() => void handleToggleMode(true)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-100 transition-colors hover:border-amber-300 hover:bg-amber-500/25 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <ShieldAlert className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
          <span>{busy ? 'Включване…' : 'Анти-спирала'}</span>
        </button>
      </section>
    );
  }

  return (
    <section
      {...moduleAttr}
      data-testid="anti-spiral-active-banner"
      aria-label="Активен протокол Анти-спирала"
      className="mb-5 rounded-2xl border border-amber-400/45 bg-gradient-to-br from-[#1A1610] via-[#121620] to-[#0E171D] p-5 shadow-lg shadow-amber-950/20 space-y-4"
    >
      {/* Заглавна лента */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-white sm:text-base">
                Протокол „Анти-спирала“ · Активен за днес ({todayKey})
              </h2>
              <span className="font-mono text-[11px] font-semibold text-amber-300">
                · {completedCount}/3 минимума
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-amber-100/90">
              Спри перфекционизма за днес. Целта не е рекорд, а да спреш спиралата и да спасиш утрешния ден.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="anti-spiral-deactivate-btn"
          disabled={busy}
          onClick={() => void handleToggleMode(false)}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{busy ? 'Запис…' : 'Изключи режима'}</span>
        </button>
      </div>

      {/* Основна мрежа: 3 базови минимума (ляво) + 60-сек дишане (дясно) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 3 базови минимума за спасяване на деня */}
        <div className="space-y-2.5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              3 базови минимума за спасяване на деня
            </h3>
            {completedCount === 3 && (
              <span className="text-[11px] font-semibold text-emerald-300">
                Денят е спасен!
              </span>
            )}
          </div>

          <div className="space-y-2">
            {RESCUE_MINIMUMS.map((item) => {
              const checked = Boolean(checks[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  data-testid={`anti-spiral-check-${item.id}`}
                  onClick={() => handleToggleCheck(item.id)}
                  className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    checked
                      ? 'border-emerald-400/45 bg-emerald-950/30 text-emerald-100'
                      : 'border-white/10 bg-[#111722] text-slate-200 hover:border-amber-400/35 hover:bg-[#161D2B]'
                  }`}
                >
                  {checked ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="mt-0.5 h-4 w-4 text-slate-500 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs font-semibold ${
                        checked ? 'line-through text-emerald-200' : 'text-white'
                      }`}
                    >
                      {item.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {item.detail}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Вграден 60-секунден таймер за успокояващо дишане */}
        <div
          data-testid="anti-spiral-breathing-timer"
          className="flex flex-col justify-between rounded-xl border border-teal-400/30 bg-[#0D161D] p-4 lg:col-span-5"
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wind
                  className="h-4 w-4 text-teal-300 shrink-0"
                  aria-hidden="true"
                />
                <h3 className="text-xs font-bold uppercase tracking-wider text-teal-200">
                  60-сек дишане (Физиологична въздишка)
                </h3>
              </div>
              <span
                data-testid="anti-spiral-breath-countdown"
                className="font-mono text-lg font-extrabold tabular-nums text-white"
              >
                {remainingSeconds}с
              </span>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-400">
              Двойно вдишване през носа + дълго бавно издишване през устата. Най-бързият биологичен начин за сваляне на пулса и напрежението.
            </p>

            {/* Жива инструкция за текущата фаза */}
            <div className="rounded-lg border border-white/10 bg-[#111D26] px-3 py-2.5">
              {breathCompleted ? (
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-emerald-300">
                    Завършено! 60 секунди спокойствие
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Нервната система получи сигнал за безопасност. Изпий водата и дай пауза.
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-bold ${
                        breathPhase.phase === 'exhale'
                          ? 'text-teal-300'
                          : 'text-sky-300'
                      }`}
                    >
                      {timerRunning || elapsedDeciSec > 0
                        ? breathPhase.title
                        : 'Готов: Двойно вдишване → Дълго издишване'}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-slate-400">
                      Цикъл {breathPhase.cycleIndex}/{breathPhase.totalCycles}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    {timerRunning || elapsedDeciSec > 0
                      ? breathPhase.cue
                      : 'Натисни „Старт“ за 6 спокойни цикъла по 10 секунди.'}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all duration-100 ${
                        breathPhase.phase === 'exhale'
                          ? 'bg-teal-400'
                          : 'bg-sky-400'
                      }`}
                      style={{
                        width: `${
                          timerRunning || elapsedDeciSec > 0
                            ? breathPhase.phaseProgressPct
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Общ 60-сек прогрес */}
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${overallBreathPct}%` }}
              />
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              data-testid="anti-spiral-breath-start-btn"
              onClick={handleStartPauseBreath}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-400 px-3 text-xs font-bold text-slate-950 transition-opacity hover:opacity-90"
            >
              {timerRunning ? (
                <>
                  <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Пауза</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {breathCompleted
                      ? 'Повтори 60 сек'
                      : elapsedDeciSec > 0
                        ? 'Продължи'
                        : 'Старт (60 сек)'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="anti-spiral-breath-reset-btn"
              onClick={handleResetBreath}
              aria-label="Нулирай 60-секундния таймер"
              className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Нулирай</span>
            </button>
          </div>
        </div>
      </div>

      {/* Напомняне против импулсивни решения */}
      <div
        role="note"
        data-testid="anti-spiral-impulse-reminder"
        className="flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-100"
      >
        <ShieldAlert
          className="mt-0.5 h-4 w-4 text-amber-300 shrink-0"
          aria-hidden="true"
        />
        <p className="leading-relaxed">
          <strong className="font-semibold text-amber-200">
            Правило „Без импулсивни решения до утре“:
          </strong>{' '}
          Не изпращай емоционални съобщения, не влизай в спорове и не взимай важни лични, тренировъчни или финансови решения днес. Преспи го и прецени на спокойна глава утре.
        </p>
      </div>
    </section>
  );
}
