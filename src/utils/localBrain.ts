import type {
  BrainIqHistoryPoint,
  BrainTelemetry,
  DailyBiometricLog,
  DiaryState,
  ExpertDomain,
  ExpertDomainSelection,
  HevyWorkout,
  LiveAiCoachMode,
  LocalBrainCategory,
  LocalBrainDomain,
  LocalBrainRule,
  LocalBrainSource,
  WebAutoLearnSettings,
  WebKnowledgeItem,
} from '../types/fitness';
import type { WebKnowledgeStats } from './imageVault';
import { sanitizeBackgroundLearningConfig } from './learningSessionProgress';

const MIN_RULE_WEIGHT = 1;
const MAX_RULE_WEIGHT = 50;
const NEAR_DUPLICATE_JACCARD_THRESHOLD = 0.8;

const VALID_CATEGORIES = new Set<LocalBrainCategory>([
  'style',
  'biometrics',
  'training',
  'dating',
]);

const VALID_DOMAINS = new Set<LocalBrainDomain>([
  'sport',
  'health',
  'sexology_love',
  'style',
]);

const VALID_SOURCES = new Set<LocalBrainSource>([
  'chat_local',
  'chat_auto',
  'stats_auto',
  'feedback',
  'manual',
  'gemini_mentor',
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
  'vo2',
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

export const DEFAULT_BRAIN_TELEMETRY: BrainTelemetry = {
  thumbsUp: 0,
  thumbsDown: 0,
  visualAnalysesCount: 0,
  geminiConsultationsCount: 0,
  iqHistory: [],
};

export const DEFAULT_WEB_AUTO_LEARN_SETTINGS: WebAutoLearnSettings = {
  enabled: true,
  backgroundIntervalHours: 2,
  autoResearchInChat: true,
  autoAskGeminiWhenUnsure: true,
  customTopics: [],
};

export function categoryToDomain(category: LocalBrainCategory): LocalBrainDomain {
  switch (category) {
    case 'training':
      return 'sport';
    case 'biometrics':
      return 'health';
    case 'dating':
      return 'sexology_love';
    case 'style':
    default:
      return 'style';
  }
}

export function domainToCategory(domain: LocalBrainDomain): LocalBrainCategory {
  switch (domain) {
    case 'sport':
      return 'training';
    case 'health':
      return 'biometrics';
    case 'sexology_love':
      return 'dating';
    case 'style':
    default:
      return 'style';
  }
}

export function resolveRuleDomain(rule: Pick<LocalBrainRule, 'domain' | 'category'>): LocalBrainDomain {
  if (rule.domain && VALID_DOMAINS.has(rule.domain)) return rule.domain;
  return categoryToDomain(rule.category);
}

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
    if (result.length >= 16) break;
  }

  return result;
}

export function computeKeywordJaccard(a: string[], b: string[]): number {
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

/**
 * Sanitizes localBrainRules with NO hard upper count limit.
 * Merges ONLY near-identical duplicates (Jaccard >= 0.80 or identical normalized text),
 * preserving the richer wording and summing weight & hits.
 */
export function sanitizeLocalBrainRules(raw: unknown): LocalBrainRule[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: LocalBrainRule[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Partial<LocalBrainRule>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 100) : '';
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 480) : '';
    if (!id || !text || seenIds.has(id)) continue;
    seenIds.add(id);

    const rawDomain = obj.domain && VALID_DOMAINS.has(obj.domain) ? obj.domain : undefined;
    const rawCategory = obj.category && VALID_CATEGORIES.has(obj.category) ? obj.category : undefined;
    const domain: LocalBrainDomain = rawDomain ?? (rawCategory ? categoryToDomain(rawCategory) : 'style');
    const category: LocalBrainCategory = rawCategory ?? domainToCategory(domain);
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
        ? Array.from(new Set(rawKeywords)).slice(0, 16)
        : extractLocalKeywords(text);

    const weight = clampWeight(obj.weight, 4);
    const hitsRaw = typeof obj.hits === 'number' && Number.isFinite(obj.hits) ? obj.hits : 0;
    const hits = Math.max(0, Math.floor(hitsRaw));
    const usedCount =
      typeof obj.usedCount === 'number' && Number.isFinite(obj.usedCount) && obj.usedCount >= 0
        ? Math.floor(obj.usedCount)
        : undefined;
    const lastUsedAt =
      typeof obj.lastUsedAt === 'string' && obj.lastUsedAt.trim()
        ? obj.lastUsedAt.trim().slice(0, 40)
        : undefined;
    const verified = obj.verified === true;
    const updatedAt =
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 40)
        : new Date().toISOString();

    cleaned.push({
      id,
      text,
      keywords,
      category,
      domain,
      weight,
      hits,
      ...(usedCount !== undefined ? { usedCount } : {}),
      ...(lastUsedAt !== undefined ? { lastUsedAt } : {}),
      verified,
      updatedAt,
      source,
    });
  }

  if (cleaned.length === 0) return undefined;
  return cleaned.sort(
    (a, b) =>
      Number(Boolean(b.verified)) - Number(Boolean(a.verified)) ||
      b.weight - a.weight ||
      b.updatedAt.localeCompare(a.updatedAt),
  );
}

export function sanitizeBrainTelemetry(raw: unknown): BrainTelemetry | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<BrainTelemetry>;
  const toInt = (v: unknown): number => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  };

  const iqHistoryRaw = Array.isArray(obj.iqHistory) ? obj.iqHistory : [];
  const byDate = new Map<string, BrainIqHistoryPoint>();
  for (const pt of iqHistoryRaw) {
    if (!pt || typeof pt !== 'object') continue;
    const p = pt as Partial<BrainIqHistoryPoint>;
    if (typeof p.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.date.trim())) continue;
    if (typeof p.iq !== 'number' || !Number.isFinite(p.iq)) continue;
    byDate.set(p.date.trim(), {
      date: p.date.trim(),
      iq: Math.max(80, Math.min(220, Math.round(p.iq))),
    });
  }
  const iqHistory = Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-180);

  return {
    thumbsUp: toInt(obj.thumbsUp),
    thumbsDown: toInt(obj.thumbsDown),
    visualAnalysesCount: toInt(obj.visualAnalysesCount),
    geminiConsultationsCount: toInt(obj.geminiConsultationsCount),
    ...(iqHistory.length > 0 ? { iqHistory } : {}),
  };
}

export function sanitizeWebAutoLearnSettings(raw: unknown): WebAutoLearnSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<WebAutoLearnSettings>;
  const intervalRaw =
    typeof obj.backgroundIntervalHours === 'number' && Number.isFinite(obj.backgroundIntervalHours)
      ? Math.max(0.5, Math.min(24, obj.backgroundIntervalHours))
      : 2;
  const customTopics = Array.isArray(obj.customTopics)
    ? Array.from(
        new Set(
          obj.customTopics
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim().slice(0, 120))
            .filter(Boolean),
        ),
      ).slice(0, 40)
    : undefined;
  const lastAutoSyncDate =
    typeof obj.lastAutoSyncDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.lastAutoSyncDate.trim())
      ? obj.lastAutoSyncDate.trim()
      : undefined;

  const validLearningSources = new Set(['science', 'youtube', 'reddit', 'stackexchange']);
  const enabledLearningSources = Array.isArray(obj.enabledLearningSources)
    ? Array.from(
        new Set(
          obj.enabledLearningSources.filter(
            (s): s is 'science' | 'youtube' | 'reddit' | 'stackexchange' =>
              typeof s === 'string' && validLearningSources.has(s),
          ),
        ),
      )
    : undefined;

  const crawlCursors: Record<string, number> = {};
  if (obj.crawlCursors && typeof obj.crawlCursors === 'object' && !Array.isArray(obj.crawlCursors)) {
    let cursorCount = 0;
    for (const [k, v] of Object.entries(obj.crawlCursors)) {
      if (cursorCount >= 2000) break;
      const key = k.trim().toLowerCase().slice(0, 140);
      const num = typeof v === 'number' ? v : Number(v);
      if (!key || !Number.isFinite(num) || num < 1) continue;
      crawlCursors[key] = Math.min(500, Math.floor(num));
      cursorCount += 1;
    }
  }

  const backgroundLearningConfig = sanitizeBackgroundLearningConfig(obj.backgroundLearningConfig);

  return {
    enabled: obj.enabled !== false,
    backgroundIntervalHours: intervalRaw,
    autoResearchInChat: obj.autoResearchInChat !== false,
    autoAskGeminiWhenUnsure: obj.autoAskGeminiWhenUnsure !== false,
    ...(lastAutoSyncDate ? { lastAutoSyncDate } : {}),
    ...(customTopics && customTopics.length > 0 ? { customTopics } : {}),
    ...(enabledLearningSources && enabledLearningSources.length > 0
      ? { enabledLearningSources }
      : {}),
    ...(Object.keys(crawlCursors).length > 0 ? { crawlCursors } : {}),
    ...(backgroundLearningConfig ? { backgroundLearningConfig } : {}),
  };
}

function inferDomainFromText(
  text: string,
  fallbackMode?: LiveAiCoachMode | ExpertDomainSelection,
): LocalBrainDomain {
  const lower = text.toLowerCase();

  if (
    /(по-кратко|кратко|сбито|без клишета|без вода|директно|тон|формат|списък|таблица|булет|отговаряй|говори ми|стил|concise|shorter|no fluff|bullet|direct|tone)/i.test(
      lower,
    )
  ) {
    return 'style';
  }

  if (
    /(среща|момиче|жена|жени|с нея|партньор|флирт|реципрочн|пише ми|чат с|любов|отношени|привличан|граници|секс|ерекц|либидо|простат|тазово|кегел|еякулац|интимн|dating|girl|woman|date|flirt|erection|libido|prostate|sex|relationship)/i.test(
      lower,
    )
  ) {
    return 'sexology_love';
  }

  if (
    /(трениров|клек|тяга|лег|набирания|кофич|бокс|спаринг|hevy|серии|повторения|тонаж|обем|тежест|мускул|контуз|боли ме|рамо|коляно|кръст|делоуд|хипертроф|сила|бягане|калистеник|макрос|squat|deadlift|bench|pullup|workout|training|gym|boxing|deload|volume|pain|injury)/i.test(
      lower,
    )
  ) {
    return 'sport';
  }

  if (
    /(сън|hrv|rhr|пулс|кофеин|кафе|никотин|алкохол|храна|протеин|калории|алерги|не пия|не ям|добавк|магнез|креатин|цинк|електролит|вода|стрес|при стрес|кортизол|кодекс|кръвн|изследван|sleep|caffeine|nicotine|alcohol|allergic|protein|calories|hydration|stress|cortisol)/i.test(
      lower,
    )
  ) {
    return 'health';
  }

  if (fallbackMode === 'training' || fallbackMode === 'sport') return 'sport';
  if (fallbackMode === 'lover' || fallbackMode === 'sexology_love') return 'sexology_love';
  if (fallbackMode === 'recovery' || fallbackMode === 'health') return 'health';
  return 'style';
}

function findNearDuplicateRuleIndex(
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

    const jaccard = computeKeywordJaccard(candidateKeywords, rule.keywords);
    if (jaccard >= NEAR_DUPLICATE_JACCARD_THRESHOLD && jaccard > bestScore) {
      bestScore = jaccard;
      bestIdx = i;
    }
  }

  return bestIdx;
}

/**
 * Merges a candidate rule into an unlimited rule list:
 * ONLY merges near-identical duplicates (Jaccard >= 0.80), keeping the richer wording
 * and summing weight and hits.
 */
export function upsertLocalBrainRuleUnlimited(
  existingRules: LocalBrainRule[],
  candidate: Omit<LocalBrainRule, 'id' | 'updatedAt'> & { id?: string; updatedAt?: string },
): { nextRules: LocalBrainRule[]; rule: LocalBrainRule; merged: boolean } {
  const nowIso = candidate.updatedAt ?? new Date().toISOString();
  const cleanText = candidate.text.trim().slice(0, 480);
  const keywords =
    candidate.keywords.length > 0
      ? Array.from(new Set(candidate.keywords)).slice(0, 16)
      : extractLocalKeywords(cleanText);
  const domain = candidate.domain ?? categoryToDomain(candidate.category);
  const category = candidate.category ?? domainToCategory(domain);

  const dupIdx = findNearDuplicateRuleIndex(cleanText, keywords, existingRules);
  const working = [...existingRules];

  if (dupIdx >= 0) {
    const prev = working[dupIdx];
    const richerText = cleanText.length > prev.text.length ? cleanText : prev.text;
    const mergedKeywords = Array.from(new Set([...prev.keywords, ...keywords])).slice(0, 16);
    const updated: LocalBrainRule = {
      ...prev,
      text: richerText,
      keywords: mergedKeywords,
      domain: prev.domain ?? domain,
      category: prev.category ?? category,
      weight: clampWeight(prev.weight + Math.max(1.5, candidate.weight * 0.5), prev.weight + 1.5),
      hits: prev.hits + Math.max(1, candidate.hits),
      verified: Boolean(prev.verified || candidate.verified),
      updatedAt: nowIso,
    };
    working[dupIdx] = updated;
    return {
      nextRules: sanitizeLocalBrainRules(working) ?? [],
      rule: updated,
      merged: true,
    };
  }

  const created: LocalBrainRule = {
    id:
      candidate.id?.trim() ||
      `brain_${candidate.source}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text: cleanText,
    keywords,
    category,
    domain,
    weight: clampWeight(candidate.weight, 5),
    hits: Math.max(1, candidate.hits),
    verified: Boolean(candidate.verified),
    updatedAt: nowIso,
    source: candidate.source,
  };
  return {
    nextRules: sanitizeLocalBrainRules([created, ...working]) ?? [],
    rule: created,
    merged: false,
  };
}

const CHAT_RULE_TRIGGERS: RegExp[] = [
  /(?:^|[\s,.;:!?()\-–])(запомни|запиши си|имай предвид|remember|keep in mind|note that)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(искам да ми отговаряш|отговаряй ми|говори ми|пиши ми|always answer|respond to me|answer me)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(не харесвам|мразя|не обичам|не понасям|избягвай|не искам да|don'?t like|hate when|avoid saying|stop saying)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(при мен работи|при мен действа|действа ми добре|помага ми най-много|works best for me|works for me)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(искам по-кратко|по-кратко|максимално кратко|без клишета|без вода|без уводи|само конкрет\S*|по-директно|more concise|be shorter|no fluff|no cliches)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(алергичен\S*|имам алергия|не пия|не ям|не ползвам|не тренирам|имам контузия|боли ме|болка в|allergic to|i don'?t drink|i don'?t eat|i have an injury|hurts me)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(целта ми е|основната ми цел е|фокусът ми е|my goal is|my main goal is)(?:$|[\s,.;:!?()\-–])/i,
  /(?:^|[\s,.;:!?()\-–])(винаги|никога|при стрес|с нея|с жените|always|never|when stressed)(?:$|[\s,.;:!?()\-–])/i,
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

function learnFromMessageInternal(
  userText: string,
  existingRules: LocalBrainRule[],
  source: 'chat_auto' | 'chat_local',
  fallbackMode?: LiveAiCoachMode | ExpertDomainSelection,
): LocalChatLearnResult {
  const trimmed = userText.trim();
  if (trimmed.length < 8) {
    return { nextRules: existingRules, learnedRule: null, reinforced: false };
  }

  const rawClauses = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const matchingClauses = rawClauses.filter((clause) => {
    // Avoid saving pure questions starting with "Как/Защо/Колко..." unless explicit "запомни/целта ми е/при мен работи/боли ме"
    const hasExplicitFactTrigger = CHAT_RULE_TRIGGERS.slice(0, 7).some((rx) => rx.test(clause));
    if (hasExplicitFactTrigger) return true;
    const hasSoftTrigger = CHAT_RULE_TRIGGERS[7].test(clause);
    if (!hasSoftTrigger) return false;
    return !clause.endsWith('?') && clause.length >= 14;
  });

  if (matchingClauses.length === 0) {
    return { nextRules: existingRules, learnedRule: null, reinforced: false };
  }

  let workingRules = [...existingRules];
  let primaryRule: LocalBrainRule | null = null;
  let wasReinforced = false;

  for (const rawClause of matchingClauses.slice(0, 2)) {
    const cleanedText = cleanExtractedRuleClause(rawClause).slice(0, 260);
    if (cleanedText.length < 8) continue;

    const keywords = extractLocalKeywords(cleanedText);
    const domain = inferDomainFromText(cleanedText, fallbackMode);
    const category = domainToCategory(domain);
    const res = upsertLocalBrainRuleUnlimited(workingRules, {
      text: cleanedText,
      keywords,
      category,
      domain,
      weight: 5,
      hits: 1,
      verified: false,
      source,
    });
    workingRules = res.nextRules;
    primaryRule = res.rule;
    if (res.merged) wasReinforced = true;
  }

  return {
    nextRules: workingRules,
    learnedRule: primaryRule,
    reinforced: wasReinforced,
  };
}

/**
 * Part 2 primary API: 100% local learning from user chat messages (0 API calls, unlimited rules).
 */
export function learnFromUserMessage(
  text: string,
  existingRules: LocalBrainRule[],
  activeDomain?: ExpertDomainSelection,
): LocalChatLearnResult {
  return learnFromMessageInternal(text, existingRules, 'chat_auto', activeDomain);
}

/**
 * Backward-compatible alias preserving `source: 'chat_local'` for existing callers & tests.
 */
export function learnFromChatMessageLocally(
  userText: string,
  existingRules: LocalBrainRule[],
  activeMode?: LiveAiCoachMode,
): LocalChatLearnResult {
  return learnFromMessageInternal(userText, existingRules, 'chat_local', activeMode);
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
 * Pure local statistical discovery across database records (runs at >= 5 records, 0 API calls).
 */
export function discoverPatternsFromDatabase(
  db: Pick<DiaryState, 'dailyLogs' | 'hevyWorkouts' | 'localBrainRules'>,
): LocalStatsDiscoveryResult {
  return discoverStatisticalRulesLocally(
    db.dailyLogs ?? [],
    db.hevyWorkouts ?? [],
    db.localBrainRules ?? [],
  );
}

/**
 * Pure local statistical discovery across dailyLogs & hevyWorkouts (runs at >= 5 logs, 0 API calls).
 */
export function discoverStatisticalRulesLocally(
  dailyLogs: DailyBiometricLog[],
  hevyWorkouts: HevyWorkout[],
  existingRules: LocalBrainRule[],
): LocalStatsDiscoveryResult {
  const analyzedLogsCount = dailyLogs.length;
  if (analyzedLogsCount < 5) {
    return {
      nextRules: existingRules,
      discoveredRules: [],
      discoveredCount: 0,
      analyzedLogsCount,
      summary: `Необходими са поне 5 дневни записа за локални корелации (текущо: ${analyzedLogsCount}).`,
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
    domain: LocalBrainDomain;
    defaultWeight: number;
    extraKeywords?: string[];
  }): LocalBrainRule => {
    const prev = existingStatsById.get(params.id);
    const keywords = Array.from(
      new Set([
        ...extractLocalKeywords(params.text),
        ...(params.extraKeywords ?? []),
      ]),
    ).slice(0, 16);
    return {
      id: params.id,
      text: params.text,
      keywords,
      category: domainToCategory(params.domain),
      domain: params.domain,
      weight: prev ? clampWeight(Math.max(prev.weight, params.defaultWeight)) : params.defaultWeight,
      hits: prev?.hits ?? 0,
      verified: prev?.verified ?? false,
      updatedAt: nowIso,
      source: 'stats_auto',
    };
  };

  const discovered: LocalBrainRule[] = [];

  // 1. Early vs Late Caffeine -> next-morning HRV & sleep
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
        domain: 'health',
        defaultWeight: 7,
        extraKeywords: ['кофеин', 'кафе', 'hrv', 'сън', 'следобед'],
        text:
          diff > 0
            ? `Лична статистика: при ранен/без късен кофеин HRV на следващата сутрин е с +${diff} ms по-висок (${Math.round(avgEarlyCafHrv)} vs ${Math.round(avgLateCafHrv)} ms${sleepPart}). Избягвай кофеин след 14:30.`
            : `Лична статистика: късният кофеин засега не сваля HRV (${Math.round(avgLateCafHrv)} vs ${Math.round(avgEarlyCafHrv)} ms${sleepPart}), но следи качеството на съня.`,
      }),
    );
  }

  // 2. Nicotine / Vasoconstrictors vs Clean days -> HRV & sleep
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
        domain: 'health',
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
          domain: 'sport',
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

  // 4. Personal Codex followed vs broken -> sleep & HRV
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
      parts.push(`сън ${fmt1(avgCodexYesSleep)}ч vs ${fmt1(avgCodexNoSleep)}ч`);
    }
    discovered.push(
      makeStatsRule({
        id: 'stats_auto_codex_impact',
        domain: 'health',
        defaultWeight: 6.5,
        extraKeywords: ['кодекс', 'дисциплина', 'hrv', 'сън', 'правила'],
        text: `Лична статистика (Кодекс): в дни със спазен Личен Кодекс показателите са ${parts.join(' и ')} спрямо нарушените дни.`,
      }),
    );
  }

  // 5. Sleep -> Freshness / Subjective Sleep Quality correlation (works from >= 5 records)
  const highSleepFreshness: number[] = [];
  const lowSleepFreshness: number[] = [];
  for (const log of dailyLogs) {
    if (typeof log.sleepHours !== 'number' || typeof log.sleepQuality !== 'number') continue;
    if (log.sleepHours >= 7.5) highSleepFreshness.push(log.sleepQuality);
    else if (log.sleepHours < 6.5) lowSleepFreshness.push(log.sleepQuality);
  }
  const avgHighFresh = avg(highSleepFreshness);
  const avgLowFresh = avg(lowSleepFreshness);
  if (
    highSleepFreshness.length >= 2 &&
    lowSleepFreshness.length >= 2 &&
    avgHighFresh !== null &&
    avgLowFresh !== null &&
    Math.abs(avgHighFresh - avgLowFresh) >= 0.5
  ) {
    const diff = fmt1(avgHighFresh - avgLowFresh);
    discovered.push(
      makeStatsRule({
        id: 'stats_auto_sleep_energy',
        domain: 'health',
        defaultWeight: 6.5,
        extraKeywords: ['сън', 'енергия', 'свежест', 'готовност', 'умора'],
        text: `Лична статистика: при ≥7.5ч сън сутрешната ти свежест е ${fmt1(avgHighFresh)}/5 срещу ${fmt1(avgLowFresh)}/5 при <6.5ч сън (${Number(diff) >= 0 ? '+' : ''}${diff}).`,
      }),
    );
  }

  // 6. General Sleep-HRV or Personal Baseline rule (>= 5 days)
  const sleepValues = dailyLogs
    .map((l) => l.sleepHours)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const hrvValues = dailyLogs
    .map((l) => l.hrv)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  if (sleepValues.length >= 5) {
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
          domain: 'health',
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
          domain: 'health',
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
  nextTelemetry: BrainTelemetry;
}

/**
 * Part 2 primary API: updates telemetry (thumbsUp/thumbsDown), adjusts weights of used rules,
 * and on 👎 saves the user correction as a verified rule (`verified: true`).
 */
export function applyMessageFeedback(
  aiReplyText: string,
  usedRuleIds: string[],
  rating: 'up' | 'down',
  note: string,
  existingRules: LocalBrainRule[],
  telemetry?: BrainTelemetry,
  options?: {
    activeMode?: LiveAiCoachMode | ExpertDomainSelection;
  },
): LocalFeedbackResult {
  const nowIso = new Date().toISOString();
  const delta = rating === 'up' ? 1.5 : -1.5;
  const usedSet = new Set(usedRuleIds ?? []);
  const messageKeywords = extractLocalKeywords(aiReplyText);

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
  const cleanNote = note.trim().slice(0, 280);
  if (cleanNote.length >= 4) {
    const formattedNote = cleanNote.charAt(0).toUpperCase() + cleanNote.slice(1);
    const keywords = extractLocalKeywords(formattedNote);
    const domain = inferDomainFromText(formattedNote, options?.activeMode);
    const category = domainToCategory(domain);
    const highWeight = rating === 'down' ? 8.5 : 7;
    const upserted = upsertLocalBrainRuleUnlimited(workingRules, {
      text: formattedNote,
      keywords,
      category,
      domain,
      weight: highWeight,
      hits: 1,
      verified: rating === 'down',
      source: 'feedback',
      updatedAt: nowIso,
    });
    workingRules = upserted.nextRules;
    addedRule = upserted.rule;
  }

  const baseTelemetry: BrainTelemetry = {
    ...DEFAULT_BRAIN_TELEMETRY,
    ...(telemetry ?? {}),
  };
  const nextTelemetry: BrainTelemetry = {
    ...baseTelemetry,
    thumbsUp: baseTelemetry.thumbsUp + (rating === 'up' ? 1 : 0),
    thumbsDown: baseTelemetry.thumbsDown + (rating === 'down' ? 1 : 0),
  };

  return {
    nextRules: sanitizeLocalBrainRules(workingRules) ?? [],
    addedRule,
    adjustedCount,
    nextTelemetry,
  };
}

/**
 * Backward-compatible alias for `applyLocalFeedback`.
 */
export function applyLocalFeedback(
  aiMessageText: string,
  rating: 'up' | 'down',
  note: string,
  existingRules: LocalBrainRule[],
  options?: {
    usedRuleIds?: string[];
    activeMode?: LiveAiCoachMode;
    telemetry?: BrainTelemetry;
  },
): LocalFeedbackResult {
  return applyMessageFeedback(
    aiMessageText,
    options?.usedRuleIds ?? [],
    rating,
    note,
    existingRules,
    options?.telemetry,
    { activeMode: options?.activeMode },
  );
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
 * Part 2 primary API: fast local TF-IDF ranking over unlimited rules
 * combining TF-IDF keyword relevance + domain affinity + weight + verified boost.
 */
export function retrieveRelevantRules(
  query: string,
  activeDomain: ExpertDomainSelection | LiveAiCoachMode | undefined,
  rules: LocalBrainRule[],
  limit = 12,
): LocalBrainRule[] {
  if (!Array.isArray(rules) || rules.length === 0 || limit <= 0) return [];

  const queryKeywords = extractLocalKeywords(query);
  const nowMs = Date.now();
  const totalDocs = rules.length;

  // Document frequency for TF-IDF weighting
  const df = new Map<string, number>();
  for (const qTok of queryKeywords) {
    let count = 0;
    for (const rule of rules) {
      if (rule.keywords.some((rTok) => tokenMatches(qTok, rTok))) {
        count += 1;
      }
    }
    df.set(qTok, count);
  }

  const normalizedDomain: LocalBrainDomain | null =
    activeDomain === 'sport' || activeDomain === 'training'
      ? 'sport'
      : activeDomain === 'health' || activeDomain === 'recovery'
        ? 'health'
        : activeDomain === 'sexology_love' || activeDomain === 'lover'
          ? 'sexology_love'
          : null;

  const scored = rules.map((rule) => {
    const ruleDomain = resolveRuleDomain(rule);
    let tfidfScore = 0;

    if (queryKeywords.length > 0 && rule.keywords.length > 0) {
      for (const qTok of queryKeywords) {
        const matched = rule.keywords.some((rTok) => tokenMatches(qTok, rTok));
        if (matched) {
          const docFreq = df.get(qTok) ?? 1;
          const idf = Math.log(1 + (totalDocs + 1) / (docFreq + 1)) + 1;
          const tf = 1 / Math.sqrt(Math.max(1, rule.keywords.length));
          tfidfScore += tf * idf * 5.2;
        }
      }
    }

    const styleAlwaysOnBonus =
      ruleDomain === 'style' ? 1.8 + Math.min(2.2, rule.weight * 0.14) : 0;

    let domainBonus = 0;
    if (normalizedDomain && ruleDomain === normalizedDomain) {
      domainBonus = 2.1;
    } else if (normalizedDomain === 'sexology_love' && ruleDomain === 'health') {
      domainBonus = 0.8;
    }

    const weightBonus = Math.min(12, rule.weight * 0.42);
    const verifiedBonus = rule.verified ? 2.4 : 0;
    const effectiveUsage = rule.usedCount ?? rule.hits ?? 0;
    const usageBonus = effectiveUsage > 0 ? Math.min(2.2, Math.log2(1 + effectiveUsage) * 0.6) : 0;

    const parsedMs = Date.parse(rule.lastUsedAt ?? rule.updatedAt);
    const ageDays = Number.isFinite(parsedMs)
      ? Math.max(0, (nowMs - parsedMs) / 86_400_000)
      : 30;
    const recencyBonus = Math.max(0, 1.1 - ageDays * 0.03);

    const totalScore =
      tfidfScore +
      styleAlwaysOnBonus +
      domainBonus +
      weightBonus +
      verifiedBonus +
      usageBonus +
      recencyBonus;

    return { rule, totalScore };
  });

  scored.sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      Number(Boolean(b.rule.verified)) - Number(Boolean(a.rule.verified)) ||
      b.rule.weight - a.rule.weight ||
      b.rule.updatedAt.localeCompare(a.rule.updatedAt),
  );

  return scored.slice(0, limit).map((item) => item.rule);
}

export function recordLocalBrainRulesUsage(
  rules: LocalBrainRule[],
  usedRuleIds: string[],
  nowIso = new Date().toISOString(),
): { nextRules: LocalBrainRule[]; changed: boolean } {
  if (!Array.isArray(rules) || rules.length === 0 || !Array.isArray(usedRuleIds) || usedRuleIds.length === 0) {
    return { nextRules: rules, changed: false };
  }
  const usedSet = new Set(usedRuleIds);
  let changed = false;
  const nextRules = rules.map((rule) => {
    if (!usedSet.has(rule.id)) return rule;
    changed = true;
    const prevUsed = typeof rule.usedCount === 'number' && Number.isFinite(rule.usedCount) ? rule.usedCount : 0;
    const prevHits = typeof rule.hits === 'number' && Number.isFinite(rule.hits) ? rule.hits : 0;
    return {
      ...rule,
      usedCount: prevUsed + 1,
      hits: prevHits + 1,
      lastUsedAt: nowIso,
    };
  });
  return { nextRules, changed };
}

/**
 * Backward-compatible alias for `retrieveRelevantLocalMemory`.
 */
export function retrieveRelevantLocalMemory(
  query: string,
  rules: LocalBrainRule[],
  limit = 6,
  activeMode?: LiveAiCoachMode,
): LocalBrainRule[] {
  return retrieveRelevantRules(query, activeMode, rules, limit);
}

const DOMAIN_LABEL_MAP: Record<LocalBrainDomain, string> = {
  sport: 'Спорт',
  health: 'Здраве',
  sexology_love: 'Сексология & Любов',
  style: 'Стил',
};

export function formatLocalMemoryContextBlock(rules: LocalBrainRule[]): string {
  if (!Array.isArray(rules) || rules.length === 0) return '';
  const lines = [
    'НАУЧЕНИ ЛИЧНИ ПРАВИЛА (Локален Мозък, 0 API — спазвай ги стриктно):',
    ...rules.map((r) => {
      const domLabel = DOMAIN_LABEL_MAP[resolveRuleDomain(r)];
      const verTag = r.verified ? ' ✓потвърдено' : '';
      return `- [${domLabel}${verTag} · тежест ${fmt1(r.weight)}] ${r.text}`;
    }),
  ];
  return lines.join('\n');
}

// ============================================================================
// PART 5: Knowledge Confidence Evaluator (0–100%)
// ============================================================================

export interface KnowledgeConfidenceResult {
  score: number; // 0..100
  isUnsure: boolean; // true when < 60
  matchedKeywordRatio: number;
  strongRuleMatches: number;
  strongStudyMatches: number;
  reason: string;
}

const COMPLEX_QUERY_SIGNAL =
  /(протокол|дозировк|комбинац|сравни|научно|изследван|мета-анализ|механизъм|защо|хормон|лаборатор|изследвания|кръвн|травма|болка|сексолог|либидо|ерекц|привързаност|attachment|рекомпозиц|периодизац|снимк|графика|скрийншот)/i;

/**
 * Evaluates how well the local rules + IndexedDB scientific library cover the user's question.
 * Returns a confidence score 0..100; < 60 triggers automatic Gemini Mentor distillation.
 */
export function evaluateKnowledgeConfidence(
  query: string,
  matchedRules: LocalBrainRule[],
  matchedWebStudies: WebKnowledgeItem[],
  options?: { hasImage?: boolean },
): KnowledgeConfidenceResult {
  const queryKeywords = extractLocalKeywords(query);
  if (queryKeywords.length === 0) {
    const score = options?.hasImage ? 38 : 65;
    return {
      score,
      isUnsure: score < 60,
      matchedKeywordRatio: 0,
      strongRuleMatches: 0,
      strongStudyMatches: 0,
      reason: options?.hasImage
        ? 'Прикачена е снимка за визуален анализ.'
        : 'Кратък общ въпрос.',
    };
  }

  let coveredKeywords = 0;
  let strongRuleMatches = 0;
  let strongStudyMatches = 0;

  for (const r of matchedRules) {
    const hits = queryKeywords.filter((qt) => r.keywords.some((rt) => tokenMatches(qt, rt))).length;
    if (hits >= 1 && resolveRuleDomain(r) !== 'style') {
      strongRuleMatches += 1;
    }
  }

  for (const s of matchedWebStudies) {
    const studyTokens =
      s.keywords.length > 0 ? s.keywords : extractLocalKeywords(`${s.title} ${s.summary}`);
    const hits = queryKeywords.filter((qt) => studyTokens.some((st) => tokenMatches(qt, st))).length;
    if (hits >= 1) {
      strongStudyMatches += 1;
    }
  }

  for (const qt of queryKeywords) {
    const inRule = matchedRules.some(
      (r) => resolveRuleDomain(r) !== 'style' && r.keywords.some((rt) => tokenMatches(qt, rt)),
    );
    const inStudy = matchedWebStudies.some((s) => {
      const toks = s.keywords.length > 0 ? s.keywords : extractLocalKeywords(`${s.title} ${s.summary}`);
      return toks.some((st) => tokenMatches(qt, st));
    });
    if (inRule || inStudy) coveredKeywords += 1;
  }

  const matchedKeywordRatio = coveredKeywords / queryKeywords.length;
  let score = 20;
  score += Math.round(matchedKeywordRatio * 42);
  score += Math.min(20, strongRuleMatches * 7);
  score += Math.min(24, strongStudyMatches * 8);

  if (COMPLEX_QUERY_SIGNAL.test(query) && strongStudyMatches < 2) {
    score -= 14;
  }
  if (options?.hasImage) {
    score = Math.min(score, 52);
  }

  const clamped = Math.max(8, Math.min(98, Math.round(score)));
  const isUnsure = clamped < 60;

  const reason = isUnsure
    ? strongStudyMatches === 0
      ? 'Няма достатъчно научни източници по тази конкретна тема в локалната библиотека.'
      : 'Темата е специфична или има прикачена снимка — активира се Gemini Ментор за дистилация.'
    : 'Локалните правила и научната библиотека покриват темата добре.';

  return {
    score: clamped,
    isUnsure,
    matchedKeywordRatio,
    strongRuleMatches,
    strongStudyMatches,
    reason,
  };
}

// ============================================================================
// PART 6: Bot IQ Formula & Tier Dashboard
// ============================================================================

export type BotIqTier =
  | 'Базов'
  | 'Напреднал'
  | 'Експерт'
  | 'Мастър'
  | 'Елитен Интелект';

export interface BotIqBreakdown {
  base: number; // 100
  personalCalibration: number; // 0..22
  scientificDepth: number; // 0..32
  geminiMentorBoost: number; // 0..12
  feedbackAccuracy: number; // -5..14
  visualExperience: number; // 0..10
}

export interface BotIqResult {
  totalIq: number;
  tier: BotIqTier;
  breakdown: BotIqBreakdown;
  domainCounts: Record<ExpertDomain, number>;
  nextMilestoneTip: string;
}

export function getBotIqTier(iq: number): BotIqTier {
  if (iq >= 160) return 'Елитен Интелект';
  if (iq >= 145) return 'Мастър';
  if (iq >= 130) return 'Експерт';
  if (iq >= 115) return 'Напреднал';
  return 'Базов';
}

export function calculateBotIQ(
  rules: LocalBrainRule[],
  webStudiesStats: WebKnowledgeStats,
  telemetry?: BrainTelemetry,
): BotIqResult {
  const safeRules = Array.isArray(rules) ? rules : [];
  const safeTelemetry: BrainTelemetry = {
    ...DEFAULT_BRAIN_TELEMETRY,
    ...(telemetry ?? {}),
  };

  // 1. Personal Calibration (0..22)
  const verifiedCount = safeRules.filter((r) => r.verified).length;
  const statsCount = safeRules.filter((r) => r.source === 'stats_auto').length;
  const totalHits = safeRules.reduce((acc, r) => acc + Math.min(10, r.hits), 0);
  const personalCalibrationRaw =
    Math.log2(1 + safeRules.length) * 3.1 +
    Math.min(5, verifiedCount * 1.1) +
    Math.min(3, statsCount * 0.8) +
    Math.min(3, totalHits * 0.12);
  const personalCalibration = Math.round(Math.min(22, Math.max(0, personalCalibrationRaw)) * 10) / 10;

  // 2. Scientific Depth (0..32) — scales smoothly with unlimited IndexedDB studies + 3-domain balance
  const totalStudies = webStudiesStats.total;
  const activeDomainsCount = (['sport', 'health', 'sexology_love'] as ExpertDomain[]).filter(
    (d) => (webStudiesStats.byDomain[d] ?? 0) >= 3,
  ).length;
  const scientificDepthRaw =
    (totalStudies > 0 ? Math.log2(1 + totalStudies) * 3.4 : 0) +
    activeDomainsCount * 2;
  const scientificDepth = Math.round(Math.min(32, Math.max(0, scientificDepthRaw)) * 10) / 10;

  // 3. Gemini Mentor Boost (0..12)
  const mentorStudies = webStudiesStats.bySource.GeminiMentor ?? 0;
  const mentorRules = safeRules.filter((r) => r.source === 'gemini_mentor').length;
  const mentorEvents = safeTelemetry.geminiConsultationsCount + mentorStudies * 0.6 + mentorRules * 0.5;
  const geminiMentorBoost =
    Math.round(Math.min(12, Math.max(0, Math.log2(1 + mentorEvents) * 3.0)) * 10) / 10;

  // 4. Feedback Accuracy (-5..14, Bayesian smoothed)
  const up = safeTelemetry.thumbsUp;
  const down = safeTelemetry.thumbsDown;
  const totalVotes = up + down;
  let feedbackAccuracy = 0;
  if (totalVotes > 0) {
    // Bayesian prior: alpha=2, beta=2 -> neutral 0.50; scales into [-5, +14] weighted by vote volume
    const posterior = (up + 2) / (up + down + 4);
    const confidenceVolume = Math.min(1, totalVotes / 10);
    if (posterior >= 0.5) {
      feedbackAccuracy = ((posterior - 0.5) / 0.5) * 14 * (0.45 + 0.55 * confidenceVolume);
    } else {
      feedbackAccuracy = -((0.5 - posterior) / 0.5) * 5 * (0.45 + 0.55 * confidenceVolume);
    }
    feedbackAccuracy = Math.round(Math.max(-5, Math.min(14, feedbackAccuracy)) * 10) / 10;
  }

  // 5. Visual Experience (0..10)
  const visualExperience =
    Math.round(
      Math.min(10, Math.max(0, Math.log2(1 + safeTelemetry.visualAnalysesCount) * 2.8)) * 10,
    ) / 10;

  const base = 100;
  const totalIq = Math.round(
    base +
      personalCalibration +
      scientificDepth +
      geminiMentorBoost +
      feedbackAccuracy +
      visualExperience,
  );
  const tier = getBotIqTier(totalIq);

  const ruleDomainCounts: Record<ExpertDomain, number> = {
    sport: 0,
    health: 0,
    sexology_love: 0,
  };
  for (const r of safeRules) {
    const dom = resolveRuleDomain(r);
    if (dom === 'sport' || dom === 'health' || dom === 'sexology_love') {
      ruleDomainCounts[dom] += 1;
    }
  }

  const domainCounts: Record<ExpertDomain, number> = {
    sport: ruleDomainCounts.sport + (webStudiesStats.byDomain.sport ?? 0),
    health: ruleDomainCounts.health + (webStudiesStats.byDomain.health ?? 0),
    sexology_love: ruleDomainCounts.sexology_love + (webStudiesStats.byDomain.sexology_love ?? 0),
  };

  let nextMilestoneTip = 'Продължавай с „Интензивна учебна сесия (+15)“ и оценяване с 👍/👎 за Елитен Интелект.';
  if (scientificDepth < 10) {
    nextMilestoneTip = 'Пусни „Интензивна учебна сесия (+15)“ в Научната библиотека — Безплатно (0 API), за да качиш бързо +8 до +15 IQ.';
  } else if (personalCalibration < 8) {
    nextMilestoneTip = 'Натисни „Открий закономерности от данните ми“ и добави 3–5 лични правила за калибрация.';
  } else if (geminiMentorBoost < 4) {
    nextMilestoneTip = 'Задай сложен въпрос с включено „Авто-питане към Gemini“, за да дистилираш уроци от Gemini Ментор.';
  } else if (visualExperience < 3) {
    nextMilestoneTip = 'Прикачи снимка (Ctrl+V) на храна, форма, часовник или чат за визуален опит (+IQ).';
  } else if (feedbackAccuracy < 4) {
    nextMilestoneTip = 'Оценявай отговорите с 👍 и 👎, за да увеличиш точността (до +14 IQ).';
  } else {
    const weakestDomain = (['sport', 'health', 'sexology_love'] as ExpertDomain[]).sort(
      (a, b) => domainCounts[a] - domainCounts[b],
    )[0];
    const weakestLabel = DOMAIN_LABEL_MAP[weakestDomain];
    nextMilestoneTip = `Най-слабо развита сфера е „${weakestLabel}“ (${domainCounts[weakestDomain]} знания) — пусни учебна сесия по нея.`;
  }

  return {
    totalIq,
    tier,
    breakdown: {
      base,
      personalCalibration,
      scientificDepth,
      geminiMentorBoost,
      feedbackAccuracy,
      visualExperience,
    },
    domainCounts,
    nextMilestoneTip,
  };
}

export function recordDailyIqHistoryPoint(
  telemetry: BrainTelemetry | undefined,
  totalIq: number,
  dateStr = new Date().toISOString().slice(0, 10),
): BrainTelemetry {
  const base: BrainTelemetry = {
    ...DEFAULT_BRAIN_TELEMETRY,
    ...(telemetry ?? {}),
  };
  const existing = Array.isArray(base.iqHistory) ? [...base.iqHistory] : [];
  const idx = existing.findIndex((p) => p.date === dateStr);
  if (idx >= 0) {
    if (existing[idx].iq === totalIq) return base;
    existing[idx] = { date: dateStr, iq: totalIq };
  } else {
    existing.push({ date: dateStr, iq: totalIq });
  }
  existing.sort((a, b) => a.date.localeCompare(b.date));
  return {
    ...base,
    iqHistory: existing.slice(-180),
  };
}
