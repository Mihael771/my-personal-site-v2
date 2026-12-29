import type {
  AiModelSelection,
  AiModelTier,
  ApiQuotaState,
  DiscoveredAiModel,
} from '../types/fitness';
import {
  getDefaultModelQuotaLimits,
  getModelQuotaSummary,
  isModelQuotaAvailable,
} from './quotaTracker';

const DISCOVERED_MODELS_CACHE_KEY = 'fizioprogres_discovered_gemini_models_v1';

export interface GeminiModelCatalogEntry {
  id: string;
  displayName: string;
  tier: AiModelTier;
  descriptionBg: string;
  speedLabelBg: string;
  estimatedRpd: number;
  estimatedRpm: number;
  isBuiltIn: boolean;
  isDiscovered?: boolean;
}

/**
 * Reliable built-in Gemini catalog used immediately before/without calling the models list API.
 */
export const DEFAULT_GEMINI_MODELS: GeminiModelCatalogEntry[] = [
  {
    id: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash-Lite',
    tier: 'lite',
    descriptionBg: 'Ултра-икономичен и светкавичен за ежедневен чат',
    speedLabelBg: 'Много бърз',
    estimatedRpd: 500,
    estimatedRpm: 15,
    isBuiltIn: true,
  },
  {
    id: 'gemini-2.5-flash-lite',
    displayName: 'Gemini 2.5 Flash-Lite',
    tier: 'lite',
    descriptionBg: 'Надежден икономичен модел с голям дневен лимит',
    speedLabelBg: 'Много бърз',
    estimatedRpd: 500,
    estimatedRpm: 15,
    isBuiltIn: true,
  },
  {
    id: 'gemini-3.5-flash',
    displayName: 'Gemini 3.5 Flash',
    tier: 'flash',
    descriptionBg: 'Ново поколение Flash · висок баланс сила/скорост',
    speedLabelBg: 'Бърз',
    estimatedRpd: 20,
    estimatedRpm: 10,
    isBuiltIn: true,
  },
  {
    id: 'gemini-3-flash-preview',
    displayName: 'Gemini 3 Flash Preview',
    tier: 'flash',
    descriptionBg: 'Превю Flash модел с отлично разбиране на контекст',
    speedLabelBg: 'Бърз',
    estimatedRpd: 20,
    estimatedRpm: 10,
    isBuiltIn: true,
  },
  {
    id: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    tier: 'flash',
    descriptionBg: 'Доказан мултимодален модел за биометрия и снимки',
    speedLabelBg: 'Бърз',
    estimatedRpd: 20,
    estimatedRpm: 10,
    isBuiltIn: true,
  },
  {
    id: 'gemini-3-pro-preview',
    displayName: 'Gemini 3 Pro Preview',
    tier: 'pro',
    descriptionBg: 'Максимална дълбочина за сложен анализ и протоколи',
    speedLabelBg: 'Дълбок',
    estimatedRpd: 50,
    estimatedRpm: 5,
    isBuiltIn: true,
  },
  {
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    tier: 'pro',
    descriptionBg: 'Най-силен стабилен Pro модел за трудни казуси',
    speedLabelBg: 'Дълбок',
    estimatedRpd: 50,
    estimatedRpm: 5,
    isBuiltIn: true,
  },
];

export const DEFAULT_AI_MODEL_SELECTION: AiModelSelection = {
  mode: 'auto',
  selectedModelId: 'gemini-2.5-flash',
  allowFallbackOnLimit: true,
};

const EXCLUDED_MODEL_PATTERNS = [
  'embedding',
  'imagen',
  'aqa',
  'veo',
  'tts',
  'audio',
  'live',
  'robotics',
  'bisheng',
  'learnlm',
  'computer-use',
  'deep-research',
  'vision-only',
  'text-bison',
  'chat-bison',
  'gemma-',
];

export function classifyModelTier(modelId: string): AiModelTier {
  const id = modelId.toLowerCase();
  if (id.includes('flash-lite') || id.includes('-lite')) return 'lite';
  if (id.includes('-pro')) return 'pro';
  return 'flash';
}

export function extractModelGenerationScore(modelId: string): number {
  const match = modelId.toLowerCase().match(/gemini-(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : 0;
}

function tierPowerRank(tier: AiModelTier): number {
  if (tier === 'pro') return 3;
  if (tier === 'flash') return 2;
  return 1;
}

export function normalizeModelId(rawName: string): string {
  return rawName.trim().replace(/^models\//i, '');
}

export interface RawGeminiApiModel {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
}

export function isEligibleGenerateContentModel(raw: RawGeminiApiModel): boolean {
  const id = normalizeModelId(raw.name ?? '').toLowerCase();
  if (!id || !id.startsWith('gemini-')) return false;
  const methods = raw.supportedGenerationMethods ?? [];
  if (!methods.includes('generateContent')) return false;
  for (const pattern of EXCLUDED_MODEL_PATTERNS) {
    if (id.includes(pattern)) return false;
  }
  return true;
}

export function sortDiscoveredModels(models: DiscoveredAiModel[]): DiscoveredAiModel[] {
  return [...models].sort((a, b) => {
    const genDiff = extractModelGenerationScore(b.id) - extractModelGenerationScore(a.id);
    if (genDiff !== 0) return genDiff;
    const tierDiff = tierPowerRank(b.tier) - tierPowerRank(a.tier);
    if (tierDiff !== 0) return tierDiff;
    // Prefer stable over preview/exp within same gen & tier
    const aExp = /preview|exp|latest/i.test(a.id) ? 1 : 0;
    const bExp = /preview|exp|latest/i.test(b.id) ? 1 : 0;
    if (aExp !== bExp) return aExp - bExp;
    return a.id.localeCompare(b.id);
  });
}

export function filterAndSortGeminiApiModels(
  rawModels: RawGeminiApiModel[],
): DiscoveredAiModel[] {
  const seen = new Set<string>();
  const collected: DiscoveredAiModel[] = [];

  for (const raw of rawModels) {
    if (!isEligibleGenerateContentModel(raw)) continue;
    const id = normalizeModelId(raw.name ?? '');
    if (seen.has(id)) continue;
    seen.add(id);
    const tier = classifyModelTier(id);
    const displayName =
      typeof raw.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName.trim()
        : id;
    const description =
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim().slice(0, 180)
        : undefined;
    collected.push({
      id,
      displayName,
      tier,
      ...(description ? { description } : {}),
    });
  }

  return sortDiscoveredModels(collected);
}

export function loadCachedDiscoveredModels(): DiscoveredAiModel[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(DISCOVERED_MODELS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return sanitizeDiscoveredModels(parsed) ?? [];
  } catch {
    return [];
  }
}

export function saveCachedDiscoveredModels(models: DiscoveredAiModel[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DISCOVERED_MODELS_CACHE_KEY, JSON.stringify(models));
  } catch {
    // ignore storage errors
  }
}

/**
 * Fetches live list of available Gemini models for the user's API key.
 * Uses native fetch, zero external libraries.
 */
export async function fetchAvailableGeminiModels(
  apiKey: string,
  signal?: AbortSignal,
): Promise<{ models: DiscoveredAiModel[]; fetchedAt: string }> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Липсва Gemini API ключ. Въведи ключ, за да обновиш моделите.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}&pageSize=100`;
  const response = await fetch(endpoint, {
    method: 'GET',
    signal,
  });

  if (!response.ok) {
    let serverMsg = `HTTP ${response.status} ${response.statusText}`;
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        serverMsg = errJson.error.message;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(`Грешка при извличане на моделите (${response.status}): ${serverMsg}`);
  }

  const data = (await response.json()) as { models?: RawGeminiApiModel[] };
  const models = filterAndSortGeminiApiModels(data.models ?? []);
  saveCachedDiscoveredModels(models);
  return {
    models,
    fetchedAt: new Date().toISOString(),
  };
}

export function sanitizeDiscoveredModels(raw: unknown): DiscoveredAiModel[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: DiscoveredAiModel[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? normalizeModelId(obj.id).slice(0, 80) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const tier: AiModelTier =
      obj.tier === 'pro' || obj.tier === 'flash' || obj.tier === 'lite'
        ? obj.tier
        : classifyModelTier(id);
    const displayName =
      typeof obj.displayName === 'string' && obj.displayName.trim()
        ? obj.displayName.trim().slice(0, 100)
        : id;
    const description =
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim().slice(0, 180)
        : undefined;
    result.push({
      id,
      displayName,
      tier,
      ...(description ? { description } : {}),
    });
  }
  return result.length > 0 ? result : undefined;
}

export function sanitizeAiModelSelection(raw: unknown): AiModelSelection | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const mode: 'auto' | 'manual' = src.mode === 'manual' ? 'manual' : 'auto';
  const selectedModelId =
    typeof src.selectedModelId === 'string' && src.selectedModelId.trim()
      ? normalizeModelId(src.selectedModelId).slice(0, 80)
      : DEFAULT_AI_MODEL_SELECTION.selectedModelId;
  const allowFallbackOnLimit =
    typeof src.allowFallbackOnLimit === 'boolean'
      ? src.allowFallbackOnLimit
      : true;
  const discoveredModels = sanitizeDiscoveredModels(src.discoveredModels);
  const lastDiscoveredAt =
    typeof src.lastDiscoveredAt === 'string' && src.lastDiscoveredAt.trim()
      ? src.lastDiscoveredAt.trim().slice(0, 40)
      : undefined;

  return {
    mode,
    selectedModelId,
    allowFallbackOnLimit,
    ...(discoveredModels ? { discoveredModels } : {}),
    ...(lastDiscoveredAt ? { lastDiscoveredAt } : {}),
  };
}

/**
 * Merges discovered models from the API key with the built-in catalog, sorted by generation & power.
 */
export function getMergedModelCatalog(
  selection?: AiModelSelection | null,
): GeminiModelCatalogEntry[] {
  const byId = new Map<string, GeminiModelCatalogEntry>();

  for (const builtIn of DEFAULT_GEMINI_MODELS) {
    byId.set(builtIn.id, { ...builtIn });
  }

  const discoveredList =
    selection?.discoveredModels && selection.discoveredModels.length > 0
      ? selection.discoveredModels
      : loadCachedDiscoveredModels();

  for (const disc of discoveredList) {
    const existing = byId.get(disc.id);
    if (existing) {
      byId.set(disc.id, {
        ...existing,
        displayName: disc.displayName || existing.displayName,
        isDiscovered: true,
      });
    } else {
      const defaults = getDefaultModelQuotaLimits(disc.id);
      const tier = disc.tier ?? classifyModelTier(disc.id);
      const speedLabelBg =
        tier === 'lite' ? 'Много бърз' : tier === 'pro' ? 'Дълбок' : 'Бърз';
      const defaultDescBg =
        tier === 'lite'
          ? 'Икономичен модел с голям дневен лимит'
          : tier === 'pro'
            ? 'Висока мощност за сложни анализи'
            : 'Балансиран модел за чат и данни';
      byId.set(disc.id, {
        id: disc.id,
        displayName: disc.displayName || disc.id,
        tier,
        descriptionBg: defaultDescBg,
        speedLabelBg,
        estimatedRpd: defaults.rpd,
        estimatedRpm: defaults.rpm,
        isBuiltIn: false,
        isDiscovered: true,
      });
    }
  }

  // If user manually selected a custom model ID not in either list, keep it visible
  if (selection?.selectedModelId && !byId.has(selection.selectedModelId)) {
    const id = selection.selectedModelId;
    const tier = classifyModelTier(id);
    const defaults = getDefaultModelQuotaLimits(id);
    byId.set(id, {
      id,
      displayName: id,
      tier,
      descriptionBg: 'Избран потребителски модел',
      speedLabelBg: tier === 'lite' ? 'Много бърз' : tier === 'pro' ? 'Дълбок' : 'Бърз',
      estimatedRpd: defaults.rpd,
      estimatedRpm: defaults.rpm,
      isBuiltIn: false,
    });
  }

  return Array.from(byId.values()).sort((a, b) => {
    const genDiff = extractModelGenerationScore(b.id) - extractModelGenerationScore(a.id);
    if (genDiff !== 0) return genDiff;
    const tierDiff = tierPowerRank(b.tier) - tierPowerRank(a.tier);
    if (tierDiff !== 0) return tierDiff;
    return a.id.localeCompare(b.id);
  });
}

export interface ModelExecutionPlan {
  mode: 'auto' | 'manual';
  requestedModelId: string;
  allowFallbackOnLimit: boolean;
  modelsToTry: string[];
}

/**
 * Resolves exact ordered list of models to attempt for a Gemini API call.
 * - In `manual` mode: ALWAYS tries `selectedModelId` first.
 *   - If `allowFallbackOnLimit === false`: tries ONLY `selectedModelId` (never silently switches).
 *   - If `allowFallbackOnLimit === true`: appends healthy backup models with remaining quota.
 * - In `auto` mode: orders healthy models with remaining quota first, preserving free-tier priority.
 */
export function resolveModelExecutionOrder(params: {
  selection?: AiModelSelection | null;
  quotaState?: ApiQuotaState | null;
  preferProModel?: boolean;
  nowMs?: number;
}): ModelExecutionPlan {
  const { selection, quotaState, preferProModel = false, nowMs = Date.now() } = params;
  const effectiveSelection: AiModelSelection = selection ?? DEFAULT_AI_MODEL_SELECTION;
  const catalog = getMergedModelCatalog(effectiveSelection);
  const catalogIds = catalog.map((m) => m.id);

  // Core smart auto priority preserves optimal free-tier waterfall & existing behavior:
  // normal: 3.5-flash-lite -> 2.5-flash-lite -> 2.5-flash -> 3.5-flash -> 3-flash-preview -> 2.5-pro -> rest
  // pro:    2.5-pro -> 3-pro-preview -> 3.5-flash-lite -> 2.5-flash-lite -> 2.5-flash -> rest
  const preferredBaseline = preferProModel
    ? [
        'gemini-2.5-pro',
        'gemini-3-pro-preview',
        'gemini-3.5-flash-lite',
        'gemini-2.5-flash-lite',
        'gemini-2.5-flash',
        'gemini-3.5-flash',
        'gemini-3-flash-preview',
      ]
    : [
        'gemini-3.5-flash-lite',
        'gemini-2.5-flash-lite',
        'gemini-2.5-flash',
        'gemini-3.5-flash',
        'gemini-3-flash-preview',
        'gemini-2.5-pro',
        'gemini-3-pro-preview',
      ];

  const orderedPool: string[] = [];
  const seen = new Set<string>();
  for (const id of [...preferredBaseline, ...catalogIds]) {
    if (!seen.has(id)) {
      seen.add(id);
      orderedPool.push(id);
    }
  }

  // Partition pool into available vs cooldown/exhausted (keeping relative priority)
  const healthyPool: string[] = [];
  const cooldownPool: string[] = [];
  const exhaustedPool: string[] = [];

  for (const id of orderedPool) {
    if (isModelQuotaAvailable(id, quotaState, nowMs)) {
      healthyPool.push(id);
    } else {
      const summary = getModelQuotaSummary(id, quotaState, nowMs);
      if (summary.exhaustedUntilReset) {
        exhaustedPool.push(id);
      } else {
        cooldownPool.push(id);
      }
    }
  }

  const rankedAutoOrder = [...healthyPool, ...cooldownPool, ...exhaustedPool];

  if (effectiveSelection.mode === 'manual') {
    const requested = effectiveSelection.selectedModelId || DEFAULT_AI_MODEL_SELECTION.selectedModelId;
    if (!effectiveSelection.allowFallbackOnLimit) {
      return {
        mode: 'manual',
        requestedModelId: requested,
        allowFallbackOnLimit: false,
        modelsToTry: [requested],
      };
    }
    const backups = rankedAutoOrder.filter((id) => id !== requested);
    return {
      mode: 'manual',
      requestedModelId: requested,
      allowFallbackOnLimit: true,
      modelsToTry: [requested, ...backups.slice(0, 5)],
    };
  }

  const autoModels = rankedAutoOrder.slice(0, 6);
  return {
    mode: 'auto',
    requestedModelId: autoModels[0] ?? 'gemini-3.5-flash-lite',
    allowFallbackOnLimit: true,
    modelsToTry: autoModels,
  };
}
