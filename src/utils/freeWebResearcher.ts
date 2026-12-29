import type {
  ExpertDomain,
  ExpertDomainSelection,
  FitnessHealthDomain,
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

export const AUTONOMOUS_STUDY_TOPICS: Record<ExpertDomain, string[]> = {
  sport: [
    'resistance training volume mechanical tension muscle hypertrophy',
    'RIR RPE autoregulation strength progression resistance training',
    'protein intake distribution muscle protein synthesis hypertrophy',
    'creatine monohydrate strength power cognitive performance',
    'body recomposition resistance training caloric deficit protein',
    'deload week periodization neuromuscular fatigue recovery',
    'tendon adaptation isometric heavy slow resistance injury prevention',
    'concurrent training strength endurance interference effect',
    'sleep deprivation maximal strength power athletic performance',
    'calisthenics weighted pullups dips upper body hypertrophy',
    'stretch mediated hypertrophy lengthened partials resistance training',
    'rest intervals between sets hypertrophy strength resistance training',
    'caffeine ergogenic aid strength power endurance dosing',
    'boxing punch force rotational power plyometric conditioning',
    'eccentric overload tendon stiffness hamstring injury prevention',
  ],
  health: [
    'heart rate variability HRV autonomic recovery training readiness',
    'sleep architecture REM slow wave sleep athletic recovery',
    'caffeine half-life afternoon timing sleep latency deep sleep',
    'circadian rhythm morning sunlight melatonin sleep quality',
    'nicotine endothelial dysfunction nitric oxide vasoconstriction',
    'chronic stress cortisol sleep disruption immune metabolism',
    'magnesium glycinate L-theanine sleep quality clinical trials',
    'Zone 2 aerobic training mitochondrial density resting heart rate',
    'insulin sensitivity glycemic control resistance training walking',
    'omega-3 EPA DHA vitamin D inflammation athletic recovery',
    'electrolytes sodium potassium hydration cognitive performance',
    'sauna heat exposure cardiovascular health heart rate variability',
    'glycine taurine sleep quality body temperature regulation',
    'gut microbiome athletic recovery inflammation polyphenols',
    'blood biomarkers ferritin vitamin B12 thyroid athletes',
  ],
  sexology_love: [
    'exercise sleep testosterone nitric oxide male erectile function',
    'sexual performance anxiety sympathetic nervous system arousal',
    'pelvic floor muscle training erectile function ejaculatory control',
    'L-citrulline endothelial nitric oxide vasodilation sexual health',
    'adult attachment styles anxious avoidant secure romantic relationships',
    'romantic relationship communication Gottman bids repair intimacy',
    'dopamine oxytocin pair bonding romantic love neuroscience',
    'healthy interpersonal boundaries self-respect relationship satisfaction',
    'sleep deprivation cortisol stress libido sexual desire',
    'emotional intimacy vulnerability sexual satisfaction long-term couples',
    'prostate health physical activity pelvic blood flow men',
    'zinc boron vitamin D testosterone male reproductive health',
    'sexual refractory period prolactin dopamine neurobiology',
    'nonverbal communication charisma eye contact interpersonal attraction',
    'emotional regulation conflict de-escalation romantic couples',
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

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = REQUEST_TIMEOUT_MS,
  externalSignal?: AbortSignal,
): Promise<T | null> {
  if (externalSignal?.aborted) return null;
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
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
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

async function fetchOpenAlexStudies(
  enQuery: string,
  originalTopic: string,
  domain: ExpertDomain,
  signal?: AbortSignal,
): Promise<WebKnowledgeItem[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(enQuery)}&filter=publication_year:>2018&sort=cited_by_count:desc&per-page=8`;
  const data = await fetchJsonWithTimeout<OpenAlexResponse>(url, REQUEST_TIMEOUT_MS, signal);
  if (!data?.results || !Array.isArray(data.results)) return [];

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

  return out;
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
  domain: ExpertDomain,
  signal?: AbortSignal,
): Promise<WebKnowledgeItem[]> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(enQuery)}&format=json&resultType=core&pageSize=8`;
  const data = await fetchJsonWithTimeout<EuropePmcResponse>(url, REQUEST_TIMEOUT_MS, signal);
  const results = data?.resultList?.result;
  if (!Array.isArray(results)) return [];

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

  return out;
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
  domain: ExpertDomain,
  signal?: AbortSignal,
): Promise<WebKnowledgeItem | null> {
  const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchQuery)}&srlimit=1&utf8=1&format=json&origin=*`;
  const searchRes = await fetchJsonWithTimeout<WikiSearchResponse>(searchUrl, REQUEST_TIMEOUT_MS, signal);
  const topTitle = searchRes?.query?.search?.[0]?.title?.trim();
  if (!topTitle) return null;

  const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle.replace(/ /g, '_'))}`;
  const summaryRes = await fetchJsonWithTimeout<WikiSummaryResponse>(summaryUrl, REQUEST_TIMEOUT_MS, signal);
  const extract = summaryRes?.extract?.trim() || '';
  if (extract.length < 40) return null;

  const title = (summaryRes?.title || topTitle).trim();
  const pageUrl =
    summaryRes?.content_urls?.desktop?.page ||
    `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
  const summary = trimSummary(extract, 600);
  const detailedNotes = trimSummary(extract, 1500);
  const keyTakeaways = extractKeyTakeaways(extract, 5);

  return {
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
  };
}

export interface ResearchTopicResult {
  addedCount: number;
  fetchedCount: number;
  totalLibraryCount: number;
  addedItems: WebKnowledgeItem[];
  enQuery: string;
  prunedCount?: number;
  skippedReason?: string;
}

/**
 * Mode 1: On-demand free scientific research across OpenAlex, Europe PMC, and Wikipedia (0 API keys, 0 €).
 * Enforces siteLimitsConfig before persisting to IndexedDB (`SiteBrainVault`).
 */
export async function researchTopicAndLearn(
  query: string,
  domain: ExpertDomain,
  signal?: AbortSignal,
  options?: {
    limits?: Partial<SiteLimitsConfig> | null;
    databaseJsonBytes?: number;
  },
): Promise<ResearchTopicResult> {
  const safeDomain: FitnessHealthDomain = domain === 'sport' ? 'sport' : 'health';
  const cleanQuery = query.trim();
  if (!cleanQuery || signal?.aborted) {
    const all = await getAllWebKnowledge();
    return { addedCount: 0, fetchedCount: 0, totalLibraryCount: all.length, addedItems: [], enQuery: '' };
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
      totalLibraryCount: all.length,
      addedItems: [],
      enQuery: '',
      prunedCount: preCheck.prunedCount,
      skippedReason: preCheck.reason,
    };
  }

  const enQuery = translateBulgarianQueryToEnglish(cleanQuery);
  const [oaItems, epmcItems, bgWiki, enWiki] = await Promise.all([
    fetchOpenAlexStudies(enQuery, cleanQuery, safeDomain, signal),
    fetchEuropePmcStudies(enQuery, cleanQuery, safeDomain, signal),
    /[а-яё]/i.test(cleanQuery)
      ? fetchWikipediaSummary('bg', cleanQuery, cleanQuery, safeDomain, signal)
      : Promise.resolve(null),
    fetchWikipediaSummary('en', enQuery, cleanQuery, safeDomain, signal),
  ]);

  if (signal?.aborted) {
    const all = await getAllWebKnowledge();
    return { addedCount: 0, fetchedCount: 0, totalLibraryCount: all.length, addedItems: [], enQuery };
  }

  const combined: WebKnowledgeItem[] = [
    ...oaItems.slice(0, 5),
    ...epmcItems.slice(0, 5),
    ...(bgWiki ? [bgWiki] : []),
    ...(enWiki ? [enWiki] : []),
  ];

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
      totalLibraryCount: all.length,
      addedItems: [],
      enQuery,
      prunedCount: preCheck.prunedCount + writeCheck.prunedCount,
      skippedReason: writeCheck.reason,
    };
  }

  const saved = await saveWebKnowledgeItems(combined);
  return {
    addedCount: saved.added.length,
    fetchedCount: combined.length,
    totalLibraryCount: saved.totalCount,
    addedItems: saved.added,
    enQuery,
    ...(preCheck.prunedCount + writeCheck.prunedCount > 0
      ? { prunedCount: preCheck.prunedCount + writeCheck.prunedCount }
      : {}),
  };
}

function pickRotatingTopic(
  domain: ExpertDomain,
  existingTopics: Set<string>,
  customTopics?: string[],
): string {
  const customPool = (customTopics ?? []).filter((t) => t.trim().length >= 3);
  const basePool = AUTONOMOUS_STUDY_TOPICS[domain];
  const combined = [...customPool, ...basePool];
  const unseen = combined.filter((t) => !existingTopics.has(t.toLowerCase()));
  const pool = unseen.length > 0 ? unseen : combined;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] || basePool[0];
}

/**
 * Mode 2: Daily autonomous study strictly across Fitness & Health (`sport`, `health`) (0 API keys, 0 €).
 */
export async function runDailyAutonomousStudy(
  customTopics?: string[],
  options?: { isManualUserTriggered?: boolean; signal?: AbortSignal },
): Promise<{ addedCount: number; totalLibraryCount: number; topicsStudied: string[]; skippedReason?: string }> {
  const guardCheck = resourceGuard.canRunBackgroundTask({
    isManualUserTriggered: options?.isManualUserTriggered,
  });
  if (!guardCheck.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      totalLibraryCount: existing.length,
      topicsStudied: [],
      skippedReason: guardCheck.reason,
    };
  }

  const storageCheck = await enforceKnowledgeStorageLimit({
    limits: resourceGuard.getSiteLimitsConfig(),
  });
  if (!storageCheck.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      totalLibraryCount: existing.length,
      topicsStudied: [],
      skippedReason: storageCheck.reason,
    };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  options?.signal?.addEventListener('abort', onExternalAbort, { once: true });
  const unregister = resourceGuard.registerTask(controller, 'Дневно Фитнес & Здраве обучение');

  try {
    const existing = await getAllWebKnowledge();
    const seenTopics = new Set(existing.map((i) => i.topic.toLowerCase()));
    const domains: FitnessHealthDomain[] = ['sport', 'health'];

    let addedCount = 0;
    let totalLibraryCount = existing.length;
    const topicsStudied: string[] = [];

    for (let i = 0; i < domains.length; i += 1) {
      if (controller.signal.aborted) break;
      const domain = domains[i];
      const topic = pickRotatingTopic(domain, seenTopics, domain === 'sport' ? customTopics : undefined);
      topicsStudied.push(topic);
      const res = await researchTopicAndLearn(topic, domain, controller.signal);
      if (res.skippedReason) {
        return {
          addedCount,
          totalLibraryCount: res.totalLibraryCount,
          topicsStudied,
          skippedReason: res.skippedReason,
        };
      }
      addedCount += res.addedCount;
      totalLibraryCount = res.totalLibraryCount;
      seenTopics.add(topic.toLowerCase());
      if (i < domains.length - 1 && !controller.signal.aborted) {
        const delayMs = Math.max(250, resourceGuard.getPauseDelayMs() || 400);
        await sleepMs(delayMs);
      }
    }

    return { addedCount, totalLibraryCount, topicsStudied };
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
): Promise<{ addedCount: number; totalLibraryCount: number; domain: ExpertDomain; topic: string; skippedReason?: string }> {
  const guardCheck = resourceGuard.canRunBackgroundTask();
  if (!guardCheck.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      totalLibraryCount: existing.length,
      domain: 'health',
      topic: '',
      skippedReason: guardCheck.reason,
    };
  }

  const storagePre = await enforceKnowledgeStorageLimit({
    limits: resourceGuard.getSiteLimitsConfig(),
  });
  if (!storagePre.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      totalLibraryCount: existing.length,
      domain: 'health',
      topic: '',
      skippedReason: storagePre.reason,
    };
  }

  const controller = new AbortController();
  const unregister = resourceGuard.registerTask(controller, 'Тихо фоново обучение (Фитнес & Здраве)');

  try {
    const existing = await getAllWebKnowledge();
    const seenTopics = new Set(existing.map((i) => i.topic.toLowerCase()));

    // Pick between sport & health ONLY (strictly no dating/sexology)
    const counts: Record<FitnessHealthDomain, number> = { sport: 0, health: 0 };
    for (const item of existing) {
      if (item.domain === 'sport' || item.domain === 'health') {
        counts[item.domain] += 1;
      }
    }
    const domain: FitnessHealthDomain = counts.sport <= counts.health ? 'sport' : 'health';

    const topic = pickRotatingTopic(domain, seenTopics, customTopics);
    const enQuery = translateBulgarianQueryToEnglish(topic);

    // Light footprint: 1 OpenAlex + 1 EuropePMC call, store up to 2 fresh studies
    const [oa, epmc] = await Promise.all([
      fetchOpenAlexStudies(enQuery, topic, domain, controller.signal),
      fetchEuropePmcStudies(enQuery, topic, domain, controller.signal),
    ]);
    if (controller.signal.aborted) {
      return {
        addedCount: 0,
        totalLibraryCount: existing.length,
        domain,
        topic,
        skippedReason: 'Прекъснато от RAM защитата.',
      };
    }
    const batch = [...oa.slice(0, 1), ...epmc.slice(0, 1)];
    const writeCheck = await enforceKnowledgeStorageLimit({
      limits: resourceGuard.getSiteLimitsConfig(),
      incomingBytes: measureJsonBytes(batch),
    });
    if (!writeCheck.allowed) {
      return {
        addedCount: 0,
        totalLibraryCount: existing.length,
        domain,
        topic,
        skippedReason: writeCheck.reason,
      };
    }

    const saved = await saveWebKnowledgeItems(batch);

    return {
      addedCount: saved.added.length,
      totalLibraryCount: saved.totalCount,
      domain,
      topic,
    };
  } finally {
    unregister();
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface DeepStudyProgress {
  completedSteps: number;
  totalSteps: number;
  addedSoFar: number;
  currentTopic: string;
  currentDomain: ExpertDomain;
}

/**
 * Mode 4: Intensive Deep Study Session — fetches up to `count` (15 / 30 / 50) studies with ResourceGuard pauses,
 * live progress, and AbortSignal / Emergency RAM Brake cancellation support.
 */
export async function runDeepStudyBatch(
  domain: ExpertDomain | 'all',
  count = 15,
  onProgress?: (progress: DeepStudyProgress) => void,
  customTopics?: string[],
  signal?: AbortSignal,
): Promise<{ addedCount: number; totalLibraryCount: number; aborted?: boolean; skippedReason?: string }> {
  const guardCheck = resourceGuard.canRunBackgroundTask({ isManualUserTriggered: true });
  if (!guardCheck.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      totalLibraryCount: existing.length,
      aborted: true,
      skippedReason: guardCheck.reason,
    };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener('abort', onExternalAbort, { once: true });
  }
  const unregister = resourceGuard.registerTask(controller, `Интензивна сесия (+${count})`);

  try {
    const existing = await getAllWebKnowledge();
    const seenTopics = new Set(existing.map((i) => i.topic.toLowerCase()));

    const targetDomains: FitnessHealthDomain[] =
      domain === 'sport'
        ? ['sport']
        : domain === 'health'
          ? ['health']
          : ['sport', 'health'];

    const queue: Array<{ domain: ExpertDomain; topic: string }> = [];
    const addedTopicSet = new Set<string>();

    // Prioritize custom topics first
    if (Array.isArray(customTopics)) {
      for (const ct of customTopics) {
        const clean = ct.trim();
        if (!clean || addedTopicSet.has(clean.toLowerCase())) continue;
        const dom = targetDomains[queue.length % targetDomains.length];
        queue.push({ domain: dom, topic: clean });
        addedTopicSet.add(clean.toLowerCase());
      }
    }

    // Round-robin built-in scientific topics across target domains
    const maxPerDomain = Math.max(...targetDomains.map((d) => AUTONOMOUS_STUDY_TOPICS[d].length));
    for (let i = 0; i < maxPerDomain; i += 1) {
      for (const dom of targetDomains) {
        const topic = AUTONOMOUS_STUDY_TOPICS[dom][i];
        if (!topic || addedTopicSet.has(topic.toLowerCase())) continue;
        if (!seenTopics.has(topic.toLowerCase())) {
          queue.push({ domain: dom, topic });
          addedTopicSet.add(topic.toLowerCase());
        }
      }
    }
    for (let i = 0; i < maxPerDomain; i += 1) {
      for (const dom of targetDomains) {
        const topic = AUTONOMOUS_STUDY_TOPICS[dom][i];
        if (!topic || addedTopicSet.has(topic.toLowerCase())) continue;
        queue.push({ domain: dom, topic });
        addedTopicSet.add(topic.toLowerCase());
      }
    }

    const maxSteps = Math.min(queue.length, Math.max(4, Math.ceil(count / 2)));
    let totalAdded = 0;
    let totalLibraryCount = existing.length;
    let aborted = false;

    for (let idx = 0; idx < maxSteps; idx += 1) {
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }
      const step = queue[idx];
      onProgress?.({
        completedSteps: idx,
        totalSteps: maxSteps,
        addedSoFar: totalAdded,
        currentTopic: step.topic,
        currentDomain: step.domain,
      });

      const res = await researchTopicAndLearn(step.topic, step.domain, controller.signal);
      totalAdded += res.addedCount;
      totalLibraryCount = res.totalLibraryCount;

      onProgress?.({
        completedSteps: idx + 1,
        totalSteps: maxSteps,
        addedSoFar: totalAdded,
        currentTopic: step.topic,
        currentDomain: step.domain,
      });

      if (controller.signal.aborted) {
        aborted = true;
        break;
      }
      if (totalAdded >= count) break;
      if (idx < maxSteps - 1) {
        const pauseMs = Math.max(250, resourceGuard.getPauseDelayMs() || 400);
        await sleepMs(pauseMs);
        if (controller.signal.aborted) {
          aborted = true;
          break;
        }
      }
    }

    return {
      addedCount: totalAdded,
      totalLibraryCount,
      ...(aborted ? { aborted: true } : {}),
    };
  } finally {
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
