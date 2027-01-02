import type {
  ExpertDomain,
  MediaGalleryItem,
  WebKnowledgeItem,
  WebKnowledgeSourceName,
} from '../types/fitness';

const DB_NAME = 'SiteBrainVault';
const DB_VERSION = 2;
const STORE_IMAGES = 'images';
const STORE_WEB_KNOWLEDGE = 'webKnowledge';
const STORE_TRASH_VAULT = 'trashVault';

export const TRASH_VAULT_CHANGED_EVENT = 'site-trash-vault-changed';

export interface CompressedImageData {
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  sizeKb: number;
}

export interface StoredVaultImage extends CompressedImageData {
  id: string;
  createdAt: string;
  label?: string;
}

export interface VaultImageMeta {
  id: string;
  mimeType: string;
  width: number;
  height: number;
  sizeKb: number;
  createdAt: string;
  label?: string;
}

export interface WebKnowledgeStats {
  total: number;
  byDomain: Record<ExpertDomain, number>;
  bySource: Record<'OpenAlex' | 'EuropePMC' | 'Wikipedia' | 'GeminiMentor', number> &
    Partial<Record<'YouTube' | 'Reddit' | 'StackExchange', number>>;
  lastLearnedAt: string | null;
}

export type VaultTrashKind = 'media_image' | 'web_knowledge';
export type VaultTrashSource = 'manual' | 'auto_prune' | 'selective_cleanup';

export interface VaultTrashImagePayload {
  galleryItem: MediaGalleryItem;
  vaultImage: StoredVaultImage | null;
}

export interface VaultTrashWebKnowledgePayload {
  webItem: WebKnowledgeItem;
}

export interface VaultTrashEntry {
  trashId: string;
  kind: VaultTrashKind;
  title: string;
  subtitle?: string;
  deletedAt: string;
  sizeBytes: number;
  source?: VaultTrashSource;
  payload: VaultTrashImagePayload | VaultTrashWebKnowledgePayload;
}

// In-memory fallback used automatically in Node test runs or restricted contexts without IndexedDB
const memoryImages = new Map<string, StoredVaultImage>();
const memoryWebKnowledge = new Map<string, WebKnowledgeItem>();
const memoryTrashVault = new Map<string, VaultTrashEntry>();

function notifyTrashVaultChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(TRASH_VAULT_CHANGED_EVENT));
    } catch {
      // Ignore in restricted environments
    }
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_IMAGES)) {
          db.createObjectStore(STORE_IMAGES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_WEB_KNOWLEDGE)) {
          const store = db.createObjectStore(STORE_WEB_KNOWLEDGE, { keyPath: 'id' });
          store.createIndex('domain', 'domain', { unique: false });
          store.createIndex('sourceName', 'sourceName', { unique: false });
          store.createIndex('url', 'url', { unique: false });
        }
        // CRITICAL: Never delete existing 'images' or 'webKnowledge' stores on upgrade.
        if (!db.objectStoreNames.contains(STORE_TRASH_VAULT)) {
          db.createObjectStore(STORE_TRASH_VAULT, { keyPath: 'trashId' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Неуспешно прочитане на снимката.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Грешка при четене на файла.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Невалиден формат на изображението.'));
    img.src = src;
  });
}

export function dataUrlToRawBase64(dataUrl: string): { base64: string; mimeType: string } {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) {
    return { base64: dataUrl.trim(), mimeType: 'image/jpeg' };
  }
  return { mimeType: match[1] || 'image/jpeg', base64: match[2] || '' };
}

export function buildImageDataUrl(base64: string, mimeType = 'image/jpeg'): string {
  if (base64.startsWith('data:')) return base64;
  return `data:${mimeType};base64,${base64}`;
}

/**
 * Compresses and resizes an image File/Blob via HTML5 <canvas> (no external libraries).
 * Returns pure base64 (without data: prefix), mimeType, width, height, and sizeKb.
 */
export async function compressImageFile(
  file: File | Blob,
  maxDim = 1280,
  quality = 0.78,
): Promise<CompressedImageData> {
  const dataUrl = await blobToDataUrl(file);
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const parsed = dataUrlToRawBase64(dataUrl);
    const sizeKb = Math.max(1, Math.round((parsed.base64.length * 3) / 4 / 1024));
    return {
      base64: parsed.base64,
      mimeType: parsed.mimeType,
      width: 0,
      height: 0,
      sizeKb,
    };
  }

  const img = await loadImageElement(dataUrl);
  const origW = img.naturalWidth || img.width || 1;
  const origH = img.naturalHeight || img.height || 1;

  const scale = Math.min(1, maxDim / Math.max(origW, origH));
  const targetW = Math.max(1, Math.round(origW * scale));
  const targetH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const parsed = dataUrlToRawBase64(dataUrl);
    const sizeKb = Math.max(1, Math.round((parsed.base64.length * 3) / 4 / 1024));
    return {
      base64: parsed.base64,
      mimeType: parsed.mimeType,
      width: targetW,
      height: targetH,
      sizeKb,
    };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Prefer WebP if smaller & supported, otherwise JPEG (both natively supported by Gemini API)
  const jpegUrl = canvas.toDataURL('image/jpeg', quality);
  let chosenUrl = jpegUrl;
  try {
    const webpUrl = canvas.toDataURL('image/webp', quality);
    if (webpUrl.startsWith('data:image/webp') && webpUrl.length < jpegUrl.length) {
      chosenUrl = webpUrl;
    }
  } catch {
    chosenUrl = jpegUrl;
  }

  const parsed = dataUrlToRawBase64(chosenUrl);
  const sizeKb = Math.max(1, Math.round((parsed.base64.length * 3) / 4 / 1024));

  return {
    base64: parsed.base64,
    mimeType: parsed.mimeType,
    width: targetW,
    height: targetH,
    sizeKb,
  };
}

export async function saveImageToVault(
  data: CompressedImageData & { id?: string; label?: string },
): Promise<StoredVaultImage> {
  const id =
    data.id?.trim() ||
    `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const record: StoredVaultImage = {
    id,
    base64: data.base64,
    mimeType: data.mimeType || 'image/jpeg',
    width: data.width,
    height: data.height,
    sizeKb: data.sizeKb,
    createdAt: new Date().toISOString(),
    ...(data.label ? { label: data.label.slice(0, 120) } : {}),
  };

  memoryImages.set(id, record);

  const db = await openVaultDb();
  if (!db) return record;

  try {
    const tx = db.transaction(STORE_IMAGES, 'readwrite');
    await reqToPromise(tx.objectStore(STORE_IMAGES).put(record));
  } catch {
    // Kept in memoryImages as fallback
  }
  return record;
}

export async function getImageFromVault(imageId: string): Promise<StoredVaultImage | null> {
  if (!imageId) return null;
  const cached = memoryImages.get(imageId);
  if (cached) return cached;

  const db = await openVaultDb();
  if (!db) return null;

  try {
    const tx = db.transaction(STORE_IMAGES, 'readonly');
    const result = await reqToPromise(tx.objectStore(STORE_IMAGES).get(imageId));
    if (result && typeof result === 'object') {
      const stored = result as StoredVaultImage;
      memoryImages.set(imageId, stored);
      return stored;
    }
  } catch {
    return null;
  }
  return null;
}

export async function getAllImagesMeta(): Promise<VaultImageMeta[]> {
  const db = await openVaultDb();
  let items: StoredVaultImage[] = [];

  if (db) {
    try {
      const tx = db.transaction(STORE_IMAGES, 'readonly');
      const raw = await reqToPromise(tx.objectStore(STORE_IMAGES).getAll());
      if (Array.isArray(raw)) {
        items = raw as StoredVaultImage[];
      }
    } catch {
      items = Array.from(memoryImages.values());
    }
  } else {
    items = Array.from(memoryImages.values());
  }

  return items
    .map((item) => ({
      id: item.id,
      mimeType: item.mimeType,
      width: item.width,
      height: item.height,
      sizeKb: item.sizeKb,
      createdAt: item.createdAt,
      ...(item.label ? { label: item.label } : {}),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteImageFromVault(imageId: string): Promise<void> {
  if (!imageId) return;
  memoryImages.delete(imageId);

  const db = await openVaultDb();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_IMAGES, 'readwrite');
    await reqToPromise(tx.objectStore(STORE_IMAGES).delete(imageId));
  } catch {
    // Ignore deletion error on missing key
  }
}

// ============================================================================
// Unlimited Web Knowledge Store (IndexedDB: SiteBrainVault -> webKnowledge)
// ============================================================================

const VALID_EXPERT_DOMAINS = new Set<ExpertDomain>(['sport', 'health', 'sexology_love']);
const VALID_KNOWLEDGE_SOURCES = new Set<WebKnowledgeSourceName>([
  'OpenAlex',
  'EuropePMC',
  'Wikipedia',
  'YouTube',
  'Reddit',
  'StackExchange',
  'GeminiMentor',
]);

function normalizeKeyStr(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function sanitizeWebKnowledgeItem(raw: unknown): WebKnowledgeItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<WebKnowledgeItem>;
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 260) : '';
  const summary = typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 640) : '';
  if (!title || !summary) return null;

  const domain: ExpertDomain =
    obj.domain && VALID_EXPERT_DOMAINS.has(obj.domain) ? obj.domain : 'health';
  const sourceName: WebKnowledgeSourceName =
    obj.sourceName && VALID_KNOWLEDGE_SOURCES.has(obj.sourceName)
      ? obj.sourceName
      : 'OpenAlex';
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().slice(0, 120)
      : `wk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const topic =
    typeof obj.topic === 'string' && obj.topic.trim()
      ? obj.topic.trim().slice(0, 120)
      : title.slice(0, 80);
  const url = typeof obj.url === 'string' ? obj.url.trim().slice(0, 420) : '';
  const year =
    typeof obj.year === 'number' && Number.isFinite(obj.year) && obj.year >= 1950 && obj.year <= 2100
      ? Math.round(obj.year)
      : undefined;
  const citations =
    typeof obj.citations === 'number' && Number.isFinite(obj.citations) && obj.citations >= 0
      ? Math.round(obj.citations)
      : undefined;
  const confidence =
    typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
      ? Math.max(0, Math.min(100, Math.round(obj.confidence)))
      : undefined;
  const keywords = Array.isArray(obj.keywords)
    ? Array.from(
        new Set(
          obj.keywords
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim().toLowerCase().slice(0, 36))
            .filter(Boolean),
        ),
      ).slice(0, 18)
    : [];
  const detailedNotes =
    typeof obj.detailedNotes === 'string' && obj.detailedNotes.trim()
      ? obj.detailedNotes.trim().slice(0, 1500)
      : undefined;
  const keyTakeaways = Array.isArray(obj.keyTakeaways)
    ? Array.from(
        new Set(
          obj.keyTakeaways
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim().slice(0, 260))
            .filter(Boolean),
        ),
      ).slice(0, 5)
    : undefined;
  const usedCount =
    typeof obj.usedCount === 'number' && Number.isFinite(obj.usedCount) && obj.usedCount >= 0
      ? Math.floor(obj.usedCount)
      : undefined;
  const lastUsedAt =
    typeof obj.lastUsedAt === 'string' && obj.lastUsedAt.trim()
      ? obj.lastUsedAt.trim().slice(0, 40)
      : undefined;
  const pinned = typeof obj.pinned === 'boolean' ? obj.pinned : undefined;
  const learnedAt =
    typeof obj.learnedAt === 'string' && obj.learnedAt.trim()
      ? obj.learnedAt.trim().slice(0, 40)
      : new Date().toISOString();

  return {
    id,
    domain,
    topic,
    title,
    summary,
    ...(detailedNotes !== undefined ? { detailedNotes } : {}),
    ...(keyTakeaways && keyTakeaways.length > 0 ? { keyTakeaways } : {}),
    ...(usedCount !== undefined ? { usedCount } : {}),
    ...(lastUsedAt !== undefined ? { lastUsedAt } : {}),
    ...(pinned !== undefined ? { pinned } : {}),
    sourceName,
    url,
    ...(year !== undefined ? { year } : {}),
    ...(citations !== undefined ? { citations } : {}),
    keywords,
    ...(confidence !== undefined ? { confidence } : {}),
    learnedAt,
  };
}

export async function getAllWebKnowledge(): Promise<WebKnowledgeItem[]> {
  const db = await openVaultDb();
  if (!db) {
    return Array.from(memoryWebKnowledge.values()).sort((a, b) =>
      b.learnedAt.localeCompare(a.learnedAt),
    );
  }

  try {
    const tx = db.transaction(STORE_WEB_KNOWLEDGE, 'readonly');
    const raw = await reqToPromise(tx.objectStore(STORE_WEB_KNOWLEDGE).getAll());
    const cleaned = Array.isArray(raw)
      ? (raw as WebKnowledgeItem[]).sort((a, b) => b.learnedAt.localeCompare(a.learnedAt))
      : [];
    // Sync memory cache
    memoryWebKnowledge.clear();
    for (const item of cleaned) {
      memoryWebKnowledge.set(item.id, item);
    }
    return cleaned;
  } catch {
    return Array.from(memoryWebKnowledge.values()).sort((a, b) =>
      b.learnedAt.localeCompare(a.learnedAt),
    );
  }
}

/**
 * Saves WebKnowledgeItems to IndexedDB with NO upper cap — deduplicates by identical URL, title, or normalized summary.
 */
export async function saveWebKnowledgeItems(
  incoming: WebKnowledgeItem[],
): Promise<{ added: WebKnowledgeItem[]; totalCount: number }> {
  if (!Array.isArray(incoming) || incoming.length === 0) {
    const all = await getAllWebKnowledge();
    return { added: [], totalCount: all.length };
  }

  const existing = await getAllWebKnowledge();
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const seenSummaries = new Set<string>();

  for (const item of existing) {
    if (item.url) seenUrls.add(normalizeKeyStr(item.url));
    seenTitles.add(normalizeKeyStr(item.title));
    seenSummaries.add(normalizeKeyStr(item.summary).slice(0, 260));
  }

  const toInsert: WebKnowledgeItem[] = [];
  for (const rawItem of incoming) {
    const item = sanitizeWebKnowledgeItem(rawItem);
    if (!item) continue;
    const normTitle = normalizeKeyStr(item.title);
    const normUrl = item.url ? normalizeKeyStr(item.url) : '';
    const normSummary = normalizeKeyStr(item.summary).slice(0, 260);
    if (seenTitles.has(normTitle)) continue;
    if (normUrl && seenUrls.has(normUrl)) continue;
    if (normSummary && seenSummaries.has(normSummary)) continue;
    seenTitles.add(normTitle);
    if (normUrl) seenUrls.add(normUrl);
    if (normSummary) seenSummaries.add(normSummary);
    toInsert.push(item);
  }

  if (toInsert.length === 0) {
    return { added: [], totalCount: existing.length };
  }

  for (const item of toInsert) {
    memoryWebKnowledge.set(item.id, item);
  }

  const db = await openVaultDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_WEB_KNOWLEDGE, 'readwrite');
        const store = tx.objectStore(STORE_WEB_KNOWLEDGE);
        for (const item of toInsert) {
          store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to store web knowledge'));
      });
    } catch {
      // Already kept in memoryWebKnowledge
    }
  }

  return {
    added: toInsert,
    totalCount: existing.length + toInsert.length,
  };
}

export async function deleteWebKnowledgeItem(id: string): Promise<void> {
  if (!id) return;
  memoryWebKnowledge.delete(id);

  const db = await openVaultDb();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_WEB_KNOWLEDGE, 'readwrite');
    await reqToPromise(tx.objectStore(STORE_WEB_KNOWLEDGE).delete(id));
  } catch {
    // Ignore missing item
  }
}

export async function deleteWebKnowledgeItemsBulk(ids: string[]): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.trim())));
  if (uniqueIds.length === 0) return 0;

  for (const id of uniqueIds) {
    memoryWebKnowledge.delete(id);
  }

  const db = await openVaultDb();
  if (!db) return uniqueIds.length;

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_WEB_KNOWLEDGE, 'readwrite');
      const store = tx.objectStore(STORE_WEB_KNOWLEDGE);
      for (const id of uniqueIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to bulk delete web knowledge'));
    });
  } catch {
    // Already removed from memory cache
  }
  return uniqueIds.length;
}

export async function updateWebKnowledgeItem(
  item: WebKnowledgeItem,
): Promise<WebKnowledgeItem | null> {
  const sanitized = sanitizeWebKnowledgeItem(item);
  if (!sanitized) return null;

  memoryWebKnowledge.set(sanitized.id, sanitized);
  const db = await openVaultDb();
  if (db) {
    try {
      const tx = db.transaction(STORE_WEB_KNOWLEDGE, 'readwrite');
      await reqToPromise(tx.objectStore(STORE_WEB_KNOWLEDGE).put(sanitized));
    } catch {
      // Already updated in memory cache
    }
  }
  return sanitized;
}

export async function togglePinWebKnowledgeItem(
  id: string,
): Promise<WebKnowledgeItem | null> {
  if (!id) return null;
  const all = await getAllWebKnowledge();
  const target = all.find((item) => item.id === id);
  if (!target) return null;
  const updated: WebKnowledgeItem = {
    ...target,
    pinned: !(target.pinned === true),
  };
  return updateWebKnowledgeItem(updated);
}

export async function recordWebKnowledgeUsage(
  ids: string[],
  nowIso = new Date().toISOString(),
): Promise<WebKnowledgeItem[]> {
  const idSet = new Set(ids.filter((id) => typeof id === 'string' && id.trim()));
  if (idSet.size === 0) return [];

  const all = await getAllWebKnowledge();
  const updatedItems: WebKnowledgeItem[] = [];

  for (const item of all) {
    if (!idSet.has(item.id)) continue;
    const nextItem: WebKnowledgeItem = {
      ...item,
      usedCount: (typeof item.usedCount === 'number' && Number.isFinite(item.usedCount) ? item.usedCount : 0) + 1,
      lastUsedAt: nowIso,
    };
    memoryWebKnowledge.set(nextItem.id, nextItem);
    updatedItems.push(nextItem);
  }

  if (updatedItems.length === 0) return [];

  const db = await openVaultDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_WEB_KNOWLEDGE, 'readwrite');
        const store = tx.objectStore(STORE_WEB_KNOWLEDGE);
        for (const item of updatedItems) {
          store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to record web knowledge usage'));
      });
    } catch {
      // Already updated in memory cache
    }
  }

  return updatedItems;
}

function measureJsonUtf8Bytes(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof Blob !== 'undefined') {
    return new Blob([json]).size;
  }
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

export interface VaultStorageRawMetrics {
  webKnowledgeBytes: number;
  webKnowledgeCount: number;
  imagesBytes: number;
  imagesCount: number;
  trashVaultBytes?: number;
  trashVaultCount?: number;
}

export async function getVaultStorageRawMetrics(): Promise<VaultStorageRawMetrics> {
  const webItems = await getAllWebKnowledge();
  const webKnowledgeBytes = webItems.length > 0 ? measureJsonUtf8Bytes(webItems) : 0;

  let storedImages: StoredVaultImage[] = [];
  let trashEntries: VaultTrashEntry[] = [];
  const db = await openVaultDb();
  if (db) {
    try {
      const tx = db.transaction(STORE_IMAGES, 'readonly');
      const raw = await reqToPromise(tx.objectStore(STORE_IMAGES).getAll());
      if (Array.isArray(raw)) {
        storedImages = raw as StoredVaultImage[];
      }
    } catch {
      storedImages = Array.from(memoryImages.values());
    }
    try {
      if (db.objectStoreNames.contains(STORE_TRASH_VAULT)) {
        const tx = db.transaction(STORE_TRASH_VAULT, 'readonly');
        const rawTrash = await reqToPromise(tx.objectStore(STORE_TRASH_VAULT).getAll());
        if (Array.isArray(rawTrash)) {
          trashEntries = rawTrash as VaultTrashEntry[];
        }
      }
    } catch {
      trashEntries = Array.from(memoryTrashVault.values());
    }
  } else {
    storedImages = Array.from(memoryImages.values());
    trashEntries = Array.from(memoryTrashVault.values());
  }

  const imagesBytes =
    storedImages.length > 0
      ? storedImages.reduce((sum, img) => {
          if (typeof img.base64 === 'string' && img.base64.length > 0) {
            return sum + measureJsonUtf8Bytes(img);
          }
          return sum + Math.max(0, (img.sizeKb ?? 0) * 1024);
        }, 0)
      : 0;

  const trashVaultBytes =
    trashEntries.length > 0
      ? trashEntries.reduce((sum, entry) => sum + Math.max(0, entry.sizeBytes || 0), 0)
      : 0;

  return {
    webKnowledgeBytes,
    webKnowledgeCount: webItems.length,
    imagesBytes,
    imagesCount: storedImages.length,
    trashVaultBytes,
    trashVaultCount: trashEntries.length,
  };
}

// ============================================================================
// Heavy Trash Vault (IndexedDB: SiteBrainVault -> trashVault)
// Stores deleted gallery images and webKnowledge items locally ONLY (never in database.json).
// ============================================================================

function createVaultTrashId(kind: VaultTrashKind): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `vtrash-${kind}-${Date.now()}-${rand}`;
}

export async function getAllTrashVaultEntries(): Promise<VaultTrashEntry[]> {
  const db = await openVaultDb();
  let items: VaultTrashEntry[] = [];

  if (db && db.objectStoreNames.contains(STORE_TRASH_VAULT)) {
    try {
      const tx = db.transaction(STORE_TRASH_VAULT, 'readonly');
      const raw = await reqToPromise(tx.objectStore(STORE_TRASH_VAULT).getAll());
      if (Array.isArray(raw)) {
        items = raw as VaultTrashEntry[];
        memoryTrashVault.clear();
        for (const item of items) {
          if (item && typeof item.trashId === 'string') {
            memoryTrashVault.set(item.trashId, item);
          }
        }
      }
    } catch {
      items = Array.from(memoryTrashVault.values());
    }
  } else {
    items = Array.from(memoryTrashVault.values());
  }

  return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

async function putTrashVaultEntriesBulk(entries: VaultTrashEntry[]): Promise<void> {
  if (entries.length === 0) return;
  for (const entry of entries) {
    memoryTrashVault.set(entry.trashId, entry);
  }

  const db = await openVaultDb();
  if (db && db.objectStoreNames.contains(STORE_TRASH_VAULT)) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_TRASH_VAULT, 'readwrite');
        const store = tx.objectStore(STORE_TRASH_VAULT);
        for (const entry of entries) {
          store.put(entry);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to write trashVault entries'));
      });
    } catch {
      // Kept in memoryTrashVault as fallback
    }
  }
  notifyTrashVaultChanged();
}

export async function moveImageToTrashVault(
  galleryItem: MediaGalleryItem,
  source: VaultTrashSource = 'manual',
): Promise<VaultTrashEntry> {
  const storedImage = await getImageFromVault(galleryItem.imageId);
  const payload: VaultTrashImagePayload = {
    galleryItem: { ...galleryItem },
    vaultImage: storedImage ? { ...storedImage } : null,
  };
  const sizeBytes = storedImage
    ? measureJsonUtf8Bytes(storedImage)
    : measureJsonUtf8Bytes(galleryItem);

  const entry: VaultTrashEntry = {
    trashId: createVaultTrashId('media_image'),
    kind: 'media_image',
    title: galleryItem.note?.trim()
      ? `${galleryItem.tag}: ${galleryItem.note.trim().slice(0, 80)}`
      : `Снимка (${galleryItem.tag}) • ${galleryItem.date}`,
    subtitle: `${galleryItem.date} • ${galleryItem.tag}${storedImage ? ` • ${storedImage.sizeKb} KB` : ''}`,
    deletedAt: new Date().toISOString(),
    sizeBytes,
    source,
    payload,
  };

  await putTrashVaultEntriesBulk([entry]);
  await deleteImageFromVault(galleryItem.imageId);
  return entry;
}

export async function moveWebKnowledgeToTrashVault(
  items: WebKnowledgeItem[],
  source: VaultTrashSource = 'manual',
): Promise<VaultTrashEntry[]> {
  if (!Array.isArray(items) || items.length === 0) return [];
  const deletedAt = new Date().toISOString();
  const sourceSuffix =
    source === 'auto_prune'
      ? ' • Авто-чистене (30д)'
      : source === 'selective_cleanup'
        ? ' • Селективно чистене'
        : '';

  const entries: VaultTrashEntry[] = items.map((webItem) => ({
    trashId: createVaultTrashId('web_knowledge'),
    kind: 'web_knowledge',
    title: webItem.title.slice(0, 180),
    subtitle: `${webItem.sourceName} • ${webItem.domain}${sourceSuffix}`,
    deletedAt,
    sizeBytes: measureJsonUtf8Bytes(webItem),
    source,
    payload: { webItem },
  }));

  await putTrashVaultEntriesBulk(entries);
  await deleteWebKnowledgeItemsBulk(items.map((item) => item.id));
  return entries;
}

export async function deleteTrashVaultEntryPermanently(trashId: string): Promise<void> {
  if (!trashId) return;
  memoryTrashVault.delete(trashId);

  const db = await openVaultDb();
  if (db && db.objectStoreNames.contains(STORE_TRASH_VAULT)) {
    try {
      const tx = db.transaction(STORE_TRASH_VAULT, 'readwrite');
      await reqToPromise(tx.objectStore(STORE_TRASH_VAULT).delete(trashId));
    } catch {
      // Ignore
    }
  }
  notifyTrashVaultChanged();
}

export type RestoreTrashVaultResult =
  | { kind: 'media_image'; galleryItem: MediaGalleryItem; restoredImage: boolean }
  | { kind: 'web_knowledge'; webItem: WebKnowledgeItem }
  | null;

export async function restoreTrashVaultEntry(
  trashId: string,
): Promise<RestoreTrashVaultResult> {
  const all = await getAllTrashVaultEntries();
  const entry = all.find((item) => item.trashId === trashId);
  if (!entry) return null;

  if (entry.kind === 'media_image') {
    const payload = entry.payload as VaultTrashImagePayload;
    let restoredImage = false;
    if (payload.vaultImage) {
      memoryImages.set(payload.vaultImage.id, payload.vaultImage);
      const db = await openVaultDb();
      if (db) {
        try {
          const tx = db.transaction(STORE_IMAGES, 'readwrite');
          await reqToPromise(tx.objectStore(STORE_IMAGES).put(payload.vaultImage));
        } catch {
          // Kept in memoryImages fallback
        }
      }
      restoredImage = true;
    }
    await deleteTrashVaultEntryPermanently(trashId);
    return {
      kind: 'media_image',
      galleryItem: payload.galleryItem,
      restoredImage,
    };
  }

  if (entry.kind === 'web_knowledge') {
    const payload = entry.payload as VaultTrashWebKnowledgePayload;
    const restoredItem: WebKnowledgeItem = {
      ...payload.webItem,
      lastUsedAt: new Date().toISOString(),
    };
    memoryWebKnowledge.set(restoredItem.id, restoredItem);
    const db = await openVaultDb();
    if (db) {
      try {
        const tx = db.transaction(STORE_WEB_KNOWLEDGE, 'readwrite');
        await reqToPromise(tx.objectStore(STORE_WEB_KNOWLEDGE).put(restoredItem));
      } catch {
        // Kept in memoryWebKnowledge fallback
      }
    }
    await deleteTrashVaultEntryPermanently(trashId);
    return {
      kind: 'web_knowledge',
      webItem: restoredItem,
    };
  }

  return null;
}

export async function emptyTrashVault(): Promise<number> {
  const current = await getAllTrashVaultEntries();
  const count = current.length;
  memoryTrashVault.clear();

  const db = await openVaultDb();
  if (db && db.objectStoreNames.contains(STORE_TRASH_VAULT)) {
    try {
      const tx = db.transaction(STORE_TRASH_VAULT, 'readwrite');
      await reqToPromise(tx.objectStore(STORE_TRASH_VAULT).clear());
    } catch {
      // Ignore
    }
  }
  notifyTrashVaultChanged();
  return count;
}

export async function purgeExpiredTrashVaultEntries(
  retentionDays: 7 | 30 | 90 | 0,
  nowMs = Date.now(),
): Promise<number> {
  if (retentionDays === 0) return 0;
  const maxAgeMs = retentionDays * 24 * 60 * 60 * 1000;
  const all = await getAllTrashVaultEntries();
  const expiredIds = all
    .filter((entry) => {
      const parsed = Date.parse(entry.deletedAt);
      return !Number.isNaN(parsed) && nowMs - parsed > maxAgeMs;
    })
    .map((entry) => entry.trashId);

  if (expiredIds.length === 0) return 0;

  for (const id of expiredIds) {
    memoryTrashVault.delete(id);
  }

  const db = await openVaultDb();
  if (db && db.objectStoreNames.contains(STORE_TRASH_VAULT)) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_TRASH_VAULT, 'readwrite');
        const store = tx.objectStore(STORE_TRASH_VAULT);
        for (const id of expiredIds) {
          store.delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to purge expired trashVault entries'));
      });
    } catch {
      // Already deleted from memory
    }
  }

  notifyTrashVaultChanged();
  return expiredIds.length;
}

export async function clearTrashVaultForTests(): Promise<void> {
  memoryTrashVault.clear();
  const db = await openVaultDb();
  if (!db || !db.objectStoreNames.contains(STORE_TRASH_VAULT)) return;
  try {
    const tx = db.transaction(STORE_TRASH_VAULT, 'readwrite');
    await reqToPromise(tx.objectStore(STORE_TRASH_VAULT).clear());
  } catch {
    // Ignore
  }
}

export async function clearWebKnowledgeForTests(): Promise<void> {
  memoryWebKnowledge.clear();
  const db = await openVaultDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_WEB_KNOWLEDGE, 'readwrite');
    await reqToPromise(tx.objectStore(STORE_WEB_KNOWLEDGE).clear());
  } catch {
    // Ignore
  }
}

export function computeWebKnowledgeStats(items: WebKnowledgeItem[]): WebKnowledgeStats {
  const byDomain: Record<ExpertDomain, number> = {
    sport: 0,
    health: 0,
    sexology_love: 0,
  };
  const bySource: WebKnowledgeStats['bySource'] = {
    OpenAlex: 0,
    EuropePMC: 0,
    Wikipedia: 0,
    YouTube: 0,
    Reddit: 0,
    StackExchange: 0,
    GeminiMentor: 0,
  };
  let lastLearnedAt: string | null = null;

  for (const item of items) {
    if (item.domain in byDomain) byDomain[item.domain] += 1;
    if (item.sourceName in bySource) {
      bySource[item.sourceName] = (bySource[item.sourceName] ?? 0) + 1;
    }
    if (!lastLearnedAt || item.learnedAt > lastLearnedAt) {
      lastLearnedAt = item.learnedAt;
    }
  }

  return {
    total: items.length,
    byDomain,
    bySource,
    lastLearnedAt,
  };
}

export async function getWebKnowledgeStats(): Promise<WebKnowledgeStats> {
  const all = await getAllWebKnowledge();
  return computeWebKnowledgeStats(all);
}

export function sanitizeMediaGallery(raw: unknown): MediaGalleryItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: MediaGalleryItem[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Partial<MediaGalleryItem>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 100) : '';
    const imageId = typeof obj.imageId === 'string' ? obj.imageId.trim().slice(0, 120) : '';
    const date =
      typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date.trim())
        ? obj.date.trim()
        : new Date().toISOString().slice(0, 10);
    const tag =
      typeof obj.tag === 'string' && obj.tag.trim()
        ? obj.tag.trim().slice(0, 60)
        : 'Форма / Спорт';
    const note =
      typeof obj.note === 'string' && obj.note.trim()
        ? obj.note.trim().slice(0, 320)
        : undefined;

    if (!id || !imageId || seenIds.has(id)) continue;
    seenIds.add(id);
    cleaned.push({
      id,
      date,
      tag,
      ...(note ? { note } : {}),
      imageId,
    });
  }

  if (cleaned.length === 0) return undefined;
  return cleaned.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Releases in-memory image & knowledge fallback caches without deleting anything from IndexedDB.
 * Used by ResourceGuard's "Освободи RAM сега" and Emergency RAM Brake.
 */
export function clearImageVaultMemoryCaches(): {
  clearedImages: number;
  clearedWebItems: number;
} {
  const clearedImages = memoryImages.size;
  const clearedWebItems = memoryWebKnowledge.size;
  memoryImages.clear();
  memoryWebKnowledge.clear();
  return { clearedImages, clearedWebItems };
}

/**
 * Estimates bytes currently held in the in-memory image/web fallback maps.
 */
export function getImageVaultMemoryBytesEstimate(): number {
  let bytes = 0;
  for (const img of memoryImages.values()) {
    bytes += (img.base64?.length ?? 0) + 256;
  }
  for (const item of memoryWebKnowledge.values()) {
    bytes += (item.title.length + item.summary.length + (item.detailedNotes?.length ?? 0)) * 2 + 256;
  }
  return bytes;
}

