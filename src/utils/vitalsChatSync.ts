import type {
  IllnessEpisode,
  IntradayHealthCheckin,
  IntradayHealthSource,
  IntradayHealthTrend,
  LocalBrainRule,
} from '../types/fitness';
import type {
  VitalsBaselinesReport,
  VitalsSnapshot,
} from './vitalsTriageEngine';

export interface QuickChipOption {
  id: string;
  label: string;
}

export const QUICK_SYMPTOM_CHIPS: QuickChipOption[] = [
  { id: 'гърло', label: 'Гърло' },
  { id: 'нос/хрема', label: 'Нос / хрема' },
  { id: 'кашлица', label: 'Кашлица' },
  { id: 'втрисане', label: 'Втрисане' },
  { id: 'главоболие', label: 'Главоболие' },
  { id: 'стави/тяло', label: 'Стави / тяло' },
  { id: 'умора', label: 'Силна умора' },
  { id: 'стомах', label: 'Стомах / гадене' },
  { id: 'задух', label: 'Задух / тежест в гърдите' },
];

export const QUICK_ACTION_MED_CHIPS: QuickChipOption[] = [
  { id: 'Вода + електролити', label: 'Вода + електролити' },
  { id: 'Гаргара', label: 'Гаргара със солена вода' },
  { id: 'Чай + мед', label: 'Топъл чай + мед' },
  { id: 'Парацетамол 500мг', label: 'Парацетамол 500мг' },
  { id: 'Ибупрофен 400мг', label: 'Ибупрофен 400мг' },
  { id: 'Спрей за нос', label: 'Спрей за нос' },
  { id: 'Пастили гърло', label: 'Пастили за гърло' },
  { id: 'Почивка / дрямка', label: 'Почивка / дрямка' },
];

export type OtcIngredientGroupId =
  | 'paracetamol'
  | 'ibuprofen'
  | 'aspirin'
  | 'decongestant'
  | 'antibiotic_guard';

export interface OtcIngredientGroup {
  id: OtcIngredientGroupId;
  labelBg: string;
  minIntervalHours: number;
  maxDailyDoses: number;
  maxConsecutiveDays?: number;
  aliases: string[];
  guidanceBg: string;
}

export const OTC_INGREDIENT_GROUPS: OtcIngredientGroup[] = [
  {
    id: 'paracetamol',
    labelBg: 'Парацетамол (ацетаминофен)',
    minIntervalHours: 4,
    maxDailyDoses: 4,
    aliases: [
      'парацетамол',
      'paracetamol',
      'acetaminophen',
      'панадол',
      'panadol',
      'тайлол',
      'tylol',
      'фервекс',
      'fervex',
      'колдрекс',
      'coldrex',
      'грипекс',
      'gripex',
      'терафлу',
      'theraflu',
      'ефералган',
      'efferalgan',
      'упсарин п',
      'комбигрип',
    ],
    guidanceBg:
      'Тайлол Хот, Фервекс, Колдрекс, Панадол и Терафлу съдържат ПАРАЦЕТАМОЛ. Не ги комбинирай заедно и пази поне 4–6 часа интервал (макс. дневна доза по листовка, без алкохол).',
  },
  {
    id: 'ibuprofen',
    labelBg: 'Ибупрофен (НСПВС)',
    minIntervalHours: 6,
    maxDailyDoses: 3,
    aliases: [
      'ибупрофен',
      'ibuprofen',
      'нурофен',
      'nurofen',
      'миг-400',
      'миг 400',
      'mig 400',
      'миг400',
      'бруфен',
      'brufen',
      'ибупром',
      'ibuprom',
      'адвал',
      'advil',
    ],
    guidanceBg:
      'Ибупрофен / Нурофен / МИГ-400 са НСПВС: приемай след храна с вода, пази поне 6–8 часа между приеми и не комбинирай с Аспирин или други НСПВС.',
  },
  {
    id: 'aspirin',
    labelBg: 'Аспирин / Ацетилсалицилова киселина (НСПВС)',
    minIntervalHours: 6,
    maxDailyDoses: 3,
    aliases: [
      'аспирин',
      'aspirin',
      'упсарин',
      'upsarin',
      'ацетизал',
      'ацетилсалицил',
    ],
    guidanceBg:
      'Аспирин / Упсарин са НСПВС — не ги смесвай с Ибупрофен/Нурофен заради риск за стомаха; винаги проверявай листовката.',
  },
  {
    id: 'decongestant',
    labelBg: 'Деконгестант спрей за нос (ксилометазолин/оксиметазолин)',
    minIntervalHours: 6,
    maxDailyDoses: 3,
    maxConsecutiveDays: 4,
    aliases: [
      'олинт',
      'olynth',
      'ксилометазолин',
      'xylometazoline',
      'назик',
      'nasic',
      'муконазал',
      'виброцил',
      'отривин',
      'otrivin',
      'спрей за нос',
      'капки за нос',
    ],
    guidanceBg:
      'Спрейовете за отпушване на нос (ксилометазолин и др.) не се ползват повече от 3–5 поредни дни заради риск от привикване (медикаментозен ринит). За чести промивки ползвай физиологичен/солен разтвор.',
  },
  {
    id: 'antibiotic_guard',
    labelBg: 'Антибиотик (само по лекарска рецепта)',
    minIntervalHours: 12,
    maxDailyDoses: 2,
    aliases: [
      'антибиотик',
      'аугментин',
      'амоксицилин',
      'азитромицин',
      'сумамед',
      'зинат',
      'клацид',
      'оспамокс',
      'амоксиклав',
      'antibiotic',
    ],
    guidanceBg:
      'НИКОГА не започвай антибиотик без преглед и рецепта от лекар — при вирусни инфекции антибиотиците не помагат и натоварват микробиома и черния дроб.',
  },
];

export type SafetyAlertSeverity = 'danger' | 'warning' | 'info';

export interface TreatmentSafetyAlert {
  id: string;
  severity: SafetyAlertSeverity;
  code:
    | 'duplicate_ingredient'
    | 'short_interval'
    | 'nsaid_stack'
    | 'daily_dose_high'
    | 'decongestant_duration'
    | 'antibiotic_caution'
    | 'vitals_red_flag'
    | 'worsening_trend';
  titleBg: string;
  detailBg: string;
}

export interface TreatmentSafetyReport {
  hasDanger: boolean;
  hasWarning: boolean;
  alerts: TreatmentSafetyAlert[];
  detectedActiveGroupsToday: OtcIngredientGroupId[];
}

export interface ExtractedChatCheckinResult {
  shouldLog: boolean;
  confidence: 'high' | 'medium' | 'low';
  checkin: IntradayHealthCheckin;
  matchedSignals: string[];
}

export interface IntradayTimelineSummary {
  dateKey: string;
  count: number;
  firstCheckin: IntradayHealthCheckin | null;
  latestCheckin: IntradayHealthCheckin | null;
  tempTrajectoryBg: string | null;
  feelingTrajectoryBg: string | null;
  latestTempC: number | null;
  peakTempC: number | null;
  latestFeelingScore: number | null;
  latestTrend: IntradayHealthTrend | null;
  uniqueSymptomsToday: string[];
  uniqueActionsOrMedsToday: string[];
  consecutiveWorseCount: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TRENDS = new Set<IntradayHealthTrend>(['better', 'same', 'worse']);
const VALID_SOURCES = new Set<IntradayHealthSource>([
  'quick_bar',
  'chat_auto',
  'triage',
]);

export const MAX_INTRADAY_CHECKINS = 300;

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function getLocalTodayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimeHm(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Safely sanitizes an unknown intradayHealthCheckins array from database.json.
 * Guarantees 100% backward compatibility with older database.json files.
 */
export function sanitizeIntradayHealthCheckins(
  raw: unknown,
): IntradayHealthCheckin[] | undefined {
  if (!Array.isArray(raw)) return undefined;

  const deduped = new Map<string, IntradayHealthCheckin>();
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;

    const rawTs =
      typeof obj.timestampIso === 'string' && obj.timestampIso.trim()
        ? obj.timestampIso.trim()
        : '';
    const parsedDate = rawTs ? new Date(rawTs) : null;
    const timestampIso =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : new Date().toISOString();

    const date =
      typeof obj.date === 'string' && ISO_DATE_RE.test(obj.date.trim())
        ? obj.date.trim()
        : getLocalTodayDateKey(new Date(timestampIso));

    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 80)
        : `ihc_${date}_${i}_${Math.floor(new Date(timestampIso).getTime() / 1000)}`;

    const trend = VALID_TRENDS.has(obj.trend as IntradayHealthTrend)
      ? (obj.trend as IntradayHealthTrend)
      : undefined;

    const rawScore = Number(obj.feelingScore1to10);
    const feelingScore1to10 =
      obj.feelingScore1to10 !== undefined &&
      obj.feelingScore1to10 !== null &&
      Number.isFinite(rawScore) &&
      rawScore >= 1 &&
      rawScore <= 10
        ? Math.round(rawScore)
        : undefined;

    const rawTemp = Number(obj.tempC);
    const tempC =
      obj.tempC !== undefined &&
      obj.tempC !== null &&
      Number.isFinite(rawTemp) &&
      rawTemp >= 34 &&
      rawTemp <= 43
        ? round1(rawTemp)
        : undefined;

    const rawRhr = Number(obj.rhr);
    const rhr =
      obj.rhr !== undefined &&
      obj.rhr !== null &&
      Number.isFinite(rawRhr) &&
      rawRhr >= 30 &&
      rawRhr <= 220
        ? Math.round(rawRhr)
        : undefined;

    const rawSpo2 = Number(obj.spo2Percent);
    const spo2Percent =
      obj.spo2Percent !== undefined &&
      obj.spo2Percent !== null &&
      Number.isFinite(rawSpo2) &&
      rawSpo2 >= 70 &&
      rawSpo2 <= 100
        ? Math.round(rawSpo2)
        : undefined;

    const symptoms = Array.isArray(obj.symptoms)
      ? Array.from(
          new Set(
            obj.symptoms
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 60)),
          ),
        ).slice(0, 14)
      : [];

    const takenActionsOrMeds = Array.isArray(obj.takenActionsOrMeds)
      ? Array.from(
          new Set(
            obj.takenActionsOrMeds
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 80)),
          ),
        ).slice(0, 14)
      : [];

    const note =
      typeof obj.note === 'string' && obj.note.trim()
        ? obj.note.trim().slice(0, 600)
        : undefined;

    const source: IntradayHealthSource = VALID_SOURCES.has(
      obj.source as IntradayHealthSource,
    )
      ? (obj.source as IntradayHealthSource)
      : 'quick_bar';

    deduped.set(id, {
      id,
      timestampIso,
      date,
      ...(trend ? { trend } : {}),
      ...(feelingScore1to10 !== undefined ? { feelingScore1to10 } : {}),
      ...(tempC !== undefined ? { tempC } : {}),
      ...(rhr !== undefined ? { rhr } : {}),
      ...(spo2Percent !== undefined ? { spo2Percent } : {}),
      symptoms,
      takenActionsOrMeds,
      ...(note ? { note } : {}),
      source,
    });
  }

  const sorted = Array.from(deduped.values())
    .sort((a, b) => a.timestampIso.localeCompare(b.timestampIso))
    .slice(-MAX_INTRADAY_CHECKINS);

  return sorted.length > 0 ? sorted : [];
}

/**
 * Matches an item string (medicine name or free text) against known OTC active ingredient groups.
 */
export function detectOtcIngredientGroups(text: string): OtcIngredientGroup[] {
  const lower = text.toLowerCase();
  return OTC_INGREDIENT_GROUPS.filter((group) =>
    group.aliases.some((alias) => lower.includes(alias)),
  );
}

const SYMPTOM_EXTRACTION_RULES: Array<{ label: string; patterns: RegExp[] }> = [
  {
    label: 'гърло',
    patterns: [/гърло/i, /преглъщ/i, /дращи/i, /сливиц/i, /пресипн/i],
  },
  {
    label: 'нос/хрема',
    patterns: [/хрема/i, /запушен нос/i, /тече.*нос/i, /кихам/i, /синус/i],
  },
  {
    label: 'кашлица',
    patterns: [/кашлиц/i, /кашлям/i, /храчк/i],
  },
  {
    label: 'втрисане',
    patterns: [/втрис/i, /тресе ме/i, /студени тръпки/i],
  },
  {
    label: 'главоболие',
    patterns: [/главобол/i, /боли.*глава/i, /мигрен/i, /тежи.*глава/i],
  },
  {
    label: 'стави/тяло',
    patterns: [/став/i, /боли.*тяло/i, /мускулн.*болк/i, /кърши ме/i, /ломоти/i],
  },
  {
    label: 'умора',
    patterns: [/умор/i, /отпадн/i, /изтощ/i, /нямам сили/i, /разбит/i, /смазан/i],
  },
  {
    label: 'стомах',
    patterns: [/стомах/i, /гаден/i, /гади ми/i, /повръщ/i, /диари/i, /разстройств/i],
  },
  {
    label: 'задух',
    patterns: [/задух/i, /не ми стига въздух/i, /болка в гърд/i, /стяга.*гърд/i, /тежест в гърд/i],
  },
];

const ACTION_MED_EXTRACTION_RULES: Array<{ label: string; patterns: RegExp[] }> = [
  {
    label: 'Парацетамол',
    patterns: [/парацетамол(?:\s*\d+\s*(?:мг|mg))?/i, /paracetamol(?:\s*\d+\s*mg)?/i, /панадол/i, /panadol/i, /ефералган/i],
  },
  {
    label: 'Тайлол Хот (парацетамол)',
    patterns: [/тайлол\s*хот/i, /tylol\s*hot/i, /тайлол/i],
  },
  {
    label: 'Фервекс (парацетамол)',
    patterns: [/фервекс/i, /fervex/i],
  },
  {
    label: 'Колдрекс (парацетамол)',
    patterns: [/колдрекс/i, /coldrex/i],
  },
  {
    label: 'Терафлу (парацетамол)',
    patterns: [/терафлу/i, /theraflu/i],
  },
  {
    label: 'Грипекс (парацетамол)',
    patterns: [/грипекс/i, /gripex/i],
  },
  {
    label: 'Ибупрофен',
    patterns: [/ибупрофен(?:\s*\d+\s*(?:мг|mg))?/i, /ibuprofen(?:\s*\d+\s*mg)?/i, /нурофен/i, /nurofen/i, /миг[\s-]?400/i, /бруфен/i],
  },
  {
    label: 'Аспирин',
    patterns: [/аспирин/i, /aspirin/i, /упсарин/i, /upsarin/i],
  },
  {
    label: 'Спрей за нос',
    patterns: [/спрей за нос/i, /капки за нос/i, /олинт/i, /olynth/i, /ксилометазолин/i, /назик/i, /отривин/i],
  },
  {
    label: 'Пастили гърло',
    patterns: [/пастил/i, /стрепсилс/i, /тантум/i, /трахизан/i, /спрей за гърло/i],
  },
  {
    label: 'Гаргара',
    patterns: [/гаргара/i],
  },
  {
    label: 'Вода + електролити',
    patterns: [/електролит/i, /пих.*вода/i, /много вода/i, /рехидрат/i],
  },
  {
    label: 'Чай + мед',
    patterns: [/чай/i, /лайка/i, /джинджифил/i],
  },
  {
    label: 'Почивка / дрямка',
    patterns: [/дрямк/i, /поспах/i, /легнах/i, /почивам/i],
  },
];

/**
 * Parses a natural-language Bulgarian message from chat and extracts structured
 * intraday health signals (tempC, RHR, SpO2, trend, feeling 1-10, symptoms, meds/actions).
 */
export function extractCheckinFromChatMessage(
  rawText: string,
  nowIso: string = new Date().toISOString(),
  dateKey?: string,
): ExtractedChatCheckinResult {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const resolvedDate = dateKey ?? getLocalTodayDateKey(new Date(nowIso));
  const matchedSignals: string[] = [];

  // 1. Body temperature (35.0 – 42.5 °C)
  let tempC: number | undefined;
  const tempMatches = [
    /(?:темп(?:ература)?|т\s*=|вдигнах|съм\s+с|съм\s+на)?\s*(3[5-9]|4[0-2])[.,](\d)\s*(?:°\s*c|°|градус|темп)?/i,
    /(3[5-9]|4[0-2])[.,](\d)\s*(?:°\s*c|°|c\b|градус)/i,
  ];
  for (const re of tempMatches) {
    const m = text.match(re);
    if (m) {
      const val = Number(`${m[1]}.${m[2]}`);
      if (val >= 35.0 && val <= 42.5) {
        // Avoid matching weights or unrelated numbers if no context at all (35.0–42.5 is fairly specific, still guard against "38 кг" or "37.5 км")
        const matchEnd = (m.index ?? 0) + m[0].length;
        const trailing = text.slice(matchEnd, matchEnd + 8).toLowerCase();
        if (!/^\s*(?:кг|kg|км|km|см|cm|лв|eur|€|%)/i.test(trailing)) {
          tempC = round1(val);
          matchedSignals.push(`температура ${tempC}°C`);
          break;
        }
      }
    }
  }

  // 2. SpO2 (75–100%)
  let spo2Percent: number | undefined;
  const spo2Match = text.match(/(?:spo2|кислород|сатурац\w*)\s*(?:е|ми е|=|:)?\s*(\d{2,3})\s*%?/i);
  if (spo2Match) {
    const val = Number(spo2Match[1]);
    if (val >= 75 && val <= 100) {
      spo2Percent = Math.round(val);
      matchedSignals.push(`SpO2 ${spo2Percent}%`);
    }
  }

  // 3. Resting Heart Rate (RHR)
  let rhr: number | undefined;
  const rhrMatch = text.match(/(?:пулс\w*|rhr)\s*(?:е|ми е|=|:)?\s*(\d{2,3})\s*(?:bpm|уд)?/i);
  if (rhrMatch) {
    const val = Number(rhrMatch[1]);
    if (val >= 35 && val <= 200) {
      rhr = Math.round(val);
      matchedSignals.push(`пулс ${rhr} bpm`);
    }
  }

  // 4. Feeling score 1–10 (e.g. "4/10", "оценка 6 от 10")
  let feelingScore1to10: number | undefined;
  const scoreMatch =
    text.match(/\b(10|[1-9])\s*\/\s*10\b/) ??
    text.match(/(?:чувствам\s+се|оценка|състояние)\s+(?:на\s+)?(10|[1-9])\s*(?:от\s*10)/i);
  if (scoreMatch) {
    const val = Number(scoreMatch[1]);
    if (val >= 1 && val <= 10) {
      feelingScore1to10 = val;
      matchedSignals.push(`усещане ${val}/10`);
    }
  }

  // 5. Trend ('better' | 'same' | 'worse')
  let trend: IntradayHealthTrend | undefined;
  if (
    /по-зле|влошав|по-тежко|по-силно ме боли|качи се|вдигна се|още по-разбит|зле съм|много зле/i.test(
      lower,
    )
  ) {
    trend = 'worse';
    matchedSignals.push('тренд: по-зле');
  } else if (
    /по-добре|подобряв|отпусна|падна.*темп|спада.*темп|минава|по-леко|свеж съм|по-свеж/i.test(
      lower,
    )
  ) {
    trend = 'better';
    matchedSignals.push('тренд: по-добре');
  } else if (
    /същото|без промяна|няма промяна|все така|нито по-добре/i.test(lower)
  ) {
    trend = 'same';
    matchedSignals.push('тренд: същото');
  }

  // 6. Symptoms
  const symptoms: string[] = [];
  for (const rule of SYMPTOM_EXTRACTION_RULES) {
    if (rule.patterns.some((p) => p.test(text))) {
      symptoms.push(rule.label);
    }
  }
  if (symptoms.length > 0) {
    matchedSignals.push(`симптоми: ${symptoms.join(', ')}`);
  }

  // 7. Taken actions / OTC meds (avoid logging meds if user is ONLY asking a hypothetical question without saying they took it, unless clearly stated; wait — we distinguish "пих/взех/приех" vs "мога ли да пия/мисля да пия")
  const isAskingAboutMedOnly =
    /(?:мога ли да|да пия ли|да взема ли|мисля да пия|мисля да взема|безопасно ли е да пия)/i.test(
      lower,
    ) && !/(?:пих|взех|приех|изпих|пръснах|смуках|направих гаргара)/i.test(lower);

  const takenActionsOrMeds: string[] = [];
  if (!isAskingAboutMedOnly) {
    for (const rule of ACTION_MED_EXTRACTION_RULES) {
      const m = rule.patterns.map((p) => text.match(p)).find(Boolean);
      if (m) {
        // Keep exact mg dosage if mentioned (e.g. "Парацетамол 500мг")
        const rawMatched = m[0].trim();
        const doseMatch = rawMatched.match(/(\d{3,4})\s*(?:мг|mg)/i);
        const label = doseMatch
          ? `${rule.label} ${doseMatch[1]}мг`
          : rule.label;
        if (!takenActionsOrMeds.includes(label)) {
          takenActionsOrMeds.push(label);
        }
      }
    }
  }
  if (takenActionsOrMeds.length > 0) {
    matchedSignals.push(`прието: ${takenActionsOrMeds.join(', ')}`);
  }

  const hasExplicitHealthMetrics =
    tempC !== undefined || spo2Percent !== undefined || rhr !== undefined;
  const signalCount =
    (hasExplicitHealthMetrics ? 2 : 0) +
    (symptoms.length > 0 ? 2 : 0) +
    (takenActionsOrMeds.length > 0 ? 2 : 0) +
    (trend ? 1 : 0) +
    (feelingScore1to10 !== undefined ? 1 : 0);

  const shouldLog = signalCount >= 2;
  const confidence: 'high' | 'medium' | 'low' =
    signalCount >= 4 ? 'high' : signalCount >= 2 ? 'medium' : 'low';

  const checkin: IntradayHealthCheckin = {
    id: `ihc_chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestampIso: nowIso,
    date: resolvedDate,
    ...(trend ? { trend } : {}),
    ...(feelingScore1to10 !== undefined ? { feelingScore1to10 } : {}),
    ...(tempC !== undefined ? { tempC } : {}),
    ...(rhr !== undefined ? { rhr } : {}),
    ...(spo2Percent !== undefined ? { spo2Percent } : {}),
    symptoms,
    takenActionsOrMeds,
    note: text.slice(0, 320),
    source: 'chat_auto',
  };

  return {
    shouldLog,
    confidence,
    checkin,
    matchedSignals,
  };
}

/**
 * Evaluates OTC treatment safety (duplicate active ingredients across brands,
 * short dosing intervals, NSAID stacking, prolonged nasal spray use, antibiotic caution)
 * and vitals red flags across intraday check-ins + an optional candidate message/action.
 */
export function evaluateTreatmentSafety(
  allCheckins: IntradayHealthCheckin[],
  candidateTextOrItems: string | string[] = '',
  nowMs: number = Date.now(),
): TreatmentSafetyReport {
  const alerts: TreatmentSafetyAlert[] = [];
  const addedCodes = new Set<string>();
  const addAlert = (alert: TreatmentSafetyAlert) => {
    const key = `${alert.code}:${alert.titleBg}`;
    if (addedCodes.has(key)) return;
    addedCodes.add(key);
    alerts.push(alert);
  };

  const todayKey = getLocalTodayDateKey(new Date(nowMs));
  const sorted = [...allCheckins].sort((a, b) =>
    a.timestampIso.localeCompare(b.timestampIso),
  );
  const last24h = sorted.filter((c) => {
    const ts = new Date(c.timestampIso).getTime();
    return Number.isFinite(ts) && nowMs - ts <= 24 * 60 * 60 * 1000 && ts <= nowMs + 60_000;
  });
  const todayCheckins = sorted.filter((c) => c.date === todayKey);

  // Collect historical OTC group events in last 24h
  type MedEvent = {
    group: OtcIngredientGroup;
    rawLabel: string;
    tsMs: number;
    date: string;
  };
  const events24h: MedEvent[] = [];
  for (const ci of last24h) {
    const tsMs = new Date(ci.timestampIso).getTime();
    for (const item of ci.takenActionsOrMeds) {
      const groups = detectOtcIngredientGroups(item);
      for (const g of groups) {
        events24h.push({ group: g, rawLabel: item, tsMs, date: ci.date });
      }
    }
  }

  // Candidate items (either currently selected chips or a new chat message asking/stating a med)
  const candidateStrings = Array.isArray(candidateTextOrItems)
    ? candidateTextOrItems
    : candidateTextOrItems.trim()
      ? [candidateTextOrItems.trim()]
      : [];

  const candidateGroups: Array<{ group: OtcIngredientGroup; rawLabel: string }> = [];
  for (const str of candidateStrings) {
    const lowerStr = str.toLowerCase();
    for (const g of detectOtcIngredientGroups(str)) {
      const matchedAlias = g.aliases.find((alias) => lowerStr.includes(alias));
      const shortLabel =
        str.length <= 36
          ? str
          : matchedAlias
            ? matchedAlias.charAt(0).toUpperCase() + matchedAlias.slice(1)
            : g.labelBg;
      candidateGroups.push({ group: g, rawLabel: shortLabel });
    }
  }

  // 1. Antibiotic guard (in check-ins or candidate text)
  const hasAntibiotic =
    events24h.some((e) => e.group.id === 'antibiotic_guard') ||
    candidateGroups.some((c) => c.group.id === 'antibiotic_guard');
  if (hasAntibiotic) {
    addAlert({
      id: 'alert_antibiotic_guard',
      severity: 'danger',
      code: 'antibiotic_caution',
      titleBg: 'Внимание: Антибиотик само по лекарска рецепта',
      detailBg:
        'Не започвай самолечение с антибиотик без лекарски преглед. При вирусни настинки и грип антибиотиците не действат и носят ненужни странични ефекти.',
    });
  }

  // 2. Check duplicate active ingredient / short interval (history + candidate)
  const allGroupsToInspect: OtcIngredientGroupId[] = [
    'paracetamol',
    'ibuprofen',
    'aspirin',
  ];

  for (const groupId of allGroupsToInspect) {
    const groupMeta = OTC_INGREDIENT_GROUPS.find((g) => g.id === groupId)!;
    const pastForGroup = events24h.filter((e) => e.group.id === groupId);
    const candForGroup = candidateGroups.filter((c) => c.group.id === groupId);

    // Case A: Candidate overlaps with a recently taken item of the same active ingredient
    if (candForGroup.length > 0 && pastForGroup.length > 0) {
      const latestPast = pastForGroup[pastForGroup.length - 1];
      const hoursSince = Math.max(0, (nowMs - latestPast.tsMs) / (1000 * 60 * 60));
      if (hoursSince < groupMeta.minIntervalHours) {
        const hrsText =
          hoursSince < 1
            ? `${Math.max(1, Math.round(hoursSince * 60))} мин`
            : `${round1(hoursSince)} ч`;
        addAlert({
          id: `alert_dup_cand_${groupId}`,
          severity: 'danger',
          code: 'duplicate_ingredient',
          titleBg: `Опасно дублиране: ${groupMeta.labelBg}`,
          detailBg: `Вече си приел „${latestPast.rawLabel}“ преди ${hrsText}. Новият прием („${candForGroup[0].rawLabel}“) съдържа същата активна съставка — изчакай поне ${groupMeta.minIntervalHours} ч и провери листовката!`,
        });
      }
    }

    // Case B: Two recorded intakes in last 24h closer than minIntervalHours
    for (let i = 1; i < pastForGroup.length; i += 1) {
      const prev = pastForGroup[i - 1];
      const curr = pastForGroup[i];
      const diffHours = (curr.tsMs - prev.tsMs) / (1000 * 60 * 60);
      if (diffHours < groupMeta.minIntervalHours) {
        addAlert({
          id: `alert_short_${groupId}`,
          severity: 'danger',
          code: 'short_interval',
          titleBg: `Кратък интервал при ${groupMeta.labelBg}`,
          detailBg: `Записани са „${prev.rawLabel}“ (${formatTimeHm(new Date(prev.tsMs).toISOString())}) и „${curr.rawLabel}“ (${formatTimeHm(new Date(curr.tsMs).toISOString())}) за под ${groupMeta.minIntervalHours} ч. ${groupMeta.guidanceBg}`,
        });
        break;
      }
    }

    // Case C: Multiple products in the same candidate selection with the same active ingredient
    if (candForGroup.length >= 2) {
      addAlert({
        id: `alert_same_batch_${groupId}`,
        severity: 'danger',
        code: 'duplicate_ingredient',
        titleBg: `Дублирана активна съставка: ${groupMeta.labelBg}`,
        detailBg: groupMeta.guidanceBg,
      });
    }

    // Case D: Daily dose count approaching/exceeding max
    const total24h = pastForGroup.length + (candForGroup.length > 0 ? 1 : 0);
    if (total24h >= groupMeta.maxDailyDoses) {
      addAlert({
        id: `alert_daily_cap_${groupId}`,
        severity: 'warning',
        code: 'daily_dose_high',
        titleBg: `Достигнат 24-часов праг за ${groupMeta.labelBg} (${total24h} приема)`,
        detailBg: `За последните 24 ч се събират ${total24h} приема от групата на ${groupMeta.labelBg}. Не превишавай максималната дневна доза по листовка.`,
      });
    }
  }

  // 3. NSAID stacking (Ibuprofen + Aspirin within 8 hours)
  const ibuEvents = [
    ...events24h.filter((e) => e.group.id === 'ibuprofen').map((e) => e.tsMs),
    ...(candidateGroups.some((c) => c.group.id === 'ibuprofen') ? [nowMs] : []),
  ];
  const aspEvents = [
    ...events24h.filter((e) => e.group.id === 'aspirin').map((e) => e.tsMs),
    ...(candidateGroups.some((c) => c.group.id === 'aspirin') ? [nowMs] : []),
  ];
  if (ibuEvents.length > 0 && aspEvents.length > 0) {
    const closePair = ibuEvents.some((t1) =>
      aspEvents.some((t2) => Math.abs(t1 - t2) <= 8 * 60 * 60 * 1000),
    );
    if (closePair) {
      addAlert({
        id: 'alert_nsaid_stack',
        severity: 'danger',
        code: 'nsaid_stack',
        titleBg: 'Не смесвай две НСПВС лекарства (Ибупрофен + Аспирин)',
        detailBg:
          'Ибупрофен/Нурофен и Аспирин принадлежат към един и същ клас (НСПВС). Комбинирането им увеличава риска от стомашно дразнене и странични ефекти.',
      });
    }
  }

  // 4. Nasal decongestant consecutive days (>3–4 days)
  const decongestantDates = new Set<string>();
  for (const ci of sorted) {
    const ts = new Date(ci.timestampIso).getTime();
    if (!Number.isFinite(ts) || nowMs - ts > 7 * 24 * 60 * 60 * 1000) continue;
    if (
      ci.takenActionsOrMeds.some((item) =>
        detectOtcIngredientGroups(item).some((g) => g.id === 'decongestant'),
      )
    ) {
      decongestantDates.add(ci.date);
    }
  }
  if (candidateGroups.some((c) => c.group.id === 'decongestant')) {
    decongestantDates.add(todayKey);
  }
  if (decongestantDates.size >= 4) {
    addAlert({
      id: 'alert_decongestant_days',
      severity: 'warning',
      code: 'decongestant_duration',
      titleBg: `Спрей за нос в ${decongestantDates.size} дни от последната седмица`,
      detailBg:
        'Деконгестантите (ксилометазолин и др.) не бива да се ползват над 3–5 поредни дни заради риск от привикване. Премини на физиологичен/морски солен разтвор.',
    });
  }

  // 5. Vitals Red Flags across today's check-ins + candidate text
  const candidateExtracted = candidateStrings.length
    ? extractCheckinFromChatMessage(candidateStrings.join(' '), new Date(nowMs).toISOString(), todayKey)
    : null;

  const inspectList = [
    ...todayCheckins,
    ...(candidateExtracted ? [candidateExtracted.checkin] : []),
  ];

  const maxTempToday = inspectList.reduce<number | null>(
    (acc, ci) =>
      ci.tempC !== undefined ? (acc === null ? ci.tempC : Math.max(acc, ci.tempC)) : acc,
    null,
  );
  const minSpo2Today = inspectList.reduce<number | null>(
    (acc, ci) =>
      ci.spo2Percent !== undefined
        ? acc === null
          ? ci.spo2Percent
          : Math.min(acc, ci.spo2Percent)
        : acc,
    null,
  );
  const maxRhrToday = inspectList.reduce<number | null>(
    (acc, ci) =>
      ci.rhr !== undefined ? (acc === null ? ci.rhr : Math.max(acc, ci.rhr)) : acc,
    null,
  );
  const hasBreathingRedFlag = inspectList.some((ci) =>
    ci.symptoms.some((s) => /задух|гърд/i.test(s)),
  );

  if (maxTempToday !== null && maxTempToday >= 39.0) {
    addAlert({
      id: 'alert_temp_redflag',
      severity: 'danger',
      code: 'vitals_red_flag',
      titleBg: `Висока температура (${maxTempToday.toFixed(1)}°C) — лекарска консултация`,
      detailBg:
        'Температура ≥ 39.0°C изисква стриктен покой, хидратация и консултация с лекар (особено ако не спада или е придружена от втрисане/задух).',
    });
  }
  if (minSpo2Today !== null && minSpo2Today < 94) {
    addAlert({
      id: 'alert_spo2_redflag',
      severity: 'danger',
      code: 'vitals_red_flag',
      titleBg: `Нисък кислород SpO2 (${minSpo2Today}%) — спешна проверка`,
      detailBg:
        'Повтори измерването на топъл пръст в покой. Ако SpO2 остава под 94% или имаш задух, потърси незабавно лекарска помощ.',
    });
  }
  if (hasBreathingRedFlag) {
    addAlert({
      id: 'alert_breath_redflag',
      severity: 'danger',
      code: 'vitals_red_flag',
      titleBg: 'Отбелязан задух или тежест в гърдите',
      detailBg:
        'Задухът и болката/стягането в гърдите са червен флаг. Не тренирай и потърси медицински преглед.',
    });
  }
  if (maxRhrToday !== null && maxRhrToday >= 110) {
    addAlert({
      id: 'alert_rhr_redflag',
      severity: 'warning',
      code: 'vitals_red_flag',
      titleBg: `Висок пулс в покой (${maxRhrToday} bpm)`,
      detailBg:
        'Пулс ≥ 110 bpm в покой често съпровожда температура, дехидратация или инфекция. Спри физическото натоварване, пий вода + електролити и при сърцебиене се консултирай с лекар.',
    });
  }

  // 6. Worsening trend across >=2 consecutive check-ins today
  let consecutiveWorse = 0;
  for (let i = todayCheckins.length - 1; i >= 0; i -= 1) {
    if (todayCheckins[i].trend === 'worse') {
      consecutiveWorse += 1;
    } else if (todayCheckins[i].trend) {
      break;
    }
  }
  if (consecutiveWorse >= 2) {
    addAlert({
      id: 'alert_worsening_trend',
      severity: 'warning',
      code: 'worsening_trend',
      titleBg: `Поредно влошаване днес (${consecutiveWorse} чекина подред)`,
      detailBg:
        'Динамиката през деня върви надолу. Премини на пълен покой (без зала), следи температурата на всеки 3–4 ч и при влошаване към вечерта се свържи с лекар.',
    });
  }

  const detectedActiveGroupsToday = Array.from(
    new Set(
      events24h
        .filter((e) => e.date === todayKey)
        .map((e) => e.group.id),
    ),
  );

  return {
    hasDanger: alerts.some((a) => a.severity === 'danger'),
    hasWarning: alerts.some((a) => a.severity === 'warning'),
    alerts,
    detectedActiveGroupsToday,
  };
}

/**
 * Computes a concise daytime progression summary for a given YYYY-MM-DD date.
 */
export function summarizeIntradayTimeline(
  allCheckins: IntradayHealthCheckin[],
  dateKey: string = getLocalTodayDateKey(),
): IntradayTimelineSummary {
  const dayItems = [...allCheckins]
    .filter((c) => c.date === dateKey)
    .sort((a, b) => a.timestampIso.localeCompare(b.timestampIso));

  const firstCheckin = dayItems[0] ?? null;
  const latestCheckin = dayItems[dayItems.length - 1] ?? null;

  const tempPoints = dayItems.filter((c) => c.tempC !== undefined);
  let tempTrajectoryBg: string | null = null;
  if (tempPoints.length >= 2) {
    const firstT = tempPoints[0];
    const lastT = tempPoints[tempPoints.length - 1];
    const delta = round1(lastT.tempC! - firstT.tempC!);
    const deltaLabel = delta > 0 ? `+${delta}°C` : `${delta}°C`;
    tempTrajectoryBg = `${firstT.tempC!.toFixed(1)}°C (${formatTimeHm(firstT.timestampIso)}) → ${lastT.tempC!.toFixed(1)}°C (${formatTimeHm(lastT.timestampIso)}) [${deltaLabel}]`;
  } else if (tempPoints.length === 1) {
    tempTrajectoryBg = `${tempPoints[0].tempC!.toFixed(1)}°C (${formatTimeHm(tempPoints[0].timestampIso)})`;
  }

  const feelingPoints = dayItems.filter((c) => c.feelingScore1to10 !== undefined);
  let feelingTrajectoryBg: string | null = null;
  if (feelingPoints.length >= 2) {
    const f1 = feelingPoints[0];
    const f2 = feelingPoints[feelingPoints.length - 1];
    feelingTrajectoryBg = `${f1.feelingScore1to10}/10 (${formatTimeHm(f1.timestampIso)}) → ${f2.feelingScore1to10}/10 (${formatTimeHm(f2.timestampIso)})`;
  } else if (feelingPoints.length === 1) {
    feelingTrajectoryBg = `${feelingPoints[0].feelingScore1to10}/10 (${formatTimeHm(feelingPoints[0].timestampIso)})`;
  }

  const latestTempC =
    tempPoints.length > 0 ? tempPoints[tempPoints.length - 1].tempC! : null;
  const peakTempC =
    tempPoints.length > 0
      ? Math.max(...tempPoints.map((t) => t.tempC!))
      : null;
  const latestFeelingScore =
    feelingPoints.length > 0
      ? feelingPoints[feelingPoints.length - 1].feelingScore1to10!
      : null;

  const trendPoints = dayItems.filter((c) => Boolean(c.trend));
  const latestTrend =
    trendPoints.length > 0 ? trendPoints[trendPoints.length - 1].trend! : null;

  let consecutiveWorseCount = 0;
  for (let i = dayItems.length - 1; i >= 0; i -= 1) {
    if (dayItems[i].trend === 'worse') consecutiveWorseCount += 1;
    else if (dayItems[i].trend) break;
  }

  const uniqueSymptomsToday = Array.from(
    new Set(dayItems.flatMap((c) => c.symptoms)),
  );
  const uniqueActionsOrMedsToday = Array.from(
    new Set(dayItems.flatMap((c) => c.takenActionsOrMeds)),
  );

  return {
    dateKey,
    count: dayItems.length,
    firstCheckin,
    latestCheckin,
    tempTrajectoryBg,
    feelingTrajectoryBg,
    latestTempC,
    peakTempC,
    latestFeelingScore,
    latestTrend,
    uniqueSymptomsToday,
    uniqueActionsOrMedsToday,
    consecutiveWorseCount,
  };
}

const TREND_LABEL_BG: Record<IntradayHealthTrend, string> = {
  better: 'по-добре',
  same: 'същото',
  worse: 'по-зле',
};

/**
 * Formats a compact, token-efficient context block of today's intraday health check-ins
 * and active safety alerts for Gemini API and the browser-local brain.
 */
export function formatIntradayHealthContextBlock(
  allCheckins: IntradayHealthCheckin[] = [],
  dateKey: string = getLocalTodayDateKey(),
  maxChars = 650,
): string {
  const summary = summarizeIntradayTimeline(allCheckins, dateKey);
  if (summary.count === 0) return '';

  const safety = evaluateTreatmentSafety(allCheckins);
  const dayItems = [...allCheckins]
    .filter((c) => c.date === dateKey)
    .sort((a, b) => a.timestampIso.localeCompare(b.timestampIso))
    .slice(-5);

  const lines: string[] = [
    `ПОЧАСОВА ХРОНОЛОГИЯ ДНЕС (${dateKey}, ${summary.count} чекина):`,
  ];

  if (summary.tempTrajectoryBg) {
    lines.push(`- Темп. динамика: ${summary.tempTrajectoryBg}`);
  }
  if (summary.feelingTrajectoryBg) {
    lines.push(`- Самочувствие: ${summary.feelingTrajectoryBg}`);
  }
  if (summary.uniqueSymptomsToday.length > 0) {
    lines.push(`- Симптоми днес: ${summary.uniqueSymptomsToday.join(', ')}`);
  }
  if (summary.uniqueActionsOrMedsToday.length > 0) {
    lines.push(`- Приети лекарства/мерки днес: ${summary.uniqueActionsOrMedsToday.join(', ')}`);
  }

  for (const ci of dayItems) {
    const parts: string[] = [formatTimeHm(ci.timestampIso)];
    if (ci.trend) parts.push(TREND_LABEL_BG[ci.trend]);
    if (ci.feelingScore1to10 !== undefined) parts.push(`${ci.feelingScore1to10}/10`);
    if (ci.tempC !== undefined) parts.push(`${ci.tempC.toFixed(1)}°C`);
    if (ci.rhr !== undefined) parts.push(`RHR ${ci.rhr}`);
    if (ci.spo2Percent !== undefined) parts.push(`SpO2 ${ci.spo2Percent}%`);
    if (ci.takenActionsOrMeds.length > 0) {
      parts.push(`прието: ${ci.takenActionsOrMeds.slice(0, 3).join('+')}`);
    }
    lines.push(`  • ${parts.join(' | ')}`);
  }

  if (safety.alerts.length > 0) {
    lines.push(
      `- СИГНАЛИ БЕЗОПАСНОСТ: ${safety.alerts.map((a) => a.titleBg).join(' ; ')}`,
    );
  }

  const joined = lines.join('\n');
  return joined.length <= maxChars ? joined : `${joined.slice(0, maxChars - 1)}…`;
}

export interface LocalBrowserHealthReplyParams {
  userMessage: string;
  vitalsSnapshot: VitalsSnapshot;
  baselines: VitalsBaselinesReport;
  intradayCheckins: IntradayHealthCheckin[];
  illnessEpisodes?: IllnessEpisode[];
  localBrainRules?: LocalBrainRule[];
  todayKey?: string;
  nowMs?: number;
}

export interface LocalBrowserHealthReplyResult {
  answerBg: string;
  safetyReport: TreatmentSafetyReport;
  matchedBrainRulesCount: number;
}

/**
 * 100% browser-local TypeScript health & treatment advisor (0 API, ZERO Ollama).
 * Combines today's Vitals + 14-day baselines + hourly intraday check-ins +
 * OTC treatment safety guard + user's LocalBrainRules.
 */
export function generateLocalBrowserHealthReply(
  params: LocalBrowserHealthReplyParams,
): LocalBrowserHealthReplyResult {
  const {
    userMessage,
    vitalsSnapshot,
    baselines,
    intradayCheckins,
    illnessEpisodes = [],
    localBrainRules = [],
    todayKey = getLocalTodayDateKey(),
    nowMs = Date.now(),
  } = params;

  const q = userMessage.trim().toLowerCase();
  const summary = summarizeIntradayTimeline(intradayCheckins, todayKey);
  const safetyReport = evaluateTreatmentSafety(intradayCheckins, userMessage, nowMs);
  const activeEpisode = illnessEpisodes.find(
    (ep) => ep.status === 'active' || ep.status === 'recovering',
  );

  // Find relevant local brain health/biometrics rules
  const matchedRules = localBrainRules
    .filter((r) => {
      if (r.domain !== 'health' && r.category !== 'biometrics') return false;
      const hay = `${r.text} ${r.keywords.join(' ')}`.toLowerCase();
      const qTokens = q.split(/[\s,.;:!?()]+/).filter((t) => t.length >= 4);
      return qTokens.some((tok) => hay.includes(tok));
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2);

  const sections: string[] = [];

  // 1. Immediate Safety Alerts (highest priority — always top of reply)
  if (safetyReport.alerts.length > 0) {
    const alertLines = safetyReport.alerts.map((a) => {
      const icon = a.severity === 'danger' ? '🚨' : '⚠️';
      return `${icon} **${a.titleBg}**: ${a.detailBg}`;
    });
    sections.push(alertLines.join('\n'));
  }

  // 2. Current state & hourly progression
  const stateBits: string[] = [];
  const effectiveTemp = summary.latestTempC ?? vitalsSnapshot.bodyTempC ?? null;
  if (summary.tempTrajectoryBg) {
    stateBits.push(`Температура днес: ${summary.tempTrajectoryBg}`);
  } else if (effectiveTemp !== null) {
    stateBits.push(`Температура: ${effectiveTemp.toFixed(1)}°C`);
  }
  if (summary.feelingTrajectoryBg) {
    stateBits.push(`Усещане: ${summary.feelingTrajectoryBg}`);
  }
  if (baselines.rhrDeltaBpm !== null && baselines.rhrDeltaBpm >= 4) {
    stateBits.push(`RHR е +${baselines.rhrDeltaBpm} bpm над 14-дневната ти база`);
  }
  if (baselines.hrvDropPercent !== null && baselines.hrvDropPercent <= -15) {
    stateBits.push(`HRV е спаднал с ${Math.abs(baselines.hrvDropPercent)}%`);
  }
  if (activeEpisode) {
    stateBits.push(
      `Активен епизод от ${activeEpisode.startDate} (${activeEpisode.primaryClassification})`,
    );
  }

  if (stateBits.length > 0) {
    sections.push(`📊 **Картина в момента**: ${stateBits.join(' • ')}.`);
  }

  // 3. Intent-tailored concrete guidance
  const asksAboutGym =
    /тренир|зала|бокс|бяган|тичан|кардио|лостов|тежест/i.test(q);
  const asksAboutMeds =
    /парацетамол|ибупрофен|нурофен|тайлол|фервекс|колдрекс|аспирин|спрей|хапч|лекарств|антибиотик|пия ли|мога ли да пия/i.test(
      q,
    );
  const asksAboutFoodHydration =
    /ям|храна|пия|вода|чай|електролит|витамин|добавк/i.test(q);
  const hasBelowNeckOrFever =
    (effectiveTemp !== null && effectiveTemp >= 37.3) ||
    summary.uniqueSymptomsToday.some((s) =>
      /втрисане|стави|кашлица|задух|стомах/i.test(s),
    ) ||
    /втрис|стави|кашлиц|задух|температур/i.test(q);

  if (asksAboutGym) {
    if (hasBelowNeckOrFever || summary.consecutiveWorseCount >= 2 || safetyReport.hasDanger) {
      sections.push(
        `🏋️ **Зала / тренировка („Правило на врата“)**: Днес е **пълен покой** — при температура ≥ 37.3°C, втрисане, болки по тялото или влошаване, тренировката забавя имунния отговор и натоварва сърцето. Върни се към лека сесия едва след **24–48 часа без температура** и когато RHR/HRV се върнат близо до 14-дневната ти база.`,
      );
    } else if (summary.uniqueSymptomsToday.length > 0) {
      sections.push(
        `🏋️ **Зала / тренировка**: Симптомите изглеждат леки/над врата — ако нямаш температура и пулсът е нормален, ограничи се до 20–30 мин спокойна разходка или мобилност (без тежки щанги и без спаринг).`,
      );
    } else {
      sections.push(
        `🏋️ **Зала / тренировка**: Няма отчетена температура или тежки симптоми. Провери RHR и съня — ако RHR е под +4 bpm над базата и се чувстваш стабилен (≥7/10), можеш да направиш умерена тренировка (RPE 6–7).`,
      );
    }
  }

  if (asksAboutMeds && !safetyReport.hasDanger) {
    const takenTodayText =
      summary.uniqueActionsOrMedsToday.length > 0
        ? `До момента днес си отбелязал: ${summary.uniqueActionsOrMedsToday.join(', ')}. `
        : '';
    sections.push(
      `💊 **Безопасност на лекарствата (OTC)**: ${takenTodayText}При температура над 38.0°C или силна болка безрецептурните опции са парацетамол (на поне 4–6 ч) ИЛИ ибупрофен след храна (на поне 6–8 ч). Внимавай с комбинираните прахчета (Тайлол Хот / Фервекс / Колдрекс съдържат парацетамол) и винаги проверявай листовката. Никога не вземай антибиотик без рецепта.`,
    );
  }

  if (asksAboutFoodHydration || (!asksAboutGym && !asksAboutMeds)) {
    const actionSteps: string[] = [];
    actionSteps.push(
      'Хидратация: 500 мл вода с щипка сол/електролити + топъл билков чай през следващите 2 часа.',
    );
    if (summary.uniqueSymptomsToday.includes('гърло') || /гърло/i.test(q)) {
      actionSteps.push(
        'За гърлото: топла гаргара със солена вода (½ ч.л. сол в чаша вода) на всеки 3–4 часа и пастили без да прекаляваш със захарта.',
      );
    }
    if (summary.uniqueSymptomsToday.includes('нос/хрема') || /нос|хрема/i.test(q)) {
      actionSteps.push(
        'За носа: промивки с физиологичен/морски солен разтвор и овлажнен въздух в стаята.',
      );
    }
    if (hasBelowNeckOrFever) {
      actionSteps.push(
        'Покой & сън: отмени тренировката, хапни лека топла храна (бульон/протеин + въглехидрати) и планирай 8.5–9 ч сън.',
      );
    } else {
      actionSteps.push(
        'Следващ чекин: измери отново температурата и пулса след 3–4 часа, за да проследим дали трендът се обръща нагоре.',
      );
    }
    sections.push(
      `✅ **План за следващите 3–4 часа (без рецептурни лекарства)**:\n${actionSteps.map((s) => `• ${s}`).join('\n')}`,
    );
  }

  // 4. Personal Local Brain memory hit (if any)
  if (matchedRules.length > 0) {
    sections.push(
      `🧠 **От твоя локален мозък**: ${matchedRules.map((r) => r.text).join(' | ')}`,
    );
  }

  sections.push(
    `_Генерирано 100% локално в браузъра (0 API) върху твоите Vitals и почасови чекини. При влошаване, температура ≥ 39°C, SpO2 < 94% или задух се обърни към лекар._`,
  );

  return {
    answerBg: sections.join('\n\n'),
    safetyReport,
    matchedBrainRulesCount: matchedRules.length,
  };
}
