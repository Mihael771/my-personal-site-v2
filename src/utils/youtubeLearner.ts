import type {
  AiModelSelection,
  ApiQuotaState,
  FitnessHealthDomain,
  LearningSessionProgress,
  LearningSourceId,
  SiteLimitsConfig,
  WebKnowledgeItem,
} from '../types/fitness';
import {
  getAllWebKnowledge,
  saveWebKnowledgeItems,
} from './imageVault';
import { extractLocalKeywords } from './localBrain';
import {
  enforceKnowledgeStorageLimit,
  measureJsonBytes,
} from './storageDiagnostics';
import { callGeminiWaterfallText } from './liveAiCoach';
import {
  AUTONOMOUS_STUDY_TOPICS,
  extractKeyTakeaways,
  researchTopicAndLearn,
  translateBulgarianQueryToEnglish,
  type DeepStudyProgress,
} from './freeWebResearcher';
import { resourceGuard } from './resourceGuard';
import {
  advanceCrawlCursor,
  buildPrioritizedTopicQueue,
  getCrawlCursor,
  loadCrawlCursors,
  type StudySessionDiagnostics,
} from './crawlCursors';
import {
  LearningSessionEtaTracker,
  LearningSessionPauseController,
  sanitizeBatchTarget,
} from './learningSessionProgress';

export const DEFAULT_LEARNING_SOURCES: LearningSourceId[] = [
  'science',
  'youtube',
  'reddit',
  'stackexchange',
];

export interface CuratedYouTubeChannel {
  id: string;
  channelId: string;
  name: string;
  domain: FitnessHealthDomain;
  focusLabel: string;
}

/**
 * Curated evidence-based Fitness & Health YouTube channels ONLY (strictly sport & health).
 */
export const CURATED_YOUTUBE_CHANNELS: CuratedYouTubeChannel[] = [
  {
    id: 'yt_jeff_nippard',
    channelId: 'UC68TLK0mAEzUyHx5x5k-S1Q',
    name: 'Jeff Nippard',
    domain: 'sport',
    focusLabel: 'Хипертрофия, техника и наука за силата',
  },
  {
    id: 'yt_rp_hypertrophy',
    channelId: 'UCfQgsKhHjSyRLOp9mnffqVg',
    name: 'Renaissance Periodization',
    domain: 'sport',
    focusLabel: 'Обем (MEV/MRV), делоуд и хранене',
  },
  {
    id: 'yt_squat_university',
    channelId: 'UCyPYQTT20IgzVw92LDvtClw',
    name: 'Squat University',
    domain: 'sport',
    focusLabel: 'Мобилност, стави и превенция на контузии',
  },
  {
    id: 'yt_huberman_lab',
    channelId: 'UC2D2CMWXMOVWx7giW1n3LIg',
    name: 'Huberman Lab',
    domain: 'health',
    focusLabel: 'Сън, циркаден ритъм, HRV и нервна система',
  },
  {
    id: 'yt_peter_attia',
    channelId: 'UC8kGsMa0LygSX9nkBcBH1Sg',
    name: 'Peter Attia MD',
    domain: 'health',
    focusLabel: 'VO2 max, дълголетие, метаболитно здраве и биометрия',
  },
  {
    id: 'yt_house_of_hypertrophy',
    channelId: 'UCe7sB5B7tJ3kS9mM8T_2jLA',
    name: 'House of Hypertrophy',
    domain: 'sport',
    focusLabel: 'Научни мета-анализи за мускулен растеж и обем',
  },
  {
    id: 'yt_stronger_by_science',
    channelId: 'UCf_p3v7pA5Q2y2u0C1jG8iQ',
    name: 'Stronger By Science',
    domain: 'sport',
    focusLabel: 'Силова периодизация, RIR и спортно хранене',
  },
  {
    id: 'yt_foundmyfitness',
    channelId: 'UCWF8trOPOilLMtzoz3zarWw',
    name: 'FoundMyFitness',
    domain: 'health',
    focusLabel: 'Хранене, микронутриенти, сън, сауна и имунитет',
  },
];

export const FITNESS_HEALTH_SUBREDDITS: Record<FitnessHealthDomain, string[]> = {
  sport: [
    'Fitness',
    'weightroom',
    'naturalbodybuilding',
    'strength_training',
    'nutrition',
    'AdvancedFitness',
    'bodyweightfitness',
    'running',
  ],
  health: [
    'sleep',
    'Health',
    'Biohackers',
    'Supplements',
    'PeterAttia',
    'HubermanLab',
    'Longevity',
    'HeartHealth',
  ],
};

export const STACK_EXCHANGE_SITES: Record<FitnessHealthDomain, string[]> = {
  sport: ['fitness'],
  health: ['medicalsciences', 'biology'],
};

const REDDIT_TIME_WINDOWS = ['month', 'year', 'all', 'week'] as const;

const YOUTUBE_FREE_SEARCH_ENDPOINTS: Array<{
  kind: 'piped' | 'invidious';
  baseUrl: string;
}> = [
  { kind: 'piped', baseUrl: 'https://pipedapi.kavin.rocks' },
  { kind: 'invidious', baseUrl: 'https://inv.nadeko.net' },
];

export function coerceFitnessHealthDomain(domain?: string | null): FitnessHealthDomain {
  if (domain === 'sport') return 'sport';
  return 'health';
}

function trimClean(text: string, maxLen: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLen - 1)).trim()}…`;
}

type FetchOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; aborted: boolean };

async function fetchJsonWithOutcome<T>(
  url: string,
  timeoutMs = 7000,
  externalSignal?: AbortSignal,
): Promise<FetchOutcome<T>> {
  if (externalSignal?.aborted) return { ok: false, aborted: true };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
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

async function fetchJsonWithAbort<T>(
  url: string,
  timeoutMs = 7000,
  externalSignal?: AbortSignal,
): Promise<T | null> {
  const outcome = await fetchJsonWithOutcome<T>(url, timeoutMs, externalSignal);
  return outcome.ok ? outcome.data : null;
}

async function fetchTextWithOutcome(
  url: string,
  timeoutMs = 7000,
  externalSignal?: AbortSignal,
): Promise<FetchOutcome<string>> {
  if (externalSignal?.aborted) return { ok: false, aborted: true };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, aborted: false };
    return { ok: true, data: await res.text() };
  } catch {
    return { ok: false, aborted: Boolean(externalSignal?.aborted) };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Strips HTML tags and decodes common HTML entities cleanly using DOMParser in browser
 * or pure string decoding in Node tests (0 dependencies).
 */
export function stripHtmlEntities(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
      return (doc.body?.textContent ?? '').replace(/\s+/g, ' ').trim();
    } catch {
      // Fallback below
    }
  }
  return rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// 1. YouTube Learner (URL Parser, oEmbed, Atom RSS XML via DOMParser, Notes)
// ============================================================================

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Bare 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return vParam;
      }
      const parts = url.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') &&
        /^[a-zA-Z0-9_-]{11}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }

  return null;
}

export interface YouTubeOEmbedMeta {
  title: string;
  authorName: string;
  authorUrl?: string;
}

export async function fetchYouTubeOEmbedMeta(
  videoUrl: string,
  signal?: AbortSignal,
): Promise<YouTubeOEmbedMeta | null> {
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`;
  const data = await fetchJsonWithAbort<{
    title?: string;
    author_name?: string;
    author_url?: string;
  }>(endpoint, 6500, signal);

  if (!data?.title) return null;
  return {
    title: data.title.trim(),
    authorName: (data.author_name ?? 'YouTube').trim(),
    authorUrl: data.author_url?.trim(),
  };
}

/**
 * Pure parser for YouTube Channel Atom RSS XML feeds (`feeds/videos.xml?channel_id=...`).
 * Uses native DOMParser in browser and pure XML extraction fallback in Node test runs.
 */
export function parseYouTubeAtomFeedXml(
  xmlText: string,
  channel: Pick<CuratedYouTubeChannel, 'name' | 'domain' | 'focusLabel'>,
  limit = 4,
): WebKnowledgeItem[] {
  if (!xmlText || !xmlText.includes('<entry')) return [];
  const safeDomain = coerceFitnessHealthDomain(channel.domain);
  const items: WebKnowledgeItem[] = [];

  const buildItem = (entry: {
    videoId: string;
    title: string;
    description: string;
    published?: string;
    link?: string;
  }) => {
    const cleanTitle = stripHtmlEntities(entry.title).slice(0, 220);
    if (cleanTitle.length < 6) return;
    const cleanDesc = stripHtmlEntities(entry.description);
    const bodyText =
      cleanDesc.length >= 35
        ? cleanDesc
        : `YouTube видео от ${channel.name} (${channel.focusLabel}): ${cleanTitle}.`;
    const summary = trimClean(bodyText, 560);
    const detailedNotes = trimClean(bodyText, 1450);
    const keyTakeaways = extractKeyTakeaways(bodyText, 4);
    const yearMatch = entry.published ? /^(\d{4})/.exec(entry.published) : null;
    const year = yearMatch ? Number(yearMatch[1]) : undefined;
    const url =
      entry.link ||
      (entry.videoId ? `https://www.youtube.com/watch?v=${entry.videoId}` : '');

    items.push({
      id: `yt_${entry.videoId || Math.random().toString(36).slice(2, 9)}`,
      domain: safeDomain,
      topic: `${channel.name} — ${channel.focusLabel}`.slice(0, 100),
      title: `${cleanTitle} (${channel.name})`,
      summary,
      detailedNotes,
      ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
      usedCount: 0,
      pinned: false,
      sourceName: 'YouTube',
      url,
      ...(year ? { year } : {}),
      keywords: extractLocalKeywords(`${channel.name} ${cleanTitle} ${summary}`),
      confidence: 80,
      learnedAt: new Date().toISOString(),
    });
  };

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
      const entries = Array.from(doc.getElementsByTagName('entry')).slice(0, limit);
      for (const el of entries) {
        const videoId =
          el.getElementsByTagName('yt:videoId')[0]?.textContent?.trim() ??
          el.getElementsByTagName('videoId')[0]?.textContent?.trim() ??
          '';
        const title = el.getElementsByTagName('title')[0]?.textContent?.trim() ?? '';
        const description =
          el.getElementsByTagName('media:description')[0]?.textContent?.trim() ??
          el.getElementsByTagName('description')[0]?.textContent?.trim() ??
          '';
        const published = el.getElementsByTagName('published')[0]?.textContent?.trim();
        const linkEl = el.getElementsByTagName('link')[0];
        const link = linkEl?.getAttribute('href') ?? undefined;
        buildItem({ videoId, title, description, published, link });
      }
      if (items.length > 0) return items;
    } catch {
      // Fall through to pure XML regex parser
    }
  }

  const entryBlocks = xmlText.match(/<entry[\s\S]*?<\/entry>/gi) ?? [];
  for (const block of entryBlocks.slice(0, limit)) {
    const pickTag = (tag: string): string => {
      const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
      return m ? m[1].trim() : '';
    };
    const linkMatch = /<link[^>]+href=["']([^"']+)["']/i.exec(block);
    buildItem({
      videoId: pickTag('yt:videoId') || pickTag('videoId'),
      title: pickTag('title'),
      description: pickTag('media:description') || pickTag('description'),
      published: pickTag('published') || undefined,
      link: linkMatch?.[1],
    });
  }

  return items;
}

export async function fetchCuratedYouTubeChannelFeed(
  channel: CuratedYouTubeChannel,
  signal?: AbortSignal,
): Promise<{ items: WebKnowledgeItem[]; failed: boolean; aborted: boolean }> {
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.channelId)}`;
  const outcome = await fetchTextWithOutcome(rssUrl, 6000, signal);
  if (!outcome.ok) {
    return { items: [], failed: !outcome.aborted, aborted: outcome.aborted };
  }
  return {
    items: parseYouTubeAtomFeedXml(outcome.data, channel, 4),
    failed: false,
    aborted: false,
  };
}

interface PipedSearchItem {
  url?: string;
  title?: string;
  uploaderName?: string;
  shortDescription?: string;
  duration?: number;
  views?: number;
}

interface InvidiousSearchItem {
  videoId?: string;
  title?: string;
  author?: string;
  description?: string;
  viewCount?: number;
  published?: number;
}

export function parsePipedOrInvidiousSearch(
  payload: unknown,
  originalTopic: string,
  domain: FitnessHealthDomain,
): WebKnowledgeItem[] {
  const safeDomain = coerceFitnessHealthDomain(domain);
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { items?: unknown[] } | null)?.items)
      ? ((payload as { items: unknown[] }).items)
      : [];
  if (rawList.length === 0) return [];

  const out: WebKnowledgeItem[] = [];
  for (const raw of rawList.slice(0, 5)) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as PipedSearchItem & InvidiousSearchItem;
    const title = stripHtmlEntities(p.title ?? '').slice(0, 210);
    if (title.length < 10) continue;

    let videoId = typeof p.videoId === 'string' ? p.videoId.trim() : '';
    if (!videoId && typeof p.url === 'string') {
      const match = /[?&]v=([a-zA-Z0-9_-]{11})/.exec(p.url);
      if (match) videoId = match[1];
    }
    if (!videoId) continue;

    const author = (p.uploaderName || p.author || 'YouTube').trim();
    const rawDesc = stripHtmlEntities(p.shortDescription || p.description || '');
    const body =
      rawDesc.length >= 35
        ? rawDesc
        : `YouTube видео от ${author} по темата „${originalTopic}“: ${title}.`;
    const summary = trimClean(body, 560);
    const detailedNotes = trimClean(body, 1450);
    const keyTakeaways = extractKeyTakeaways(body, 4);
    const year =
      typeof p.published === 'number' && p.published > 0
        ? new Date(p.published * 1000).getUTCFullYear()
        : undefined;

    out.push({
      id: `yt_${videoId}`,
      domain: safeDomain,
      topic: originalTopic.slice(0, 100),
      title: `${title} (${author})`,
      summary,
      detailedNotes,
      ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
      usedCount: 0,
      pinned: false,
      sourceName: 'YouTube',
      url: `https://www.youtube.com/watch?v=${videoId}`,
      ...(year ? { year } : {}),
      keywords: extractLocalKeywords(`${originalTopic} ${author} ${title} ${summary}`),
      confidence: 78,
      learnedAt: new Date().toISOString(),
    });
  }

  return out;
}

export async function fetchYouTubeFitnessHealthItems(
  enQuery: string,
  originalTopic: string,
  domain: FitnessHealthDomain,
  signal?: AbortSignal,
  page = 1,
): Promise<{ items: WebKnowledgeItem[]; failedCount: number; aborted: boolean }> {
  const safeDomain = coerceFitnessHealthDomain(domain);
  const safePage = Math.max(1, Math.floor(page));
  const queryVariant =
    safePage % 3 === 1
      ? enQuery
      : safePage % 3 === 2
        ? `${enQuery} science study`
        : `${enQuery} protocol evidence`;

  let failedCount = 0;

  // 1) Try free Piped / Invidious search endpoint (alternating by page)
  const endpoint = YOUTUBE_FREE_SEARCH_ENDPOINTS[(safePage - 1) % YOUTUBE_FREE_SEARCH_ENDPOINTS.length];
  const searchUrl =
    endpoint.kind === 'piped'
      ? `${endpoint.baseUrl}/search?q=${encodeURIComponent(queryVariant)}&filter=videos`
      : `${endpoint.baseUrl}/api/v1/search?q=${encodeURIComponent(queryVariant)}&type=video&page=${safePage}`;

  const searchOutcome = await fetchJsonWithOutcome<unknown>(searchUrl, 5000, signal);
  if (searchOutcome.ok) {
    const parsed = parsePipedOrInvidiousSearch(searchOutcome.data, originalTopic, safeDomain);
    if (parsed.length > 0) {
      return { items: parsed.slice(0, 4), failedCount: 0, aborted: false };
    }
  } else if (searchOutcome.aborted) {
    return { items: [], failedCount: 0, aborted: true };
  } else {
    failedCount += 1;
  }

  // 2) Fallback: Rotate deterministically through curated evidence-based Fitness & Health channels by page cursor
  const matchingChannels = CURATED_YOUTUBE_CHANNELS.filter((c) => c.domain === safeDomain);
  const chosen = matchingChannels[(safePage - 1) % Math.max(1, matchingChannels.length)];
  if (!chosen) {
    return { items: [], failedCount, aborted: false };
  }

  const rssOutcome = await fetchCuratedYouTubeChannelFeed(chosen, signal);
  if (rssOutcome.aborted) {
    return { items: [], failedCount: 0, aborted: true };
  }
  if (rssOutcome.failed) {
    return { items: [], failedCount: 1, aborted: false };
  }
  return { items: rssOutcome.items, failedCount: 0, aborted: false };
}

export interface LearnFromYouTubeUrlParams {
  url: string;
  domain: FitnessHealthDomain;
  manualNotes?: string;
  customTitle?: string;
  useGeminiSummary?: boolean;
  geminiApiKey?: string;
  modelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  onQuotaStateChange?: (next: ApiQuotaState) => void;
  limits?: Partial<SiteLimitsConfig> | null;
  databaseJsonBytes?: number;
  signal?: AbortSignal;
}

export interface LearnFromYouTubeUrlResult {
  ok: boolean;
  item?: WebKnowledgeItem;
  totalLibraryCount: number;
  prunedCount?: number;
  usedGemini?: boolean;
  message: string;
}

export async function learnFromYouTubeUrl(
  params: LearnFromYouTubeUrlParams,
): Promise<LearnFromYouTubeUrlResult> {
  const safeDomain = coerceFitnessHealthDomain(params.domain);
  const videoId = extractYouTubeVideoId(params.url);
  if (!videoId) {
    const all = await getAllWebKnowledge();
    return {
      ok: false,
      totalLibraryCount: all.length,
      message: 'Невалиден YouTube линк. Постави линк от youtube.com/watch?v=... или youtu.be/...',
    };
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembed = await fetchYouTubeOEmbedMeta(canonicalUrl, params.signal);

  const resolvedTitle =
    params.customTitle?.trim() ||
    (oembed ? `${oembed.title} (${oembed.authorName})` : `YouTube видео (${videoId})`);

  const rawNotes = (params.manualNotes ?? '').trim();
  let summary =
    rawNotes.length >= 25
      ? trimClean(rawNotes, 600)
      : oembed
        ? `YouTube видео от ${oembed.authorName}: „${oembed.title}“. Добави ключови бележки или транскрипт за по-дълбоко усвояване.`
        : `Запазено YouTube видео (${canonicalUrl}) в сфера ${safeDomain === 'sport' ? 'Фитнес & Сила' : 'Здраве & Vitals'}.`;
  let detailedNotes = rawNotes.length >= 25 ? trimClean(rawNotes, 1500) : summary;
  let keyTakeaways = extractKeyTakeaways(rawNotes || summary, 5);
  let usedGemini = false;

  // Optional Gemini distillation using existing 503/429 waterfall (strictly NO google_search)
  if (
    params.useGeminiSummary &&
    params.geminiApiKey?.trim() &&
    (rawNotes.length >= 30 || oembed?.title)
  ) {
    try {
      const domainLabel =
        safeDomain === 'sport'
          ? 'Фитнес, Сила, Хипертрофия и Хранене'
          : 'Здраве, Vitals, Сън, Биометрия и Възстановяване';
      const promptText = [
        `Обобщи на български език най-важните практически изводи (до 4 кратки точки + 2-изречения резюме) строго в сферата „${domainLabel}“.`,
        `Заглавие: ${resolvedTitle}`,
        rawNotes ? `Транскрипт / бележки:\n${rawNotes.slice(0, 5000)}` : 'Използвай заглавието и формулирай практически насоки по темата.',
      ].join('\n\n');

      const res = await callGeminiWaterfallText({
        apiKey: params.geminiApiKey,
        systemInstruction:
          'Ти си експертен спортен и здравен анализатор. Отговаряй кратко, структурирано и научно на български език. Без уводи.',
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        modelSelection: params.modelSelection,
        apiQuotaState: params.apiQuotaState,
        onQuotaStateChange: params.onQuotaStateChange,
        signal: params.signal,
      });

      if (res.text && res.text.trim().length >= 30) {
        usedGemini = true;
        const distilled = res.text.trim();
        summary = trimClean(distilled, 600);
        detailedNotes = trimClean(distilled, 1500);
        const extracted = extractKeyTakeaways(distilled, 5);
        if (extracted.length > 0) keyTakeaways = extracted;
      }
    } catch {
      // Gracefully keep local extraction on quota/network error
    }
  }

  const candidate: WebKnowledgeItem = {
    id: `yt_${videoId}_${Date.now().toString(36)}`,
    domain: safeDomain,
    topic: (oembed?.authorName ? `YouTube: ${oembed.authorName}` : 'YouTube обучение').slice(0, 100),
    title: resolvedTitle.slice(0, 240),
    summary,
    detailedNotes,
    ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
    usedCount: 0,
    pinned: false,
    sourceName: 'YouTube',
    url: canonicalUrl,
    year: new Date().getFullYear(),
    keywords: extractLocalKeywords(`${resolvedTitle} ${summary} ${rawNotes.slice(0, 300)}`),
    confidence: usedGemini ? 90 : rawNotes.length >= 40 ? 84 : 74,
    learnedAt: new Date().toISOString(),
  };

  const limitCheck = await enforceKnowledgeStorageLimit({
    limits: params.limits,
    incomingBytes: measureJsonBytes(candidate),
    databaseJsonBytes: params.databaseJsonBytes,
  });

  if (!limitCheck.allowed) {
    const all = await getAllWebKnowledge();
    return {
      ok: false,
      totalLibraryCount: all.length,
      prunedCount: limitCheck.prunedCount,
      message: limitCheck.reason ?? 'Достигнат е файловият лимит за знания.',
    };
  }

  const saved = await saveWebKnowledgeItems([candidate]);
  return {
    ok: true,
    item: saved.added[0] ?? candidate,
    totalLibraryCount: saved.totalCount,
    prunedCount: limitCheck.prunedCount,
    usedGemini,
    message:
      saved.added.length > 0
        ? `Усвоено YouTube видео „${resolvedTitle.slice(0, 70)}“${usedGemini ? ' (обобщено с Gemini)' : ' (0 API)'}${limitCheck.prunedCount > 0 ? ` · авто-почистени ${limitCheck.prunedCount} стари записа` : ''}.`
        : 'Това YouTube видео вече е запазено в библиотеката.',
  };
}

// ============================================================================
// 2. Reddit Public JSON Learner (Fitness & Health Subreddits Only)
// ============================================================================

interface RedditListingChild {
  data?: {
    id?: string;
    title?: string;
    selftext?: string;
    score?: number;
    num_comments?: number;
    permalink?: string;
    subreddit?: string;
    created_utc?: number;
    stickied?: boolean;
  };
}

interface RedditListingResponse {
  data?: {
    children?: RedditListingChild[];
  };
}

export function parseRedditSearchJson(
  payload: unknown,
  originalTopic: string,
  domain: FitnessHealthDomain,
  fallbackSubreddit = 'Fitness',
): WebKnowledgeItem[] {
  const safeDomain = coerceFitnessHealthDomain(domain);
  const children = (payload as RedditListingResponse | null)?.data?.children;
  if (!Array.isArray(children) || children.length === 0) return [];

  const results: WebKnowledgeItem[] = [];
  for (const child of children) {
    const d = child?.data;
    if (!d || d.stickied) continue;
    const title = (d.title ?? '').trim();
    const rawSelf = (d.selftext ?? '')
      .replace(/\[removed\]|\[deleted\]/gi, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[#*_>`~]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const score = typeof d.score === 'number' && Number.isFinite(d.score) ? d.score : 0;

    if (title.length < 12) continue;
    if (score < 10 && rawSelf.length < 80) continue;

    const sub = (d.subreddit || fallbackSubreddit).trim();
    const body =
      rawSelf.length >= 45
        ? rawSelf
        : `Дискусия в r/${sub} (${score} гласа, ${d.num_comments ?? 0} коментара): ${title}.`;
    const summary = trimClean(body, 580);
    const detailedNotes = trimClean(body, 1450);
    const keyTakeaways = extractKeyTakeaways(body, 4);
    const year =
      typeof d.created_utc === 'number' && d.created_utc > 0
        ? new Date(d.created_utc * 1000).getUTCFullYear()
        : undefined;
    const url = d.permalink ? `https://www.reddit.com${d.permalink}` : `https://www.reddit.com/r/${sub}`;

    results.push({
      id: `reddit_${d.id || Math.random().toString(36).slice(2, 8)}`,
      domain: safeDomain,
      topic: originalTopic.slice(0, 100),
      title: `[r/${sub}] ${title.slice(0, 210)}`,
      summary,
      detailedNotes,
      ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
      usedCount: 0,
      pinned: false,
      sourceName: 'Reddit',
      url,
      ...(year ? { year } : {}),
      citations: Math.max(0, Math.round(score)),
      keywords: extractLocalKeywords(`${originalTopic} ${sub} ${title} ${summary}`),
      confidence: Math.min(86, 68 + Math.round(Math.log10(Math.max(10, score)) * 6)),
      learnedAt: new Date().toISOString(),
    });
  }

  return results;
}

interface PullPushSubmission {
  id?: string;
  title?: string;
  selftext?: string;
  score?: number;
  num_comments?: number;
  permalink?: string;
  subreddit?: string;
  created_utc?: number;
}

export function parsePullPushSubmissionsJson(
  payload: unknown,
  originalTopic: string,
  domain: FitnessHealthDomain,
  fallbackSubreddit = 'Fitness',
): WebKnowledgeItem[] {
  const data = (payload as { data?: PullPushSubmission[] } | null)?.data;
  if (!Array.isArray(data) || data.length === 0) return [];
  return parseRedditSearchJson(
    {
      data: {
        children: data.map((row) => ({ data: row })),
      },
    },
    originalTopic,
    domain,
    fallbackSubreddit,
  );
}

export async function fetchRedditFitnessHealthPosts(
  enQuery: string,
  originalTopic: string,
  domain: FitnessHealthDomain,
  signal?: AbortSignal,
  page = 1,
): Promise<{ items: WebKnowledgeItem[]; failedCount: number; aborted: boolean }> {
  const safeDomain = coerceFitnessHealthDomain(domain);
  const safePage = Math.max(1, Math.floor(page));
  const pool = FITNESS_HEALTH_SUBREDDITS[safeDomain];
  // Rotate 1 subreddit + time window (month / year / all / week) per cursor page to avoid 429 bursts
  const sub = pool[(safePage - 1) % Math.max(1, pool.length)] ?? 'Fitness';
  const timeWindow = REDDIT_TIME_WINDOWS[(safePage - 1) % REDDIT_TIME_WINDOWS.length];
  const sortMode = safePage % 2 === 1 ? 'top' : 'relevance';
  const compactQuery = enQuery
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 3)
    .join(' ') || enQuery;

  const redditUrl = `https://www.reddit.com/r/${encodeURIComponent(sub)}/search.json?q=${encodeURIComponent(
    compactQuery,
  )}&restrict_sr=1&sort=${sortMode}&t=${timeWindow}&limit=6&raw_json=1`;
  const redditOutcome = await fetchJsonWithOutcome<RedditListingResponse>(redditUrl, 5500, signal);
  if (redditOutcome.ok) {
    const parsed = parseRedditSearchJson(redditOutcome.data, originalTopic, safeDomain, sub);
    if (parsed.length > 0) {
      return { items: parsed.slice(0, 6), failedCount: 0, aborted: false };
    }
  } else if (redditOutcome.aborted) {
    return { items: [], failedCount: 0, aborted: true };
  }

  // Free PullPush fallback when Reddit blocks/rate-limits or returns empty
  const pullPushUrl = `https://api.pullpush.io/reddit/search/submission/?subreddit=${encodeURIComponent(
    sub,
  )}&q=${encodeURIComponent(compactQuery)}&sort=desc&sort_type=score&size=6`;
  const ppOutcome = await fetchJsonWithOutcome<unknown>(pullPushUrl, 5500, signal);
  if (ppOutcome.ok) {
    return {
      items: parsePullPushSubmissionsJson(ppOutcome.data, originalTopic, safeDomain, sub).slice(0, 6),
      failedCount: 0,
      aborted: false,
    };
  }
  if (ppOutcome.aborted) {
    return { items: [], failedCount: 0, aborted: true };
  }
  return { items: [], failedCount: redditOutcome.ok ? 0 : 1, aborted: false };
}

// ============================================================================
// 3. Stack Exchange Public API v2.3 Learner (Fitness, Medical Sciences, Biology)
// ============================================================================

interface StackExchangeItem {
  question_id?: number;
  title?: string;
  body?: string;
  score?: number;
  answer_count?: number;
  is_answered?: boolean;
  link?: string;
  tags?: string[];
  creation_date?: number;
}

interface StackExchangeResponse {
  items?: StackExchangeItem[];
}

export function parseStackExchangeResponse(
  payload: unknown,
  originalTopic: string,
  domain: FitnessHealthDomain,
  site: string,
): WebKnowledgeItem[] {
  const safeDomain = coerceFitnessHealthDomain(domain);
  const rawItems = (payload as StackExchangeResponse | null)?.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];

  const results: WebKnowledgeItem[] = [];
  for (const item of rawItems) {
    const title = stripHtmlEntities(item.title ?? '');
    if (title.length < 10) continue;
    const score = typeof item.score === 'number' && Number.isFinite(item.score) ? item.score : 0;
    if (score < 0) continue;

    const cleanBody = stripHtmlEntities(item.body ?? '');
    const textForSummary =
      cleanBody.length >= 40
        ? cleanBody
        : `Stack Exchange (${site}) Q&A с рейтинг ${score} и ${item.answer_count ?? 0} отговора: ${title}.`;
    const summary = trimClean(textForSummary, 580);
    const detailedNotes = trimClean(textForSummary, 1450);
    const keyTakeaways = extractKeyTakeaways(textForSummary, 4);
    const year =
      typeof item.creation_date === 'number' && item.creation_date > 0
        ? new Date(item.creation_date * 1000).getUTCFullYear()
        : undefined;
    const tagsText = Array.isArray(item.tags) ? item.tags.join(' ') : '';

    results.push({
      id: `se_${site}_${item.question_id || Math.random().toString(36).slice(2, 8)}`,
      domain: safeDomain,
      topic: originalTopic.slice(0, 100),
      title: `[SE:${site}] ${title.slice(0, 210)}`,
      summary,
      detailedNotes,
      ...(keyTakeaways.length > 0 ? { keyTakeaways } : {}),
      usedCount: 0,
      pinned: false,
      sourceName: 'StackExchange',
      url: item.link?.trim() || `https://${site}.stackexchange.com`,
      ...(year ? { year } : {}),
      citations: Math.max(0, Math.round(score)),
      keywords: extractLocalKeywords(`${originalTopic} ${tagsText} ${title} ${summary}`),
      confidence: item.is_answered ? 84 : 74,
      learnedAt: new Date().toISOString(),
    });
  }

  return results;
}

export async function fetchStackExchangeFitnessHealth(
  enQuery: string,
  originalTopic: string,
  domain: FitnessHealthDomain,
  signal?: AbortSignal,
  page = 1,
): Promise<{ items: WebKnowledgeItem[]; failedCount: number; aborted: boolean }> {
  const safeDomain = coerceFitnessHealthDomain(domain);
  const safePage = Math.max(1, Math.floor(page));
  // Alternate between top-voted (odd pages) and recently active (even pages)
  const sortMode = safePage % 2 === 1 ? 'votes' : 'activity';
  const sites = STACK_EXCHANGE_SITES[safeDomain];
  // Stack Exchange search/advanced requires ALL words in q; keep the 2 strongest keywords so matches aren't empty
  const seStopWords = new Set(['and', 'the', 'for', 'with', 'from', 'into', 'high', 'low']);
  const seTokens = enQuery
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !seStopWords.has(w));
  const focusedQuery = seTokens.slice(0, 2).join(' ') || enQuery;
  let failedCount = 0;
  let aborted = false;

  const perSite = await Promise.all(
    sites.map(async (site) => {
      const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=${sortMode}&site=${encodeURIComponent(
        site,
      )}&filter=withbody&pagesize=6&page=${safePage}&q=${encodeURIComponent(focusedQuery)}`;
      const outcome = await fetchJsonWithOutcome<StackExchangeResponse>(url, 6500, signal);
      if (!outcome.ok) {
        if (outcome.aborted) {
          aborted = true;
        } else {
          failedCount += 1;
        }
        return [];
      }
      const parsed = parseStackExchangeResponse(outcome.data, originalTopic, safeDomain, site);
      if (parsed.length > 0) return parsed;

      // Broad fallback to top/active paginated questions on this exact fitness/medicalsciences site
      const broadUrl = `https://api.stackexchange.com/2.3/questions?order=desc&sort=${sortMode}&site=${encodeURIComponent(
        site,
      )}&filter=withbody&pagesize=4&page=${safePage}`;
      const broadOutcome = await fetchJsonWithOutcome<StackExchangeResponse>(broadUrl, 6000, signal);
      if (broadOutcome.ok) {
        return parseStackExchangeResponse(broadOutcome.data, originalTopic, safeDomain, site);
      }
      if (broadOutcome.aborted) aborted = true;
      return [];
    }),
  );

  return { items: perSite.flat().slice(0, 6), failedCount: Math.min(1, failedCount), aborted };
}

// ============================================================================
// 4. Unified Multi-Source Community Learner (YouTube + Reddit + StackExchange)
// ============================================================================

export async function fetchCommunityFitnessHealthItems(params: {
  query: string;
  domain: FitnessHealthDomain;
  sources: LearningSourceId[];
  cursors?: Record<string, number>;
  signal?: AbortSignal;
}): Promise<{
  items: WebKnowledgeItem[];
  failedOrTimeoutCount: number;
  cursorsAdvancedCount: number;
  aborted: boolean;
}> {
  const safeDomain = coerceFitnessHealthDomain(params.domain);
  const cleanQuery = params.query.trim();
  if (!cleanQuery || params.signal?.aborted) {
    return { items: [], failedOrTimeoutCount: 0, cursorsAdvancedCount: 0, aborted: Boolean(params.signal?.aborted) };
  }

  const cursors = params.cursors ?? loadCrawlCursors();
  const enQuery = translateBulgarianQueryToEnglish(cleanQuery);
  const tasks: Array<
    Promise<{
      sourceKey: string;
      items: WebKnowledgeItem[];
      failedCount: number;
      aborted: boolean;
    }>
  > = [];

  if (params.sources.includes('reddit')) {
    const page = getCrawlCursor('reddit', cleanQuery, cursors);
    tasks.push(
      fetchRedditFitnessHealthPosts(enQuery, cleanQuery, safeDomain, params.signal, page).then((r) => ({
        sourceKey: 'reddit',
        ...r,
      })),
    );
  }
  if (params.sources.includes('stackexchange')) {
    const page = getCrawlCursor('stackexchange', cleanQuery, cursors);
    tasks.push(
      fetchStackExchangeFitnessHealth(enQuery, cleanQuery, safeDomain, params.signal, page).then((r) => ({
        sourceKey: 'stackexchange',
        ...r,
      })),
    );
  }
  if (params.sources.includes('youtube')) {
    const page = getCrawlCursor('youtube', cleanQuery, cursors);
    tasks.push(
      fetchYouTubeFitnessHealthItems(enQuery, cleanQuery, safeDomain, params.signal, page).then((r) => ({
        sourceKey: 'youtube',
        ...r,
      })),
    );
  }

  if (tasks.length === 0) {
    return { items: [], failedOrTimeoutCount: 0, cursorsAdvancedCount: 0, aborted: false };
  }

  const settled = await Promise.all(tasks);
  let failedOrTimeoutCount = 0;
  let cursorsAdvancedCount = 0;
  let aborted = Boolean(params.signal?.aborted);
  const items: WebKnowledgeItem[] = [];

  for (const res of settled) {
    failedOrTimeoutCount += res.failedCount;
    if (res.aborted) aborted = true;
    items.push(...res.items);
    if (!res.aborted && (res.items.length > 0 || res.failedCount === 0)) {
      advanceCrawlCursor(res.sourceKey, cleanQuery, 1, cursors);
      cursorsAdvancedCount += 1;
    }
  }

  return { items, failedOrTimeoutCount, cursorsAdvancedCount, aborted };
}

export interface MultiSourceResearchResult {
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
 * Researches a single Fitness & Health topic across the user's enabled free sources:
 * OpenAlex/EuropePMC/Wikipedia ('science') + YouTube + Reddit/PullPush + Stack Exchange.
 * Uses persistent pagination cursors (`brain_crawl_cursors_v1`) and enforces `siteLimitsConfig`.
 */
export async function researchMultiSourceFitnessHealth(params: {
  query: string;
  domain: FitnessHealthDomain;
  sources?: LearningSourceId[];
  limits?: Partial<SiteLimitsConfig> | null;
  databaseJsonBytes?: number;
  cursors?: Record<string, number>;
  signal?: AbortSignal;
}): Promise<MultiSourceResearchResult> {
  const safeDomain = coerceFitnessHealthDomain(params.domain);
  const activeSources =
    params.sources && params.sources.length > 0 ? params.sources : DEFAULT_LEARNING_SOURCES;
  const activeLimits = params.limits ?? resourceGuard.getSiteLimitsConfig();
  const cleanQuery = params.query.trim();

  if (!cleanQuery || params.signal?.aborted) {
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

  const preCheck = await enforceKnowledgeStorageLimit({
    limits: activeLimits,
    incomingBytes: 0,
    databaseJsonBytes: params.databaseJsonBytes,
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

  const cursors = params.cursors ?? loadCrawlCursors();
  const enQuery = translateBulgarianQueryToEnglish(cleanQuery);
  let totalAdded = 0;
  let totalFetched = 0;
  let totalDuplicates = 0;
  let totalFailed = 0;
  let totalPruned = preCheck.prunedCount;
  let cursorsAdvancedCount = 0;
  let pageUsed: number | undefined;
  const addedItems: WebKnowledgeItem[] = [];

  if (activeSources.includes('science')) {
    const sciRes = await researchTopicAndLearn(cleanQuery, safeDomain, params.signal, {
      limits: activeLimits,
      databaseJsonBytes: params.databaseJsonBytes,
      cursors,
    });
    pageUsed = sciRes.pageUsed;
    totalDuplicates += sciRes.duplicateCount;
    totalFailed += sciRes.failedOrTimeoutCount;
    cursorsAdvancedCount += sciRes.cursorsAdvancedCount ?? 0;

    if (sciRes.skippedReason) {
      return {
        addedCount: sciRes.addedCount,
        fetchedCount: sciRes.fetchedCount,
        duplicateCount: totalDuplicates,
        failedOrTimeoutCount: totalFailed,
        totalLibraryCount: sciRes.totalLibraryCount,
        addedItems: sciRes.addedItems,
        enQuery: sciRes.enQuery || enQuery,
        pageUsed,
        cursorsAdvancedCount,
        prunedCount: totalPruned + (sciRes.prunedCount ?? 0),
        skippedReason: sciRes.skippedReason,
        blockedByLimitReason: sciRes.blockedByLimitReason ?? sciRes.skippedReason,
      };
    }
    totalAdded += sciRes.addedCount;
    totalFetched += sciRes.fetchedCount;
    totalPruned += sciRes.prunedCount ?? 0;
    addedItems.push(...sciRes.addedItems);
  }

  const communitySources = activeSources.filter((s) => s !== 'science');
  if (communitySources.length > 0 && !params.signal?.aborted) {
    const commRes = await fetchCommunityFitnessHealthItems({
      query: cleanQuery,
      domain: safeDomain,
      sources: communitySources,
      cursors,
      signal: params.signal,
    });
    totalFetched += commRes.items.length;
    totalFailed += commRes.failedOrTimeoutCount;
    cursorsAdvancedCount += commRes.cursorsAdvancedCount;

    if (commRes.items.length > 0 && !params.signal?.aborted) {
      const writeCheck = await enforceKnowledgeStorageLimit({
        limits: activeLimits,
        incomingBytes: measureJsonBytes(commRes.items),
        databaseJsonBytes: params.databaseJsonBytes,
      });
      totalPruned += writeCheck.prunedCount;
      if (!writeCheck.allowed) {
        const all = await getAllWebKnowledge();
        return {
          addedCount: totalAdded,
          fetchedCount: totalFetched,
          duplicateCount: totalDuplicates,
          failedOrTimeoutCount: totalFailed,
          totalLibraryCount: all.length,
          addedItems,
          enQuery,
          pageUsed,
          cursorsAdvancedCount,
          prunedCount: totalPruned,
          skippedReason: writeCheck.reason,
          blockedByLimitReason: writeCheck.reason,
        };
      }
      const saved = await saveWebKnowledgeItems(commRes.items);
      totalAdded += saved.added.length;
      totalDuplicates += Math.max(0, commRes.items.length - saved.added.length);
      addedItems.push(...saved.added);
    }
  }

  const all = await getAllWebKnowledge();
  return {
    addedCount: totalAdded,
    fetchedCount: totalFetched,
    duplicateCount: totalDuplicates,
    failedOrTimeoutCount: totalFailed,
    totalLibraryCount: all.length,
    addedItems,
    enQuery,
    pageUsed,
    cursorsAdvancedCount,
    ...(totalPruned > 0 ? { prunedCount: totalPruned } : {}),
  };
}

function sleepPauseAbortable(ms: number, signal?: AbortSignal): Promise<void> {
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

function mapLearningSourcesToCursorKeys(sources: LearningSourceId[]): string[] {
  const keys: string[] = [];
  if (sources.includes('science')) {
    keys.push('openalex', 'europepmc');
  }
  if (sources.includes('stackexchange')) keys.push('stackexchange');
  if (sources.includes('reddit')) keys.push('reddit');
  if (sources.includes('youtube')) keys.push('youtube');
  return keys.length > 0 ? keys : ['openalex', 'europepmc'];
}

function formatActiveSourcesLabel(
  sources: LearningSourceId[],
  page: number,
  topic: string,
): string {
  const names: string[] = [];
  if (sources.includes('science')) names.push('OpenAlex / EuropePMC');
  if (sources.includes('stackexchange')) names.push('StackExchange');
  if (sources.includes('reddit')) names.push('Reddit');
  if (sources.includes('youtube')) names.push('YouTube');
  const sourcePart = names.length > 0 ? names.slice(0, 2).join(' + ') : 'OpenAlex';
  const shortTopic = topic.length > 48 ? `${topic.slice(0, 47).trim()}…` : topic;
  return `${sourcePart} (стр. ${Math.max(1, page)}) • ${shortTopic}`;
}

export const MAX_CONSECUTIVE_ZERO_NEW_STEPS = 15;
const PERIODIC_LIMIT_CHECK_INTERVAL = 10;

/**
 * Runs an intensive or daily multi-source Fitness & Health study batch across the selected sources
 * (`science`, `youtube`, `reddit`, `stackexchange`), supporting arbitrary `targetCount` (1..10000),
 * multi-pass persistent pagination cursors, Pause/Resume + AbortController cancellation,
 * live EMA ETA telemetry (`LearningSessionProgress`), anti-ban 350-650ms pacing,
 * every-10-added RAM/storage checks, and 15-consecutive-zero-new loop protection.
 */
export async function runMultiSourceStudySession(params: {
  domain: FitnessHealthDomain | 'all';
  targetCount: number;
  sources?: LearningSourceId[];
  customTopics?: string[];
  limits?: Partial<SiteLimitsConfig> | null;
  databaseJsonBytes?: number;
  cursors?: Record<string, number>;
  pauseMsOverride?: number;
  pauseController?: LearningSessionPauseController;
  now?: () => number;
  onProgress?: (progress: DeepStudyProgress) => void;
  onSessionProgress?: (progress: LearningSessionProgress) => void;
  signal?: AbortSignal;
}): Promise<
  StudySessionDiagnostics & {
    skippedReason?: string;
    stopReason?: string;
    finalProgress?: LearningSessionProgress;
  }
> {
  const safeTargetCount = sanitizeBatchTarget(params.targetCount, 15);
  const tracker = new LearningSessionEtaTracker({
    targetCount: safeTargetCount,
    now: params.now,
  });

  const guardCheck = resourceGuard.canRunBackgroundTask({ isManualUserTriggered: true });
  if (!guardCheck.allowed) {
    const existing = await getAllWebKnowledge();
    const finalProgress = tracker.finish('stopped', guardCheck.reason);
    params.onSessionProgress?.(finalProgress);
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

  const activeLimits = params.limits ?? resourceGuard.getSiteLimitsConfig();
  const storagePre = await enforceKnowledgeStorageLimit({
    limits: activeLimits,
    databaseJsonBytes: params.databaseJsonBytes,
  });
  if (!storagePre.allowed) {
    const existing = await getAllWebKnowledge();
    const finalProgress = tracker.finish('stopped', storagePre.reason);
    params.onSessionProgress?.(finalProgress);
    return {
      addedCount: 0,
      duplicateCount: 0,
      failedOrTimeoutCount: 0,
      totalLibraryCount: existing.length,
      aborted: true,
      skippedReason: storagePre.reason,
      blockedByLimitReason: storagePre.reason,
      stopReason: storagePre.reason,
      finalProgress,
    };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (params.signal?.aborted) {
    controller.abort();
  } else {
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });
  }

  const unsubscribePause = params.pauseController?.onChange((isPaused) => {
    const snap = isPaused ? tracker.pause() : tracker.resume();
    params.onSessionProgress?.(snap);
  });

  if (params.pauseController?.isPaused()) {
    params.onSessionProgress?.(tracker.pause());
  }

  const unregister = resourceGuard.registerTask(
    controller,
    `Фитнес & Здраве обучение (+${safeTargetCount})`,
  );

  try {
    const existing = await getAllWebKnowledge();
    const seenTopics = new Set(existing.map((i) => i.topic.toLowerCase()));
    const activeSources =
      params.sources && params.sources.length > 0 ? params.sources : DEFAULT_LEARNING_SOURCES;
    const cursors = params.cursors ?? loadCrawlCursors();
    const cursorSourceKeys = mapLearningSourcesToCursorKeys(activeSources);

    const targetDomains: FitnessHealthDomain[] =
      params.domain === 'sport'
        ? ['sport']
        : params.domain === 'health'
          ? ['health']
          : ['sport', 'health'];

    let queue = buildPrioritizedTopicQueue({
      topicPools: AUTONOMOUS_STUDY_TOPICS,
      domains: targetDomains,
      customTopics: params.customTopics,
      existingTopics: seenTopics,
      cursors,
      cursorSources: cursorSourceKeys,
    });

    if (queue.length === 0) {
      const finalProgress = tracker.finish('completed');
      params.onSessionProgress?.(finalProgress);
      return {
        addedCount: 0,
        duplicateCount: 0,
        failedOrTimeoutCount: 0,
        totalLibraryCount: existing.length,
        finalProgress,
      };
    }

    let queueIdx = 0;
    let completedSteps = 0;
    let totalAdded = 0;
    let totalDuplicates = 0;
    let totalFailed = 0;
    let totalPruned = storagePre.prunedCount;
    let cursorsAdvancedCount = 0;
    let consecutiveZeroNewSteps = 0;
    let consecutiveOfflineSteps = 0;
    let lastLimitCheckAtAdded = 0;
    let totalLibraryCount = existing.length;
    let aborted = false;
    let stopReason: string | undefined;
    let blockedByLimitReason: string | undefined;

    // Hard safety cap so even adversarial mocks can never spin forever
    const absoluteMaxSteps = Math.max(60, Math.min(25000, safeTargetCount * 5));

    while (totalAdded < safeTargetCount && completedSteps < absoluteMaxSteps) {
      if (params.pauseController?.isPaused()) {
        await params.pauseController.waitWhilePaused(controller.signal);
      }
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }

      // Rebuild prioritized queue for the next pagination pass when exhausted
      if (queueIdx >= queue.length) {
        queue = buildPrioritizedTopicQueue({
          topicPools: AUTONOMOUS_STUDY_TOPICS,
          domains: targetDomains,
          customTopics: params.customTopics,
          existingTopics: seenTopics,
          cursors,
          cursorSources: cursorSourceKeys,
        });
        queueIdx = 0;
      }

      const snap = resourceGuard.getSnapshot();
      if (snap.emergencyBrake?.active) {
        blockedByLimitReason = `Аварийна RAM спирачка (${snap.emergencyBrake.reason})`;
        stopReason = blockedByLimitReason;
        break;
      }

      const step = queue[queueIdx];
      queueIdx += 1;
      const estimatedStepsTotal = Math.max(
        completedSteps + 1,
        Math.min(queue.length, Math.max(12, Math.ceil(safeTargetCount * 1.2))),
      );
      const sourceLabel = formatActiveSourcesLabel(activeSources, step.minCursor, step.topic);

      const preSnap = tracker.setCurrentActivity({
        sourceLabel,
        topic: step.topic,
        domain: step.domain,
        page: step.minCursor,
      });
      params.onSessionProgress?.(preSnap);

      params.onProgress?.({
        completedSteps,
        totalSteps: estimatedStepsTotal,
        addedSoFar: totalAdded,
        duplicatesSoFar: totalDuplicates,
        failedSoFar: totalFailed,
        currentTopic: step.topic,
        currentDomain: step.domain,
        currentPage: step.minCursor,
      });

      const res = await researchMultiSourceFitnessHealth({
        query: step.topic,
        domain: step.domain,
        sources: activeSources,
        limits: activeLimits,
        databaseJsonBytes: params.databaseJsonBytes,
        cursors,
        signal: controller.signal,
      });

      completedSteps += 1;
      totalAdded += res.addedCount;
      totalDuplicates += res.duplicateCount;
      totalFailed += res.failedOrTimeoutCount;
      totalPruned += res.prunedCount ?? 0;
      cursorsAdvancedCount += res.cursorsAdvancedCount ?? 0;
      totalLibraryCount = res.totalLibraryCount;

      const effectivePage = res.pageUsed ?? step.minCursor;
      const postSourceLabel = formatActiveSourcesLabel(activeSources, effectivePage, step.topic);
      const postSnap = tracker.recordStep({
        added: res.addedCount,
        duplicates: res.duplicateCount,
        failed: res.failedOrTimeoutCount,
        sourceLabel: postSourceLabel,
        topic: step.topic,
        domain: step.domain,
        page: effectivePage,
      });
      params.onSessionProgress?.(postSnap);

      params.onProgress?.({
        completedSteps,
        totalSteps: Math.max(completedSteps, estimatedStepsTotal),
        addedSoFar: totalAdded,
        duplicatesSoFar: totalDuplicates,
        failedSoFar: totalFailed,
        currentTopic: step.topic,
        currentDomain: step.domain,
        currentPage: effectivePage,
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

      // Every 10 newly added records, explicitly check RAM & storage limits from siteLimitsConfig
      if (totalAdded - lastLimitCheckAtAdded >= PERIODIC_LIMIT_CHECK_INTERVAL) {
        lastLimitCheckAtAdded = totalAdded;
        const midRamSnap = resourceGuard.getSnapshot();
        if (
          midRamSnap.emergencyBrake?.active ||
          (midRamSnap.siteLimits.autoRamBrakeEnabled && midRamSnap.ramPercentOfLimit >= 100)
        ) {
          blockedByLimitReason =
            midRamSnap.emergencyBrake?.reason ??
            `Достигнат е RAM лимитът (${midRamSnap.ramUsedMb}/${midRamSnap.ramLimitMb} MB)`;
          stopReason = blockedByLimitReason;
          break;
        }
        const midStorageCheck = await enforceKnowledgeStorageLimit({
          limits: activeLimits,
          incomingBytes: 0,
          databaseJsonBytes: params.databaseJsonBytes,
        });
        totalPruned += midStorageCheck.prunedCount;
        if (!midStorageCheck.allowed) {
          blockedByLimitReason = midStorageCheck.reason ?? 'Достигнат е файловият лимит за знания.';
          stopReason = blockedByLimitReason;
          break;
        }
      }

      // Track consecutive zero-new steps (infinite-loop protection at 15 consecutive zero-new requests)
      if (res.addedCount === 0) {
        consecutiveZeroNewSteps += 1;
      } else {
        consecutiveZeroNewSteps = 0;
      }

      if (res.fetchedCount === 0 && res.failedOrTimeoutCount > 0) {
        consecutiveOfflineSteps += 1;
      } else {
        consecutiveOfflineSteps = 0;
      }

      if (consecutiveOfflineSteps >= 6 && totalAdded === 0) {
        stopReason =
          'Източниците не отговориха при 6 поредни опита (липса на интернет или временно ограничение).';
        break;
      }

      if (consecutiveZeroNewSteps >= MAX_CONSECUTIVE_ZERO_NEW_STEPS) {
        stopReason =
          totalFailed > 0 && totalDuplicates === 0
            ? `15 поредни заявки към източниците върнаха грешка/таймаут (автоматично спиране).`
            : `15 поредни заявки към различни теми и страници върнаха 0 нови записа (вече са научени или изчерпани за текущите страници).`;
        break;
      }

      if (totalAdded >= safeTargetCount) break;

      // Adaptive anti-ban pacing (350-650ms) between consecutive network calls
      const pauseMs =
        typeof params.pauseMsOverride === 'number'
          ? Math.max(0, params.pauseMsOverride)
          : Math.max(
              350,
              Math.min(
                650,
                (resourceGuard.getPauseDelayMs() || 450) + ((completedSteps * 53) % 150),
              ),
            );
      await sleepPauseAbortable(pauseMs, controller.signal);
      if (params.pauseController?.isPaused()) {
        await params.pauseController.waitWhilePaused(controller.signal);
      }
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }
    }

    const finalStatus: 'completed' | 'stopped' | 'error' = aborted
      ? 'stopped'
      : blockedByLimitReason
        ? 'stopped'
        : stopReason && totalAdded === 0 && totalFailed > 0 && totalDuplicates === 0
          ? 'error'
          : totalAdded >= safeTargetCount
            ? 'completed'
            : stopReason
              ? 'stopped'
              : 'completed';

    const finalProgress = tracker.finish(finalStatus, stopReason);
    params.onSessionProgress?.(finalProgress);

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
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}
