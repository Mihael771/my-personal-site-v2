import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  Compass,
  History,
  LayoutGrid,
  Pencil,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { CloudSyncStatus } from '../services/storageService';
import type { ThemeAccent, WorkspaceLayoutConfig } from '../types/fitness';
import { THEME_ACCENTS } from '../utils/fitnessMath';
import {
  MAIN_MENU_ITEMS,
  MORE_MENU_ITEMS,
  getBreadcrumbsForLocation,
  getLocationHash,
  getLocationKey,
  getLocationLabel,
  normalizeLocation,
  type NavLocation,
} from '../utils/navigation';
import { PWAInstallButton } from './PWAInstallButton';
import {
  DEFAULT_FEATURE_TOGGLES,
  countEnabledFeatures,
  isPageEnabled,
  type ResolvedFeatureToggles,
} from '../utils/moduleToggleManager';
import {
  getVisibleWorkspaceTabs,
  getWorkspaceStats,
} from '../utils/workspaceLayoutEngine';
import { WorkspaceIcon } from './WorkspaceIcon';
import {
  WORKSPACE_DND_MODULE_MIME,
  WORKSPACE_DND_TAB_MIME,
} from './WorkspaceView';

interface HeaderBarProps {
  activeLocation: NavLocation;
  previousLocation: NavLocation | null;
  onNavigateLocation: (location: NavLocation) => void;
  themeAccent: ThemeAccent;
  onThemeChange: (accent: ThemeAccent) => void;
  cloudSyncStatus?: CloudSyncStatus;
  onOpenCloudSync?: () => void;
  onOpenLegend?: () => void;
  emergencyResetActive?: boolean;
  onToggleEmergencyReset?: () => void;
  featureToggles?: ResolvedFeatureToggles;
  onOpenModuleControlCenter?: () => void;
  workspaceLayout?: WorkspaceLayoutConfig;
  activeWorkspaceTabId?: string | null;
  onSelectWorkspaceTab?: (tabId: string) => void;
  workspaceEditMode?: boolean;
  onToggleWorkspaceEditMode?: () => void;
  onOpenWorkspaceStudio?: () => void;
  draggingModuleId?: string | null;
  onDropModuleOnTab?: (moduleId: string, targetTabId: string) => void;
  onReorderWorkspaceTabs?: (fromTabId: string, toTabId: string) => void;
}

const MORE_GROUP_LABELS: Record<'training' | 'tools' | 'data', string> = {
  training: 'Тренировки и стандарти',
  tools: 'Допълнителни инструменти',
  data: 'Тяло, календар и данни',
};

export function HeaderBar({
  activeLocation,
  previousLocation,
  onNavigateLocation,
  themeAccent,
  onThemeChange,
  cloudSyncStatus = 'unconfigured',
  onOpenCloudSync,
  onOpenLegend,
  emergencyResetActive = false,
  onToggleEmergencyReset,
  featureToggles = DEFAULT_FEATURE_TOGGLES,
  onOpenModuleControlCenter,
  workspaceLayout,
  activeWorkspaceTabId = null,
  onSelectWorkspaceTab,
  workspaceEditMode = false,
  onToggleWorkspaceEditMode,
  onOpenWorkspaceStudio,
  draggingModuleId = null,
  onDropModuleOnTab,
  onReorderWorkspaceTabs,
}: HeaderBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [dropTargetTabId, setDropTargetTabId] = useState<string | null>(null);
  const [dropTargetKind, setDropTargetKind] = useState<'tab' | 'module' | null>(null);
  const moreRef = useRef<HTMLDivElement | null>(null);

  const normalizedActive = normalizeLocation(activeLocation);
  const activeKey = getLocationKey(normalizedActive);
  const breadcrumbs = getBreadcrumbsForLocation(normalizedActive);
  const featureCounts = countEnabledFeatures(featureToggles);

  const useWorkspaceNav = Boolean(workspaceLayout && onSelectWorkspaceTab);
  const visibleWorkspaceTabs = workspaceLayout
    ? getVisibleWorkspaceTabs(workspaceLayout)
    : [];
  const activeWorkspaceTab =
    visibleWorkspaceTabs.find((t) => t.id === activeWorkspaceTabId) ??
    visibleWorkspaceTabs[0] ??
    null;
  const workspaceStats = workspaceLayout
    ? getWorkspaceStats(workspaceLayout)
    : null;

  const visibleMainMenuItems = MAIN_MENU_ITEMS.filter(
    (item) =>
      item.id !== 'male-health' &&
      isPageEnabled(item.location.page, featureToggles),
  );
  const visibleMoreMenuItems = MORE_MENU_ITEMS.filter((item) =>
    isPageEnabled(item.location.page, featureToggles),
  );

  const isMoreActive = visibleMoreMenuItems.some(
    (item) => getLocationKey(item.location) === activeKey,
  );

  const canShowPrevious =
    !useWorkspaceNav &&
    previousLocation !== null &&
    getLocationKey(previousLocation) !== activeKey;

  useEffect(() => {
    if (!moreOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMoreOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreOpen]);

  function isMainItemActive(
    id: 'home' | 'coach' | 'analysis' | 'male-health' | 'live-coach',
  ): boolean {
    if (id === 'home') return normalizedActive.page === 'checkin';
    if (id === 'coach') return normalizedActive.page === 'coach';
    if (id === 'male-health') return normalizedActive.page === 'male-health';
    if (id === 'live-coach') return normalizedActive.page === 'live-coach';
    return normalizedActive.page === 'analysis' && !isMoreActive;
  }

  const syncBtnLabel =
    cloudSyncStatus === 'synced'
      ? 'Синхронизирано'
      : cloudSyncStatus === 'syncing'
        ? 'Синхронизиране…'
        : cloudSyncStatus === 'offline'
          ? 'Офлайн'
          : cloudSyncStatus === 'error'
            ? 'Грешка облак'
            : 'Синхронизация';

  const syncBtnStyle =
    cloudSyncStatus === 'synced'
      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200 hover:border-emerald-400 hover:text-white'
      : cloudSyncStatus === 'error'
        ? 'border-rose-500/40 bg-rose-950/30 text-rose-200 hover:border-rose-400 hover:text-white'
        : cloudSyncStatus === 'offline'
          ? 'border-amber-500/40 bg-amber-950/30 text-amber-200 hover:border-amber-400 hover:text-white'
          : 'border-white/15 bg-[#131924] text-slate-200 hover:border-[var(--accent)] hover:text-white';

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0F17]/95 backdrop-blur-sm">
      {/* Постоянна горна навигационна лента */}
      <div className="mx-auto flex max-w-[1560px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5 xl:flex-nowrap">
        {/* Ляво: Лого + Персонализирани Workspace табове */}
        <div className="flex min-w-0 w-full flex-wrap items-center justify-between gap-2 md:w-auto md:flex-nowrap md:justify-start sm:gap-2.5">
          <div className="flex items-center justify-between gap-2 w-full md:w-auto shrink-0">
            <a
              href={
                useWorkspaceNav && visibleWorkspaceTabs[0]
                  ? `#/ws/${encodeURIComponent(visibleWorkspaceTabs[0].id)}`
                  : '#/checkin'
              }
              onClick={(e) => {
                e.preventDefault();
                if (useWorkspaceNav && visibleWorkspaceTabs[0]) {
                  onSelectWorkspaceTab?.(
                    workspaceLayout?.defaultTabId &&
                      visibleWorkspaceTabs.some(
                        (t) => t.id === workspaceLayout.defaultTabId,
                      )
                      ? workspaceLayout.defaultTabId
                      : visibleWorkspaceTabs[0].id,
                  );
                } else {
                  onNavigateLocation({ page: 'checkin' });
                }
              }}
              className="inline-flex min-h-[44px] items-center font-display text-base font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 mr-1 md:min-h-0 sm:text-lg"
            >
              ФизиоПрогрес
            </a>

            {/* Мобилни бързи бутони горе вдясно */}
            <div className="flex items-center gap-1.5 md:hidden">
              {onOpenWorkspaceStudio && (
                <button
                  type="button"
                  data-testid="open-workspace-studio-btn-mobile"
                  onClick={onOpenWorkspaceStudio}
                  aria-label="Workspace Студио — Персонализирай табове и модули"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white whitespace-nowrap shrink-0"
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Workspace</span>
                </button>
              )}
              {onToggleWorkspaceEditMode && (
                <button
                  type="button"
                  data-testid="workspace-edit-mode-btn-mobile"
                  aria-pressed={workspaceEditMode}
                  onClick={onToggleWorkspaceEditMode}
                  aria-label="Режим на редакция на подредбата"
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    workspaceEditMode
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'border-white/15 bg-[#131924] text-slate-200'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              )}
              <PWAInstallButton />
              {onOpenCloudSync && (
                <button
                  type="button"
                  data-testid="nav-cloud-sync-btn-mobile"
                  onClick={onOpenCloudSync}
                  aria-label="Синхронизация и бекъп"
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${syncBtnStyle}`}
                >
                  {cloudSyncStatus === 'syncing' ? (
                    <RefreshCw
                      className="h-3.5 w-3.5 animate-spin shrink-0"
                      aria-hidden="true"
                    />
                  ) : cloudSyncStatus === 'offline' ? (
                    <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Cloud className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {cloudSyncStatus === 'synced'
                      ? 'Синхр.'
                      : cloudSyncStatus === 'offline'
                        ? 'Офлайн'
                        : 'Облак'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <nav
            aria-label="Основна навигация"
            className="flex min-w-0 w-full items-center gap-1 overflow-x-auto pb-0.5 md:w-auto md:pb-0"
          >
            {useWorkspaceNav ? (
              visibleWorkspaceTabs.map((tab) => {
                const active = activeWorkspaceTab?.id === tab.id;
                const isModuleDropOver =
                  dropTargetTabId === tab.id && dropTargetKind === 'module';
                const isTabReorderOver =
                  dropTargetTabId === tab.id &&
                  dropTargetKind === 'tab' &&
                  draggedTabId !== tab.id;
                const isDraggingAnyModule = Boolean(draggingModuleId);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`workspace-nav-tab-${tab.id}`}
                    data-tab-drop-active={isModuleDropOver ? 'true' : 'false'}
                    aria-current={active ? 'page' : undefined}
                    draggable={workspaceEditMode}
                    onDragStart={(e) => {
                      if (!workspaceEditMode) return;
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData(WORKSPACE_DND_TAB_MIME, tab.id);
                      setDraggedTabId(tab.id);
                    }}
                    onDragEnd={() => {
                      setDraggedTabId(null);
                      setDropTargetTabId(null);
                      setDropTargetKind(null);
                    }}
                    onDragOver={(e) => {
                      if (!workspaceEditMode) return;
                      const isTabDrag =
                        Boolean(draggedTabId) ||
                        e.dataTransfer.types.includes(WORKSPACE_DND_TAB_MIME);
                      const isModDrag =
                        isDraggingAnyModule ||
                        e.dataTransfer.types.includes(WORKSPACE_DND_MODULE_MIME) ||
                        e.dataTransfer.types.includes('text/plain');
                      if (isTabDrag && draggedTabId !== tab.id) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setDropTargetTabId(tab.id);
                        setDropTargetKind('tab');
                      } else if (isModDrag) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setDropTargetTabId(tab.id);
                        setDropTargetKind('module');
                      }
                    }}
                    onDragLeave={() => {
                      if (dropTargetTabId === tab.id) {
                        setDropTargetTabId(null);
                        setDropTargetKind(null);
                      }
                    }}
                    onDrop={(e) => {
                      if (!workspaceEditMode) return;
                      e.preventDefault();
                      const incomingTabId =
                        draggedTabId || e.dataTransfer.getData(WORKSPACE_DND_TAB_MIME);
                      if (incomingTabId && incomingTabId !== tab.id) {
                        onReorderWorkspaceTabs?.(incomingTabId, tab.id);
                      } else {
                        const incomingModId =
                          draggingModuleId ||
                          e.dataTransfer.getData(WORKSPACE_DND_MODULE_MIME) ||
                          e.dataTransfer.getData('text/plain');
                        if (incomingModId) {
                          onDropModuleOnTab?.(incomingModId, tab.id);
                        }
                      }
                      setDraggedTabId(null);
                      setDropTargetTabId(null);
                      setDropTargetKind(null);
                    }}
                    onClick={() => onSelectWorkspaceTab?.(tab.id)}
                    title={
                      workspaceEditMode
                        ? `Влачи за пренареждане или пусни карта тук, за да я преместиш в „${tab.title}“`
                        : tab.title
                    }
                    className={`relative inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 md:min-h-[34px] md:h-9 ${
                      isModuleDropOver
                        ? 'bg-emerald-500/25 text-emerald-100 ring-2 ring-emerald-400'
                        : isTabReorderOver
                          ? 'bg-sky-500/20 text-white ring-2 ring-sky-400'
                          : isDraggingAnyModule && workspaceEditMode
                            ? active
                              ? 'bg-[var(--accent)] text-[var(--accent-contrast)] ring-1 ring-emerald-400/50'
                              : 'border border-dashed border-emerald-400/45 bg-emerald-500/[0.06] text-emerald-200 hover:bg-emerald-500/15'
                            : active
                              ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                              : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                    } ${workspaceEditMode ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  >
                    {isTabReorderOver && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -left-1 top-1 bottom-1 w-1 rounded-full bg-sky-400"
                      />
                    )}
                    <WorkspaceIcon name={tab.icon} className="h-3.5 w-3.5 shrink-0" />
                    <span>{tab.title}</span>
                  </button>
                );
              })
            ) : (
              <>
                {visibleMainMenuItems.map((item) => {
                  const active = isMainItemActive(item.id);
                  return (
                    <a
                      key={item.id}
                      href={getLocationHash(item.location)}
                      data-testid={`main-nav-${item.id}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        setMoreOpen(false);
                        onNavigateLocation(item.location);
                      }}
                      className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 md:min-h-[36px] md:flex-none md:h-9 sm:text-[13px] ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span aria-hidden="true">{item.emoji}</span>
                      <span className="hidden md:inline">{item.shortLabel}</span>
                      <span className="md:hidden">
                        {item.id === 'home'
                          ? 'Начало'
                          : item.id === 'coach'
                            ? 'Треньор'
                            : item.id === 'live-coach'
                              ? 'AI Коуч'
                              : 'Анализи'}
                      </span>
                    </a>
                  );
                })}

                {/* Компактно падащо меню „Още ▾“ */}
                <div ref={moreRef} className="relative shrink-0">
                  <button
                    type="button"
                    data-testid="nav-more-button"
                    aria-expanded={moreOpen}
                    aria-haspopup="menu"
                    onClick={() => setMoreOpen((prev) => !prev)}
                    className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 md:min-h-[36px] md:h-9 sm:text-[13px] ${
                      isMoreActive || moreOpen
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-white'
                        : 'border-white/12 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span>Още</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        moreOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {moreOpen && (
                    <div
                      role="menu"
                      data-testid="nav-more-menu"
                      className="fixed left-3 right-3 top-[116px] z-50 rounded-xl border border-white/15 bg-[#0F141F] p-2 shadow-2xl md:absolute md:left-0 md:right-auto md:top-11 md:w-64"
                    >
                      {(['training', 'tools', 'data'] as const).map((group, gIdx) => {
                        const groupItems = visibleMoreMenuItems.filter(
                          (i) => i.group === group,
                        );
                        if (groupItems.length === 0) return null;
                        return (
                          <div
                            key={group}
                            className={gIdx > 0 ? 'mt-2 border-t border-white/10 pt-2' : ''}
                          >
                            <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                              {MORE_GROUP_LABELS[group]}
                            </div>
                            <div className="space-y-0.5">
                              {groupItems.map((item) => {
                                const itemActive =
                                  getLocationKey(item.location) === activeKey;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    role="menuitem"
                                    data-testid={`more-nav-${item.id}`}
                                    onClick={() => {
                                      setMoreOpen(false);
                                      onNavigateLocation(item.location);
                                    }}
                                    className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors md:min-h-[34px] ${
                                      itemActive
                                        ? 'bg-[var(--accent)]/20 text-white font-semibold'
                                        : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                                    }`}
                                  >
                                    <span>{item.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </nav>
        </div>

        {/* Дясно (Десктоп + таблет): Редакция + Workspace + Контрол + Облак + Тема */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          {canShowPrevious && previousLocation && (
            <button
              type="button"
              data-testid="nav-previous-location-btn"
              onClick={() => onNavigateLocation(previousLocation)}
              title={`Върни се към ${getLocationLabel(previousLocation)}`}
              className="inline-flex h-9 max-w-[200px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white"
            >
              <History
                className="h-3.5 w-3.5 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">
                Последно: {getLocationLabel(previousLocation)}
              </span>
            </button>
          )}

          {onToggleWorkspaceEditMode && (
            <button
              type="button"
              data-testid="workspace-edit-mode-btn"
              aria-pressed={workspaceEditMode}
              onClick={onToggleWorkspaceEditMode}
              title="Пренареди модули, папки и табове с влачене, смени колони, преименувай или скрий директно на екрана"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                workspaceEditMode
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)] ring-2 ring-[var(--accent)]/35'
                  : 'border-white/15 bg-[#131924] text-slate-200 hover:border-[var(--accent)] hover:text-white'
              }`}
            >
              <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {workspaceEditMode ? 'Редакция: ВКЛ' : 'Подреди интерфейса'}
              </span>
            </button>
          )}

          {onOpenWorkspaceStudio && (
            <button
              type="button"
              data-testid="open-workspace-studio-btn"
              onClick={onOpenWorkspaceStudio}
              title="Управление на табове, папки, скрити модули и пресети"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                workspaceStats && workspaceStats.hiddenModules > 0
                  ? 'border-[var(--accent)]/60 bg-[var(--accent)]/15 text-white hover:bg-[var(--accent)]/25'
                  : 'border-white/15 bg-[#131924] text-slate-200 hover:border-[var(--accent)] hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Workspace
                {workspaceStats
                  ? ` (${workspaceStats.activePlacedModules}/${workspaceStats.totalCatalogModules})`
                  : ''}
              </span>
            </button>
          )}

          {onOpenModuleControlCenter && (
            <button
              type="button"
              data-testid="open-module-control-center-btn"
              onClick={onOpenModuleControlCenter}
              title="AI функции, квоти и избирателно почистване на знания"
              aria-label="AI Контрол и почистване на знания"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                featureCounts.enabledTotal < featureCounts.total
                  ? 'border-sky-400/50 bg-sky-500/15 text-white hover:bg-sky-500/25'
                  : 'border-white/15 bg-[#131924] text-slate-200 hover:border-[var(--accent)] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden 2xl:inline">AI Контрол</span>
            </button>
          )}

          <PWAInstallButton />

          {onOpenCloudSync && (
            <button
              type="button"
              data-testid="nav-cloud-sync-btn"
              onClick={onOpenCloudSync}
              title="Настройки за GitHub Gist синхронизация и JSON бекъп"
              aria-label="Синхронизация и бекъп"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${syncBtnStyle}`}
            >
              {cloudSyncStatus === 'syncing' ? (
                <RefreshCw
                  className="h-3.5 w-3.5 animate-spin shrink-0"
                  aria-hidden="true"
                />
              ) : cloudSyncStatus === 'offline' ? (
                <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Cloud className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden 2xl:inline">{syncBtnLabel}</span>
            </button>
          )}

          <select
            id="theme-accent-select"
            aria-label="Цвят на темата"
            value={themeAccent}
            onChange={(e) => onThemeChange(e.target.value as ThemeAccent)}
            className="h-9 rounded-lg border border-white/15 bg-[#131924] px-2 text-xs font-medium text-slate-100 transition-colors hover:border-white/30"
          >
            {THEME_ACCENTS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Кликаема пътека (Breadcrumbs) + мобилен бутон „Легенда“ */}
      <div className="border-t border-white/[0.06] bg-[#0D121C]">
        <nav
          aria-label="Пътека на навигацията"
          data-testid="breadcrumbs-bar"
          className="mx-auto flex max-w-[1560px] flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-1.5 text-xs sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-2">
            {onOpenLegend && (
              <button
                type="button"
                data-testid="mobile-legend-open-btn"
                onClick={onOpenLegend}
                aria-label="Отвори легендата с функциите"
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#131924] px-2.5 text-xs font-semibold text-white transition-colors hover:border-[var(--accent)] whitespace-nowrap shrink-0 lg:hidden"
              >
                <Compass
                  className="h-3.5 w-3.5 text-[var(--accent-text)] shrink-0"
                  aria-hidden="true"
                />
                <span>Легенда</span>
              </button>
            )}

            <div className="flex min-w-0 items-center gap-1.5">
              {useWorkspaceNav && activeWorkspaceTab ? (
                <>
                  <span className="hidden sm:inline text-slate-400">Workspace</span>
                  <ChevronRight
                    className="hidden sm:inline h-3.5 w-3.5 text-slate-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate font-semibold text-white">
                    {activeWorkspaceTab.title}
                  </span>
                  {workspaceStats && workspaceStats.hiddenModules > 0 && (
                    <span className="ml-1 hidden sm:inline text-[11px] text-emerald-300/80 whitespace-nowrap">
                      · {workspaceStats.hiddenModules} скрити (0 RAM)
                    </span>
                  )}
                </>
              ) : (
                breadcrumbs.map((crumb, idx) => (
                  <div
                    key={`${crumb.label}-${idx}`}
                    className="flex items-center gap-1.5 shrink-0"
                  >
                    {idx > 0 && (
                      <ChevronRight
                        className="h-3.5 w-3.5 text-slate-600 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigateLocation(crumb.location)}
                      aria-current={crumb.isCurrent ? 'page' : undefined}
                      className={`min-h-[32px] transition-colors whitespace-nowrap md:min-h-0 ${
                        crumb.isCurrent
                          ? 'font-semibold text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {crumb.label}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {featureToggles.moduleAntiSpiral && onToggleEmergencyReset && (
              <button
                type="button"
                data-testid="header-anti-spiral-btn"
                aria-pressed={emergencyResetActive}
                onClick={onToggleEmergencyReset}
                title={
                  emergencyResetActive
                    ? 'Протокол „Анти-спирала“ е активен за днес — кликни за изключване'
                    : 'Активирай 1-клик протокол „Анти-спирала“ за спасяване на днешния ден'
                }
                className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  emergencyResetActive
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                    : 'border-amber-500/25 bg-[#131924] text-amber-200/90 hover:border-amber-400/55 hover:bg-amber-500/10 hover:text-white'
                }`}
              >
                {emergencyResetActive ? (
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-amber-300 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldAlert
                    className="h-3.5 w-3.5 text-amber-300/90 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {emergencyResetActive
                    ? 'Анти-спирала · АКТИВЕН'
                    : 'Анти-спирала'}
                </span>
              </button>
            )}

            {canShowPrevious && previousLocation && (
              <button
                type="button"
                onClick={() => onNavigateLocation(previousLocation)}
                className="inline-flex min-h-[32px] items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] whitespace-nowrap shrink-0 md:hidden"
              >
                <History className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Назад</span>
              </button>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
