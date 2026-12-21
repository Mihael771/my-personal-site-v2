import type { ExpertDomain, WebKnowledgeItem } from '../types/fitness';
import { detectDomains } from './expertDomains';
import { saveWebKnowledgeItems } from './imageVault';
import { computeKeywordJaccard, extractLocalKeywords } from './localBrain';

export type GeminiImportDomainChoice = 'general' | ExpertDomain;

export interface GeminiChatImportOptions {
  domainChoice: GeminiImportDomainChoice;
  profileName?: string;
  topicHint?: string;
  maxChunkChars?: number;
}

export interface GeminiChatImportPreview {
  items: WebKnowledgeItem[];
  rawBlockCount: number;
  internalDuplicatesRemoved: number;
  byDomain: Record<ExpertDomain, number>;
  profileSummaryText: string;
}

export interface GeminiChatImportResult {
  addedCount: number;
  skippedDuplicatesCount: number;
  totalVaultCount: number;
  byDomain: Record<ExpertDomain, number>;
  profileSummaryText: string;
  itemsAdded: WebKnowledgeItem[];
}

const DEFAULT_MAX_CHUNK_CHARS = 600;
const MIN_BLOCK_CHARS = 28;
const MERGE_SHORT_BLOCK_THRESHOLD = 170;

function normalizeSignature(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanMarkdownAndChatNoise(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Remove horizontal rules
    .replace(/^\s*([-*_]){3,}\s*$/gm, '\n')
    // Strip common Gemini/ChatGPT export speaker headers on standalone lines
    .replace(
      /^\s*(?:You said|Gemini said|Google Gemini|ChatGPT said|Assistant|Model|User|Потребител|Ти|Асистент|Бот)\s*:\s*$/gim,
      '\n',
    )
    // Strip inline speaker prefix at start of a line
    .replace(
      /^\s*(?:You said|Gemini said|Google Gemini|Assistant|Model|Потребител|Ти|Асистент)\s*:\s+/gim,
      '',
    )
    // Remove fenced code backticks while keeping inner text
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    // Clean bold/italic markdown tokens cleanly
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitLongTextBySentences(text: string, maxChars: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean ? [clean] : [];

  // Split by sentence-ending punctuation followed by whitespace
  const sentences = clean.split(/(?<=[.!?…;])\s+/);
  const chunks: string[] = [];
  let current = '';

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
    current = '';
  };

  for (const sentence of sentences) {
    const piece = sentence.trim();
    if (!piece) continue;

    if (piece.length > maxChars) {
      flush();
      // Hard fallback on word boundaries for run-on text without punctuation
      let remaining = piece;
      while (remaining.length > maxChars) {
        let cutIdx = remaining.lastIndexOf(' ', maxChars);
        if (cutIdx < Math.floor(maxChars * 0.5)) {
          cutIdx = maxChars;
        }
        chunks.push(remaining.slice(0, cutIdx).trim());
        remaining = remaining.slice(cutIdx).trim();
      }
      if (remaining) current = remaining;
      continue;
    }

    if (!current) {
      current = piece;
    } else if (current.length + 1 + piece.length <= maxChars) {
      current = `${current} ${piece}`;
    } else {
      flush();
      current = piece;
    }
  }

  flush();
  return chunks;
}

interface RawSemanticSegment {
  heading?: string;
  body: string;
}

function extractSemanticBlocks(
  rawText: string,
  maxChars: number,
): { segments: RawSemanticSegment[]; preMergeDuplicatesRemoved: number } {
  const cleaned = cleanMarkdownAndChatNoise(rawText);
  if (cleaned.length < 20) return { segments: [], preMergeDuplicatesRemoved: 0 };

  const lines = cleaned.split('\n');
  const rawParagraphs: RawSemanticSegment[] = [];
  let activeHeading: string | undefined;
  let buffer: string[] = [];

  const flushBuffer = () => {
    const joined = buffer.join(' ').replace(/\s+/g, ' ').trim();
    if (joined.length >= MIN_BLOCK_CHARS) {
      rawParagraphs.push({ heading: activeHeading, body: joined });
    }
    buffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushBuffer();
      continue;
    }

    // Detect Markdown heading (# Heading)
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushBuffer();
      activeHeading = headingMatch[1].replace(/[:#]+$/, '').trim().slice(0, 110);
      continue;
    }

    // Detect bullet or numbered item -> start a new logical candidate if buffer already substantial
    const bulletMatch = line.match(/^(?:[-•*]|\d+[.)])\s+(.+)$/);
    if (bulletMatch) {
      const itemText = bulletMatch[1].trim();
      if (buffer.join(' ').length >= MERGE_SHORT_BLOCK_THRESHOLD) {
        flushBuffer();
      }
      buffer.push(itemText);
      continue;
    }

    buffer.push(line);
  }
  flushBuffer();

  // First remove exact duplicate raw paragraphs before merging short consecutive blocks
  const dedupedRaw: RawSemanticSegment[] = [];
  const seenRawParagraphSigs = new Set<string>();
  let preMergeDuplicatesRemoved = 0;

  for (const para of rawParagraphs) {
    const rawSig = normalizeSignature(para.body);
    if (!rawSig || seenRawParagraphSigs.has(rawSig)) {
      preMergeDuplicatesRemoved += 1;
      continue;
    }
    seenRawParagraphSigs.add(rawSig);
    dedupedRaw.push(para);
  }

  // Combine tiny consecutive blocks under the same heading into coherent chunks up to maxChars,
  // and split any oversized block cleanly on sentence boundaries.
  const sizedBlocks: RawSemanticSegment[] = [];
  for (const para of dedupedRaw) {
    const subParts = splitLongTextBySentences(para.body, maxChars);
    for (const part of subParts) {
      const prev = sizedBlocks[sizedBlocks.length - 1];
      if (
        prev &&
        prev.heading === para.heading &&
        prev.body.length < MERGE_SHORT_BLOCK_THRESHOLD &&
        prev.body.length + 2 + part.length <= maxChars
      ) {
        prev.body = `${prev.body} ${part}`.trim();
      } else {
        sizedBlocks.push({ heading: para.heading, body: part });
      }
    }
  }

  return {
    segments: sizedBlocks.filter((seg) => seg.body.length >= MIN_BLOCK_CHARS),
    preMergeDuplicatesRemoved,
  };
}

function buildBlockTitle(
  segment: RawSemanticSegment,
  index: number,
  profileName?: string,
  topicHint?: string,
): string {
  let baseTitle = '';

  if (segment.heading && segment.heading.length >= 4) {
    baseTitle = segment.heading;
  } else {
    const colonIdx = segment.body.indexOf(':');
    if (colonIdx >= 6 && colonIdx <= 85) {
      baseTitle = segment.body.slice(0, colonIdx).trim();
    } else {
      const firstSentence = segment.body.split(/[.!?…](?:\s|$)/)[0]?.trim() ?? '';
      if (firstSentence.length >= 12 && firstSentence.length <= 105) {
        baseTitle = firstSentence;
      } else if (topicHint?.trim()) {
        baseTitle = `${topicHint.trim()} — блок #${index + 1}`;
      } else {
        baseTitle = `${segment.body.slice(0, 92).trim()}…`;
      }
    }
  }

  if (profileName?.trim()) {
    const prefix = `Профил ${profileName.trim()}: `;
    if (!baseTitle.toLowerCase().includes(profileName.trim().toLowerCase())) {
      return `${prefix}${baseTitle}`.slice(0, 180);
    }
  }

  return baseTitle.slice(0, 180);
}

function buildProfileConciseSummary(
  items: WebKnowledgeItem[],
  profileName?: string,
  topicHint?: string,
): string {
  if (items.length === 0) return '';
  const highlights = items.slice(0, 3).map((item) => {
    const firstSentence = item.summary.split(/[.!?…](?:\s|$)/)[0]?.trim() || item.summary;
    return firstSentence.length > 120
      ? `${firstSentence.slice(0, 117).trim()}…`
      : firstSentence;
  });
  const header = topicHint?.trim()
    ? `Импорт от Gemini чат (${topicHint.trim()}, ${items.length} блока)`
    : profileName?.trim()
      ? `Импорт от Gemini чат за ${profileName.trim()} (${items.length} блока)`
      : `Импорт от Gemini чат (${items.length} блока)`;
  return `${header}: ${highlights.join(' · ')}`.slice(0, 420);
}

/**
 * 100% local (0 API) parser that splits long Gemini chat text or .txt/.md files
 * into deduplicated semantic blocks (~up to 600 chars) with keywords & domain classification.
 */
export function parseGeminiChatIntoKnowledgeBlocks(
  rawText: string,
  options: GeminiChatImportOptions,
): GeminiChatImportPreview {
  const maxChunkChars = Math.max(240, Math.min(600, options.maxChunkChars ?? DEFAULT_MAX_CHUNK_CHARS));
  const cleanProfileName = options.profileName?.trim() || undefined;
  const cleanTopicHint = options.topicHint?.trim() || undefined;

  const { segments, preMergeDuplicatesRemoved } = extractSemanticBlocks(rawText, maxChunkChars);
  const byDomain: Record<ExpertDomain, number> = {
    sport: 0,
    health: 0,
    sexology_love: 0,
  };

  if (segments.length === 0) {
    return {
      items: [],
      rawBlockCount: 0,
      internalDuplicatesRemoved: preMergeDuplicatesRemoved,
      byDomain,
      profileSummaryText: '',
    };
  }

  const nowIso = new Date().toISOString();
  const batchStamp = Date.now();
  const seenSignatures = new Set<string>();
  const acceptedKeywordSets: string[][] = [];
  const items: WebKnowledgeItem[] = [];
  let internalDuplicatesRemoved = preMergeDuplicatesRemoved;

  const profileKeywords = cleanProfileName ? extractLocalKeywords(cleanProfileName) : [];

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const sig = normalizeSignature(seg.body);
    if (!sig || seenSignatures.has(sig)) {
      internalDuplicatesRemoved += 1;
      continue;
    }

    const baseKeywords = extractLocalKeywords(
      `${seg.heading ?? ''} ${cleanTopicHint ?? ''} ${seg.body}`,
    );

    // Strict near-duplicate check inside the same pasted chat (Jaccard >= 0.90)
    const isNearDup =
      baseKeywords.length >= 6 &&
      acceptedKeywordSets.some(
        (existingKws) =>
          existingKws.length >= 6 && computeKeywordJaccard(baseKeywords, existingKws) >= 0.9,
      );
    if (isNearDup) {
      internalDuplicatesRemoved += 1;
      continue;
    }

    seenSignatures.add(sig);
    acceptedKeywordSets.push(baseKeywords);

    const domain: ExpertDomain = cleanProfileName
      ? 'sexology_love'
      : options.domainChoice !== 'general'
        ? options.domainChoice
        : detectDomains(`${seg.heading ?? ''} ${seg.body}`, false).primary;

    byDomain[domain] += 1;

    const title = buildBlockTitle(seg, items.length, cleanProfileName, cleanTopicHint);
    const topic = cleanProfileName
      ? `Профил: ${cleanProfileName}${cleanTopicHint ? ` · ${cleanTopicHint}` : ''}`.slice(0, 120)
      : (cleanTopicHint || seg.heading || title).slice(0, 100);

    const keywords = Array.from(
      new Set([...profileKeywords, ...baseKeywords]),
    ).slice(0, 18);

    items.push({
      id: `gm_chat_${batchStamp}_${items.length}_${Math.random().toString(36).slice(2, 6)}`,
      domain,
      topic,
      title,
      summary: seg.body.slice(0, maxChunkChars).trim(),
      sourceName: 'GeminiMentor',
      url: '',
      keywords,
      confidence: 88,
      learnedAt: nowIso,
    });
  }

  return {
    items,
    rawBlockCount: segments.length,
    internalDuplicatesRemoved,
    byDomain,
    profileSummaryText: buildProfileConciseSummary(items, cleanProfileName, cleanTopicHint),
  };
}

/**
 * Parses and saves Gemini chat semantic blocks into IndexedDB (`SiteBrainVault -> webKnowledge`, `GeminiMentor`)
 * with full deduplication against already stored blocks.
 */
export async function importGeminiChatToVault(
  rawText: string,
  options: GeminiChatImportOptions,
): Promise<GeminiChatImportResult> {
  const preview = parseGeminiChatIntoKnowledgeBlocks(rawText, options);
  const saved = await saveWebKnowledgeItems(preview.items);
  const vaultDuplicatesSkipped = Math.max(0, preview.items.length - saved.added.length);
  const addedByDomain: Record<ExpertDomain, number> = {
    sport: 0,
    health: 0,
    sexology_love: 0,
  };
  for (const item of saved.added) {
    addedByDomain[item.domain] += 1;
  }

  return {
    addedCount: saved.added.length,
    skippedDuplicatesCount: preview.internalDuplicatesRemoved + vaultDuplicatesSkipped,
    totalVaultCount: saved.totalCount,
    byDomain: addedByDomain,
    profileSummaryText: preview.profileSummaryText,
    itemsAdded: saved.added,
  };
}
