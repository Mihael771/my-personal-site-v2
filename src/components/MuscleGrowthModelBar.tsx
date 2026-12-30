import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Dumbbell,
  HeartPulse,
  Moon,
  Settings2,
  ShieldAlert,
  Utensils,
  Watch,
} from 'lucide-react';
import type {
  MuscleGrowthCalculationMode,
  MuscleGrowthSettings,
  TrainingExperienceLevel,
  VitalsAnabolicState,
} from '../types/fitness';
import { formatGrams, formatNumberBg, formatSignedGrams } from '../utils/fitnessMath';
import {
  EXPERIENCE_LABELS_BG,
  type MuscleAndHealthReport,
} from '../utils/muscleAndHealthEngine';

interface MuscleGrowthModelBarProps {
  report: MuscleAndHealthReport;
  settings?: MuscleGrowthSettings;
  onUpdateSettings?: (patch: Partial<MuscleGrowthSettings>) => void;
  totalCumulativeGrams?: number;
  /** Optional exact grams for today (e.g. from todayStats) so header and bar stay 100% synced */
  todayGramsOverride?: number;
  /** Render only the settings controls (used when embedded inside MuscleAndHealthStatusCard) */
  controlsOnly?: boolean;
  /** Start with settings panel open */
  defaultExpanded?: boolean;
}

function getVitalsStateMeta(state: VitalsAnabolicState): {
  label: string;
  badgeClass: string;
  bannerClass: string;
} {
  switch (state) {
    case 'illness_severe':
      return {
        label: 'Болест · 0% синтез',
        badgeClass: 'border-rose-500/45 bg-rose-950/50 text-rose-200',
        bannerClass: 'border-rose-500/45 bg-rose-950/35 text-rose-100',
      };
    case 'illness_mild':
      return {
        label: 'Възпаление / Предупреждение',
        badgeClass: 'border-amber-500/45 bg-amber-950/45 text-amber-200',
        bannerClass: 'border-amber-500/40 bg-amber-950/30 text-amber-100',
      };
    case 'recovering':
      return {
        label: 'Възстановяване след болест',
        badgeClass: 'border-sky-500/40 bg-sky-950/40 text-sky-200',
        bannerClass: 'border-sky-500/35 bg-sky-950/25 text-sky-100',
      };
    default:
      return {
        label: 'Здрав · Vitals норма',
        badgeClass: 'border-emerald-500/35 bg-emerald-950/35 text-emerald-300',
        bannerClass: 'border-white/10 bg-[#141B27] text-slate-200',
      };
  }
}

export function MuscleGrowthModelBar({
  report,
  settings,
  onUpdateSettings,
  totalCumulativeGrams,
  todayGramsOverride,
  controlsOnly = false,
  defaultExpanded = false,
}: MuscleGrowthModelBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(defaultExpanded);
  const resolved = report.settingsUsed;
  const pt =
    report.allDailyPoints.find((p) => p.date === report.todayKey) ??
    report.todayPoint;
  const vitalsMeta = getVitalsStateMeta(pt.vitalsHealthState);
  const isBioMode = resolved.calculationMode === 'bio_realistic';
  const displayedTodayGrams =
    todayGramsOverride !== undefined
      ? todayGramsOverride
      : pt.dailyMuscleChangeGrams;

  const effectiveCumulativeGrams =
    totalCumulativeGrams !== undefined
      ? totalCumulativeGrams
      : report.cumulativeMuscleChangeGrams;

  const hasManualBase =
    typeof settings?.baseMuscleMassKg === 'number' &&
    Number.isFinite(settings.baseMuscleMassKg);
  const biaComparison = report.biaAnchorComparison ?? null;

  const estimatedCurrentKg =
    !hasManualBase && biaComparison
      ? biaComparison.bioProjectedCurrentMuscleKg
      : resolved.baseMuscleMassKg !== null
        ? Math.round((resolved.baseMuscleMassKg + effectiveCumulativeGrams / 1000) * 100) / 100
        : report.estimatedCurrentMuscleMassKg;

  function handleModeChange(mode: MuscleGrowthCalculationMode) {
    onUpdateSettings?.({ calculationMode: mode });
  }

  function handleExperienceChange(exp: TrainingExperienceLevel) {
    onUpdateSettings?.({ trainingExperience: exp });
  }

  function handleBaseMassChange(raw: string) {
    if (!onUpdateSettings) return;
    if (raw.trim() === '') {
      onUpdateSettings({ baseMuscleMassKg: undefined });
      return;
    }
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed)) {
      onUpdateSettings({ baseMuscleMassKg: parsed });
    }
  }

  const controlsBlock = (
    <div
      data-testid="muscle-growth-settings-panel"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {/* 1. Режим на изчисление */}
      <div>
        <div className="mb-1 text-[11px] font-medium text-slate-400">
          Модел на изчисление
        </div>
        <div
          role="group"
          aria-label="Модел на изчисление на мускулната маса"
          className="inline-flex h-9 w-full items-center rounded-lg border border-white/12 bg-[#141B27] p-0.5"
        >
          <button
            type="button"
            data-testid="muscle-model-bio-btn"
            aria-pressed={isBioMode}
            onClick={() => handleModeChange('bio_realistic')}
            className={`h-7.5 flex-1 rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              isBioMode
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Био-реалистичен
          </button>
          <button
            type="button"
            data-testid="muscle-model-legacy-btn"
            aria-pressed={!isBioMode}
            onClick={() => handleModeChange('legacy_auto')}
            className={`h-7.5 flex-1 rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              !isBioMode
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Класически авто
          </button>
        </div>
      </div>

      {/* 2. Тренировъчен стаж (таван г/ден) */}
      <div>
        <label
          htmlFor="muscle-experience-select"
          className="mb-1 block text-[11px] font-medium text-slate-400"
        >
          Тренировъчен опит (таван)
        </label>
        <select
          id="muscle-experience-select"
          data-testid="muscle-experience-select"
          value={resolved.trainingExperience}
          disabled={!isBioMode}
          onChange={(e) =>
            handleExperienceChange(e.target.value as TrainingExperienceLevel)
          }
          className="h-9 w-full rounded-lg border border-white/15 bg-[#141B27] px-2.5 text-xs font-medium text-white focus:border-[var(--accent)] disabled:opacity-50"
        >
          {(Object.keys(EXPERIENCE_LABELS_BG) as TrainingExperienceLevel[]).map(
            (key) => (
              <option key={key} value={key}>
                {EXPERIENCE_LABELS_BG[key]}
              </option>
            ),
          )}
        </select>
      </div>

      {/* 3. Начална чиста мускулна маса (кг) */}
      <div>
        <label
          htmlFor="muscle-base-mass-input"
          className="mb-1 block text-[11px] font-medium text-slate-400"
        >
          Начална чиста маса (кг)
        </label>
        <div className="flex items-center gap-2">
          <input
            id="muscle-base-mass-input"
            data-testid="muscle-base-mass-input"
            type="number"
            min={5}
            max={200}
            step="0.1"
            value={settings?.baseMuscleMassKg ?? ''}
            placeholder={
              resolved.baseMuscleMassKg !== null
                ? `${resolved.baseMuscleMassKg} (от лог)`
                : 'напр. 62.5'
            }
            onChange={(e) => handleBaseMassChange(e.target.value)}
            className="h-9 w-full rounded-lg border border-white/15 bg-[#141B27] px-2.5 font-mono text-xs tabular-nums text-white placeholder:font-sans placeholder:text-slate-500 focus:border-[var(--accent)]"
          />
          {estimatedCurrentKg !== null && (
            <span
              data-testid="muscle-estimated-current-kg"
              className="font-mono text-xs font-bold tabular-nums text-emerald-300 whitespace-nowrap shrink-0"
              title="Начална чиста маса + натрупано"
            >
              = {estimatedCurrentKg.toFixed(2)} кг
            </span>
          )}
        </div>
      </div>

      {/* 4. Катаболизъм при болест / гладуване */}
      <div className="flex flex-col justify-end">
        <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-[#141B27] px-3 py-1.5 text-xs text-slate-200 hover:border-white/25">
          <input
            type="checkbox"
            data-testid="muscle-catabolism-checkbox"
            checked={resolved.allowMildCatabolismOnIllness}
            disabled={!isBioMode}
            onChange={(e) =>
              onUpdateSettings?.({
                allowMildCatabolismOnIllness: e.target.checked,
              })
            }
            className="h-3.5 w-3.5 rounded border-white/25 bg-[#0F141F] accent-[var(--accent)] disabled:opacity-50"
          />
          <span className="leading-snug">
            Лек спад при болест (-3 до -10 г/ден)
          </span>
        </label>
      </div>
    </div>
  );

  if (controlsOnly) {
    return (
      <div className="rounded-xl border border-white/10 bg-[#111723] p-3.5">
        {controlsBlock}
      </div>
    );
  }

  return (
    <div
      data-testid="muscle-growth-model-bar"
      className="mb-6 rounded-2xl border border-white/10 bg-[#0F141F] p-4 sm:p-5"
    >
      {/* Горна лента: активен модел, дневен резултат и бутон за настройки */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Activity
              className="h-4 w-4 text-[var(--accent-text)] shrink-0"
              aria-hidden="true"
            />
            <span className="font-display text-sm font-bold text-white">
              {isBioMode
                ? 'Физиологичен модел (Био-реалистичен)'
                : 'Класически автоматичен модел'}
            </span>
          </div>

          <span
            data-testid="muscle-vitals-state-badge"
            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${vitalsMeta.badgeClass}`}
          >
            {vitalsMeta.label}
          </span>

          {isBioMode && (
            <span className="font-mono text-xs tabular-nums text-slate-400">
              Таван: +{resolved.maxDailyGainGrams} г/ден
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isBioMode && (
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-slate-400">Днес:</span>
              <span
                data-testid="muscle-bio-today-grams"
                className={`font-mono text-base font-extrabold tabular-nums ${
                  displayedTodayGrams > 0
                    ? 'text-emerald-400'
                    : displayedTodayGrams < 0
                      ? 'text-rose-400'
                      : 'text-slate-300'
                }`}
              >
                {formatSignedGrams(displayedTodayGrams)} г
              </span>
              {estimatedCurrentKg !== null && (
                <span className="font-mono text-xs tabular-nums text-slate-300">
                  · {estimatedCurrentKg.toFixed(2)} кг{' '}
                  {!hasManualBase && biaComparison ? 'скелетен мускул (BIA)' : 'чиста маса'}
                </span>
              )}
            </div>
          )}

          {onUpdateSettings && (
            <button
              type="button"
              data-testid="toggle-muscle-model-settings-btn"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((prev) => !prev)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-border)] hover:text-white whitespace-nowrap"
            >
              <Settings2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{settingsOpen ? 'Скрий настройки' : 'Настройки на модела'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Предупреждение при болест / възпаление или кратко обяснение за деня */}
      {isBioMode && (
        <div
          data-testid="muscle-bio-reason-banner"
          className={`mt-3 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            pt.vitalsHealthState !== 'healthy' || displayedTodayGrams < 0
              ? vitalsMeta.bannerClass
              : 'border-white/8 bg-[#131A27] text-slate-300'
          }`}
        >
          {pt.vitalsHealthState === 'illness_severe' ? (
            <ShieldAlert className="mt-0.5 h-4 w-4 text-rose-400 shrink-0" aria-hidden="true" />
          ) : pt.vitalsHealthState !== 'healthy' || displayedTodayGrams < 0 ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
          ) : (
            <Activity className="mt-0.5 h-4 w-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
          )}
          <div className="min-w-0 leading-relaxed">
            <span className="font-semibold text-white">{pt.shortReasonBg}</span>
            {pt.vitalsReasonBg && pt.vitalsHealthState !== 'healthy' && (
              <span className="ml-1.5 text-slate-300">
                ({pt.vitalsReasonBg})
              </span>
            )}
          </div>
        </div>
      )}

      {/* 4 физиологични стълба (Здраве/Vitals · Сън & ЦНС · Hevy стимул · Хранене) */}
      {isBioMode && (
        <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-xl border border-white/8 bg-[#131A27] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <HeartPulse className="h-3.5 w-3.5 text-rose-400 shrink-0" aria-hidden="true" />
              <span>Здраве / Vitals</span>
            </div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
              {Math.round(pt.vitalsMultiplier * 100)}% капацитет
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-400">
              {pt.bodyTempC !== null ? `${pt.bodyTempC.toFixed(1)}°C` : 'Темп. —'}
              {pt.spo2Percent !== null ? ` · SpO2 ${pt.spo2Percent}%` : ''}
              {pt.restingHr !== null ? ` · RHR ${pt.restingHr}` : ''}
            </div>
          </div>

          <div className="rounded-xl border border-white/8 bg-[#131A27] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Moon className="h-3.5 w-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              <span>Сън & ЦНС</span>
            </div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
              {pt.healthSubScores.sleepScore}/100
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-400">
              {pt.sleepHours !== null ? `${formatNumberBg(pt.sleepHours)} ч` : 'Няма сън'}
              {pt.hrv !== null ? ` · HRV ${pt.hrv} ms` : ''}
            </div>
          </div>

          <div className="rounded-xl border border-white/8 bg-[#131A27] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Dumbbell className="h-3.5 w-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>Hevy стимул (48 ч)</span>
            </div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
              {pt.stimulusScore}/100
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-400">
              {pt.workingSets48h > 0
                ? `${pt.workingSets48h} серии · ${formatNumberBg(pt.tonnageKg48h)} кг`
                : pt.stimulusScore > 0
                  ? 'Активен 48ч стимул (от дневния лог)'
                  : 'Без тренировка в последните 48 ч'}
            </div>
          </div>

          <div className="rounded-xl border border-white/8 bg-[#131A27] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Utensils className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Хранене & Протеин</span>
            </div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
              {pt.proteinPerKg !== null ? `${pt.proteinPerKg.toFixed(2)} г/кг` : '—'}
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-400">
              {pt.energyBalanceKcal !== null
                ? `${pt.energyBalanceKcal >= 0 ? '+' : ''}${pt.energyBalanceKcal} kcal`
                : pt.proteinGrams !== null
                  ? `${formatGrams(pt.proteinGrams)} г протеин`
                  : 'Няма лог за хранене'}
            </div>
          </div>
        </div>
      )}

      {/* Био-модел vs. Реален BIA от часовника */}
      {isBioMode && biaComparison && (
        <div
          data-testid="muscle-bar-bia-comparison"
          className="mt-3 flex flex-col gap-1.5 rounded-xl border border-cyan-500/25 bg-[#121B29] px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2 min-w-0">
            <Watch
              className="mt-0.5 h-4 w-4 text-cyan-400 shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0 leading-relaxed">
              <div className="font-semibold text-white">
                Био-модел vs. Реален BIA от часовника
              </div>
              <div className="text-slate-200">{biaComparison.summaryBg}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {biaComparison.validationNoteBg}
              </div>
            </div>
          </div>
          <div className="flex items-baseline gap-2 pl-6 sm:pl-3 shrink-0">
            <span className="font-mono text-sm font-bold tabular-nums text-cyan-300">
              {biaComparison.bioProjectedCurrentMuscleKg.toFixed(2)} кг
            </span>
            <span className="text-[11px] text-slate-400">
              (BIA {biaComparison.latestBiaMuscleKg.toFixed(1)} кг)
            </span>
          </div>
        </div>
      )}

      {!isBioMode && (
        <p className="mt-2.5 text-xs text-slate-400">
          Включен е класическият автоматичен режим (фиксирани грамове по сън/Huawei GT 6). Превключи на „Био-реалистичен“, за да се отчитат Vitals, болест, Hevy стимул и хранене.
        </p>
      )}

      {/* Разгъваем панел с настройки */}
      {settingsOpen && onUpdateSettings && (
        <div className="mt-4 border-t border-white/10 pt-4">{controlsBlock}</div>
      )}
    </div>
  );
}
