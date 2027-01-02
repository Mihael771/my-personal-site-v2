import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  DailyBiometricLog,
  DayLog,
  DecisionLogEntry,
  DiaryState,
  LocalBrainRule,
  MediaGalleryItem,
  PersonalCodexRule,
  PersonalWinEntry,
  SavedCoachProtocol,
  WebKnowledgeItem,
  WorkspaceLayoutPreset,
} from '../types/fitness';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';
import {
  clearTrashVaultForTests,
  clearWebKnowledgeForTests,
  emptyTrashVault,
  getAllTrashVaultEntries,
  getAllWebKnowledge,
  getImageFromVault,
  moveImageToTrashVault,
  moveWebKnowledgeToTrashVault,
  purgeExpiredTrashVaultEntries,
  restoreTrashVaultEntry,
  saveImageToVault,
  saveWebKnowledgeItems,
} from './imageVault';
import {
  appendRecycleBinEntries,
  createCoachProtocolTrashEntry,
  createDailyBiometricLogTrashEntry,
  createDecisionLogTrashEntry,
  createLegacyDayLogTrashEntry,
  createPersonalWinTrashEntry,
  createRecycleBinEntry,
  extractDeletedBrainRuleTrashEntries,
  extractDeletedCodexRuleTrashEntries,
  extractDeletedWorkspaceTrashEntries,
  purgeExpiredLightRecycleBinEntries,
  restoreLightRecycleBinEntry,
  sanitizeRecycleBinConfig,
} from './recycleBinEngine';
import {
  DEFAULT_BRAIN_RETENTION_SETTINGS,
  executeBrainPrune,
} from './storageDiagnostics';
import {
  createDefaultWorkspaceLayout,
  deleteWorkspaceFolder,
  deleteWorkspacePreset,
  deleteWorkspaceTab,
} from './workspaceLayoutEngine';

test('parseDiaryPayload remains 100% backward compatible with old database.json without recycleBin', () => {
  const legacyState = createInitialDiaryState();
  const parsed = parseDiaryPayload(JSON.stringify(legacyState));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.state?.recycleBin, undefined);
});

test('parseDiaryPayload preserves and sanitizes recycleBin config round-trip', () => {
  const base = createInitialDiaryState();
  const entry = createRecycleBinEntry({
    category: 'decision_log',
    title: 'Смяна на тренировъчен сплит',
    subtitle: '2026-04-01 • training',
    payload: {
      id: 'dec-1',
      date: '2026-04-01',
      category: 'training',
      decision: 'Upper/Lower 4x',
      expectedOutcome: '+2кг за 3 месеца',
      mentalState: 'calm_logic',
      reviewDays: 30,
      reviewDate: '2026-05-01',
    } satisfies DecisionLogEntry,
  });

  const withBin: DiaryState = {
    ...base,
    recycleBin: {
      retentionDays: 90,
      entries: [entry],
    },
  };

  const parsed = parseDiaryPayload(JSON.stringify(withBin));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.state?.recycleBin?.retentionDays, 90);
  assert.equal(parsed.state?.recycleBin?.entries.length, 1);
  assert.equal(parsed.state?.recycleBin?.entries[0].title, 'Смяна на тренировъчен сплит');
});

test('sanitizeRecycleBinConfig falls back to 30 days on invalid retentionDays', () => {
  const cleaned = sanitizeRecycleBinConfig({
    retentionDays: 999,
    entries: [],
  });
  assert.ok(cleaned);
  assert.equal(cleaned.retentionDays, 30);
});

test('workspace deleted tab, folder, and preset are captured and restored cleanly', () => {
  const initialLayout = createDefaultWorkspaceLayout();
  const preset: WorkspaceLayoutPreset = {
    id: 'preset-focus',
    name: 'Фокус режим',
    savedAt: '2026-04-01T10:00:00.000Z',
    tabs: initialLayout.tabs,
    hiddenModuleIds: [],
  };
  const layoutWithPreset = { ...initialLayout, presets: [preset] };

  // 1. Delete a folder
  const firstTab = layoutWithPreset.tabs[0];
  const folderToDelete = firstTab.folders[0];
  const afterFolderDelete = deleteWorkspaceFolder(
    layoutWithPreset,
    firstTab.id,
    folderToDelete.id,
  );
  const folderTrash = extractDeletedWorkspaceTrashEntries(
    layoutWithPreset,
    afterFolderDelete,
  );
  assert.equal(folderTrash.length, 1);
  assert.equal(folderTrash[0].category, 'workspace_folder');
  assert.equal(folderTrash[0].originalParentId, firstTab.id);

  const stateAfterFolderDel: DiaryState = {
    ...createInitialDiaryState(),
    workspaceLayout: afterFolderDelete,
    recycleBin: appendRecycleBinEntries(undefined, folderTrash),
  };
  const folderRestored = restoreLightRecycleBinEntry(
    stateAfterFolderDel,
    folderTrash[0].trashId,
  );
  assert.equal(folderRestored.ok, true);
  assert.ok(
    folderRestored.nextState.workspaceLayout?.tabs[0].folders.some(
      (f) => f.id === folderToDelete.id,
    ),
  );
  assert.equal(folderRestored.nextState.recycleBin?.entries.length, 0);

  // 2. Delete a tab
  const tabToDelete = layoutWithPreset.tabs[layoutWithPreset.tabs.length - 1];
  const afterTabDelete = deleteWorkspaceTab(layoutWithPreset, tabToDelete.id);
  const tabTrash = extractDeletedWorkspaceTrashEntries(
    layoutWithPreset,
    afterTabDelete,
  );
  assert.equal(tabTrash.length, 1);
  assert.equal(tabTrash[0].category, 'workspace_tab');

  const stateAfterTabDel: DiaryState = {
    ...createInitialDiaryState(),
    workspaceLayout: afterTabDelete,
    recycleBin: appendRecycleBinEntries(undefined, tabTrash),
  };
  const tabRestored = restoreLightRecycleBinEntry(
    stateAfterTabDel,
    tabTrash[0].trashId,
  );
  assert.equal(tabRestored.ok, true);
  assert.ok(
    tabRestored.nextState.workspaceLayout?.tabs.some((t) => t.id === tabToDelete.id),
  );

  // 3. Delete a preset
  const afterPresetDelete = deleteWorkspacePreset(layoutWithPreset, preset.id);
  const presetTrash = extractDeletedWorkspaceTrashEntries(
    layoutWithPreset,
    afterPresetDelete,
  );
  assert.equal(presetTrash.length, 1);
  assert.equal(presetTrash[0].category, 'workspace_preset');

  const stateAfterPresetDel: DiaryState = {
    ...createInitialDiaryState(),
    workspaceLayout: afterPresetDelete,
    recycleBin: appendRecycleBinEntries(undefined, presetTrash),
  };
  const presetRestored = restoreLightRecycleBinEntry(
    stateAfterPresetDel,
    presetTrash[0].trashId,
  );
  assert.equal(presetRestored.ok, true);
  assert.ok(
    presetRestored.nextState.workspaceLayout?.presets?.some((p) => p.id === preset.id),
  );
});

test('lightweight records (brain_rule, codex_rule, decision_log, coach_protocol, wins, daily/day logs) restore accurately', () => {
  const brainRule: LocalBrainRule = {
    id: 'rule-1',
    text: 'Намали сериите с 20% при сън под 6ч.',
    keywords: ['сън', 'обем'],
    category: 'training',
    domain: 'sport',
    weight: 10,
    hits: 2,
    verified: true,
    updatedAt: '2026-04-01T10:00:00.000Z',
    source: 'manual',
  };
  const codexRule: PersonalCodexRule = {
    id: 'codex-1',
    category: 'sleep_mindset',
    rule: 'Без кофеин след 14:00 за дълбок сън.',
    active: true,
  };
  const decision: DecisionLogEntry = {
    id: 'dec-1',
    date: '2026-04-02',
    category: 'training',
    decision: 'Добавяне на магнезий 400mg вечер',
    expectedOutcome: '+5 sleep score',
    mentalState: 'calm_logic',
    reviewDays: 14,
    reviewDate: '2026-04-16',
  };
  const protocol: SavedCoachProtocol = {
    id: 'proto-1',
    date: '2026-04-02',
    mode: 'training',
    question: 'Как да направя делоуд седмица?',
    answer: '50% обем за 7 дни при запазена интензивност.',
  };
  const win: PersonalWinEntry = {
    id: 'win-1',
    date: '2026-04-03',
    category: 'discipline',
    text: '100кг лежанка',
  };
  const dailyLog: DailyBiometricLog = {
    date: '2026-04-03',
    sleepHours: 7.8,
    steps: 10500,
    proteinGrams: 165,
    completedHabits: ['Вода'],
  };
  const legacyLog: DayLog = {
    date: '2026-04-03',
    muscles: ['chest', 'triceps'],
    sleepHours: 7.8,
  };

  const entries = [
    ...extractDeletedBrainRuleTrashEntries([brainRule], []),
    ...extractDeletedCodexRuleTrashEntries([codexRule], []),
    createDecisionLogTrashEntry(decision),
    createCoachProtocolTrashEntry(protocol),
    createPersonalWinTrashEntry(win),
    createDailyBiometricLogTrashEntry(dailyLog),
    createLegacyDayLogTrashEntry(legacyLog),
  ];

  let state: DiaryState = {
    ...createInitialDiaryState(),
    recycleBin: appendRecycleBinEntries(undefined, entries),
  };

  for (const entry of entries) {
    const res = restoreLightRecycleBinEntry(state, entry.trashId);
    assert.equal(res.ok, true);
    state = res.nextState;
  }

  assert.equal(state.recycleBin?.entries.length, 0);
  assert.equal(state.localBrainRules?.[0].id, 'rule-1');
  assert.equal(state.personalCodex?.[0].id, 'codex-1');
  assert.equal(state.decisionLogs?.[0].id, 'dec-1');
  assert.equal(state.savedCoachProtocols?.[0].id, 'proto-1');
  assert.equal(state.personalWins?.[0].id, 'win-1');
  assert.equal(state.dailyLogs?.[0].proteinGrams, 165);
  assert.deepEqual(state.logs['2026-04-03']?.muscles, ['chest', 'triceps']);
});

test('retention expiry purges old light entries and respects 0 = never auto-purge', () => {
  const nowMs = Date.parse('2026-05-01T12:00:00.000Z');
  const oldEntry = createRecycleBinEntry({
    category: 'decision_log',
    title: 'Старо решение',
    deletedAt: '2026-03-20T12:00:00.000Z', // 42 days old
    payload: { id: 'old' },
  });
  const freshEntry = createRecycleBinEntry({
    category: 'decision_log',
    title: 'Ново решение',
    deletedAt: '2026-04-28T12:00:00.000Z', // 3 days old
    payload: { id: 'fresh' },
  });

  // retentionDays = 30 -> purges 42-day entry, keeps 3-day entry
  const purged30 = purgeExpiredLightRecycleBinEntries(
    { retentionDays: 30, entries: [oldEntry, freshEntry] },
    nowMs,
  );
  assert.equal(purged30.purgedCount, 1);
  assert.equal(purged30.nextConfig.entries.length, 1);
  assert.equal(purged30.nextConfig.entries[0].trashId, freshEntry.trashId);

  // retentionDays = 0 -> never purges
  const purged0 = purgeExpiredLightRecycleBinEntries(
    { retentionDays: 0, entries: [oldEntry, freshEntry] },
    nowMs,
  );
  assert.equal(purged0.purgedCount, 0);
  assert.equal(purged0.nextConfig.entries.length, 2);
});

test('IndexedDB trashVault moves & restores gallery images and webKnowledge without touching database.json', async () => {
  await clearTrashVaultForTests();
  await clearWebKnowledgeForTests();

  // 1. Image move -> trashVault -> restore
  const savedImg = await saveImageToVault({
    id: 'img-test-1',
    base64: 'AAAA',
    mimeType: 'image/jpeg',
    width: 640,
    height: 480,
    sizeKb: 12,
    label: 'Прогрес форма',
  });
  const galleryItem: MediaGalleryItem = {
    id: 'gal-1',
    date: '2026-04-10',
    tag: 'Форма / Спорт',
    note: 'Сутрешна форма',
    imageId: savedImg.id,
  };

  const imgTrash = await moveImageToTrashVault(galleryItem, 'manual');
  assert.equal(await getImageFromVault(savedImg.id), null);
  const allAfterImgTrash = await getAllTrashVaultEntries();
  assert.equal(allAfterImgTrash.length, 1);
  assert.equal(allAfterImgTrash[0].kind, 'media_image');

  const restoredImg = await restoreTrashVaultEntry(imgTrash.trashId);
  assert.ok(restoredImg && restoredImg.kind === 'media_image');
  assert.equal(restoredImg.restoredImage, true);
  assert.equal(restoredImg.galleryItem.id, 'gal-1');
  const backInVault = await getImageFromVault(savedImg.id);
  assert.ok(backInVault);
  assert.equal(backInVault.base64, 'AAAA');

  // 2. WebKnowledge move -> trashVault -> restore
  const study: WebKnowledgeItem = {
    id: 'study-1',
    domain: 'sport',
    topic: 'hypertrophy',
    sourceName: 'OpenAlex',
    url: 'https://example.org/study-1',
    title: 'Protein timing and muscle hypertrophy',
    summary: 'Daily total protein drives hypertrophy.',
    keywords: ['protein', 'hypertrophy'],
    learnedAt: '2026-02-01T10:00:00.000Z',
    lastUsedAt: '2026-02-01T10:00:00.000Z',
    usedCount: 0,
  };
  await saveWebKnowledgeItems([study]);
  const [studyTrash] = await moveWebKnowledgeToTrashVault([study], 'manual');
  assert.equal((await getAllWebKnowledge()).length, 0);

  const restoredStudy = await restoreTrashVaultEntry(studyTrash.trashId);
  assert.ok(restoredStudy && restoredStudy.kind === 'web_knowledge');
  assert.equal(restoredStudy.webItem.id, 'study-1');
  assert.equal((await getAllWebKnowledge()).length, 1);

  // 3. 30-day executeBrainPrune moves unused items into trashVault instead of permanently deleting them
  await clearTrashVaultForTests();
  await clearWebKnowledgeForTests();
  const oldStudies: WebKnowledgeItem[] = Array.from({ length: 24 }, (_, i) => ({
    id: `prune-study-${i}`,
    domain: 'health',
    topic: 'sleep',
    sourceName: 'EuropePMC',
    url: `https://example.org/prune-study-${i}`,
    title: `Unused Study ${i}`,
    summary: 'Old unused topic summary.',
    keywords: ['sleep'],
    learnedAt: '2025-12-01T10:00:00.000Z',
    lastUsedAt: '2025-12-01T10:00:00.000Z',
    usedCount: 0,
  }));
  await saveWebKnowledgeItems(oldStudies);
  const pruneRes = await executeBrainPrune(
    oldStudies,
    { ...DEFAULT_BRAIN_RETENTION_SETTINGS, minPrunePercent: 10, unusedThresholdDays: 30 },
    Date.parse('2026-04-15T12:00:00.000Z'),
  );
  assert.ok(pruneRes.removedCount >= 3);
  const trashedFromPrune = await getAllTrashVaultEntries();
  assert.equal(trashedFromPrune.length, pruneRes.removedCount);
  assert.equal(trashedFromPrune[0].source, 'auto_prune');

  // 4. Retention purge & emptyTrashVault
  const futureNowMs = Date.now() + 45 * 24 * 60 * 60 * 1000;
  assert.equal(await purgeExpiredTrashVaultEntries(0, futureNowMs), 0);
  const purgedVault = await purgeExpiredTrashVaultEntries(30, futureNowMs);
  assert.equal(purgedVault, pruneRes.removedCount);
  assert.equal((await getAllTrashVaultEntries()).length, 0);

  // Empty check
  await moveWebKnowledgeToTrashVault([study], 'manual');
  const emptied = await emptyTrashVault();
  assert.equal(emptied, 1);
  assert.equal((await getAllTrashVaultEntries()).length, 0);
});
