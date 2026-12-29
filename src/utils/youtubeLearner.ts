import type {
  AiModelSelection,
  ApiQuotaState,
  FitnessHealthDomain,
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
];

export const FITNESS_HEALTH_SUBREDDITS: Record<FitnessHealthDomain, string[]> = {
  sport: ['Fitness', 'weightroom', 'naturalbodybuilding', 'strength_training', 'nutrition'],
  health: ['sleep', 'Health', 'Biohackers', 'Supplements'],
};

export const STACK_EXCHANGE_SITES: Record<FitnessHealthDomain, string[]> = {
  sport: ['fitness'],
  health: ['medicalsciences', 'biology'],
};

export function coerceFitnessHealthDomain(domain?: string | null): FitnessHealthDomain {
  if (domain === 'sport') return 'sport';
  return 'health';
}

function trimClean(text: string, maxLen: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLen - 1)).trim()}…`;
}

async function fetchJsonWithAbort<T>(
  url: string,
  timeoutMs = 8000,
  externalSignal?: AbortSignal,
): Promise<T | null> {
  if (externalSignal?.aborted) return null;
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
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function fetchTextWithAbort(
  url: string,
  timeoutMs = 8000,
  externalSignal?: AbortSignal,
): Promise<string | null> {
  if (externalSignal?.aborted) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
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
): Promise<WebKnowledgeItem[]> {
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.channelId)}`;
  const xml = await fetchTextWithAbort(rssUrl, 6500, signal);
  if (!xml) return [];
  return parseYouTubeAtomFeedXml(xml, channel, 3);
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

export async function fetchRedditFitnessHealthPosts(
  enQuery: string,
  originalTopic: string,
  domain: FitnessHealthDomain,
  signal?: AbortSignal,
): Promise<WebKnowledgeItem[]> {
  const safeDomain = coerceFitnessHealthDomain(domain);
  const subreddits = FITNESS_HEALTH_SUBREDDITS[safeDomain].slice(0, 2);
  const perSub = await Promise.all(
    subreddits.map(async (sub) => {
      const url = `https://www.reddit.com/r/${encodeURIComponent(sub)}/search.json?q=${encodeURIComponent(
        enQuery,
      )}&restrict_sr=1&sort=top&t=year&limit=4&raw_json=1`;
      const data = await fetchJsonWithAbort<RedditListingResponse>(url, 7000, signal);
      return parseRedditSearchJson(data, originalTopic, safeDomain, sub);
    }),
  );

  return perSub.flat().slice(0, 4);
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
): Promise<WebKnowledgeItem[]> {
  const safeDomain = coerceFitnessHealthDomain(domain);
  const sites = STACK_EXCHANGE_SITES[safeDomain];
  const perSite = await Promise.all(
    sites.map(async (site) => {
      const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=votes&site=${encodeURIComponent(
        site,
      )}&filter=withbody&pagesize=4&q=${encodeURIComponent(enQuery)}`;
      const data = await fetchJsonWithAbort<StackExchangeResponse>(url, 7500, signal);
      return parseStackExchangeResponse(data, originalTopic, safeDomain, site);
    }),
  );

  return perSite.flat().slice(0, 4);
}

// ============================================================================
// 4. Unified Multi-Source Community Learner (YouTube + Reddit + StackExchange)
// ============================================================================

export async function fetchCommunityFitnessHealthItems(params: {
  query: string;
  domain: FitnessHealthDomain;
  sources: LearningSourceId[];
  signal?: AbortSignal;
}): Promise<WebKnowledgeItem[]> {
  const safeDomain = coerceFitnessHealthDomain(params.domain);
  const cleanQuery = params.query.trim();
  if (!cleanQuery || params.signal?.aborted) return [];

  const enQuery = translateBulgarianQueryToEnglish(cleanQuery);
  const tasks: Array<Promise<WebKnowledgeItem[]>> = [];

  if (params.sources.includes('reddit')) {
    tasks.push(fetchRedditFitnessHealthPosts(enQuery, cleanQuery, safeDomain, params.signal));
  }
  if (params.sources.includes('stackexchange')) {
    tasks.push(fetchStackExchangeFitnessHealth(enQuery, cleanQuery, safeDomain, params.signal));
  }
  if (params.sources.includes('youtube')) {
    const matchingChannels = CURATED_YOUTUBE_CHANNELS.filter((c) => c.domain === safeDomain);
    const chosen = matchingChannels[Math.floor(Math.random() * matchingChannels.length)];
    if (chosen) {
      tasks.push(fetchCuratedYouTubeChannelFeed(chosen, params.signal));
    }
  }

  if (tasks.length === 0) return [];
  const settled = await Promise.all(tasks);
  return settled.flat();
}

export interface MultiSourceResearchResult {
  addedCount: number;
  fetchedCount: number;
  totalLibraryCount: number;
  addedItems: WebKnowledgeItem[];
  enQuery: string;
  prunedCount?: number;
  skippedReason?: string;
}

/**
 * Researches a single Fitness & Health topic across the user's enabled free sources:
 * OpenAlex/EuropePMC/Wikipedia ('science') + YouTube + Reddit + Stack Exchange.
 * Strictly locked to `sport` and `health`; enforces `siteLimitsConfig` before writing to IndexedDB.
 */
export async function researchMultiSourceFitnessHealth(params: {
  query: string;
  domain: FitnessHealthDomain;
  sources?: LearningSourceId[];
  limits?: Partial<SiteLimitsConfig> | null;
  databaseJsonBytes?: number;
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
      totalLibraryCount: all.length,
      addedItems: [],
      enQuery: '',
      prunedCount: preCheck.prunedCount,
      skippedReason: preCheck.reason,
    };
  }

  const enQuery = translateBulgarianQueryToEnglish(cleanQuery);
  let totalAdded = 0;
  let totalFetched = 0;
  let totalPruned = preCheck.prunedCount;
  const addedItems: WebKnowledgeItem[] = [];

  if (activeSources.includes('science')) {
    const sciRes = await researchTopicAndLearn(cleanQuery, safeDomain, params.signal, {
      limits: activeLimits,
      databaseJsonBytes: params.databaseJsonBytes,
    });
    if (sciRes.skippedReason) {
      return {
        addedCount: sciRes.addedCount,
        fetchedCount: sciRes.fetchedCount,
        totalLibraryCount: sciRes.totalLibraryCount,
        addedItems: sciRes.addedItems,
        enQuery: sciRes.enQuery || enQuery,
        prunedCount: totalPruned + (sciRes.prunedCount ?? 0),
        skippedReason: sciRes.skippedReason,
      };
    }
    totalAdded += sciRes.addedCount;
    totalFetched += sciRes.fetchedCount;
    totalPruned += sciRes.prunedCount ?? 0;
    addedItems.push(...sciRes.addedItems);
  }

  const communitySources = activeSources.filter((s) => s !== 'science');
  if (communitySources.length > 0 && !params.signal?.aborted) {
    const commItems = await fetchCommunityFitnessHealthItems({
      query: cleanQuery,
      domain: safeDomain,
      sources: communitySources,
      signal: params.signal,
    });
    totalFetched += commItems.length;

    if (commItems.length > 0 && !params.signal?.aborted) {
      const writeCheck = await enforceKnowledgeStorageLimit({
        limits: activeLimits,
        incomingBytes: measureJsonBytes(commItems),
        databaseJsonBytes: params.databaseJsonBytes,
      });
      totalPruned += writeCheck.prunedCount;
      if (!writeCheck.allowed) {
        const all = await getAllWebKnowledge();
        return {
          addedCount: totalAdded,
          fetchedCount: totalFetched,
          totalLibraryCount: all.length,
          addedItems,
          enQuery,
          prunedCount: totalPruned,
          skippedReason: writeCheck.reason,
        };
      }
      const saved = await saveWebKnowledgeItems(commItems);
      totalAdded += saved.added.length;
      addedItems.push(...saved.added);
    }
  }

  const all = await getAllWebKnowledge();
  return {
    addedCount: totalAdded,
    fetchedCount: totalFetched,
    totalLibraryCount: all.length,
    addedItems,
    enQuery,
    ...(totalPruned > 0 ? { prunedCount: totalPruned } : {}),
  };
}

function sleepPause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs an intensive or daily multi-source Fitness & Health study batch across the selected sources
 * (`science`, `youtube`, `reddit`, `stackexchange`), strictly honoring ResourceGuard RAM & SiteLimitsConfig.
 */
export async function runMultiSourceStudySession(params: {
  domain: FitnessHealthDomain | 'all';
  targetCount: number;
  sources?: LearningSourceId[];
  customTopics?: string[];
  limits?: Partial<SiteLimitsConfig> | null;
  databaseJsonBytes?: number;
  onProgress?: (progress: DeepStudyProgress) => void;
  signal?: AbortSignal;
}): Promise<{
  addedCount: number;
  totalLibraryCount: number;
  prunedCount?: number;
  aborted?: boolean;
  skippedReason?: string;
}> {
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

  const activeLimits = params.limits ?? resourceGuard.getSiteLimitsConfig();
  const storagePre = await enforceKnowledgeStorageLimit({
    limits: activeLimits,
    databaseJsonBytes: params.databaseJsonBytes,
  });
  if (!storagePre.allowed) {
    const existing = await getAllWebKnowledge();
    return {
      addedCount: 0,
      totalLibraryCount: existing.length,
      aborted: true,
      skippedReason: storagePre.reason,
    };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (params.signal?.aborted) {
    controller.abort();
  } else {
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });
  }
  const unregister = resourceGuard.registerTask(
    controller,
    `Фитнес & Здраве обучение (+${params.targetCount})`,
  );

  try {
    const existing = await getAllWebKnowledge();
    const seenTopics = new Set(existing.map((i) => i.topic.toLowerCase()));
    const targetDomains: FitnessHealthDomain[] =
      params.domain === 'sport'
        ? ['sport']
        : params.domain === 'health'
          ? ['health']
          : ['sport', 'health'];

    const queue: Array<{ domain: FitnessHealthDomain; topic: string }> = [];
    const seenInQueue = new Set<string>();

    if (Array.isArray(params.customTopics)) {
      for (const ct of params.customTopics) {
        const clean = ct.trim();
        if (!clean || seenInQueue.has(clean.toLowerCase())) continue;
        const dom = targetDomains[queue.length % targetDomains.length];
        queue.push({ domain: dom, topic: clean });
        seenInQueue.add(clean.toLowerCase());
      }
    }

    const maxPerDomain = Math.max(...targetDomains.map((d) => AUTONOMOUS_STUDY_TOPICS[d].length));
    for (let i = 0; i < maxPerDomain; i += 1) {
      for (const dom of targetDomains) {
        const topic = AUTONOMOUS_STUDY_TOPICS[dom][i];
        if (!topic || seenInQueue.has(topic.toLowerCase())) continue;
        if (!seenTopics.has(topic.toLowerCase())) {
          queue.push({ domain: dom, topic });
          seenInQueue.add(topic.toLowerCase());
        }
      }
    }
    for (let i = 0; i < maxPerDomain; i += 1) {
      for (const dom of targetDomains) {
        const topic = AUTONOMOUS_STUDY_TOPICS[dom][i];
        if (!topic || seenInQueue.has(topic.toLowerCase())) continue;
        queue.push({ domain: dom, topic });
        seenInQueue.add(topic.toLowerCase());
      }
    }

    const maxSteps = Math.min(queue.length, Math.max(2, Math.ceil(params.targetCount / 3)));
    let totalAdded = 0;
    let totalPruned = storagePre.prunedCount;
    let totalLibraryCount = existing.length;
    let aborted = false;

    for (let idx = 0; idx < maxSteps; idx += 1) {
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }
      const step = queue[idx];
      params.onProgress?.({
        completedSteps: idx,
        totalSteps: maxSteps,
        addedSoFar: totalAdded,
        currentTopic: step.topic,
        currentDomain: step.domain,
      });

      const res = await researchMultiSourceFitnessHealth({
        query: step.topic,
        domain: step.domain,
        sources: params.sources,
        limits: activeLimits,
        databaseJsonBytes: params.databaseJsonBytes,
        signal: controller.signal,
      });

      totalAdded += res.addedCount;
      totalPruned += res.prunedCount ?? 0;
      totalLibraryCount = res.totalLibraryCount;

      params.onProgress?.({
        completedSteps: idx + 1,
        totalSteps: maxSteps,
        addedSoFar: totalAdded,
        currentTopic: step.topic,
        currentDomain: step.domain,
      });

      if (res.skippedReason) {
        return {
          addedCount: totalAdded,
          totalLibraryCount,
          ...(totalPruned > 0 ? { prunedCount: totalPruned } : {}),
          skippedReason: res.skippedReason,
        };
      }
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }
      if (totalAdded >= params.targetCount) break;
      if (idx < maxSteps - 1) {
        const pauseMs = Math.max(250, resourceGuard.getPauseDelayMs() || 400);
        await sleepPause(pauseMs);
      }
    }

    return {
      addedCount: totalAdded,
      totalLibraryCount,
      ...(totalPruned > 0 ? { prunedCount: totalPruned } : {}),
      ...(aborted ? { aborted: true } : {}),
    };
  } finally {
    unregister();
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}
