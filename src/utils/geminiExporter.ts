import type {
  DailyBiometricLog,
  DayLog,
  DiaryState,
  HevyWorkout,
  IllnessEpisode,
  LocalBrainRule,
} from '../types/fitness';
import { DEFAULT_DAILY_STEPS_GOAL, DEFAULT_HABIT_ITEMS } from './dailyLogs';
import { formatSignedGrams } from './fitnessMath';
import { computeMuscleAndHealthReport } from './muscleAndHealthEngine';

export type GeminiExportRange = '1' | '2' | '3' | '7' | '14' | 'all';
export type GeminiExportFormat = 'markdown' | 'json';

export interface GeminiExportRangeOption {
  id: GeminiExportRange;
  labelBg: string;
  shortLabelBg: string;
  days: number | null;
}

export const GEMINI_EXPORT_RANGES: GeminiExportRangeOption[] = [
  { id: '1', labelBg: 'Последния 1 ден', shortLabelBg: '1 ден', days: 1 },
  { id: '2', labelBg: 'Последните 2 дни', shortLabelBg: '2 дни', days: 2 },
  { id: '3', labelBg: 'Последните 3 дни', shortLabelBg: '3 дни', days: 3 },
  { id: '7', labelBg: 'Последните 7 дни', shortLabelBg: '7 дни', days: 7 },
  { id: '14', labelBg: 'Последните 14 дни', shortLabelBg: '14 дни', days: 14 },
  { id: 'all', labelBg: 'Цялата база данни', shortLabelBg: 'Цялата база', days: null },
];

export interface GeminiExportStats {
  range: GeminiExportRange;
  format: GeminiExportFormat;
  startDate: string | null;
  endDate: string;
  dailyLogsCount: number;
  workoutsCount: number;
  legacyLogsCount: number;
  illnessCount: number;
  brainRulesCount: number;
  sizeBytes: number;
  sizeLabel: string;
  approxTokens: number;
}

export interface GeminiExportPayload {
  filename: string;
  mimeType: string;
  content: string;
  stats: GeminiExportStats;
}

function getTodayLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isDateWithinWindow(
  dateKey: string | undefined,
  startDate: string | null,
  endDate: string,
): boolean {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  if (!startDate) return true;
  return dateKey >= startDate && dateKey <= endDate;
}

function formatBytesBg(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function avgNumber(values: Array<number | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / valid.length) * 10) / 10;
}

function resolveAnchorEndDate(state: DiaryState, anchorDate?: string): string {
  if (anchorDate && /^\d{4}-\d{2}-\d{2}$/.test(anchorDate)) {
    return anchorDate;
  }
  const allDates: string[] = [];
  for (const log of state.dailyLogs ?? []) {
    if (log.date) allDates.push(log.date);
  }
  for (const w of state.hevyWorkouts ?? []) {
    if (w.date) allDates.push(w.date);
  }
  for (const key of Object.keys(state.logs ?? {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) allDates.push(key);
  }
  const today = getTodayLocalDateKey();
  if (allDates.length === 0) return today;
  allDates.sort();
  const latestData = allDates[allDates.length - 1];
  return latestData > today ? latestData : today;
}

/**
 * Produces a clean, credential-free slice of fitness & health data for the requested range.
 * NEVER includes API keys (`geminiApiKey`, `intervalsApiKey`) or unrelated private tokens.
 */
function buildSanitizedFilteredSlice(
  state: DiaryState,
  range: GeminiExportRange,
  anchorDate?: string,
) {
  const endDate = resolveAnchorEndDate(state, anchorDate);
  const option = GEMINI_EXPORT_RANGES.find((r) => r.id === range) ?? GEMINI_EXPORT_RANGES[3];
  const startDate =
    option.days !== null ? shiftDateKey(endDate, -(option.days - 1)) : null;

  const dailyLogs: DailyBiometricLog[] = [...(state.dailyLogs ?? [])]
    .filter((log) => isDateWithinWindow(log.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const hevyWorkouts: HevyWorkout[] = [...(state.hevyWorkouts ?? [])]
    .filter((w) => isDateWithinWindow(w.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const legacyLogs: Record<string, DayLog> = {};
  for (const [dateKey, entry] of Object.entries(state.logs ?? {})) {
    if (isDateWithinWindow(dateKey, startDate, endDate)) {
      legacyLogs[dateKey] = entry;
    }
  }

  const illnessEpisodes: IllnessEpisode[] = [...(state.illnessEpisodes ?? [])]
    .filter((ep) => isDateWithinWindow(ep.startDate, startDate, endDate))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  const savedCoachProtocols = [...(state.savedCoachProtocols ?? [])]
    .filter((p) => isDateWithinWindow(p.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const decisionLogs = [...(state.decisionLogs ?? [])]
    .filter((d) => isDateWithinWindow(d.date, startDate, endDate))
    .filter((d) => d.category !== 'dating')
    .sort((a, b) => a.date.localeCompare(b.date));

  const personalWins = [...(state.personalWins ?? [])]
    .filter((w) => isDateWithinWindow(w.date, startDate, endDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Keep fitness/health/style brain rules (clean fitness focus)
  const localBrainRules: LocalBrainRule[] = (state.localBrainRules ?? []).filter(
    (r) => r.domain !== 'sexology_love' && r.category !== 'dating',
  );

  // Strip ALL API keys & secrets from userSettings
  const safeUserSettings = state.userSettings
    ? {
        goal: state.userSettings.goal,
        ...(state.userSettings.targetWeight !== undefined
          ? { targetWeight: state.userSettings.targetWeight }
          : {}),
        ...(state.userSettings.nutritionGoal
          ? { nutritionGoal: state.userSettings.nutritionGoal }
          : {}),
        ...(state.userSettings.targetProteinPerKg !== undefined
          ? { targetProteinPerKg: state.userSettings.targetProteinPerKg }
          : {}),
        ...(state.userSettings.subPriorities && state.userSettings.subPriorities.length > 0
          ? { subPriorities: state.userSettings.subPriorities }
          : {}),
        ...(state.userSettings.intervalsApiKey
          ? { intervalsSyncConfigured: true }
          : {}),
      }
    : undefined;

  return {
    option,
    startDate,
    endDate,
    dailyLogs,
    hevyWorkouts,
    legacyLogs,
    illnessEpisodes,
    savedCoachProtocols,
    decisionLogs,
    personalWins,
    localBrainRules,
    safeUserSettings,
  };
}

function formatDailyLogMarkdown(log: DailyBiometricLog): string {
  const parts: string[] = [];
  if (log.sleepHours !== undefined) parts.push(`Сън: ${log.sleepHours}ч`);
  if (log.deepSleepSecs !== undefined) parts.push(`Deep: ${Math.round(log.deepSleepSecs / 60)}м`);
  if (log.remSleepSecs !== undefined) parts.push(`REM: ${Math.round(log.remSleepSecs / 60)}м`);
  if (log.sleepQuality !== undefined) parts.push(`Качество сън: ${log.sleepQuality}/5`);
  if (log.hrv !== undefined) parts.push(`HRV: ${log.hrv} ms`);
  if (log.restingHr !== undefined) parts.push(`RHR: ${log.restingHr} bpm`);
  if (log.spo2Percent !== undefined) parts.push(`SpO2: ${log.spo2Percent}%`);
  if (log.bodyTempC !== undefined) parts.push(`Темп.: ${log.bodyTempC}°C`);
  if (log.respiratoryRate !== undefined) parts.push(`Дишане: ${log.respiratoryRate}/мин`);
  if (log.bloodPressureSys !== undefined && log.bloodPressureDia !== undefined) {
    parts.push(`Кръвно: ${log.bloodPressureSys}/${log.bloodPressureDia}`);
  }
  if (log.weightKg !== undefined) parts.push(`Тегло: ${log.weightKg} кг`);
  if (log.steps !== undefined) parts.push(`Крачки: ${log.steps}`);
  if (log.caloriesKcal !== undefined) parts.push(`Калории: ${log.caloriesKcal} kcal`);
  if (log.proteinGrams !== undefined) parts.push(`Протеин: ${log.proteinGrams} г`);
  if (log.activeCalories !== undefined) parts.push(`Активни ккал: ${log.activeCalories} kcal`);
  if (log.cardioDistanceKm !== undefined) parts.push(`Кардио: ${log.cardioDistanceKm} км`);
  if (log.energyRoi) parts.push(`Енергия ROI: ${log.energyRoi}`);
  if (log.completedHabits && log.completedHabits.length > 0) {
    parts.push(`Навици: ${log.completedHabits.join(', ')}`);
  }
  if (log.vitalFeelingNote) {
    parts.push(`Бележка витални: ${log.vitalFeelingNote}`);
  }
  if (log.notes) {
    parts.push(`Бележка: ${log.notes}`);
  }
  return `- **${log.date}**: ${parts.length > 0 ? parts.join(' | ') : 'Без попълнени стойности'}`;
}

function formatWorkoutMarkdown(w: HevyWorkout): string {
  const header = `### ${w.date} — ${w.title} (${w.totalSets} серии · ${Math.round(w.totalVolumeKg)} кг обем · макс ${w.maxWeightKg} кг)`;
  if (!w.exercises || w.exercises.length === 0) {
    return header;
  }
  const exLines = w.exercises.map((ex) => {
    const setsText = ex.sets
      .map((s) => `${s.weightKg}кг×${s.reps}${s.rpe !== undefined ? `@RPE${s.rpe}` : ''}`)
      .join(', ');
    return `  - **${ex.title}**: ${setsText} (обем ${Math.round(ex.totalVolumeKg)} кг)`;
  });
  return [header, ...exLines].join('\n');
}

function buildMarkdownContent(
  state: DiaryState,
  slice: ReturnType<typeof buildSanitizedFilteredSlice>,
): string {
  const lines: string[] = [];
  const windowLabel = slice.startDate
    ? `${slice.startDate} → ${slice.endDate} (${slice.option.labelBg})`
    : `Цялата налична база до ${slice.endDate}`;

  lines.push(`# ФизиоПрогрес — Експорт на данни за Gemini`);
  lines.push(`- **Период**: ${windowLabel}`);
  lines.push(`- **Генериран на**: ${new Date().toISOString()}`);
  lines.push(
    `- **Обхват**: ${slice.dailyLogs.length} дневни биометрични записа · ${slice.hevyWorkouts.length} тренировки · ${slice.illnessEpisodes.length} здравни/витални епизода`,
  );
  lines.push('');
  lines.push(
    '> Инструкция за Gemini: Това е чист, структуриран експорт от личния ми здравен и тренировъчен дневник (без API ключове). Анализирай трендовете, възстановяването, съня, пулса, HRV и тренировъчния обем директно и конкретно на български език.',
  );
  lines.push('');

  // Profile & Goals
  lines.push('## Профил и цели');
  const p = state.profile;
  lines.push(
    `- Име: ${p?.name || 'Потребител'} | Ръст: ${p?.heightCm || '—'} см | Тегло: ${p?.weightKg || '—'} кг | Цел крачки/ден: ${state.dailyStepsGoal ?? 10000}`,
  );
  if (slice.safeUserSettings?.goal) {
    lines.push(`- Основна фитнес цел: ${slice.safeUserSettings.goal}`);
  }
  const activeGoals = (state.goals ?? []).filter((g) => g.enabled && g.title && g.title.trim());
  if (activeGoals.length > 0) {
    for (const g of activeGoals) {
      const unitText = g.type === 'muscle_mass_gain' ? g.muscleUnit : 'кг';
      lines.push(
        `- Цел #${g.slotIndex}: **${g.title}** (цел: ${g.targetValue} ${unitText}, срок: ${g.targetDate})`,
      );
    }
  }
  lines.push('');

  // Physiological Muscle Growth Model Summary
  const muscleReport = computeMuscleAndHealthReport({
    dailyLogs: state.dailyLogs ?? [],
    hevyWorkouts: state.hevyWorkouts ?? [],
    habitItems: state.habitItems ?? DEFAULT_HABIT_ITEMS,
    profile: state.profile,
    todayKey: slice.endDate,
    dailyStepsGoal: state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL,
    trainingGoal: state.userSettings?.goal ?? 'hypertrophy',
    customExerciseMappings: state.customExerciseMappings,
    illnessEpisodes: state.illnessEpisodes,
    intradayHealthCheckins: state.intradayHealthCheckins,
    legacyLogs: state.logs,
    muscleGrowthSettings: state.muscleGrowthSettings,
  });
  const modeBg =
    muscleReport.settingsUsed.calculationMode === 'legacy_auto'
      ? 'Класически авто'
      : 'Био-реалистичен';
  lines.push('## Физиологичен модел за мускулен растеж');
  lines.push(
    `- Режим: **${modeBg}** | Опит: ${muscleReport.settingsUsed.trainingExperience} (таван +${muscleReport.settingsUsed.maxDailyGainGrams} г/ден) | Катаболизъм при болест: ${muscleReport.settingsUsed.allowMildCatabolismOnIllness ? 'включен' : 'изключен'}`,
  );
  lines.push(
    `- Днес (${muscleReport.anchorDate}): **${formatSignedGrams(muscleReport.dailyMuscleChangeGrams)} г** | 7д: **${formatSignedGrams(muscleReport.last7dMuscleChangeGrams)} г** | 30д: **${formatSignedGrams(muscleReport.last30dMuscleChangeGrams)} г** | Статус: **${muscleReport.recompositionLabel}**`,
  );
  if (muscleReport.estimatedCurrentMuscleMassKg !== null && muscleReport.baseMuscleMassKg !== null) {
    lines.push(
      `- Чиста мускулна маса: база ${muscleReport.baseMuscleMassKg.toFixed(2)} кг → текуща оценка **${muscleReport.estimatedCurrentMuscleMassKg.toFixed(2)} кг**`,
    );
  }
  lines.push(
    `- Vitals анаболен статус: **${muscleReport.vitalsHealthState}**${muscleReport.vitalsReasonBg ? ` (${muscleReport.vitalsReasonBg})` : ''} | Резюме: ${muscleReport.todayPoint.shortReasonBg}`,
  );
  if (muscleReport.limitingFactors.length > 0) {
    lines.push(
      `- Ограничаващи фактори: ${muscleReport.limitingFactors
        .slice(0, 3)
        .map((f) => `${f.label} (${f.impactText})`)
        .join('; ')}`,
    );
  }
  lines.push('');

  // Aggregated Biometrics Summary
  if (slice.dailyLogs.length > 0) {
    lines.push('## Обобщение на биометрията за периода');
    const avgSleep = avgNumber(slice.dailyLogs.map((l) => l.sleepHours));
    const avgHrv = avgNumber(slice.dailyLogs.map((l) => l.hrv));
    const avgRhr = avgNumber(slice.dailyLogs.map((l) => l.restingHr));
    const avgSteps = avgNumber(slice.dailyLogs.map((l) => l.steps));
    const avgWeight = avgNumber(slice.dailyLogs.map((l) => l.weightKg));
    const avgCalories = avgNumber(slice.dailyLogs.map((l) => l.caloriesKcal));
    const avgProtein = avgNumber(slice.dailyLogs.map((l) => l.proteinGrams));

    const summaryItems: string[] = [];
    if (avgSleep !== null) summaryItems.push(`Среден сън: **${avgSleep} ч**`);
    if (avgHrv !== null) summaryItems.push(`Среден HRV: **${avgHrv} ms**`);
    if (avgRhr !== null) summaryItems.push(`Среден RHR: **${avgRhr} bpm**`);
    if (avgSteps !== null) summaryItems.push(`Средно крачки: **${Math.round(avgSteps)}**`);
    if (avgWeight !== null) summaryItems.push(`Средно тегло: **${avgWeight} кг**`);
    if (avgCalories !== null) summaryItems.push(`Средно калории: **${Math.round(avgCalories)} kcal**`);
    if (avgProtein !== null) summaryItems.push(`Средно протеин: **${Math.round(avgProtein)} г**`);
    lines.push(`- ${summaryItems.length > 0 ? summaryItems.join(' | ') : 'Няма числени биометрични стойности'}`);
    lines.push('');
  }

  // Daily biometric logs
  lines.push(`## Дневни биометрични записи (${slice.dailyLogs.length})`);
  if (slice.dailyLogs.length === 0) {
    lines.push('_Няма дневни биометрични записи за избрания период._');
  } else {
    for (const log of slice.dailyLogs) {
      lines.push(formatDailyLogMarkdown(log));
    }
  }
  lines.push('');

  // Hevy workouts
  lines.push(`## Тренировки (${slice.hevyWorkouts.length})`);
  if (slice.hevyWorkouts.length === 0) {
    lines.push('_Няма записани тренировки за избрания период._');
  } else {
    for (const w of slice.hevyWorkouts) {
      lines.push(formatWorkoutMarkdown(w));
    }
  }
  lines.push('');

  // Legacy muscle logs if present
  const legacyEntries = Object.values(slice.legacyLogs).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  if (legacyEntries.length > 0) {
    lines.push(`## Мускулен дневник и възстановяване (${legacyEntries.length})`);
    for (const d of legacyEntries) {
      const musclesStr = d.muscles.length > 0 ? d.muscles.join(', ') : 'Почивен ден';
      const scoreStr = d.huaweiSleepScore !== undefined ? ` · SleepScore ${d.huaweiSleepScore}` : '';
      lines.push(`- **${d.date}**: Сън ${d.sleepHours}ч${scoreStr} | Мускули: ${musclesStr}`);
    }
    lines.push('');
  }

  // Illness / Vitals episodes
  if (slice.illnessEpisodes.length > 0) {
    lines.push(`## Витални прегледи / Здравни епизоди (${slice.illnessEpisodes.length})`);
    for (const ep of slice.illnessEpisodes) {
      const peakStr = ep.peakTempC !== undefined ? ` · пик ${ep.peakTempC}°C` : '';
      lines.push(
        `- **${ep.startDate}** [${ep.primaryClassification}] ${ep.summary ?? ''}${peakStr} · Симптоми: ${ep.symptoms.join(', ') || '—'} · Статус: ${ep.status} (прогноза ~${ep.estimatedRecoveryDays}д)`,
      );
    }
    lines.push('');
  }

  // Supplement cycles
  const supps = Object.values(state.supplementCycles ?? {});
  if (supps.length > 0) {
    lines.push(`## Добавки и цикли (${supps.length})`);
    for (const s of supps) {
      const cycleText =
        s.mode === 'continuous'
          ? 'постоянен прием'
          : `${s.onWeeks} седм. ON / ${s.offWeeks} седм. OFF`;
      lines.push(`- **${s.name}**: начало ${s.startDate}, режим ${cycleText}`);
    }
    lines.push('');
  }

  // Personal fitness/health brain rules
  if (slice.localBrainRules.length > 0) {
    lines.push(`## Лични правила и наблюдения (${slice.localBrainRules.length})`);
    for (const rule of slice.localBrainRules.slice(0, 40)) {
      lines.push(`- [${rule.domain ?? rule.category}] ${rule.text}`);
    }
    lines.push('');
  }

  // Saved coach protocols in range
  if (slice.savedCoachProtocols.length > 0) {
    lines.push(`## Запазени AI протоколи (${slice.savedCoachProtocols.length})`);
    for (const pItem of slice.savedCoachProtocols.slice(0, 15)) {
      lines.push(`- **${pItem.date}** — ${pItem.question}: ${pItem.answer.slice(0, 320)}${pItem.answer.length > 320 ? '…' : ''}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

function buildJsonContent(
  state: DiaryState,
  slice: ReturnType<typeof buildSanitizedFilteredSlice>,
): string {
  const muscleReport = computeMuscleAndHealthReport({
    dailyLogs: state.dailyLogs ?? [],
    hevyWorkouts: state.hevyWorkouts ?? [],
    habitItems: state.habitItems ?? DEFAULT_HABIT_ITEMS,
    profile: state.profile,
    todayKey: slice.endDate,
    dailyStepsGoal: state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL,
    trainingGoal: state.userSettings?.goal ?? 'hypertrophy',
    customExerciseMappings: state.customExerciseMappings,
    illnessEpisodes: state.illnessEpisodes,
    intradayHealthCheckins: state.intradayHealthCheckins,
    legacyLogs: state.logs,
    muscleGrowthSettings: state.muscleGrowthSettings,
  });

  const payload = {
    meta: {
      app: 'ФизиоПрогрес',
      exportedAt: new Date().toISOString(),
      range: slice.option.id,
      rangeLabelBg: slice.option.labelBg,
      startDate: slice.startDate,
      endDate: slice.endDate,
      secretsStripped: true,
    },
    profile: state.profile,
    goals: state.goals,
    dailyStepsGoal: state.dailyStepsGoal,
    userSettings: slice.safeUserSettings,
    ...(state.muscleGrowthSettings
      ? { muscleGrowthSettings: state.muscleGrowthSettings }
      : {}),
    muscleGrowthSummary: {
      calculationMode: muscleReport.settingsUsed.calculationMode,
      trainingExperience: muscleReport.settingsUsed.trainingExperience,
      maxDailyGainGrams: muscleReport.settingsUsed.maxDailyGainGrams,
      allowMildCatabolismOnIllness:
        muscleReport.settingsUsed.allowMildCatabolismOnIllness,
      baseMuscleMassKg: muscleReport.baseMuscleMassKg,
      estimatedCurrentMuscleMassKg: muscleReport.estimatedCurrentMuscleMassKg,
      anchorDate: muscleReport.anchorDate,
      dailyMuscleChangeGrams: muscleReport.dailyMuscleChangeGrams,
      last7dMuscleChangeGrams: muscleReport.last7dMuscleChangeGrams,
      last30dMuscleChangeGrams: muscleReport.last30dMuscleChangeGrams,
      cumulativeMuscleChangeGrams: muscleReport.cumulativeMuscleChangeGrams,
      vitalsHealthState: muscleReport.vitalsHealthState,
      ...(muscleReport.vitalsReasonBg
        ? { vitalsReasonBg: muscleReport.vitalsReasonBg }
        : {}),
      recompositionStatus: muscleReport.recompositionStatus,
      recompositionLabel: muscleReport.recompositionLabel,
      shortReasonBg: muscleReport.todayPoint.shortReasonBg,
    },
    supplementCycles: state.supplementCycles ?? {},
    dailyLogs: slice.dailyLogs,
    hevyWorkouts: slice.hevyWorkouts,
    logs: slice.legacyLogs,
    illnessEpisodes: slice.illnessEpisodes,
    savedCoachProtocols: slice.savedCoachProtocols,
    decisionLogs: slice.decisionLogs,
    personalWins: slice.personalWins,
    localBrainRules: slice.localBrainRules,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Builds a downloadable/copyable file payload for Gemini Web / AI Studio.
 * Supports 1, 2, 3, 7, 14 days and full database ('all'), in Markdown (.md) or JSON (.json).
 */
export function buildGeminiExportPayload(
  state: DiaryState,
  range: GeminiExportRange,
  format: GeminiExportFormat,
  anchorDate?: string,
): GeminiExportPayload {
  const slice = buildSanitizedFilteredSlice(state, range, anchorDate);
  const content =
    format === 'markdown'
      ? buildMarkdownContent(state, slice)
      : buildJsonContent(state, slice);

  const rangeSlug = range === 'all' ? 'full-db' : `last-${range}d`;
  const ext = format === 'markdown' ? 'md' : 'json';
  const filename = `fizioprogres-gemini-${rangeSlug}-${slice.endDate}.${ext}`;
  const mimeType =
    format === 'markdown'
      ? 'text/markdown;charset=utf-8'
      : 'application/json;charset=utf-8';

  const sizeBytes = new TextEncoder().encode(content).byteLength;
  const approxTokens = Math.max(1, Math.ceil(content.length / 3.2));

  return {
    filename,
    mimeType,
    content,
    stats: {
      range,
      format,
      startDate: slice.startDate,
      endDate: slice.endDate,
      dailyLogsCount: slice.dailyLogs.length,
      workoutsCount: slice.hevyWorkouts.length,
      legacyLogsCount: Object.keys(slice.legacyLogs).length,
      illnessCount: slice.illnessEpisodes.length,
      brainRulesCount: slice.localBrainRules.length,
      sizeBytes,
      sizeLabel: formatBytesBg(sizeBytes),
      approxTokens,
    },
  };
}

/**
 * Triggers a client-side file download using native Blob and URL.createObjectURL.
 */
export function triggerGeminiFileDownload(payload: GeminiExportPayload): void {
  const blob = new Blob([payload.content], { type: payload.mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = payload.filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}
