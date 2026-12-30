import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Droplets,
  Flame,
  Info,
  Pencil,
  Scale,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  BiaMeasurementCondition,
  DailyBiometricLog,
  DayLog,
} from '../types/fitness';
import {
  BIA_CONDITION_OPTIONS,
  computeBiaTrends,
  extractBiaHistory,
  type BiaMeasurementDraftInput,
  type BiaTrendPoint,
} from '../utils/biaAnalytics';
import { formatBgNumericDate } from '../utils/fitnessMath';
import type { MuscleAndHealthReport } from '../utils/muscleAndHealthEngine';

interface BiaBodyCompositionPanelProps {
  dailyLogs: DailyBiometricLog[];
  legacyLogs?: Record<string, DayLog>;
  todayKey: string;
  profileWeightKg?: number;
  muscleReport: MuscleAndHealthReport;
  onSaveBiaMeasurement: (draft: BiaMeasurementDraftInput) => Promise<void> | void;
  onDeleteBiaMeasurement: (date: string) => Promise<void> | void;
}

type ChartDisplayMode = 'smoothed' | 'raw';

function parseOptionalNumber(raw: string, min: number, max: number): number | undefined {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return n;
}

function formatSigned(val: number | null, decimals: number, suffix: string): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)}${suffix}`;
}

export function BiaBodyCompositionPanel({
  dailyLogs,
  legacyLogs,
  todayKey,
  profileWeightKg,
  muscleReport,
  onSaveBiaMeasurement,
  onDeleteBiaMeasurement,
}: BiaBodyCompositionPanelProps) {
  const biaHistory = useMemo(
    () => extractBiaHistory({ dailyLogs, logs: legacyLogs }),
    [dailyLogs, legacyLogs],
  );
  const trends = useMemo(() => computeBiaTrends(biaHistory), [biaHistory]);

  const [chartMode, setChartMode] = useState<ChartDisplayMode>('smoothed');
  const [selectedPointDate, setSelectedPointDate] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState<boolean>(biaHistory.length === 0);
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [confirmDeleteDate, setConfirmDeleteDate] = useState<string | null>(null);

  // Form fields
  const [dateStr, setDateStr] = useState<string>(todayKey);
  const [weightStr, setWeightStr] = useState<string>('');
  const [muscleKgStr, setMuscleKgStr] = useState<string>('');
  const [bodyFatPctStr, setBodyFatPctStr] = useState<string>('');
  const [waterStr, setWaterStr] = useState<string>('');
  const [waterUnit, setWaterUnit] = useState<'kg' | 'pct'>('kg');
  const [bmrStr, setBmrStr] = useState<string>('');
  const [measuredAt, setMeasuredAt] = useState<BiaMeasurementCondition>('Сутрин на гладно');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const lookupWeightForDate = (targetDate: string): number | undefined => {
    const dl = dailyLogs.find((d) => d.date === targetDate);
    if (typeof dl?.weightKg === 'number' && Number.isFinite(dl.weightKg)) {
      return dl.weightKg;
    }
    const leg = legacyLogs?.[targetDate];
    if (typeof leg?.weightKg === 'number' && Number.isFinite(leg.weightKg)) {
      return leg.weightKg;
    }
    const latestWithWeight = [...dailyLogs]
      .filter((d) => typeof d.weightKg === 'number' && Number.isFinite(d.weightKg))
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    return latestWithWeight?.weightKg ?? profileWeightKg;
  };

  function openNewForm(initialDate = todayKey) {
    const existing = biaHistory.find((r) => r.date === initialDate);
    if (existing) {
      openEditForm(existing);
      return;
    }
    const w = lookupWeightForDate(initialDate);
    setEditingDate(null);
    setDateStr(initialDate);
    setWeightStr(w !== undefined ? String(w) : '');
    setMuscleKgStr('');
    setBodyFatPctStr('');
    setWaterStr('');
    setWaterUnit('kg');
    setBmrStr('');
    setMeasuredAt('Сутрин на гладно');
    setFormError(null);
    setSavedNotice(null);
    setFormOpen(true);
  }

  function openEditForm(rec: BiaTrendPoint | (typeof biaHistory)[number]) {
    setEditingDate(rec.date);
    setDateStr(rec.date);
    setWeightStr(rec.weightKg !== undefined ? String(rec.weightKg) : '');
    setMuscleKgStr(rec.skeletalMuscleKg !== undefined ? String(rec.skeletalMuscleKg) : '');
    setBodyFatPctStr(rec.bodyFatPercent !== undefined ? String(rec.bodyFatPercent) : '');
    if (rec.bodyWaterKg !== undefined) {
      setWaterUnit('kg');
      setWaterStr(String(rec.bodyWaterKg));
    } else if (rec.bodyWaterPercent !== undefined) {
      setWaterUnit('pct');
      setWaterStr(String(rec.bodyWaterPercent));
    } else {
      setWaterUnit('kg');
      setWaterStr('');
    }
    setBmrStr(rec.bmrKcal !== undefined ? String(rec.bmrKcal) : '');
    const cond = BIA_CONDITION_OPTIONS.includes(rec.biaMeasuredAt as BiaMeasurementCondition)
      ? (rec.biaMeasuredAt as BiaMeasurementCondition)
      : 'Сутрин на гладно';
    setMeasuredAt(cond);
    setFormError(null);
    setSavedNotice(null);
    setFormOpen(true);
  }

  function handleDateChange(nextDate: string) {
    setDateStr(nextDate);
    const existing = biaHistory.find((r) => r.date === nextDate);
    if (existing) {
      openEditForm(existing);
    } else if (!weightStr) {
      const w = lookupWeightForDate(nextDate);
      if (w !== undefined) setWeightStr(String(w));
    }
  }

  const parsedWeight = parseOptionalNumber(weightStr, 20, 400);
  const parsedMuscleKg = parseOptionalNumber(muscleKgStr, 5, 250);
  const parsedBodyFatPct = parseOptionalNumber(bodyFatPctStr, 2, 80);

  const autoMusclePct =
    parsedMuscleKg !== undefined && parsedWeight !== undefined && parsedWeight > 0
      ? Math.round((parsedMuscleKg / parsedWeight) * 1000) / 10
      : null;

  const autoFatMassKg =
    parsedBodyFatPct !== undefined && parsedWeight !== undefined && parsedWeight > 0
      ? Math.round(((parsedWeight * parsedBodyFatPct) / 100) * 100) / 100
      : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSavedNotice(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      setFormError('Избери валидна дата за измерването.');
      return;
    }

    const waterVal =
      waterUnit === 'kg'
        ? parseOptionalNumber(waterStr, 5, 150)
        : parseOptionalNumber(waterStr, 20, 85);
    const bmrVal = parseOptionalNumber(bmrStr, 600, 8000);

    if (
      parsedMuscleKg === undefined &&
      parsedBodyFatPct === undefined &&
      waterVal === undefined &&
      bmrVal === undefined
    ) {
      setFormError(
        'Въведи поне една BIA метрика (Скелетен мускул, Подкожни мазнини %, Вода или BMR).',
      );
      return;
    }

    const draft: BiaMeasurementDraftInput = {
      date: dateStr,
      weightKg: parsedWeight,
      skeletalMuscleKg: parsedMuscleKg,
      skeletalMusclePercent: autoMusclePct ?? undefined,
      bodyFatPercent: parsedBodyFatPct,
      fatMassKg: autoFatMassKg ?? undefined,
      bodyWaterKg: waterUnit === 'kg' ? waterVal : undefined,
      bodyWaterPercent: waterUnit === 'pct' ? waterVal : undefined,
      bmrKcal: bmrVal !== undefined ? Math.round(bmrVal) : undefined,
      biaMeasuredAt: measuredAt,
    };

    try {
      setSaving(true);
      await onSaveBiaMeasurement(draft);
      setSavedNotice(`BIA измерването за ${formatBgNumericDate(dateStr)} е записано.`);
      setEditingDate(null);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete(date: string) {
    setConfirmDeleteDate(null);
    await onDeleteBiaMeasurement(date);
    if (selectedPointDate === date) setSelectedPointDate(null);
  }

  const latest = trends.latest;
  const biaComparison = muscleReport.biaAnchorComparison ?? null;
  const newestFirstSeries = useMemo(
    () => [...trends.series].reverse(),
    [trends.series],
  );

  // Chart geometry (Dual Y-axis SVG: left = Skeletal Muscle kg, right = Body Fat %)
  const chartSeries = useMemo(
    () =>
      trends.series
        .filter(
          (p) =>
            p.skeletalMuscleKg !== undefined || p.bodyFatPercent !== undefined,
        )
        .slice(-24),
    [trends.series],
  );

  const activePoint = useMemo(() => {
    if (chartSeries.length === 0) return null;
    if (selectedPointDate) {
      const found = chartSeries.find((p) => p.date === selectedPointDate);
      if (found) return found;
    }
    return chartSeries[chartSeries.length - 1];
  }, [chartSeries, selectedPointDate]);

  const chartSvg = useMemo(() => {
    if (chartSeries.length < 2) return null;

    const width = 760;
    const height = 228;
    const padL = 48;
    const padR = 48;
    const padT = 18;
    const padB = 30;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;

    const getMuscleVal = (p: BiaTrendPoint): number | null =>
      chartMode === 'smoothed'
        ? (p.muscleRolling14dKg ?? p.muscleRolling7dKg ?? p.skeletalMuscleKg ?? null)
        : (p.skeletalMuscleKg ?? null);

    const getFatVal = (p: BiaTrendPoint): number | null =>
      chartMode === 'smoothed'
        ? (p.fatRolling14dPct ?? p.fatRolling7dPct ?? p.bodyFatPercent ?? null)
        : (p.bodyFatPercent ?? null);

    const muscleVals = chartSeries
      .flatMap((p) => [getMuscleVal(p), p.skeletalMuscleKg ?? null])
      .filter((v): v is number => v !== null);
    const fatVals = chartSeries
      .flatMap((p) => [getFatVal(p), p.bodyFatPercent ?? null])
      .filter((v): v is number => v !== null);

    const mMinRaw = muscleVals.length > 0 ? Math.min(...muscleVals) : 30;
    const mMaxRaw = muscleVals.length > 0 ? Math.max(...muscleVals) : 45;
    const mPad = Math.max(0.5, (mMaxRaw - mMinRaw) * 0.25);
    const mMin = mMinRaw - mPad;
    const mMax = mMaxRaw + mPad;

    const fMinRaw = fatVals.length > 0 ? Math.min(...fatVals) : 10;
    const fMaxRaw = fatVals.length > 0 ? Math.max(...fatVals) : 25;
    const fPad = Math.max(0.8, (fMaxRaw - fMinRaw) * 0.25);
    const fMin = Math.max(0, fMinRaw - fPad);
    const fMax = fMaxRaw + fPad;

    const xFor = (idx: number) =>
      padL + (idx / Math.max(1, chartSeries.length - 1)) * innerW;
    const yMuscle = (val: number) =>
      padT + innerH - ((val - mMin) / Math.max(0.01, mMax - mMin)) * innerH;
    const yFat = (val: number) =>
      padT + innerH - ((val - fMin) / Math.max(0.01, fMax - fMin)) * innerH;

    const buildPath = (pts: Array<{ x: number; y: number }>) =>
      pts
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(' ');

    const muscleLinePts: Array<{ x: number; y: number; date: string; val: number }> = [];
    const muscleRawPts: Array<{ x: number; y: number; date: string; val: number }> = [];
    const fatLinePts: Array<{ x: number; y: number; date: string; val: number }> = [];
    const fatRawPts: Array<{ x: number; y: number; date: string; val: number }> = [];

    chartSeries.forEach((p, idx) => {
      const x = xFor(idx);
      const mv = getMuscleVal(p);
      if (mv !== null) muscleLinePts.push({ x, y: yMuscle(mv), date: p.date, val: mv });
      if (p.skeletalMuscleKg !== undefined) {
        muscleRawPts.push({
          x,
          y: yMuscle(p.skeletalMuscleKg),
          date: p.date,
          val: p.skeletalMuscleKg,
        });
      }
      const fv = getFatVal(p);
      if (fv !== null) fatLinePts.push({ x, y: yFat(fv), date: p.date, val: fv });
      if (p.bodyFatPercent !== undefined) {
        fatRawPts.push({
          x,
          y: yFat(p.bodyFatPercent),
          date: p.date,
          val: p.bodyFatPercent,
        });
      }
    });

    const labelStep = Math.max(1, Math.ceil(chartSeries.length / 6));
    const xTicks = chartSeries
      .map((p, idx) => ({ idx, x: xFor(idx), label: p.shortDate, date: p.date }))
      .filter((_, idx) => idx === 0 || idx === chartSeries.length - 1 || idx % labelStep === 0);

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      innerH,
      hasMuscle: muscleVals.length > 0,
      hasFat: fatVals.length > 0,
      mMin,
      mMax,
      mMid: (mMin + mMax) / 2,
      fMin,
      fMax,
      fMid: (fMin + fMax) / 2,
      musclePath: buildPath(muscleLinePts),
      fatPath: buildPath(fatLinePts),
      muscleLinePts,
      muscleRawPts,
      fatLinePts,
      fatRawPts,
      xTicks,
      xFor,
    };
  }, [chartSeries, chartMode]);

  return (
    <section
      data-module-id="bia-body-composition"
      data-testid="bia-body-composition-panel"
      className="mt-6 rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-white">
            ⌚ BIA Телесен състав (Часовник)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Скелетен мускул, подкожни мазнини %, телесна вода и BMR от BIA сензора — с 14-дневен изгладен тренд и връзка към био-реалистичния модел.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {trends.totalMeasurements > 0 && (
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {trends.totalMeasurements}{' '}
              {trends.totalMeasurements === 1 ? 'измерване' : 'измервания'}
            </span>
          )}
          <button
            type="button"
            data-testid="bia-open-new-form-btn"
            onClick={() => (formOpen && !editingDate ? setFormOpen(false) : openNewForm(todayKey))}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap"
          >
            <span>➕ Ново BIA измерване</span>
          </button>
        </div>
      </div>

      {/* Saved feedback */}
      {savedNotice && (
        <div
          role="status"
          data-testid="bia-saved-notice"
          className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-200"
        >
          <span>{savedNotice}</span>
          <button
            type="button"
            onClick={() => setSavedNotice(null)}
            aria-label="Затвори известието"
            className="text-emerald-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Water noise reliability warning */}
      {trends.waterNoise.hasWarning && trends.waterNoise.messageBg && (
        <div
          data-testid="bia-water-noise-warning"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-100"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 text-amber-400 shrink-0"
            aria-hidden="true"
          />
          <div className="leading-relaxed">
            <span className="font-semibold text-amber-200">
              Индикатор за надеждност (Воден шум):
            </span>{' '}
            {trends.waterNoise.messageBg}
          </div>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Skeletal Muscle */}
        <div
          data-testid="bia-kpi-muscle"
          className="rounded-xl border border-white/10 bg-[#131A27] p-4"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Скелетен мускул
            </span>
            {latest && (
              <span className="font-mono text-[10px] text-slate-500">
                {latest.shortDate}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold tabular-nums text-white">
              {latest?.skeletalMuscleKg !== undefined
                ? `${latest.skeletalMuscleKg.toFixed(1)} кг`
                : '—'}
            </span>
            {latest?.skeletalMusclePercent !== undefined && (
              <span className="font-mono text-xs font-semibold tabular-nums text-cyan-300">
                {latest.skeletalMusclePercent.toFixed(1)}%
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-slate-400">
            {trends.smoothed14d.changeMuscle14dKg !== null ? (
              <>
                {trends.smoothed14d.changeMuscle14dKg >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                )}
                <span
                  className={
                    trends.smoothed14d.changeMuscle14dKg >= 0
                      ? 'text-emerald-300 font-semibold'
                      : 'text-rose-300 font-semibold'
                  }
                >
                  {formatSigned(trends.smoothed14d.changeMuscle14dKg, 2, ' кг')}
                </span>
                <span className="text-slate-500">14д тренд</span>
              </>
            ) : (
              <span>
                {trends.smoothed14d.latestMuscleKg !== null
                  ? `14д ср.: ${trends.smoothed14d.latestMuscleKg.toFixed(1)} кг`
                  : 'Запиши от часовника'}
              </span>
            )}
          </div>
        </div>

        {/* KPI 2: Body Fat */}
        <div
          data-testid="bia-kpi-fat"
          className="rounded-xl border border-white/10 bg-[#131A27] p-4"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span className="flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Подкожни мазнини
            </span>
            {latest && (
              <span className="font-mono text-[10px] text-slate-500">
                {latest.shortDate}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold tabular-nums text-white">
              {latest?.bodyFatPercent !== undefined
                ? `${latest.bodyFatPercent.toFixed(1)}%`
                : '—'}
            </span>
            {latest?.fatMassKg !== undefined && (
              <span className="font-mono text-xs font-semibold tabular-nums text-amber-300">
                {latest.fatMassKg.toFixed(1)} кг
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-slate-400">
            {trends.smoothed14d.changeFat14dPct !== null ? (
              <>
                {trends.smoothed14d.changeFat14dPct <= 0 ? (
                  <TrendingDown className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                )}
                <span
                  className={
                    trends.smoothed14d.changeFat14dPct <= 0
                      ? 'text-emerald-300 font-semibold'
                      : 'text-amber-300 font-semibold'
                  }
                >
                  {formatSigned(trends.smoothed14d.changeFat14dPct, 1, '%')}
                </span>
                <span className="text-slate-500">14д тренд</span>
              </>
            ) : (
              <span>
                {trends.smoothed14d.latestFatPct !== null
                  ? `14д ср.: ${trends.smoothed14d.latestFatPct.toFixed(1)}%`
                  : 'Авто кг от теглото'}
              </span>
            )}
          </div>
        </div>

        {/* KPI 3: Body Water & BMR */}
        <div
          data-testid="bia-kpi-water-bmr"
          className="rounded-xl border border-white/10 bg-[#131A27] p-4"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Droplets className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span>Телесна вода &amp; BMR</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold tabular-nums text-white">
              {latest?.bodyWaterKg !== undefined
                ? `${latest.bodyWaterKg.toFixed(1)} кг`
                : latest?.bodyWaterPercent !== undefined
                  ? `${latest.bodyWaterPercent.toFixed(1)}%`
                  : '—'}
            </span>
            {latest?.bodyWaterKg !== undefined &&
              latest?.bodyWaterPercent !== undefined && (
                <span className="font-mono text-xs tabular-nums text-sky-300">
                  ({latest.bodyWaterPercent.toFixed(1)}%)
                </span>
              )}
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-400">
            {latest?.bmrKcal !== undefined
              ? `BMR: ${latest.bmrKcal} kcal/ден`
              : 'BMR: не е въведен'}
          </div>
        </div>

        {/* KPI 4: Form Status & Bio-Model Comparison */}
        <div
          data-testid="bia-kpi-recomp"
          className="rounded-xl border border-white/10 bg-[#131A27] p-4"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Scale className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Статус на формата</span>
          </div>
          <div className="mt-1.5 text-sm font-bold leading-snug text-white">
            {trends.recomposition.badgeLabelBg}
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-slate-400">
            {biaComparison
              ? `Модел: ${biaComparison.bioProjectedCurrentMuscleKg.toFixed(2)} кг (${biaComparison.bioModelDeltaSinceLatestBiaGrams >= 0 ? '+' : ''}${Math.round(biaComparison.bioModelDeltaSinceLatestBiaGrams)} г след BIA)`
              : trends.recomposition.detailBg}
          </div>
        </div>
      </div>

      {/* Bio-Model vs Real BIA Comparison Detail Banner */}
      {biaComparison && (
        <div
          data-testid="bia-panel-model-comparison"
          className="mt-4 rounded-xl border border-cyan-500/20 bg-[#121B29] px-4 py-3 text-xs"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-semibold text-cyan-300">
              Сравнение: Био-модел vs. Реален BIA от часовника
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              Котва: {formatBgNumericDate(biaComparison.latestBiaDate)}
            </span>
          </div>
          <p className="mt-1 text-slate-200">{biaComparison.summaryBg}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {biaComparison.validationNoteBg}
          </p>
        </div>
      )}

      {/* Quick Form: Add / Edit BIA Measurement */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          data-testid="bia-new-entry-form"
          className="mt-5 rounded-xl border border-cyan-500/30 bg-[#131A27] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              {editingDate
                ? `Редакция на BIA измерване (${formatBgNumericDate(editingDate)})`
                : 'Ново BIA измерване от часовника'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingDate(null);
                setFormError(null);
              }}
              aria-label="Затвори формата за BIA"
              className="rounded-lg p-1 text-slate-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {/* Date */}
            <div>
              <label
                htmlFor="bia-form-date"
                className="mb-1 block text-[11px] font-medium text-slate-400"
              >
                Дата на измерване
              </label>
              <input
                id="bia-form-date"
                data-testid="bia-form-date"
                type="date"
                value={dateStr}
                max={todayKey}
                onChange={(e) => handleDateChange(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-xs text-white focus:border-[var(--accent)]"
              />
            </div>

            {/* Weight */}
            <div>
              <label
                htmlFor="bia-form-weight"
                className="mb-1 block text-[11px] font-medium text-slate-400"
              >
                Тегло (кг)
              </label>
              <input
                id="bia-form-weight"
                data-testid="bia-form-weight"
                type="number"
                step="0.1"
                min={20}
                max={400}
                placeholder="напр. 78.4"
                value={weightStr}
                onChange={(e) => setWeightStr(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-xs tabular-nums text-white placeholder:font-sans placeholder:text-slate-500 focus:border-[var(--accent)]"
              />
            </div>

            {/* Skeletal Muscle kg */}
            <div>
              <label
                htmlFor="bia-form-muscle"
                className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-400"
              >
                <span>Скелетен мускул (кг)</span>
                {autoMusclePct !== null && (
                  <span
                    data-testid="bia-form-auto-muscle-pct"
                    className="font-mono text-[11px] text-cyan-300"
                  >
                    ≈ {autoMusclePct.toFixed(1)}%
                  </span>
                )}
              </label>
              <input
                id="bia-form-muscle"
                data-testid="bia-form-muscle"
                type="number"
                step="0.1"
                min={5}
                max={250}
                placeholder="напр. 36.4"
                value={muscleKgStr}
                onChange={(e) => setMuscleKgStr(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-xs tabular-nums text-white placeholder:font-sans placeholder:text-slate-500 focus:border-[var(--accent)]"
              />
            </div>

            {/* Body Fat % */}
            <div>
              <label
                htmlFor="bia-form-fat"
                className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-400"
              >
                <span>Подкожни мазнини (%)</span>
                {autoFatMassKg !== null && (
                  <span
                    data-testid="bia-form-auto-fat-kg"
                    className="font-mono text-[11px] text-amber-300"
                  >
                    ≈ {autoFatMassKg.toFixed(1)} кг
                  </span>
                )}
              </label>
              <input
                id="bia-form-fat"
                data-testid="bia-form-fat"
                type="number"
                step="0.1"
                min={2}
                max={80}
                placeholder="напр. 15.8"
                value={bodyFatPctStr}
                onChange={(e) => setBodyFatPctStr(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-xs tabular-nums text-white placeholder:font-sans placeholder:text-slate-500 focus:border-[var(--accent)]"
              />
            </div>

            {/* Body Water */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="bia-form-water"
                  className="text-[11px] font-medium text-slate-400"
                >
                  Телесна вода
                </label>
                <div className="inline-flex rounded border border-white/15 bg-[#0F141F] p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setWaterUnit('kg')}
                    className={`rounded px-1.5 py-0.5 font-semibold ${
                      waterUnit === 'kg'
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    кг
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaterUnit('pct')}
                    className={`rounded px-1.5 py-0.5 font-semibold ${
                      waterUnit === 'pct'
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>
              <input
                id="bia-form-water"
                data-testid="bia-form-water"
                type="number"
                step="0.1"
                min={waterUnit === 'kg' ? 5 : 20}
                max={waterUnit === 'kg' ? 150 : 85}
                placeholder={waterUnit === 'kg' ? 'напр. 46.2 кг' : 'напр. 59.5%'}
                value={waterStr}
                onChange={(e) => setWaterStr(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-xs tabular-nums text-white placeholder:font-sans placeholder:text-slate-500 focus:border-[var(--accent)]"
              />
            </div>

            {/* BMR */}
            <div>
              <label
                htmlFor="bia-form-bmr"
                className="mb-1 block text-[11px] font-medium text-slate-400"
              >
                BMR от часовника (kcal)
              </label>
              <input
                id="bia-form-bmr"
                data-testid="bia-form-bmr"
                type="number"
                step="1"
                min={600}
                max={8000}
                placeholder="напр. 1840"
                value={bmrStr}
                onChange={(e) => setBmrStr(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 font-mono text-xs tabular-nums text-white placeholder:font-sans placeholder:text-slate-500 focus:border-[var(--accent)]"
              />
            </div>
          </div>

          {/* Condition quick select & actions */}
          <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] text-slate-400">Условия:</span>
              {BIA_CONDITION_OPTIONS.map((cond) => (
                <button
                  key={cond}
                  type="button"
                  onClick={() => setMeasuredAt(cond)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    measuredAt === cond
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                      : 'border-white/10 bg-[#0F141F] text-slate-400 hover:text-white'
                  }`}
                >
                  {cond}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingDate(null);
                }}
                className="h-9 rounded-lg border border-white/15 px-3 text-xs font-medium text-slate-300 hover:text-white"
              >
                Отказ
              </button>
              <button
                type="submit"
                disabled={saving}
                data-testid="bia-form-submit-btn"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <span>
                  {editingDate ? '💾 Обнови BIA измерване' : '💾 Запази BIA измерване'}
                </span>
              </button>
            </div>
          </div>

          {formError && (
            <p className="mt-2.5 text-xs text-rose-400" role="alert">
              {formError}
            </p>
          )}
        </form>
      )}

      {/* Dual Trend Chart */}
      <div className="mt-5 rounded-xl border border-white/10 bg-[#131A27] p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-display font-bold text-white">
              Тренд: Скелетен мускул &amp; Подкожни мазнини
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-cyan-300">
              <span className="h-2 w-2 rounded-full bg-cyan-400" />
              Скелетен мускул (кг)
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-300">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Мазнини (%)
            </span>
          </div>

          <div
            role="group"
            aria-label="Режим на BIA графиката"
            className="inline-flex h-8 items-center rounded-lg border border-white/12 bg-[#0F141F] p-0.5 self-start sm:self-auto"
          >
            <button
              type="button"
              data-testid="bia-chart-mode-smoothed"
              aria-pressed={chartMode === 'smoothed'}
              onClick={() => setChartMode('smoothed')}
              className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                chartMode === 'smoothed'
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Изгладен тренд (14д)
            </button>
            <button
              type="button"
              data-testid="bia-chart-mode-raw"
              aria-pressed={chartMode === 'raw'}
              onClick={() => setChartMode('raw')}
              className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                chartMode === 'raw'
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Сурови точки
            </button>
          </div>
        </div>

        {chartSvg ? (
          <div className="mt-3">
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartSvg.width} ${chartSvg.height}`}
                className="h-56 w-full min-w-[520px]"
                role="img"
                aria-label="Графика на скелетен мускул и подкожни мазнини от BIA"
              >
                {/* Horizontal gridlines */}
                {[0, 0.5, 1].map((ratio) => {
                  const y = chartSvg.padT + ratio * chartSvg.innerH;
                  return (
                    <line
                      key={ratio}
                      x1={chartSvg.padL}
                      y1={y}
                      x2={chartSvg.width - chartSvg.padR}
                      y2={y}
                      stroke="rgba(255,255,255,0.08)"
                      strokeDasharray="3 4"
                    />
                  );
                })}

                {/* Left Y-axis labels (Muscle kg) */}
                {chartSvg.hasMuscle && (
                  <>
                    <text
                      x={chartSvg.padL - 8}
                      y={chartSvg.padT + 4}
                      textAnchor="end"
                      className="fill-cyan-300/80 font-mono text-[10px]"
                    >
                      {chartSvg.mMax.toFixed(1)}
                    </text>
                    <text
                      x={chartSvg.padL - 8}
                      y={chartSvg.padT + chartSvg.innerH / 2 + 3}
                      textAnchor="end"
                      className="fill-cyan-300/60 font-mono text-[10px]"
                    >
                      {chartSvg.mMid.toFixed(1)}
                    </text>
                    <text
                      x={chartSvg.padL - 8}
                      y={chartSvg.padT + chartSvg.innerH + 3}
                      textAnchor="end"
                      className="fill-cyan-300/80 font-mono text-[10px]"
                    >
                      {chartSvg.mMin.toFixed(1)}
                    </text>
                  </>
                )}

                {/* Right Y-axis labels (Body Fat %) */}
                {chartSvg.hasFat && (
                  <>
                    <text
                      x={chartSvg.width - chartSvg.padR + 8}
                      y={chartSvg.padT + 4}
                      textAnchor="start"
                      className="fill-amber-300/80 font-mono text-[10px]"
                    >
                      {chartSvg.fMax.toFixed(1)}%
                    </text>
                    <text
                      x={chartSvg.width - chartSvg.padR + 8}
                      y={chartSvg.padT + chartSvg.innerH / 2 + 3}
                      textAnchor="start"
                      className="fill-amber-300/60 font-mono text-[10px]"
                    >
                      {chartSvg.fMid.toFixed(1)}%
                    </text>
                    <text
                      x={chartSvg.width - chartSvg.padR + 8}
                      y={chartSvg.padT + chartSvg.innerH + 3}
                      textAnchor="start"
                      className="fill-amber-300/80 font-mono text-[10px]"
                    >
                      {chartSvg.fMin.toFixed(1)}%
                    </text>
                  </>
                )}

                {/* Subtle raw scatter dots when in smoothed mode */}
                {chartMode === 'smoothed' &&
                  chartSvg.muscleRawPts.map((pt) => (
                    <circle
                      key={`mraw-${pt.date}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={2.5}
                      fill="rgba(34,211,238,0.35)"
                    />
                  ))}
                {chartMode === 'smoothed' &&
                  chartSvg.fatRawPts.map((pt) => (
                    <circle
                      key={`fraw-${pt.date}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={2.5}
                      fill="rgba(251,191,36,0.35)"
                    />
                  ))}

                {/* Main Muscle path */}
                {chartSvg.musclePath && (
                  <path
                    d={chartSvg.musclePath}
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Main Fat path */}
                {chartSvg.fatPath && (
                  <path
                    d={chartSvg.fatPath}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth={2.2}
                    strokeDasharray={chartMode === 'smoothed' ? undefined : '5 3'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Interactive point circles */}
                {chartSvg.muscleLinePts.map((pt) => {
                  const isSelected = activePoint?.date === pt.date;
                  return (
                    <circle
                      key={`m-${pt.date}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 5 : 3.5}
                      fill="#0F141F"
                      stroke="#22d3ee"
                      strokeWidth={isSelected ? 2.5 : 2}
                      className="cursor-pointer"
                      onClick={() => setSelectedPointDate(pt.date)}
                    />
                  );
                })}
                {chartSvg.fatLinePts.map((pt) => {
                  const isSelected = activePoint?.date === pt.date;
                  return (
                    <circle
                      key={`f-${pt.date}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 5 : 3.2}
                      fill="#0F141F"
                      stroke="#fbbf24"
                      strokeWidth={isSelected ? 2.5 : 1.8}
                      className="cursor-pointer"
                      onClick={() => setSelectedPointDate(pt.date)}
                    />
                  );
                })}

                {/* X-axis ticks */}
                {chartSvg.xTicks.map((t) => (
                  <text
                    key={`xt-${t.date}`}
                    x={t.x}
                    y={chartSvg.height - 8}
                    textAnchor="middle"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {t.label}
                  </text>
                ))}
              </svg>
            </div>

            {activePoint && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5 text-[11px] text-slate-300">
                <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                  <span className="font-semibold text-white">
                    {formatBgNumericDate(activePoint.date)}
                  </span>
                  {activePoint.skeletalMuscleKg !== undefined && (
                    <span className="text-cyan-300">
                      Мускул: {activePoint.skeletalMuscleKg.toFixed(1)} кг
                      {activePoint.muscleRolling14dKg !== null
                        ? ` (14д: ${activePoint.muscleRolling14dKg.toFixed(1)} кг)`
                        : ''}
                    </span>
                  )}
                  {activePoint.bodyFatPercent !== undefined && (
                    <span className="text-amber-300">
                      Мазнини: {activePoint.bodyFatPercent.toFixed(1)}%
                      {activePoint.fatRolling14dPct !== null
                        ? ` (14д: ${activePoint.fatRolling14dPct.toFixed(1)}%)`
                        : ''}
                    </span>
                  )}
                  {activePoint.weightKg !== undefined && (
                    <span className="text-slate-400">
                      Тегло: {activePoint.weightKg.toFixed(1)} кг
                    </span>
                  )}
                </div>
                {activePoint.biaMeasuredAt && (
                  <span className="text-slate-400">{activePoint.biaMeasuredAt}</span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-dashed border-white/10 bg-[#0F141F]/60 px-4 py-6 text-center text-xs text-slate-400">
            {chartSeries.length === 1 ? (
              <span>
                Записана е 1 базова BIA точка ({formatBgNumericDate(chartSeries[0].date)}). Добави второ измерване, за да се появи тренд линията.
              </span>
            ) : (
              <span>
                Все още няма записани BIA измервания. Натисни „➕ Ново BIA измерване“, за да въведеш данните от часовника.
              </span>
            )}
          </div>
        )}
      </div>

      {/* Compact BIA History Table */}
      <div className="mt-5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-white">
            История на BIA измерванията
          </h3>
          {newestFirstSeries.length > 0 && (
            <span className="text-[11px] text-slate-400">
              Най-новите отгоре · Кликни редакция за корекция
            </span>
          )}
        </div>

        {newestFirstSeries.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#131A27] px-4 py-5 text-center text-xs text-slate-400">
            Няма запазени BIA измервания в историята.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#131A27]">
            <table
              data-testid="bia-history-table"
              className="w-full min-w-[620px] border-collapse text-left text-xs"
            >
              <thead>
                <tr className="border-b border-white/10 text-[11px] text-slate-400">
                  <th className="px-3.5 py-2.5 font-medium">Дата</th>
                  <th className="px-3 py-2.5 font-medium">Тегло</th>
                  <th className="px-3 py-2.5 font-medium">Скелетен мускул</th>
                  <th className="px-3 py-2.5 font-medium">Мазнини</th>
                  <th className="px-3 py-2.5 font-medium">Вода / BMR</th>
                  <th className="px-3 py-2.5 font-medium">Условия</th>
                  <th className="px-3 py-2.5 text-right font-medium">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {newestFirstSeries.map((row) => {
                  const isConfirming = confirmDeleteDate === row.date;
                  return (
                    <tr
                      key={row.date}
                      data-testid={`bia-history-row-${row.date}`}
                      className="transition-colors hover:bg-white/[0.02]"
                    >
                      <td className="px-3.5 py-2.5 font-mono tabular-nums text-white whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{formatBgNumericDate(row.date)}</span>
                          {row.isWaterNoiseJump && (
                            <span
                              title={row.waterNoiseDetailBg}
                              className="text-amber-400"
                              aria-label="Възможна водна флуктуация"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-200">
                        {row.weightKg !== undefined ? `${row.weightKg.toFixed(1)} кг` : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-cyan-300">
                        {row.skeletalMuscleKg !== undefined ? (
                          <span>
                            {row.skeletalMuscleKg.toFixed(1)} кг
                            {row.skeletalMusclePercent !== undefined && (
                              <span className="ml-1 text-slate-400">
                                ({row.skeletalMusclePercent.toFixed(1)}%)
                              </span>
                            )}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-amber-300">
                        {row.bodyFatPercent !== undefined ? (
                          <span>
                            {row.bodyFatPercent.toFixed(1)}%
                            {row.fatMassKg !== undefined && (
                              <span className="ml-1 text-slate-400">
                                ({row.fatMassKg.toFixed(1)} кг)
                              </span>
                            )}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-300">
                        <span>
                          {row.bodyWaterKg !== undefined
                            ? `${row.bodyWaterKg.toFixed(1)} кг`
                            : row.bodyWaterPercent !== undefined
                              ? `${row.bodyWaterPercent.toFixed(1)}%`
                              : '—'}
                        </span>
                        {row.bmrKcal !== undefined && (
                          <span className="ml-1.5 text-slate-500">
                            · {row.bmrKcal} kcal
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-slate-400">
                        {row.biaMeasuredAt ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`bia-confirm-delete-${row.date}`}
                              onClick={() => handleConfirmDelete(row.date)}
                              className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                            >
                              Изтрий
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDate(null)}
                              className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                            >
                              Отказ
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              data-testid={`bia-edit-btn-${row.date}`}
                              aria-label={`Редактирай BIA за ${row.date}`}
                              onClick={() => openEditForm(row)}
                              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              data-testid={`bia-delete-btn-${row.date}`}
                              aria-label={`Изтрий BIA за ${row.date}`}
                              onClick={() => setConfirmDeleteDate(row.date)}
                              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Practical Measurement Tip */}
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/8 bg-[#131A27]/70 px-3.5 py-2.5 text-[11px] text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
        <span>
          За най-точна BIA крива мери с часовника сутрин на гладно, след тоалетна и преди кафе/тренировка.
        </span>
      </div>
    </section>
  );
}
