import type {
  DailyBiometricLog,
  HevyWorkout,
  LiveAiCoachMode,
  LocalBrainCategory,
  LocalBrainRule,
  LocalBrainSource,
} from '../types/fitness';

const MAX_LOCAL_BRAIN_RULES = 80;
const MIN_RULE_WEIGHT = 1;
const MAX_RULE_WEIGHT = 20;

const VALID_CATEGORIES = new Set<LocalBrainCategory>([
  'style',
  'biometrics',
  'training',
  'dating',
]);

const VALID_SOURCES = new Set<LocalBrainSource>([
  'chat_local',
  'stats_auto',
  'feedback',
  'manual',
]);

const SHORT_DOMAIN_TOKENS = new Set<string>([
  'hrv',
  'rhr',
  'rem',
  'pr',
  'no',
  'rpe',
  'rir',
  't60',
  '1rm',
  'ns',
  'нс',
  'цнс',
]);

const STOP_WORDS = new Set<string>([
  // Bulgarian stop words
  'аз',
  'ти',
  'той',
  'тя',
  'то',
  'ние',
  'вие',
  'те',
  'мен',
  'мене',
  'ми',
  'ме',
  'му',
  'го',
  'ги',
  'ни',
  'ви',
  'се',
  'си',
  'мой',
  'моя',
  'мое',
  'мои',
  'моята',
  'моето',
  'моите',
  'твой',
  'твоя',
  'за',
  'на',
  'от',
  'до',
  'при',
  'през',
  'под',
  'над',
  'след',
  'преди',
  'към',
  'със',
  'без',
  'като',
  'или',
  'но',
  'че',
  'да',
  'не',
  'ако',
  'когато',
  'където',
  'който',
  'която',
  'което',
  'които',
  'това',
  'този',
  'тази',
  'тези',
  'онзи',
  'онази',
  'онова',
  'как',
  'какво',
  'какъв',
  'каква',
  'защо',
  'кога',
  'къде',
  'колко',
  'съм',
  'сме',
  'сте',
  'бъда',
  'бъде',
  'беше',
  'бяха',
  'имам',
  'има',
  'имаш',
  'може',
  'мога',
  'трябва',
  'искам',
  'само',
  'вече',
  'още',
  'много',
  'малко',
  'повече',
  'най',
  'тук',
  'там',
  'сега',
  'днес',
  'утре',
  'вчера',
  'винаги',
  'никога',
  'добре',
  'моля',
  'запомни',
  // English stop words
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'have',
  'has',
  'had',
  'are',
  'was',
  'were',
  'been',
  'will',
  'would',
  'should',
  'could',
  'can',
  'you',
  'your',
  'yours',
  'mine',
  'about',
  'into',
  'onto',
  'over',
  'under',
  'then',
  'than',
  'when',
  'what',
  'where',
  'which',
  'while',
  'just',
  'very',
  'more',
  'most',
  'some',
  'such',
  'only',
  'also',
  'make',
  'want',
  'please',
  'remember',
  'note',
]);

function clampWeight(raw: unknown, fallback = 4): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.max(MIN_RULE_WEIGHT, Math.min(MAX_RULE_WEIGHT, num)) * 10) / 10;
}

export function extractLocalKeywords(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/[^a-zа-яё0-9\s-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return [];

  const tokens = normalized.split(' ');
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawTok of tokens) {
    const tok = rawTok.replace(/^-+|-+$/g, '');
    if (!tok) continue;
    if (tok.length < 3 && !SHORT_DOMAIN_TOKENS.has(tok)) continue;
    if (/^\d+$/.test(tok)) continue;
    if (STOP_WORDS.has(tok)) continue;
    if (seen.has(tok)) continue;
    seen.add(tok);
    result.push(tok.slice(0, 32));
    if (result.length >= 14) break;
  }

  return result;
}

export function sanitizeLocalBrainRules(raw: unknown): LocalBrainRule[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: LocalBrainRule[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Partial<LocalBrainRule>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 100) : '';
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 420) : '';
    if (!id || !text || seenIds.has(id)) continue;
    seenIds.add(id);

    const category: LocalBrainCategory =
      obj.category && VALID_CATEGORIES.has(obj.category) ? obj.category : 'style';
    const source: LocalBrainSource =
      obj.source && VALID_SOURCES.has(obj.source) ? obj.source : 'manual';

    const rawKeywords = Array.isArray(obj.keywords)
      ? obj.keywords
          .filter((k): k is string => typeof k === 'string')
          .map((k) => k.trim().toLowerCase().slice(0, 32))
          .filter(Boolean)
      : [];
    const keywords =
      rawKeywords.length > 0
        ? Array.from(new Set(rawKeywords)).slice(0, 14)
        : extractLocalKeywords(text);

    const weight = clampWeight(obj.weight, 4);
    const hitsRaw = typeof obj.hits === 'number' && Number.isFinite(obj.hits) ? obj.hits : 0;
    const hits = Math.max(0, Math.floor(hitsRaw));
    const updatedAt =
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 40)
        : new Date().toISOString();

    cleaned.push({
      id,
      text,
      keywords,
      category,
      weight,
      hits,
      updatedAt,
      source,
    });
  }

  if (cleaned.length === 0) return undefined;
  return cleaned
    .sort((a, b) => b.weight - a.weight || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_LOCAL_BRAIN_RULES);
}

function inferCategoryFromText(
  text: string,
  fallbackMode?: LiveAiCoachMode,
): LocalBrainCategory {
  const lower = text.toLowerCase();

  if (
    /(по-кратко|кратко|сбито|без клишета|без вода|директно|тон|формат|списък|таблица|булет|отговаряй|говори ми|стил|concise|shorter|no fluff|bullet|direct|tone)/i.test(
      lower,
    )
  ) {
    return 'style';
  }

  if (
    /(среща|момиче|жена|жени|флирт|реципрочн|пише|чат с|любов|секс|ерекц|либидо|простат|тазово|кегел|еякулац|dating|girl|date|flirt|erection|libido|prostate)/i.test(
      lower,
    )
  ) {
    return 'dating';
  }

  if (
    /(трениров|клек|тяга|лег|набирания|кофич|бокс|спаринг|hevy|серии|повторения|тонаж|обем|тежест|мускул|контуз|рамо|коляно|кръст|делоуд|хипертроф|сила|squat|deadlift|bench|pullup|workout|training|gym|boxing|deload|volume)/i.test(
      lower,
    )
  ) {
    return 'training';
  }

  if (
    /(сън|hrv|rhr|пулс|кофеин|кафе|никотин|алкохол|храна|протеин|калории|алерги|не пия|не ям|добавк|магнез|креатин|цинк|електролит|вода|стрес|кортизол|кодекс|sleep|caffeine|nicotine|alcohol|allergic|protein|calories|hydration)/i.test(
      lower,
    )
  ) {
    return 'biometrics';
  }

  if (fallbackMode === 'training') return 'training';
  if (fallbackMode === 'lover') return 'dating';
  if (fallbackMode === 'recovery') return 'biometrics';
  return 'style';
}

function computeKeywordJaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function findSimilarRuleIndex(
  candidateText: string,
  candidateKeywords: string[],
  rules: LocalBrainRule[],
): number {
  const normCandidate = candidateText.toLowerCase().replace(/\s+/g, ' ').trim();

  let bestIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    const normRule = rule.text.toLowerCase().replace(/\s+/g, ' ').trim();
    if (normRule === normCandidate) return i;
    if (
      normCandidate.length >= 16 &&
      normRule.length >= 16 &&
      (normRule.includes(normCandidate) || normCandidate.includes(normRule))
    ) {
      return i;
    }

    const jaccard = computeKeywordJaccard(candidateKeywords, rule.keywords);
    if (jaccard >= 0.55 && jaccard > bestScore) {
      bestScore = jaccard;
      bestIdx = i;
    }
  }

  return bestIdx;
}

const CHAT_RULE_TRIGGERS: RegExp[] = [
  /(?:^|[\s,.;:!?()\-–])(запомни|запиши си|имай предвид|remember|keep in mind|note that)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(искам да ми отговаряш|отговаряй ми|говори ми|пиши ми|always answer|respond to me|answer me)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(не харесвам|мразя|не обичам|не понасям|избягвай|не искам да|don'?t like|hate when|avoid saying|stop saying)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(при мен работи|при мен действа|действа ми добре|помага ми най-много|works best for me|works for me)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(по-кратко|максимално кратко|без клишета|без вода|без уводи|само конкрет\S*|по-директно|more concise|be shorter|no fluff|no cliches)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(алергичен\S*|имам алергия|не пия|не ям|не ползвам|не тренирам|имам контузия|allergic to|i don'?t drink|i don'?t eat|i have an injury)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(целта ми е|основната ми цел е|фокусът ми е|my goal is|my main goal is)(?:$|[\s,.;:!?()\-–])/i,
];

function cleanExtractedRuleClause(rawClause: string): string {
  let cleaned = rawClause
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[-•*]+\s*/, '');

  cleaned = cleaned.replace(
    /^(моля\s+)?(запомни|запиши си|имай предвид|remember|keep in mind|note)\s*(,?\s*че\s+|that\s+|[:\-–]\s*|\s+)/i,
    '',
  );

  cleaned = cleaned.replace(/^[,;:\-–\s]+/, '').trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export interface LocalChatLearnResult {
  nextRules: LocalBrainRule[];
  learnedRule: LocalBrainRule | null;
  reinforced: boolean;
}

/**
 * 100% local rule extraction from a user chat message (0 API calls).
 */
export function learnFromChatMessageLocally(
  userText: string,
  existingRules: LocalBrainRule[],
  activeMode?: LiveAiCoachMode,
): LocalChatLearnResult {
  const trimmed = userText.trim();
  if (trimmed.length < 8) {
    return { nextRules: existingRules, learnedRule: null, reinforced: false };
  }

  // Split into sentence/clause candidates so we don't save a 5-paragraph question as a single rule
  const rawClauses = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const matchingClauses = rawClauses.filter((clause) =>
    CHAT_RULE_TRIGGERS.some((rx) => rx.test(clause)),
  );

  if (matchingClauses.length === 0) {
    return { nextRules: existingRules, learnedRule: null, reinforced: false };
  }

  const nowIso = new Date().toISOString();
  let workingRules = [...existingRules];
  let primaryRule: LocalBrainRule | null = null;
  let wasReinforced = false;

  for (const rawClause of matchingClauses.slice(0, 2)) {
    const cleanedText = cleanExtractedRuleClause(rawClause).slice(0, 240);
    if (cleanedText.length < 8) continue;

    const keywords = extractLocalKeywords(cleanedText);
    const category = inferCategoryFromText(cleanedText, activeMode);
    const similarIdx = findSimilarRuleIndex(cleanedText, keywords, workingRules);

    if (similarIdx >= 0) {
      const existing = workingRules[similarIdx];
      const mergedKeywords = Array.from(
        new Set([...existing.keywords, ...keywords]),
      ).slice(0, 14);
      const updated: LocalBrainRule = {
        ...existing,
        keywords: mergedKeywords,
        weight: clampWeight(existing.weight + 1.5, existing.weight),
        hits: existing.hits + 1,
        updatedAt: nowIso,
      };
      workingRules[similarIdx] = updated;
      primaryRule = updated;
      wasReinforced = true;
    } else {
      const newRule: LocalBrainRule = {
        id: `brain_chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: cleanedText,
        keywords,
        category,
        weight: 5,
        hits: 1,
        updatedAt: nowIso,
        source: 'chat_local',
      };
      workingRules = [newRule, ...workingRules];
      primaryRule = newRule;
    }
  }

  const finalized = sanitizeLocalBrainRules(workingRules) ?? [];
  return {
    nextRules: finalized,
    learnedRule: primaryRule,
    reinforced: wasReinforced,
  };
}

function parseHmMinutes(hm?: string): number | null {
  if (!hm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

function shiftIsoDate(ymd: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const mon = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${mon}-${d}`;
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((s, n) => s + n, 0) / nums.length;
}

function fmt1(n: number): string {
  return n.toFixed(1).replace(/\.0$/, '');
}

const NICOTINE_RX =
  /(никотин|цигар|вейп|айкос|iqos|снус|пауч|тютюн|nicotine|vape|snus|pouch)/i;
const NICOTINE_NEG_RX =
  /(без\s+(никотин|цигар|вейп|снус)|0\s*никотин|no\s+nicotine)/i;

const CAFFEINE_RX =
  /(кофеин|кафе|еспресо|енергийн|предтрениров|caffeine|coffee|espresso|energy)/i;
const CAFFEINE_NEG_RX =
  /(без\s+(кофеин|кафе)|0\s*(кофеин|кафе)|decaf|no\s+caffeine)/i;

function logMatchesSubstance(
  log: DailyBiometricLog,
  pos: RegExp,
  neg: RegExp,
): boolean {
  const texts = [
    ...(Array.isArray(log.completedHabits) ? log.completedHabits : []),
    ...(log.notes ? [log.notes] : []),
  ];
  for (const t of texts) {
    if (neg.test(t)) return false;
    if (pos.test(t)) return true;
  }
  return false;
}

export interface LocalStatsDiscoveryResult {
  nextRules: LocalBrainRule[];
  discoveredRules: LocalBrainRule[];
  discoveredCount: number;
  analyzedLogsCount: number;
  summary: string;
}

/**
 * Pure local statistical discovery across dailyLogs & hevyWorkouts (0 API calls).
 * Runs when there are >= 7 daily biometric records and updates `source: 'stats_auto'` rules.
 */
export function discoverStatisticalRulesLocally(
  dailyLogs: DailyBiometricLog[],
  hevyWorkouts: HevyWorkout[],
  existingRules: LocalBrainRule[],
): LocalStatsDiscoveryResult {
  const analyzedLogsCount = dailyLogs.length;
  if (analyzedLogsCount < 7) {
    return {
      nextRules: existingRules,
      discoveredRules: [],
      discoveredCount: 0,
      analyzedLogsCount,
      summary: `Необходими са поне 7 дневни записа за локални корелации (текущо: ${analyzedLogsCount}).`,
    };
  }

  const byDate = new Map<string, DailyBiometricLog>();
  for (const log of dailyLogs) {
    byDate.set(log.date, log);
  }

  const nowIso = new Date().toISOString();
  const existingStatsById = new Map<string, LocalBrainRule>();
  for (const r of existingRules) {
    if (r.source === 'stats_auto') {
      existingStatsById.set(r.id, r);
    }
  }

  const makeStatsRule = (params: {
    id: string;
    text: string;
    category: LocalBrainCategory;
    defaultWeight: number;
    extraKeywords?: string[];
  }): LocalBrainRule => {
    const prev = existingStatsById.get(params.id);
    const keywords = Array.from(
      new Set([
        ...extractLocalKeywords(params.text),
        ...(params.extraKeywords ?? []),
      ]),
    ).slice(0, 14);
    return {
      id: params.id,
      text: params.text,
      keywords,
      category: params.category,
      weight: prev ? clampWeight(Math.max(prev.weight, params.defaultWeight)) : params.defaultWeight,
      hits: prev?.hits ?? 0,
      updatedAt: nowIso,
      source: 'stats_auto',
    };
  };

  const discovered: LocalBrainRule[] = [];

  // 1. Early vs Late Caffeine (or caffeine vs clean) -> next-morning HRV & sleep
  const earlyCafNextHrv: number[] = [];
  const lateCafNextHrv: number[] = [];
  const earlyCafNextSleep: number[] = [];
  const lateCafNextSleep: number[] = [];

  for (const log of dailyLogs) {
    const nextLog = byDate.get(shiftIsoDate(log.date, 1));
    if (!nextLog) continue;
    const cafMin = parseHmMinutes(log.lastCaffeineTime);
    const isLateCaf = cafMin !== null && cafMin >= 14 * 60 + 30;
    const isEarlyCaf =
      (cafMin !== null && cafMin < 14 * 60 + 30) ||
      (cafMin === null && !logMatchesSubstance(log, CAFFEINE_RX, CAFFEINE_NEG_RX));

    if (isLateCaf) {
      if (typeof nextLog.hrv === 'number') lateCafNextHrv.push(nextLog.hrv);
      if (typeof nextLog.sleepHours === 'number') lateCafNextSleep.push(nextLog.sleepHours);
    } else if (isEarlyCaf) {
      if (typeof nextLog.hrv === 'number') earlyCafNextHrv.push(nextLog.hrv);
      if (typeof nextLog.sleepHours === 'number') earlyCafNextSleep.push(nextLog.sleepHours);
    }
  }

  const avgEarlyCafHrv = avg(earlyCafNextHrv);
  const avgLateCafHrv = avg(lateCafNextHrv);
  const avgEarlyCafSleep = avg(earlyCafNextSleep);
  const avgLateCafSleep = avg(lateCafNextSleep);

  if (
    earlyCafNextHrv.length >= 2 &&
    lateCafNextHrv.length >= 2 &&
    avgEarlyCafHrv !== null &&
    avgLateCafHrv !== null &&
    Math.abs(avgEarlyCafHrv - avgLateCafHrv) >= 3
  ) {
    const diff = Math.round(avgEarlyCafHrv - avgLateCafHrv);
    const sleepPart =
      avgEarlyCafSleep !== null && avgLateCafSleep !== null
        ? `, а сънят е ${fmt1(avgEarlyCafSleep)}ч срещу ${fmt1(avgLateCafSleep)}ч`
        : '';
    discovered.push(
      makeStatsRule({
        id: 'stats_auto_caffeine_hrv',
        category: 'biometrics',
        defaultWeight: 7,
        extraKeywords: ['кофеин', 'кафе', 'hrv', 'сън', 'следобед'],
        text:
          diff > 0
            ? `Лична статистика: при ранен/без късен кофеин HRV на следващата сутрин е с +${diff} ms по-висок (${Math.round(avgEarlyCafHrv)} vs ${Math.round(avgLateCafHrv)} ms${sleepPart}). Избягвай кофеин след 14:30.`
            : `Лична статистика: късният кофеин засега не сваля HRV (${Math.round(avgLateCafHrv)} vs ${Math.round(avgEarlyCafHrv)} ms${sleepPart}), но следи качеството на съня.`,
      }),
    );
  }

  // 2. Nicotine / Vasoconstrictors vs Clean days -> next-morning HRV & sleep
  const nicHrv: number[] = [];
  const cleanNicHrv: number[] = [];
  const nicSleep: number[] = [];
  const cleanNicSleep: number[] = [];

  for (const log of dailyLogs) {
    const nextLog = byDate.get(shiftIsoDate(log.date, 1)) ?? log;
    const hasNic =
      Boolean(log.lastNicotineTime) ||
      log.vascularStressors === true ||
      logMatchesSubstance(log, NICOTINE_RX, NICOTINE_NEG_RX);
    if (hasNic) {
      if (typeof nextLog.hrv === 'number') nicHrv.push(nextLog.hrv);
      if (typeof nextLog.sleepHours === 'number') nicSleep.push(nextLog.sleepHours);
    } else {
      if (typeof nextLog.hrv === 'number') cleanNicHrv.push(nextLog.hrv);
      if (typeof nextLog.sleepHours === 'number') cleanNicSleep.push(nextLog.sleepHours);
    }
  }

  const avgNicHrv = avg(nicHrv);
  const avgCleanNicHrv = avg(cleanNicHrv);
  const avgNicSleep = avg(nicSleep);
  const avgCleanNicSleep = avg(cleanNicSleep);

  if (
    nicHrv.length >= 2 &&
    cleanNicHrv.length >= 2 &&
    avgNicHrv !== null &&
    avgCleanNicHrv !== null &&
    Math.abs(avgCleanNicHrv - avgNicHrv) >= 3
  ) {
    const diff = Math.round(avgCleanNicHrv - avgNicHrv);
    const sleepDetail =
      avgCleanNicSleep !== null && avgNicSleep !== null
        ? ` (сън ${fmt1(avgCleanNicSleep)}ч vs ${fmt1(avgNicSleep)}ч)`
        : '';
    discovered.push(
      makeStatsRule({
        id: 'stats_auto_nicotine_hrv',
        category: 'biometrics',
        defaultWeight: 7.5,
        extraKeywords: ['никотин', 'съдов', 'кръвоток', 'ерекция', 'hrv', 'сън'],
        text:
          diff > 0
            ? `Лична статистика: в чисти дни без никотин/съдови стресори HRV е с +${diff} ms по-висок (${Math.round(avgCleanNicHrv)} vs ${Math.round(avgNicHrv)} ms)${sleepDetail}.`
            : `Лична статистика: при дни с никотин/стресори средният HRV е ${Math.round(avgNicHrv)} ms срещу ${Math.round(avgCleanNicHrv)} ms в чисти дни${sleepDetail}.`,
      }),
    );
  }

  // 3. Sleep >= 7.5h vs < 6.5h -> Hevy workout tonnage
  const highSleepVolumes: number[] = [];
  const lowSleepVolumes: number[] = [];

  for (const workout of hevyWorkouts) {
    if (!Number.isFinite(workout.totalVolumeKg) || workout.totalVolumeKg <= 0) continue;
    const sameDay = byDate.get(workout.date);
    const prevDay = byDate.get(shiftIsoDate(workout.date, -1));
    const sleepH =
      typeof sameDay?.sleepHours === 'number'
        ? sameDay.sleepHours
        : typeof prevDay?.sleepHours === 'number'
          ? prevDay.sleepHours
          : null;
    if (sleepH === null) continue;
    if (sleepH >= 7.5) {
      highSleepVolumes.push(workout.totalVolumeKg);
    } else if (sleepH < 6.5) {
      lowSleepVolumes.push(workout.totalVolumeKg);
    }
  }

  const avgHighSleepVol = avg(highSleepVolumes);
  const avgLowSleepVol = avg(lowSleepVolumes);

  if (
    highSleepVolumes.length >= 2 &&
    lowSleepVolumes.length >= 2 &&
    avgHighSleepVol !== null &&
    avgLowSleepVol !== null
  ) {
    const pctDiff = Math.round(((avgHighSleepVol - avgLowSleepVol) / avgLowSleepVol) * 100);
    if (Math.abs(pctDiff) >= 5) {
      discovered.push(
        makeStatsRule({
          id: 'stats_auto_sleep_tonnage',
          category: 'training',
          defaultWeight: 7,
          extraKeywords: ['сън', 'тонаж', 'обем', 'hevy', 'тренировка', 'сила'],
          text:
            pctDiff > 0
              ? `Лична статистика: при сън ≥7.5ч средният тренировъчен тонаж е с +${pctDiff}% по-висок (${Math.round(avgHighSleepVol).toLocaleString('bg-BG')} кг vs ${Math.round(avgLowSleepVol).toLocaleString('bg-BG')} кг при <6.5ч сън). Планирай тежките сесии след ≥7.5ч сън.`
              : `Лична статистика: при сън <6.5ч правиш сходен или по-висок тонаж (${Math.round(avgLowSleepVol).toLocaleString('bg-BG')} кг vs ${Math.round(avgHighSleepVol).toLocaleString('bg-BG')} кг) — внимавай за скрита ЦНС преумора.`,
        }),
      );
    }
  }

  // 4. Personal Codex followed vs broken -> sleep & next-morning HRV
  const codexYesHrv: number[] = [];
  const codexNoHrv: number[] = [];
  const codexYesSleep: number[] = [];
  const codexNoSleep: number[] = [];

  for (const log of dailyLogs) {
    if (typeof log.codexFollowed !== 'boolean') continue;
    const nextLog = byDate.get(shiftIsoDate(log.date, 1));
    const hrvVal = typeof nextLog?.hrv === 'number' ? nextLog.hrv : log.hrv;
    const sleepVal =
      typeof nextLog?.sleepHours === 'number' ? nextLog.sleepHours : log.sleepHours;

    if (log.codexFollowed) {
      if (typeof hrvVal === 'number') codexYesHrv.push(hrvVal);
      if (typeof sleepVal === 'number') codexYesSleep.push(sleepVal);
    } else {
      if (typeof hrvVal === 'number') codexNoHrv.push(hrvVal);
      if (typeof sleepVal === 'number') codexNoSleep.push(sleepVal);
    }
  }

  const avgCodexYesHrv = avg(codexYesHrv);
  const avgCodexNoHrv = avg(codexNoHrv);
  const avgCodexYesSleep = avg(codexYesSleep);
  const avgCodexNoSleep = avg(codexNoSleep);

  if (
    (codexYesHrv.length >= 2 && codexNoHrv.length >= 2 && avgCodexYesHrv !== null && avgCodexNoHrv !== null) ||
    (codexYesSleep.length >= 2 && codexNoSleep.length >= 2 && avgCodexYesSleep !== null && avgCodexNoSleep !== null)
  ) {
    const parts: string[] = [];
    if (avgCodexYesHrv !== null && avgCodexNoHrv !== null) {
      const hrvDelta = Math.round(avgCodexYesHrv - avgCodexNoHrv);
      parts.push(
        `HRV ${Math.round(avgCodexYesHrv)} vs ${Math.round(avgCodexNoHrv)} ms (${hrvDelta >= 0 ? '+' : ''}${hrvDelta})`,
      );
    }
    if (avgCodexYesSleep !== null && avgCodexNoSleep !== null) {
      parts.push(
        `сън ${fmt1(avgCodexYesSleep)}ч vs ${fmt1(avgCodexNoSleep)}ч`,
      );
    }
    discovered.push(
      makeStatsRule({
        id: 'stats_auto_codex_impact',
        category: 'biometrics',
        defaultWeight: 6.5,
        extraKeywords: ['кодекс', 'дисциплина', 'hrv', 'сън', 'правила'],
        text: `Лична статистика (Кодекс): в дни със спазен Личен Кодекс показателите са ${parts.join(' и ')} спрямо нарушените дни.`,
      }),
    );
  }

  // 5. Fallback general sleep-HRV baseline rule if >= 7 days have sleep & HRV data
  const sleepValues = dailyLogs
    .map((l) => l.sleepHours)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const hrvValues = dailyLogs
    .map((l) => l.hrv)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  if (sleepValues.length >= 7) {
    const highSleepHrv = dailyLogs
      .filter((l) => typeof l.sleepHours === 'number' && l.sleepHours >= 7.5 && typeof l.hrv === 'number')
      .map((l) => l.hrv as number);
    const lowSleepHrv = dailyLogs
      .filter((l) => typeof l.sleepHours === 'number' && l.sleepHours < 6.5 && typeof l.hrv === 'number')
      .map((l) => l.hrv as number);
    const avgHigh = avg(highSleepHrv);
    const avgLow = avg(lowSleepHrv);

    if (
      highSleepHrv.length >= 2 &&
      lowSleepHrv.length >= 2 &&
      avgHigh !== null &&
      avgLow !== null &&
      Math.abs(avgHigh - avgLow) >= 3
    ) {
      const diff = Math.round(avgHigh - avgLow);
      discovered.push(
        makeStatsRule({
          id: 'stats_auto_sleep_hrv',
          category: 'biometrics',
          defaultWeight: 6.5,
          extraKeywords: ['сън', 'hrv', 'възстановяване', 'нервна система'],
          text: `Лична статистика: при ≥7.5ч сън средният ти HRV е ${Math.round(avgHigh)} ms срещу ${Math.round(avgLow)} ms при <6.5ч сън (${diff >= 0 ? '+' : ''}${diff} ms разлика).`,
        }),
      );
    } else if (discovered.length === 0) {
      const avgSleepAll = avg(sleepValues);
      const avgHrvAll = avg(hrvValues);
      discovered.push(
        makeStatsRule({
          id: 'stats_auto_personal_baseline',
          category: 'biometrics',
          defaultWeight: 5.5,
          extraKeywords: ['база', 'сън', 'hrv', 'възстановяване'],
          text: `Лична база (${analyzedLogsCount} дни): среден сън ${avgSleepAll !== null ? `${fmt1(avgSleepAll)}ч` : 'н/д'}${avgHrvAll !== null ? `, среден HRV ${Math.round(avgHrvAll)} ms` : ''}. Сравнявай дневната умора спрямо тази база.`,
        }),
      );
    }
  }

  const nonStatsRules = existingRules.filter((r) => r.source !== 'stats_auto');
  const merged = sanitizeLocalBrainRules([...discovered, ...nonStatsRules]) ?? [];

  return {
    nextRules: merged,
    discoveredRules: discovered,
    discoveredCount: discovered.length,
    analyzedLogsCount,
    summary:
      discovered.length > 0
        ? `Локално открити/обновени ${discovered.length} статистически урока от ${analyzedLogsCount} дневни записа (0 API).`
        : `Анализирани са ${analyzedLogsCount} записа — добави повече дни с часове за кофеин/никотин, сън и кодекс за по-силен контраст.`,
  };
}

export interface LocalFeedbackResult {
  nextRules: LocalBrainRule[];
  addedRule: LocalBrainRule | null;
  adjustedCount: number;
}

/**
 * Applies 👍/👎 feedback 100% locally: adjusts weights of used rules and
 * optionally records the user's note as a high-priority local rule (0 API calls).
 */
export function applyLocalFeedback(
  aiMessageText: string,
  rating: 'up' | 'down',
  note: string,
  existingRules: LocalBrainRule[],
  options?: {
    usedRuleIds?: string[];
    activeMode?: LiveAiCoachMode;
  },
): LocalFeedbackResult {
  const nowIso = new Date().toISOString();
  const delta = rating === 'up' ? 1.5 : -1.5;
  const usedSet = new Set(options?.usedRuleIds ?? []);
  const messageKeywords = extractLocalKeywords(aiMessageText);

  let adjustedCount = 0;
  let workingRules = existingRules.map((rule) => {
    const isExplicitlyUsed = usedSet.has(rule.id);
    const hasOverlap =
      !isExplicitlyUsed &&
      usedSet.size === 0 &&
      computeKeywordJaccard(messageKeywords, rule.keywords) >= 0.18;

    if (!isExplicitlyUsed && !hasOverlap) return rule;
    adjustedCount += 1;
    return {
      ...rule,
      weight: clampWeight(rule.weight + delta, rule.weight),
      hits: rating === 'up' ? rule.hits + 1 : rule.hits,
      updatedAt: nowIso,
    };
  });

  let addedRule: LocalBrainRule | null = null;
  const cleanNote = note.trim().slice(0, 260);
  if (cleanNote.length >= 4) {
    const formattedNote =
      cleanNote.charAt(0).toUpperCase() + cleanNote.slice(1);
    const keywords = extractLocalKeywords(formattedNote);
    const category = inferCategoryFromText(formattedNote, options?.activeMode);
    const highWeight = rating === 'down' ? 8.5 : 7;
    const similarIdx = findSimilarRuleIndex(formattedNote, keywords, workingRules);

    if (similarIdx >= 0) {
      const prev = workingRules[similarIdx];
      const updated: LocalBrainRule = {
        ...prev,
        text: formattedNote,
        keywords: Array.from(new Set([...prev.keywords, ...keywords])).slice(0, 14),
        weight: clampWeight(Math.max(prev.weight + 2, highWeight), highWeight),
        hits: prev.hits + 1,
        updatedAt: nowIso,
        source: 'feedback',
      };
      workingRules[similarIdx] = updated;
      addedRule = updated;
    } else {
      const newRule: LocalBrainRule = {
        id: `brain_fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: formattedNote,
        keywords,
        category,
        weight: highWeight,
        hits: 1,
        updatedAt: nowIso,
        source: 'feedback',
      };
      workingRules = [newRule, ...workingRules];
      addedRule = newRule;
    }
  }

  return {
    nextRules: sanitizeLocalBrainRules(workingRules) ?? [],
    addedRule,
    adjustedCount,
  };
}

function tokenMatches(queryToken: string, ruleToken: string): boolean {
  if (queryToken === ruleToken) return true;
  if (queryToken.length >= 4 && ruleToken.length >= 4) {
    const prefixLen = Math.min(5, queryToken.length, ruleToken.length);
    return queryToken.slice(0, prefixLen) === ruleToken.slice(0, prefixLen);
  }
  return false;
}

/**
 * Pure local retriever scoring rules by keyword match + weight + recency + mode affinity.
 */
export function retrieveRelevantLocalMemory(
  query: string,
  rules: LocalBrainRule[],
  limit = 6,
  activeMode?: LiveAiCoachMode,
): LocalBrainRule[] {
  if (!Array.isArray(rules) || rules.length === 0 || limit <= 0) return [];

  const queryKeywords = extractLocalKeywords(query);
  const nowMs = Date.now();

  const scored = rules.map((rule) => {
    let keywordScore = 0;
    if (queryKeywords.length > 0 && rule.keywords.length > 0) {
      for (const qTok of queryKeywords) {
        if (rule.keywords.some((rTok) => tokenMatches(qTok, rTok))) {
          keywordScore += 3.2;
        }
      }
    }

    // Style rules always carry a baseline priority so formatting/tone preferences stick
    const styleAlwaysOnBonus =
      rule.category === 'style' ? 1.8 + Math.min(2, rule.weight * 0.15) : 0;

    // Mode affinity bonus
    let modeBonus = 0;
    if (activeMode === 'training' && rule.category === 'training') modeBonus = 1.6;
    if (
      activeMode === 'lover' &&
      (rule.category === 'dating' || rule.category === 'biometrics')
    ) {
      modeBonus = 1.6;
    }
    if (activeMode === 'recovery' && rule.category === 'biometrics') modeBonus = 1.6;

    // Weight bonus
    const weightBonus = rule.weight * 0.45;

    // Recency bonus (up to +1.2 for rules updated recently)
    const parsedMs = Date.parse(rule.updatedAt);
    const ageDays = Number.isFinite(parsedMs)
      ? Math.max(0, (nowMs - parsedMs) / 86_400_000)
      : 30;
    const recencyBonus = Math.max(0, 1.2 - ageDays * 0.04);

    const totalScore =
      keywordScore + styleAlwaysOnBonus + modeBonus + weightBonus + recencyBonus;

    return { rule, totalScore };
  });

  scored.sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      b.rule.weight - a.rule.weight ||
      b.rule.updatedAt.localeCompare(a.rule.updatedAt),
  );

  return scored.slice(0, limit).map((item) => item.rule);
}

const CATEGORY_LABEL_MAP: Record<LocalBrainCategory, string> = {
  style: 'Стил',
  biometrics: 'Биометрия',
  training: 'Тренировки',
  dating: 'Срещи',
};

export function formatLocalMemoryContextBlock(rules: LocalBrainRule[]): string {
  if (!Array.isArray(rules) || rules.length === 0) return '';
  const lines = [
    'НАУЧЕНИ ЛИЧНИ ПРАВИЛА (Локален Мозък, 0 API — спазвай ги стриктно):',
    ...rules.map(
      (r) =>
        `- [${CATEGORY_LABEL_MAP[r.category]} · тежест ${fmt1(r.weight)}] ${r.text}`,
    ),
  ];
  return lines.join('\n');
}
