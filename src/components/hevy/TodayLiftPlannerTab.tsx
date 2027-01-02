import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Copy,
  Disc,
  Eye,
  HeartPulse,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CustomExerciseMappings,
  DailyBiometricLog,
  HevyWorkout,
  IllnessEpisode,
  PainInjuryEntry,
} from '../../types/fitness';
import { getUniqueHevyRoutines } from '../../utils/analysisPrep';
import {
  formatBgDate,
  formatNumberBg,
  getLocalDateKey,
} from '../../utils/fitnessMath';
import { getExercisesSortedByFrequency } from '../../utils/hevyProgress';
import {
  PAIN_SIDE_LABELS,
  PAIN_ZONE_META,
  getActiveAndImprovingInjuries,
  getEffectivePainSeverity,
} from '../../utils/injuryGuardEngine';
import {
  BAR_WEIGHT_PRESETS_KG,
  buildTodayLiftPlan,
  calculateBarbellPlates,
  formatTodayLiftPlanClipboard,
} from '../../utils/todayLiftEngine';
import { PainInjuryDiarySection } from '../coach/PainInjuryDiarySection';

interface TodayLiftPlannerTabProps {
  workouts: HevyWorkout[];
  dailyLogs?: DailyBiometricLog[];
  illnessEpisodes?: IllnessEpisode[];
  painInjuries?: PainInjuryEntry[];
  customExerciseMappings?: CustomExerciseMappings;
  onUpdatePainInjuries?: (next: PainInjuryEntry[]) => Promise<void>;
  onOpenTechnique?: (exerciseName: string) => void;
}

const CUSTOM_ROUTINE_KEY = '__custom_exercises__';
const REST_PRESETS_SEC = [60, 90, 120, 180] as const;

function formatTimerMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Pure built-in Web Audio API two-tone timer completion chime (zero external packages).
 */
function playRestTimerBeep(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const tones = [
      { freq: 880, start: now, duration: 0.14 },
      { freq: 1174.66, start: now + 0.18, duration: 0.22 },
    ];

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(tone.freq, tone.start);
      gain.gain.setValueAtTime(0.0001, tone.start);
      gain.gain.exponentialRampToValueAtTime(0.18, tone.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, tone.start + tone.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(tone.start);
      osc.stop(tone.start + tone.duration + 0.02);
    }
  } catch {
    // Graceful no-op in restricted/headless environments
  }
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function TodayLiftPlannerTab({
  workouts,
  dailyLogs = [],
  illnessEpisodes = [],
  painInjuries = [],
  customExerciseMappings,
  onUpdatePainInjuries,
  onOpenTechnique,
}: TodayLiftPlannerTabProps) {
  const todayKey = useMemo(() => getLocalDateKey(), []);
  const routines = useMemo(() => getUniqueHevyRoutines(workouts), [workouts]);
  const allExercises = useMemo(
    () => getExercisesSortedByFrequency(workouts),
    [workouts],
  );

  const [selectedRoutine, setSelectedRoutine] = useState<string>(
    () => routines[0]?.title ?? CUSTOM_ROUTINE_KEY,
  );
  const [customSelected, setCustomSelected] = useState<string[]>(() =>
    allExercises.slice(0, 5).map((e) => e.title),
  );
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [swappedMap, setSwappedMap] = useState<Record<string, string>>({});
  const [showInlinePainDiary, setShowInlinePainDiary] = useState(false);
  const [copied, setCopied] = useState(false);

  // Plate Calculator state
  const [plateTargetKg, setPlateTargetKg] = useState<number>(80);
  const [barWeightKg, setBarWeightKg] = useState<number>(20);
  const [plateSourceLabel, setPlateSourceLabel] = useState<string | null>(null);

  // Rest Timer state (built-in AudioContext)
  const [timerDurationSec, setTimerDurationSec] = useState<number>(120);
  const [timerRemainingSec, setTimerRemainingSec] = useState<number>(120);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [timerFinished, setTimerFinished] = useState<boolean>(false);
  const [timerExerciseLabel, setTimerExerciseLabel] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (
      selectedRoutine !== CUSTOM_ROUTINE_KEY &&
      !routines.some((r) => r.title === selectedRoutine)
    ) {
      setSelectedRoutine(routines[0]?.title ?? CUSTOM_ROUTINE_KEY);
    }
  }, [routines, selectedRoutine]);

  useEffect(() => {
    if (customSelected.length === 0 && allExercises.length > 0) {
      setCustomSelected(allExercises.slice(0, 5).map((e) => e.title));
    }
  }, [allExercises, customSelected.length]);

  // Countdown tick
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setTimerRunning(false);
          setTimerFinished(true);
          if (soundEnabled) {
            playRestTimerBeep(audioCtxRef);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, soundEnabled]);

  const activeExerciseTitles = useMemo(() => {
    if (selectedRoutine === CUSTOM_ROUTINE_KEY) return customSelected;
    const found = routines.find((r) => r.title === selectedRoutine);
    return found?.exerciseTitles ?? [];
  }, [selectedRoutine, routines, customSelected]);

  const plan = useMemo(
    () =>
      buildTodayLiftPlan({
        hevyWorkouts: workouts,
        exerciseTitles: activeExerciseTitles,
        dailyLogs,
        illnessEpisodes,
        painInjuries,
        customExerciseMappings,
        todayKey,
      }),
    [
      workouts,
      activeExerciseTitles,
      dailyLogs,
      illnessEpisodes,
      painInjuries,
      customExerciseMappings,
      todayKey,
    ],
  );

  // Auto-seed plate calculator with first barbell/weighted target on initial load
  useEffect(() => {
    if (plateSourceLabel !== null) return;
    const firstWeighted = plan.items.find(
      (i) => i.canLoadPlates && i.todayWeightKg && i.todayWeightKg >= 20,
    );
    if (firstWeighted?.todayWeightKg) {
      setPlateTargetKg(firstWeighted.todayWeightKg);
      setPlateSourceLabel(firstWeighted.exerciseTitle);
    }
  }, [plan.items, plateSourceLabel]);

  const activeInjuries = useMemo(
    () => getActiveAndImprovingInjuries(painInjuries),
    [painInjuries],
  );

  const plateCalc = useMemo(
    () => calculateBarbellPlates({ targetWeightKg: plateTargetKg, barWeightKg }),
    [plateTargetKg, barWeightKg],
  );

  const filteredCustomExercises = useMemo(() => {
    const q = exerciseSearch.trim().toLowerCase();
    if (!q) return allExercises;
    return allExercises.filter((e) => e.title.toLowerCase().includes(q));
  }, [allExercises, exerciseSearch]);

  const unlockAudioContext = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume();
      }
    } catch {
      // ignore
    }
  }, []);

  function startRestTimer(seconds: number, label?: string | null) {
    unlockAudioContext();
    setTimerDurationSec(seconds);
    setTimerRemainingSec(seconds);
    setTimerFinished(false);
    setTimerRunning(true);
    if (label !== undefined) setTimerExerciseLabel(label);
  }

  function adjustTimerSeconds(delta: number) {
    setTimerFinished(false);
    setTimerRemainingSec((prev) => {
      const next = Math.max(10, Math.min(600, prev + delta));
      if (!timerRunning) setTimerDurationSec(next);
      return next;
    });
  }

  function loadWeightIntoPlateCalculator(weightKg: number, exerciseTitle: string) {
    setPlateTargetKg(weightKg);
    setPlateSourceLabel(exerciseTitle);
  }

  async function handleCopyPlan() {
    if (plan.items.length === 0) return;
    const label =
      selectedRoutine === CUSTOM_ROUTINE_KEY
        ? 'Избрани упражнения'
        : selectedRoutine;
    const text = formatTodayLiftPlanClipboard(label, plan, swappedMap);
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  }

  const readinessAccent =
    plan.readiness.tier === 'rest_illness'
      ? 'border-rose-500/40 bg-rose-950/20'
      : plan.readiness.tier === 'conservative'
        ? 'border-amber-500/40 bg-amber-950/15'
        : plan.readiness.tier === 'peak'
          ? 'border-emerald-500/35 bg-emerald-950/15'
          : 'border-white/10 bg-[#0F141F]';

  const readinessLabelClass =
    plan.readiness.tier === 'rest_illness'
      ? 'text-rose-400'
      : plan.readiness.tier === 'conservative'
        ? 'text-amber-300'
        : plan.readiness.tier === 'peak'
          ? 'text-emerald-400'
          : 'text-sky-300';

  const timerProgressPct =
    timerDurationSec > 0
      ? Math.max(0, Math.min(100, (timerRemainingSec / timerDurationSec) * 100))
      : 0;

  return (
    <div
      data-testid="hevy-today-lift-tab"
      data-module-id="hevy-today-lift"
      className="mt-6 space-y-6"
    >
      {/* Горен ред: Готовност (HRV/Сън/Vitals) + Активни болки (Анти-травма) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Readiness & Vitals Card */}
        <div
          data-testid="today-lift-readiness-card"
          className={`rounded-2xl border p-5 lg:col-span-7 ${readinessAccent}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <HeartPulse className={`h-4 w-4 ${readinessLabelClass}`} aria-hidden="true" />
              <span className={readinessLabelClass}>{plan.readiness.tierLabelBg}</span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-slate-400 font-normal">
                HRV, Сън &amp; Vitals синхронизация
              </span>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-300">
              Коеф. тежест: {Math.round(plan.readiness.weightMultiplier * 100)}% · макс. RPE{' '}
              {plan.readiness.rpeCap}
            </span>
          </div>

          <h2 className="mt-2 font-display text-base font-bold text-white sm:text-lg">
            {plan.readiness.headlineBg}
          </h2>
          <p className="mt-1 text-xs text-slate-300">{plan.readiness.actionNoteBg}</p>

          {/* Compact numeric vitals row */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/8 pt-3 font-mono text-xs tabular-nums text-slate-300">
            <span>
              <span className="text-slate-500 font-sans">HRV: </span>
              {plan.readiness.vitalsSummary.latestHrv !== null
                ? `${plan.readiness.vitalsSummary.latestHrv} ms`
                : '—'}
              {plan.readiness.vitalsSummary.hrvBaseline14d !== null
                ? ` (база ${plan.readiness.vitalsSummary.hrvBaseline14d})`
                : ''}
            </span>
            <span>
              <span className="text-slate-500 font-sans">Сън: </span>
              {plan.readiness.vitalsSummary.latestSleepHours !== null
                ? `${plan.readiness.vitalsSummary.latestSleepHours.toFixed(1)} ч`
                : '—'}
            </span>
            <span>
              <span className="text-slate-500 font-sans">RHR: </span>
              {plan.readiness.vitalsSummary.latestRhr !== null
                ? `${plan.readiness.vitalsSummary.latestRhr} bpm`
                : '—'}
            </span>
            {plan.readiness.vitalsSummary.activeIllnessTitle && (
              <span className="text-rose-300 font-sans font-medium">
                Епизод: {plan.readiness.vitalsSummary.activeIllnessTitle}
              </span>
            )}
          </div>
        </div>

        {/* Anti-Injury Guard Summary Card */}
        <div
          data-testid="today-lift-injury-card"
          className={`rounded-2xl border p-5 lg:col-span-5 flex flex-col justify-between ${
            activeInjuries.length > 0
              ? 'border-amber-500/40 bg-amber-950/15'
              : 'border-white/10 bg-[#0F141F]'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                {activeInjuries.length > 0 ? (
                  <ShieldAlert className="h-4 w-4 text-amber-300" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                )}
                <span
                  className={
                    activeInjuries.length > 0 ? 'text-amber-300' : 'text-emerald-400'
                  }
                >
                  Анти-травма филтър
                </span>
              </div>
              {onUpdatePainInjuries && (
                <button
                  type="button"
                  data-testid="today-lift-toggle-pain-diary-btn"
                  onClick={() => setShowInlinePainDiary((prev) => !prev)}
                  className="h-7 rounded-md border border-white/15 bg-[#141B27] px-2.5 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white cursor-pointer"
                >
                  {showInlinePainDiary
                    ? 'Скрий дневника'
                    : activeInjuries.length > 0
                      ? 'Редактирай болки'
                      : '+ Запиши болка'}
                </button>
              )}
            </div>

            {activeInjuries.length === 0 ? (
              <p className="mt-2 text-xs text-slate-300">
                Няма активни болки или схващания. Всички упражнения са отключени за нормална прогресия.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-1.5 text-xs">
                {activeInjuries.slice(0, 3).map((entry) => {
                  const sev = getEffectivePainSeverity(entry);
                  return (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0F141F]/70 px-2.5 py-1.5"
                    >
                      <span className="truncate text-slate-200">
                        <strong className="text-white">
                          {PAIN_ZONE_META[entry.zone].shortBg}
                        </strong>{' '}
                        ({PAIN_SIDE_LABELS[entry.side].toLowerCase()})
                        {entry.triggerExercises.length > 0
                          ? ` · ${entry.triggerExercises[0]}`
                          : ''}
                      </span>
                      <span
                        className={`shrink-0 font-mono font-bold tabular-nums ${
                          sev >= 7 ? 'text-rose-400' : 'text-amber-300'
                        }`}
                      >
                        {sev}/10
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {activeInjuries.length > 0 && (
            <div className="mt-3 border-t border-white/8 pt-2.5 text-[11px] text-slate-400 font-mono tabular-nums">
              Засегнати в плана: {plan.blockedCount} за замяна · {plan.cautionCount} с внимание ·{' '}
              {plan.safeCount} чисти
            </div>
          )}
        </div>
      </div>

      {/* Inline Quick Pain Diary Drawer */}
      {showInlinePainDiary && onUpdatePainInjuries && (
        <div className="rounded-2xl border border-white/15 bg-[#0F141F] p-5">
          <PainInjuryDiarySection
            painInjuries={painInjuries}
            hevyWorkouts={workouts}
            todayKey={todayKey}
            onUpdatePainInjuries={onUpdatePainInjuries}
          />
        </div>
      )}

      {/* Основна 2-колонна зона: Авто-прогресия (ляво) + Дискове & Таймер (дясно) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:items-start">
        {/* ЛЯВА КОЛОНА: Селектор + Днешни упражнения */}
        <div className="space-y-4 xl:col-span-7">
          {/* Routine Selector & Copy */}
          <div className="rounded-2xl border border-white/10 bg-[#0F141F] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <label
                  htmlFor="today-lift-routine-select"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Коя тренировка / рутина правиш днес?
                </label>
                <select
                  id="today-lift-routine-select"
                  data-testid="today-lift-routine-select"
                  value={selectedRoutine}
                  onChange={(e) => {
                    setSelectedRoutine(e.target.value);
                    setSwappedMap({});
                  }}
                  disabled={workouts.length === 0}
                  className="h-10 w-full rounded-lg border border-white/15 bg-[#141B27] px-3 text-sm text-white focus:border-[var(--accent)] disabled:opacity-50"
                >
                  {routines.map((r) => (
                    <option key={r.title} value={r.title}>
                      {r.title} ({r.exerciseTitles.length} упр. · посл.{' '}
                      {r.lastDate ? formatBgDate(r.lastDate) : ''})
                    </option>
                  ))}
                  <option value={CUSTOM_ROUTINE_KEY}>
                    Избери отделни упражнения ({customSelected.length})
                  </option>
                </select>
              </div>

              <button
                type="button"
                data-testid="today-lift-copy-btn"
                disabled={plan.items.length === 0}
                onClick={() => void handleCopyPlan()}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Копирано!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>Копирай плана</span>
                  </>
                )}
              </button>
            </div>

            {selectedRoutine === CUSTOM_ROUTINE_KEY && workouts.length > 0 && (
              <div className="mt-4 border-t border-white/8 pt-4">
                <div className="relative max-w-sm">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={exerciseSearch}
                    onChange={(e) => setExerciseSearch(e.target.value)}
                    placeholder="Търси упражнение от Hevy…"
                    className="h-9 w-full rounded-lg border border-white/15 bg-[#141B27] pl-8 pr-3 text-xs text-white placeholder:text-slate-500"
                  />
                </div>
                <div className="mt-3 grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {filteredCustomExercises.map((ex) => {
                    const checked = customSelected.includes(ex.title);
                    return (
                      <label
                        key={ex.title}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                          checked
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                            : 'border-white/10 bg-[#141B27] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCustomSelected((prev) =>
                                prev.includes(ex.title)
                                  ? prev.filter((t) => t !== ex.title)
                                  : [...prev, ex.title],
                              )
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span className="truncate">{ex.title}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                          {ex.workoutCount} тр.
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Exercise Progression List */}
          {workouts.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0F141F] p-8 text-center">
              <Activity className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
              <h3 className="mt-3 font-display text-base font-bold text-white">
                Импортирай Hevy тренировки за авто-прогресия
              </h3>
              <p className="mt-1.5 text-xs text-slate-400 max-w-md mx-auto">
                След импорт на Hevy CSV, тук ще виждаш точните тежести и повторения за днес, автоматично адаптирани спрямо HRV, съня и дневника на болките. Калкулаторът за дискове и таймерът вдясно работят веднага!
              </p>
            </div>
          ) : plan.items.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0F141F] p-6 text-center text-xs text-slate-400">
              Избери рутина или поне едно упражнение със записани серии.
            </div>
          ) : (
            <div data-testid="today-lift-exercises-list" className="space-y-3">
              {plan.items.map((item) => {
                const swappedTo = swappedMap[item.exerciseTitle];
                const isBlocked = item.actionMode === 'injury_blocked' && !swappedTo;
                const isCaution = item.actionMode === 'injury_caution' && !swappedTo;
                const isConservative = item.actionMode === 'hold_conservative' && !swappedTo;

                const cardBorder = swappedTo
                  ? 'border-sky-500/35 bg-[#0F141F]'
                  : isBlocked
                    ? 'border-rose-500/45 bg-rose-950/15'
                    : isCaution || isConservative
                      ? 'border-amber-500/35 bg-[#0F141F]'
                      : 'border-white/10 bg-[#0F141F]';

                const badgeColor = swappedTo
                  ? 'text-sky-300'
                  : isBlocked
                    ? 'text-rose-400'
                    : isCaution || isConservative
                      ? 'text-amber-300'
                      : item.actionMode === 'progress_weight'
                        ? 'text-emerald-400'
                        : 'text-sky-300';

                return (
                  <article
                    key={item.exerciseTitle}
                    data-testid={`today-lift-item-${item.exerciseTitle}`}
                    className={`rounded-2xl border p-4 sm:p-5 ${cardBorder}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-bold text-white">
                            {swappedTo ? swappedTo : item.exerciseTitle}
                          </h3>
                          {swappedTo && (
                            <span className="text-[11px] text-slate-400 line-through">
                              {item.exerciseTitle}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          Последно: {formatBgDate(item.baseTarget.lastDate)} ·{' '}
                          {item.baseTarget.lastWorkoutTitle}
                        </div>
                      </div>

                      <span className={`text-xs font-semibold shrink-0 ${badgeColor}`}>
                        {swappedTo ? 'Щадяща замяна активна' : item.actionBadgeBg}
                      </span>
                    </div>

                    {/* Last vs Today Target Box */}
                    <div className="mt-3 rounded-xl border border-white/8 bg-[#141B27] p-3.5 space-y-1.5">
                      <div className="font-mono text-xs tabular-nums text-slate-400">
                        {item.baseTarget.lastLine}
                      </div>
                      <div
                        data-testid={`today-lift-target-line-${item.exerciseTitle}`}
                        className={`font-mono text-sm font-bold tabular-nums ${
                          isBlocked ? 'text-rose-300' : 'text-white'
                        }`}
                      >
                        {swappedTo
                          ? `→ Днес (замяна): 3×10–12 контролирано · макс. RPE 7`
                          : `→ ${item.todayLineBg}`}
                      </div>
                    </div>

                    {/* Rationale / Injury Reason */}
                    <p className="mt-2.5 text-xs text-slate-300 flex items-start gap-1.5">
                      {(isBlocked || isCaution) && (
                        <AlertTriangle
                          className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${
                            isBlocked ? 'text-rose-400' : 'text-amber-300'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span>{item.rationaleBg}</span>
                    </p>

                    {/* Rehab / Warmup Note if injury matched */}
                    {item.injuryEval.warmupNotes.length > 0 && (
                      <div className="mt-2 rounded-lg border border-amber-500/20 bg-amber-950/15 px-3 py-2 text-[11px] text-amber-100">
                        <strong className="text-amber-300">Загрявка / Рехаб: </strong>
                        {item.injuryEval.warmupNotes[0]}
                      </div>
                    )}

                    {/* Safe Alternative Swap Buttons */}
                    {item.injuryEval.safeAlternatives.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {swappedTo ? (
                          <button
                            type="button"
                            onClick={() =>
                              setSwappedMap((prev) => {
                                const next = { ...prev };
                                delete next[item.exerciseTitle];
                                return next;
                              })
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/15 bg-[#141B27] px-2.5 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            <span>Върни оригиналното упражнение</span>
                          </button>
                        ) : (
                          <>
                            <span className="text-[11px] text-slate-400 flex items-center gap-1">
                              <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                              Замени днес:
                            </span>
                            {item.injuryEval.safeAlternatives.slice(0, 3).map((alt) => (
                              <button
                                key={alt}
                                type="button"
                                data-testid={`swap-alt-${item.exerciseTitle}-${alt}`}
                                onClick={() =>
                                  setSwappedMap((prev) => ({
                                    ...prev,
                                    [item.exerciseTitle]: alt,
                                  }))
                                }
                                className="h-7 rounded-md border border-sky-500/35 bg-sky-950/25 px-2.5 text-[11px] font-medium text-sky-200 hover:border-sky-400 hover:text-white cursor-pointer"
                              >
                                {alt}
                              </button>
                            ))}
                          </>
                        )}
                      </div>
                    )}

                    {/* Bottom Action Bar: Plates + Rest Timer + Technique */}
                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.canLoadPlates && item.todayWeightKg && !swappedTo && (
                          <button
                            type="button"
                            data-testid={`load-plates-btn-${item.exerciseTitle}`}
                            onClick={() =>
                              loadWeightIntoPlateCalculator(
                                item.todayWeightKg!,
                                item.exerciseTitle,
                              )
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs font-medium text-slate-200 hover:border-[var(--accent)] hover:text-white cursor-pointer"
                          >
                            <Disc className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                            <span>
                              Дискове ({formatNumberBg(item.todayWeightKg)} kg)
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          data-testid={`start-rest-btn-${item.exerciseTitle}`}
                          onClick={() =>
                            startRestTimer(
                              item.recommendedRestSeconds,
                              swappedTo ?? item.exerciseTitle,
                            )
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs font-medium text-slate-200 hover:border-emerald-400/60 hover:text-white cursor-pointer"
                        >
                          <Timer className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          <span>Почивка {item.recommendedRestSeconds}с</span>
                        </button>
                      </div>

                      {onOpenTechnique && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenTechnique(swappedTo ?? item.exerciseTitle)
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#141B27] px-2.5 text-xs text-slate-400 hover:border-white/25 hover:text-white cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Техника</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* ДЯСНА КОЛОНА: Калкулатор за дискове + Таймер за почивка */}
        <div className="space-y-5 xl:col-span-5 xl:sticky xl:top-20">
          {/* 1. КАЛКУЛАТОР ЗА ДИСКОВЕ */}
          <section
            data-testid="barbell-plate-calculator"
            aria-label="Калкулатор за дискове"
            className="rounded-2xl border border-white/10 bg-[#0F141F] p-5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/8 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Disc className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Калкулатор за дискове</span>
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {plateSourceLabel
                    ? `Заредено от: ${plateSourceLabel}`
                    : 'Избери целево тегло или кликни „Дискове“ от упражнение'}
                </p>
              </div>
              <span
                data-testid="plate-achieved-total"
                className="font-mono text-lg font-bold tabular-nums text-white"
              >
                {formatNumberBg(plateCalc.achievedWeightKg)} kg
              </span>
            </div>

            {/* Target weight + Bar weight controls */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="plate-target-weight-input"
                  className="mb-1 block text-[11px] font-medium text-slate-300"
                >
                  Целева тежест (kg)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Намали с 2.5 кг"
                    onClick={() => {
                      setPlateSourceLabel(null);
                      setPlateTargetKg((prev) => Math.max(0, Math.round((prev - 2.5) * 100) / 100));
                    }}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#141B27] text-slate-200 hover:border-white/30 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <input
                    id="plate-target-weight-input"
                    data-testid="plate-target-weight-input"
                    type="number"
                    min={0}
                    max={450}
                    step={1.25}
                    value={plateTargetKg}
                    onChange={(e) => {
                      setPlateSourceLabel(null);
                      setPlateTargetKg(Math.max(0, Number(e.target.value) || 0));
                    }}
                    className="h-9 w-full rounded-lg border border-white/15 bg-[#141B27] px-2.5 text-center font-mono text-sm font-bold tabular-nums text-white focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    aria-label="Увеличи с 2.5 кг"
                    onClick={() => {
                      setPlateSourceLabel(null);
                      setPlateTargetKg((prev) => Math.min(450, Math.round((prev + 2.5) * 100) / 100));
                    }}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#141B27] text-slate-200 hover:border-white/30 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="plate-bar-weight-select"
                  className="mb-1 block text-[11px] font-medium text-slate-300"
                >
                  Тегло на лоста
                </label>
                <select
                  id="plate-bar-weight-select"
                  data-testid="plate-bar-weight-select"
                  value={barWeightKg}
                  onChange={(e) => setBarWeightKg(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-white/15 bg-[#141B27] px-2.5 text-xs text-white focus:border-[var(--accent)]"
                >
                  {BAR_WEIGHT_PRESETS_KG.map((preset) => (
                    <option key={preset.weightKg} value={preset.weightKg}>
                      {preset.labelBg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Visual SVG Barbell Diagram */}
            <div className="mt-4 rounded-xl border border-white/8 bg-[#121826] p-3">
              <svg
                viewBox="0 0 360 96"
                role="img"
                aria-label={`Визуализация на щанга с ${plateCalc.summaryBg}`}
                className="w-full h-24"
              >
                {/* Barbell shaft */}
                <rect x="18" y="44" width="324" height="8" rx="3" fill="#64748b" />
                {/* Left & Right inner collars */}
                <rect x="96" y="38" width="8" height="20" rx="2" fill="#94a3b8" />
                <rect x="256" y="38" width="8" height="20" rx="2" fill="#94a3b8" />

                {/* Center bar weight label */}
                <text
                  x="180"
                  y="34"
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="10"
                  className="font-mono"
                >
                  Лост {barWeightKg} kg
                </text>

                {/* Plates on LEFT sleeve (extending left from x=94) */}
                {(() => {
                  let cursorX = 94;
                  return plateCalc.perSideFlat.slice(0, 7).map((plate, idx) => {
                    const h = Math.round((plate.heightPct / 100) * 72);
                    const y = 48 - h / 2;
                    const w = Math.max(8, Math.min(13, plate.widthPx));
                    cursorX -= w + 2;
                    return (
                      <rect
                        key={`L-${idx}`}
                        x={cursorX}
                        y={y}
                        width={w}
                        height={h}
                        rx="2"
                        fill={plate.colorHex}
                        stroke="#0F141F"
                        strokeWidth="1"
                      />
                    );
                  });
                })()}

                {/* Plates on RIGHT sleeve (extending right from x=266) */}
                {(() => {
                  let cursorX = 266;
                  return plateCalc.perSideFlat.slice(0, 7).map((plate, idx) => {
                    const h = Math.round((plate.heightPct / 100) * 72);
                    const y = 48 - h / 2;
                    const w = Math.max(8, Math.min(13, plate.widthPx));
                    const x = cursorX;
                    cursorX += w + 2;
                    return (
                      <rect
                        key={`R-${idx}`}
                        x={x}
                        y={y}
                        width={w}
                        height={h}
                        rx="2"
                        fill={plate.colorHex}
                        stroke="#0F141F"
                        strokeWidth="1"
                      />
                    );
                  });
                })()}
              </svg>

              <div
                data-testid="plate-breakdown-summary"
                className="mt-1 text-center font-mono text-xs font-semibold tabular-nums text-slate-200"
              >
                {plateCalc.summaryBg}
              </div>

              {plateCalc.perSideCounts.length > 0 && (
                <div className="mt-2.5 flex flex-wrap justify-center gap-2">
                  {plateCalc.perSideCounts.map((item) => (
                    <span
                      key={item.weightKg}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0F141F] px-2.5 py-1 font-mono text-xs tabular-nums text-slate-100"
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-xs"
                        style={{ backgroundColor: item.colorHex }}
                        aria-hidden="true"
                      />
                      <span>
                        {item.count}× {item.weightKg} kg
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {plateCalc.noteBg && (
                <p className="mt-2 text-center text-[11px] text-amber-300">
                  {plateCalc.noteBg}
                </p>
              )}
            </div>
          </section>

          {/* 2. ТАЙМЕР ЗА ПОЧИВКА (AudioContext) */}
          <section
            data-testid="rest-timer-widget"
            aria-label="Таймер за почивка между серии"
            className={`rounded-2xl border p-5 transition-colors ${
              timerFinished
                ? 'border-emerald-400/60 bg-emerald-950/25'
                : 'border-white/10 bg-[#0F141F]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/8 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Timer className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Таймер за почивка</span>
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {timerExerciseLabel
                    ? `За: ${timerExerciseLabel}`
                    : 'Кратък звуков сигнал при 00:00 (вграден AudioContext)'}
                </p>
              </div>

              <button
                type="button"
                data-testid="rest-timer-sound-toggle"
                onClick={() => {
                  unlockAudioContext();
                  setSoundEnabled((prev) => !prev);
                }}
                aria-label={soundEnabled ? 'Изключи звука' : 'Включи звука'}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-2.5 text-[11px] text-slate-200 hover:border-white/30 cursor-pointer"
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Звук</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    <span>Без звук</span>
                  </>
                )}
              </button>
            </div>

            {/* Large Countdown Display */}
            <div className="mt-4 text-center">
              <div
                data-testid="rest-timer-display"
                className={`font-mono text-4xl font-extrabold tracking-tight tabular-nums ${
                  timerFinished
                    ? 'text-emerald-400'
                    : timerRunning
                      ? 'text-white'
                      : 'text-slate-200'
                }`}
              >
                {formatTimerMmSs(timerRemainingSec)}
              </div>
              {timerFinished && (
                <div
                  data-testid="rest-timer-done-msg"
                  className="mt-1 text-xs font-semibold text-emerald-300"
                >
                  Почивката приключи — време за следващата серия!
                </div>
              )}

              {/* Progress bar */}
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full transition-all duration-300 ${
                    timerFinished ? 'bg-emerald-400' : 'bg-[var(--accent)]'
                  }`}
                  style={{ width: `${timerProgressPct}%` }}
                />
              </div>
            </div>

            {/* Presets */}
            <div className="mt-4 grid grid-cols-4 gap-1.5">
              {REST_PRESETS_SEC.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  data-testid={`rest-preset-${sec}`}
                  onClick={() => startRestTimer(sec)}
                  className={`h-8 rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                    timerDurationSec === sec && timerRunning
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                      : 'border-white/12 bg-[#141B27] text-slate-300 hover:border-white/30 hover:text-white'
                  }`}
                >
                  {sec}с
                </button>
              ))}
            </div>

            {/* Main Controls */}
            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => adjustTimerSeconds(-15)}
                className="h-9 rounded-lg border border-white/12 bg-[#141B27] px-3 font-mono text-xs text-slate-300 hover:border-white/30 hover:text-white cursor-pointer"
              >
                −15с
              </button>

              <button
                type="button"
                data-testid="rest-timer-start-pause-btn"
                onClick={() => {
                  unlockAudioContext();
                  if (timerRemainingSec === 0) {
                    setTimerRemainingSec(timerDurationSec);
                    setTimerFinished(false);
                    setTimerRunning(true);
                  } else {
                    setTimerRunning((prev) => !prev);
                  }
                }}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 cursor-pointer"
              >
                {timerRunning ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Пауза</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{timerRemainingSec === 0 ? 'Старт отново' : 'Старт'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => adjustTimerSeconds(15)}
                className="h-9 rounded-lg border border-white/12 bg-[#141B27] px-3 font-mono text-xs text-slate-300 hover:border-white/30 hover:text-white cursor-pointer"
              >
                +15с
              </button>

              <button
                type="button"
                data-testid="rest-timer-reset-btn"
                aria-label="Нулирай таймера"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerFinished(false);
                  setTimerRemainingSec(timerDurationSec);
                }}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-[#141B27] text-slate-300 hover:border-white/30 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
