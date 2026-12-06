import {
  DailyBiometricLog,
  HevyWorkout,
  LiveAiCoachMode,
  LiveAiCoachSource,
  SavedCoachProtocol,
} from '../types/fitness';

export interface LiveAiCoachHistoryMessage {
  role: 'user' | 'model' | 'assistant';
  text?: string;
  content?: string;
}

export interface AskLiveAiCoachParams {
  apiKey: string;
  mode: LiveAiCoachMode;
  question: string;
  history?: LiveAiCoachHistoryMessage[];
  dailyLogs?: DailyBiometricLog[];
  hevyWorkouts?: HevyWorkout[];
  includeBiometricContext?: boolean;
  signal?: AbortSignal;
}

export interface AskLiveAiCoachResult {
  answer: string;
  sources: LiveAiCoachSource[];
  contextSummary: string;
  searchQueries?: string[];
}

interface GeminiGroundingChunk {
  web?: {
    uri?: string;
    title?: string;
  };
}

interface GeminiCandidate {
  content?: {
    parts?: Array<{
      text?: string;
    }>;
  };
  finishReason?: string;
  groundingMetadata?: {
    webSearchQueries?: string[];
    groundingChunks?: GeminiGroundingChunk[];
  };
}

interface GeminiGenerateContentResponse {
  candidates?: GeminiCandidate[];
  promptFeedback?: {
    blockReason?: string;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

const GEMINI_ENDPOINT_BASE = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export class GeminiApiError extends Error {
  readonly httpStatus?: number;
  readonly apiStatus?: string;
  readonly serverMessage: string;

  constructor(options: {
    httpStatus?: number;
    apiStatus?: string;
    serverMessage: string;
  }) {
    const statusPrefix =
      options.httpStatus !== undefined
        ? `HTTP ${options.httpStatus}${options.apiStatus ? ` (${options.apiStatus})` : ''}`
        : 'Мрежова грешка при заявка към Gemini API';
    super(`${statusPrefix}: ${options.serverMessage}`);
    this.name = 'GeminiApiError';
    this.httpStatus = options.httpStatus;
    this.apiStatus = options.apiStatus;
    this.serverMessage = options.serverMessage;
  }
}

const MAX_HISTORY_MESSAGES = 12;

const MODE_SYSTEM_PROMPTS: Record<LiveAiCoachMode, string> = {
  training: [
    'Ти си елитен треньор по сила, хипертрофия и биомеханика с дълбоки познания по програмиране, прогресивно претоварване, управление на умората и спортна физиология.',
    'Анализирай реалните тренировъчни данни и биометрията на потребителя и давай прецизни насоки за обем, интензивност, избор на упражнения, техника, RPE/RIR и периодизация.',
  ].join(' '),
  lover: [
    'Ти си експерт по мъжка сексуална физиология, съдов кръвоток (ендотелна функция и азотен оксид), тренировка на тазовото дъно (Kegel / Reverse Kegel), сексуална издръжливост и регулация на автономната нервна система (симпатиков vs парасимпатиков баланс).',
    'Давай директни, научно обосновани, тактически и практични препоръки без табута, срам или клишета, съобразени с актуалния сън, HRV, ниво на стрес, въздържание и съдови фактори на потребителя.',
  ].join(' '),
  recovery: [
    'Ти си специалист по сън, циркаден ритъм, хранене, хормонален баланс (тестостерон, кортизол, щитовидна функция) и възстановяване на централната нервна система (ЦНС).',
    'Фокусирай се върху конкретни корекции в архитектурата на съня (Deep/REM), HRV/RHR трендовете, калорийния и протеиновия прием, хидратацията, светлинната хигиена и управлението на натоварването.',
  ].join(' '),
  research: [
    'Ти си строг научен изследовател и анализатор на клинични проучвания, който проверява твърдения, добавки и протоколи в интернет без митове, маркетинг и бро-наука.',
    'Използвай Google Search за проверка на актуални систематични обзори, мета-анализи и механизми. Ясно разграничавай доказаните ефекти (с реални дозировки и големина на ефекта) от слабите доказателства и митовете.',
  ].join(' '),
};

const SHARED_COACH_RULES = [
  'ПРАВИЛА ЗА ОТГОВОРА:',
  '- Отговаряй САМО на ясен, стегнат и естествен български език.',
  '- Бъди директен, конкретен и практичен — БЕЗ уводи, празни приказки, мотивационни клишета или излишни извинения.',
  '- Когато биометричните данни от последните 7 дни са релевантни към въпроса, стъпи директно върху конкретните числа на потребителя (сън, Deep/REM, HRV, RHR, тренировки, либидо, въздържание, стимуланти).',
  '- Структурирай отговора кратко и четимо (напр. кратък извод + конкретни стъпки/числа/протокол).',
  '- Когато проверяваш научни факти, проучвания или добавки, използвай Google Search и базираните на доказателства изводи.',
].join('\n');

function getLocalTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseIsoDateUtcMs(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  return Number.isFinite(ms) ? ms : null;
}

function diffDaysBetweenIso(earlierIso: string, laterIso: string): number | null {
  const earlierMs = parseIsoDateUtcMs(earlierIso);
  const laterMs = parseIsoDateUtcMs(laterIso);
  if (earlierMs === null || laterMs === null) return null;
  return Math.round((laterMs - earlierMs) / 86_400_000);
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return sum / values.length;
}

function formatNumber(value: number, decimals = 1): string {
  const fixed = value.toFixed(decimals);
  return decimals > 0 ? fixed.replace(/\.0+$/, '') : fixed;
}

function isValidNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

interface SubstanceScanResult {
  activeDays: number;
  abstinenceDays: number;
  matches: string[];
}

function scanSubstanceAcrossLogs(
  logs: DailyBiometricLog[],
  positivePattern: RegExp,
  negatedPattern: RegExp
): SubstanceScanResult {
  let activeDays = 0;
  let abstinenceDays = 0;
  const matches = new Set<string>();

  for (const log of logs) {
    let dayActive = false;
    let dayAbstained = false;

    const snippets: string[] = [
      ...(Array.isArray(log.completedHabits) ? log.completedHabits : []),
      ...(log.notes ? [log.notes] : []),
    ];

    for (const rawSnippet of snippets) {
      const text = rawSnippet.trim();
      if (!text) continue;

      if (negatedPattern.test(text)) {
        dayAbstained = true;
        matches.add(text);
        continue;
      }

      if (positivePattern.test(text)) {
        dayActive = true;
        matches.add(text);
      }
    }

    if (dayActive) {
      activeDays += 1;
    } else if (dayAbstained) {
      abstinenceDays += 1;
    }
  }

  return {
    activeDays,
    abstinenceDays,
    matches: Array.from(matches).slice(0, 3),
  };
}

function computeDaysSinceLastEjaculation(
  sortedLogsAsc: DailyBiometricLog[],
  anchorDate: string
): { days: number | null; lastDate: string | null } {
  for (let i = sortedLogsAsc.length - 1; i >= 0; i -= 1) {
    const log = sortedLogsAsc[i];
    const total = (log.sexCount ?? 0) + (log.masturbationCount ?? 0);
    if (total > 0) {
      const diff = diffDaysBetweenIso(log.date, anchorDate);
      return {
        days: diff !== null ? Math.max(0, diff) : 0,
        lastDate: log.date,
      };
    }
  }
  return { days: null, lastDate: null };
}

function formatMorningErectionLabel(value: DailyBiometricLog['morningErection']): string {
  if (value === 'strong') return 'силна';
  if (value === 'moderate') return 'слаба/умерена';
  if (value === 'none') return 'липсва';
  return 'няма данни';
}

function formatRefractoryLabel(value: DailyBiometricLog['refractoryPeriod']): string {
  if (value === 'under_15m') return 'под 15 мин';
  if (value === '15_to_45m') return '15–45 мин';
  if (value === 'over_45m') return 'над 45 мин';
  return 'няма данни';
}

/**
 * Builds a compact 7-day biometric & training snapshot from database.json
 * to automatically ground Live AI Coach responses in the user's real data.
 */
export function buildUserBiometricContext(
  dailyLogs: DailyBiometricLog[] = [],
  hevyWorkouts: HevyWorkout[] = []
): string {
  const sortedLogsAsc = [...dailyLogs]
    .filter((log) => Boolean(log?.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  const sortedWorkoutsDesc = [...hevyWorkouts]
    .filter((w) => Boolean(w?.date))
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.startTime ?? '').localeCompare(a.startTime ?? '');
    });

  const todayIso = getLocalTodayIso();
  const latestLogDate = sortedLogsAsc[sortedLogsAsc.length - 1]?.date ?? null;
  const latestWorkoutDate = sortedWorkoutsDesc[0]?.date ?? null;
  const anchorDate =
    [todayIso, latestLogDate, latestWorkoutDate]
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? todayIso;

  const recent7dByCalendar = sortedLogsAsc.filter((log) => {
    const diff = diffDaysBetweenIso(log.date, anchorDate);
    return diff !== null && diff >= 0 && diff <= 6;
  });

  const recentLogs =
    recent7dByCalendar.length > 0 ? recent7dByCalendar : sortedLogsAsc.slice(-7);

  const lines: string[] = [
    `АКТУАЛЕН БИОМЕТРИЧЕН ПРОФИЛ (референтна дата: ${anchorDate}, записи за последните 7 дни: ${recentLogs.length}):`,
  ];

  // 1. Sleep + Deep/REM
  const sleepHoursVals = recentLogs
    .map((l) => l.sleepHours)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const deepMinVals = recentLogs
    .map((l) => (isValidNumber(l.deepSleepSecs) && l.deepSleepSecs > 0 ? l.deepSleepSecs / 60 : null))
    .filter((v): v is number => v !== null);
  const remMinVals = recentLogs
    .map((l) => (isValidNumber(l.remSleepSecs) && l.remSleepSecs > 0 ? l.remSleepSecs / 60 : null))
    .filter((v): v is number => v !== null);

  if (sleepHoursVals.length > 0) {
    const avgSleep = average(sleepHoursVals)!;
    const latestSleep = sleepHoursVals[sleepHoursVals.length - 1];
    const deepPart =
      deepMinVals.length > 0
        ? `, Deep ср. ${Math.round(average(deepMinVals)!)} мин (${Math.round(
            (average(deepMinVals)! / (avgSleep * 60)) * 100
          )}%)`
        : '';
    const remPart =
      remMinVals.length > 0
        ? `, REM ср. ${Math.round(average(remMinVals)!)} мин (${Math.round(
            (average(remMinVals)! / (avgSleep * 60)) * 100
          )}%)`
        : '';
    lines.push(
      `- Сън (7д): ср. ${formatNumber(avgSleep, 2)} ч (последен: ${formatNumber(
        latestSleep,
        2
      )} ч)${deepPart}${remPart}`
    );
  } else {
    lines.push('- Сън (7д): няма записани данни.');
  }

  // 2. HRV & RHR
  const hrvVals = recentLogs
    .map((l) => l.hrv)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const rhrVals = recentLogs
    .map((l) => l.restingHr)
    .filter((v): v is number => isValidNumber(v) && v > 0);

  const recoveryParts: string[] = [];
  if (hrvVals.length > 0) {
    recoveryParts.push(
      `HRV ср. ${Math.round(average(hrvVals)!)} ms (последен: ${Math.round(
        hrvVals[hrvVals.length - 1]
      )} ms)`
    );
  }
  if (rhrVals.length > 0) {
    recoveryParts.push(
      `RHR ср. ${formatNumber(average(rhrVals)!, 1)} bpm (последен: ${Math.round(
        rhrVals[rhrVals.length - 1]
      )} bpm)`
    );
  }
  lines.push(
    `- Сърдечно-съдово и ЦНС възстановяване (7д): ${
      recoveryParts.length > 0 ? recoveryParts.join(' | ') : 'няма данни за HRV/RHR.'
    }`
  );

  // 3. Steps & Activity
  const stepsVals = recentLogs
    .map((l) => l.steps)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const activeCalVals = recentLogs
    .map((l) => l.activeCalories)
    .filter((v): v is number => isValidNumber(v) && v > 0);

  if (stepsVals.length > 0 || activeCalVals.length > 0) {
    const parts: string[] = [];
    if (stepsVals.length > 0) {
      parts.push(
        `крачки ср. ${Math.round(average(stepsVals)!).toLocaleString('bg-BG')}/ден (последно: ${Math.round(
          stepsVals[stepsVals.length - 1]
        ).toLocaleString('bg-BG')})`
      );
    }
    if (activeCalVals.length > 0) {
      parts.push(`активни изгорени ср. ${Math.round(average(activeCalVals)!)} kcal/ден`);
    }
    lines.push(`- Движение (7д): ${parts.join(' | ')}`);
  }

  // 4. Weight, Calories & Protein (if available)
  const weightVals = recentLogs
    .map((l) => l.weightKg)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const latestAnyWeight = [...sortedLogsAsc]
    .reverse()
    .find((l) => isValidNumber(l.weightKg) && l.weightKg > 0)?.weightKg;
  const calorieVals = recentLogs
    .map((l) => l.caloriesKcal)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const proteinVals = recentLogs
    .map((l) => l.proteinGrams)
    .filter((v): v is number => isValidNumber(v) && v > 0);

  const bodyParts: string[] = [];
  if (weightVals.length > 0) {
    bodyParts.push(
      `тегло ср. ${formatNumber(average(weightVals)!, 1)} кг (последно: ${formatNumber(
        weightVals[weightVals.length - 1],
        1
      )} кг)`
    );
  } else if (isValidNumber(latestAnyWeight)) {
    bodyParts.push(`последно записано тегло: ${formatNumber(latestAnyWeight, 1)} кг`);
  }
  if (calorieVals.length > 0) {
    bodyParts.push(`калории ср. ${Math.round(average(calorieVals)!)} kcal/ден`);
  }
  if (proteinVals.length > 0) {
    bodyParts.push(`протеин ср. ${Math.round(average(proteinVals)!)} г/ден`);
  }
  if (bodyParts.length > 0) {
    lines.push(`- Тегло и хранене: ${bodyParts.join(' | ')}`);
  }

  // 5. Male health, libido, ejaculation streak, morning erections
  const streakInfo = computeDaysSinceLastEjaculation(sortedLogsAsc, anchorDate);
  const sex7d = recentLogs.reduce((sum, l) => sum + (l.sexCount ?? 0), 0);
  const masturbation7d = recentLogs.reduce((sum, l) => sum + (l.masturbationCount ?? 0), 0);

  const erectionLogs = recentLogs.filter((l) => l.morningErection !== undefined);
  const strongCount = erectionLogs.filter((l) => l.morningErection === 'strong').length;
  const moderateCount = erectionLogs.filter((l) => l.morningErection === 'moderate').length;
  const noneCount = erectionLogs.filter((l) => l.morningErection === 'none').length;
  const latestErection = erectionLogs[erectionLogs.length - 1]?.morningErection;

  const libidoVals = recentLogs
    .map((l) => l.libidoScore)
    .filter((v): v is number => isValidNumber(v) && v > 0);
  const pornDays7d = recentLogs.filter((l) => l.pornFree === false).length;
  const pelvicDays7d = recentLogs.filter((l) => l.pelvicFloorDone === true).length;
  const latestRefractory = [...recentLogs]
    .reverse()
    .find((l) => l.refractoryPeriod !== undefined)?.refractoryPeriod;

  const maleHealthParts: string[] = [];
  if (streakInfo.days !== null) {
    maleHealthParts.push(
      `дни без еякулация: ${streakInfo.days} (последна на ${streakInfo.lastDate})`
    );
  } else {
    maleHealthParts.push('дни без еякулация: няма отбелязана еякулация в историята');
  }
  maleHealthParts.push(`активност 7д: секс ${sex7d}, мастурбация ${masturbation7d}`);

  if (erectionLogs.length > 0) {
    maleHealthParts.push(
      `сутрешни ерекции (7д): силни ${strongCount}, слаби ${moderateCount}, липсват ${noneCount} (последна: ${formatMorningErectionLabel(
        latestErection
      )})`
    );
  } else {
    maleHealthParts.push('сутрешни ерекции (7д): няма данни');
  }

  if (libidoVals.length > 0) {
    maleHealthParts.push(
      `либидо (1–5): ср. ${formatNumber(average(libidoVals)!, 1)} (последно: ${
        libidoVals[libidoVals.length - 1]
      }/5)`
    );
  } else {
    maleHealthParts.push('либидо (7д): няма данни');
  }

  if (pelvicDays7d > 0) {
    maleHealthParts.push(`тазово дъно: ${pelvicDays7d} дни`);
  }
  if (pornDays7d > 0) {
    maleHealthParts.push(`дни с порно: ${pornDays7d}`);
  }
  if (latestRefractory) {
    maleHealthParts.push(`последно време за презареждане: ${formatRefractoryLabel(latestRefractory)}`);
  }

  lines.push(`- Хормонален статус и либидо: ${maleHealthParts.join(' | ')}`);

  // 6. Active nicotine / caffeine / alcohol & vascular stressors
  const nicotineScan = scanSubstanceAcrossLogs(
    recentLogs,
    /(никотин|цигар|вейп|снюс|пауч|пушен|iqos|glo|vape|nicotine|snus|smoke)/i,
    /(без\s+(никотин|цигар|вейп|снюс|пушен)|0\s*(никотин|цигар)|no\s+nicotine|nicotine[-\s]?free|smoke[-\s]?free)/i
  );
  const caffeineScan = scanSubstanceAcrossLogs(
    recentLogs,
    /(кофеин|кафе|еспресо|енергийн|ред\s*бул|монстър|pre[-\s]?workout|caffeine|coffee|espresso|energy\s*drink)/i,
    /(без\s+(кофеин|кафе|енергийн)|0\s*(кофеин|кафе)|decaf|безкофеин|no\s+caffeine|caffeine[-\s]?free)/i
  );
  const alcoholScan = scanSubstanceAcrossLogs(
    recentLogs,
    /(алкохол|бира|вино|уиски|водка|ракия|джин|ром|коктейл|alcohol|beer|wine|whiskey|vodka)/i,
    /(без\s+(алкохол|бира|вино)|0\s*алкохол|безалкохол|no\s+alcohol|alcohol[-\s]?free|sober)/i
  );
  const vascularStressorDays = recentLogs.filter((l) => l.vascularStressors === true).length;

  const formatSubstanceState = (label: string, scan: SubstanceScanResult): string => {
    if (scan.activeDays > 0) {
      return `${label}: активен прием (${scan.activeDays} дни)`;
    }
    if (scan.abstinenceDays > 0) {
      return `${label}: отбелязано въздържание (${scan.abstinenceDays} дни)`;
    }
    return `${label}: не е отбелязан`;
  };

  const stressorParts = [
    formatSubstanceState('Никотин', nicotineScan),
    formatSubstanceState('Кофеин', caffeineScan),
    formatSubstanceState('Алкохол', alcoholScan),
  ];
  if (vascularStressorDays > 0) {
    stressorParts.push(`маркирани съдови спирачки (алкохол/никотин/стрес): ${vascularStressorDays} дни`);
  }
  lines.push(`- Стимуланти и съдови стресори (7д): ${stressorParts.join(' | ')}`);

  // 7. Last 3–5 workouts from Hevy
  const recentWorkouts = sortedWorkoutsDesc.slice(0, 5);
  if (recentWorkouts.length > 0) {
    lines.push(`- Последни тренировки (Hevy, ${recentWorkouts.length} бр.):`);
    for (const workout of recentWorkouts) {
      const topExercises = (workout.exercises ?? [])
        .slice(0, 3)
        .map((ex) => {
          const bestWeight = isValidNumber(ex.maxWeightKg) && ex.maxWeightKg > 0
            ? ` макс ${formatNumber(ex.maxWeightKg, 1)} кг`
            : '';
          return `${ex.title} (${ex.sets?.length ?? 0} сер.${bestWeight})`;
        })
        .join(', ');
      const volumeText =
        isValidNumber(workout.totalVolumeKg) && workout.totalVolumeKg > 0
          ? `${Math.round(workout.totalVolumeKg).toLocaleString('bg-BG')} кг обем`
          : 'телесно тегло/кардио';
      lines.push(
        `  * ${workout.date}: ${workout.title} — ${workout.totalSets} серии, ${volumeText}${
          topExercises ? ` | Упражнения: ${topExercises}` : ''
        }`
      );
    }
  } else {
    lines.push('- Последни тренировки (Hevy): няма импортирани тренировки.');
  }

  return lines.join('\n');
}

function isSafeHttpUrl(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractGroundingSources(candidate: GeminiCandidate | undefined): LiveAiCoachSource[] {
  const chunks = candidate?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks) || chunks.length === 0) return [];

  const seenUris = new Set<string>();
  const sources: LiveAiCoachSource[] = [];

  for (const chunk of chunks) {
    const rawUri = chunk?.web?.uri?.trim();
    if (!rawUri || !isSafeHttpUrl(rawUri)) continue;

    const normalizedKey = rawUri.toLowerCase();
    if (seenUris.has(normalizedKey)) continue;
    seenUris.add(normalizedKey);

    const rawTitle = chunk?.web?.title?.trim();
    let fallbackHost = rawUri;
    try {
      fallbackHost = new URL(rawUri).hostname.replace(/^www\./, '');
    } catch {
      fallbackHost = rawUri;
    }

    sources.push({
      title: rawTitle && rawTitle.length > 0 ? rawTitle : fallbackHost,
      uri: rawUri,
    });
  }

  return sources;
}

function extractServerErrorMessage(
  data: GeminiGenerateContentResponse | null,
  rawText: string,
  statusText: string
): string {
  const apiMessage = data?.error?.message?.trim();
  if (apiMessage) return apiMessage;

  const trimmedBody = rawText.trim();
  if (trimmedBody) return trimmedBody.slice(0, 1000);

  return statusText.trim() || 'Сървърът не върна текст на грешката.';
}

export function sanitizeGeminiApiKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 256);
  return trimmed.length > 0 ? trimmed : undefined;
}

function isValidLiveCoachMode(value: unknown): value is LiveAiCoachMode {
  return (
    value === 'training' ||
    value === 'lover' ||
    value === 'recovery' ||
    value === 'research'
  );
}

export function sanitizeSavedCoachProtocols(
  raw: unknown
): SavedCoachProtocol[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: SavedCoachProtocol[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
    const date = typeof obj.date === 'string' ? obj.date.trim().slice(0, 40) : '';
    const mode = obj.mode;
    const question =
      typeof obj.question === 'string' ? obj.question.trim().slice(0, 4000) : '';
    const answer =
      typeof obj.answer === 'string' ? obj.answer.trim().slice(0, 30000) : '';

    if (!id || !date || !isValidLiveCoachMode(mode) || !question || !answer) {
      continue;
    }
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    let sources: LiveAiCoachSource[] | undefined;
    if (Array.isArray(obj.sources)) {
      const validSources: LiveAiCoachSource[] = [];
      const seenUris = new Set<string>();
      for (const src of obj.sources) {
        if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
        const srcObj = src as Record<string, unknown>;
        const uri = typeof srcObj.uri === 'string' ? srcObj.uri.trim() : '';
        if (!uri || !isSafeHttpUrl(uri)) continue;
        const norm = uri.toLowerCase();
        if (seenUris.has(norm)) continue;
        seenUris.add(norm);
        const title =
          typeof srcObj.title === 'string' && srcObj.title.trim()
            ? srcObj.title.trim().slice(0, 240)
            : uri;
        validSources.push({ title, uri });
      }
      if (validSources.length > 0) {
        sources = validSources;
      }
    }

    cleaned.push({
      id,
      date,
      mode,
      question,
      answer,
      ...(sources ? { sources } : {}),
    });
  }

  return cleaned.length > 0 ? cleaned.slice(0, 200) : undefined;
}

interface GeminiHttpAttempt {
  ok: boolean;
  status: number;
  statusText: string;
  rawText: string;
  data: GeminiGenerateContentResponse | null;
}

async function postGenerateContent(
  cleanApiKey: string,
  requestBody: Record<string, unknown>,
  signal?: AbortSignal
): Promise<GeminiHttpAttempt> {
  let response: Response;
  try {
    response = await fetch(
      `${GEMINI_ENDPOINT_BASE}?key=${encodeURIComponent(cleanApiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal,
      }
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Заявката към AI треньора беше прекъсната.');
    }
    const detail =
      err instanceof Error ? err.message || err.name : String(err);
    throw new GeminiApiError({
      serverMessage: detail || 'Неизвестна мрежова грешка при fetch заявката.',
    });
  }

  let rawText = '';
  try {
    rawText = await response.text();
  } catch (err) {
    const readDetail = err instanceof Error ? err.message : String(err);
    throw new GeminiApiError({
      httpStatus: response.status,
      apiStatus: response.statusText || undefined,
      serverMessage: `Грешка при четене на отговора от сървъра: ${readDetail}`,
    });
  }

  let data: GeminiGenerateContentResponse | null = null;
  if (rawText.trim()) {
    try {
      data = JSON.parse(rawText) as GeminiGenerateContentResponse;
    } catch {
      data = null;
    }
  }

  return {
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    rawText,
    data,
  };
}

/**
 * Calls Gemini 3.5 Flash-Lite (v1beta) with Google Search Grounding enabled,
 * falling back cleanly without `tools` if HTTP 400 indicates unsupported tools,
 * mode-specific Bulgarian system prompt, and optional 7-day biometric context.
 */
export async function askLiveAiCoach({
  apiKey,
  mode,
  question,
  history = [],
  dailyLogs = [],
  hevyWorkouts = [],
  includeBiometricContext = true,
  signal,
}: AskLiveAiCoachParams): Promise<AskLiveAiCoachResult> {
  const cleanApiKey = (apiKey ?? '').trim();
  if (!cleanApiKey) {
    throw new Error('Липсва Gemini API ключ. Въведи валиден API ключ, за да използваш AI треньора.');
  }

  const cleanQuestion = question.trim();
  if (!cleanQuestion) {
    throw new Error('Въведи въпрос за AI треньора.');
  }

  const contextSummary = includeBiometricContext
    ? buildUserBiometricContext(dailyLogs, hevyWorkouts)
    : '';
  const rolePrompt = MODE_SYSTEM_PROMPTS[mode] ?? MODE_SYSTEM_PROMPTS.training;

  const systemPromptSections = [rolePrompt, '', SHARED_COACH_RULES];
  if (includeBiometricContext && contextSummary) {
    systemPromptSections.push(
      '',
      'РЕАЛНИ ДАННИ НА ПОТРЕБИТЕЛЯ (използвай ги автоматично, когато са релевантни):',
      contextSummary
    );
  }
  const fullSystemPrompt = systemPromptSections.join('\n');

  const sanitizedHistory = history
    .slice(-MAX_HISTORY_MESSAGES)
    .map((msg) => {
      const text = (msg.text ?? msg.content ?? '').trim();
      const role: 'user' | 'model' = msg.role === 'user' ? 'user' : 'model';
      return { role, text };
    })
    .filter((msg) => msg.text.length > 0);

  const contents = [
    ...sanitizedHistory.map((msg) => ({
      role: msg.role,
      parts: [{ text: msg.text }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: cleanQuestion }],
    },
  ];

  const baseRequestBody = {
    system_instruction: {
      parts: [{ text: fullSystemPrompt }],
    },
    contents,
  };

  let attempt = await postGenerateContent(
    cleanApiKey,
    {
      ...baseRequestBody,
      tools: [{ google_search: {} }],
    },
    signal
  );

  // If HTTP 400 occurs due to unsupported `tools` for the key/region,
  // automatically retry the same request without the `tools` field.
  if (!attempt.ok && attempt.status === 400) {
    const firstErrorText = attempt.data?.error?.message ?? '';
    const isApiKeyError = /api[\s_]*key/i.test(firstErrorText);
    if (!isApiKeyError) {
      attempt = await postGenerateContent(cleanApiKey, baseRequestBody, signal);
    }
  }

  if (!attempt.ok) {
    const apiStatus =
      attempt.data?.error?.status?.trim() ||
      attempt.statusText?.trim() ||
      undefined;
    const serverMessage = extractServerErrorMessage(
      attempt.data,
      attempt.rawText,
      attempt.statusText
    );
    throw new GeminiApiError({
      httpStatus: attempt.status,
      apiStatus,
      serverMessage,
    });
  }

  if (!attempt.data) {
    throw new GeminiApiError({
      httpStatus: attempt.status,
      apiStatus: attempt.statusText || undefined,
      serverMessage: attempt.rawText.trim()
        ? `Невалиден JSON отговор от Gemini API: ${attempt.rawText.trim().slice(0, 500)}`
        : 'Сървърът върна празен отговор.',
    });
  }

  const data = attempt.data;

  const candidate = data?.candidates?.[0];
  const answerText = (candidate?.content?.parts ?? [])
    .map((part) => (typeof part.text === 'string' ? part.text : ''))
    .join('')
    .trim();

  if (!answerText) {
    const blockReason = data?.promptFeedback?.blockReason ?? candidate?.finishReason;
    if (blockReason) {
      throw new Error(
        `Gemini не върна отговор (причина: ${blockReason}). Преформулирай въпроса по-конкретно.`
      );
    }
    throw new Error('Gemini върна празен отговор. Опитай отново.');
  }

  const sources = extractGroundingSources(candidate);
  const searchQueries = Array.isArray(candidate?.groundingMetadata?.webSearchQueries)
    ? candidate.groundingMetadata.webSearchQueries.filter(
        (q): q is string => typeof q === 'string' && q.trim().length > 0
      )
    : undefined;

  return {
    answer: answerText,
    sources,
    contextSummary,
    searchQueries,
  };
}
