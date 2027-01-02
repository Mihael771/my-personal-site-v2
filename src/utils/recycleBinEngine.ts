import type {
  DailyBiometricLog,
  DayLog,
  DecisionLogEntry,
  DiaryState,
  LocalBrainRule,
  PersonalCodexRule,
  PersonalWinEntry,
  RecycleBinCategory,
  RecycleBinEntry,
  SavedCoachProtocol,
  SiteRecycleBinConfig,
  WorkspaceFolder,
  WorkspaceLayoutConfig,
  WorkspaceLayoutPreset,
  WorkspaceTab,
} from '../types/fitness';
import {
  createDefaultWorkspaceLayout,
  resolveWorkspaceLayout,
  sanitizeWorkspaceLayout,
} from './workspaceLayoutEngine';

export const DEFAULT_RECYCLE_BIN_RETENTION_DAYS: 7 | 30 | 90 | 0 = 30;
export const MAX_LIGHT_RECYCLE_BIN_ENTRIES = 250;

export const RECYCLE_BIN_RETENTION_OPTIONS: Array<{
  value: 7 | 30 | 90 | 0;
  label: string;
}> = [
  { value: 7, label: '7 дни' },
  { value: 30, label: '30 дни (по подразбиране)' },
  { value: 90, label: '90 дни' },
  { value: 0, label: 'Никога (само ръчно)' },
];

export const RECYCLE_BIN_CATEGORY_META: Record<
  RecycleBinCategory,
  { label: string; shortLabel: string; group: 'workspace' | 'brain' | 'records' }
> = {
  workspace_tab: { label: 'Таб на интерфейса', shortLabel: 'Таб', group: 'workspace' },
  workspace_folder: { label: 'Папка в интерфейса', shortLabel: 'Папка', group: 'workspace' },
  workspace_preset: { label: 'Профил (Preset)', shortLabel: 'Профил', group: 'workspace' },
  brain_rule: { label: 'Правило в AI Мозъка', shortLabel: 'AI Правило', group: 'brain' },
  coach_protocol: { label: 'Запазен протокол', shortLabel: 'Протокол', group: 'brain' },
  codex_rule: { label: 'Правило в Кодекса', shortLabel: 'Кодекс', group: 'records' },
  decision_log: { label: 'Запис в Дневник на решенията', shortLabel: 'Решение', group: 'records' },
  experiment: { label: 'N=1 Експеримент', shortLabel: 'Експеримент', group: 'records' },
  other_record: { label: 'Друг запис', shortLabel: 'Запис', group: 'records' },
};

const VALID_CATEGORIES = new Set<RecycleBinCategory>([
  'workspace_tab',
  'workspace_folder',
  'workspace_preset',
  'brain_rule',
  'codex_rule',
  'decision_log',
  'experiment',
  'coach_protocol',
  'other_record',
]);

const VALID_RETENTION_DAYS = new Set<number>([0, 7, 30, 90]);

export type OtherRecordPayload =
  | { kind: 'personal_win'; data: PersonalWinEntry }
  | { kind: 'daily_biometric_log'; data: DailyBiometricLog }
  | { kind: 'legacy_day_log'; data: DayLog };

export function createDefaultRecycleBinConfig(): SiteRecycleBinConfig {
  return {
    retentionDays: DEFAULT_RECYCLE_BIN_RETENTION_DAYS,
    entries: [],
  };
}

export function resolveRecycleBinConfig(
  raw?: SiteRecycleBinConfig | null,
): SiteRecycleBinConfig {
  if (!raw) return createDefaultRecycleBinConfig();
  return sanitizeRecycleBinConfig(raw) ?? createDefaultRecycleBinConfig();
}

export function createTrashId(prefix = 'trash'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function safeClone<T>(value: T): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

export function sanitizeRecycleBinEntry(raw: unknown): RecycleBinEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<RecycleBinEntry>;
  const trashId =
    typeof obj.trashId === 'string' && obj.trashId.trim()
      ? obj.trashId.trim().slice(0, 120)
      : '';
  const category =
    typeof obj.category === 'string' && VALID_CATEGORIES.has(obj.category as RecycleBinCategory)
      ? (obj.category as RecycleBinCategory)
      : null;
  const title =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim().slice(0, 180)
      : '';

  if (!trashId || !category || !title || obj.payload === undefined) return null;

  const deletedAt =
    typeof obj.deletedAt === 'string' && !Number.isNaN(Date.parse(obj.deletedAt))
      ? obj.deletedAt
      : new Date().toISOString();

  const subtitle =
    typeof obj.subtitle === 'string' && obj.subtitle.trim()
      ? obj.subtitle.trim().slice(0, 220)
      : undefined;

  const originalParentId =
    typeof obj.originalParentId === 'string' && obj.originalParentId.trim()
      ? obj.originalParentId.trim().slice(0, 120)
      : undefined;

  const originalIndex =
    typeof obj.originalIndex === 'number' &&
    Number.isInteger(obj.originalIndex) &&
    obj.originalIndex >= 0
      ? obj.originalIndex
      : undefined;

  return {
    trashId,
    category,
    title,
    ...(subtitle ? { subtitle } : {}),
    deletedAt,
    ...(originalParentId ? { originalParentId } : {}),
    ...(originalIndex !== undefined ? { originalIndex } : {}),
    payload: safeClone(obj.payload),
  };
}

export function sanitizeRecycleBinConfig(raw: unknown): SiteRecycleBinConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Partial<SiteRecycleBinConfig>;

  const retentionDays =
    typeof obj.retentionDays === 'number' && VALID_RETENTION_DAYS.has(obj.retentionDays)
      ? (obj.retentionDays as 7 | 30 | 90 | 0)
      : DEFAULT_RECYCLE_BIN_RETENTION_DAYS;

  const seen = new Set<string>();
  const entries: RecycleBinEntry[] = [];
  if (Array.isArray(obj.entries)) {
    for (const item of obj.entries) {
      const cleaned = sanitizeRecycleBinEntry(item);
      if (!cleaned || seen.has(cleaned.trashId)) continue;
      seen.add(cleaned.trashId);
      entries.push(cleaned);
      if (entries.length >= MAX_LIGHT_RECYCLE_BIN_ENTRIES) break;
    }
  }

  entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

  return {
    retentionDays,
    entries,
  };
}

export function createRecycleBinEntry(params: {
  category: RecycleBinCategory;
  title: string;
  subtitle?: string;
  originalParentId?: string;
  originalIndex?: number;
  payload: unknown;
  deletedAt?: string;
}): RecycleBinEntry {
  return {
    trashId: createTrashId(params.category),
    category: params.category,
    title: params.title.trim().slice(0, 180) || 'Изтрит елемент',
    ...(params.subtitle?.trim()
      ? { subtitle: params.subtitle.trim().slice(0, 220) }
      : {}),
    deletedAt: params.deletedAt ?? new Date().toISOString(),
    ...(params.originalParentId ? { originalParentId: params.originalParentId } : {}),
    ...(typeof params.originalIndex === 'number' && params.originalIndex >= 0
      ? { originalIndex: params.originalIndex }
      : {}),
    payload: safeClone(params.payload),
  };
}

export function appendRecycleBinEntries(
  current: SiteRecycleBinConfig | undefined,
  newEntries: RecycleBinEntry[],
): SiteRecycleBinConfig {
  const base = resolveRecycleBinConfig(current);
  if (newEntries.length === 0) return base;

  const merged = [...newEntries.map((e) => safeClone(e)), ...base.entries];
  const deduped: RecycleBinEntry[] = [];
  const seen = new Set<string>();
  for (const entry of merged) {
    if (seen.has(entry.trashId)) continue;
    seen.add(entry.trashId);
    deduped.push(entry);
    if (deduped.length >= MAX_LIGHT_RECYCLE_BIN_ENTRIES) break;
  }

  deduped.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

  return {
    retentionDays: base.retentionDays,
    entries: deduped,
  };
}

export function removeRecycleBinEntry(
  current: SiteRecycleBinConfig | undefined,
  trashId: string,
): SiteRecycleBinConfig {
  const base = resolveRecycleBinConfig(current);
  return {
    retentionDays: base.retentionDays,
    entries: base.entries.filter((entry) => entry.trashId !== trashId),
  };
}

export function emptyLightRecycleBin(
  current: SiteRecycleBinConfig | undefined,
): SiteRecycleBinConfig {
  const base = resolveRecycleBinConfig(current);
  return {
    retentionDays: base.retentionDays,
    entries: [],
  };
}

export function updateRecycleBinRetentionDays(
  current: SiteRecycleBinConfig | undefined,
  retentionDays: 7 | 30 | 90 | 0,
): SiteRecycleBinConfig {
  const base = resolveRecycleBinConfig(current);
  return {
    retentionDays: VALID_RETENTION_DAYS.has(retentionDays)
      ? retentionDays
      : DEFAULT_RECYCLE_BIN_RETENTION_DAYS,
    entries: base.entries,
  };
}

export function isTrashEntryExpired(
  deletedAtIso: string,
  retentionDays: 7 | 30 | 90 | 0,
  nowMs = Date.now(),
): boolean {
  if (retentionDays === 0) return false;
  const parsed = Date.parse(deletedAtIso);
  if (Number.isNaN(parsed)) return false;
  const ageMs = nowMs - parsed;
  const maxAgeMs = retentionDays * 24 * 60 * 60 * 1000;
  return ageMs > maxAgeMs;
}

export function getDaysRemainingInTrash(
  deletedAtIso: string,
  retentionDays: 7 | 30 | 90 | 0,
  nowMs = Date.now(),
): number | null {
  if (retentionDays === 0) return null;
  const parsed = Date.parse(deletedAtIso);
  if (Number.isNaN(parsed)) return retentionDays;
  const elapsedDays = Math.floor((nowMs - parsed) / (24 * 60 * 60 * 1000));
  return Math.max(0, retentionDays - elapsedDays);
}

export function purgeExpiredLightRecycleBinEntries(
  current: SiteRecycleBinConfig | undefined,
  nowMs = Date.now(),
): {
  nextConfig: SiteRecycleBinConfig;
  purgedCount: number;
} {
  const base = resolveRecycleBinConfig(current);
  if (base.retentionDays === 0 || base.entries.length === 0) {
    return { nextConfig: base, purgedCount: 0 };
  }

  const kept: RecycleBinEntry[] = [];
  let purgedCount = 0;
  for (const entry of base.entries) {
    if (isTrashEntryExpired(entry.deletedAt, base.retentionDays, nowMs)) {
      purgedCount += 1;
    } else {
      kept.push(entry);
    }
  }

  return {
    nextConfig: {
      retentionDays: base.retentionDays,
      entries: kept,
    },
    purgedCount,
  };
}

/**
 * Diffs previous vs next WorkspaceLayoutConfig to automatically capture deleted
 * tabs, folders, and layout presets without duplicating logic across modals/views.
 */
export function extractDeletedWorkspaceTrashEntries(
  prevLayout: WorkspaceLayoutConfig | undefined,
  nextLayout: WorkspaceLayoutConfig,
  deletedAt = new Date().toISOString(),
): RecycleBinEntry[] {
  const prev = resolveWorkspaceLayout(prevLayout);
  const nextTabIds = new Set(nextLayout.tabs.map((tab) => tab.id));
  const nextFolderIds = new Set(
    nextLayout.tabs.flatMap((tab) => tab.folders.map((folder) => folder.id)),
  );
  const nextPresetIds = new Set((nextLayout.presets ?? []).map((preset) => preset.id));

  const trashed: RecycleBinEntry[] = [];

  // 1. Deleted tabs
  prev.tabs.forEach((tab, tabIdx) => {
    if (!nextTabIds.has(tab.id)) {
      const moduleCount = tab.folders.reduce((sum, f) => sum + f.moduleIds.length, 0);
      trashed.push(
        createRecycleBinEntry({
          category: 'workspace_tab',
          title: `${tab.icon ? `${tab.icon} ` : ''}${tab.title}`.trim(),
          subtitle: `Таб с ${tab.folders.length} папки • ${moduleCount} модула`,
          originalIndex: tabIdx,
          payload: tab,
          deletedAt,
        }),
      );
    }
  });

  // 2. Deleted folders inside surviving tabs (folders inside deleted tabs are restored with their tab)
  prev.tabs.forEach((tab) => {
    if (!nextTabIds.has(tab.id)) return;
    tab.folders.forEach((folder, folderIdx) => {
      if (!nextFolderIds.has(folder.id)) {
        trashed.push(
          createRecycleBinEntry({
            category: 'workspace_folder',
            title: `${folder.icon ? `${folder.icon} ` : ''}${folder.title}`.trim(),
            subtitle: `Папка от таб „${tab.title}“ • ${folder.moduleIds.length} модула`,
            originalParentId: tab.id,
            originalIndex: folderIdx,
            payload: folder,
            deletedAt,
          }),
        );
      }
    });
  });

  // 3. Deleted workspace presets
  (prev.presets ?? []).forEach((preset, presetIdx) => {
    if (!nextPresetIds.has(preset.id)) {
      trashed.push(
        createRecycleBinEntry({
          category: 'workspace_preset',
          title: preset.name,
          subtitle: `Профил на интерфейса • ${preset.tabs.length} таба`,
          originalIndex: presetIdx,
          payload: preset,
          deletedAt,
        }),
      );
    }
  });

  return trashed;
}

export function extractDeletedBrainRuleTrashEntries(
  prevRules: LocalBrainRule[] | undefined,
  nextRules: LocalBrainRule[],
  deletedAt = new Date().toISOString(),
): RecycleBinEntry[] {
  const prev = prevRules ?? [];
  const nextIds = new Set(nextRules.map((r) => r.id));
  const trashed: RecycleBinEntry[] = [];

  prev.forEach((rule, idx) => {
    if (!nextIds.has(rule.id)) {
      const scope = rule.domain ?? rule.category;
      trashed.push(
        createRecycleBinEntry({
          category: 'brain_rule',
          title: rule.text.slice(0, 120) || 'AI правило',
          subtitle: `AI правило (${scope})${rule.verified ? ' • Потвърдено' : ''}`,
          originalIndex: idx,
          payload: rule,
          deletedAt,
        }),
      );
    }
  });

  return trashed;
}

export function extractDeletedCodexRuleTrashEntries(
  prevRules: PersonalCodexRule[] | undefined,
  nextRules: PersonalCodexRule[],
  deletedAt = new Date().toISOString(),
): RecycleBinEntry[] {
  const prev = prevRules ?? [];
  const nextIds = new Set(nextRules.map((r) => r.id));
  const trashed: RecycleBinEntry[] = [];

  prev.forEach((rule, idx) => {
    if (!nextIds.has(rule.id)) {
      trashed.push(
        createRecycleBinEntry({
          category: 'codex_rule',
          title: rule.rule.slice(0, 120) || 'Правило от Кодекса',
          subtitle: `Личен кодекс (${rule.category})`,
          originalIndex: idx,
          payload: rule,
          deletedAt,
        }),
      );
    }
  });

  return trashed;
}

export function createDecisionLogTrashEntry(
  entry: DecisionLogEntry,
  originalIndex?: number,
): RecycleBinEntry {
  return createRecycleBinEntry({
    category: 'decision_log',
    title: entry.decision.slice(0, 120) || 'Решение без описание',
    subtitle: `${entry.date} • ${entry.category}`,
    originalIndex,
    payload: entry,
  });
}

export function createCoachProtocolTrashEntry(
  protocol: SavedCoachProtocol,
  originalIndex?: number,
): RecycleBinEntry {
  return createRecycleBinEntry({
    category: 'coach_protocol',
    title: protocol.question.slice(0, 120) || 'Запазен протокол',
    subtitle: `${protocol.mode} • ${protocol.date.slice(0, 10)}`,
    originalIndex,
    payload: protocol,
  });
}

export function createPersonalWinTrashEntry(
  win: PersonalWinEntry,
  originalIndex?: number,
): RecycleBinEntry {
  const payload: OtherRecordPayload = { kind: 'personal_win', data: win };
  return createRecycleBinEntry({
    category: 'other_record',
    title: win.text.slice(0, 120) || 'Лична победа',
    subtitle: `Лична победа • ${win.date}`,
    originalIndex,
    payload,
  });
}

export function createDailyBiometricLogTrashEntry(
  log: DailyBiometricLog,
  originalIndex?: number,
): RecycleBinEntry {
  const payload: OtherRecordPayload = { kind: 'daily_biometric_log', data: log };
  const extras: string[] = [];
  if (typeof log.sleepHours === 'number') extras.push(`сън ${log.sleepHours}ч`);
  if (typeof log.steps === 'number') extras.push(`${log.steps} крачки`);
  if (typeof log.proteinGrams === 'number') extras.push(`${log.proteinGrams}г протеин`);
  return createRecycleBinEntry({
    category: 'other_record',
    title: `Дневен запис ${log.date}`,
    subtitle: extras.length > 0 ? `Дневен чек-ин • ${extras.join(' • ')}` : 'Дневен чек-ин',
    originalIndex,
    payload,
  });
}

export function createLegacyDayLogTrashEntry(
  log: DayLog,
  originalIndex?: number,
): RecycleBinEntry {
  const payload: OtherRecordPayload = { kind: 'legacy_day_log', data: log };
  return createRecycleBinEntry({
    category: 'other_record',
    title: `Тренировъчен лог ${log.date}`,
    subtitle: `${log.muscles.length} мускулни групи`,
    originalIndex,
    payload,
  });
}

function insertAtIndex<T>(arr: T[], item: T, index?: number): T[] {
  const copy = [...arr];
  if (typeof index === 'number' && index >= 0 && index <= copy.length) {
    copy.splice(index, 0, item);
  } else {
    copy.push(item);
  }
  return copy;
}

function restoreWorkspaceTabIntoLayout(
  layout: WorkspaceLayoutConfig,
  restoredTab: WorkspaceTab,
  originalIndex?: number,
): WorkspaceLayoutConfig {
  const clonedTab = safeClone(restoredTab);
  const existingTabIndex = layout.tabs.findIndex((t) => t.id === clonedTab.id);

  // Collect all module IDs currently placed in existing visible tabs so we don't duplicate
  const alreadyPlacedModules = new Set<string>(
    layout.tabs
      .filter((t) => t.id !== clonedTab.id)
      .flatMap((t) => t.folders.flatMap((f) => f.moduleIds)),
  );

  // If a module from the restored tab is currently in hiddenModuleIds, restore it to this tab
  const hiddenSet = new Set(layout.hiddenModuleIds);
  const sanitizedFolders: WorkspaceFolder[] = clonedTab.folders.map((folder) => {
    const keptModules = folder.moduleIds.filter((modId) => {
      if (hiddenSet.has(modId)) {
        hiddenSet.delete(modId);
        return true;
      }
      return !alreadyPlacedModules.has(modId);
    });
    return {
      ...folder,
      moduleIds: keptModules,
    };
  });

  const finalTab: WorkspaceTab = {
    ...clonedTab,
    hidden: false,
    folders:
      sanitizedFolders.length > 0
        ? sanitizedFolders
        : [
            {
              id: `${clonedTab.id}-folder-restored`,
              title: 'Възстановена папка',
              icon: '📁',
              columns: 1,
              moduleIds: [],
            },
          ],
  };

  let nextTabs: WorkspaceTab[];
  if (existingTabIndex >= 0) {
    nextTabs = layout.tabs.map((t, idx) => (idx === existingTabIndex ? finalTab : t));
  } else {
    nextTabs = insertAtIndex(layout.tabs, finalTab, originalIndex);
  }

  return (
    sanitizeWorkspaceLayout({
      ...layout,
      tabs: nextTabs,
      hiddenModuleIds: Array.from(hiddenSet),
    }) ?? createDefaultWorkspaceLayout()
  );
}

function restoreWorkspaceFolderIntoLayout(
  layout: WorkspaceLayoutConfig,
  restoredFolder: WorkspaceFolder,
  originalParentId?: string,
  originalIndex?: number,
): WorkspaceLayoutConfig {
  const clonedFolder = safeClone(restoredFolder);
  const targetTabIndex = originalParentId
    ? layout.tabs.findIndex((t) => t.id === originalParentId)
    : -1;
  const resolvedTabIdx = targetTabIndex >= 0 ? targetTabIndex : 0;

  if (layout.tabs.length === 0) {
    return layout;
  }

  const alreadyPlacedModules = new Set<string>(
    layout.tabs.flatMap((t) =>
      t.folders
        .filter((f) => f.id !== clonedFolder.id)
        .flatMap((f) => f.moduleIds),
    ),
  );
  const hiddenSet = new Set(layout.hiddenModuleIds);

  const restoredModuleIds = clonedFolder.moduleIds.filter((modId) => {
    if (hiddenSet.has(modId)) {
      hiddenSet.delete(modId);
      return true;
    }
    return !alreadyPlacedModules.has(modId);
  });

  const finalFolder: WorkspaceFolder = {
    ...clonedFolder,
    moduleIds: restoredModuleIds,
  };

  const nextTabs = layout.tabs.map((tab, idx) => {
    if (idx !== resolvedTabIdx) return tab;
    const withoutSameId = tab.folders.filter((f) => f.id !== finalFolder.id);
    return {
      ...tab,
      folders: insertAtIndex(withoutSameId, finalFolder, originalIndex),
    };
  });

  return (
    sanitizeWorkspaceLayout({
      ...layout,
      tabs: nextTabs,
      hiddenModuleIds: Array.from(hiddenSet),
    }) ?? createDefaultWorkspaceLayout()
  );
}

export interface RestoreLightEntryResult {
  ok: boolean;
  nextState: DiaryState;
  restoredTitle?: string;
  restoredCategory?: RecycleBinCategory;
  restoredTabId?: string;
  error?: string;
}

/**
 * Restores a single lightweight RecycleBinEntry from state.recycleBin back into its
 * original location in DiaryState and removes it from the bin.
 */
export function restoreLightRecycleBinEntry(
  state: DiaryState,
  trashId: string,
): RestoreLightEntryResult {
  const bin = resolveRecycleBinConfig(state.recycleBin);
  const target = bin.entries.find((e) => e.trashId === trashId);
  if (!target) {
    return {
      ok: false,
      nextState: state,
      error: 'Елементът вече не съществува в кошчето.',
    };
  }

  const nextBin = removeRecycleBinEntry(bin, trashId);

  switch (target.category) {
    case 'workspace_tab': {
      const tab = target.payload as WorkspaceTab;
      if (!tab || typeof tab !== 'object' || !tab.id) {
        return { ok: false, nextState: state, error: 'Повредени данни за таба.' };
      }
      const currentLayout = resolveWorkspaceLayout(state.workspaceLayout);
      const nextLayout = restoreWorkspaceTabIntoLayout(
        currentLayout,
        tab,
        target.originalIndex,
      );
      return {
        ok: true,
        nextState: {
          ...state,
          workspaceLayout: nextLayout,
          recycleBin: nextBin,
        },
        restoredTitle: target.title,
        restoredCategory: target.category,
        restoredTabId: tab.id,
      };
    }

    case 'workspace_folder': {
      const folder = target.payload as WorkspaceFolder;
      if (!folder || typeof folder !== 'object' || !folder.id) {
        return { ok: false, nextState: state, error: 'Повредени данни за папката.' };
      }
      const currentLayout = resolveWorkspaceLayout(state.workspaceLayout);
      const nextLayout = restoreWorkspaceFolderIntoLayout(
        currentLayout,
        folder,
        target.originalParentId,
        target.originalIndex,
      );
      const parentExists = currentLayout.tabs.some((t) => t.id === target.originalParentId);
      return {
        ok: true,
        nextState: {
          ...state,
          workspaceLayout: nextLayout,
          recycleBin: nextBin,
        },
        restoredTitle: target.title,
        restoredCategory: target.category,
        restoredTabId: parentExists
          ? target.originalParentId
          : nextLayout.tabs[0]?.id,
      };
    }

    case 'workspace_preset': {
      const preset = target.payload as WorkspaceLayoutPreset;
      if (!preset || typeof preset !== 'object' || !preset.id) {
        return { ok: false, nextState: state, error: 'Повредени данни за профила.' };
      }
      const currentLayout = resolveWorkspaceLayout(state.workspaceLayout);
      const existingPresets = (currentLayout.presets ?? []).filter(
        (p) => p.id !== preset.id,
      );
      const nextPresets = insertAtIndex(
        existingPresets,
        safeClone(preset),
        target.originalIndex,
      );
      const nextLayout =
        sanitizeWorkspaceLayout({
          ...currentLayout,
          presets: nextPresets,
        }) ?? currentLayout;
      return {
        ok: true,
        nextState: {
          ...state,
          workspaceLayout: nextLayout,
          recycleBin: nextBin,
        },
        restoredTitle: target.title,
        restoredCategory: target.category,
      };
    }

    case 'brain_rule': {
      const rule = target.payload as LocalBrainRule;
      if (!rule || typeof rule !== 'object' || !rule.id) {
        return { ok: false, nextState: state, error: 'Повредени данни за AI правилото.' };
      }
      const existing = (state.localBrainRules ?? []).filter((r) => r.id !== rule.id);
      const nextRules = insertAtIndex(existing, safeClone(rule), target.originalIndex);
      return {
        ok: true,
        nextState: {
          ...state,
          localBrainRules: nextRules,
          recycleBin: nextBin,
        },
        restoredTitle: target.title,
        restoredCategory: target.category,
      };
    }

    case 'codex_rule': {
      const rule = target.payload as PersonalCodexRule;
      if (!rule || typeof rule !== 'object' || !rule.id) {
        return { ok: false, nextState: state, error: 'Повредени данни за правилото от Кодекса.' };
      }
      const existing = (state.personalCodex ?? []).filter((r) => r.id !== rule.id);
      const nextCodex = insertAtIndex(existing, safeClone(rule), target.originalIndex);
      return {
        ok: true,
        nextState: {
          ...state,
          personalCodex: nextCodex,
          recycleBin: nextBin,
        },
        restoredTitle: target.title,
        restoredCategory: target.category,
      };
    }

    case 'decision_log': {
      const entry = target.payload as DecisionLogEntry;
      if (!entry || typeof entry !== 'object' || !entry.id) {
        return { ok: false, nextState: state, error: 'Повредени данни за решението.' };
      }
      const existing = (state.decisionLogs ?? []).filter((d) => d.id !== entry.id);
      const nextLogs = [safeClone(entry), ...existing].sort((a, b) =>
        b.date.localeCompare(a.date),
      );
      return {
        ok: true,
        nextState: {
          ...state,
          decisionLogs: nextLogs,
          recycleBin: nextBin,
        },
        restoredTitle: target.title,
        restoredCategory: target.category,
      };
    }

    case 'coach_protocol': {
      const protocol = target.payload as SavedCoachProtocol;
      if (!protocol || typeof protocol !== 'object' || !protocol.id) {
        return { ok: false, nextState: state, error: 'Повредени данни за протокола.' };
      }
      const existing = (state.savedCoachProtocols ?? []).filter(
        (p) => p.id !== protocol.id,
      );
      const nextProtocols = [safeClone(protocol), ...existing].sort((a, b) =>
        b.date.localeCompare(a.date),
      );
      return {
        ok: true,
        nextState: {
          ...state,
          savedCoachProtocols: nextProtocols,
          recycleBin: nextBin,
        },
        restoredTitle: target.title,
        restoredCategory: target.category,
      };
    }

    case 'experiment': {
      // Reserved for N=1 experiments; if stored as a coach protocol payload, restore safely
      const raw = target.payload as Record<string, unknown> | null;
      if (raw && typeof raw === 'object' && typeof raw.id === 'string' && 'question' in raw && 'answer' in raw) {
        const existing = (state.savedCoachProtocols ?? []).filter((p) => p.id !== raw.id);
        return {
          ok: true,
          nextState: {
            ...state,
            savedCoachProtocols: [safeClone(raw as unknown as SavedCoachProtocol), ...existing],
            recycleBin: nextBin,
          },
          restoredTitle: target.title,
          restoredCategory: target.category,
        };
      }
      return {
        ok: true,
        nextState: {
          ...state,
          recycleBin: nextBin,
        },
        restoredTitle: target.title,
        restoredCategory: target.category,
      };
    }

    case 'other_record': {
      const payload = target.payload as OtherRecordPayload | null;
      if (!payload || typeof payload !== 'object' || !('kind' in payload)) {
        return {
          ok: false,
          nextState: state,
          error: 'Непознат формат на записа за възстановяване.',
        };
      }

      if (payload.kind === 'personal_win') {
        const win = payload.data;
        const existing = (state.personalWins ?? []).filter((w) => w.id !== win.id);
        const nextWins = [safeClone(win), ...existing].sort((a, b) =>
          b.date.localeCompare(a.date),
        );
        return {
          ok: true,
          nextState: {
            ...state,
            personalWins: nextWins,
            recycleBin: nextBin,
          },
          restoredTitle: target.title,
          restoredCategory: target.category,
        };
      }

      if (payload.kind === 'daily_biometric_log') {
        const daily = payload.data;
        const existing = (state.dailyLogs ?? []).filter((d) => d.date !== daily.date);
        const nextDailyLogs = [...existing, safeClone(daily)].sort((a, b) =>
          a.date.localeCompare(b.date),
        );
        return {
          ok: true,
          nextState: {
            ...state,
            dailyLogs: nextDailyLogs,
            recycleBin: nextBin,
          },
          restoredTitle: target.title,
          restoredCategory: target.category,
        };
      }

      if (payload.kind === 'legacy_day_log') {
        const dayLog = payload.data;
        const nextLogs: Record<string, DayLog> = {
          ...state.logs,
          [dayLog.date]: safeClone(dayLog),
        };
        return {
          ok: true,
          nextState: {
            ...state,
            logs: nextLogs,
            recycleBin: nextBin,
          },
          restoredTitle: target.title,
          restoredCategory: target.category,
        };
      }

      return {
        ok: false,
        nextState: state,
        error: 'Неподдържан тип запис за възстановяване.',
      };
    }

    default:
      return {
        ok: false,
        nextState: state,
        error: 'Неподдържана категория за възстановяване.',
      };
  }
}
