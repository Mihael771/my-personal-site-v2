import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Droplets,
  Dumbbell,
  Eye,
  Flame,
  HeartPulse,
  Mic,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sun,
  TrendingUp,
  Wind,
} from 'lucide-react';
import type {
  CustomExerciseMappings,
  DailyBiometricLog,
  DatingProfile,
  HevyWorkout,
  LiveAiCoachMode,
  MaleHealthDatePrepPlan,
  MaleHealthT60Checklist,
  MorningErectionQuality,
  PerformanceStaminaLevel,
  RefractoryPeriodBucket,
  UiAdaptationState,
} from '../types/fitness';
import { mergeUnifiedDailyLog } from '../utils/dailyLogs';
import {
  formatBgNumericDate,
  getLocalDateKey,
  shiftDateKey,
} from '../utils/fitnessMath';
import {
  analyzeRefractoryPeriod,
  buildHevyToLibidoMatrix,
  calculateCircadianReadinessWindows,
  computeMaleHealthAnalysis,
  type CircadianReadinessWindow,
  type DatePrepPhaseId,
  type HevyToLibidoCategoryId,
  type MaleHealthDailyPoint,
  type ScoreTier,
} from '../utils/testosteroneAndLibidoEngine';
import { PreDatePrimingPanel } from './PreDatePrimingPanel';
import { MobileNotesChecklistCard } from './MobileNotesChecklistCard';
import { ArousalPacingPelvicResetCard } from './ArousalPacingPelvicResetCard';
import { ProstateVascularProtocolCard } from './ProstateVascularProtocolCard';
import { AdaptiveModuleStack } from './AdaptiveModuleStack';
import type { ModuleFocusRequest } from '../utils/moduleSearchIndex';

interface MaleHealthTabPageProps {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  customExerciseMappings?: CustomExerciseMappings;
  bodyWeightKg: number | null;
  dailyStepsGoal: number;
  datePrepPlan?: MaleHealthDatePrepPlan;
  datingProfiles?: DatingProfile[];
  onSaveDailyLog: (entry: DailyBiometricLog) => Promise<void>;
  onSaveDatePrepPlan: (plan: MaleHealthDatePrepPlan) => Promise<void>;
  onAskAiCoach?: (payload: { mode: LiveAiCoachMode; question: string }) => void;
  moduleFocusRequest?: ModuleFocusRequest | null;
  uiAdaptation?: UiAdaptationState;
}

const ERECTION_OPTIONS: Array<{
  value: MorningErectionQuality;
  label: string;
}> = [
  { value: 'strong', label: 'Силна' },
  { value: 'moderate', label: 'Слаба' },
  { value: 'none', label: 'Липсва' },
];

const COUNT_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: '0' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3+' },
];

const STAMINA_OPTIONS: Array<{
  value: PerformanceStaminaLevel;
  label: string;
}> = [
  { value: 'low', label: 'Ниска' },
  { value: 'good', label: 'Добра' },
  { value: 'peak', label: 'Отлична' },
];

const REFRACTORY_OPTIONS: Array<{
  value: RefractoryPeriodBucket;
  label: string;
}> = [
  { value: 'under_15m', label: 'Под 15 мин' },
  { value: '15_to_45m', label: '15–45 мин' },
  { value: 'over_45m', label: 'Над 45 мин' },
];

function parseHmToTotalMinutes(hm: string): number {
  const m = hm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 7 * 60 + 30;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatMinutesDeltaBg(totalMinutes: number): string {
  const rounded = Math.max(1, Math.round(totalMinutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h <= 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

function getCircadianWindowLiveStatus(
  win: CircadianReadinessWindow,
  nowDate: Date,
  wakeTimeHm: string,
): {
  state: 'active' | 'upcoming' | 'passed' | 'fatigue_active';
  label: string;
  subLabel: string;
} {
  const wakeMins = parseHmToTotalMinutes(wakeTimeHm);
  const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes();
  const elapsedMins = nowMins - wakeMins;
  const startMins = win.startOffsetHours * 60;

  if (win.endOffsetHours === null) {
    // Evening fatigue threshold (+14h / +15h)
    if (elapsedMins >= startMins) {
      return {
        state: 'fatigue_active',
        label: 'В зона на умора',
        subLabel: `От ${formatMinutesDeltaBg(elapsedMins - startMins)}`,
      };
    }
    return {
      state: 'upcoming',
      label: 'Предстои',
      subLabel: `След ${formatMinutesDeltaBg(startMins - elapsedMins)}`,
    };
  }

  const endMins = win.endOffsetHours * 60;
  if (elapsedMins >= startMins && elapsedMins < endMins) {
    return {
      state: 'active',
      label: 'Активен сега',
      subLabel: `Остават ${formatMinutesDeltaBg(endMins - elapsedMins)}`,
    };
  }
  if (elapsedMins < startMins) {
    return {
      state: 'upcoming',
      label: 'Предстои',
      subLabel: `След ${formatMinutesDeltaBg(startMins - elapsedMins)}`,
    };
  }
  return {
    state: 'passed',
    label: 'Отминал',
    subLabel: 'Завършен за днес',
  };
}

function getNowHm(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function tierTextClass(tier: ScoreTier): string {
  if (tier === 'optimal') return 'text-emerald-400';
  if (tier === 'good') return 'text-sky-300';
  if (tier === 'caution') return 'text-amber-300';
  return 'text-rose-400';
}

function tierBarClass(tier: ScoreTier): string {
  if (tier === 'optimal') return 'bg-emerald-500';
  if (tier === 'good') return 'bg-sky-400';
  if (tier === 'caution') return 'bg-amber-400';
  return 'bg-rose-500';
}

function formatDurationMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatCountdownHours(hours: number | null): string {
  if (hours === null) return '—';
  if (hours <= 0) return 'Часът настъпи';
  const totalMins = Math.round(hours * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const remH = h % 24;
    return `${d} д ${remH} ч ${m} мин`;
  }
  return `${h} ч ${m} мин`;
}

// ============================================================================
// 5-Minute Nasal Breathing Visual Timer (4s Inhale / 7s Exhale)
// ============================================================================
const BREATHING_TOTAL_SECS = 5 * 60; // 300s
const BREATH_INHALE_SECS = 4;
const BREATH_EXHALE_SECS = 7;
const BREATH_CYCLE_SECS = BREATH_INHALE_SECS + BREATH_EXHALE_SECS; // 11s

interface NasalBreathingTimerProps {
  compact?: boolean;
  onComplete?: () => void;
}

function NasalBreathingTimer({
  compact = false,
  onComplete,
}: NasalBreathingTimerProps = {}) {
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const startWallMsRef = useRef<number | null>(null);
  const accumulatedSecRef = useRef<number>(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedFiredRef = useRef(false);

  useEffect(() => {
    if (!running) return;
    startWallMsRef.current = Date.now();
    const id = window.setInterval(() => {
      if (startWallMsRef.current === null) return;
      const delta = (Date.now() - startWallMsRef.current) / 1000;
      const total = accumulatedSecRef.current + delta;
      if (total >= BREATHING_TOTAL_SECS) {
        accumulatedSecRef.current = BREATHING_TOTAL_SECS;
        startWallMsRef.current = null;
        setElapsedSec(BREATHING_TOTAL_SECS);
        setRunning(false);
        if (!completedFiredRef.current) {
          completedFiredRef.current = true;
          onCompleteRef.current?.();
        }
      } else {
        setElapsedSec(total);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [running]);

  const remainingSec = Math.max(0, BREATHING_TOTAL_SECS - elapsedSec);
  const isDone = elapsedSec >= BREATHING_TOTAL_SECS;
  const cyclePos = elapsedSec % BREATH_CYCLE_SECS;
  const isInhale = !isDone && cyclePos < BREATH_INHALE_SECS;
  const phaseRemaining = isDone
    ? 0
    : isInhale
      ? BREATH_INHALE_SECS - cyclePos
      : BREATH_CYCLE_SECS - cyclePos;
  const phaseProgressPct = isDone
    ? 100
    : isInhale
      ? Math.min(100, (cyclePos / BREATH_INHALE_SECS) * 100)
      : Math.min(100, ((cyclePos - BREATH_INHALE_SECS) / BREATH_EXHALE_SECS) * 100);
  const totalProgressPct = Math.min(100, (elapsedSec / BREATHING_TOTAL_SECS) * 100);

  function handleToggle() {
    if (isDone) {
      completedFiredRef.current = false;
      accumulatedSecRef.current = 0;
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
    completedFiredRef.current = false;
    startWallMsRef.current = null;
    accumulatedSecRef.current = 0;
    setElapsedSec(0);
  }

  if (compact) {
    return (
      <div
        data-testid="t60-compact-breathing-timer"
        className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2.5 sm:w-[300px] sm:shrink-0"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wind className="h-3.5 w-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span
              className={`truncate text-[11px] font-semibold ${
                isDone
                  ? 'text-emerald-400'
                  : running
                    ? isInhale
                      ? 'text-sky-300'
                      : 'text-emerald-300'
                    : 'text-slate-300'
              }`}
            >
              {isDone
                ? 'Завършено 5:00'
                : running
                  ? isInhale
                    ? `Вдишване 4с · ${Math.ceil(phaseRemaining)}с`
                    : `Издишване 7с · ${Math.ceil(phaseRemaining)}с`
                  : 'Ритъм 4с вдишване / 7с издишване'}
            </span>
          </div>
          <span className="font-mono text-xs font-bold tabular-nums text-white shrink-0">
            {formatDurationMmSs(remainingSec)}
          </span>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className={`h-full transition-transform duration-150 origin-left ${
              isDone
                ? 'bg-emerald-500'
                : isInhale
                  ? 'bg-sky-400'
                  : 'bg-emerald-400'
            }`}
            style={{
              transform: `scaleX(${(running || isDone ? phaseProgressPct : 0) / 100})`,
            }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="t60-breathing-toggle-btn"
              onClick={handleToggle}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-[var(--accent)] px-3 text-[11px] font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              {running ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  <span>Пауза</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>{isDone ? 'Отново' : elapsedSec > 0 ? 'Продължи' : 'Старт 5 мин'}</span>
                </>
              )}
            </button>
            {elapsedSec > 0 && (
              <button
                type="button"
                data-testid="t60-breathing-reset-btn"
                onClick={handleReset}
                aria-label="Нулирай дихателния таймер"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-white/15 bg-[#131924] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Нулирай</span>
              </button>
            )}
          </div>
          <span className="font-mono text-[10px] tabular-nums text-slate-500">
            {Math.round(totalProgressPct)}%
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="nasal-breathing-timer"
      className="mt-3 rounded-xl border border-white/10 bg-[#131924] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wind className="h-4 w-4 text-sky-300 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-white">
            5-минутен таймер за назално дишане (4 сек вдишване / 7 сек издишване)
          </span>
        </div>
        <span className="font-mono text-sm font-bold tabular-nums text-white">
          {formatDurationMmSs(remainingSec)}
        </span>
      </div>

      {/* Визуална лента за текущата дихателна фаза */}
      <div className="mt-3">
        <div className="flex items-baseline justify-between text-xs">
          <span
            className={`font-semibold ${
              isDone
                ? 'text-emerald-400'
                : running
                  ? isInhale
                    ? 'text-sky-300'
                    : 'text-emerald-300'
                  : 'text-slate-400'
            }`}
          >
            {isDone
              ? 'Завършен парасимпатиков рестарт (5:00)'
              : running
                ? isInhale
                  ? 'Бавно вдишване през носа (4 сек)'
                  : 'Дълго, плавно издишване (7 сек)'
                : 'Готов за старт · 4 сек вдишване → 7 сек издишване'}
          </span>
          {running && !isDone && (
            <span className="font-mono text-xs font-bold tabular-nums text-slate-200">
              {Math.ceil(phaseRemaining)} сек
            </span>
          )}
        </div>

        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
          <div
            className={`h-full transition-transform duration-150 origin-left ${
              isDone
                ? 'bg-emerald-500'
                : isInhale
                  ? 'bg-sky-400'
                  : 'bg-emerald-400'
            }`}
            style={{
              transform: `scaleX(${(running || isDone ? phaseProgressPct : 0) / 100})`,
            }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
          <span>Общ напредък: {Math.round(totalProgressPct)}%</span>
          <span className="font-mono tabular-nums">
            Цикъл {Math.min(28, Math.floor(elapsedSec / BREATH_CYCLE_SECS) + (elapsedSec > 0 ? 1 : 0))}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="breathing-toggle-btn"
          onClick={handleToggle}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
        >
          {running ? (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Пауза</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isDone ? 'Започни отново' : elapsedSec > 0 ? 'Продължи' : 'Старт 5 мин'}</span>
            </>
          )}
        </button>

        {elapsedSec > 0 && (
          <button
            type="button"
            data-testid="breathing-reset-btn"
            onClick={handleReset}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Нулирай</span>
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 2-Minute Pelvic Floor Trainer (10 cycles: 5s Kegel -> 5s Reverse Kegel + 20s final relax)
// ============================================================================
const KEGEL_CYCLES = 10;
const KEGEL_CONTRACT_SECS = 5;
const KEGEL_RELAX_SECS = 5;
const KEGEL_CYCLE_SECS = KEGEL_CONTRACT_SECS + KEGEL_RELAX_SECS; // 10s
const KEGEL_MAIN_SECS = KEGEL_CYCLES * KEGEL_CYCLE_SECS; // 100s
const KEGEL_FINAL_RELAX_SECS = 20; // 20s
const KEGEL_TOTAL_SECS = KEGEL_MAIN_SECS + KEGEL_FINAL_RELAX_SECS; // 120s (2:00)

interface PelvicFloorTrainerProps {
  sessionsLast7d: number;
  goalMin: number;
  goalMax: number;
  doneToday: boolean;
  isPlannedDateToday: boolean;
  onCompleteSession: () => void;
  onToggleDoneToday: (nextDone: boolean) => void;
}

function PelvicFloorTrainer({
  sessionsLast7d,
  goalMin,
  goalMax,
  doneToday,
  isPlannedDateToday,
  onCompleteSession,
  onToggleDoneToday,
}: PelvicFloorTrainerProps) {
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
      if (total >= KEGEL_TOTAL_SECS) {
        accumulatedSecRef.current = KEGEL_TOTAL_SECS;
        startWallMsRef.current = null;
        setElapsedSec(KEGEL_TOTAL_SECS);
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

  const remainingSec = Math.max(0, KEGEL_TOTAL_SECS - elapsedSec);
  const isDone = elapsedSec >= KEGEL_TOTAL_SECS;
  const inFinalRelax = !isDone && elapsedSec >= KEGEL_MAIN_SECS;
  const currentCycleIndex = inFinalRelax
    ? KEGEL_CYCLES
    : Math.min(KEGEL_CYCLES, Math.floor(elapsedSec / KEGEL_CYCLE_SECS) + 1);
  const cyclePos = elapsedSec % KEGEL_CYCLE_SECS;
  const isContract = !isDone && !inFinalRelax && cyclePos < KEGEL_CONTRACT_SECS;

  const phaseRemaining = isDone
    ? 0
    : inFinalRelax
      ? KEGEL_TOTAL_SECS - elapsedSec
      : isContract
        ? KEGEL_CONTRACT_SECS - cyclePos
        : KEGEL_CYCLE_SECS - cyclePos;

  const phaseProgressPct = isDone
    ? 100
    : inFinalRelax
      ? ((elapsedSec - KEGEL_MAIN_SECS) / KEGEL_FINAL_RELAX_SECS) * 100
      : isContract
        ? (cyclePos / KEGEL_CONTRACT_SECS) * 100
        : ((cyclePos - KEGEL_CONTRACT_SECS) / KEGEL_RELAX_SECS) * 100;

  const totalProgressPct = Math.min(100, (elapsedSec / KEGEL_TOTAL_SECS) * 100);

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

  return (
    <section
      data-testid="pelvic-floor-section"
      data-module-id="male-health-pelvic-trainer"
      aria-label="Тренажор за тазово дъно"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/8 pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            3. Интерактивен 2-минутен тренажор за тазово дъно (Kegel &amp; Reverse Kegel)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            10 цикъла × (5 сек стягане → 5 сек дълбоко отпускане / Reverse Kegel) + 20 сек финално пълно отпускане.
          </p>
        </div>

        <div className="flex items-center gap-4 text-right shrink-0">
          <div>
            <div className="text-[11px] text-slate-400">Седмична цел ({goalMin}–{goalMax} сесии)</div>
            <div
              data-testid="pelvic-weekly-counter"
              className={`font-mono text-lg font-bold tabular-nums ${
                sessionsLast7d >= goalMin ? 'text-emerald-400' : 'text-white'
              }`}
            >
              {sessionsLast7d} / {goalMax}
            </div>
          </div>
        </div>
      </div>

      {/* Автоматично предупреждение в деня на планирана среща */}
      {isPlannedDateToday && (
        <div
          role="alert"
          data-testid="pelvic-date-day-warning"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
          <div>
            <span className="font-semibold text-amber-200">
              Пропусни тренировката днес (ден на планирана среща):
            </span>{' '}
            Днес имаш активна планирана среща — препоръчително е да не натоварваш тазовото дъно, за да избегнеш мускулна умора и пренапрежение вечерта.
          </div>
        </div>
      )}

      {/* Основен таймер и визуална лента */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div
                data-testid="kegel-phase-label"
                className={`font-display text-xl font-bold ${
                  isDone
                    ? 'text-emerald-400'
                    : running
                      ? inFinalRelax
                        ? 'text-sky-300'
                        : isContract
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                      : 'text-slate-200'
                }`}
              >
                {isDone
                  ? 'Сесията е завършена (2:00)'
                  : running
                    ? inFinalRelax
                      ? 'Финално дълбоко отпускане (Reverse Kegel)'
                      : isContract
                        ? 'Стягай плавно (Kegel · 5 сек)'
                        : 'Отпусни дълбоко (Reverse Kegel · 5 сек)'
                    : 'Готов за 2-минутна сесия'}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-mono tabular-nums">
                  Цикъл {elapsedSec > 0 ? currentCycleIndex : 0} / {KEGEL_CYCLES}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isContract
                    ? 'Дишай спокойно, не стягай седалището и бедрата'
                    : 'Насочи дъха надолу към таза и отпусни напълно'}
                </span>
              </div>
            </div>

            <div className="text-right">
              <div
                data-testid="kegel-remaining-time"
                className="font-mono text-2xl font-extrabold tabular-nums text-white"
              >
                {formatDurationMmSs(remainingSec)}
              </div>
              {running && !isDone && (
                <div className="font-mono text-xs tabular-nums text-slate-400">
                  фаза: {Math.ceil(phaseRemaining)} сек
                </div>
              )}
            </div>
          </div>

          {/* Визуална лента за фазата (5s / 5s) */}
          <div className="mt-4 h-3.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className={`h-full transition-transform duration-100 origin-left ${
                isDone
                  ? 'bg-emerald-500'
                  : inFinalRelax
                    ? 'bg-sky-400'
                    : isContract
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
              }`}
              style={{
                transform: `scaleX(${(running || isDone ? phaseProgressPct : 0) / 100})`,
              }}
            />
          </div>

          {/* 10 цикъла индикаторна лента */}
          <div className="mt-3 grid grid-cols-10 gap-1.5" aria-label="Напредък по цикли">
            {Array.from({ length: KEGEL_CYCLES }, (_, idx) => {
              const cycleNum = idx + 1;
              const completed =
                isDone || elapsedSec >= cycleNum * KEGEL_CYCLE_SECS;
              const active =
                !isDone &&
                !inFinalRelax &&
                elapsedSec > 0 &&
                currentCycleIndex === cycleNum;
              return (
                <div
                  key={cycleNum}
                  className={`h-1.5 rounded-full transition-colors ${
                    completed
                      ? 'bg-emerald-500'
                      : active
                        ? isContract
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                        : 'bg-white/10'
                  }`}
                />
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>Общ прогрес: {Math.round(totalProgressPct)}%</span>
            <span>Автоматичен запис в database.json при завършване</span>
          </div>
        </div>

        {/* Бутони за управление */}
        <div className="flex flex-col gap-2.5 border-t border-white/8 pt-4 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="kegel-start-stop-btn"
              onClick={handleStartPause}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              {running ? (
                <>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  <span>Стоп / Пауза</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>{isDone ? 'Нова сесия' : elapsedSec > 0 ? 'Продължи' : 'Старт 2:00'}</span>
                </>
              )}
            </button>

            {elapsedSec > 0 && (
              <button
                type="button"
                data-testid="kegel-reset-btn"
                onClick={handleReset}
                aria-label="Нулирай таймера за тазово дъно"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-[#131924] px-3.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white shrink-0"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="kegel-manual-done-btn"
            aria-pressed={doneToday}
            onClick={() => onToggleDoneToday(!doneToday)}
            className={`inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              doneToday
                ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-200'
                : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {doneToday
                ? 'Отбелязано като направено днес'
                : 'Отбележи ръчно за днес'}
            </span>
          </button>

          {justCompleted && (
            <p className="text-[11px] font-medium text-emerald-300">
              Отлично — днешната сесия за тазово дъно е записана в базата.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// 30-Day Correlation SVG Chart (HRV / Sleep vs Morning Erections & Libido)
// ============================================================================
type ChartMode = 'hrv' | 'sleep';

function MaleHealth30DayChart({ series }: { series: MaleHealthDailyPoint[] }) {
  const [chartMode, setChartMode] = useState<ChartMode>('hrv');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const hasWatchHrv = series.some((p) => p.hrv !== null);
  const hasWatchSleep = series.some((p) => p.sleepHours !== null);
  const hasAnyMaleMetric = series.some(
    (p) => p.morningErection !== null || p.libidoScore !== null,
  );
  const hasAnyData = hasWatchHrv || hasWatchSleep || hasAnyMaleMetric;

  // Automatically default to sleep if no HRV data exists yet but sleep does
  const effectiveMode: ChartMode =
    chartMode === 'hrv' && !hasWatchHrv && hasWatchSleep ? 'sleep' : chartMode;

  const width = 920;
  const height = 270;
  const padLeft = 46;
  const padRight = 44;
  const padTop = 22;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const watchValues = series
    .map((p) => (effectiveMode === 'hrv' ? p.hrv : p.sleepHours))
    .filter((v): v is number => v !== null);

  const watchMin =
    effectiveMode === 'hrv'
      ? Math.max(15, Math.floor((Math.min(...(watchValues.length ? watchValues : [30])) - 8) / 5) * 5)
      : 4;
  const watchMax =
    effectiveMode === 'hrv'
      ? Math.ceil((Math.max(...(watchValues.length ? watchValues : [90])) + 8) / 5) * 5
      : 10;

  const xFor = (idx: number) =>
    padLeft + (series.length <= 1 ? 0 : (idx / (series.length - 1)) * plotW);

  const yForWatch = (val: number) => {
    const span = Math.max(1, watchMax - watchMin);
    const norm = (val - watchMin) / span;
    return padTop + plotH - Math.max(0, Math.min(1, norm)) * plotH;
  };

  // Libido 1–5 maps on right Y axis (0..5)
  const yForLibido = (score: number) => {
    const norm = (score - 1) / 4;
    return padTop + plotH - Math.max(0, Math.min(1, norm)) * plotH;
  };

  // Build SVG polyline path segments for watch metric (skipping null gaps cleanly)
  const watchSegments: string[] = [];
  let currentSeg: string[] = [];
  series.forEach((p, idx) => {
    const val = effectiveMode === 'hrv' ? p.hrv : p.sleepHours;
    if (val !== null) {
      currentSeg.push(`${xFor(idx).toFixed(1)},${yForWatch(val).toFixed(1)}`);
    } else if (currentSeg.length > 0) {
      watchSegments.push(currentSeg.join(' '));
      currentSeg = [];
    }
  });
  if (currentSeg.length > 0) watchSegments.push(currentSeg.join(' '));

  const libidoSegments: string[] = [];
  let libSeg: string[] = [];
  series.forEach((p, idx) => {
    if (p.libidoScore !== null) {
      libSeg.push(`${xFor(idx).toFixed(1)},${yForLibido(p.libidoScore).toFixed(1)}`);
    } else if (libSeg.length > 0) {
      libidoSegments.push(libSeg.join(' '));
      libSeg = [];
    }
  });
  if (libSeg.length > 0) libidoSegments.push(libSeg.join(' '));

  const activePoint =
    selectedIdx !== null && series[selectedIdx]
      ? series[selectedIdx]
      : series[series.length - 1] ?? null;

  if (!hasAnyData) {
    return (
      <div className="rounded-xl border border-dashed border-white/12 bg-[#131924] px-5 py-8 text-center">
        <p className="text-sm font-medium text-slate-200">
          Все още няма достатъчно 30-дневни данни за визуализация.
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Запиши днешната сутрешна ерекция и либидо горе или синхронизирай сън и HRV от часовника, за да се появи 30-дневната корелация.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Превключвател HRV / Сън + чиста текстова легенда */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-[#131924] p-1 border border-white/10">
          <button
            type="button"
            data-testid="chart-mode-hrv"
            onClick={() => setChartMode('hrv')}
            className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              effectiveMode === 'hrv'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            HRV от часовника (ms)
          </button>
          <button
            type="button"
            data-testid="chart-mode-sleep"
            onClick={() => setChartMode('sleep')}
            className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              effectiveMode === 'sleep'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Сън (часове)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-sky-400 inline-block" aria-hidden="true" />
            <span>{effectiveMode === 'hrv' ? 'HRV (ms)' : 'Сън (ч)'}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-amber-400 inline-block" aria-hidden="true" />
            <span>Либидо (1–5)</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400/80 inline-block" aria-hidden="true" />
            <span>Сутрешна ерекция (лента долу)</span>
          </span>
        </div>
      </div>

      {/* Responsive SVG графика */}
      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[620px] select-none"
          role="img"
          aria-label="30-дневна графика на HRV или сън спрямо либидо и сутрешни ерекции"
        >
          {/* Хоризонтални линии */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padTop + plotH * (1 - frac);
            const leftVal = Math.round((watchMin + (watchMax - watchMin) * frac) * 10) / 10;
            const rightVal = Math.round((1 + 4 * frac) * 10) / 10;
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="rgba(255,255,255,0.07)"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {effectiveMode === 'hrv' ? `${Math.round(leftVal)}` : `${leftVal}ч`}
                </text>
                <text
                  x={width - padRight + 8}
                  y={y + 4}
                  textAnchor="start"
                  fill="#fbbf24"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {rightVal.toFixed(0)}/5
                </text>
              </g>
            );
          })}

          {/* Лента за сутрешни ерекции по дни в основата */}
          {series.map((p, idx) => {
            const x = xFor(idx);
            const barW = Math.max(8, plotW / series.length - 5);
            const fill =
              p.morningErection === 'strong'
                ? 'rgba(16, 185, 129, 0.72)'
                : p.morningErection === 'moderate'
                  ? 'rgba(245, 158, 11, 0.65)'
                  : p.morningErection === 'none'
                    ? 'rgba(239, 68, 68, 0.65)'
                    : 'rgba(255,255,255,0.05)';
            const barH =
              p.morningErection === 'strong'
                ? 18
                : p.morningErection === 'moderate'
                  ? 11
                  : p.morningErection === 'none'
                    ? 5
                    : 3;
            return (
              <rect
                key={`erect-${p.date}`}
                x={x - barW / 2}
                y={padTop + plotH - barH}
                width={barW}
                height={barH}
                rx="2"
                fill={fill}
              />
            );
          })}

          {/* Линия за HRV / Сън */}
          {watchSegments.map((pts, i) => (
            <polyline
              key={`watch-seg-${i}`}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={pts}
            />
          ))}

          {/* Линия за Либидо (1-5) */}
          {libidoSegments.map((pts, i) => (
            <polyline
              key={`lib-seg-${i}`}
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeDasharray="4 3"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={pts}
            />
          ))}

          {/* Точки и интерактивни колони за избор на ден */}
          {series.map((p, idx) => {
            const x = xFor(idx);
            const watchVal = effectiveMode === 'hrv' ? p.hrv : p.sleepHours;
            const isSelected = activePoint?.date === p.date;
            const colW = plotW / Math.max(1, series.length);
            return (
              <g
                key={p.date}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => setSelectedIdx(idx)}
                className="cursor-pointer"
              >
                {isSelected && (
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + plotH}
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                  />
                )}
                {watchVal !== null && (
                  <circle
                    cx={x}
                    cy={yForWatch(watchVal)}
                    r={isSelected ? 4.5 : 2.8}
                    fill="#38bdf8"
                  />
                )}
                {p.libidoScore !== null && (
                  <circle
                    cx={x}
                    cy={yForLibido(p.libidoScore)}
                    r={isSelected ? 4.5 : 3}
                    fill="#f59e0b"
                  />
                )}
                <rect
                  x={x - colW / 2}
                  y={padTop}
                  width={colW}
                  height={plotH}
                  fill="transparent"
                />
                {(idx % 5 === 0 || idx === series.length - 1) && (
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    {p.shortLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Инспектор за избрания ден */}
      {activePoint && (
        <div
          data-testid="chart-day-inspector"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-xs text-slate-300"
        >
          <span className="font-mono font-semibold tabular-nums text-white">
            {formatBgNumericDate(activePoint.date)}
          </span>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
            <span className="text-sky-300">
              HRV: {activePoint.hrv !== null ? `${activePoint.hrv} ms` : '—'}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-sky-200">
              Сън: {activePoint.sleepHours !== null ? `${activePoint.sleepHours} ч` : '—'}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-amber-300">
              Либидо: {activePoint.libidoScore !== null ? `${activePoint.libidoScore}/5` : '—'}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span
              className={
                activePoint.morningErection === 'strong'
                  ? 'text-emerald-300'
                  : activePoint.morningErection === 'moderate'
                    ? 'text-amber-300'
                    : activePoint.morningErection === 'none'
                      ? 'text-rose-300'
                      : 'text-slate-500'
              }
            >
              Ерекция:{' '}
              {activePoint.morningErection === 'strong'
                ? 'Силна'
                : activePoint.morningErection === 'moderate'
                  ? 'Слаба'
                  : activePoint.morningErection === 'none'
                    ? 'Липсва'
                    : '—'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// MAIN PAGE COMPONENT
// ============================================================================
export function MaleHealthTabPage({
  dailyLogs,
  hevyWorkouts,
  customExerciseMappings,
  bodyWeightKg,
  dailyStepsGoal,
  datePrepPlan,
  datingProfiles = [],
  onSaveDailyLog,
  onSaveDatePrepPlan,
  onAskAiCoach,
  moduleFocusRequest,
  uiAdaptation,
}: MaleHealthTabPageProps) {
  const todayKey = useMemo(() => getLocalDateKey(), []);
  const yesterdayKey = useMemo(() => shiftDateKey(todayKey, -1), [todayKey]);

  const [quickDateKey, setQuickDateKey] = useState<string>(todayKey);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [previewT60, setPreviewT60] = useState<boolean>(
    moduleFocusRequest?.subAction?.maleHealthAction === 't60',
  );
  const [showPreDatePriming, setShowPreDatePriming] = useState<boolean>(
    moduleFocusRequest?.subAction?.maleHealthAction === 'priming',
  );
  const [arousalExpandSeq, setArousalExpandSeq] = useState<number>(
    moduleFocusRequest?.subAction?.maleHealthAction === 'arousal' ? 1 : 0,
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const saveNoticeTimerRef = useRef<number | null>(null);
  const primingContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const action = moduleFocusRequest?.subAction?.maleHealthAction;
    if (!action || !moduleFocusRequest?.seq) return;
    if (action === 'priming') {
      setShowPreDatePriming(true);
    } else if (action === 't60') {
      setPreviewT60(true);
    } else if (action === 'arousal') {
      setArousalExpandSeq((s) => s + 1);
    }
  }, [moduleFocusRequest?.seq, moduleFocusRequest?.subAction?.maleHealthAction]);

  // Refresh clock every 30s so countdown and active phase update live
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30000);
    return () => {
      window.clearInterval(id);
      if (saveNoticeTimerRef.current !== null) {
        window.clearTimeout(saveNoticeTimerRef.current);
      }
    };
  }, []);

  const report = useMemo(
    () =>
      computeMaleHealthAnalysis({
        dailyLogs,
        hevyWorkouts,
        customExerciseMappings,
        todayKey,
        nowDate: nowTick,
        bodyWeightKg,
        dailyStepsGoal,
        datePrepPlan,
      }),
    [
      dailyLogs,
      hevyWorkouts,
      customExerciseMappings,
      todayKey,
      nowTick,
      bodyWeightKg,
      dailyStepsGoal,
      datePrepPlan,
    ],
  );

  const refractoryAnalysis = useMemo(
    () => analyzeRefractoryPeriod(dailyLogs),
    [dailyLogs],
  );

  const circadianWindows = useMemo(
    () => calculateCircadianReadinessWindows(dailyLogs, todayKey),
    [dailyLogs, todayKey],
  );

  const hevyLibidoMatrix = useMemo(
    () => buildHevyToLibidoMatrix(dailyLogs, hevyWorkouts, customExerciseMappings),
    [dailyLogs, hevyWorkouts, customExerciseMappings],
  );

  const bestHevyCategoryId = useMemo<HevyToLibidoCategoryId | null>(() => {
    const scored = hevyLibidoMatrix.rows
      .filter(
        (r) =>
          r.daysCount > 0 &&
          (r.strongMorningErectionPct !== null || r.avgLibidoScore !== null),
      )
      .sort((a, b) => {
        const aScore =
          (a.strongMorningErectionPct ?? 50) * 0.6 +
          ((a.avgLibidoScore ?? 3) / 5) * 100 * 0.4;
        const bScore =
          (b.strongMorningErectionPct ?? 50) * 0.6 +
          ((b.avgLibidoScore ?? 3) / 5) * 100 * 0.4;
        return bScore - aScore;
      });
    return scored.length > 0 ? scored[0].category : null;
  }, [hevyLibidoMatrix]);

  const activeLog = useMemo(
    () => dailyLogs.find((d) => d.date === quickDateKey) ?? null,
    [dailyLogs, quickDateKey],
  );

  const effectivePornFree = activeLog?.pornFree !== false; // default true
  const currentSexCount = activeLog?.sexCount ?? 0;
  const currentMastCount = activeLog?.masturbationCount ?? 0;

  function flashSaved(msg: string) {
    setSaveNotice(msg);
    if (saveNoticeTimerRef.current !== null) {
      window.clearTimeout(saveNoticeTimerRef.current);
    }
    saveNoticeTimerRef.current = window.setTimeout(() => {
      setSaveNotice(null);
    }, 3200);
  }

  async function patchDailyLogForDate(
    targetDate: string,
    patch: Partial<DailyBiometricLog>,
    clearedKeys: string[] = [],
  ) {
    const existing = dailyLogs.find((d) => d.date === targetDate) ?? null;
    const draft: DailyBiometricLog = {
      date: targetDate,
      completedHabits: existing?.completedHabits ?? [],
      ...patch,
    };
    const merged = mergeUnifiedDailyLog(existing, draft, new Set(clearedKeys));
    await onSaveDailyLog(merged);
    flashSaved(`Запазено за ${formatBgNumericDate(targetDate)} в database.json`);
  }

  async function handleSexCountSelect(count: number) {
    const cleared: string[] = [];
    if (count === 0) {
      cleared.push('sexTimeHm', 'performanceHardness', 'performanceStamina');
    }
    if (count < 2) {
      cleared.push('refractoryPeriod');
    }
    await patchDailyLogForDate(
      quickDateKey,
      {
        sexCount: count,
        ...(activeLog?.pornFree === undefined ? { pornFree: true } : {}),
        ...(count === 0
          ? {
              sexTimeHm: undefined,
              performanceHardness: undefined,
              performanceStamina: undefined,
            }
          : {}),
        ...(count < 2 ? { refractoryPeriod: undefined } : {}),
      },
      cleared,
    );
  }

  async function handleMasturbationCountSelect(count: number) {
    const existingTime = activeLog?.masturbationTimeHm;
    const autoTime =
      count > 0 ? existingTime ?? getNowHm() : undefined;
    await patchDailyLogForDate(
      quickDateKey,
      {
        masturbationCount: count,
        masturbationTimeHm: autoTime,
        ...(activeLog?.pornFree === undefined ? { pornFree: true } : {}),
      },
      count === 0 ? ['masturbationTimeHm'] : [],
    );
  }

  async function handleQuickTacticalUnloadNow() {
    const targetDate = report.datePrep.targetDate;
    const nowHm = getNowHm();
    await patchDailyLogForDate(targetDate, {
      masturbationCount: 1,
      masturbationTimeHm: nowHm,
      pornFree: true,
    });
    if (quickDateKey !== targetDate && (targetDate === todayKey || targetDate === yesterdayKey)) {
      setQuickDateKey(targetDate);
    }
  }

  const currentT60Checklist: MaleHealthT60Checklist = useMemo(
    () => ({
      tacticalWindow: Boolean(datePrepPlan?.t60Checklist?.tacticalWindow),
      fluidControl: Boolean(datePrepPlan?.t60Checklist?.fluidControl),
      breathingReset: Boolean(datePrepPlan?.t60Checklist?.breathingReset),
      cleanBloodFlow: Boolean(datePrepPlan?.t60Checklist?.cleanBloodFlow),
    }),
    [datePrepPlan?.t60Checklist],
  );

  const t60CompletedCount = useMemo(
    () =>
      [
        currentT60Checklist.tacticalWindow,
        currentT60Checklist.fluidControl,
        currentT60Checklist.breathingReset,
        currentT60Checklist.cleanBloodFlow,
      ].filter(Boolean).length,
    [currentT60Checklist],
  );

  async function handleUpdateDatePrep(patch: Partial<MaleHealthDatePrepPlan>) {
    const prevDate = report.datePrep.targetDate;
    const prevTime = report.datePrep.targetTimeHm;
    const nextDate = patch.targetDate ?? prevDate;
    const nextTime = patch.targetTimeHm ?? prevTime;
    const dateOrTimeChanged = nextDate !== prevDate || nextTime !== prevTime;

    const nextChecklist: MaleHealthT60Checklist =
      patch.t60Checklist !== undefined
        ? patch.t60Checklist
        : dateOrTimeChanged
          ? {
              tacticalWindow: false,
              fluidControl: false,
              breathingReset: false,
              cleanBloodFlow: false,
            }
          : currentT60Checklist;

    const next: MaleHealthDatePrepPlan = {
      enabled: patch.enabled ?? report.datePrep.enabled,
      targetDate: nextDate,
      targetTimeHm: nextTime,
      t60Checklist: nextChecklist,
      updatedAt: new Date().toISOString(),
    };
    await onSaveDatePrepPlan(next);
    flashSaved('Планираната среща и чеклистът са запазени в database.json');
  }

  async function handleToggleT60Item(key: keyof MaleHealthT60Checklist) {
    const nextChecklist: MaleHealthT60Checklist = {
      ...currentT60Checklist,
      [key]: !currentT60Checklist[key],
    };
    await handleUpdateDatePrep({ t60Checklist: nextChecklist });
  }

  async function handleT60BreathingComplete() {
    if (currentT60Checklist.breathingReset) return;
    await handleUpdateDatePrep({
      t60Checklist: {
        ...currentT60Checklist,
        breathingReset: true,
      },
    });
  }

  async function handleUpdateRecoveryStartTime(nextHm: string) {
    const triggerDate = report.postDateRecovery.triggerDate;
    if (!triggerDate || !nextHm) return;
    await patchDailyLogForDate(triggerDate, { sexTimeHm: nextHm });
  }

  const showT60Checklist = report.t60Window.isAutoActive || previewT60;
  const preDatePrimingDoneToday = Boolean(
    dailyLogs.find((d) => d.date === todayKey)?.preDatePrimingDone,
  );

  function handleOpenPreDatePriming() {
    setShowPreDatePriming(true);
    window.requestAnimationFrame(() => {
      primingContainerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  }

  const targetDateLog = useMemo(
    () => dailyLogs.find((d) => d.date === report.datePrep.targetDate) ?? null,
    [dailyLogs, report.datePrep.targetDate],
  );

  const protocolSteps: Array<{
    id: DatePrepPhaseId;
    windowLabel: string;
    title: string;
    bullets: string[];
  }> = [
    {
      id: 't72_to_t24',
      windowLabel: 'T-72ч до T-24ч',
      title: 'Натрупване и ЦНС чистота',
      bullets: [
        'Пълен покой от еякулации и порно за възстановяване на допаминовата чувствителност.',
        `Последна тежка тренировка до T-48ч (${report.datePrep.hevyCheck?.deadlineLabel ?? '48 ч преди срещата'}).`,
        'Приоритет върху 7.5–8.5 ч дълбок сън и стабилен час за лягане.',
      ],
    },
    {
      id: 't24_to_t6',
      windowLabel: 'T-24ч до T-6ч',
      title: 'Кръвоток и равномерна хидратация',
      bullets: [
        'Пълен покой от тежки фитнес тренировки (без крака, тяга и тежък гръб).',
        '8 000–12 000 леки крачки през деня за оптимален периферен кръвоток.',
        `Равномерна хидратация с вода: ${(report.datePrep.hydrationTarget.minMl / 1000).toFixed(2)}–${(report.datePrep.hydrationTarget.maxMl / 1000).toFixed(2)} л (35–40 мл/кг за ${report.datePrep.hydrationTarget.weightKg} кг).`,
      ],
    },
    {
      id: 't5_to_t3',
      windowLabel: 'T-5ч до T-3ч',
      title: 'Тактически прозорец за контрол',
      bullets: [
        'Маркиран тактически прозорец за еднократно разтоварване БЕЗ порно за максимален контрол вечерта.',
        'Когато е в прозореца 3 до 6 ч преди срещата, системата НЕ наказва индекса на готовност.',
      ],
    },
    {
      id: 't90m_to_t0',
      windowLabel: 'T-90мин до T-0ч',
      title: 'Парасимпатиков рестарт преди срещата',
      bullets: [
        'Намали големите количества вода (само малки глътки при нужда).',
        'Изпълни 5-минутния таймер за бавно назално дишане (4 сек вдишване / 7 сек издишване) за сваляне на адреналина.',
      ],
    },
  ];

  return (
    <section
      id="male-health"
      data-testid="male-health-page"
      aria-label="Тестостерон и Либидо"
      className="mx-auto max-w-[1280px] space-y-8 px-4 py-6 sm:px-6"
    >
      {/* Заглавие на модула */}
      <header className="flex flex-col gap-2 border-b border-white/10 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl text-balance">
            Тестостерон и Либидо
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Хормонален потенциал, съдова кондиция, 72-часова подготовка за среща и 30-дневна калибрация от часовника и Hevy.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400 shrink-0">
          {saveNotice ? (
            <span
              role="status"
              data-testid="male-health-save-notice"
              className="font-medium text-emerald-300"
            >
              {saveNotice}
            </span>
          ) : (
            <span className="font-mono tabular-nums">
              Днес: {formatBgNumericDate(todayKey)}
            </span>
          )}
        </div>
      </header>

      {/* ================================================================= */}
      {/* ОПЕРАТИВНИ РЕЖИМИ ПРЕДИ И СЛЕД СРЕЩА (НАЙ-ОТГОРЕ)                 */}
      {/* ================================================================= */}
      <div className="space-y-4">
        {/* Компактна горна лента за дата/час на срещата + бутон за преглед T-60 */}
        <div
          data-testid="male-health-operational-bar"
          className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0F141F] px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <CalendarClock
                className="h-4 w-4 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <span className="text-xs font-semibold text-white whitespace-nowrap">
                Планирана среща
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Дата на планирана среща"
                data-testid="top-date-prep-date-input"
                value={report.datePrep.targetDate}
                onChange={(e) => {
                  if (e.target.value) {
                    void handleUpdateDatePrep({
                      targetDate: e.target.value,
                      enabled: true,
                    });
                  }
                }}
                className="min-h-[38px] rounded-lg border border-white/15 bg-[#131924] px-2.5 font-mono text-xs tabular-nums text-white"
              />
              <input
                type="time"
                aria-label="Час на планирана среща"
                data-testid="top-date-prep-time-input"
                value={report.datePrep.targetTimeHm}
                onChange={(e) => {
                  if (e.target.value) {
                    void handleUpdateDatePrep({
                      targetTimeHm: e.target.value,
                      enabled: true,
                    });
                  }
                }}
                className="min-h-[38px] rounded-lg border border-white/15 bg-[#131924] px-2.5 font-mono text-xs tabular-nums text-white"
              />
              <button
                type="button"
                data-testid="top-date-prep-toggle-btn"
                onClick={() =>
                  void handleUpdateDatePrep({ enabled: !report.datePrep.enabled })
                }
                className={`inline-flex min-h-[38px] items-center rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  report.datePrep.enabled
                    ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-white'
                    : 'border-white/15 bg-[#131924] text-slate-300 hover:border-white/30 hover:text-white'
                }`}
              >
                {report.datePrep.enabled ? 'Активна' : 'Включи'}
              </button>
            </div>

            {report.datePrep.enabled && report.datePrep.hoursUntilDate !== null && (
              <span className="font-mono text-xs tabular-nums text-slate-300">
                {report.t60Window.isAutoActive
                  ? report.t60Window.minutesUntilDate !== null &&
                    report.t60Window.minutesUntilDate > 0
                    ? `T-${report.t60Window.minutesUntilDate} мин · Чеклистът е активен`
                    : 'Часът на срещата настъпи'
                  : report.datePrep.hoursUntilDate > 0
                    ? `Остават ${formatCountdownHours(report.datePrep.hoursUntilDate)}`
                    : 'Срещата отмина'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="pre-date-priming-toggle-btn"
              aria-expanded={showPreDatePriming}
              onClick={() => setShowPreDatePriming((prev) => !prev)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showPreDatePriming
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : preDatePrimingDoneToday
                    ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-200 hover:border-emerald-400'
                    : 'border-white/15 bg-[#131924] text-slate-200 hover:border-[var(--accent)] hover:text-white'
              }`}
            >
              {preDatePrimingDoneToday ? (
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>3-мин настройка преди среща</span>
            </button>

            <button
              type="button"
              data-testid="t60-preview-toggle-btn"
              onClick={() => setPreviewT60((prev) => !prev)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showT60Checklist
                  ? 'border-amber-400/50 bg-amber-950/35 text-amber-200 hover:border-amber-400'
                  : 'border-white/15 bg-[#131924] text-slate-200 hover:border-[var(--accent)] hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {report.t60Window.isAutoActive
                  ? 'T-60 активен'
                  : previewT60
                    ? 'Скрий T-60 преглед'
                    : 'Преглед T-60'}
              </span>
            </button>
          </div>
        </div>

        {/* ОПЕРАТИВЕН РЕЖИМ 0: 3-минутна настройка „Присъствие, Глас и Социална Увереност“ */}
        {showPreDatePriming && (
          <div ref={primingContainerRef}>
            <PreDatePrimingPanel
              doneToday={preDatePrimingDoneToday}
              onCompleteSession={() => {
                void patchDailyLogForDate(todayKey, { preDatePrimingDone: true });
              }}
              onToggleDoneToday={(nextDone) => {
                void patchDailyLogForDate(todayKey, {
                  preDatePrimingDone: nextDone,
                });
              }}
              onClose={() => setShowPreDatePriming(false)}
            />
          </div>
        )}

        {/* ОПЕРАТИВЕН РЕЖИМ 1: Компактен чеклист „T-60 минути преди среща“ */}
        {showT60Checklist && (
          <section
            data-testid="t60-checklist-card"
            data-module-id="male-health-t60"
            aria-label="Компактен чеклист T-60 минути преди среща"
            className={`rounded-2xl border bg-[#0F141F] p-5 sm:p-6 ${
              report.t60Window.isAutoActive
                ? 'border-amber-500/40'
                : 'border-white/15'
            }`}
          >
            <div className="flex flex-col gap-2 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Clock
                    className={`h-4 w-4 shrink-0 ${
                      report.t60Window.isAutoActive
                        ? 'text-amber-300'
                        : 'text-[var(--accent-text)]'
                    }`}
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-base font-bold text-white sm:text-lg">
                    Чеклист „T-60 минути преди среща“
                  </h2>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono tabular-nums text-slate-300">
                    {formatBgNumericDate(report.datePrep.targetDate)} в{' '}
                    {report.datePrep.targetTimeHm}
                  </span>
                  <span aria-hidden="true">·</span>
                  {report.t60Window.isAutoActive ? (
                    <span className="font-mono font-semibold tabular-nums text-amber-300">
                      {report.t60Window.minutesUntilDate !== null &&
                      report.t60Window.minutesUntilDate > 0
                        ? `Остават ${report.t60Window.minutesUntilDate} мин`
                        : 'Време за срещата'}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      Режим тест / преглед (отметките се пазят в database.json)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span
                  data-testid="t60-progress-counter"
                  className={`font-mono text-sm font-bold tabular-nums ${
                    t60CompletedCount === 4 ? 'text-emerald-400' : 'text-white'
                  }`}
                >
                  {t60CompletedCount} / 4 готови
                </span>
                {t60CompletedCount > 0 && (
                  <button
                    type="button"
                    data-testid="t60-reset-checks-btn"
                    onClick={() =>
                      void handleUpdateDatePrep({
                        t60Checklist: {
                          tacticalWindow: false,
                          fluidControl: false,
                          breathingReset: false,
                          cleanBloodFlow: false,
                        },
                      })
                    }
                    className="inline-flex min-h-[34px] items-center rounded-lg border border-white/12 bg-[#131924] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
                  >
                    Изчисти
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 divide-y divide-white/8">
              {/* 1. Тактически прозорец / заряд */}
              <div className="py-3 first:pt-0">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={currentT60Checklist.tacticalWindow}
                  data-testid="t60-check-tactical"
                  onClick={() => void handleToggleT60Item('tacticalWindow')}
                  className="flex min-h-[44px] w-full items-start gap-3 text-left transition-colors hover:text-white"
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded border shrink-0 transition-colors ${
                      currentT60Checklist.tacticalWindow
                        ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                        : 'border-white/25 bg-[#131924] text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm font-semibold ${
                        currentT60Checklist.tacticalWindow
                          ? 'text-emerald-300 line-through decoration-emerald-500/60'
                          : 'text-white'
                      }`}
                    >
                      1. Тактически прозорец / заряд
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-300">
                      Изпълнено еднократно разтоварване без порно в прозореца T-5ч до T-3ч или запазен пълен заряд.
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      {report.t60Window.tacticalHint}
                    </span>
                  </span>
                </button>
              </div>

              {/* 2. Контрол на течностите */}
              <div className="py-3">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={currentT60Checklist.fluidControl}
                  data-testid="t60-check-fluid"
                  onClick={() => void handleToggleT60Item('fluidControl')}
                  className="flex min-h-[44px] w-full items-start gap-3 text-left transition-colors hover:text-white"
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded border shrink-0 transition-colors ${
                      currentT60Checklist.fluidControl
                        ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                        : 'border-white/25 bg-[#131924] text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm font-semibold ${
                        currentT60Checklist.fluidControl
                          ? 'text-emerald-300 line-through decoration-emerald-500/60'
                          : 'text-white'
                      }`}
                    >
                      2. Контрол на течностите
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-300">
                      Спряно наливане с вода (само малки глътки).
                    </span>
                  </span>
                </button>
              </div>

              {/* 3. Парасимпатиков рестарт + компактен 5-минутен визуален таймер */}
              <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={currentT60Checklist.breathingReset}
                  data-testid="t60-check-breathing"
                  onClick={() => void handleToggleT60Item('breathingReset')}
                  className="flex min-h-[44px] flex-1 items-start gap-3 text-left transition-colors hover:text-white"
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded border shrink-0 transition-colors ${
                      currentT60Checklist.breathingReset
                        ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                        : 'border-white/25 bg-[#131924] text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm font-semibold ${
                        currentT60Checklist.breathingReset
                          ? 'text-emerald-300 line-through decoration-emerald-500/60'
                          : 'text-white'
                      }`}
                    >
                      3. Парасимпатиков рестарт
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-300">
                      Направени 5 минути бавно назално дишане (4 сек вдишване / 7 сек издишване). Отмята се автоматично при завършване.
                    </span>
                  </span>
                </button>

                <NasalBreathingTimer
                  compact
                  onComplete={() => void handleT60BreathingComplete()}
                />
              </div>

              {/* 4. Чист кръвоток */}
              <div className="py-3 last:pb-0">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={currentT60Checklist.cleanBloodFlow}
                  data-testid="t60-check-bloodflow"
                  onClick={() => void handleToggleT60Item('cleanBloodFlow')}
                  className="flex min-h-[44px] w-full items-start gap-3 text-left transition-colors hover:text-white"
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded border shrink-0 transition-colors ${
                      currentT60Checklist.cleanBloodFlow
                        ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                        : 'border-white/25 bg-[#131924] text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm font-semibold ${
                        currentT60Checklist.cleanBloodFlow
                          ? 'text-emerald-300 line-through decoration-emerald-500/60'
                          : 'text-white'
                      }`}
                    >
                      4. Чист кръвоток
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-300">
                      Без никотин или енергийни напитки в последните 2 часа.
                    </span>
                  </span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ОПЕРАТИВЕН РЕЖИМ 2: „Възстановяване след среща“ (24–48 часа) */}
        {report.postDateRecovery.active && (
          <section
            data-testid="post-date-recovery-card"
            aria-label="Режим Възстановяване след среща 24-48 часа"
            className={`rounded-2xl border bg-[#0F141F] p-5 sm:p-6 ${
              report.postDateRecovery.elapsedHours < 24
                ? 'border-amber-500/40'
                : 'border-sky-500/35'
            }`}
          >
            <div className="flex flex-col gap-3 border-b border-white/10 pb-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className={`h-4 w-4 shrink-0 ${
                      report.postDateRecovery.elapsedHours < 24
                        ? 'text-amber-300'
                        : 'text-sky-300'
                    }`}
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-base font-bold text-white sm:text-lg">
                    Възстановяване след среща (24–48 часа)
                  </h2>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-medium text-amber-200">
                    Активен: {report.postDateRecovery.triggerSummary}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    Изминали {report.postDateRecovery.elapsedHours} ч от 48 ч
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    Общ напредък {report.postDateRecovery.overallProgressPct}%
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label
                  htmlFor="post-date-recovery-start-time"
                  className="text-xs text-slate-400 whitespace-nowrap"
                >
                  Начален час (
                  {report.postDateRecovery.startTimeSource === 'manual'
                    ? 'ръчен'
                    : report.postDateRecovery.startTimeSource === 'date_plan'
                      ? 'от срещата'
                      : report.postDateRecovery.startTimeSource === 'default_22'
                        ? 'по подр.'
                        : 'авто'}
                  ):
                </label>
                <input
                  id="post-date-recovery-start-time"
                  type="time"
                  data-testid="recovery-start-time-input"
                  value={report.postDateRecovery.startTimeHm}
                  onChange={(e) => {
                    if (e.target.value) {
                      void handleUpdateRecoveryStartTime(e.target.value);
                    }
                  }}
                  className="min-h-[36px] rounded-lg border border-white/15 bg-[#131924] px-2.5 font-mono text-xs tabular-nums text-white"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
              {report.postDateRecovery.stages.map((stage, idx) => {
                const isHevyWarning = stage.id === 'hevy_cns' && !stage.isComplete;
                const statusColorClass = stage.isComplete
                  ? 'text-emerald-400'
                  : isHevyWarning
                    ? 'text-amber-300'
                    : 'text-sky-300';
                const barColorClass = stage.isComplete
                  ? 'bg-emerald-500'
                  : isHevyWarning
                    ? 'bg-amber-400'
                    : 'bg-sky-400';

                return (
                  <div
                    key={stage.id}
                    data-testid={`recovery-stage-${stage.id}`}
                    className={`flex flex-col justify-between rounded-xl border bg-[#131924] p-4 ${
                      isHevyWarning
                        ? 'border-amber-500/35'
                        : stage.isComplete
                          ? 'border-emerald-500/30'
                          : 'border-white/10'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          {idx + 1}. {stage.title}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                          {stage.windowLabel}
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-baseline justify-between gap-2">
                        <span className="font-mono text-2xl font-extrabold tabular-nums text-white">
                          {stage.isComplete
                            ? 'Готово'
                            : formatCountdownHours(stage.remainingHours)}
                        </span>
                        <span className={`text-xs font-semibold ${statusColorClass}`}>
                          {stage.statusLabel}
                        </span>
                      </div>

                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className={`h-full transition-all duration-300 ${barColorClass}`}
                          style={{ width: `${stage.progressPct}%` }}
                        />
                      </div>

                      <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                        {stage.detail}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2.5 text-[11px]">
                      <span className="text-slate-400">
                        {stage.id === 'hevy_cns'
                          ? 'Готов за тежък Hevy:'
                          : stage.id === 'prolactin_clear'
                            ? 'Баланс възстановен:'
                            : '100% капацитет:'}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-white">
                        {stage.readyAtLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* ================================================================= */}
      {/* СЕКЦИЯ 1: ГОРНИ ИНДИКАТОРИ И БЪРЗ ДНЕВЕН ВХОД                     */}
      {/* ================================================================= */}
      <section
        data-testid="male-health-overview-section"
        data-module-id="male-health-overview"
        aria-label="Горни индикатори и бърз дневен вход"
        className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
      >
        {/* Главни два индекса + два брояча */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Индекс 1: Тестостеронов потенциал */}
          <div className="lg:col-span-5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-white">
                  Тестостеронов потенциал
                </h2>
              </div>
              <span className={`text-xs font-semibold ${tierTextClass(report.testosteroneTier)}`}>
                {report.testosteroneLabel}
              </span>
            </div>

            <div className="mt-3 flex items-baseline gap-2">
              <span
                data-testid="testosterone-potential-score"
                className="font-mono text-4xl font-extrabold tracking-tight tabular-nums text-white"
              >
                {report.testosteronePotential}
              </span>
              <span className="font-mono text-sm tabular-nums text-slate-500">/ 100</span>
            </div>

            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={`h-full transition-all duration-300 ${tierBarClass(report.testosteroneTier)}`}
                style={{ width: `${report.testosteronePotential}%` }}
              />
            </div>

            <div className="mt-4 space-y-2.5 border-t border-white/8 pt-3.5">
              {report.testosteronePillars.map((p) => (
                <div key={p.id} className="text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-slate-200">
                      {p.label} <span className="text-slate-500">({p.weightPct}%)</span>
                    </span>
                    <span className={`font-mono font-bold tabular-nums ${tierTextClass(p.status)}`}>
                      {p.score}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">{p.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Индекс 2: Либидо и съдова кондиция */}
          <div className="border-t border-white/8 pt-5 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <HeartPulse className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-white">
                  Либидо и съдова кондиция
                </h2>
              </div>
              <span className={`text-xs font-semibold ${tierTextClass(report.libidoTier)}`}>
                {report.libidoLabel}
              </span>
            </div>

            <div className="mt-3 flex items-baseline gap-2">
              <span
                data-testid="libido-condition-score"
                className="font-mono text-4xl font-extrabold tracking-tight tabular-nums text-white"
              >
                {report.libidoCondition}
              </span>
              <span className="font-mono text-sm tabular-nums text-slate-500">/ 100</span>
            </div>

            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={`h-full transition-all duration-300 ${tierBarClass(report.libidoTier)}`}
                style={{ width: `${report.libidoCondition}%` }}
              />
            </div>

            <div className="mt-4 space-y-2.5 border-t border-white/8 pt-3.5">
              {report.libidoPillars.map((p) => (
                <div key={p.id} className="text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-slate-200">
                      {p.label} <span className="text-slate-500">({p.weightPct}%)</span>
                    </span>
                    <span className={`font-mono font-bold tabular-nums ${tierTextClass(p.status)}`}>
                      {p.score}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">{p.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Броячи вдясно */}
          <div className="flex flex-col justify-between gap-5 border-t border-white/8 pt-5 lg:col-span-2 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div>
              <div className="text-xs text-slate-400">Дни без еякулация</div>
              <div
                data-testid="days-without-ejaculation-counter"
                className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-white"
              >
                {report.daysWithoutEjaculation !== null ? report.daysWithoutEjaculation : '—'}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-400">
                {report.daysWithoutEjaculation !== null &&
                report.daysWithoutEjaculation >= 5 &&
                report.daysWithoutEjaculation <= 7
                  ? 'В пиковия 5–7 дневен прозорец'
                  : report.lastEjaculationDate
                    ? `Последно: ${formatBgNumericDate(report.lastEjaculationDate)}`
                    : 'Няма записана еякулация'}
              </p>
            </div>

            <div className="border-t border-white/8 pt-4">
              <div className="text-xs text-slate-400">Дни от последен секс</div>
              <div
                data-testid="days-since-last-sex-counter"
                className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-white"
              >
                {report.daysSinceLastSex !== null ? report.daysSinceLastSex : '—'}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-400">
                {report.lastSexDate
                  ? `Последно: ${formatBgNumericDate(report.lastSexDate)}`
                  : 'Няма записан секс'}
              </p>
            </div>

            <div className="border-t border-white/8 pt-4 text-[11px] text-slate-400">
              <div className="font-mono tabular-nums text-slate-300">
                HRV: {report.latestHrv !== null ? `${report.latestHrv} ms` : '—'}
              </div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-300">
                RHR: {report.latestRhr !== null ? `${report.latestRhr} bpm` : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Бърз дневен вход директно към database.json */}
        <div
          data-testid="male-health-quick-input"
          className="mt-6 border-t border-white/10 pt-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-white">
                Бърз дневен вход (записва директно в database.json)
              </h3>
              <p className="text-xs text-slate-400">
                Синхронизира се автоматично с „Дневен запис“ за избраната дата.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#131924] p-1">
              <button
                type="button"
                data-testid="quick-date-today-btn"
                onClick={() => setQuickDateKey(todayKey)}
                className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  quickDateKey === todayKey
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Днес ({formatBgNumericDate(todayKey)})
              </button>
              <button
                type="button"
                data-testid="quick-date-yesterday-btn"
                onClick={() => setQuickDateKey(yesterdayKey)}
                className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  quickDateKey === yesterdayKey
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Вчера ({formatBgNumericDate(yesterdayKey)})
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {/* Сутрешна ерекция */}
            <div>
              <div className="mb-2 text-xs font-medium text-slate-300">
                Сутрешна ерекция
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {ERECTION_OPTIONS.map((opt) => {
                  const active = activeLog?.morningErection === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`quick-erection-${opt.value}`}
                      aria-pressed={active}
                      onClick={() =>
                        void patchDailyLogForDate(quickDateKey, {
                          morningErection: opt.value,
                        })
                      }
                      className={`min-h-[40px] rounded-lg border px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? opt.value === 'strong'
                            ? 'border-emerald-400/70 bg-emerald-950/45 text-emerald-200'
                            : opt.value === 'moderate'
                              ? 'border-amber-400/70 bg-amber-950/40 text-amber-200'
                              : 'border-rose-400/70 bg-rose-950/40 text-rose-200'
                          : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Либидо 1–5 */}
            <div>
              <div className="mb-2 flex items-baseline justify-between text-xs font-medium text-slate-300">
                <span>Либидо и енергия</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {activeLog?.libidoScore !== undefined ? `${activeLog.libidoScore}/5` : '1–5'}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((lvl) => {
                  const active = activeLog?.libidoScore === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      data-testid={`quick-libido-${lvl}`}
                      aria-pressed={active}
                      onClick={() =>
                        void patchDailyLogForDate(quickDateKey, {
                          libidoScore: lvl,
                        })
                      }
                      className={`min-h-[40px] rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Секс (0, 1, 2, 3+) */}
            <div>
              <div className="mb-2 text-xs font-medium text-slate-300">
                Секс (брой)
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {COUNT_OPTIONS.map((opt) => {
                  const active =
                    activeLog?.sexCount !== undefined &&
                    (opt.value === 3
                      ? currentSexCount >= 3
                      : currentSexCount === opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`quick-sex-${opt.value}`}
                      aria-pressed={active}
                      onClick={() => void handleSexCountSelect(opt.value)}
                      className={`min-h-[40px] rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Мастурбация (0, 1, 2, 3+) + час ЧЧ:ММ */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-2 text-xs font-medium text-slate-300">
                <span>Мастурбация</span>
                {currentMastCount >= 1 && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span className="sr-only">Час на разтоварване</span>
                    <input
                      type="time"
                      data-testid="quick-masturbation-time"
                      value={activeLog?.masturbationTimeHm ?? ''}
                      onChange={(e) =>
                        void patchDailyLogForDate(quickDateKey, {
                          masturbationTimeHm: e.target.value || undefined,
                        })
                      }
                      className="h-6 rounded border border-white/15 bg-[#131924] px-1.5 font-mono text-[11px] tabular-nums text-white"
                    />
                  </label>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {COUNT_OPTIONS.map((opt) => {
                  const active =
                    activeLog?.masturbationCount !== undefined &&
                    (opt.value === 3
                      ? currentMastCount >= 3
                      : currentMastCount === opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`quick-masturbation-${opt.value}`}
                      aria-pressed={active}
                      onClick={() => void handleMasturbationCountSelect(opt.value)}
                      className={`min-h-[40px] rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors ${
                        active
                          ? opt.value === 0
                            ? 'border-emerald-400/60 bg-emerald-950/35 text-emerald-200'
                            : 'border-amber-400/60 bg-amber-950/35 text-amber-200'
                          : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Втори ред: Отметки (Без порно, Съдови спирачки, Тазово дъно) */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="quick-porn-free-toggle"
              aria-pressed={effectivePornFree}
              onClick={() =>
                void patchDailyLogForDate(quickDateKey, {
                  pornFree: !effectivePornFree,
                })
              }
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                effectivePornFree
                  ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-200'
                  : 'border-rose-500/50 bg-rose-950/35 text-rose-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {effectivePornFree
                  ? 'Без порно / чист допамин'
                  : 'Отбелязано порно (допаминов спад)'}
              </span>
            </button>

            <button
              type="button"
              data-testid="quick-vascular-stressors-toggle"
              aria-pressed={Boolean(activeLog?.vascularStressors)}
              onClick={() =>
                void patchDailyLogForDate(quickDateKey, {
                  vascularStressors: !activeLog?.vascularStressors,
                })
              }
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeLog?.vascularStressors
                  ? 'border-rose-500/55 bg-rose-950/40 text-rose-200'
                  : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Съдови спирачки (алкохол / никотин / силен стрес)
              </span>
              {activeLog?.vascularStressors && (
                <Check className="h-3.5 w-3.5 text-rose-300 shrink-0" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              data-testid="quick-pelvic-floor-toggle"
              aria-pressed={Boolean(activeLog?.pelvicFloorDone)}
              onClick={() =>
                void patchDailyLogForDate(quickDateKey, {
                  pelvicFloorDone: !activeLog?.pelvicFloorDone,
                })
              }
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeLog?.pelvicFloorDone
                  ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-200'
                  : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Тазово дъно (Kegel / Reverse)</span>
              {activeLog?.pelvicFloorDone && (
                <Check className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Условна самооценка след секс (само когато sexCount >= 1) */}
          {currentSexCount >= 1 && (
            <div
              data-testid="quick-post-sex-evaluation"
              className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-white/10 bg-[#131924] p-4 sm:grid-cols-2"
            >
              <div>
                <div className="mb-2 flex items-baseline justify-between text-xs font-semibold text-white">
                  <span>Самооценка: Твърдост (1–5)</span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {activeLog?.performanceHardness !== undefined
                      ? `${activeLog.performanceHardness}/5`
                      : 'опционално'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => {
                    const active = activeLog?.performanceHardness === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        data-testid={`quick-hardness-${val}`}
                        aria-pressed={active}
                        onClick={() =>
                          void patchDailyLogForDate(quickDateKey, {
                            performanceHardness: val,
                          })
                        }
                        className={`min-h-[38px] rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors ${
                          active
                            ? 'border-emerald-400/70 bg-emerald-950/40 text-emerald-200'
                            : 'border-white/12 bg-[#0F141F] text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-white">
                  Самооценка: Контрол и издръжливост
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {STAMINA_OPTIONS.map((opt) => {
                    const active = activeLog?.performanceStamina === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        data-testid={`quick-stamina-${opt.value}`}
                        aria-pressed={active}
                        onClick={() =>
                          void patchDailyLogForDate(quickDateKey, {
                            performanceStamina: opt.value,
                          })
                        }
                        className={`min-h-[38px] rounded-lg border px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? opt.value === 'peak'
                              ? 'border-emerald-400/70 bg-emerald-950/40 text-emerald-200'
                              : opt.value === 'good'
                                ? 'border-sky-400/70 bg-sky-950/35 text-sky-200'
                                : 'border-amber-400/70 bg-amber-950/35 text-amber-200'
                            : 'border-white/12 bg-[#0F141F] text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Тракер „Време за презареждане“ (само при sexCount >= 2) */}
              {currentSexCount >= 2 && (
                <div
                  data-testid="refractory-period-tracker"
                  className="border-t border-white/10 pt-4 sm:col-span-2"
                >
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      Време за презареждане (пауза между актовете)
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {activeLog?.refractoryPeriod === 'under_15m'
                        ? 'Под 15 мин'
                        : activeLog?.refractoryPeriod === '15_to_45m'
                          ? '15–45 мин'
                          : activeLog?.refractoryPeriod === 'over_45m'
                            ? 'Над 45 мин'
                            : 'Избери пауза'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {REFRACTORY_OPTIONS.map((opt) => {
                      const active = activeLog?.refractoryPeriod === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          data-testid={`quick-refractory-${opt.value}`}
                          aria-pressed={active}
                          onClick={() =>
                            void patchDailyLogForDate(quickDateKey, {
                              refractoryPeriod: opt.value,
                            })
                          }
                          className={`min-h-[40px] rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? opt.value === 'under_15m'
                                ? 'border-emerald-400/70 bg-emerald-950/45 text-emerald-200'
                                : opt.value === '15_to_45m'
                                  ? 'border-sky-400/70 bg-sky-950/40 text-sky-200'
                                  : 'border-amber-400/70 bg-amber-950/40 text-amber-200'
                              : 'border-white/12 bg-[#0F141F] text-slate-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <p
                    data-testid="refractory-period-summary"
                    className="mt-2.5 text-xs leading-relaxed text-slate-300"
                  >
                    {refractoryAnalysis.summaryBg}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* КАРТА: ДНЕВЕН ПРОЗОРЕЦ НА ПИКОВА ГОТОВНОСТ (ЦИРКАДЕН РИТЪМ)       */}
      {/* ================================================================= */}
      <section
        data-testid="circadian-readiness-section"
        data-module-id="male-health-circadian"
        aria-label="Дневен прозорец на пикова готовност"
        className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
      >
        <div className="flex flex-col gap-2 border-b border-white/8 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-white">
                Дневен прозорец на пикова готовност
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Изчислено по днешния час на събуждане и сутрешния HRV от часовника.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 shrink-0">
            <span>
              Събуждане:{' '}
              <strong
                data-testid="circadian-wake-time"
                className="font-mono tabular-nums text-white"
              >
                {circadianWindows.wakeTimeHm}
              </strong>{' '}
              ({circadianWindows.wakeTimeSource === 'watch' ? 'часовник' : 'по подр.'})
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              HRV:{' '}
              {circadianWindows.todayHrv !== null
                ? `${circadianWindows.todayHrv} ms`
                : '—'}
              {circadianWindows.isLowHrv ? ' (нисък)' : ''}
            </span>
            {circadianWindows.todaySleepHours !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono tabular-nums ${
                    circadianWindows.isShortSleep ? 'text-amber-300' : 'text-slate-300'
                  }`}
                >
                  Сън: {circadianWindows.todaySleepHours} ч
                </span>
              </>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {circadianWindows.windows.map((win) => {
            const live = getCircadianWindowLiveStatus(
              win,
              nowTick,
              circadianWindows.wakeTimeHm,
            );
            const borderClass =
              live.state === 'active'
                ? 'border-emerald-500/45'
                : live.state === 'fatigue_active'
                  ? 'border-rose-500/45'
                  : live.state === 'upcoming'
                    ? 'border-sky-500/25'
                    : 'border-white/8';
            const statusTextClass =
              live.state === 'active'
                ? 'text-emerald-400'
                : live.state === 'fatigue_active'
                  ? 'text-rose-400'
                  : live.state === 'upcoming'
                    ? 'text-sky-300'
                    : 'text-slate-500';

            return (
              <div
                key={win.id}
                data-testid={`circadian-window-${win.id}`}
                className={`flex flex-col justify-between rounded-xl border bg-[#131924] p-4 ${borderClass}`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-xs font-semibold text-white">
                      {win.title}
                    </h3>
                    <span className={`text-xs font-semibold whitespace-nowrap shrink-0 ${statusTextClass}`}>
                      {live.label}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-white">
                      {win.rangeLabel}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap">
                      {win.endOffsetHours !== null
                        ? `+${win.startOffsetHours}ч – +${win.endOffsetHours}ч`
                        : `+${win.startOffsetHours}ч`}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    {win.noteBg}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2.5 text-[11px]">
                  <span className="text-slate-400">Статус:</span>
                  <span className={`font-mono font-medium tabular-nums ${statusTextClass}`}>
                    {live.subLabel}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ================================================================= */}
      {/* СЕКЦИЯ 2: РЕЖИМ „ПОДГОТОВКА ЗА СРЕЩА“ (72-ЧАСОВ ПРОТОКОЛ)         */}
      {/* ================================================================= */}
      <section
        data-testid="date-prep-section"
        data-module-id="male-health-date-prep"
        aria-label="Режим Подготовка за среща"
        className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 border-b border-white/8 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-white">
                2. Режим „Подготовка за среща“ (72-часов протокол)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Стъпков план по часове за сън, Hevy покой, крачки, хидратация, тактически прозорец и дишане (без храна и добавки).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="date-prep-toggle-btn"
              aria-pressed={report.datePrep.enabled}
              onClick={() =>
                void handleUpdateDatePrep({ enabled: !report.datePrep.enabled })
              }
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                report.datePrep.enabled
                  ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200'
                  : 'border-white/15 bg-[#131924] text-slate-200 hover:border-[var(--accent)] hover:text-white'
              }`}
            >
              <span>
                {report.datePrep.enabled ? 'Режимът е АКТИВЕН' : 'Активирай подготовка'}
              </span>
            </button>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <span className="sr-only">Дата на срещата</span>
              <input
                type="date"
                data-testid="date-prep-date-input"
                value={report.datePrep.targetDate}
                onChange={(e) => {
                  if (e.target.value) {
                    void handleUpdateDatePrep({
                      targetDate: e.target.value,
                      enabled: true,
                    });
                  }
                }}
                className="min-h-[42px] rounded-xl border border-white/15 bg-[#131924] px-3 font-mono text-xs tabular-nums text-white"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <span className="sr-only">Час на срещата</span>
              <input
                type="time"
                data-testid="date-prep-time-input"
                value={report.datePrep.targetTimeHm}
                onChange={(e) => {
                  if (e.target.value) {
                    void handleUpdateDatePrep({
                      targetTimeHm: e.target.value,
                      enabled: true,
                    });
                  }
                }}
                className="min-h-[42px] rounded-xl border border-white/15 bg-[#131924] px-3 font-mono text-xs tabular-nums text-white"
              />
            </label>
          </div>
        </div>

        {/* Статус лента: обратно броене + автоматична Hevy проверка */}
        {report.datePrep.enabled && (
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Обратно броене */}
            <div className="rounded-xl border border-white/10 bg-[#131924] p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-slate-400">
                  Среща на {formatBgNumericDate(report.datePrep.targetDate)} в {report.datePrep.targetTimeHm}
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-text)]">
                  {report.datePrep.activePhase === 't72_to_t24'
                    ? 'Фаза T-72ч – T-24ч'
                    : report.datePrep.activePhase === 't24_to_t6'
                      ? 'Фаза T-24ч – T-6ч'
                      : report.datePrep.activePhase === 't5_to_t3'
                        ? 'Фаза T-5ч – T-3ч'
                        : report.datePrep.activePhase === 't90m_to_t0'
                          ? 'Фаза T-90м – T-0ч'
                          : report.datePrep.activePhase === 'before_72h'
                            ? 'Над 72 ч до срещата'
                            : 'Изминал час'}
                </span>
              </div>
              <div
                data-testid="date-prep-countdown"
                className="mt-1.5 font-mono text-2xl font-extrabold tabular-nums text-white"
              >
                Остават: {formatCountdownHours(report.datePrep.hoursUntilDate)}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <Droplets className="h-3.5 w-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                <span>
                  Дневна вода (T-24ч до T-6ч):{' '}
                  <strong className="font-mono tabular-nums text-slate-200">
                    {(report.datePrep.hydrationTarget.minMl / 1000).toFixed(2)}–{(report.datePrep.hydrationTarget.maxMl / 1000).toFixed(2)} л
                  </strong>{' '}
                  ({report.datePrep.hydrationTarget.weightKg} кг)
                </span>
              </div>
            </div>

            {/* Автоматична проверка на Hevy */}
            {report.datePrep.hevyCheck && (
              <div
                data-testid="date-prep-hevy-check"
                className={`rounded-xl border p-4 ${
                  report.datePrep.hevyCheck.status === 'warning'
                    ? 'border-rose-500/45 bg-rose-950/25'
                    : report.datePrep.hevyCheck.status === 'caution'
                      ? 'border-amber-500/40 bg-amber-950/20'
                      : 'border-emerald-500/35 bg-emerald-950/20'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <Dumbbell
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      report.datePrep.hevyCheck.status === 'warning'
                        ? 'text-rose-400'
                        : report.datePrep.hevyCheck.status === 'caution'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <div
                      className={`text-xs font-bold ${
                        report.datePrep.hevyCheck.status === 'warning'
                          ? 'text-rose-200'
                          : report.datePrep.hevyCheck.status === 'caution'
                            ? 'text-amber-200'
                            : 'text-emerald-200'
                      }`}
                    >
                      {report.datePrep.hevyCheck.headline}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {report.datePrep.hevyCheck.detail}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4-фазов стъпков план по часове */}
        <div className="mt-5 divide-y divide-white/8 border-t border-white/8">
          {protocolSteps.map((step) => {
            const isCurrent =
              report.datePrep.enabled && report.datePrep.activePhase === step.id;
            return (
              <div
                key={step.id}
                data-testid={`date-prep-step-${step.id}`}
                className={`py-4 ${isCurrent ? 'bg-white/[0.02] -mx-3 px-3 rounded-xl' : ''}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        isCurrent ? 'text-[var(--accent-text)]' : 'text-slate-400'
                      }`}
                    >
                      {step.windowLabel}
                    </span>
                    <h3 className="font-display text-sm font-bold text-white">
                      {step.title}
                    </h3>
                  </div>
                  {isCurrent && (
                    <span className="text-xs font-semibold text-emerald-400">
                      Текуща фаза
                    </span>
                  )}
                </div>

                <ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-300">
                  {step.bullets.map((b, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-slate-500 select-none" aria-hidden="true">–</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>

                {/* Интерактивен блок за T-5ч до T-3ч: Тактическо разтоварване */}
                {step.id === 't5_to_t3' && (
                  <div
                    data-testid="tactical-unload-box"
                    className={`mt-3 rounded-xl border p-4 ${
                      report.datePrep.tacticalUnload.status === 'completed_optimal'
                        ? 'border-emerald-500/45 bg-emerald-950/25'
                        : report.datePrep.tacticalUnload.status === 'too_close' ||
                            report.datePrep.tacticalUnload.status === 'porn_used'
                          ? 'border-rose-500/45 bg-rose-950/25'
                          : 'border-white/10 bg-[#131924]'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div
                          className={`text-xs font-bold ${
                            report.datePrep.tacticalUnload.status === 'completed_optimal'
                              ? 'text-emerald-200'
                              : report.datePrep.tacticalUnload.status === 'too_close' ||
                                  report.datePrep.tacticalUnload.status === 'porn_used'
                                ? 'text-rose-200'
                                : 'text-white'
                          }`}
                        >
                          {report.datePrep.tacticalUnload.headline}
                        </div>
                        <p className="mt-1 text-xs text-slate-300">
                          {report.datePrep.tacticalUnload.detail}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-testid="mark-tactical-unload-now-btn"
                          onClick={() => void handleQuickTacticalUnloadNow()}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs font-semibold text-white transition-colors hover:border-[var(--accent)] whitespace-nowrap shrink-0"
                        >
                          <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>Отбележи сега (без порно)</span>
                        </button>

                        {(targetDateLog?.masturbationCount ?? 0) >= 1 && (
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                            <span>Час:</span>
                            <input
                              type="time"
                              data-testid="tactical-unload-time-input"
                              value={targetDateLog?.masturbationTimeHm ?? ''}
                              onChange={(e) =>
                                void patchDailyLogForDate(report.datePrep.targetDate, {
                                  masturbationCount: Math.max(
                                    1,
                                    targetDateLog?.masturbationCount ?? 1,
                                  ),
                                  masturbationTimeHm: e.target.value || undefined,
                                  pornFree: targetDateLog?.pornFree ?? true,
                                })
                              }
                              className="min-h-[38px] rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-xs tabular-nums text-white"
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Интерактивен блок за T-90мин до T-0ч: 5-минутен дихателен таймер + връзка към 3-мин настройка */}
                {step.id === 't90m_to_t0' && (
                  <>
                    <NasalBreathingTimer />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-xs">
                      <span className="text-slate-300">
                        Преди самото излизане: 3-минутен режим „Присъствие, Глас и Социална Увереност“
                        {preDatePrimingDoneToday ? ' (направено днес)' : ''}.
                      </span>
                      <button
                        type="button"
                        data-testid="date-prep-open-priming-btn"
                        onClick={handleOpenPreDatePriming}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] whitespace-nowrap shrink-0"
                      >
                        <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>3-мин настройка преди среща</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Адаптивно подреждане на протоколите и тренажорите в Любов & Сексология */}
      <AdaptiveModuleStack
        adaptation={uiAdaptation}
        className="space-y-6"
        items={[
          {
            id: 'mobile-notes-checklist',
            node: (
              <MobileNotesChecklistCard
                dailyLogs={dailyLogs}
                todayKey={todayKey}
                datingProfiles={datingProfiles}
              />
            ),
          },
          {
            id: 'prostate-erection-protocol',
            node: (
              <ProstateVascularProtocolCard
                dailyLogs={dailyLogs}
                hevyWorkouts={hevyWorkouts}
                todayKey={todayKey}
                onPatchTodayLog={(patch, clearedKeys) =>
                  patchDailyLogForDate(todayKey, patch, clearedKeys)
                }
                onAskAiCoach={onAskAiCoach}
              />
            ),
          },
          {
            id: 'male-health-pelvic-trainer',
            node: (
              <PelvicFloorTrainer
                sessionsLast7d={report.pelvicFloorSessionsLast7d}
                goalMin={report.pelvicFloorWeeklyGoalMin}
                goalMax={report.pelvicFloorWeeklyGoalMax}
                doneToday={Boolean(
                  dailyLogs.find((d) => d.date === todayKey)?.pelvicFloorDone,
                )}
                isPlannedDateToday={report.datePrep.isPlannedDateToday}
                onCompleteSession={() => {
                  void patchDailyLogForDate(todayKey, { pelvicFloorDone: true });
                }}
                onToggleDoneToday={(nextDone) => {
                  void patchDailyLogForDate(todayKey, { pelvicFloorDone: nextDone });
                }}
              />
            ),
          },
          {
            id: 'arousal-pacing-pelvic',
            node: (
              <ArousalPacingPelvicResetCard
                doneToday={Boolean(
                  dailyLogs.find((d) => d.date === todayKey)?.pelvicFloorDone,
                )}
                onCompleteSession={() => {
                  void patchDailyLogForDate(todayKey, { pelvicFloorDone: true });
                }}
                expandSeq={arousalExpandSeq}
              />
            ),
          },
        ]}
      />

      {/* ================================================================= */}
      {/* СЕКЦИЯ 4: 30-ДНЕВНА ГРАФИКА И КАЛИБРАЦИЯ                          */}
      {/* ================================================================= */}
      <section
        data-testid="male-health-analytics-section"
        data-module-id="male-health-analytics"
        aria-label="30-дневна графика и калибрация"
        className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
      >
        <div className="border-b border-white/8 pb-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-white">
              4. 30-дневна графика и лична калибрация
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Сравнение на HRV и сън от часовника със сутрешните ерекции и либидото, плюс изводи от самооценките след секс.
          </p>
        </div>

        {/* Графика */}
        <div className="mt-5">
          <MaleHealth30DayChart series={report.series30d} />
        </div>

        {/* Матрица: Тренировка в Hevy → Либидо на следващия ден */}
        <div
          data-testid="hevy-to-libido-matrix"
          className="mt-6 border-t border-white/10 pt-5"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <div className="flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-white">
                Матрица „Тренировка в Hevy → Либидо на следващия ден“
              </h3>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              Свързани дни: {hevyLibidoMatrix.totalLinkedDays}
            </span>
          </div>

          <p
            data-testid="hevy-libido-matrix-insight"
            className="mt-1.5 text-xs text-slate-300"
          >
            {hevyLibidoMatrix.insightBg}
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {hevyLibidoMatrix.rows.map((row) => {
              const isBest =
                bestHevyCategoryId !== null && row.category === bestHevyCategoryId;
              return (
                <div
                  key={row.category}
                  data-testid={`hevy-libido-card-${row.category}`}
                  className={`flex flex-col justify-between rounded-xl border bg-[#131924] p-4 ${
                    isBest ? 'border-emerald-500/45' : 'border-white/10'
                  }`}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-white">
                        {row.label}
                      </span>
                      {isBest ? (
                        <span className="text-xs font-semibold text-emerald-400 whitespace-nowrap shrink-0">
                          Най-силен отговор
                        </span>
                      ) : (
                        <span className="font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                          {row.daysCount} {row.daysCount === 1 ? 'ден' : 'дни'}
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 border-t border-white/8 pt-3">
                      <div>
                        <div className="text-[11px] text-slate-400">
                          Силна сутр. ерекция
                        </div>
                        <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-white">
                          {row.strongMorningErectionPct !== null
                            ? `${row.strongMorningErectionPct}%`
                            : '—'}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                          {row.erectionDaysCount > 0
                            ? `${row.strongMorningErectionCount} от ${row.erectionDaysCount} д.`
                            : 'Няма данни'}
                        </div>
                      </div>

                      <div>
                        <div className="text-[11px] text-slate-400">
                          Средно либидо
                        </div>
                        <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-white">
                          {row.avgLibidoScore !== null
                            ? `${row.avgLibidoScore}`
                            : '—'}
                          {row.avgLibidoScore !== null && (
                            <span className="text-xs font-normal text-slate-500">
                              /5
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                          {row.libidoDaysCount > 0
                            ? `${row.libidoDaysCount} ${row.libidoDaysCount === 1 ? 'оценка' : 'оценки'}`
                            : 'Няма данни'}
                        </div>
                      </div>
                    </div>

                    {row.strongMorningErectionPct !== null && (
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isBest ? 'bg-emerald-500' : 'bg-sky-400'
                          }`}
                          style={{ width: `${row.strongMorningErectionPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {isBest && (
                    <div className="mt-3 border-t border-white/8 pt-2 text-[11px] font-mono tabular-nums text-slate-400">
                      База: {row.daysCount} {row.daysCount === 1 ? 'свързан ден' : 'свързани дни'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Калибрация от записаните оценки след секс */}
        <div
          data-testid="post-sex-calibration-panel"
          className="mt-6 border-t border-white/10 pt-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              Обобщение и калибрация от оценките след секс
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              Оценени сесии: {report.calibration.totalEvaluatedSessions}
              {report.calibration.avgHardness !== null
                ? ` · Ср. твърдост: ${report.calibration.avgHardness}/5`
                : ''}
              {report.calibration.peakStaminaRatePct !== null
                ? ` · Отлична издръжливост: ${report.calibration.peakStaminaRatePct}%`
                : ''}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#131924] p-4">
              <div className="text-xs font-semibold text-slate-300">
                Почивка от Hevy и представяне
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                {report.calibration.bestHevyRestInsight}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#131924] p-4">
              <div className="text-xs font-semibold text-slate-300">
                Час на разтоварване / пауза от еякулация
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                {report.calibration.bestUnloadTimingInsight}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#131924] p-4">
              <div className="text-xs font-semibold text-slate-300">
                Време за презареждане (2+ акта)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                {refractoryAnalysis.summaryBg}
              </p>
            </div>
          </div>

          {report.calibration.recentSessions.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="py-2 pr-3 font-medium">Дата</th>
                    <th className="py-2 px-3 font-medium">Твърдост</th>
                    <th className="py-2 px-3 font-medium">Издръжливост</th>
                    <th className="py-2 px-3 font-medium">Почивка от Hevy</th>
                    <th className="py-2 pl-3 font-medium text-right">Разтоварване / Пауза</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums text-slate-200">
                  {report.calibration.recentSessions.map((s) => (
                    <tr key={s.date} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 text-white">{formatBgNumericDate(s.date)}</td>
                      <td className="py-2.5 px-3">
                        {s.hardness !== null ? `${s.hardness}/5` : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        {s.stamina === 'peak' ? (
                          <span className="font-semibold text-emerald-300">Отлична</span>
                        ) : s.stamina === 'good' ? (
                          <span className="text-sky-300">Добра</span>
                        ) : s.stamina === 'low' ? (
                          <span className="text-amber-300">Ниска</span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {s.hoursSinceLastHevy !== null
                          ? `${s.hoursSinceLastHevy} ч${s.lastHevyWasLegsOrBack ? ' (крака/гръб)' : ''}`
                          : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-sans text-slate-300">
                        {s.hadSameDayUnload
                          ? `Разтоварване${s.unloadTimeHm ? ` в ${s.unloadTimeHm}` : ' същия ден'}`
                          : s.daysWithoutEjaculationBefore !== null
                            ? `${s.daysWithoutEjaculationBefore} д. пауза`
                            : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </section>
  );
}
