import type {
  ExpertDomain,
  ExpertDomainSelection,
  FitnessHealthDomain,
  LearningSessionProgress,
  SiteLimitsConfig,
  WebKnowledgeItem,
} from '../types/fitness';
import {
  getAllWebKnowledge,
  sanitizeWebKnowledgeItem,
  saveWebKnowledgeItems,
} from './imageVault';
import { extractLocalKeywords } from './localBrain';
import { resourceGuard } from './resourceGuard';
import {
  enforceKnowledgeStorageLimit,
  measureJsonBytes,
} from './storageDiagnostics';
import {
  advanceCrawlCursor,
  buildPrioritizedTopicQueue,
  getCrawlCursor,
  loadCrawlCursors,
  type StudySessionDiagnostics,
} from './crawlCursors';
import {
  DEFAULT_DAILY_MAX_ITEMS,
  DEFAULT_ITEMS_PER_CYCLE,
  getQuietLearnedTodayCount,
  incrementQuietLearnedTodayCount,
  LearningSessionEtaTracker,
  LearningSessionPauseController,
  sanitizeBatchTarget,
} from './learningSessionProgress';

const REQUEST_TIMEOUT_MS = 6000;

// Built-in Bulgarian -> English scientific dictionary (~100 core terms across sport, health & sexology/love)
const BG_TO_EN_SCIENTIFIC_DICT: Record<string, string> = {
  // Sport, Strength & Hypertrophy
  хипертрофия: 'muscle hypertrophy',
  мускулен: 'muscle',
  мускули: 'skeletal muscle',
  сила: 'muscular strength',
  тренировка: 'resistance training',
  тренировки: 'resistance training',
  прогресивно: 'progressive overload',
  натоварване: 'training load',
  обем: 'training volume',
  интензитет: 'training intensity',
  механично: 'mechanical tension',
  напрежение: 'mechanical tension',
  клек: 'barbell squat',
  тяга: 'deadlift',
  лег: 'bench press',
  набирания: 'pull-ups',
  кофички: 'dips exercise',
  калистеника: 'calisthenics bodyweight training',
  бокс: 'boxing conditioning',
  бягане: 'endurance running',
  кардио: 'aerobic conditioning',
  делоуд: 'deload recovery week',
  периодизация: 'training periodization',
  рекомпозиция: 'body recomposition',
  протеин: 'dietary protein intake',
  креатин: 'creatine monohydrate',
  мазнини: 'body fat loss',
  калории: 'energy balance calories',
  сухожилия: 'tendon adaptation',
  травма: 'sports injury prevention',
  контузия: 'injury rehabilitation',
  рамо: 'shoulder impingement biomechanics',
  коляно: 'patellar tendinopathy knee',
  кръст: 'lower back pain strength training',
  възстановяване: 'exercise recovery',
  // Health, Biometrics & Sleep
  сън: 'sleep architecture recovery',
  безсъние: 'insomnia cognitive behavioral therapy',
  дълбок: 'slow wave deep sleep',
  мелатонин: 'melatonin circadian rhythm',
  циркаден: 'circadian rhythm light exposure',
  пулс: 'resting heart rate',
  кортизол: 'cortisol stress response',
  стрес: 'chronic stress autonomic nervous system',
  кофеин: 'caffeine adenosine sleep',
  кафе: 'caffeine performance sleep',
  никотин: 'nicotine vascular endothelial function',
  алкохол: 'alcohol sleep HRV recovery',
  магнезий: 'magnesium supplementation sleep',
  цинк: 'zinc testosterone immune health',
  омега: 'omega-3 fatty acids inflammation',
  витамин: 'vitamin D deficiency performance',
  ашваганда: 'ashwagandha cortisol stress',
  цитрулин: 'L-citrulline nitric oxide vasodilation',
  електролити: 'electrolytes hydration sodium',
  хидратация: 'hydration endurance cognition',
  метаболизъм: 'metabolic health insulin sensitivity',
  инсулин: 'insulin sensitivity exercise',
  глюкоза: 'glycemic control metabolic health',
  холестерол: 'lipid profile apoB cardiovascular',
  тестостерон: 'testosterone sleep resistance training',
  хормони: 'endocrine hormones exercise',
  възпаление: 'systemic inflammation recovery',
  щитовидна: 'thyroid function metabolism',
  биометрия: 'heart rate variability wearable biometrics',
  нервна: 'central nervous system fatigue',
  умора: 'neuromuscular fatigue overtraining',
  изследвания: 'clinical blood biomarkers athletes',
  // Sexology, Love & Relationship Psychology
  сексология: 'human sexuality clinical sexology',
  секс: 'sexual health function',
  либидо: 'sexual desire libido psychology physiology',
  ерекция: 'erectile function endothelial nitric oxide',
  възбуда: 'sexual arousal neurobiology',
  оргазъм: 'orgasm physiology sexual satisfaction',
  еякулация: 'ejaculatory control sexual function',
  тазово: 'pelvic floor muscle training male sexual health',
  кегел: 'pelvic floor exercises erectile function',
  простата: 'prostate health lifestyle exercise',
  тревожност: 'sexual performance anxiety psychology',
  интимност: 'emotional intimacy romantic relationships',
  любов: 'romantic love attachment neuroscience',
  привличане: 'interpersonal attraction evolutionary psychology',
  привързаност: 'adult attachment theory relationships',
  връзка: 'romantic relationship satisfaction communication',
  отношения: 'relationship dynamics communication boundaries',
  граници: 'healthy interpersonal boundaries psychology',
  комуникация: 'intimate partner communication conflict resolution',
  конфликт: 'relationship conflict repair Gottman',
  доверие: 'relational trust vulnerability',
  ревност: 'romantic jealousy attachment security',
  отхвърляне: 'rejection sensitivity self-esteem',
  флирт: 'flirting nonverbal communication social psychology',
  харизма: 'social confidence charisma psychology',
  самоувереност: 'self-efficacy confidence psychology',
  допамин: 'dopamine reward motivation',
  окситоцин: 'oxytocin pair bonding intimacy',
  серотонин: 'serotonin mood regulation',
  порнография: 'pornography neurobiology sexual function',
};

export const AUTONOMOUS_STUDY_TOPICS: Record<FitnessHealthDomain, string[]> = {
  sport: [
    'mechanical tension muscle hypertrophy resistance training',
    'stretch mediated hypertrophy lengthened partials resistance training',
    'weekly set volume muscle growth hypertrophy dose response',
    'proximity to failure RIR RPE autoregulation hypertrophy',
    'deload week physiology neuromuscular fatigue recovery',
    'tendon stiffness heavy slow resistance isometric loading',
    'progressive overload plateaus strength periodization',
    'protein intake distribution leucine threshold muscle protein synthesis',
    'creatine monohydrate hydration strength cognitive performance',
    'carbohydrate periodization glycogen strength training performance',
    'sleep deprivation maximal strength power athletic performance',
    'calisthenics weighted pullups dips upper body hypertrophy',
    'grip strength longevity neuromuscular health aging',
    'central nervous system CNS fatigue recovery heavy lifting',
    'rest intervals between sets hypertrophy strength resistance training',
    'eccentric overload tendon stiffness hamstring injury prevention',
    'concurrent training strength endurance interference effect',
    'body recomposition resistance training caloric deficit protein',
    'caffeine ergogenic aid strength power endurance dosing',
    'boxing punch force rotational power plyometric conditioning',
    'training frequency per muscle group myofibrillar hypertrophy',
    'blood flow restriction BFR low load hypertrophy rehabilitation',
    'cluster sets velocity based training power output fatigue',
    'shoulder impingement rotator cuff scapular biomechanics rehabilitation',
    'patellar tendinopathy knee pain isometric strength loading',
    'lower back pain lumbar stability deadlift squat biomechanics',
    'warm up post activation potentiation PAP maximal strength',
    'beta alanine citrulline malate muscular endurance fatigue',
    'mobility range of motion strength training flexibility recovery',
    'VO2 max high intensity interval training HIIT aerobic capacity',
    'lactate threshold tempo running pacing endurance adaptation',
    'plyometric reactive strength index tendon elasticity power',
    'electrolytes sweat rate sodium cramping exercise performance',
    'skeletal muscle fiber type hypertrophy fast twitch slow twitch',
  ],
  health: [
    'resting heart rate elevation early viral illness detection wearable',
    'heart rate variability HRV autonomic recovery training readiness',
    'respiratory rate viral infection biomarker wearable sleep monitoring',
    'sleep debt versus viral fatigue autonomic nervous system',
    'deep sleep slow wave sleep REM optimization recovery',
    'electrolyte balance sodium potassium hydration blood pressure',
    'fever immune response antipyretics viral clearance physiology',
    'upper respiratory infection exercise neck rule return to training',
    'caffeine adenosine half life sleep latency deep sleep architecture',
    'blood pressure aerobic endurance isometric resistance training',
    'SpO2 blood oxygen saturation altitude sleep apnea monitoring',
    'circadian rhythm morning sunlight melatonin cortisol awakening',
    'magnesium glycinate L-theanine sleep quality clinical trials',
    'gut immune axis microbiome athletic recovery inflammation',
    'Zone 2 aerobic training mitochondrial density resting heart rate',
    'insulin sensitivity glycemic control resistance training walking',
    'omega-3 EPA DHA vitamin D systemic inflammation recovery',
    'sauna heat exposure cardiovascular health heart rate variability',
    'glycine taurine sleep quality core body temperature regulation',
    'chronic stress cortisol sleep disruption immune metabolism',
    'nicotine endothelial dysfunction nitric oxide vasoconstriction',
    'alcohol nocturnal heart rate HRV REM sleep suppression',
    'blood biomarkers ferritin vitamin B12 thyroid athletes',
    'vagus nerve slow paced breathing HRV parasympathetic tone',
    'cold water immersion contrast therapy inflammation recovery',
    'nasal breathing nitric oxide CO2 tolerance sleep quality',
    'vitamin C zinc common cold duration upper respiratory immunity',
    'dehydration cognitive performance heart rate drift thermoregulation',
    'afternoon nap non sleep deep rest NSDR alertness recovery',
    'overtraining syndrome sympathetic parasympathetic imbalance biomarkers',
    'evening blue light exposure melatonin suppression sleep latency',
    'arterial stiffness pulse wave velocity aerobic fitness longevity',
    'dietary protein immune function recovery acute viral illness',
    'polyphenols tart cherry curcumin muscle soreness inflammation',
  ],
};

export function translateBulgarianQueryToEnglish(query: string): string {
  const clean = query.trim();
  if (!clean) return '';

  const tokens = clean
    .toLowerCase()
    .replace(/[^a-zа-яё0-9\s-]/gi, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const translatedParts: string[] = [];
  const seen = new Set<string>();

  for (const tok of tokens) {
    // Keep English tokens as-is
    if (/^[a-z0-9-]{2,}$/.test(tok)) {
      if (!seen.has(tok)) {
        seen.add(tok);
        translatedParts.push(tok);
      }
      continue;
    }

    // Exact match or prefix match against Bulgarian scientific dictionary
    const exact = BG_TO_EN_SCIENTIFIC_DICT[tok];
    if (exact) {
      if (!seen.has(exact)) {
        seen.add(exact);
        translatedParts.push(exact);
      }
      continue;
    }

    if (tok.length >= 4) {
      const stem = tok.slice(0, 5);
      const matchedKey = Object.keys(BG_TO_EN_SCIENTIFIC_DICT).find(
        (k) => k.startsWith(stem) || tok.startsWith(k.slice(0, Math.min(5, k.length))),
      );
      if (matchedKey) {
        const val = BG_TO_EN_SCIENTIFIC_DICT[matchedKey];
        if (!seen.has(val)) {
          seen.add(val);
          translatedParts.push(val);
        }
      }
    }
  }

  if (translatedParts.length > 0) {
    return translatedParts.slice(0, 6).join(' ');
  }
  return clean;
}

type FetchJsonOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; aborted: boolean };

async function fetchJsonWithOutcome<T>(
  url: string,
  timeoutMs = REQUEST_TIMEOUT_MS,
  externalSignal?: AbortSignal,
): Promise<FetchJsonOutcome<T>> {
  if (externalSignal?.aborted) return { ok: false, aborted: true };
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    if (!res.ok) return { ok: false, aborted: false };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, aborted: Boolean(externalSignal?.aborted) };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Reconstructs readable abstract text from OpenAlex `abstract_inverted_index`.
 */
export function reconstructOpenAlexAbstract(
  invertedIndex: Record<string, number[]> | null | undefined,
): string {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words: Array<{ pos: number; word: string }> = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && Number.isFinite(pos) && pos >= 0 && pos < 1500) {
        words.push({ pos, word });
      }
    }
  }
  if (words.length === 0) return '';
  words.sort((a, b) => a.pos - b.pos);
  return words
    .map((w) => w.word)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimSummary(text: string, maxLen = 600): string {
  const clean = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastDot = sliced.lastIndexOf('.');
  if (lastDot > maxLen * 0.55) {
    return sliced.slice(0, lastDot + 1);
  }
  return `${sliced.trim()}…`;
}

const TAKEAWAY_NUMERIC_RX =
  /\b\d+(?:[.,]\d+)?\s*(%|mg|g|kg|mcg|iu|ml|ms|bpm|h|hr|hrs|min|mins|wk|wks|weeks?|days?|sets?|reps?|rir|rpe|г|мг|кг|мин|ч|сек|дни|серии)\b/i;
const TAKEAWAY_CONCLUSION_RX =
  /\b(conclud|suggest|demonstrat|significan|improv|increas|reduc|decreas|optimal|effect|protocol|dose|dosage|recommend|greater|higher|lower|benefic|associated|finding|result|извод|подобрява|увеличава|намалява|оптимал|доза|протокол|препоръч|резултат|ефект)/i;

/**
 * Automatically extracts up to 5 concrete sentences containing numbers, percentages, dosages, or key conclusions.
 */
export function extractKeyTakeaways(rawText: string, maxItems = 5): string[] {
  const clean = rawText
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length < 30) return [];

  const rawSentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 28 && s.length <= 320);

  if (rawSentences.length === 0) {
    return [trimSummary(clean, 240)];
  }

  const scored = rawSentences.map((sentence, idx) => {
    let score = 0;
    if (TAKEAWAY_NUMERIC_RX.test(sentence)) score += 4;
    if (/\d/.test(sentence)) score += 1.5;
    if (TAKEAWAY_CONCLUSION_RX.test(sentence)) score += 3;
    // Conclusions typically appear near the end of abstracts
    if (idx >= rawSentences.length - 2) score += 1.5;
    if (/^(background|introduction|objective|purpose|methods?):/i.test(sentence)) {
      score -= 1.5;
    }
    if (/^(conclusions?|results?|findings?|practical applications?):/i.test(sentence)) {
      score += 3;
    }
    return { sentence, score, idx };
  });

  const picked = scored
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, maxItems)
    .sort((a, b) => a.idx - b.idx);

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of picked) {
    const trimmed = trimSummary(item.sentence, 240);
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

interface OpenAlexWork {
  id?: string;
  title?: string;
  display_name?: string;
  publication_year?: number;
  cited_by_count?: number;
  doi?: string;
  primary_location?: { landing_page_url?: string };
  abstract_inverted_index?: Record<string, number[]> | null;
}

interface OpenAlexResponse {
  results?: OpenAlexWork[];
}

interface SourceFetchResult {
  items: WebKnowledgeItem[];
  failed: boolean;
  aborted: boolean;
  pageUsed: number;
}

async function fetchOpenAlexStudies(
  enQuery: string,
  originalTopic: string,
  domain: FitnessHealthDomain,
  signal?: AbortSignal,
  page = 1,
): Promise<SourceFetchResult> {
  const safePage = Math.max(1, Math.floor(page));
  // Alternate between most-cited (odd pages) and newest studies (even pages)
  const sortMode = safePage % 2 === 1 ? 'cited_by_count:desc' : 'publication_year:desc';
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(enQuery)}&filter=publication_year:>2018&sort=${sortMode}&per-page=10&page=${safePage}&mailto=fitness-vitals-research@example.org`;
  const outcome = await fetchJsonWithOutcome<OpenAlexResponse>(url, REQUEST_TIMEOUT_MS, signal);
  if (!outcome.ok) {
    return { items: [], failed: !outcome.aborted, aborted: outcome.aborted, pageUsed: safePage };
  }
  const data = outcome.data;
  if (!data?.results || !Array.isArray(data.results)) {
    return { items: [], failed: false, aborted: false, pageUsed: safePage };
  }

  const nowIso = new Date().toISOString();
  const out: WebKnowledgeItem[] = [];

  for (const work of data.results) {
    const title = (work.display_name || work.title || '').trim();
    const abstract = reconstructOpenAlexAbstract(work.abstract_inverted_index);
    if (!title || abstract.length < 40) continue;

    const landingUrl =
      work.doi ||
      work.primary_location?.landing_page_url ||
      work.id ||
      '';
    const summary = trimSummary(abstract, 600);
    const detailedNotes = trimSummary(abstract, 1500);
    const keyTakeaways = extractKeyTakeaways(abstract, 5);
    const keywords = extractLocalKeywords(`${originalTopic} ${enQuery} ${title} ${summary}`);

    out.push({
      id: `oa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      domain,
      topic: originalTopic.slice(0, 100),
      title: title.slice(0, 240),
      summary,
      detailedNotes,
      ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
      usedCount: 0,
      pinned: false,
      sourceName: 'OpenAlex',
      url: landingUrl.slice(0, 400),
      year: typeof work.publication_year === 'number' ? work.publication_year : undefined,
      citations: typeof work.cited_by_count === 'number' ? work.cited_by_count : undefined,
      keywords,
      confidence: 88,
      learnedAt: nowIso,
    });
  }

  return { items: out, failed: false, aborted: false, pageUsed: safePage };
}

interface EuropePmcItem {
  id?: string;
  pmid?: string;
  doi?: string;
  title?: string;
  pubYear?: string;
  citedByCount?: number;
  abstractText?: string;
}

interface EuropePmcResponse {
  resultList?: {
    result?: EuropePmcItem[];
  };
}

async function fetchEuropePmcStudies(
  enQuery: string,
  originalTopic: string,
  domain: FitnessHealthDomain,
  signal?: AbortSignal,
  page = 1,
): Promise<SourceFetchResult> {
  const safePage = Math.max(1, Math.floor(page));
  const currentYear = new Date().getFullYear();
  const minYear = Math.max(2019, currentYear - 7);
  const yearFilteredQuery = `(${enQuery}) AND (PUB_YEAR:[${minYear} TO ${currentYear}])`;
  const sortParam = safePage % 2 === 1 ? 'sort_cited=y' : 'sort_date=y';
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(yearFilteredQuery)}&${sortParam}&format=json&resultType=core&pageSize=10&page=${safePage}`;
  const outcome = await fetchJsonWithOutcome<EuropePmcResponse>(url, REQUEST_TIMEOUT_MS, signal);
  if (!outcome.ok) {
    return { items: [], failed: !outcome.aborted, aborted: outcome.aborted, pageUsed: safePage };
  }
  const results = outcome.data?.resultList?.result;
  if (!Array.isArray(results)) {
    return { items: [], failed: false, aborted: false, pageUsed: safePage };
  }

  const nowIso = new Date().toISOString();
  const out: WebKnowledgeItem[] = [];

  for (const item of results) {
    const title = (item.title || '').replace(/<[^>]+>/g, '').trim();
    const abstract = (item.abstractText || '').replace(/<[^>]+>/g, ' ').trim();
    if (!title || abstract.length < 40) continue;

    const link = item.doi
      ? `https://doi.org/${item.doi}`
      : item.pmid
        ? `https://europepmc.org/article/MED/${item.pmid}`
        : item.id
          ? `https://europepmc.org/article/MED/${item.id}`
          : '';
    const yearNum = item.pubYear ? Number(item.pubYear) : undefined;
    const summary = trimSummary(abstract, 600);
    const detailedNotes = trimSummary(abstract, 1500);
    const keyTakeaways = extractKeyTakeaways(abstract, 5);
    const keywords = extractLocalKeywords(`${originalTopic} ${enQuery} ${title} ${summary}`);

    out.push({
      id: `epmc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      domain,
      topic: originalTopic.slice(0, 100),
      title: title.slice(0, 240),
      summary,
      detailedNotes,
      ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
      usedCount: 0,
      pinned: false,
      sourceName: 'EuropePMC',
      url: link.slice(0, 400),
      year: yearNum && Number.isFinite(yearNum) ? yearNum : undefined,
      citations: typeof item.citedByCount === 'number' ? item.citedByCount : undefined,
      keywords,
      confidence: 90,
      learnedAt: nowIso,
    });
  }

  return { items: out, failed: false, aborted: false, pageUsed: safePage };
}

interface WikiSearchResponse {
  query?: {
    search?: Array<{ title?: string }>;
  };
}

interface WikiSummaryResponse {
  title?: string;
  extract?: string;
  content_urls?: { desktop?: { page?: string } };
}

async function fetchWikipediaSummary(
  lang: 'bg' | 'en',
  searchQuery: string,
  originalTopic: string,
  domain: FitnessHealthDomain,
  signal?: AbortSignal,
  page = 1,
): Promise<SourceFetchResult> {
  const safePage = Math.max(1, Math.floor(page));
  const offset = (safePage - 1) * 2;
  const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchQuery)}&srlimit=2&sroffset=${offset}&utf8=1&format=json&origin=*`;
  const searchOutcome = await fetchJsonWithOutcome<WikiSearchResponse>(searchUrl, REQUEST_TIMEOUT_MS, signal);
  if (!searchOutcome.ok) {
    return { items: [], failed: !searchOutcome.aborted, aborted: searchOutcome.aborted, pageUsed: safePage };
  }
  const topTitle = searchOutcome.data?.query?.search?.[0]?.title?.trim();
  if (!topTitle) {
    return { items: [], failed: false, aborted: false, pageUsed: safePage };
  }

  const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle.replace(/ /g, '_'))}`;
  const summaryOutcome = await fetchJsonWithOutcome<WikiSummaryResponse>(summaryUrl, REQUEST_TIMEOUT_MS, signal);
  if (!summaryOutcome.ok) {
    return { items: [], failed: !summaryOutcome.aborted, aborted: summaryOutcome.aborted, pageUsed: safePage };
  }
  const summaryRes = summaryOutcome.data;
  const extract = summaryRes?.extract?.trim() || '';
  if (extract.length < 40) {
    return { items: [], failed: false, aborted: false, pageUsed: safePage };
  }

  const title = (summaryRes?.title || topTitle).trim();
  const pageUrl =
    summaryRes?.content_urls?.desktop?.page ||
    `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
  const summary = trimSummary(extract, 600);
  const detailedNotes = trimSummary(extract, 1500);
  const keyTakeaways = extractKeyTakeaways(extract, 5);

  return {
    items: [
      {
        id: `wiki_${lang}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        domain,
        topic: originalTopic.slice(0, 100),
        title: `${title} (${lang.toUpperCase()})`,
        summary,
        detailedNotes,
        ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
        usedCount: 0,
        pinned: false,
        sourceName: 'Wikipedia',
        url: pageUrl,
        keywords: extractLocalKeywords(`${originalTopic} ${searchQuery} ${title} ${summary}`),
        confidence: 78,
        learnedAt: new Date().toISOString(),
      },
    ],
    failed: false,
    aborted: false,
    pageUsed: safePage,
  };
}

export interface ResearchTopicResult {
  addedCount: number;
  fetchedCount: number;
  duplicateCount: number;
  failedOrTimeoutCount: number;
  totalLibraryCount: number;
  addedItems: WebKnowledgeItem[];
  enQuery: string;
  pageUsed?: number;
  cursorsAdvancedCount?: number;
  prunedCount?: number;
  skippedReason?: string;
  blockedByLimitReason?: string;
}

/**
 * Mode 1: On-demand free scientific research across OpenAlex, Europe PMC, and Wikipedia — Безплатно (0 API).
 * Uses persistent pagination cursors so repeat calls explore page 2, 3, 4... instead of repeating page 1.
 * Enforces siteLimitsConfig before persisting to IndexedDB (`SiteBrainVault`).
 */
export async function researchTopicAndLearn(
  query: string,
  domain: ExpertDomain,
  signal?: AbortSignal,
  options?: {
    limits?: Partial<SiteLimitsConfig> | null;
    databaseJsonBytes?: number;
    cursors?: Record<string, number>;
  },
): Promise<ResearchTopicResult> {
  const safeDomain: FitnessHealthDomain = domain === 'sport' ? 'sport' : 'health';
  const cleanQuery = query.trim();
  if (!cleanQuery || signal?.aborted) {
    const all = await getAllWebKnowledge();
    return {
      addedCount: 0,
      fetchedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: all.length,
      addedItems: [],
      enQuery: '',
    };
  }

  const activeLimits = options?.limits ?? resourceGuard.getSiteLimitsConfig();
  const preCheck = await enforceKnowledgeStorageLimit({
    limits: activeLimits,
    incomingBytes: 0,
    databaseJsonBytes: options?.databaseJsonBytes,
  });
  if (!preCheck.allowed) {
    const all = await getAllWebKnowledge();
    return {
      addedCount: 0,
      fetchedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: all.length,
      addedItems: [],
      enQuery: '',
      prunedCount: preCheck.prunedCount,
      skippedReason: preCheck.reason,
      blockedByLimitReason: preCheck.reason,
    };
  }

  const cursors = options?.cursors ?? loadCrawlCursors();
  const oaPage = getCrawlCursor('openalex', cleanQuery, cursors);
  const epmcPage = getCrawlCursor('europepmc', cleanQuery, cursors);
  const wikiPage = getCrawlCursor('wikipedia', cleanQuery, cursors);

  const enQuery = translateBulgarianQueryToEnglish(cleanQuery);
  const hasCyrillic = /[а-яё]/i.test(cleanQuery);
  const [oaRes, epmcRes, bgWikiRes, enWikiRes] = await Promise.all([
    fetchOpenAlexStudies(enQuery, cleanQuery, safeDomain, signal, oaPage),
    fetchEuropePmcStudies(enQuery, cleanQuery, safeDomain, signal, epmcPage),
    hasCyrillic
      ? fetchWikipediaSummary('bg', cleanQuery, cleanQuery, safeDomain, signal, wikiPage)
      : Promise.resolve<SourceFetchResult>({ items: [], failed: false, aborted: false, pageUsed: wikiPage }),
    fetchWikipediaSummary('en', enQuery, cleanQuery, safeDomain, signal, wikiPage),
  ]);

  let failedOrTimeoutCount = 0;
  if (oaRes.failed) failedOrTimeoutCount += 1;
  if (epmcRes.failed) failedOrTimeoutCount += 1;
  if (hasCyrillic && bgWikiRes.failed) failedOrTimeoutCount += 1;
  if (enWikiRes.failed) failedOrTimeoutCount += 1;

  if (signal?.aborted) {
    const all = await getAllWebKnowledge();
    return {
      addedCount: 0,
      fetchedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount,
      totalLibraryCount: all.length,
      addedItems: [],
      enQuery,
      pageUsed: Math.min(oaPage, epmcPage),
    };
  }

  // Advance pagination cursors for every source that responded cleanly
  let cursorsAdvancedCount = 0;
  if (!oaRes.failed && !oaRes.aborted) {
    advanceCrawlCursor('openalex', cleanQuery, 1, cursors);
    cursorsAdvancedCount += 1;
  }
  if (!epmcRes.failed && !epmcRes.aborted) {
    advanceCrawlCursor('europepmc', cleanQuery, 1, cursors);
    cursorsAdvancedCount += 1;
  }
  if (!enWikiRes.failed && !enWikiRes.aborted) {
    advanceCrawlCursor('wikipedia', cleanQuery, 1, cursors);
    cursorsAdvancedCount += 1;
  }

  const combined: WebKnowledgeItem[] = [
    ...oaRes.items.slice(0, 6),
    ...epmcRes.items.slice(0, 6),
    ...bgWikiRes.items,
    ...enWikiRes.items,
  ];

  if (combined.length === 0) {
    const all = await getAllWebKnowledge();
    return {
      addedCount: 0,
      fetchedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount,
      totalLibraryCount: all.length,
      addedItems: [],
      enQuery,
      pageUsed: Math.min(oaPage, epmcPage),
      cursorsAdvancedCount,
    };
  }

  const writeCheck = await enforceKnowledgeStorageLimit({
    limits: activeLimits,
    incomingBytes: measureJsonBytes(combined),
    databaseJsonBytes: options?.databaseJsonBytes,
  });
  if (!writeCheck.allowed) {
    const all = await getAllWebKnowledge();
    return {
      addedCount: 0,
      fetchedCount: combined.length,
      duplicateCount: 0,
      failedOrTimeoutCount,
      totalLibraryCount: all.length,
      addedItems: [],
      enQuery,
      pageUsed: Math.min(oaPage, epmcPage),
      cursorsAdvancedCount,
      prunedCount: preCheck.prunedCount + writeCheck.prunedCount,
      skippedReason: writeCheck.reason,
      blockedByLimitReason: writeCheck.reason,
    };
  }

  const saved = await saveWebKnowledgeItems(combined);
  const duplicateCount = Math.max(0, combined.length - saved.added.length);
  return {
    addedCount: saved.added.length,
    fetchedCount: combined.length,
    duplicateCount,
    failedOrTimeoutCount,
    totalLibraryCount: saved.totalCount,
    addedItems: saved.added,
    enQuery,
    pageUsed: Math.min(oaPage, epmcPage),
    cursorsAdvancedCount,
    ...(preCheck.prunedCount + writeCheck.prunedCount > 0
      ? { prunedCount: preCheck.prunedCount + writeCheck.prunedCount }
      : {}),
  };
}

function pickRotatingTopic(
  domain: FitnessHealthDomain,
  existingTopics: Set<string>,
  customTopics?: string[],
  cursors?: Record<string, number>,
): string {
  const queue = buildPrioritizedTopicQueue({
    topicPools: AUTONOMOUS_STUDY_TOPICS,
    domains: [domain],
    customTopics,
    existingTopics,
    cursors,
    cursorSources: ['openalex', 'europepmc'],
  });
  return queue[0]?.topic || AUTONOMOUS_STUDY_TOPICS[domain][0];
}

/**
 * Mode 2: Daily autonomous study strictly across Fitness & Health (`sport`, `health`) — Безплатно (0 API).
 */
export async function runDailyAutonomousStudy(
  customTopics?: string[],
  options?: { isManualUserTriggered?: boolean; signal?: AbortSignal; cursors?: Record<string, number> },
): Promise<
  StudySessionDiagnostics & {
    topicsStudied: string[];
    skippedReason?: string;
  }
> {
  const guardCheck = resourceGuard.canRunBackgroundTask({
    isManualUserTriggered: options?.isManualUserTriggered,
  });
  if (!guardCheck.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: existing.length,
      topicsStudied: [],
      skippedReason: guardCheck.reason,
      blockedByLimitReason: guardCheck.reason,
    };
  }

  const storageCheck = await enforceKnowledgeStorageLimit({
    limits: resourceGuard.getSiteLimitsConfig(),
  });
  if (!storageCheck.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: existing.length,
      topicsStudied: [],
      skippedReason: storageCheck.reason,
      blockedByLimitReason: storageCheck.reason,
    };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (options?.signal?.aborted) {
    controller.abort();
  } else {
    options?.signal?.addEventListener('abort', onExternalAbort, { once: true });
  }
  const unregister = resourceGuard.registerTask(controller, 'Дневно Фитнес & Здраве обучение');

  try {
    const existing = await getAllWebKnowledge();
    const seenTopics = new Set(existing.map((i) => i.topic.toLowerCase()));
    const cursors = options?.cursors ?? loadCrawlCursors();
    const domains: FitnessHealthDomain[] = ['sport', 'health'];

    let addedCount = 0;
    let duplicateCount = 0;
    let failedOrTimeoutCount = 0;
    let cursorsAdvancedCount = 0;
    let totalLibraryCount = existing.length;
    const topicsStudied: string[] = [];

    for (let i = 0; i < domains.length; i += 1) {
      if (controller.signal.aborted) break;
      const domain = domains[i];
      const topic = pickRotatingTopic(
        domain,
        seenTopics,
        domain === 'sport' ? customTopics : undefined,
        cursors,
      );
      topicsStudied.push(topic);
      const res = await researchTopicAndLearn(topic, domain, controller.signal, { cursors });
      duplicateCount += res.duplicateCount;
      failedOrTimeoutCount += res.failedOrTimeoutCount;
      cursorsAdvancedCount += res.cursorsAdvancedCount ?? 0;
      if (res.skippedReason) {
        return {
          addedCount,
          duplicateCount,
          failedOrTimeoutCount,
          totalLibraryCount: res.totalLibraryCount,
          topicsStudied,
          cursorsAdvancedCount,
          skippedReason: res.skippedReason,
          blockedByLimitReason: res.blockedByLimitReason ?? res.skippedReason,
        };
      }
      addedCount += res.addedCount;
      totalLibraryCount = res.totalLibraryCount;
      seenTopics.add(topic.toLowerCase());
      if (i < domains.length - 1 && !controller.signal.aborted) {
        const delayMs = Math.max(300, Math.min(500, resourceGuard.getPauseDelayMs() || 350));
        await sleepMsAbortable(delayMs, controller.signal);
      }
    }

    return {
      addedCount,
      duplicateCount,
      failedOrTimeoutCount,
      totalLibraryCount,
      topicsStudied,
      cursorsAdvancedCount,
      ...(controller.signal.aborted ? { aborted: true } : {}),
    };
  } finally {
    unregister();
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Mode 3: Quiet background study strictly for Fitness & Health (`sport`, `health`), governed by ResourceGuard + SiteLimitsConfig.
 */
export async function runBackgroundQuietStudy(
  customTopics?: string[],
  options?: {
    itemsPerCycle?: number;
    dailyMaxItems?: number;
    todayIso?: string;
  },
): Promise<
  StudySessionDiagnostics & {
    domain: FitnessHealthDomain;
    topic: string;
    skippedReason?: string;
  }
> {
  const guardCheck = resourceGuard.canRunBackgroundTask();
  if (!guardCheck.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: existing.length,
      domain: 'health',
      topic: '',
      skippedReason: guardCheck.reason,
      blockedByLimitReason: guardCheck.reason,
    };
  }

  const todayIso = options?.todayIso ?? new Date().toISOString().slice(0, 10);
  const dailyMax = sanitizeBatchTarget(options?.dailyMaxItems, DEFAULT_DAILY_MAX_ITEMS);
  const alreadyToday = getQuietLearnedTodayCount(todayIso);
  if (alreadyToday >= dailyMax) {
    const existing = await getAllWebKnowledge();
    const reason = `Достигнат е дневният максимум за тихо учене (${alreadyToday}/${dailyMax}).`;
    return {
      addedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: existing.length,
      domain: 'health',
      topic: '',
      skippedReason: reason,
    };
  }

  const perCycleTarget = Math.min(
    sanitizeBatchTarget(options?.itemsPerCycle, DEFAULT_ITEMS_PER_CYCLE),
    Math.max(1, dailyMax - alreadyToday),
  );

  const storagePre = await enforceKnowledgeStorageLimit({
    limits: resourceGuard.getSiteLimitsConfig(),
  });
  if (!storagePre.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: existing.length,
      domain: 'health',
      topic: '',
      skippedReason: storagePre.reason,
      blockedByLimitReason: storagePre.reason,
    };
  }

  const controller = new AbortController();
  const unregister = resourceGuard.registerTask(controller, 'Тихо фоново обучение (Фитнес & Здраве)');

  try {
    const existing = await getAllWebKnowledge();
    const seenTopics = new Set(existing.map((i) => i.topic.toLowerCase()));
    const cursors = loadCrawlCursors();

    // Pick between sport & health ONLY (strictly no dating/sexology)
    const counts: Record<FitnessHealthDomain, number> = { sport: 0, health: 0 };
    for (const item of existing) {
      if (item.domain === 'sport' || item.domain === 'health') {
        counts[item.domain] += 1;
      }
    }
    const domain: FitnessHealthDomain = counts.sport <= counts.health ? 'sport' : 'health';

    const topic = pickRotatingTopic(domain, seenTopics, customTopics, cursors);
    const enQuery = translateBulgarianQueryToEnglish(topic);
    const oaPage = getCrawlCursor('openalex', topic, cursors);
    const epmcPage = getCrawlCursor('europepmc', topic, cursors);

    // Light footprint: 1 OpenAlex + 1 EuropePMC paginated call, store up to user's itemsPerCycle
    const [oaRes, epmcRes] = await Promise.all([
      fetchOpenAlexStudies(enQuery, topic, domain, controller.signal, oaPage),
      fetchEuropePmcStudies(enQuery, topic, domain, controller.signal, epmcPage),
    ]);
    const failedOrTimeoutCount = Number(oaRes.failed) + Number(epmcRes.failed);
    if (controller.signal.aborted) {
      return {
        addedCount: 0,
        duplicateCount: 0,
        failedOrTimeoutCount,
        totalLibraryCount: existing.length,
        domain,
        topic,
        aborted: true,
        skippedReason: 'Прекъснато от RAM защитата.',
        blockedByLimitReason: 'Прекъснато от RAM защитата.',
      };
    }

    let cursorsAdvancedCount = 0;
    if (!oaRes.failed) {
      advanceCrawlCursor('openalex', topic, 1, cursors);
      cursorsAdvancedCount += 1;
    }
    if (!epmcRes.failed) {
      advanceCrawlCursor('europepmc', topic, 1, cursors);
      cursorsAdvancedCount += 1;
    }

    const half = Math.max(1, Math.ceil(perCycleTarget / 2));
    const batch = [...oaRes.items.slice(0, half), ...epmcRes.items.slice(0, half)].slice(
      0,
      perCycleTarget,
    );
    if (batch.length === 0) {
      return {
        addedCount: 0,
        duplicateCount: 0,
        failedOrTimeoutCount,
        totalLibraryCount: existing.length,
        domain,
        topic,
        cursorsAdvancedCount,
      };
    }

    const writeCheck = await enforceKnowledgeStorageLimit({
      limits: resourceGuard.getSiteLimitsConfig(),
      incomingBytes: measureJsonBytes(batch),
    });
    if (!writeCheck.allowed) {
      return {
        addedCount: 0,
        duplicateCount: 0,
        failedOrTimeoutCount,
        totalLibraryCount: existing.length,
        domain,
        topic,
        cursorsAdvancedCount,
        skippedReason: writeCheck.reason,
        blockedByLimitReason: writeCheck.reason,
      };
    }

    const saved = await saveWebKnowledgeItems(batch);
    const duplicateCount = Math.max(0, batch.length - saved.added.length);
    if (saved.added.length > 0) {
      incrementQuietLearnedTodayCount(todayIso, saved.added.length);
    }

    return {
      addedCount: saved.added.length,
      duplicateCount,
      failedOrTimeoutCount,
      totalLibraryCount: saved.totalCount,
      domain,
      topic,
      cursorsAdvancedCount,
    };
  } finally {
    unregister();
  }
}

function sleepMsAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface DeepStudyProgress {
  completedSteps: number;
  totalSteps: number;
  addedSoFar: number;
  duplicatesSoFar?: number;
  failedSoFar?: number;
  currentTopic: string;
  currentDomain: ExpertDomain;
  currentPage?: number;
}

/**
 * Mode 4: Intensive Deep Study Session — supports arbitrary `count` (1..10000), multi-pass pagination cursors,
 * Pause/Resume, live ETA (`LearningSessionProgress`), anti-ban 350-650ms pacing, every-10-added RAM/storage checks,
 * 15-consecutive-zero-new infinite-loop protection, and AbortSignal cancellation.
 */
export async function runDeepStudyBatch(
  domain: ExpertDomain | 'all',
  count = 15,
  onProgress?: (progress: DeepStudyProgress) => void,
  customTopics?: string[],
  signal?: AbortSignal,
  options?: {
    pauseController?: LearningSessionPauseController;
    onSessionProgress?: (progress: LearningSessionProgress) => void;
    pauseMsOverride?: number;
  },
): Promise<
  StudySessionDiagnostics & {
    skippedReason?: string;
    stopReason?: string;
    finalProgress?: LearningSessionProgress;
  }
> {
  const safeCount = sanitizeBatchTarget(count, 15);
  const tracker = new LearningSessionEtaTracker({ targetCount: safeCount });

  const guardCheck = resourceGuard.canRunBackgroundTask({ isManualUserTriggered: true });
  if (!guardCheck.allowed) {
    const existing = await getAllWebKnowledge();
    const finalProgress = tracker.finish('stopped', guardCheck.reason);
    options?.onSessionProgress?.(finalProgress);
    return {
      addedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: existing.length,
      aborted: true,
      skippedReason: guardCheck.reason,
      blockedByLimitReason: guardCheck.reason,
      stopReason: guardCheck.reason,
      finalProgress,
    };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener('abort', onExternalAbort, { once: true });
  }
  const unsubscribePause = options?.pauseController?.onChange((isPaused) => {
    const snap = isPaused ? tracker.pause() : tracker.resume();
    options?.onSessionProgress?.(snap);
  });
  const unregister = resourceGuard.registerTask(controller, `Интензивна сесия (+${safeCount})`);

  try {
    const existing = await getAllWebKnowledge();
    const seenTopics = new Set(existing.map((i) => i.topic.toLowerCase()));
    const cursors = loadCrawlCursors();

    const targetDomains: FitnessHealthDomain[] =
      domain === 'sport'
        ? ['sport']
        : domain === 'health'
          ? ['health']
          : ['sport', 'health'];

    let queue = buildPrioritizedTopicQueue({
      topicPools: AUTONOMOUS_STUDY_TOPICS,
      domains: targetDomains,
      customTopics,
      existingTopics: seenTopics,
      cursors,
      cursorSources: ['openalex', 'europepmc'],
    });

    let queueIdx = 0;
    let completedSteps = 0;
    let totalAdded = 0;
    let totalDuplicates = 0;
    let totalFailed = 0;
    let totalPruned = 0;
    let cursorsAdvancedCount = 0;
    let consecutiveZeroNewSteps = 0;
    let consecutiveOfflineFailures = 0;
    let lastLimitCheckAtAdded = 0;
    let totalLibraryCount = existing.length;
    let aborted = false;
    let stopReason: string | undefined;
    let blockedByLimitReason: string | undefined;

    const absoluteMaxSteps = Math.max(60, Math.min(25000, safeCount * 5));

    while (totalAdded < safeCount && completedSteps < absoluteMaxSteps && queue.length > 0) {
      if (options?.pauseController?.isPaused()) {
        await options.pauseController.waitWhilePaused(controller.signal);
      }
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }

      if (queueIdx >= queue.length) {
        queue = buildPrioritizedTopicQueue({
          topicPools: AUTONOMOUS_STUDY_TOPICS,
          domains: targetDomains,
          customTopics,
          existingTopics: seenTopics,
          cursors,
          cursorSources: ['openalex', 'europepmc'],
        });
        queueIdx = 0;
      }

      const stepGuard = resourceGuard.canRunBackgroundTask({ isManualUserTriggered: true });
      if (!stepGuard.allowed && resourceGuard.getSnapshot().emergencyBrake?.active) {
        blockedByLimitReason = stepGuard.reason;
        stopReason = stepGuard.reason;
        break;
      }

      const step = queue[queueIdx];
      queueIdx += 1;
      const estimatedStepsTotal = Math.max(
        completedSteps + 1,
        Math.min(queue.length, Math.max(10, Math.ceil(safeCount * 1.2))),
      );

      options?.onSessionProgress?.(
        tracker.setCurrentActivity({
          sourceLabel: `OpenAlex / EuropePMC (стр. ${step.minCursor}) • ${step.topic}`,
          topic: step.topic,
          domain: step.domain,
          page: step.minCursor,
        }),
      );

      onProgress?.({
        completedSteps,
        totalSteps: estimatedStepsTotal,
        addedSoFar: totalAdded,
        duplicatesSoFar: totalDuplicates,
        failedSoFar: totalFailed,
        currentTopic: step.topic,
        currentDomain: step.domain,
        currentPage: step.minCursor,
      });

      const res = await researchTopicAndLearn(step.topic, step.domain, controller.signal, { cursors });
      completedSteps += 1;
      totalAdded += res.addedCount;
      totalDuplicates += res.duplicateCount;
      totalFailed += res.failedOrTimeoutCount;
      totalPruned += res.prunedCount ?? 0;
      cursorsAdvancedCount += res.cursorsAdvancedCount ?? 0;
      totalLibraryCount = res.totalLibraryCount;

      options?.onSessionProgress?.(
        tracker.recordStep({
          added: res.addedCount,
          duplicates: res.duplicateCount,
          failed: res.failedOrTimeoutCount,
          sourceLabel: `OpenAlex / EuropePMC (стр. ${res.pageUsed ?? step.minCursor}) • ${step.topic}`,
          topic: step.topic,
          domain: step.domain,
          page: res.pageUsed ?? step.minCursor,
        }),
      );

      onProgress?.({
        completedSteps,
        totalSteps: Math.max(completedSteps, estimatedStepsTotal),
        addedSoFar: totalAdded,
        duplicatesSoFar: totalDuplicates,
        failedSoFar: totalFailed,
        currentTopic: step.topic,
        currentDomain: step.domain,
        currentPage: res.pageUsed ?? step.minCursor,
      });

      if (res.skippedReason) {
        blockedByLimitReason = res.blockedByLimitReason ?? res.skippedReason;
        stopReason = blockedByLimitReason;
        break;
      }

      if (controller.signal.aborted) {
        const abortSnap = resourceGuard.getSnapshot();
        if (abortSnap.emergencyBrake?.active) {
          blockedByLimitReason = `Аварийна RAM спирачка (${abortSnap.emergencyBrake.reason})`;
          stopReason = blockedByLimitReason;
        } else {
          aborted = true;
        }
        break;
      }

      if (totalAdded - lastLimitCheckAtAdded >= 10) {
        lastLimitCheckAtAdded = totalAdded;
        const midStorageCheck = await enforceKnowledgeStorageLimit({
          limits: resourceGuard.getSiteLimitsConfig(),
          incomingBytes: 0,
        });
        totalPruned += midStorageCheck.prunedCount;
        if (!midStorageCheck.allowed) {
          blockedByLimitReason = midStorageCheck.reason ?? 'Достигнат е файловият лимит за знания.';
          stopReason = blockedByLimitReason;
          break;
        }
      }

      if (res.addedCount === 0) {
        consecutiveZeroNewSteps += 1;
      } else {
        consecutiveZeroNewSteps = 0;
      }

      if (res.fetchedCount === 0 && res.failedOrTimeoutCount > 0) {
        consecutiveOfflineFailures += 1;
        if (consecutiveOfflineFailures >= 6 && totalAdded === 0) {
          stopReason = 'Източниците не отговориха при 6 поредни опита.';
          break;
        }
      } else {
        consecutiveOfflineFailures = 0;
      }

      if (consecutiveZeroNewSteps >= 15) {
        stopReason = '15 поредни заявки върнаха 0 нови записа (автоматично спиране).';
        break;
      }

      if (totalAdded >= safeCount) break;
      const pauseMs =
        typeof options?.pauseMsOverride === 'number'
          ? Math.max(0, options.pauseMsOverride)
          : Math.max(350, Math.min(650, resourceGuard.getPauseDelayMs() || 450));
      await sleepMsAbortable(pauseMs, controller.signal);
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }
    }

    const finalProgress = tracker.finish(
      aborted || blockedByLimitReason || stopReason ? 'stopped' : 'completed',
      stopReason,
    );
    options?.onSessionProgress?.(finalProgress);

    return {
      addedCount: totalAdded,
      duplicateCount: totalDuplicates,
      failedOrTimeoutCount: totalFailed,
      totalLibraryCount,
      ...(totalPruned > 0 ? { prunedCount: totalPruned } : {}),
      cursorsAdvancedCount,
      ...(aborted ? { aborted: true } : {}),
      ...(blockedByLimitReason
        ? { skippedReason: blockedByLimitReason, blockedByLimitReason }
        : {}),
      ...(stopReason ? { stopReason } : {}),
      finalProgress,
    };
  } finally {
    unsubscribePause?.();
    unregister();
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

function tokenMatches(qTok: string, docTok: string): boolean {
  if (qTok === docTok) return true;
  if (qTok.length >= 4 && docTok.length >= 4) {
    const pLen = Math.min(5, qTok.length, docTok.length);
    return qTok.slice(0, pLen) === docTok.slice(0, pLen);
  }
  return false;
}

/**
 * Local TF-IDF search over the unlimited IndexedDB scientific library (works 100% offline).
 * Ranks by TF-IDF relevance + domain affinity + GeminiMentor + citations + usedCount + pinned.
 */
export async function retrieveWebKnowledge(
  query: string,
  activeDomain: ExpertDomainSelection,
  limit = 10,
  preloadedItems?: WebKnowledgeItem[],
): Promise<WebKnowledgeItem[]> {
  const items = preloadedItems ?? (await getAllWebKnowledge());
  if (!Array.isArray(items) || items.length === 0 || limit <= 0) return [];

  const enTranslated = translateBulgarianQueryToEnglish(query);
  const queryKeywords = Array.from(
    new Set([
      ...extractLocalKeywords(query),
      ...extractLocalKeywords(enTranslated),
    ]),
  );

  if (queryKeywords.length === 0) {
    const filtered =
      activeDomain === 'auto'
        ? items
        : items.filter((item) => item.domain === activeDomain);
    return filtered
      .slice()
      .sort(
        (a, b) =>
          Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
          (b.usedCount ?? 0) - (a.usedCount ?? 0) ||
          (b.citations ?? 0) - (a.citations ?? 0),
      )
      .slice(0, limit);
  }

  const totalDocs = items.length;
  const docTokenList = items.map((item) =>
    item.keywords.length > 0
      ? item.keywords
      : extractLocalKeywords(
          `${item.topic} ${item.title} ${item.summary} ${item.detailedNotes ?? ''} ${(item.keyTakeaways ?? []).join(' ')}`,
        ),
  );

  const df = new Map<string, number>();
  for (const qTok of queryKeywords) {
    let count = 0;
    for (const tokens of docTokenList) {
      if (tokens.some((dt) => tokenMatches(qTok, dt))) count += 1;
    }
    df.set(qTok, count);
  }

  const scored = items.map((item, idx) => {
    const tokens = docTokenList[idx];
    let tfidf = 0;
    let matchedCount = 0;

    for (const qTok of queryKeywords) {
      if (tokens.some((dt) => tokenMatches(qTok, dt))) {
        matchedCount += 1;
        const docFreq = df.get(qTok) ?? 1;
        const idf = Math.log(1 + (totalDocs + 1) / (docFreq + 1)) + 1;
        const tf = 1 / Math.sqrt(Math.max(1, tokens.length));
        tfidf += tf * idf * 6;
      }
    }

    const domainBonus =
      activeDomain !== 'auto' && item.domain === activeDomain ? 1.8 : 0;
    const mentorBonus = item.sourceName === 'GeminiMentor' ? 1.1 : 0;
    const citationBonus =
      typeof item.citations === 'number' && item.citations > 0
        ? Math.min(1.6, Math.log10(1 + item.citations) * 0.55)
        : 0;
    const usedCount = typeof item.usedCount === 'number' && Number.isFinite(item.usedCount) ? item.usedCount : 0;
    const usageBonus = usedCount > 0 ? Math.min(1.8, Math.log2(1 + usedCount) * 0.65) : 0;
    const pinnedBonus = item.pinned === true ? 1.4 : 0;

    return {
      item,
      matchedCount,
      score: tfidf + domainBonus + mentorBonus + citationBonus + usageBonus + pinnedBonus,
    };
  });

  return scored
    .filter((s) => s.matchedCount > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.item);
}

export function formatWebKnowledgeContextBlock(items: WebKnowledgeItem[]): string {
  if (!Array.isArray(items) || items.length === 0) return '';
  const lines = [
    'НАУЧНА БИБЛИОТЕКА НА МОЗЪКА (Локален IndexedDB, OpenAlex/EuropePMC/Wikipedia/GeminiMentor):',
    ...items.map((item) => {
      const yearTag = item.year ? `, ${item.year}` : '';
      const citesTag =
        typeof item.citations === 'number' && item.citations > 0
          ? `, ${item.citations} цит.`
          : '';
      const pinTag = item.pinned ? ', 📌' : '';
      const takeawaysPart =
        Array.isArray(item.keyTakeaways) && item.keyTakeaways.length > 0
          ? ` | Изводи: ${item.keyTakeaways.slice(0, 3).join(' · ')}`
          : '';
      const body =
        item.detailedNotes && item.detailedNotes.length > item.summary.length
          ? trimSummary(item.detailedNotes, 720)
          : item.summary;
      return `- [${item.sourceName}${yearTag}${citesTag}${pinTag}] ${item.title}: ${body}${takeawaysPart}`;
    }),
  ];
  return lines.join('\n');
}

/**
 * Exports the entire unlimited scientific library from IndexedDB as a downloadable JSON string.
 */
export async function exportWebKnowledgeJson(): Promise<string> {
  const items = await getAllWebKnowledge();
  return JSON.stringify(
    {
      schema: 'SiteBrainVault.webKnowledge.v1',
      exportedAt: new Date().toISOString(),
      count: items.length,
      items,
    },
    null,
    2,
  );
}

/**
 * Imports scientific studies from a `.json` File or raw JSON string into IndexedDB (unlimited, deduplicated).
 */
export async function importWebKnowledgeJson(
  fileOrJsonText: File | string,
): Promise<{ addedCount: number; totalCount: number; error?: string }> {
  try {
    const rawText =
      typeof fileOrJsonText === 'string'
        ? fileOrJsonText
        : await fileOrJsonText.text();
    const parsed = JSON.parse(rawText) as
      | WebKnowledgeItem[]
      | { items?: WebKnowledgeItem[] };
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.items)
        ? parsed.items
        : [];
    const valid = list
      .map((item) => sanitizeWebKnowledgeItem(item))
      .filter((item): item is WebKnowledgeItem => item !== null);
    if (valid.length === 0) {
      return {
        addedCount: 0,
        totalCount: (await getAllWebKnowledge()).length,
        error: 'Файлът не съдържа валидни научни записи.',
      };
    }
    const saved = await saveWebKnowledgeItems(valid);
    return {
      addedCount: saved.added.length,
      totalCount: saved.totalCount,
    };
  } catch {
    return {
      addedCount: 0,
      totalCount: (await getAllWebKnowledge()).length,
      error: 'Невалиден JSON файл за научна библиотека.',
    };
  }
}

/**
 * Extracts structured lessons locally when the user pastes an answer from Gemini Pro (0 API)
 * so the bot absorbs it as `GeminiMentor` knowledge in IndexedDB.
 */
export function extractLessonsFromPastedGeminiText(
  rawText: string,
  domain: ExpertDomain,
  topicHint?: string,
): WebKnowledgeItem[] {
  const clean = rawText.trim();
  if (clean.length < 20) return [];

  // Split by bullet points or paragraphs
  const chunks = clean
    .split(/\n{2,}|(?=\n\s*[-•*\d]+[.)]\s+)/)
    .map((c) => c.replace(/^\s*[-•*\d]+[.)]\s*/, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim())
    .filter((c) => c.length >= 24);

  const selected = (chunks.length > 0 ? chunks : [clean]).slice(0, 5);
  const nowIso = new Date().toISOString();

  return selected.map((chunk, idx) => {
    const colonIdx = chunk.indexOf(':');
    const title =
      colonIdx > 5 && colonIdx < 90
        ? chunk.slice(0, colonIdx).trim()
        : (topicHint?.trim() || `Урок от Gemini Pro #${idx + 1}`).slice(0, 120);
    const summary = trimSummary(chunk, 600);
    const detailedNotes = trimSummary(chunk, 1500);
    const keyTakeaways = extractKeyTakeaways(chunk, 5);
    return {
      id: `gm_paste_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      domain,
      topic: (topicHint?.trim() || title).slice(0, 100),
      title: title.slice(0, 180),
      summary,
      detailedNotes,
      ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
      usedCount: 0,
      pinned: false,
      sourceName: 'GeminiMentor',
      url: '',
      keywords: extractLocalKeywords(`${topicHint ?? ''} ${title} ${summary}`),
      confidence: 86,
      learnedAt: nowIso,
    };
  });
}
