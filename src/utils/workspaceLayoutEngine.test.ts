import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_WORKSPACE_MODULE_IDS,
  WORKSPACE_MODULE_CATALOG,
  addWorkspaceFolder,
  addWorkspaceTab,
  applyBuiltInWorkspacePreset,
  applyFeatureTogglesToWorkspaceLayout,
  applyWorkspacePreset,
  createDefaultWorkspaceLayout,
  deleteWorkspaceFolder,
  deleteWorkspaceTab,
  deleteWorkspacePreset,
  findModuleLocation,
  getActiveWorkspaceTab,
  getEffectiveModuleSize,
  getEffectiveModuleTitle,
  getVisibleWorkspaceTabs,
  getWorkspaceStats,
  hideModule,
  isBackgroundProcessAllowed,
  isModuleActiveInLayout,
  isModuleHidden,
  moveFolderToTab,
  moveModule,
  moveModuleToTab,
  reorderModuleInFolder,
  reorderWorkspaceFolders,
  reorderWorkspaceTabs,
  resetWorkspaceLayoutToDefault,
  resolveWorkspaceLayout,
  resolveWorkspaceModuleId,
  sanitizeWorkspaceLayout,
  saveWorkspacePreset,
  searchWorkspaceModules,
  setDefaultWorkspaceTab,
  setModuleCustomTitle,
  setModuleSize,
  setSidebarVisibleByDefault,
  setUiDensity,
  showModuleInBestFolder,
  toggleWorkspaceTabHidden,
  updateWorkspaceFolder,
  updateWorkspaceTab,
} from './workspaceLayoutEngine.ts';
import { parseDiaryPayload } from './fitnessMath.ts';
import type { SiteUiModeConfig } from '../types/fitness.ts';

test('default workspace layout has strictly fitness/health/Vitals/tools modules and ZERO dating/love/sexology modules', () => {
  const layout = createDefaultWorkspaceLayout();
  assert.equal(layout.version, 1);
  assert.equal(layout.tabs.length, 4);
  assert.equal(layout.hiddenModuleIds.length, 0);

  const forbiddenPattern =
    /dating|male-health|pre-date|prostate|arousal|date-blueprint|mobile-notes|lover|sexology/i;

  for (const mod of WORKSPACE_MODULE_CATALOG) {
    assert.equal(
      forbiddenPattern.test(mod.id),
      false,
      `Forbidden module ID found: ${mod.id}`,
    );
    assert.equal(
      forbiddenPattern.test(mod.defaultTitle),
      false,
      `Forbidden module title found: ${mod.defaultTitle}`,
    );
  }

  // Every catalog module appears exactly once across default folders
  const placed = layout.tabs.flatMap((t) => t.folders.flatMap((f) => f.moduleIds));
  assert.equal(placed.length, ALL_WORKSPACE_MODULE_IDS.length);
  assert.equal(new Set(placed).size, ALL_WORKSPACE_MODULE_IDS.length);
});

test('sanitizeWorkspaceLayout strips unknown/forbidden module IDs, deduplicates, and preserves valid config', () => {
  const raw = {
    version: 1,
    defaultTabId: 'custom-1',
    uiDensity: 'compact',
    sidebarVisibleByDefault: false,
    tabs: [
      {
        id: 'custom-1',
        title: 'Моят таб',
        icon: 'heart',
        folders: [
          {
            id: 'f1',
            title: 'Основни',
            columns: 2,
            collapsedByDefault: true,
            moduleIds: [
              'checkin-daily-form',
              'checkin-daily-form', // duplicate
              'dating-profiles', // forbidden/unknown
              'male-health-overview', // forbidden/unknown
              'vitals-illness-triage',
            ],
          },
        ],
      },
    ],
    hiddenModuleIds: ['vitals-illness-triage', 'non-existent-id'],
    customTitles: {
      'checkin-daily-form': 'Сутрешен чекин',
      'dating-profiles': 'Should Be Dropped',
    },
    moduleSizes: {
      'checkin-daily-form': 'half',
      'non-existent-id': 'full',
    },
  };

  const sanitized = sanitizeWorkspaceLayout(raw);
  assert.ok(sanitized);
  assert.equal(sanitized.uiDensity, 'compact');
  assert.equal(sanitized.sidebarVisibleByDefault, false);
  // vitals-illness-triage was explicitly in hiddenModuleIds so it must NOT stay in folder
  assert.deepEqual(sanitized.tabs[0].folders[0].moduleIds, ['checkin-daily-form']);
  assert.equal(sanitized.tabs[0].folders[0].columns, 2);
  assert.equal(sanitized.tabs[0].folders[0].collapsedByDefault, true);
  assert.ok(sanitized.hiddenModuleIds.includes('vitals-illness-triage'));
  assert.equal(sanitized.hiddenModuleIds.includes('non-existent-id'), false);
  assert.equal(sanitized.hiddenModuleIds.includes('dating-profiles'), false);
  assert.deepEqual(sanitized.customTitles, {
    'checkin-daily-form': 'Сутрешен чекин',
  });
  assert.deepEqual(sanitized.moduleSizes, { 'checkin-daily-form': 'half' });
});

test('resolveWorkspaceLayout gives manual workspaceLayout highest priority and migrates legacy siteUiMode when workspaceLayout is absent', () => {
  const legacySiteUiMode: SiteUiModeConfig = {
    preset: 'fitness_no_ai',
    featureToggles: {
      aiGeneralFitnessCoach: false,
      aiSelfLearningBrain: false,
      aiGeminiApiEngine: false,
    },
  };

  // 1) Legacy database.json without workspaceLayout -> migrates disabled toggles into hiddenModuleIds
  const migrated = resolveWorkspaceLayout(undefined, legacySiteUiMode);
  assert.equal(isModuleHidden(migrated, 'live-ai-coach'), true);
  assert.equal(isModuleHidden(migrated, 'local-self-learning-brain'), true);
  assert.equal(isModuleHidden(migrated, 'ai-quota-tracker'), true);
  assert.equal(isModuleHidden(migrated, 'checkin-daily-form'), false);

  // 2) Explicit workspaceLayout ALWAYS wins over legacy siteUiMode
  const manual = createDefaultWorkspaceLayout();
  const resolved = resolveWorkspaceLayout(manual, legacySiteUiMode);
  assert.equal(isModuleHidden(resolved, 'live-ai-coach'), false);
  assert.equal(isModuleActiveInLayout(resolved, 'live-ai-coach'), true);
});

test('hiding a module or tab disables its background processes and removes it from active layout', () => {
  let layout = createDefaultWorkspaceLayout();
  assert.equal(
    isBackgroundProcessAllowed(layout, 'local-self-learning-brain', true),
    true,
  );
  assert.equal(isBackgroundProcessAllowed(layout, 'hevy-workouts', true), true);

  // Hide brain module directly
  layout = hideModule(layout, 'local-self-learning-brain');
  assert.equal(isModuleHidden(layout, 'local-self-learning-brain'), true);
  assert.equal(
    isBackgroundProcessAllowed(layout, 'local-self-learning-brain', true),
    false,
  );

  // Hide entire training tab -> hevy-workouts is inside hidden tab -> NOT active, NO background process
  layout = toggleWorkspaceTabHidden(layout, 'training');
  assert.equal(isModuleActiveInLayout(layout, 'hevy-workouts'), false);
  assert.equal(isBackgroundProcessAllowed(layout, 'hevy-workouts', true), false);
  assert.equal(
    getVisibleWorkspaceTabs(layout).some((t) => t.id === 'training'),
    false,
  );

  // Show brain module again -> active again
  layout = showModuleInBestFolder(layout, 'local-self-learning-brain');
  assert.equal(isModuleHidden(layout, 'local-self-learning-brain'), false);
  assert.equal(
    isBackgroundProcessAllowed(layout, 'local-self-learning-brain', true),
    true,
  );
});

test('tab & folder CRUD safely moves modules to hiddenModuleIds on delete (zero data loss)', () => {
  let layout = createDefaultWorkspaceLayout();
  const { layout: withTab, tabId } = addWorkspaceTab(layout, 'Сутрешен фокус', 'heart');
  layout = withTab;
  assert.ok(layout.tabs.some((t) => t.id === tabId && t.title === 'Сутрешен фокус'));

  const { layout: withFolder, folderId } = addWorkspaceFolder(
    layout,
    tabId,
    'Бързи инструменти',
    { columns: 2, collapsedByDefault: true },
  );
  layout = withFolder;

  // Move module into new folder
  layout = moveModule(layout, 'vitals-illness-triage', tabId, folderId);
  const loc = findModuleLocation(layout, 'vitals-illness-triage');
  assert.equal(loc?.tabId, tabId);
  assert.equal(loc?.folderId, folderId);
  assert.equal(loc?.folderCollapsedByDefault, true);

  // Update folder & tab
  layout = updateWorkspaceFolder(layout, tabId, folderId, {
    title: 'Vitals Зона',
    columns: 1,
    collapsedByDefault: false,
  });
  layout = updateWorkspaceTab(layout, tabId, { title: 'Моята Сутрин' });
  layout = setDefaultWorkspaceTab(layout, tabId);
  assert.equal(getActiveWorkspaceTab(layout)?.id, tabId);

  // Reorder tabs & folders
  layout = reorderWorkspaceTabs(layout, layout.tabs.length - 1, 0);
  assert.equal(layout.tabs[0].id, tabId);
  layout = reorderWorkspaceFolders(layout, tabId, 1, 0);
  assert.equal(layout.tabs[0].folders[0].id, folderId);

  // Move folder to another tab
  layout = moveFolderToTab(layout, tabId, folderId, 'today');
  assert.equal(findModuleLocation(layout, 'vitals-illness-triage')?.tabId, 'today');

  // Delete folder -> module safely moved to hiddenModuleIds
  layout = deleteWorkspaceFolder(layout, 'today', folderId);
  assert.equal(isModuleHidden(layout, 'vitals-illness-triage'), true);

  // Delete tab -> remaining tabs valid & default tab updated
  layout = deleteWorkspaceTab(layout, tabId);
  assert.equal(layout.tabs.some((t) => t.id === tabId), false);
  assert.ok(getActiveWorkspaceTab(layout));
});

test('module reorder, custom titles, sizes, density, sidebar preference, and presets work immutably', () => {
  let layout = createDefaultWorkspaceLayout();

  // Reorder inside today-vitals-plan folder
  const before = [...layout.tabs[0].folders[1].moduleIds];
  layout = reorderModuleInFolder(layout, 'today', 'today-vitals-plan', 0, 2);
  assert.equal(layout.tabs[0].folders[1].moduleIds[2], before[0]);

  // Custom title & size
  layout = setModuleCustomTitle(layout, 'vitals-illness-triage', 'Моят Vitals Доктор');
  assert.equal(
    getEffectiveModuleTitle(layout, 'vitals-illness-triage'),
    'Моят Vitals Доктор',
  );
  layout = setModuleSize(layout, 'vitals-illness-triage', 'half');
  assert.equal(getEffectiveModuleSize(layout, 'vitals-illness-triage'), 'half');

  // Density & sidebar
  layout = setUiDensity(layout, 'compact');
  layout = setSidebarVisibleByDefault(layout, false);
  assert.equal(layout.uiDensity, 'compact');
  assert.equal(layout.sidebarVisibleByDefault, false);

  // Save personal preset
  const { layout: withPreset, preset } = saveWorkspacePreset(layout, 'Моят Vitals Режим');
  layout = withPreset;
  assert.equal(layout.presets?.length, 1);

  // Apply built-in preset (must preserve user's saved personal presets!)
  layout = applyBuiltInWorkspacePreset(layout, 'vitals-fast');
  assert.equal(layout.presets?.length, 1);
  assert.equal(isModuleHidden(layout, 'live-ai-coach'), true);

  // Apply saved personal preset -> restores custom title & active modules
  layout = applyWorkspacePreset(layout, preset.id);
  assert.equal(
    getEffectiveModuleTitle(layout, 'vitals-illness-triage'),
    'Моят Vitals Доктор',
  );
  assert.equal(isModuleHidden(layout, 'live-ai-coach'), false);

  // Reset to default preserves personal presets
  layout = resetWorkspaceLayoutToDefault(layout);
  assert.equal(layout.presets?.length, 1);
  assert.equal(
    getEffectiveModuleTitle(layout, 'vitals-illness-triage'),
    'Vitals AI Преглед: Болен или Недоспал?',
  );

  // Delete preset
  layout = deleteWorkspacePreset(layout, preset.id);
  assert.equal(layout.presets?.length, 0);
});

test('alias resolution, stats, and ModuleControlCenter sync work accurately', () => {
  assert.equal(resolveWorkspaceModuleId('checkin-body-sleep'), 'checkin-daily-form');
  assert.equal(resolveWorkspaceModuleId('coach-body-battery'), 'coach-readiness-hub');
  assert.equal(resolveWorkspaceModuleId('pain-injury-diary'), 'coach-deload-planner');
  assert.equal(resolveWorkspaceModuleId('dating-profiles'), null);

  const layout = createDefaultWorkspaceLayout();
  const stats = getWorkspaceStats(layout);
  assert.equal(stats.visibleTabsCount, 4);
  assert.equal(stats.hiddenModules, 0);
  assert.ok(stats.collapsedByDefaultFoldersCount >= 4);

  const synced = applyFeatureTogglesToWorkspaceLayout(
    layout,
    { preset: 'full', featureToggles: { aiSelfLearningBrain: true } },
    { preset: 'custom', featureToggles: { aiSelfLearningBrain: false } },
  );
  assert.equal(isModuleHidden(synced, 'local-self-learning-brain'), true);
});

test('parseDiaryPayload maintains 100% backward compatibility with and without workspaceLayout', () => {
  // Legacy database.json without workspaceLayout
  const legacyJson = JSON.stringify({
    profile: { name: 'Иван', heightCm: 180, weightKg: 82 },
    themeAccent: 'cobalt',
    logs: {},
    goals: [],
  });
  const legacyParsed = parseDiaryPayload(legacyJson);
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.state.workspaceLayout, undefined);
  }

  // Modern database.json with workspaceLayout
  const customLayout = setModuleCustomTitle(
    hideModule(createDefaultWorkspaceLayout(), 'visual-media-vault'),
    'checkin-daily-form',
    'Дневна рутина',
  );
  const modernJson = JSON.stringify({
    profile: { name: 'Иван', heightCm: 180, weightKg: 82 },
    themeAccent: 'cobalt',
    logs: {},
    goals: [],
    workspaceLayout: customLayout,
  });
  const modernParsed = parseDiaryPayload(modernJson);
  assert.equal(modernParsed.ok, true);
  if (modernParsed.ok) {
    assert.ok(modernParsed.state.workspaceLayout);
    assert.ok(
      modernParsed.state.workspaceLayout.hiddenModuleIds.includes('visual-media-vault'),
    );
    assert.equal(
      modernParsed.state.workspaceLayout.customTitles?.['checkin-daily-form'],
      'Дневна рутина',
    );
  }
});

test('Step 2: moveModuleToTab, minimal-daily starter preset, and searchWorkspaceModules (original, custom title, description, hidden)', () => {
  // 1. Minimal Daily starter preset hides heavy modules while keeping daily + training + Vitals
  const minimal = applyBuiltInWorkspacePreset(
    createDefaultWorkspaceLayout(),
    'minimal-daily',
  );
  assert.equal(minimal.tabs.length, 2);
  assert.equal(isModuleActiveInLayout(minimal, 'checkin-daily-form'), true);
  assert.equal(isModuleActiveInLayout(minimal, 'hevy-workouts'), true);
  assert.equal(isModuleActiveInLayout(minimal, 'vitals-illness-triage'), true);
  assert.equal(isModuleHidden(minimal, 'local-self-learning-brain'), true);
  assert.equal(isBackgroundProcessAllowed(minimal, 'local-self-learning-brain', true), false);

  // 2. moveModuleToTab drops module into existing tab AND handles empty tab safely
  let layout = createDefaultWorkspaceLayout();
  const movedExisting = moveModuleToTab(layout, 'site-usage-guide', 'training');
  assert.equal(movedExisting.targetTabTitle, 'Тренировки & Тяло');
  assert.equal(findModuleLocation(movedExisting.layout, 'site-usage-guide')?.tabId, 'training');

  // Empty tab scenario
  const { layout: withEmptyTab, tabId: emptyTabId } = addWorkspaceTab(
    movedExisting.layout,
    'Празен таб',
    'star',
  );
  const tabWithoutFolders = {
    ...withEmptyTab,
    tabs: withEmptyTab.tabs.map((t) =>
      t.id === emptyTabId ? { ...t, folders: [] } : t,
    ),
  };
  const movedEmpty = moveModuleToTab(tabWithoutFolders, 'site-usage-guide', emptyTabId);
  assert.ok(movedEmpty.targetFolderId);
  assert.equal(findModuleLocation(movedEmpty.layout, 'site-usage-guide')?.tabId, emptyTabId);

  // 3. searchWorkspaceModules matches original title, custom title, description, and splits hidden matches
  layout = setModuleCustomTitle(
    createDefaultWorkspaceLayout(),
    'vitals-illness-triage',
    'Сутрешен Доктор',
  );
  layout = hideModule(layout, 'gemini-file-export');

  const byCustom = searchWorkspaceModules(layout, 'сутрешен доктор');
  assert.equal(byCustom.active.some((r) => r.moduleId === 'vitals-illness-triage'), true);
  assert.equal(
    byCustom.active.find((r) => r.moduleId === 'vitals-illness-triage')?.pathLabel,
    'Днес & Vitals → Vitals триаж & Дневен план',
  );

  // Still finds renamed module by its original title!
  const byOriginal = searchWorkspaceModules(layout, 'Болен или Недоспал');
  assert.equal(byOriginal.active.some((r) => r.moduleId === 'vitals-illness-triage'), true);

  // Finds hidden module inside the hidden bucket!
  const byHidden = searchWorkspaceModules(layout, 'Gemini');
  assert.equal(byHidden.hidden.some((r) => r.moduleId === 'gemini-file-export'), true);
  assert.equal(byHidden.active.some((r) => r.moduleId === 'gemini-file-export'), false);
});

