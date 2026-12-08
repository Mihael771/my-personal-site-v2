import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  Wind,
} from 'lucide-react';

export interface ArousalPacingPelvicResetCardProps {
  doneToday: boolean;
  onCompleteSession: () => void;
  expandSeq?: number;
}

const SESSION_DURATION_SEC = 120;
const INHALE_SEC = 5;
const EXHALE_SEC = 6;
const CYCLE_SEC = INHALE_SEC + EXHALE_SEC;

const AROUSAL_ZONES: Array<{
  range: string;
  title: string;
  action: string;
  toneClass: string;
}> = [
  {
    range: '1–4',
    title: 'Загрявка и дишане',
    action:
      'Бавен контакт, дълбоко коремно дишане, отпусната челюст и рамене. Без бързане.',
    toneClass: 'text-slate-200',
  },
  {
    range: '5–7',
    title: 'Зона на удоволствие и контрол',
    action:
      'Оптимална зона за водене. Поддържай равно носово дишане и отпуснато тазово дъно.',
    toneClass: 'text-emerald-300',
  },
  {
    range: '7.5–8.5',
    title: 'Точка за смяна на темпото',
    action:
      'Намали скоростта наполовина или направи 10–15 сек пауза + 2 бавни издишвания с Обратен Кегел (отпускане, НЕ стискане).',
    toneClass: 'text-amber-300',
  },
  {
    range: '9–10',
    title: 'Точка без връщане',
    action:
      'Ако целта е продължителност, сменяй темпото още на 7.5–8. Стискането на мускулите тук ускорява, а не спира.',
    toneClass: 'text-rose-300',
  },
];

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function ArousalPacingPelvicResetCard({
  doneToday,
  onCompleteSession,
  expandSeq,
}: ArousalPacingPelvicResetCardProps) {
  const [expanded, setExpanded] = useState<boolean>(Boolean(expandSeq));
  const [running, setRunning] = useState<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [completedNow, setCompletedNow] = useState<boolean>(false);

  useEffect(() => {
    if (expandSeq && expandSeq > 0) {
      setExpanded(true);
    }
  }, [expandSeq]);

  const lastTickRef = useRef<number | null>(null);
  const completionFiredRef = useRef<boolean>(false);

  useEffect(() => {
    if (!running) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = performance.now();
    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const prev = lastTickRef.current ?? now;
      lastTickRef.current = now;
      const delta = Math.max(0, Math.min(250, now - prev));

      setElapsedMs((current) => {
        const next = Math.min(SESSION_DURATION_SEC * 1000, current + delta);
        if (next >= SESSION_DURATION_SEC * 1000 && !completionFiredRef.current) {
          completionFiredRef.current = true;
          setRunning(false);
          setCompletedNow(true);
          onCompleteSession();
        }
        return next;
      });
    }, 100);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [running, onCompleteSession]);

  const elapsedSec = elapsedMs / 1000;
  const remainingSec = Math.max(0, SESSION_DURATION_SEC - elapsedSec);
  const progressRatio = Math.min(1, elapsedSec / SESSION_DURATION_SEC);

  const cyclePosSec = elapsedSec % CYCLE_SEC;
  const isInhale = cyclePosSec < INHALE_SEC;
  const phaseRemainingSec = isInhale
    ? INHALE_SEC - cyclePosSec
    : CYCLE_SEC - cyclePosSec;
  const phaseDurationSec = isInhale ? INHALE_SEC : EXHALE_SEC;
  const phaseProgressRatio = Math.min(
    1,
    (phaseDurationSec - phaseRemainingSec) / phaseDurationSec,
  );
  const completedCycles = Math.floor(elapsedSec / CYCLE_SEC);

  function handleToggleRun() {
    if (elapsedMs >= SESSION_DURATION_SEC * 1000) {
      completionFiredRef.current = false;
      setElapsedMs(0);
      setCompletedNow(false);
      setRunning(true);
      return;
    }
    setRunning((prev) => !prev);
  }

  function handleReset() {
    completionFiredRef.current = false;
    setRunning(false);
    setElapsedMs(0);
    setCompletedNow(false);
  }

  return (
    <section
      data-testid="arousal-pacing-pelvic-reset-card"
      data-module-id="arousal-pacing-pelvic"
      aria-label="Протокол: Контрол на възбудата и отпускане на тазовото дъно"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Wind
              className="h-4 w-4 text-emerald-400 shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-bold text-white sm:text-lg">
              Протокол: Контрол на възбудата и отпускане на тазовото дъно
            </h2>
            {(doneToday || completedNow) && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Изпълнено днес</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Arousal Pacing &amp; Pelvic Reset · 2-мин Обратен Кегел (5с вдишване / 6с издишване) за сваляне на напрежението след тежки силови тренировки + скала 1–10.
          </p>
        </div>

        <button
          type="button"
          data-testid="arousal-pacing-toggle-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex min-h-[38px] self-start sm:self-auto items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white whitespace-nowrap shrink-0"
        >
          <span>{expanded ? 'Скрий протокола' : 'Отвори протокола'}</span>
          {expanded ? (
            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div
          data-testid="arousal-pacing-body"
          className="mt-5 space-y-6 border-t border-white/[0.08] pt-5"
        >
          {/* Част 1: 2-минутен интерактивен таймер за Обратен Кегел (5с / 6с) */}
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  1. 2-минутен таймер · Обратен Кегел (Pelvic Floor Relaxation)
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Без стягане. Фокус само върху пълно отпускане на тазовото дъно и корема след клек, тяга и тежки тренировки.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="reverse-kegel-start-btn"
                  onClick={handleToggleRun}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap"
                >
                  {running ? (
                    <>
                      <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Пауза</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {elapsedMs > 0 && elapsedMs < SESSION_DURATION_SEC * 1000
                          ? 'Продължи'
                          : 'Старт 2:00'}
                      </span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="reverse-kegel-reset-btn"
                  onClick={handleReset}
                  aria-label="Нулирай таймера"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Нулирай</span>
                </button>
              </div>
            </div>

            {/* Жив дисплей на фазата 5с / 6с */}
            <div className="rounded-xl border border-white/[0.08] bg-[#131924] p-4 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div className="space-y-0.5">
                  <div
                    data-testid="reverse-kegel-phase-label"
                    className={`text-sm font-bold ${
                      completedNow
                        ? 'text-emerald-300'
                        : running
                          ? isInhale
                            ? 'text-emerald-300'
                            : 'text-sky-300'
                          : 'text-white'
                    }`}
                  >
                    {completedNow
                      ? 'Сесията е завършена · тазовото дъно е отпуснато'
                      : !running && elapsedMs === 0
                        ? 'Готов за старт · цикъл 5с вдишване / 6с издишване'
                        : isInhale
                          ? 'ВДИШАЙ БАВНО (5с) — отпусни корема и тазовото дъно надолу'
                          : 'ИЗДИШАЙ БАВНО (6с) — свали раменете, челюстта и напрежението'}
                  </div>
                  <p className="text-xs text-slate-400">
                    {isInhale
                      ? 'Почувствай как диафрагмата се спуска надолу и тазовите мускули се разтварят без усилие.'
                      : 'Удълженото 6-секундно издишване активира парасимпатиковата нервна система и успокоява пулса.'}
                  </p>
                </div>

                <div className="flex items-baseline gap-4 font-mono tabular-nums shrink-0">
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">Фаза</div>
                    <div
                      data-testid="reverse-kegel-phase-countdown"
                      className="text-xl font-bold text-white"
                    >
                      {completedNow ? '0с' : `${Math.ceil(phaseRemainingSec)}с`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">Остават</div>
                    <div
                      data-testid="reverse-kegel-total-remaining"
                      className="text-xl font-bold text-emerald-300"
                    >
                      {formatClock(remainingSec)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Прогрес на текущата фаза (5с или 6с) */}
              <div className="space-y-1.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className={`h-full w-full origin-left transition-transform duration-100 ${
                      isInhale ? 'bg-emerald-400' : 'bg-sky-400'
                    }`}
                    style={{
                      transform: `scaleX(${completedNow ? 1 : phaseProgressRatio})`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                  <span>Общ напредък: {Math.round(progressRatio * 100)}%</span>
                  <span>Цикли (5с/6с): {completedCycles} / 11</span>
                </div>
              </div>
            </div>
          </div>

          {/* Част 2: Структуриран наръчник — Скала 1–10, смяна на темпото и сетивно присъствие */}
          <div className="border-t border-white/[0.08] pt-5 space-y-5">
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-white">
                2. Скала на възбудата (1–10) и смяна на темпото
              </h3>
              <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
                {AROUSAL_ZONES.map((zone) => (
                  <div
                    key={zone.range}
                    className="grid grid-cols-1 gap-1.5 py-2.5 sm:grid-cols-12 sm:items-baseline sm:gap-3"
                  >
                    <div className="flex items-baseline gap-2.5 sm:col-span-4">
                      <span
                        className={`font-mono text-xs font-bold tabular-nums w-12 shrink-0 ${zone.toneClass}`}
                      >
                        {zone.range}
                      </span>
                      <span className="text-xs font-semibold text-white">
                        {zone.title}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300 sm:col-span-8">
                      {zone.action}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Практична смяна на темпото при 7.5–8/10
                </h4>
                <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                  <li>
                    <strong className="text-white">Ритъм:</strong> премини от бързо към бавно, дълбоко движение — интензивността остава, нервната система се успокоява.
                  </li>
                  <li>
                    <strong className="text-white">10–15 сек ресет:</strong> кратка пауза с целувка/близост + 2 бавни 6-секундни издишвания и пълно отпускане на таза.
                  </li>
                  <li>
                    <strong className="text-white">Позиция и опора:</strong> смени ъгъла, без да напрягаш излишно корема, бедрата или седалището.
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  От аналитичен ум към сетивно присъствие
                </h4>
                <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                  <li>
                    <strong className="text-white">Спри самонаблюдението:</strong> въпросът „как се справям?“ вдига адреналина и пречи на естествения отговор.
                  </li>
                  <li>
                    <strong className="text-white">3 физически котви:</strong> прехвърли вниманието върху топлината на кожата ѝ, ритъма на дишането ѝ и собствените си стъпала/длани.
                  </li>
                  <li>
                    <strong className="text-white">Глас и челюст:</strong> отпусната челюст + по-бавен, по-нисък тембър автоматично свалят напрежението в тазовото дъно.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
