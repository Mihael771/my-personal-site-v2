import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Eye,
  EyeOff,
  FolderInput,
  FolderPlus,
  GripVertical,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Package,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Rows2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  WorkspaceFolder,
  WorkspaceLayoutConfig,
  WorkspaceTab,
} from '../types/fitness';
import {
  WORKSPACE_BUILTIN_PRESETS,
  WORKSPACE_ICON_OPTIONS,
  WORKSPACE_MODULE_MAP,
  addWorkspaceFolder,
  addWorkspaceTab,
  applyBuiltInWorkspacePreset,
  applyWorkspacePreset,
  deleteWorkspaceFolder,
  deleteWorkspacePreset,
  getEffectiveModuleSize,
  getEffectiveModuleTitle,
  hideModule,
  moveModule,
  reorderModuleInFolder,
  reorderWorkspaceFolders,
  saveWorkspacePreset,
  setModuleCustomTitle,
  setModuleSize,
  updateWorkspaceFolder,
} from '../utils/workspaceLayoutEngine';
import { WorkspaceIcon } from './WorkspaceIcon';
import {
  WorkspaceModuleRenderer,
  type WorkspaceModuleContext,
} from './WorkspaceModuleRenderer';

export const WORKSPACE_DND_MODULE_MIME = 'application/x-workspace-module';
export const WORKSPACE_DND_FOLDER_MIME = 'application/x-workspace-folder';
export const WORKSPACE_DND_TAB_MIME = 'application/x-workspace-tab';

interface WorkspaceViewProps {
  layout: WorkspaceLayoutConfig;
  activeTab: WorkspaceTab | null;
  editMode: boolean;
  onToggleEditMode: () => void;
  onOpenCustomizer: () => void;
  onSelectActiveTab: (tabId: string) => void;
  onChangeLayout: (
    nextLayout: WorkspaceLayoutConfig,
    meta?: { undoLabel?: string; prevLayout?: WorkspaceLayoutConfig; toastMessage?: string },
  ) => void;
  /** Folder IDs explicitly forced open (e.g. when user jumps to a module from sidebar search) */
  forceExpandedFolderIds: Record<string, boolean>;
  /** Shared dragged module ID so top header tabs can highlight as drop zones */
  draggingModuleId: string | null;
  onDraggingModuleChange: (moduleId: string | null) => void;
  moduleCtx: WorkspaceModuleContext;
}

export function WorkspaceView({
  layout,
  activeTab,
  editMode,
  onToggleEditMode,
  onOpenCustomizer,
  onSelectActiveTab,
  onChangeLayout,
  forceExpandedFolderIds,
  draggingModuleId,
  onDraggingModuleChange,
  moduleCtx,
}: WorkspaceViewProps) {
  // Track per-folder expanded state; respects folder.collapsedByDefault until user opens it
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>(
    {},
  );
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [folderNameDraft, setFolderNameDraft] = useState('');
  const [renamingModuleId, setRenamingModuleId] = useState<string | null>(null);
  const [moduleNameDraft, setModuleNameDraft] = useState('');
  const [addingModuleToFolderId, setAddingModuleToFolderId] = useState<string | null>(
    null,
  );
  const [newFolderTitle, setNewFolderTitle] = useState('');
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);

  // Edit toolbar inline panels: new tab, hidden drawer, profiles/presets
  const [activeToolbarPanel, setActiveToolbarPanel] = useState<
    null | 'new-tab' | 'hidden' | 'profiles'
  >(null);
  const [newTabTitle, setNewTabTitle] = useState('');
  const [newTabIcon, setNewTabIcon] = useState('star');
  const [profileNameDraft, setProfileNameDraft] = useState('');

  // Native HTML5 drag-and-drop state (zero external libraries)
  const [draggedModule, setDraggedModule] = useState<{
    moduleId: string;
    sourceFolderId: string;
  } | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<{
    folderId: string;
    moduleId?: string;
    position?: 'before' | 'after';
  } | null>(null);
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  // Close inline toolbar panels when leaving edit mode
  useEffect(() => {
    if (!editMode) {
      setActiveToolbarPanel(null);
      setShowNewFolderForm(false);
      setRenamingFolderId(null);
      setRenamingModuleId(null);
      setAddingModuleToFolderId(null);
      setDraggedModule(null);
      setDragOverTarget(null);
      setDraggedFolderId(null);
      setDragOverFolderId(null);
      onDraggingModuleChange(null);
    }
  }, [editMode, onDraggingModuleChange]);

  // Sync forced expansions (when jumping from sidebar or in-app links)
  useEffect(() => {
    const keys = Object.keys(forceExpandedFolderIds).filter(
      (k) => forceExpandedFolderIds[k],
    );
    if (keys.length === 0) return;
    setExpandedFolders((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of keys) {
        if (next[id] !== true) {
          next[id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [forceExpandedFolderIds]);

  const isCompact = layout.uiDensity === 'compact';

  function isFolderExpanded(folder: WorkspaceFolder): boolean {
    if (expandedFolders[folder.id] !== undefined) {
      return expandedFolders[folder.id];
    }
    return !folder.collapsedByDefault;
  }

  function toggleFolderExpanded(folder: WorkspaceFolder) {
    const current = isFolderExpanded(folder);
    setExpandedFolders((prev) => ({
      ...prev,
      [folder.id]: !current,
    }));
  }

  if (!activeTab) {
    return (
      <section
        data-testid="workspace-empty-tabs"
        className="mx-auto max-w-[780px] px-4 py-12 sm:px-6"
      >
        <div className="rounded-2xl border border-white/10 bg-[#0F141F] p-7 text-center">
          <h2 className="text-lg font-bold text-white">
            Няма видими Workspace табове
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            Всички твои данни са 100% запазени. Отвори Workspace студиото, за да
            покажеш таб или да създадеш нов.
          </p>
          <button
            type="button"
            onClick={onOpenCustomizer}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Отвори Workspace Студио</span>
          </button>
        </div>
      </section>
    );
  }

  const allTabFolderOptions = layout.tabs
    .filter((t) => !t.hidden)
    .flatMap((t) =>
      t.folders.map((f) => ({
        tabId: t.id,
        folderId: f.id,
        label: `${t.title} → ${f.title}`,
      })),
    );

  function clearDragState() {
    setDraggedModule(null);
    setDragOverTarget(null);
    setDraggedFolderId(null);
    setDragOverFolderId(null);
    onDraggingModuleChange(null);
  }

  function resolveDraggedModuleId(e: React.DragEvent): string | null {
    if (draggedModule?.moduleId) return draggedModule.moduleId;
    if (draggingModuleId) return draggingModuleId;
    const fromCustom = e.dataTransfer?.getData(WORKSPACE_DND_MODULE_MIME);
    if (fromCustom && WORKSPACE_MODULE_MAP[fromCustom]) return fromCustom;
    const fromPlain = e.dataTransfer?.getData('text/plain');
    if (fromPlain && WORKSPACE_MODULE_MAP[fromPlain]) return fromPlain;
    return null;
  }

  function handleDropOnModule(
    e: React.DragEvent,
    targetFolderId: string,
    targetModuleId: string,
    targetIndex: number,
    position: 'before' | 'after' = 'before',
  ) {
    if (!activeTab) return;
    const modId = resolveDraggedModuleId(e);
    if (!modId) {
      clearDragState();
      return;
    }
    if (modId === targetModuleId) {
      clearDragState();
      return;
    }

    const folder = activeTab.folders.find((f) => f.id === targetFolderId);
    const sourceFolderId =
      draggedModule?.sourceFolderId ??
      activeTab.folders.find((f) => f.moduleIds.includes(modId))?.id ??
      '';

    if (sourceFolderId === targetFolderId && folder) {
      const fromIndex = folder.moduleIds.indexOf(modId);
      let insertIdx = position === 'after' ? targetIndex + 1 : targetIndex;
      if (fromIndex >= 0 && fromIndex < insertIdx) {
        insertIdx -= 1;
      }
      insertIdx = Math.max(0, Math.min(folder.moduleIds.length - 1, insertIdx));
      if (fromIndex >= 0 && fromIndex !== insertIdx) {
        onChangeLayout(
          reorderModuleInFolder(
            layout,
            activeTab.id,
            targetFolderId,
            fromIndex,
            insertIdx,
          ),
        );
      }
    } else {
      const insertIdx = position === 'after' ? targetIndex + 1 : targetIndex;
      onChangeLayout(
        moveModule(layout, modId, activeTab.id, targetFolderId, insertIdx),
        {
          toastMessage: `Преместено в „${folder?.title ?? 'папката'}“.`,
        },
      );
      setExpandedFolders((prev) => ({ ...prev, [targetFolderId]: true }));
    }
    clearDragState();
  }

  function handleDropOnFolder(e: React.DragEvent, targetFolderId: string) {
    if (!activeTab) return;
    // Check if dropping a folder to reorder folders
    const incomingFolderId =
      draggedFolderId || e.dataTransfer?.getData(WORKSPACE_DND_FOLDER_MIME);
    if (incomingFolderId && incomingFolderId !== targetFolderId) {
      const fromIdx = activeTab.folders.findIndex((f) => f.id === incomingFolderId);
      const toIdx = activeTab.folders.findIndex((f) => f.id === targetFolderId);
      if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
        onChangeLayout(
          reorderWorkspaceFolders(layout, activeTab.id, fromIdx, toIdx),
        );
      }
      clearDragState();
      return;
    }

    const modId = resolveDraggedModuleId(e);
    if (!modId) {
      clearDragState();
      return;
    }
    const targetFolder = activeTab.folders.find((f) => f.id === targetFolderId);
    onChangeLayout(moveModule(layout, modId, activeTab.id, targetFolderId), {
      toastMessage: targetFolder
        ? `Преместено в „${targetFolder.title}“.`
        : undefined,
    });
    setExpandedFolders((prev) => ({ ...prev, [targetFolderId]: true }));
    clearDragState();
  }

  const starterPresets = WORKSPACE_BUILTIN_PRESETS.slice(0, 3);
  const personalPresets = layout.presets ?? [];

  return (
    <div
      data-testid="workspace-view"
      data-workspace-tab-id={activeTab.id}
      data-workspace-density={layout.uiDensity ?? 'normal'}
      data-edit-mode={editMode ? 'true' : 'false'}
      className={`mx-auto w-full max-w-[1440px] transition-all ${
        isCompact
          ? 'space-y-3 px-2.5 py-3 sm:px-4 sm:py-4'
          : 'space-y-5 px-2.5 py-4 sm:px-4 sm:py-5'
      } ${
        editMode
          ? 'my-2 rounded-2xl ring-2 ring-[var(--accent)]/45 bg-[var(--accent)]/[0.02]'
          : ''
      }`}
    >
      {/* Режим на редакция — компактна жива лента с инструменти */}
      {editMode && (
        <div
          data-testid="workspace-edit-mode-banner"
          className="rounded-xl border border-[var(--accent)]/55 bg-[#0F1625] shadow-lg shadow-black/25"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]/20 text-[var(--accent-text)]">
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 text-xs font-bold text-white sm:text-[13px]">
                  <span>Подреди интерфейса · „{activeTab.title}“</span>
                  <span className="hidden md:inline text-[11px] font-normal text-slate-400">
                    Влачи карти между папки или директно върху горните табове
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="workspace-edit-new-tab-btn"
                aria-expanded={activeToolbarPanel === 'new-tab'}
                onClick={() =>
                  setActiveToolbarPanel((prev) =>
                    prev === 'new-tab' ? null : 'new-tab',
                  )
                }
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeToolbarPanel === 'new-tab'
                    ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-white'
                    : 'border-white/15 bg-[#131B2B] text-slate-200 hover:border-white/30 hover:text-white'
                }`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Нов таб</span>
              </button>

              <button
                type="button"
                data-testid="workspace-edit-new-folder-btn"
                onClick={() => {
                  setActiveToolbarPanel(null);
                  setShowNewFolderForm(true);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-[#131B2B] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Нова папка</span>
              </button>

              <button
                type="button"
                data-testid="workspace-edit-hidden-btn"
                aria-expanded={activeToolbarPanel === 'hidden'}
                onClick={() =>
                  setActiveToolbarPanel((prev) =>
                    prev === 'hidden' ? null : 'hidden',
                  )
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  activeToolbarPanel === 'hidden'
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                    : layout.hiddenModuleIds.length > 0
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-200 hover:border-amber-400/60'
                      : 'border-white/15 bg-[#131B2B] text-slate-200 hover:border-white/30 hover:text-white'
                }`}
              >
                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Скрити ({layout.hiddenModuleIds.length})</span>
              </button>

              <button
                type="button"
                data-testid="workspace-edit-profiles-btn"
                aria-expanded={activeToolbarPanel === 'profiles'}
                onClick={() =>
                  setActiveToolbarPanel((prev) =>
                    prev === 'profiles' ? null : 'profiles',
                  )
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeToolbarPanel === 'profiles'
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                    : 'border-white/15 bg-[#131B2B] text-slate-200 hover:border-white/30 hover:text-white'
                }`}
              >
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Запази / Профили</span>
              </button>

              <button
                type="button"
                data-testid="workspace-edit-open-studio-btn"
                onClick={onOpenCustomizer}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#131B2B] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Студио</span>
              </button>

              <button
                type="button"
                data-testid="workspace-edit-done-btn"
                onClick={onToggleEditMode}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Готово</span>
              </button>
            </div>
          </div>

          {/* Inline Panel 1: + Нов таб */}
          {activeToolbarPanel === 'new-tab' && (
            <form
              data-testid="workspace-edit-new-tab-panel"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTabTitle.trim()) return;
                const { layout: next, tabId } = addWorkspaceTab(
                  layout,
                  newTabTitle.trim(),
                  newTabIcon,
                );
                onChangeLayout(next, {
                  toastMessage: `Създаден е нов таб „${newTabTitle.trim()}“.`,
                });
                onSelectActiveTab(tabId);
                setNewTabTitle('');
                setActiveToolbarPanel(null);
              }}
              className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-[#0B101B] px-4 py-3 rounded-b-xl"
            >
              <input
                type="text"
                data-testid="workspace-edit-new-tab-input"
                value={newTabTitle}
                onChange={(e) => setNewTabTitle(e.target.value)}
                placeholder="Име на новия таб (напр. Сутрешен фокус)…"
                autoFocus
                className="h-8 min-w-[210px] flex-1 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
              />
              <select
                aria-label="Икона на новия таб"
                value={newTabIcon}
                onChange={(e) => setNewTabIcon(e.target.value)}
                className="h-8 rounded-lg border border-white/15 bg-[#131924] px-2.5 text-xs text-slate-200 focus:border-[var(--accent)] focus:outline-none"
              >
                {WORKSPACE_ICON_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                data-testid="workspace-edit-new-tab-submit"
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Създай таб</span>
              </button>
            </form>
          )}

          {/* Inline Panel 2: Скрити модули (0 RAM) */}
          {activeToolbarPanel === 'hidden' && (
            <div
              data-testid="workspace-edit-hidden-panel"
              className="border-t border-white/10 bg-[#0B101B] px-4 py-3 rounded-b-xl space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-200">
                  Скрити модули ({layout.hiddenModuleIds.length}) — не се зареждат в
                  паметта и не пускат фонови процеси
                </span>
                <button
                  type="button"
                  onClick={() => setActiveToolbarPanel(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Затвори
                </button>
              </div>
              {layout.hiddenModuleIds.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Няма скрити модули в момента. Кликни „Скрий“ на която и да е карта, за
                  да я изключиш от зареждането.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto pr-1">
                  {layout.hiddenModuleIds.map((hid) => {
                    const targetFolder = activeTab.folders[0];
                    return (
                      <button
                        key={hid}
                        type="button"
                        data-testid={`workspace-edit-restore-${hid}`}
                        onClick={() => {
                          if (targetFolder) {
                            onChangeLayout(
                              moveModule(layout, hid, activeTab.id, targetFolder.id),
                              {
                                toastMessage: `Модулът „${getEffectiveModuleTitle(
                                  layout,
                                  hid,
                                )}“ е върнат в „${targetFolder.title}“.`,
                              },
                            );
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [targetFolder.id]: true,
                            }));
                          } else {
                            const added = addWorkspaceFolder(
                              layout,
                              activeTab.id,
                              'Модули',
                            );
                            onChangeLayout(
                              moveModule(
                                added.layout,
                                hid,
                                activeTab.id,
                                added.folderId,
                              ),
                            );
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [added.folderId]: true,
                            }));
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#141C2B] px-2.5 py-1.5 text-xs text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white"
                      >
                        <Eye
                          className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{getEffectiveModuleTitle(layout, hid)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Inline Panel 3: Профили на интерфейса (1-клик превключване + запазване) */}
          {activeToolbarPanel === 'profiles' && (
            <div
              data-testid="workspace-edit-profiles-panel"
              className="border-t border-white/10 bg-[#0B101B] px-4 py-3.5 rounded-b-xl space-y-3"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!profileNameDraft.trim()) return;
                  const cleanName = profileNameDraft.trim();
                  const { layout: next } = saveWorkspacePreset(layout, cleanName);
                  onChangeLayout(next, {
                    toastMessage: `Профилът „${cleanName}“ е запазен в database.json.`,
                  });
                  setProfileNameDraft('');
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  data-testid="workspace-edit-profile-name-input"
                  value={profileNameDraft}
                  onChange={(e) => setProfileNameDraft(e.target.value)}
                  placeholder="Запази текущата подредба като профил (напр. Моят идеален изглед)…"
                  className="h-8 min-w-[240px] flex-1 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="workspace-edit-profile-save-btn"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)] whitespace-nowrap"
                >
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Запази като профил</span>
                </button>
              </form>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Готови шаблони (1 клик · без триене на данни)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {starterPresets.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      data-testid={`workspace-edit-builtin-preset-${bp.id}`}
                      onClick={() => {
                        const next = applyBuiltInWorkspacePreset(layout, bp.id);
                        onChangeLayout(next, {
                          prevLayout: layout,
                          undoLabel: `Приложен профил „${bp.name}“`,
                        });
                        if (next.defaultTabId) {
                          onSelectActiveTab(next.defaultTabId);
                        }
                      }}
                      className="flex flex-col items-start rounded-xl border border-white/10 bg-[#131B2B] p-2.5 text-left transition-colors hover:border-[var(--accent)] hover:bg-[#172136]"
                    >
                      <span className="text-xs font-bold text-white">{bp.name}</span>
                      <span className="mt-0.5 text-[11px] leading-snug text-slate-400 line-clamp-2">
                        {bp.description}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {personalPresets.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Твои запазени профили ({personalPresets.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {personalPresets.map((preset) => (
                      <div
                        key={preset.id}
                        data-testid={`workspace-edit-saved-preset-${preset.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#131B2B] p-1 pl-2.5"
                      >
                        <button
                          type="button"
                          data-testid={`workspace-edit-apply-preset-${preset.id}`}
                          onClick={() => {
                            const next = applyWorkspacePreset(layout, preset.id);
                            onChangeLayout(next, {
                              prevLayout: layout,
                              undoLabel: `Зареден профил „${preset.name}“`,
                            });
                            if (next.defaultTabId) {
                              onSelectActiveTab(next.defaultTabId);
                            }
                          }}
                          className="text-xs font-semibold text-slate-100 hover:text-[var(--accent-text)]"
                        >
                          {preset.name}
                        </button>
                        <span className="px-1 font-mono text-[10px] text-slate-500">
                          {preset.tabs.length}т
                        </span>
                        <button
                          type="button"
                          aria-label={`Изтрий профил ${preset.name}`}
                          onClick={() =>
                            onChangeLayout(
                              deleteWorkspacePreset(layout, preset.id),
                              {
                                toastMessage: `Профилът „${preset.name}“ е изтрит.`,
                              },
                            )
                          }
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-rose-300/80 hover:bg-rose-500/15 hover:text-rose-200"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Папки в активния таб */}
      {activeTab.folders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0F141F]/60 p-8 text-center">
          <p className="text-sm font-medium text-slate-300">
            Този таб все още няма папки.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                const { layout: next, folderId } = addWorkspaceFolder(
                  layout,
                  activeTab.id,
                  'Нова папка',
                );
                onChangeLayout(next);
                setExpandedFolders((prev) => ({ ...prev, [folderId]: true }));
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
            >
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
              <span>Създай папка</span>
            </button>
            <button
              type="button"
              onClick={onOpenCustomizer}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-3.5 text-xs font-medium text-slate-200 hover:border-white/30 hover:text-white"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Добави модули от Студио</span>
            </button>
          </div>
        </div>
      ) : (
        activeTab.folders.map((folder, folderIdx) => {
          const expanded = isFolderExpanded(folder);
          const visibleModuleIds = folder.moduleIds.filter(
            (id) =>
              WORKSPACE_MODULE_MAP[id] && !layout.hiddenModuleIds.includes(id),
          );
          const isTwoCol = folder.columns === 2;
          const isFolderModuleDropTarget =
            dragOverTarget?.folderId === folder.id && !dragOverTarget.moduleId;
          const isFolderReorderDropTarget =
            Boolean(draggedFolderId) &&
            draggedFolderId !== folder.id &&
            dragOverFolderId === folder.id;

          return (
            <section
              key={folder.id}
              data-testid={`workspace-folder-${folder.id}`}
              data-folder-expanded={expanded ? 'true' : 'false'}
              aria-label={folder.title}
              onDragOver={(e) => {
                if (!editMode) return;
                if (draggedFolderId && draggedFolderId !== folder.id) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverFolderId(folder.id);
                  return;
                }
                if (draggedModule || draggingModuleId) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverTarget({ folderId: folder.id });
                }
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                if (dragOverTarget?.folderId === folder.id && !dragOverTarget.moduleId) {
                  setDragOverTarget(null);
                }
                if (dragOverFolderId === folder.id) {
                  setDragOverFolderId(null);
                }
              }}
              onDrop={(e) => {
                if (!editMode) return;
                e.preventDefault();
                handleDropOnFolder(e, folder.id);
              }}
              className={`relative rounded-2xl border transition-all ${
                isFolderReorderDropTarget
                  ? 'border-sky-400 ring-2 ring-sky-400/40 bg-sky-500/10'
                  : isFolderModuleDropTarget
                    ? 'border-emerald-400 ring-2 ring-emerald-400/35 bg-emerald-500/[0.06]'
                    : 'border-white/10 bg-[#0C111B]/80'
              }`}
            >
              {isFolderReorderDropTarget && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1.5 left-4 right-4 h-1 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]"
                />
              )}

              {/* Заглавна лента на папката */}
              <div
                draggable={editMode && renamingFolderId !== folder.id}
                onDragStart={(e) => {
                  if (!editMode || renamingFolderId === folder.id) return;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData(WORKSPACE_DND_FOLDER_MIME, folder.id);
                  setDraggedFolderId(folder.id);
                }}
                onDragEnd={clearDragState}
                className={`flex flex-wrap items-center justify-between gap-2 ${
                  isCompact ? 'px-3 py-2' : 'px-4 py-3 sm:px-5'
                } ${expanded ? 'border-b border-white/[0.07]' : ''} ${
                  editMode ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {editMode && (
                    <GripVertical
                      className="h-4 w-4 text-slate-500 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <button
                    type="button"
                    data-testid={`workspace-folder-toggle-${folder.id}`}
                    aria-expanded={expanded}
                    aria-controls={`workspace-folder-body-${folder.id}`}
                    onClick={() => toggleFolderExpanded(folder)}
                    className="inline-flex min-h-[34px] items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  >
                    {expanded ? (
                      <ChevronDown
                        className="h-4 w-4 text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="h-4 w-4 text-[var(--accent-text)] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <WorkspaceIcon
                      name={folder.icon ?? 'folder'}
                      className="h-4 w-4 text-[var(--accent-text)] shrink-0"
                    />
                    {renamingFolderId === folder.id ? (
                      <span className="sr-only">{folder.title}</span>
                    ) : (
                      <span className="font-display text-sm font-bold text-white sm:text-[15px] truncate">
                        {folder.title}
                      </span>
                    )}
                  </button>

                  {renamingFolderId === folder.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onChangeLayout(
                          updateWorkspaceFolder(layout, activeTab.id, folder.id, {
                            title: folderNameDraft,
                          }),
                        );
                        setRenamingFolderId(null);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        aria-label="Ново име на папката"
                        value={folderNameDraft}
                        onChange={(e) => setFolderNameDraft(e.target.value)}
                        autoFocus
                        className="h-8 rounded-lg border border-[var(--accent)] bg-[#131924] px-2.5 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="inline-flex h-8 items-center rounded-lg bg-[var(--accent)] px-2.5 text-xs font-semibold text-[var(--accent-contrast)]"
                      >
                        Запази
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingFolderId(null)}
                        aria-label="Откажи преименуването"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </form>
                  )}

                  <span className="rounded-md border border-white/10 bg-[#131924] px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                    {visibleModuleIds.length}{' '}
                    {visibleModuleIds.length === 1 ? 'модул' : 'модула'}
                  </span>

                  {!expanded && visibleModuleIds.length > 0 && (
                    <span
                      data-testid={`workspace-folder-lazy-badge-${folder.id}`}
                      className="hidden sm:inline-flex items-center rounded-md border border-emerald-500/25 bg-emerald-950/30 px-2 py-0.5 text-[11px] font-medium text-emerald-300/90 whitespace-nowrap"
                    >
                      Сгъната · не е заредена в паметта
                    </span>
                  )}

                  {isFolderModuleDropTarget && (
                    <span className="inline-flex items-center rounded-md border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 whitespace-nowrap">
                      Пусни тук → в „{folder.title}“
                    </span>
                  )}
                </div>

                {/* Контроли в режим на редакция за папката */}
                {editMode && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`workspace-folder-cols-${folder.id}`}
                      onClick={() =>
                        onChangeLayout(
                          updateWorkspaceFolder(layout, activeTab.id, folder.id, {
                            columns: isTwoCol ? 1 : 2,
                          }),
                        )
                      }
                      title="Превключи 1 или 2 колони в папката"
                      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                        isTwoCol
                          ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-white'
                          : 'border-white/12 bg-[#131924] text-slate-300 hover:text-white'
                      }`}
                    >
                      {isTwoCol ? (
                        <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Rows2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{isTwoCol ? '2 кол.' : '1 кол.'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`workspace-folder-default-collapse-${folder.id}`}
                      aria-pressed={Boolean(folder.collapsedByDefault)}
                      onClick={() =>
                        onChangeLayout(
                          updateWorkspaceFolder(layout, activeTab.id, folder.id, {
                            collapsedByDefault: !folder.collapsedByDefault,
                          }),
                        )
                      }
                      title="При включване папката стартира сгъната и не монтира модулите до отваряне"
                      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                        folder.collapsedByDefault
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/12 bg-[#131924] text-slate-300 hover:text-white'
                      }`}
                    >
                      <span>
                        {folder.collapsedByDefault
                          ? 'Сгъната по подр.'
                          : 'Отворена по подр.'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRenamingFolderId(folder.id);
                        setFolderNameDraft(folder.title);
                      }}
                      aria-label={`Преименувай папка ${folder.title}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={folderIdx === 0}
                      onClick={() =>
                        onChangeLayout(
                          reorderWorkspaceFolders(
                            layout,
                            activeTab.id,
                            folderIdx,
                            folderIdx - 1,
                          ),
                        )
                      }
                      aria-label={`Премести папка ${folder.title} нагоре`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/12 bg-[#131924] text-slate-300 hover:text-white disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={folderIdx === activeTab.folders.length - 1}
                      onClick={() =>
                        onChangeLayout(
                          reorderWorkspaceFolders(
                            layout,
                            activeTab.id,
                            folderIdx,
                            folderIdx + 1,
                          ),
                        )
                      }
                      aria-label={`Премести папка ${folder.title} надолу`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/12 bg-[#131924] text-slate-300 hover:text-white disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    {layout.hiddenModuleIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setAddingModuleToFolderId((prev) =>
                            prev === folder.id ? null : folder.id,
                          )
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-sky-400/35 bg-sky-500/15 px-2 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Добави модул</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`workspace-folder-delete-${folder.id}`}
                      onClick={() =>
                        onChangeLayout(
                          deleteWorkspaceFolder(layout, activeTab.id, folder.id),
                          {
                            prevLayout: layout,
                            undoLabel: `Папка „${folder.title}“ е премахната (данните са запазени)`,
                          },
                        )
                      }
                      title="Премахни папката (модулите се преместват в Скрити, данните остават запазени)"
                      aria-label={`Премахни папка ${folder.title}`}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-rose-500/30 bg-rose-950/30 px-2 text-[11px] font-medium text-rose-300 hover:border-rose-400 hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Премахни</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Бърз избор на скрит модул за добавяне към папката */}
              {editMode &&
                addingModuleToFolderId === folder.id &&
                layout.hiddenModuleIds.length > 0 && (
                  <div className="border-b border-white/10 bg-[#101725] px-4 py-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-sky-200">
                        Добави скрит модул в „{folder.title}“:
                      </span>
                      <button
                        type="button"
                        onClick={() => setAddingModuleToFolderId(null)}
                        className="text-xs text-slate-400 hover:text-white"
                      >
                        Затвори
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {layout.hiddenModuleIds.map((hid) => (
                        <button
                          key={hid}
                          type="button"
                          onClick={() => {
                            onChangeLayout(
                              moveModule(layout, hid, activeTab.id, folder.id),
                            );
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [folder.id]: true,
                            }));
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#161E2E] px-2.5 py-1 text-xs text-slate-200 hover:border-[var(--accent)] hover:text-white"
                        >
                          <Plus
                            className="h-3 w-3 text-[var(--accent-text)]"
                            aria-hidden="true"
                          />
                          <span>{getEffectiveModuleTitle(layout, hid)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {/* ИСТИНСКО НЕЗАРЕЖДАНЕ: при сгъната папка не се монтира НИТО ЕДИН модул вътре */}
              {expanded && (
                <div
                  id={`workspace-folder-body-${folder.id}`}
                  className={isCompact ? 'p-2.5 sm:p-3' : 'p-2.5 sm:p-4'}
                >
                  {visibleModuleIds.length === 0 ? (
                    <div
                      data-testid={`workspace-empty-folder-dropzone-${folder.id}`}
                      className={`rounded-xl border border-dashed py-7 text-center text-xs transition-colors ${
                        isFolderModuleDropTarget
                          ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100 font-semibold'
                          : 'border-white/15 text-slate-400'
                      }`}
                    >
                      {isFolderModuleDropTarget
                        ? `Пусни модула тук, за да го добавиш в „${folder.title}“`
                        : 'Няма активни модули в тази папка.'}
                      {editMode && !isFolderModuleDropTarget
                        ? ' Провлачи карта тук с мишката или добави от „Скрити“.'
                        : ''}
                    </div>
                  ) : (
                    <div
                      className={`grid grid-cols-1 ${
                        isTwoCol ? 'xl:grid-cols-2' : ''
                      } ${isCompact ? 'gap-3' : 'gap-5'}`}
                    >
                      {visibleModuleIds.map((moduleId, modIdx) => {
                        const meta = WORKSPACE_MODULE_MAP[moduleId];
                        const effectiveTitle = getEffectiveModuleTitle(
                          layout,
                          moduleId,
                        );
                        const customTitleActive = Boolean(
                          layout.customTitles?.[moduleId]?.trim(),
                        );
                        const size = getEffectiveModuleSize(layout, moduleId);
                        const spanClass =
                          isTwoCol && size === 'full' ? 'xl:col-span-2' : 'xl:col-span-1';
                        const isDropOver =
                          dragOverTarget?.folderId === folder.id &&
                          dragOverTarget?.moduleId === moduleId;
                        const dropPosition = isDropOver
                          ? dragOverTarget?.position ?? 'before'
                          : null;
                        const isBeingDragged = draggedModule?.moduleId === moduleId;

                        return (
                          <div
                            key={moduleId}
                            data-testid={`workspace-module-slot-${moduleId}`}
                            data-workspace-module-id={moduleId}
                            data-module-size={size}
                            draggable={editMode && renamingModuleId !== moduleId}
                            onDragStart={(e) => {
                              if (!editMode || renamingModuleId === moduleId) return;
                              e.stopPropagation();
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData(
                                WORKSPACE_DND_MODULE_MIME,
                                moduleId,
                              );
                              e.dataTransfer.setData('text/plain', moduleId);
                              setDraggedModule({
                                moduleId,
                                sourceFolderId: folder.id,
                              });
                              onDraggingModuleChange(moduleId);
                            }}
                            onDragEnd={clearDragState}
                            onDragOver={(e) => {
                              if (!editMode || (!draggedModule && !draggingModuleId)) {
                                return;
                              }
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = 'move';
                              const rect = e.currentTarget.getBoundingClientRect();
                              const pos: 'before' | 'after' =
                                e.clientY > rect.top + rect.height / 2
                                  ? 'after'
                                  : 'before';
                              setDragOverTarget({
                                folderId: folder.id,
                                moduleId,
                                position: pos,
                              });
                            }}
                            onDrop={(e) => {
                              if (!editMode || (!draggedModule && !draggingModuleId)) {
                                return;
                              }
                              e.preventDefault();
                              e.stopPropagation();
                              const pos =
                                dragOverTarget?.moduleId === moduleId
                                  ? dragOverTarget.position ?? 'before'
                                  : 'before';
                              handleDropOnModule(e, folder.id, moduleId, modIdx, pos);
                            }}
                            className={`relative min-w-0 ${spanClass} ${
                              editMode
                                ? `rounded-2xl border p-2.5 transition-all ${
                                    isBeingDragged
                                      ? 'opacity-50 border-dashed border-[var(--accent)]'
                                      : isDropOver
                                        ? 'border-emerald-400/80 bg-emerald-500/[0.06]'
                                        : 'border-white/15 bg-[#101624]/80 hover:border-white/25'
                                  }`
                                : ''
                            }`}
                          >
                            {/* Ясна синя/зелена линия за drop позиция */}
                            {dropPosition === 'before' && (
                              <div
                                data-testid={`workspace-drop-line-before-${moduleId}`}
                                aria-hidden="true"
                                className="pointer-events-none absolute -top-2 left-2 right-2 z-20 h-1 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]"
                              />
                            )}
                            {dropPosition === 'after' && (
                              <div
                                data-testid={`workspace-drop-line-after-${moduleId}`}
                                aria-hidden="true"
                                className="pointer-events-none absolute -bottom-2 left-2 right-2 z-20 h-1 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]"
                              />
                            )}

                            {/* Заглавна лента: видима при Редакция ИЛИ при ръчно преименуван модул */}
                            {(editMode || customTitleActive) && (
                              <div
                                data-testid={`workspace-module-header-${moduleId}`}
                                className={`mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 ${
                                  editMode
                                    ? 'border-white/15 bg-[#141C2B]'
                                    : 'border-white/[0.08] bg-[#111723]'
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  {editMode && (
                                    <span
                                      title="Хвани и провлачи картата в друга папка или върху таб горе"
                                      className="inline-flex items-center text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                                    >
                                      <GripVertical
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                      />
                                    </span>
                                  )}
                                  {renamingModuleId === moduleId ? (
                                    <form
                                      onSubmit={(e) => {
                                        e.preventDefault();
                                        onChangeLayout(
                                          setModuleCustomTitle(
                                            layout,
                                            moduleId,
                                            moduleNameDraft,
                                          ),
                                        );
                                        setRenamingModuleId(null);
                                      }}
                                      className="flex flex-wrap items-center gap-1.5"
                                    >
                                      <input
                                        type="text"
                                        data-testid={`workspace-module-rename-input-${moduleId}`}
                                        aria-label="Персонално име на модула"
                                        value={moduleNameDraft}
                                        onChange={(e) =>
                                          setModuleNameDraft(e.target.value)
                                        }
                                        autoFocus
                                        className="h-7 rounded-md border border-[var(--accent)] bg-[#0C111B] px-2 text-xs text-white focus:outline-none"
                                      />
                                      <button
                                        type="submit"
                                        data-testid={`workspace-module-rename-save-${moduleId}`}
                                        className="inline-flex h-7 items-center rounded-md bg-[var(--accent)] px-2 text-[11px] font-semibold text-[var(--accent-contrast)]"
                                      >
                                        ОК
                                      </button>
                                      {customTitleActive && meta && (
                                        <button
                                          type="button"
                                          title={`Върни оригиналното име „${meta.defaultTitle}“`}
                                          onClick={() => {
                                            onChangeLayout(
                                              setModuleCustomTitle(
                                                layout,
                                                moduleId,
                                                '',
                                              ),
                                            );
                                            setRenamingModuleId(null);
                                          }}
                                          className="inline-flex h-7 items-center gap-1 rounded-md border border-white/15 bg-[#0C111B] px-2 text-[11px] text-slate-300 hover:text-white"
                                        >
                                          <RotateCcw
                                            className="h-3 w-3"
                                            aria-hidden="true"
                                          />
                                          <span>Оригинално</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setRenamingModuleId(null)}
                                        aria-label="Откажи"
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:text-white"
                                      >
                                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </form>
                                  ) : (
                                    <span
                                      data-testid={`workspace-module-title-${moduleId}`}
                                      className="truncate text-xs font-semibold text-slate-100"
                                    >
                                      {effectiveTitle}
                                    </span>
                                  )}
                                </div>

                                {editMode && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={modIdx === 0}
                                      onClick={() =>
                                        onChangeLayout(
                                          reorderModuleInFolder(
                                            layout,
                                            activeTab.id,
                                            folder.id,
                                            modIdx,
                                            modIdx - 1,
                                          ),
                                        )
                                      }
                                      aria-label={`Премести ${effectiveTitle} нагоре`}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0D131F] text-slate-300 hover:text-white disabled:opacity-35"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={modIdx === visibleModuleIds.length - 1}
                                      onClick={() =>
                                        onChangeLayout(
                                          reorderModuleInFolder(
                                            layout,
                                            activeTab.id,
                                            folder.id,
                                            modIdx,
                                            modIdx + 1,
                                          ),
                                        )
                                      }
                                      aria-label={`Премести ${effectiveTitle} надолу`}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0D131F] text-slate-300 hover:text-white disabled:opacity-35"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>

                                    <button
                                      type="button"
                                      data-testid={`workspace-module-size-btn-${moduleId}`}
                                      onClick={() => {
                                        const nextSize = size === 'full' ? 'half' : 'full';
                                        let next = setModuleSize(
                                          layout,
                                          moduleId,
                                          nextSize,
                                        );
                                        if (nextSize === 'half' && folder.columns !== 2) {
                                          next = updateWorkspaceFolder(
                                            next,
                                            activeTab.id,
                                            folder.id,
                                            { columns: 2 },
                                          );
                                        }
                                        onChangeLayout(next);
                                      }}
                                      title={
                                        size === 'full'
                                          ? 'Смени на половин ширина (2 кол.)'
                                          : 'Смени на цяла ширина (1 кол.)'
                                      }
                                      className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-[#0D131F] px-2 text-[11px] font-medium text-slate-200 hover:border-white/25 hover:text-white"
                                    >
                                      {size === 'full' ? (
                                        <Minimize2 className="h-3 w-3" aria-hidden="true" />
                                      ) : (
                                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                                      )}
                                      <span>{size === 'full' ? 'Цяла' : '1/2'}</span>
                                    </button>

                                    <button
                                      type="button"
                                      data-testid={`workspace-module-rename-btn-${moduleId}`}
                                      onClick={() => {
                                        setRenamingModuleId(moduleId);
                                        setModuleNameDraft(effectiveTitle);
                                      }}
                                      aria-label={`Преименувай ${effectiveTitle}`}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#0D131F] text-slate-300 hover:text-white"
                                    >
                                      <Pencil className="h-3 w-3" aria-hidden="true" />
                                    </button>

                                    {allTabFolderOptions.length > 1 && (
                                      <label className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0D131F] pl-1.5 text-[11px] text-slate-400">
                                        <FolderInput
                                          className="h-3 w-3 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <select
                                          data-testid={`workspace-module-move-select-${moduleId}`}
                                          aria-label={`Премести ${effectiveTitle} в друга папка`}
                                          value={`${activeTab.id}::${folder.id}`}
                                          onChange={(e) => {
                                            const [destTabId, destFolderId] =
                                              e.target.value.split('::');
                                            if (destTabId && destFolderId) {
                                              const opt = allTabFolderOptions.find(
                                                (o) =>
                                                  o.tabId === destTabId &&
                                                  o.folderId === destFolderId,
                                              );
                                              onChangeLayout(
                                                moveModule(
                                                  layout,
                                                  moduleId,
                                                  destTabId,
                                                  destFolderId,
                                                ),
                                                {
                                                  prevLayout: layout,
                                                  undoLabel: opt
                                                    ? `Преместено в „${opt.label}“`
                                                    : 'Модулът е преместен',
                                                },
                                              );
                                            }
                                          }}
                                          className="h-7 max-w-[150px] bg-transparent pr-1.5 text-[11px] text-slate-200 focus:outline-none"
                                        >
                                          {allTabFolderOptions.map((opt) => (
                                            <option
                                              key={`${opt.tabId}::${opt.folderId}`}
                                              value={`${opt.tabId}::${opt.folderId}`}
                                              className="bg-[#0D131F] text-slate-100"
                                            >
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                    )}

                                    <button
                                      type="button"
                                      data-testid={`workspace-module-hide-btn-${moduleId}`}
                                      onClick={() =>
                                        onChangeLayout(hideModule(layout, moduleId), {
                                          prevLayout: layout,
                                          undoLabel: 'Скрито (не се зарежда)',
                                        })
                                      }
                                      title="Скрий модула (не се зарежда в паметта; данните се пазят)"
                                      aria-label={`Скрий модула ${effectiveTitle}`}
                                      className="inline-flex h-7 items-center gap-1 rounded-md border border-rose-500/30 bg-rose-950/30 px-2 text-[11px] font-medium text-rose-200 hover:border-rose-400"
                                    >
                                      <EyeOff className="h-3 w-3" aria-hidden="true" />
                                      <span>Скрий</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Истински монтиран модул */}
                            <WorkspaceModuleRenderer
                              moduleId={moduleId}
                              ctx={moduleCtx}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })
      )}

      {/* Добавяне на нова папка в Режим на редакция */}
      {editMode && (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#0F141F]/60 p-4">
          {showNewFolderForm ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFolderTitle.trim()) return;
                const { layout: next, folderId } = addWorkspaceFolder(
                  layout,
                  activeTab.id,
                  newFolderTitle.trim(),
                );
                onChangeLayout(next, {
                  toastMessage: `Създадена е папка „${newFolderTitle.trim()}“.`,
                });
                setExpandedFolders((prev) => ({ ...prev, [folderId]: true }));
                setNewFolderTitle('');
                setShowNewFolderForm(false);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                data-testid="workspace-new-folder-input"
                value={newFolderTitle}
                onChange={(e) => setNewFolderTitle(e.target.value)}
                placeholder="Име на новата папка (напр. Сутрешни Vitals)…"
                autoFocus
                className="h-9 min-w-[220px] flex-1 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="workspace-new-folder-submit"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)]"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Създай папка</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNewFolderForm(false)}
                className="inline-flex h-9 items-center rounded-lg border border-white/12 bg-[#131924] px-3 text-xs text-slate-300 hover:text-white"
              >
                Отказ
              </button>
            </form>
          ) : (
            <button
              type="button"
              data-testid="workspace-add-folder-trigger"
              onClick={() => setShowNewFolderForm(true)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 transition-colors hover:text-white"
            >
              <FolderPlus
                className="h-4 w-4 text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <span>Добави нова папка в „{activeTab.title}“</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
