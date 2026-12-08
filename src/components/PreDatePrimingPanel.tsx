import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';

const STEP_DURATION_SECS = 60;
const TOTAL_STEPS = 3;
const PRIMING_TOTAL_SECS = STEP_DURATION_SECS * TOTAL_STEPS; // 180s (3:00)

// Step 1 breathing cadence: 4s nasal inhale / 6s slow low-voice exhale (10s cycle × 6)
const PRIMING_INHALE_SECS = 4;
const PRIMING_EXHALE_SECS = 6;
const PRIMING_BREATH_CYCLE_SECS = PRIMING_INHALE_SECS + PRIMING_EXHALE_SECS; // 10s

interface PrimingCue {
  label: string;
  detail: string;
  startSec: number;
  endSec: number;
}

interface PrimingStepMeta {
  index: 0 | 1 | 2;
  shortLabel: string;
  title: string;
  subtitle: string;
  cues: PrimingCue[];
}

const PRIMING_STEPS: PrimingStepMeta[] = [
  {
    index: 0,
    shortLabel: '1. Дишане и глас',
    title: 'Стъпка 1 · Диафрагмено дишане и отпускане на гласа',
    subtitle:
      '4 сек бавно вдишване през носа в корема → 6 сек дълго издишване с тих, нисък и отпуснат тон.',
    cues: [
      {
        label: 'Вдишване през носа (4 сек)',
        detail: 'Разшири корема и долните ребра спокойно, без да повдигаш раменете.',
        startSec: 0,
        endSec: 20,
      },
      {
        label: 'Издишване с нисък тон (6 сек)',
        detail: 'Изпусни плавен, нисък звук от гърдите — това сваля пулса и отваря резонанса на гласа.',
        startSec: 20,
        endSec: 40,
      },
      {
        label: 'Стабилен бавен ритъм',
        detail: 'Остави паузата между издишването и следващото вдишване естествена и спокойна.',
        startSec: 40,
        endSec: 60,
      },
    ],
  },
  {
    index: 1,
    shortLabel: '2. Отпускане на тялото',
    title: 'Стъпка 2 · Физическо отпускане (Anti-tension reset)',
    subtitle:
      'Снеми остатъчното напрежение от силови тренировки и бокс в трите зони, които стягат езика на тялото.',
    cues: [
      {
        label: 'Челюст, език и лице (0–20 сек)',
        detail: 'Отдели зъбите леко, пусни езика от небцето и омекоти напрежението около очите.',
        startSec: 0,
        endSec: 20,
      },
      {
        label: 'Рамене, трапец и врат (20–40 сек)',
        detail: 'Пусни раменете тежко надолу и назад — освободи гръдния кош без скована стойка.',
        startSec: 20,
        endSec: 40,
      },
      {
        label: 'Тазово дъно — Reverse Kegel (40–60 сек)',
        detail: 'Насочи дъха ниско към таза и отпусни напълно мускулите на тазовото дъно и бедрата.',
        startSec: 40,
        endSec: 60,
      },
    ],
  },
  {
    index: 2,
    shortLabel: '3. Присъствие',
    title: 'Стъпка 3 · Присъствие, зрителен контакт и любопитство',
    subtitle:
      'Превключи от вътрешен самоконтрол към спокойно присъствие и искрен интерес към човека отсреща.',
    cues: [
      {
        label: 'Внимание навън (0–20 сек)',
        detail: 'Усети стъпалата си на пода, светлината и звуците в стаята — излез от главата и влез в момента.',
        startSec: 0,
        endSec: 20,
      },
      {
        label: 'Спокоен зрителен контакт и темп (20–40 сек)',
        detail: 'Топъл, ненапрегнат поглед и леко по-бавен, равен говор — без бързане и без нужда да се доказваш.',
        startSec: 20,
        endSec: 40,
      },
      {
        label: 'Любопитство вместо самооценка (40–60 сек)',
        detail: 'Замени „как се представям?“ с „какъв е човекът пред мен?“ — слушай с лекота и усмивка.',
        startSec: 40,
        endSec: 60,
      },
    ],
  },
];

function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface PreDatePrimingPanelProps {
  doneToday: boolean;
  onCompleteSession: () => void;
  onToggleDoneToday: (nextDone: boolean) => void;
  onClose?: () => void;
}

export function PreDatePrimingPanel({
  doneToday,
  onCompleteSession,
  onToggleDoneToday,
  onClose,
}: PreDatePrimingPanelProps) {
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [justCompleted, setJustCompleted] = useState(false);
  const startWallMsRef = useRef<number | null>(null);
  const accumulatedSecRef = useRef<number>(0);
  const completionFiredRef = useRef<boolean>(false);
  const onCompleteRef = useRef(onCompleteSession);
  onCompleteRef.current = onCompleteSession;

  useEffect(() => {
    if (!running) return;
    startWallMsRef.current = Date.now();
    const id = window.setInterval(() => {
      if (startWallMsRef.current === null) return;
      const delta = (Date.now() - startWallMsRef.current) / 1000;
      const total = accumulatedSecRef.current + delta;
      if (total >= PRIMING_TOTAL_SECS) {
        accumulatedSecRef.current = PRIMING_TOTAL_SECS;
        startWallMsRef.current = null;
        setElapsedSec(PRIMING_TOTAL_SECS);
        setRunning(false);
        if (!completionFiredRef.current) {
          completionFiredRef.current = true;
          setJustCompleted(true);
          onCompleteRef.current();
        }
      } else {
        setElapsedSec(total);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [running]);

  const isDone = elapsedSec >= PRIMING_TOTAL_SECS;
  const remainingTotalSec = Math.max(0, PRIMING_TOTAL_SECS - elapsedSec);
  const activeStepIdx: 0 | 1 | 2 = isDone
    ? 2
    : elapsedSec < STEP_DURATION_SECS
      ? 0
      : elapsedSec < STEP_DURATION_SECS * 2
        ? 1
        : 2;

  const activeStep = PRIMING_STEPS[activeStepIdx];
  const stepElapsedSec = isDone
    ? STEP_DURATION_SECS
    : Math.max(0, elapsedSec - activeStepIdx * STEP_DURATION_SECS);
  const stepRemainingSec = Math.max(0, STEP_DURATION_SECS - stepElapsedSec);
  const stepProgressFraction = Math.min(1, stepElapsedSec / STEP_DURATION_SECS);
  const totalProgressPct = Math.min(100, (elapsedSec / PRIMING_TOTAL_SECS) * 100);

  // Step 1 breathing metrics (4s inhale / 6s exhale)
  const isBreathingStep = activeStepIdx === 0 && !isDone;
  const breathCyclePos = stepElapsedSec % PRIMING_BREATH_CYCLE_SECS;
  const isInhale = breathCyclePos < PRIMING_INHALE_SECS;
  const breathPhaseRemaining = isInhale
    ? PRIMING_INHALE_SECS - breathCyclePos
    : PRIMING_BREATH_CYCLE_SECS - breathCyclePos;
  const breathPhaseProgress = isInhale
    ? breathCyclePos / PRIMING_INHALE_SECS
    : (breathCyclePos - PRIMING_INHALE_SECS) / PRIMING_EXHALE_SECS;
  const breathCycleNumber = Math.min(
    6,
    Math.floor(stepElapsedSec / PRIMING_BREATH_CYCLE_SECS) + (elapsedSec > 0 ? 1 : 0),
  );

  // Smooth GPU-only scale for visual breathing circle (0.64 -> 1.0 on inhale, 1.0 -> 0.64 on exhale)
  const orbScale = isDone
    ? 0.86
    : !running && elapsedSec === 0
      ? 0.72
      : isBreathingStep
        ? isInhale
          ? 0.64 + 0.36 * breathPhaseProgress
          : 1.0 - 0.36 * breathPhaseProgress
        : 0.8 + 0.12 * Math.sin(stepElapsedSec * 0.45);

  const ringRadius = 52;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - (isDone ? 1 : stepProgressFraction));

  function handleStartPause() {
    if (isDone) {
      accumulatedSecRef.current = 0;
      completionFiredRef.current = false;
      setJustCompleted(false);
      setElapsedSec(0);
      setRunning(true);
      return;
    }
    if (running) {
      if (startWallMsRef.current !== null) {
        accumulatedSecRef.current += (Date.now() - startWallMsRef.current) / 1000;
      }
      startWallMsRef.current = null;
      setRunning(false);
    } else {
      setRunning(true);
    }
  }

  function handleReset() {
    setRunning(false);
    startWallMsRef.current = null;
    accumulatedSecRef.current = 0;
    completionFiredRef.current = false;
    setJustCompleted(false);
    setElapsedSec(0);
  }

  function handleJumpToStep(stepIndex: 0 | 1 | 2) {
    const nextSec = stepIndex * STEP_DURATION_SECS;
    accumulatedSecRef.current = nextSec;
    if (running) {
      startWallMsRef.current = Date.now();
    } else {
      startWallMsRef.current = null;
    }
    completionFiredRef.current = false;
    setJustCompleted(false);
    setElapsedSec(nextSec);
  }

  const activeCueIndex = isDone
    ? 2
    : stepElapsedSec < 20
      ? 0
      : stepElapsedSec < 40
        ? 1
        : 2;

  return (
    <section
      data-testid="pre-date-priming-panel"
      data-module-id="pre-date-priming"
      aria-label="3-минутна настройка Присъствие, Глас и Социална Увереност"
      className={`rounded-2xl border bg-[#0F141F] p-5 sm:p-6 ${
        isDone || doneToday ? 'border-emerald-500/40' : 'border-white/15'
      }`}
    >
      {/* Заглавие и общ статус */}
      <div className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Mic
              className="h-4 w-4 text-[var(--accent-text)] shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-bold text-white sm:text-lg text-balance">
              Присъствие, Глас и Социална Увереност
            </h2>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>3-минутна настройка преди среща</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              3 × 60 сек
            </span>
            {doneToday && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-emerald-400">
                  Отбелязано за днес
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span
            data-testid="priming-total-remaining"
            className="font-mono text-lg font-extrabold tabular-nums text-white"
          >
            {formatMmSs(remainingTotalSec)}
          </span>
          {onClose && (
            <button
              type="button"
              data-testid="priming-close-btn"
              onClick={onClose}
              aria-label="Затвори 3-минутната настройка"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/12 bg-[#131924] px-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Скрий</span>
            </button>
          )}
        </div>
      </div>

      {/* Сегментиран превключвател на 3-те стъпки */}
      <div
        role="tablist"
        aria-label="Стъпки на 3-минутната настройка"
        className="mt-4 grid grid-cols-1 gap-1.5 rounded-xl border border-white/10 bg-[#131924] p-1.5 sm:grid-cols-3"
      >
        {PRIMING_STEPS.map((step) => {
          const isCurrent = activeStepIdx === step.index && !isDone;
          const isCompleted =
            isDone || elapsedSec >= (step.index + 1) * STEP_DURATION_SECS;
          return (
            <button
              key={step.index}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              data-testid={`priming-step-tab-${step.index + 1}`}
              onClick={() => handleJumpToStep(step.index)}
              className={`flex min-h-[38px] items-center justify-between gap-2 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                isCurrent
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : isCompleted
                    ? 'bg-emerald-950/35 text-emerald-300 hover:bg-emerald-950/55'
                    : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <span className="truncate">{step.shortLabel}</span>
              <span className="font-mono text-[11px] tabular-nums opacity-85 shrink-0">
                {isCompleted ? 'Готово' : '60с'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Основна работна зона: визуален кръг + активни насоки */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
        {/* Визуален дихателен / стъпков кръг */}
        <div className="flex flex-col items-center justify-center lg:col-span-4">
          <div className="relative flex h-36 w-36 items-center justify-center">
            <svg
              viewBox="0 0 128 128"
              className="h-36 w-36 -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="64"
                cy="64"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="6"
              />
              <circle
                cx="64"
                cy="64"
                r={ringRadius}
                fill="none"
                stroke={
                  isDone
                    ? '#10b981'
                    : isBreathingStep
                      ? isInhale
                        ? '#38bdf8'
                        : '#34d399'
                      : activeStepIdx === 1
                        ? '#f59e0b'
                        : '#38bdf8'
                }
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className="transition-[stroke-dashoffset] duration-150 motion-reduce:transition-none"
              />
            </svg>

            {/* Плавно дишащо вътрешно ядро (GPU transform only) */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute h-24 w-24 rounded-full transition-transform duration-150 motion-reduce:transition-none ${
                isDone
                  ? 'bg-emerald-500/20'
                  : isBreathingStep
                    ? isInhale
                      ? 'bg-sky-400/20'
                      : 'bg-emerald-400/20'
                    : activeStepIdx === 1
                      ? 'bg-amber-400/15'
                      : 'bg-sky-400/15'
              }`}
              style={{ transform: `scale(${orbScale.toFixed(3)})` }}
            />

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span
                data-testid="priming-step-timer"
                className="font-mono text-2xl font-extrabold tabular-nums text-white"
              >
                {isDone
                  ? '00:00'
                  : isBreathingStep && running
                    ? `${Math.ceil(breathPhaseRemaining)}с`
                    : formatMmSs(stepRemainingSec)}
              </span>
              <span
                data-testid="priming-live-phase"
                className={`mt-0.5 max-w-[100px] text-[11px] font-semibold leading-tight ${
                  isDone
                    ? 'text-emerald-300'
                    : isBreathingStep && running
                      ? isInhale
                        ? 'text-sky-300'
                        : 'text-emerald-300'
                      : 'text-slate-300'
                }`}
              >
                {isDone
                  ? 'Готов си'
                  : isBreathingStep
                    ? running
                      ? isInhale
                        ? 'Вдишване 4с'
                        : 'Нисък тон 6с'
                      : '4с / 6с'
                    : `Стъпка ${activeStepIdx + 1} / 3`}
              </span>
            </div>
          </div>

          {/* Визуална лента за текущата фаза */}
          <div className="mt-3 w-full max-w-[220px]">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={`h-full origin-left transition-transform duration-150 motion-reduce:transition-none ${
                  isDone
                    ? 'bg-emerald-500'
                    : isBreathingStep
                      ? isInhale
                        ? 'bg-sky-400'
                        : 'bg-emerald-400'
                      : activeStepIdx === 1
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                }`}
                style={{
                  transform: `scaleX(${
                    isDone
                      ? 1
                      : isBreathingStep
                        ? running || elapsedSec > 0
                          ? breathPhaseProgress
                          : 0
                        : stepProgressFraction
                  })`,
                }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-400">
              <span>
                {isBreathingStep
                  ? `Цикъл ${breathCycleNumber}/6`
                  : `Стъпка ${activeStepIdx + 1}/3`}
              </span>
              <span>{Math.round(totalProgressPct)}%</span>
            </div>
          </div>
        </div>

        {/* Текстови инструкции за активната стъпка */}
        <div className="lg:col-span-8">
          <h3 className="font-display text-sm font-bold text-white sm:text-base">
            {isDone
              ? 'Настройката е завършена (3:00) — спокоен, присъстващ и уверен'
              : activeStep.title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            {isDone
              ? 'Гласът е отпуснат, тялото е освободено от напрежение, а фокусът е навън към партньора.'
              : activeStep.subtitle}
          </p>

          <div className="mt-3 divide-y divide-white/8 border-t border-white/8">
            {activeStep.cues.map((cue, idx) => {
              const isCueActive =
                !isDone &&
                (activeStepIdx === 0
                  ? running
                    ? (idx === 0 && isInhale) || (idx === 1 && !isInhale)
                    : idx === 0
                  : activeCueIndex === idx);
              return (
                <div
                  key={cue.label}
                  className={`py-2.5 transition-colors ${
                    isCueActive ? 'text-white' : 'text-slate-400'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        isCueActive ? 'text-[var(--accent-text)]' : 'text-slate-200'
                      }`}
                    >
                      {cue.label}
                    </span>
                    {isCueActive && running && !isDone && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-300 whitespace-nowrap shrink-0">
                        Сега
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                    {cue.detail}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Бутони за управление и отметка за деня */}
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/8 pt-4">
            <button
              type="button"
              data-testid="priming-start-pause-btn"
              onClick={handleStartPause}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              {running ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Пауза</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isDone
                      ? 'Започни отново'
                      : elapsedSec > 0
                        ? 'Продължи'
                        : 'Старт 3:00'}
                  </span>
                </>
              )}
            </button>

            {elapsedSec > 0 && (
              <button
                type="button"
                data-testid="priming-reset-btn"
                onClick={handleReset}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#131924] px-3 text-xs font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Нулирай</span>
              </button>
            )}

            <button
              type="button"
              data-testid="priming-manual-done-btn"
              aria-pressed={doneToday}
              onClick={() => onToggleDoneToday(!doneToday)}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                doneToday
                  ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-200'
                  : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {doneToday ? 'Направено днес' : 'Отбележи за днес'}
              </span>
            </button>

            {justCompleted && (
              <span
                role="status"
                data-testid="priming-completed-notice"
                className="text-xs font-medium text-emerald-300"
              >
                Записано в database.json за днес.
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
