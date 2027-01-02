import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  Columns2,
  Eye,
  EyeOff,
  FolderPlus,
  LayoutGrid,
  Plus,
  RotateCcw,
  Rows2,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkspaceLayoutConfig } from '../types/fitness';
import {
  WORKSPACE_BUILTIN_PRESETS,
  WORKSPACE_CATEGORY_LABELS,
  WORKSPACE_ICON_OPTIONS,
  WORKSPACE_MODULE_CATALOG,
  type WorkspaceModuleCategory,
  addWorkspaceFolder,
  addWorkspaceTab,
  applyBuiltInWorkspacePreset,
  applyWorkspacePreset,
  deleteWorkspaceFolder,
  deleteWorkspacePreset,
  deleteWorkspaceTab,
  findModuleLocation,
  getEffectiveModuleSize,
  getEffectiveModuleTitle,
  getWorkspaceStats,
  hideModule,
  moveFolderToTab,
  moveModule,
  reorderWorkspaceFolders,
  reorderWorkspaceTabs,
  resetWorkspaceLayoutToDefault,
  saveWorkspacePreset,
  setDefaultWorkspaceTab,
  setModuleCustomTitle,
  setModuleSize,
  setSidebarVisibleByDefault,
  setUiDensity,
  showModuleInBestFolder,
  toggleWorkspaceTabHidden,
  updateWorkspaceFolder,
  updateWorkspaceTab,
} from '../utils/workspaceLayoutEngine';
import { WorkspaceIcon } from './WorkspaceIcon';

interface WorkspaceCustomizerModalProps {
  open: boolean;
  onClose: () => void;
  layout: WorkspaceLayoutConfig;
  activeTabId: string | null;
  onSelectActiveTab: (tabId: string) => void;
  onSaveLayout: (nextLayout: WorkspaceLayoutConfig) => void;
  onOpenLegacyModuleControl?: () => void;
}

type StudioTab = 'structure' | 'modules' | 'presets' | 'appearance';

export function WorkspaceCustomizerModal({
  open,
  onClose,
  layout,
  activeTabId,
  onSelectActiveTab,
  onSaveLayout,
  onOpenLegacyModuleControl,
}: WorkspaceCustomizerModalProps) {
  const [studioTab, setStudioTab] = useState<StudioTab>('structure');
  const [selectedTabId, setSelectedTabId] = useState<string>(
    activeTabId ?? layout.tabs[0]?.id ?? '',
  );
  const [newTabTitle, setNewTabTitle] = useState('');
  const [newTabIcon, setNewTabIcon] = useState('activity');
  const [newFolderTitle, setNewFolderTitle] = useState('');
  const [newFolderCols, setNewFolderCols] = useState<1 | 2>(1);
  const [newFolderCollapsed, setNewFolderCollapsed] = useState(false);

  const [moduleSearch, setModuleSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    WorkspaceModuleCategory | 'all' | 'hidden'
  >('all');
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (activeTabId && layout.tabs.some((t) => t.id === activeTabId)) {
      setSelectedTabId(activeTabId);
    } else if (!layout.tabs.some((t) => t.id === selectedTabId)) {
      setSelectedTabId(layout.tabs[0]?.id ?? '');
    }
  }, [open, activeTabId, layout.tabs, selectedTabId]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const stats = useMemo(() => getWorkspaceStats(layout), [layout]);

  const selectedTab = useMemo(
    () => layout.tabs.find((t) => t.id === selectedTabId) ?? layout.tabs[0] ?? null,
    [layout.tabs, selectedTabId],
  );

  const allFolderOptions = useMemo(
    () =>
      layout.tabs.flatMap((t) =>
        t.folders.map((f) => ({
          tabId: t.id,
          folderId: f.id,
          label: `${t.title}${t.hidden ? ' (скрит)' : ''} → ${f.title}`,
        })),
      ),
    [layout.tabs],
  );

  const filteredModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    return WORKSPACE_MODULE_CATALOG.filter((mod) => {
      if (categoryFilter === 'hidden') {
        if (!layout.hiddenModuleIds.includes(mod.id)) return false;
      } else if (categoryFilter !== 'all' && mod.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const customTitle = layout.customTitles?.[mod.id] ?? '';
      return (
        mod.defaultTitle.toLowerCase().includes(q) ||
        customTitle.toLowerCase().includes(q) ||
        mod.description.toLowerCase().includes(q) ||
        mod.id.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, layout.customTitles, layout.hiddenModuleIds, moduleSearch]);

  if (!open) return null;

  function flash(msg: string) {
    setFeedbackMsg(msg);
    window.setTimeout(() => {
      setFeedbackMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Студио — Персонализация на интерфейса"
      data-testid="workspace-customizer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0D121C] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#101623] px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)] shrink-0">
              <LayoutGrid className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white sm:text-lg truncate">
                Workspace Студио — 100% Персонализация
              </h2>
              <p className="text-xs text-slate-400">
                Активни модули: <strong className="text-slate-200">{stats.activePlacedModules}</strong>{' '}
                · Скрити (0 RAM / 0 фон):{' '}
                <strong className="text-emerald-300">
                  {stats.hiddenModules + stats.hiddenTabModules}
                </strong>{' '}
                · Сгънати папки:{' '}
                <strong className="text-sky-300">
                  {stats.collapsedByDefaultFoldersCount}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenLegacyModuleControl && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLegacyModuleControl();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-[#141C2B] px-3 text-xs font-medium text-slate-300 hover:border-white/25 hover:text-white"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">AI Почистване & Превключватели</span>
              </button>
            )}
            <button
              type="button"
              data-testid="workspace-customizer-close-btn"
              onClick={onClose}
              aria-label="Затвори Workspace Студио"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-[#141C2B] text-slate-300 hover:border-white/30 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Раздели на Workspace Студио"
          className="flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-[#0F1522] px-5 py-2.5"
        >
          {(
            [
              { id: 'structure', label: 'Табове & Папки' },
              { id: 'modules', label: `Модули (${stats.totalCatalogModules})` },
              {
                id: 'presets',
                label: `Профили (${(layout.presets?.length ?? 0) + WORKSPACE_BUILTIN_PRESETS.length})`,
              },
              { id: 'appearance', label: 'Изглед & Бързина' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={studioTab === t.id}
              data-testid={`workspace-studio-tab-${t.id}`}
              onClick={() => setStudioTab(t.id)}
              className={`inline-flex h-9 items-center rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                studioTab === t.id
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}

          {feedbackMsg && (
            <span
              role="status"
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-950/50 px-3 py-1 text-xs font-medium text-emerald-200"
            >
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{feedbackMsg}</span>
            </span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ================================================================= */}
          {/* TAB 1: ТАБОВЕ & ПАПКИ                                             */}
          {/* ================================================================= */}
          {studioTab === 'structure' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Column: Tabs List */}
              <div className="space-y-3 lg:col-span-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Главни Табове ({layout.tabs.length})
                </h3>

                <div className="space-y-2">
                  {layout.tabs.map((tab, idx) => {
                    const isSelected = selectedTab?.id === tab.id;
                    const isDefault = layout.defaultTabId === tab.id;
                    const modCount = tab.folders.reduce(
                      (acc, f) => acc + f.moduleIds.length,
                      0,
                    );
                    return (
                      <div
                        key={tab.id}
                        data-testid={`studio-tab-row-${tab.id}`}
                        className={`rounded-xl border p-3 transition-colors ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-white/10 bg-[#121826]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTabId(tab.id)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <WorkspaceIcon
                              name={tab.icon}
                              className="h-4 w-4 text-[var(--accent-text)] shrink-0"
                            />
                            <span
                              className={`truncate text-sm font-semibold ${
                                tab.hidden
                                  ? 'text-slate-500 line-through'
                                  : 'text-white'
                              }`}
                            >
                              {tab.title}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 shrink-0">
                              ({modCount})
                            </span>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={tab.hidden}
                              onClick={() => {
                                onSaveLayout(setDefaultWorkspaceTab(layout, tab.id));
                                flash(`„${tab.title}“ е зададен като начален таб.`);
                              }}
                              title="Задай като начален таб при отваряне"
                              aria-label={`Задай ${tab.title} като начален таб`}
                              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border ${
                                isDefault
                                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                                  : 'border-white/10 bg-[#0D131F] text-slate-400 hover:text-amber-300'
                              } disabled:opacity-30`}
                            >
                              <Star className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              data-testid={`studio-tab-hide-${tab.id}`}
                              onClick={() =>
                                onSaveLayout(toggleWorkspaceTabHidden(layout, tab.id))
                              }
                              title={
                                tab.hidden
                                  ? 'Покажи таба'
                                  : 'Скрий таба (модулите му няма да се зареждат)'
                              }
                              aria-label={
                                tab.hidden
                                  ? `Покажи таб ${tab.title}`
                                  : `Скрий таб ${tab.title}`
                              }
                              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border ${
                                tab.hidden
                                  ? 'border-amber-400/40 bg-amber-950/40 text-amber-300'
                                  : 'border-white/10 bg-[#0D131F] text-slate-300 hover:text-white'
                              }`}
                            >
                              {tab.hidden ? (
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                onSaveLayout(reorderWorkspaceTabs(layout, idx, idx - 1))
                              }
                              aria-label={`Премести таб ${tab.title} нагоре`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0D131F] text-slate-300 hover:text-white disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === layout.tabs.length - 1}
                              onClick={() =>
                                onSaveLayout(reorderWorkspaceTabs(layout, idx, idx + 1))
                              }
                              aria-label={`Премести таб ${tab.title} надолу`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0D131F] text-slate-300 hover:text-white disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={layout.tabs.length <= 1}
                              onClick={() => {
                                onSaveLayout(deleteWorkspaceTab(layout, tab.id));
                                flash(
                                  `Таб „${tab.title}“ е изтрит (модулите са в Скрити, данните са запазени).`,
                                );
                              }}
                              aria-label={`Изтрий таб ${tab.title}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-rose-500/30 bg-rose-950/30 text-rose-300 hover:border-rose-400 disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {isSelected && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
                            <input
                              type="text"
                              aria-label="Име на таба"
                              value={tab.title}
                              onChange={(e) =>
                                onSaveLayout(
                                  updateWorkspaceTab(layout, tab.id, {
                                    title: e.target.value,
                                  }),
                                )
                              }
                              className="h-8 min-w-[130px] flex-1 rounded-lg border border-white/15 bg-[#0D131F] px-2.5 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
                            />
                            <select
                              aria-label="Икона на таба"
                              value={tab.icon}
                              onChange={(e) =>
                                onSaveLayout(
                                  updateWorkspaceTab(layout, tab.id, {
                                    icon: e.target.value,
                                  }),
                                )
                              }
                              className="h-8 rounded-lg border border-white/15 bg-[#0D131F] px-2 text-xs text-slate-200 focus:border-[var(--accent)] focus:outline-none"
                            >
                              {WORKSPACE_ICON_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {!tab.hidden && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectActiveTab(tab.id);
                                  onClose();
                                }}
                                className="inline-flex h-8 items-center rounded-lg border border-white/15 bg-[#161F30] px-2.5 text-xs font-semibold text-white hover:border-[var(--accent)]"
                              >
                                Отвори
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Add new tab */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newTabTitle.trim()) return;
                    const { layout: next, tabId } = addWorkspaceTab(
                      layout,
                      newTabTitle.trim(),
                      newTabIcon,
                    );
                    onSaveLayout(next);
                    setSelectedTabId(tabId);
                    setNewTabTitle('');
                    flash(`Създаден е нов таб „${newTabTitle.trim()}“.`);
                  }}
                  className="rounded-xl border border-dashed border-white/15 bg-[#111724] p-3 space-y-2"
                >
                  <div className="text-xs font-semibold text-slate-300">
                    Нов персонален таб
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      data-testid="studio-new-tab-input"
                      value={newTabTitle}
                      onChange={(e) => setNewTabTitle(e.target.value)}
                      placeholder="Име на таб (напр. Сутрешен фокус)…"
                      className="h-8 min-w-[140px] flex-1 rounded-lg border border-white/15 bg-[#0C111B] px-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                    />
                    <select
                      aria-label="Икона за новия таб"
                      value={newTabIcon}
                      onChange={(e) => setNewTabIcon(e.target.value)}
                      className="h-8 rounded-lg border border-white/15 bg-[#0C111B] px-2 text-xs text-slate-200"
                    >
                      {WORKSPACE_ICON_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      data-testid="studio-new-tab-submit"
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Добави</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Right Column: Folders inside Selected Tab */}
              <div className="space-y-3 lg:col-span-7">
                {selectedTab ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Папки в „{selectedTab.title}“ ({selectedTab.folders.length})
                      </h3>
                      {selectedTab.hidden && (
                        <span className="rounded-md border border-amber-400/35 bg-amber-950/40 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                          Табът е скрит — модулите вътре не се зареждат
                        </span>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {selectedTab.folders.map((folder, fIdx) => (
                        <div
                          key={folder.id}
                          data-testid={`studio-folder-row-${folder.id}`}
                          className="rounded-xl border border-white/10 bg-[#121826] p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <input
                              type="text"
                              aria-label="Име на папката"
                              value={folder.title}
                              onChange={(e) =>
                                onSaveLayout(
                                  updateWorkspaceFolder(
                                    layout,
                                    selectedTab.id,
                                    folder.id,
                                    { title: e.target.value },
                                  ),
                                )
                              }
                              className="h-8 min-w-[160px] flex-1 rounded-lg border border-white/12 bg-[#0D131F] px-2.5 text-xs font-semibold text-white focus:border-[var(--accent)] focus:outline-none"
                            />

                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                data-testid={`studio-folder-cols-${folder.id}`}
                                onClick={() =>
                                  onSaveLayout(
                                    updateWorkspaceFolder(
                                      layout,
                                      selectedTab.id,
                                      folder.id,
                                      { columns: folder.columns === 2 ? 1 : 2 },
                                    ),
                                  )
                                }
                                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
                                  folder.columns === 2
                                    ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-white'
                                    : 'border-white/10 bg-[#0D131F] text-slate-300'
                                }`}
                              >
                                {folder.columns === 2 ? (
                                  <Columns2 className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Rows2 className="h-3 w-3" aria-hidden="true" />
                                )}
                                <span>{folder.columns === 2 ? '2 кол.' : '1 кол.'}</span>
                              </button>

                              <button
                                type="button"
                                data-testid={`studio-folder-collapse-${folder.id}`}
                                aria-pressed={Boolean(folder.collapsedByDefault)}
                                onClick={() =>
                                  onSaveLayout(
                                    updateWorkspaceFolder(
                                      layout,
                                      selectedTab.id,
                                      folder.id,
                                      {
                                        collapsedByDefault:
                                          !folder.collapsedByDefault,
                                      },
                                    ),
                                  )
                                }
                                className={`inline-flex h-7 items-center rounded-md border px-2 text-[11px] font-medium ${
                                  folder.collapsedByDefault
                                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                                    : 'border-white/10 bg-[#0D131F] text-slate-300'
                                }`}
                              >
                                {folder.collapsedByDefault
                                  ? 'Сгъната по подр.'
                                  : 'Отворена'}
                              </button>

                              {layout.tabs.length > 1 && (
                                <select
                                  aria-label={`Премести папка ${folder.title} в друг таб`}
                                  value={selectedTab.id}
                                  onChange={(e) => {
                                    const destTabId = e.target.value;
                                    if (destTabId && destTabId !== selectedTab.id) {
                                      onSaveLayout(
                                        moveFolderToTab(
                                          layout,
                                          selectedTab.id,
                                          folder.id,
                                          destTabId,
                                        ),
                                      );
                                      flash('Папката е преместена в избрания таб.');
                                    }
                                  }}
                                  className="h-7 rounded-md border border-white/10 bg-[#0D131F] px-1.5 text-[11px] text-slate-200"
                                >
                                  {layout.tabs.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      Таб: {t.title}
                                    </option>
                                  ))}
                                </select>
                              )}

                              <button
                                type="button"
                                disabled={fIdx === 0}
                                onClick={() =>
                                  onSaveLayout(
                                    reorderWorkspaceFolders(
                                      layout,
                                      selectedTab.id,
                                      fIdx,
                                      fIdx - 1,
                                    ),
                                  )
                                }
                                aria-label="Премести папката нагоре"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0D131F] text-slate-300 hover:text-white disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={fIdx === selectedTab.folders.length - 1}
                                onClick={() =>
                                  onSaveLayout(
                                    reorderWorkspaceFolders(
                                      layout,
                                      selectedTab.id,
                                      fIdx,
                                      fIdx + 1,
                                    ),
                                  )
                                }
                                aria-label="Премести папката надолу"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0D131F] text-slate-300 hover:text-white disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onSaveLayout(
                                    deleteWorkspaceFolder(
                                      layout,
                                      selectedTab.id,
                                      folder.id,
                                    ),
                                  );
                                  flash(
                                    `Папка „${folder.title}“ е изтрита (модулите са в Скрити).`,
                                  );
                                }}
                                aria-label={`Изтрий папка ${folder.title}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-rose-500/30 bg-rose-950/30 text-rose-300 hover:border-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {/* Modules inside folder */}
                          <div className="flex flex-wrap gap-1.5">
                            {folder.moduleIds.length === 0 ? (
                              <span className="text-[11px] text-slate-500">
                                Празна папка — добави модули от таб „Модули“.
                              </span>
                            ) : (
                              folder.moduleIds.map((modId) => (
                                <span
                                  key={modId}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0D131F] px-2.5 py-1 text-xs text-slate-200"
                                >
                                  <span>{getEffectiveModuleTitle(layout, modId)}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSaveLayout(hideModule(layout, modId))
                                    }
                                    aria-label={`Скрий ${getEffectiveModuleTitle(layout, modId)}`}
                                    className="text-slate-400 hover:text-rose-300"
                                  >
                                    <X className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Add Folder form */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newFolderTitle.trim()) return;
                        const { layout: next } = addWorkspaceFolder(
                          layout,
                          selectedTab.id,
                          newFolderTitle.trim(),
                          {
                            columns: newFolderCols,
                            collapsedByDefault: newFolderCollapsed,
                          },
                        );
                        onSaveLayout(next);
                        setNewFolderTitle('');
                        flash(`Добавена е папка „${newFolderTitle.trim()}“.`);
                      }}
                      className="rounded-xl border border-dashed border-white/15 bg-[#111724] p-3.5 space-y-2.5"
                    >
                      <div className="text-xs font-semibold text-slate-300">
                        Нова папка в „{selectedTab.title}“
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          data-testid="studio-new-folder-input"
                          value={newFolderTitle}
                          onChange={(e) => setNewFolderTitle(e.target.value)}
                          placeholder="Име на папка (напр. Вечерни графики)…"
                          className="h-8 min-w-[160px] flex-1 rounded-lg border border-white/15 bg-[#0C111B] px-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                        />
                        <select
                          aria-label="Брой колони"
                          value={String(newFolderCols)}
                          onChange={(e) =>
                            setNewFolderCols(e.target.value === '2' ? 2 : 1)
                          }
                          className="h-8 rounded-lg border border-white/15 bg-[#0C111B] px-2 text-xs text-slate-200"
                        >
                          <option value="1">1 колона</option>
                          <option value="2">2 колони</option>
                        </select>
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                          <input
                            type="checkbox"
                            checked={newFolderCollapsed}
                            onChange={(e) =>
                              setNewFolderCollapsed(e.target.checked)
                            }
                            className="rounded border-white/20 bg-[#0C111B]"
                          />
                          <span>Сгъната по подр.</span>
                        </label>
                        <button
                          type="submit"
                          data-testid="studio-new-folder-submit"
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)]"
                        >
                          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Добави</span>
                        </button>
                      </div>
                    </form>
                  </>
                ) : null}
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 2: МОДУЛИ (ВИДИМОСТ, ИМЕ, ШИРИНА, ПРЕМЕСТВАНЕ)                */}
          {/* ================================================================= */}
          {studioTab === 'modules' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    data-testid="studio-modules-search"
                    value={moduleSearch}
                    onChange={(e) => setModuleSearch(e.target.value)}
                    placeholder="Търси модул по име или описание…"
                    className="h-9 w-full rounded-lg border border-white/15 bg-[#121826] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'all', label: 'Всички' },
                      { id: 'today_vitals', label: 'Днес & Vitals' },
                      { id: 'training_body', label: 'Тренировки & Тяло' },
                      { id: 'analysis_coach', label: 'Анализ & Коуч' },
                      { id: 'ai_tools', label: 'AI & Инструменти' },
                      {
                        id: 'hidden',
                        label: `Скрити (${layout.hiddenModuleIds.length})`,
                      },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`h-8 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                        categoryFilter === cat.id
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                          : 'border border-white/10 bg-[#121826] text-slate-300 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {filteredModules.map((mod) => {
                  const isHidden = layout.hiddenModuleIds.includes(mod.id);
                  const loc = findModuleLocation(layout, mod.id);
                  const effectiveTitle = getEffectiveModuleTitle(layout, mod.id);
                  const size = getEffectiveModuleSize(layout, mod.id);

                  return (
                    <div
                      key={mod.id}
                      data-testid={`studio-module-row-${mod.id}`}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isHidden
                          ? 'border-white/[0.07] bg-[#101520]/60'
                          : 'border-white/12 bg-[#121826]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm font-semibold ${
                                isHidden ? 'text-slate-400' : 'text-white'
                              }`}
                            >
                              {effectiveTitle}
                            </span>
                            <span className="rounded border border-white/10 bg-[#0C111B] px-1.5 py-0.5 text-[10px] text-slate-400">
                              {WORKSPACE_CATEGORY_LABELS[mod.category]}
                            </span>
                            {mod.hasBackgroundProcess && (
                              <span className="rounded border border-sky-400/30 bg-sky-950/40 px-1.5 py-0.5 text-[10px] font-medium text-sky-200">
                                Има фонов процес (спира при скриване)
                              </span>
                            )}
                            {isHidden ? (
                              <span className="rounded border border-emerald-400/30 bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                Скрит · Не се зарежда
                              </span>
                            ) : loc?.tabHidden ? (
                              <span className="rounded border border-amber-400/30 bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                                В скрит таб · Не се зарежда
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-slate-400">{mod.description}</p>
                        </div>

                        <button
                          type="button"
                          data-testid={`studio-module-toggle-${mod.id}`}
                          aria-pressed={!isHidden}
                          onClick={() => {
                            if (isHidden) {
                              onSaveLayout(
                                showModuleInBestFolder(
                                  layout,
                                  mod.id,
                                  selectedTab?.id,
                                ),
                              );
                            } else {
                              onSaveLayout(hideModule(layout, mod.id));
                            }
                          }}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors shrink-0 ${
                            isHidden
                              ? 'border-white/15 bg-[#161E2E] text-slate-200 hover:border-[var(--accent)] hover:text-white'
                              : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:border-rose-400/50 hover:bg-rose-950/30 hover:text-rose-200'
                          }`}
                        >
                          {isHidden ? (
                            <>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Покажи</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Скрий</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Inline rename, width, and folder assignment */}
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2.5">
                        <input
                          type="text"
                          data-testid={`studio-module-rename-${mod.id}`}
                          aria-label={`Персонално име за ${mod.defaultTitle}`}
                          value={layout.customTitles?.[mod.id] ?? ''}
                          placeholder={`Персонално име (по подр.: ${mod.defaultTitle})`}
                          onChange={(e) =>
                            onSaveLayout(
                              setModuleCustomTitle(layout, mod.id, e.target.value),
                            )
                          }
                          className="h-8 min-w-[200px] flex-1 rounded-lg border border-white/12 bg-[#0D131F] px-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                        />

                        <div
                          role="group"
                          aria-label={`Ширина за ${effectiveTitle}`}
                          className="inline-flex rounded-lg border border-white/12 bg-[#0D131F] p-0.5"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onSaveLayout(setModuleSize(layout, mod.id, 'full'))
                            }
                            className={`h-7 rounded-md px-2 text-[11px] font-medium ${
                              size === 'full'
                                ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Цяла
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSaveLayout(setModuleSize(layout, mod.id, 'half'))
                            }
                            className={`h-7 rounded-md px-2 text-[11px] font-medium ${
                              size === 'half'
                                ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            1/2
                          </button>
                        </div>

                        {allFolderOptions.length > 0 && (
                          <select
                            aria-label={`Папка за ${effectiveTitle}`}
                            value={loc ? `${loc.tabId}::${loc.folderId}` : ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) {
                                onSaveLayout(hideModule(layout, mod.id));
                                return;
                              }
                              const [tId, fId] = val.split('::');
                              if (tId && fId) {
                                onSaveLayout(moveModule(layout, mod.id, tId, fId));
                              }
                            }}
                            className="h-8 max-w-[240px] rounded-lg border border-white/12 bg-[#0D131F] px-2 text-xs text-slate-200 focus:border-[var(--accent)] focus:outline-none"
                          >
                            <option value="">Скрит (не е в папка)</option>
                            {allFolderOptions.map((opt) => (
                              <option
                                key={`${opt.tabId}::${opt.folderId}`}
                                value={`${opt.tabId}::${opt.folderId}`}
                              >
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 3: ГОТОВИ & ЛИЧНИ ПРЕСЕТИ                                     */}
          {/* ================================================================= */}
          {studioTab === 'presets' && (
            <div className="space-y-6">
              {/* Save current as personal preset */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!presetNameDraft.trim()) return;
                  const { layout: next } = saveWorkspacePreset(
                    layout,
                    presetNameDraft.trim(),
                  );
                  onSaveLayout(next);
                  flash(`Пресетът „${presetNameDraft.trim()}“ е запазен.`);
                  setPresetNameDraft('');
                }}
                className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] p-4"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Bookmark
                    className="h-4 w-4 text-[var(--accent-text)]"
                    aria-hidden="true"
                  />
                  <span>Запази текущата подредба като личен профил</span>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  Запазва всички табове, папки, скрити модули, персонални имена
                  и ширини в database.json, за да ги превключваш с 1 клик.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <input
                    type="text"
                    data-testid="studio-preset-name-input"
                    value={presetNameDraft}
                    onChange={(e) => setPresetNameDraft(e.target.value)}
                    placeholder="Име на профила (напр. Моят идеален изглед)…"
                    className="h-9 min-w-[220px] flex-1 rounded-lg border border-white/15 bg-[#0D131F] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="studio-preset-save-btn"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)]"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Запази профил</span>
                  </button>
                </div>
              </form>

              {/* Personal saved presets */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Твои запазени профили ({layout.presets?.length ?? 0})
                </h3>
                {(layout.presets ?? []).length === 0 ? (
                  <p className="rounded-xl border border-white/10 bg-[#111724] p-4 text-xs text-slate-400">
                    Все още нямаш запазени лични пресети.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {(layout.presets ?? []).map((preset) => (
                      <div
                        key={preset.id}
                        data-testid={`studio-saved-preset-${preset.id}`}
                        className="flex flex-col justify-between rounded-xl border border-white/12 bg-[#121826] p-3.5"
                      >
                        <div>
                          <div className="text-sm font-bold text-white">
                            {preset.name}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400">
                            {preset.tabs.length} таба · {preset.hiddenModuleIds.length}{' '}
                            скрити модула
                          </div>
                        </div>
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            data-testid={`studio-apply-preset-${preset.id}`}
                            onClick={() => {
                              const next = applyWorkspacePreset(layout, preset.id);
                              onSaveLayout(next);
                              if (next.defaultTabId) {
                                onSelectActiveTab(next.defaultTabId);
                              }
                              flash(`Приложен е пресет „${preset.name}“.`);
                            }}
                            className="inline-flex h-8 flex-1 items-center justify-center rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)]"
                          >
                            Приложи
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSaveLayout(
                                deleteWorkspacePreset(layout, preset.id),
                              );
                              flash(`Пресет „${preset.name}“ е изтрит.`);
                            }}
                            aria-label={`Изтрий пресет ${preset.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-950/30 text-rose-300 hover:border-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Built-in presets */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Готови режими (1 клик)
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {WORKSPACE_BUILTIN_PRESETS.map((bp) => (
                    <div
                      key={bp.id}
                      data-testid={`studio-builtin-preset-${bp.id}`}
                      className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#121826] p-4"
                    >
                      <div>
                        <div className="text-sm font-bold text-white">{bp.name}</div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">
                          {bp.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = applyBuiltInWorkspacePreset(layout, bp.id);
                          onSaveLayout(next);
                          if (next.defaultTabId) {
                            onSelectActiveTab(next.defaultTabId);
                          }
                          flash(`Приложен е режим „${bp.name}“.`);
                        }}
                        className="mt-3 inline-flex h-8 items-center justify-center rounded-lg border border-white/15 bg-[#182132] px-3 text-xs font-semibold text-white transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
                      >
                        Приложи режима
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-white/10 pt-4">
                <button
                  type="button"
                  data-testid="studio-reset-default-btn"
                  onClick={() => {
                    const next = resetWorkspaceLayoutToDefault(layout);
                    onSaveLayout(next);
                    if (next.defaultTabId) onSelectActiveTab(next.defaultTabId);
                    flash('Подредбата е възстановена до фабричния вид (данните са непокътнати).');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-3.5 text-xs font-medium text-slate-300 hover:border-white/30 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Възстанови стандартната подредба</span>
                </button>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 4: ИЗГЛЕД & БЪРЗИНА                                           */}
          {/* ================================================================= */}
          {studioTab === 'appearance' && (
            <div className="space-y-5 max-w-2xl">
              <div className="rounded-xl border border-white/10 bg-[#121826] p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Плътност на интерфейса
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Компактният режим намалява отстоянията между папки и модули,
                    за да виждаш повече информация на един екран.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="studio-density-normal"
                    aria-pressed={(layout.uiDensity ?? 'normal') === 'normal'}
                    onClick={() => onSaveLayout(setUiDensity(layout, 'normal'))}
                    className={`h-9 rounded-lg border px-4 text-xs font-semibold ${
                      (layout.uiDensity ?? 'normal') === 'normal'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                        : 'border-white/12 bg-[#0D131F] text-slate-300'
                    }`}
                  >
                    Нормална плътност
                  </button>
                  <button
                    type="button"
                    data-testid="studio-density-compact"
                    aria-pressed={layout.uiDensity === 'compact'}
                    onClick={() => onSaveLayout(setUiDensity(layout, 'compact'))}
                    className={`h-9 rounded-lg border px-4 text-xs font-semibold ${
                      layout.uiDensity === 'compact'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                        : 'border-white/12 bg-[#0D131F] text-slate-300'
                    }`}
                  >
                    Компактна плътност
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#121826] p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Странична лента с модули (Легенда)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Избери дали лявата навигационна лента да стартира отворена
                    или свита по подразбиране на десктоп.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="studio-sidebar-visible"
                    aria-pressed={layout.sidebarVisibleByDefault !== false}
                    onClick={() =>
                      onSaveLayout(setSidebarVisibleByDefault(layout, true))
                    }
                    className={`h-9 rounded-lg border px-4 text-xs font-semibold ${
                      layout.sidebarVisibleByDefault !== false
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                        : 'border-white/12 bg-[#0D131F] text-slate-300'
                    }`}
                  >
                    Отворена по подразбиране
                  </button>
                  <button
                    type="button"
                    data-testid="studio-sidebar-hidden"
                    aria-pressed={layout.sidebarVisibleByDefault === false}
                    onClick={() =>
                      onSaveLayout(setSidebarVisibleByDefault(layout, false))
                    }
                    className={`h-9 rounded-lg border px-4 text-xs font-semibold ${
                      layout.sidebarVisibleByDefault === false
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                        : 'border-white/12 bg-[#0D131F] text-slate-300'
                    }`}
                  >
                    Свита по подразбиране (повече ширина)
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-4 text-xs leading-relaxed text-emerald-100/90">
                <strong className="text-emerald-200">
                  Гаранция за данните и скоростта:
                </strong>{' '}
                Скритите модули, скритите табове и сгънатите папки НЕ се
                монтират в React/DOM и НЕ пускат фонови таймери. Всички твои
                фитнес, здравни, Hevy и Vitals записи в{' '}
                <code className="font-mono">database.json</code> остават 100%
                непокътнати.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
