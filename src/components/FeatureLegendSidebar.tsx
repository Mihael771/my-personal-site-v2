import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Compass,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { UiAdaptationState } from '../types/fitness';
import {
  computePersonalScore,
  getTopAdaptedModules,
} from '../utils/adaptiveUiEngine';
import {
  LEGEND_GROUPS,
  LEGEND_MODULES,
  filterAndSortLegendModules,
  type LegendGroupId,
  type LegendModuleItem,
  type LegendSortMode,
} from '../utils/moduleSearchIndex';
import { getLocationKey, type NavLocation } from '../utils/navigation';
import {
  DEFAULT_FEATURE_TOGGLES,
  countEnabledFeatures,
  isLegendModuleEnabled,
  type ResolvedFeatureToggles,
} from '../utils/moduleToggleManager';

const COLLAPSED_STORAGE_KEY = 'fizioprogres_legend_collapsed_v1';
const SORT_STORAGE_KEY = 'fizioprogres_legend_sort_v2';

interface FeatureLegendSidebarProps {
  activeLocation: NavLocation;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenMobile?: () => void;
  onSelectModule: (mod: LegendModuleItem, meta?: { viaSearch: boolean }) => void;
  onSearchFilterStart?: () => void;
  forcedActiveModuleId?: string | null;
  uiAdaptation: UiAdaptationState;
  featureToggles?: ResolvedFeatureToggles;
  onOpenModuleControlCenter?: () => void;
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

function readStoredSortMode(defaultAuto: boolean): LegendSortMode {
  try {
    const raw = window.localStorage.getItem(SORT_STORAGE_KEY);
    if (raw === 'auto' || raw === 'alpha' || raw === 'importance') return raw;
  } catch {
    // Ignore storage errors
  }
  return defaultAuto ? 'auto' : 'importance';
}

export function FeatureLegendSidebar({
  activeLocation,
  mobileOpen,
  onCloseMobile,
  onOpenMobile,
  onSelectModule,
  onSearchFilterStart,
  forcedActiveModuleId = null,
  uiAdaptation,
  featureToggles = DEFAULT_FEATURE_TOGGLES,
  onOpenModuleControlCenter,
}: FeatureLegendSidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    readStoredBoolean(COLLAPSED_STORAGE_KEY, false),
  );
  const [sortMode, setSortMode] = useState<LegendSortMode>(() =>
    readStoredSortMode(uiAdaptation.enabled),
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [openGroups, setOpenGroups] = useState<Record<LegendGroupId, boolean>>({
    'daily-start': true,
    'training-body': true,
    'love-sexology': true,
    'analytics-discipline': true,
    'ai-system': true,
  });
  const [spyActiveId, setSpyActiveId] = useState<string | null>(null);
  const [desktopScroll, setDesktopScroll] = useState<{ pct: number; canScroll: boolean }>({
    pct: 0,
    canScroll: false,
  });
  const [mobileScroll, setMobileScroll] = useState<{ pct: number; canScroll: boolean }>({
    pct: 0,
    canScroll: false,
  });

  const clickLockUntilRef = useRef<number>(0);
  const desktopSearchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const isDraggingSliderRef = useRef<boolean>(false);
  const searchActiveStopwatchRef = useRef<boolean>(false);
  const activeLocationKey = getLocationKey(activeLocation);

  // Sync collapsed state to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [collapsed]);

  // Sync sort mode to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, sortMode);
    } catch {
      // Ignore storage errors
    }
  }, [sortMode]);

  // Global Ctrl+K / Cmd+K shortcut -> focus legend search & start hidden stopwatch
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchActiveStopwatchRef.current = true;
        onSearchFilterStart?.();

        const isDesktop =
          typeof window !== 'undefined' && window.innerWidth >= 1024;
        if (isDesktop) {
          setCollapsed(false);
          window.setTimeout(() => {
            desktopSearchInputRef.current?.focus();
            desktopSearchInputRef.current?.select();
          }, 40);
        } else {
          onOpenMobile?.();
          window.setTimeout(() => {
            mobileSearchInputRef.current?.focus();
            mobileSearchInputRef.current?.select();
          }, 60);
        }
      }
    }

    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, [onOpenMobile, onSearchFilterStart]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  // Sync forced active module when user clicks a legend item
  useEffect(() => {
    if (!forcedActiveModuleId) return;
    setSpyActiveId(forcedActiveModuleId);
    clickLockUntilRef.current = Date.now() + 900;
  }, [forcedActiveModuleId]);

  // Scroll-Spy via IntersectionObserver + MutationObserver for dynamically mounted tabs/panels
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const visibleRatios = new Map<string, { ratio: number; top: number }>();

    const pickActiveModule = () => {
      if (Date.now() < clickLockUntilRef.current) return;
      let bestId: string | null = null;
      let bestScore = -Infinity;

      for (const [id, metrics] of visibleRatios.entries()) {
        if (metrics.ratio <= 0) continue;
        const distanceFromIdeal = Math.abs(metrics.top - 160);
        const score = metrics.ratio * 100 - distanceFromIdeal * 0.08;
        if (score > bestScore) {
          bestScore = score;
          bestId = id;
        }
      }

      if (bestId) {
        setSpyActiveId(bestId);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.moduleId;
          if (!id) continue;
          if (entry.isIntersecting && entry.intersectionRatio > 0) {
            visibleRatios.set(id, {
              ratio: entry.intersectionRatio,
              top: entry.boundingClientRect.top,
            });
          } else {
            visibleRatios.delete(id);
          }
        }
        pickActiveModule();
      },
      {
        rootMargin: '-12% 0px -38% 0px',
        threshold: [0, 0.1, 0.25, 0.5, 0.75],
      },
    );

    const observedElements = new Set<Element>();

    const scanAndObserve = () => {
      const nodes = document.querySelectorAll('[data-module-id]');
      const currentSet = new Set<Element>(nodes);

      for (const el of observedElements) {
        if (!currentSet.has(el)) {
          observer.unobserve(el);
          observedElements.delete(el);
          const id = (el as HTMLElement).dataset.moduleId;
          if (id) visibleRatios.delete(id);
        }
      }

      for (const el of nodes) {
        if (!observedElements.has(el)) {
          observer.observe(el);
          observedElements.add(el);
        }
      }

      if (
        nodes.length > 0 &&
        visibleRatios.size === 0 &&
        Date.now() >= clickLockUntilRef.current
      ) {
        const firstId = (nodes[0] as HTMLElement).dataset.moduleId ?? null;
        if (firstId) setSpyActiveId(firstId);
      }
    };

    scanAndObserve();

    const mainEl = document.querySelector('main');
    const mutationObserver =
      mainEl && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            scanAndObserve();
          })
        : null;

    if (mutationObserver && mainEl) {
      mutationObserver.observe(mainEl, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-module-id'],
      });
    }

    return () => {
      mutationObserver?.disconnect();
      observer.disconnect();
    };
  }, [activeLocationKey]);

  const effectiveSortMode: LegendSortMode =
    sortMode === 'auto' && !uiAdaptation.enabled ? 'importance' : sortMode;

  const enabledLegendModules = useMemo(
    () =>
      LEGEND_MODULES.filter((mod) =>
        isLegendModuleEnabled(mod.id, featureToggles),
      ),
    [featureToggles],
  );

  const featureCounts = useMemo(
    () => countEnabledFeatures(featureToggles),
    [featureToggles],
  );

  const groupedModules = useMemo(
    () =>
      filterAndSortLegendModules(
        enabledLegendModules,
        searchQuery,
        effectiveSortMode,
        uiAdaptation,
      ),
    [enabledLegendModules, searchQuery, effectiveSortMode, uiAdaptation],
  );

  const topFiveModules = useMemo(() => {
    const moduleMap = new Map(enabledLegendModules.map((m) => [m.id, m]));
    const moduleIds = new Set(enabledLegendModules.map((m) => m.id));
    const ranked = getTopAdaptedModules(uiAdaptation.stats, moduleIds, 5);
    return ranked
      .map((entry) => {
        const mod = moduleMap.get(entry.moduleId);
        return mod ? { mod, score: entry.score, stat: entry.stat } : null;
      })
      .filter(
        (
          item,
        ): item is {
          mod: LegendModuleItem;
          score: number;
          stat: UiAdaptationState['stats'][string];
        } => item !== null,
      );
  }, [enabledLegendModules, uiAdaptation.stats]);

  const totalMatches = useMemo(() => {
    let count = 0;
    for (const list of groupedModules.values()) {
      count += list.length;
    }
    return count;
  }, [groupedModules]);

  const isSearching = searchQuery.trim().length > 0;

  function toggleGroup(groupId: LegendGroupId) {
    setOpenGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }

  function handleSearchChange(nextValue: string) {
    const hadText = searchQuery.trim().length > 0;
    const hasText = nextValue.trim().length > 0;
    setSearchQuery(nextValue);

    if (!hadText && hasText && !searchActiveStopwatchRef.current) {
      searchActiveStopwatchRef.current = true;
      onSearchFilterStart?.();
    } else if (!hasText) {
      searchActiveStopwatchRef.current = false;
    }
  }

  const syncScrollMetrics = useCallback((isMobileDrawer: boolean) => {
    const navEl = isMobileDrawer ? mobileNavRef.current : desktopNavRef.current;
    const setter = isMobileDrawer ? setMobileScroll : setDesktopScroll;
    if (!navEl) return;
    const maxScroll = Math.max(0, navEl.scrollHeight - navEl.clientHeight);
    const canScroll = maxScroll > 2;
    const pct = canScroll
      ? Math.min(100, Math.max(0, Math.round((navEl.scrollTop / maxScroll) * 100)))
      : 0;
    setter((prev) =>
      prev.pct === pct && prev.canScroll === canScroll ? prev : { pct, canScroll },
    );
  }, []);

  // Keep quick-jump slider metrics synced when layout, groups, filters or viewport size change
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      syncScrollMetrics(false);
      if (mobileOpen) syncScrollMetrics(true);
    });

    const observers: ResizeObserver[] = [];
    if (typeof ResizeObserver !== 'undefined') {
      const desktopEl = desktopNavRef.current;
      if (desktopEl) {
        const obs = new ResizeObserver(() => syncScrollMetrics(false));
        obs.observe(desktopEl);
        observers.push(obs);
      }
      const mobileEl = mobileNavRef.current;
      if (mobileOpen && mobileEl) {
        const obs = new ResizeObserver(() => syncScrollMetrics(true));
        obs.observe(mobileEl);
        observers.push(obs);
      }
    }

    const handleWindowResize = () => {
      syncScrollMetrics(false);
      if (mobileOpen) syncScrollMetrics(true);
    };
    window.addEventListener('resize', handleWindowResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleWindowResize);
      observers.forEach((obs) => obs.disconnect());
    };
  }, [
    syncScrollMetrics,
    openGroups,
    searchQuery,
    effectiveSortMode,
    collapsed,
    mobileOpen,
    topFiveModules.length,
  ]);

  // Keep the active module link visible inside the legend scroll container
  useEffect(() => {
    if (!spyActiveId || isDraggingSliderRef.current) return;
    const navs: HTMLElement[] = [];
    if (!collapsed && desktopNavRef.current && desktopNavRef.current.clientHeight > 0) {
      navs.push(desktopNavRef.current);
    }
    if (mobileOpen && mobileNavRef.current && mobileNavRef.current.clientHeight > 0) {
      navs.push(mobileNavRef.current);
    }
    const escapedId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(spyActiveId)
        : spyActiveId.replace(/"/g, '\\"');
    for (const navEl of navs) {
      const activeEl = navEl.querySelector<HTMLElement>(
        `[data-legend-item-id="${escapedId}"]`,
      );
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [spyActiveId, collapsed, mobileOpen]);

  function handleQuickSliderChange(isMobileDrawer: boolean, nextPct: number) {
    const clamped = Math.min(100, Math.max(0, nextPct));
    const navEl = isMobileDrawer ? mobileNavRef.current : desktopNavRef.current;
    const setter = isMobileDrawer ? setMobileScroll : setDesktopScroll;
    if (!navEl) return;
    const maxScroll = Math.max(0, navEl.scrollHeight - navEl.clientHeight);
    navEl.scrollTop = Math.round((clamped / 100) * maxScroll);
    setter({
      pct: maxScroll > 2 ? clamped : 0,
      canScroll: maxScroll > 2,
    });
  }

  function handleScrollToEdge(isMobileDrawer: boolean, edge: 'top' | 'bottom') {
    const navEl = isMobileDrawer ? mobileNavRef.current : desktopNavRef.current;
    if (!navEl) return;
    const maxScroll = Math.max(0, navEl.scrollHeight - navEl.clientHeight);
    const targetTop = edge === 'top' ? 0 : maxScroll;
    navEl.scrollTo({ top: targetTop, behavior: 'smooth' });
  }

  function handleItemClick(
    e: React.MouseEvent<HTMLAnchorElement>,
    mod: LegendModuleItem,
    viaSearchOverride?: boolean,
  ) {
    e.preventDefault();
    const viaSearch = viaSearchOverride ?? (isSearching || searchActiveStopwatchRef.current);
    searchActiveStopwatchRef.current = false;
    clickLockUntilRef.current = Date.now() + 900;
    setOpenGroups((prev) => (prev[mod.groupId] ? prev : { ...prev, [mod.groupId]: true }));
    setSpyActiveId(mod.id);
    onSelectModule(mod, { viaSearch });
    if (mobileOpen) {
      onCloseMobile();
    }
  }

  function renderLegendBody(isMobileDrawer: boolean) {
    const scrollMetrics = isMobileDrawer ? mobileScroll : desktopScroll;
    return (
      <div className="flex flex-1 min-h-0 flex-col">
        {/* Fixed Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 border-b border-white/10 px-3.5 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Compass
              className="h-4 w-4 text-[var(--accent-text)] shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2 className="truncate font-display text-xs font-bold tracking-tight text-white">
                Легенда на функциите
              </h2>
              <p className="font-mono text-[10px] tabular-nums text-slate-400">
                {isSearching
                  ? `${totalMatches} от ${LEGEND_MODULES.length} модула`
                  : `${LEGEND_MODULES.length} активни модула`}
              </p>
            </div>
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              data-testid="legend-mobile-close-btn"
              onClick={onCloseMobile}
              aria-label="Затвори легендата"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-[#131924] text-slate-300 transition-colors hover:border-white/25 hover:text-white shrink-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="legend-collapse-btn"
              onClick={() => setCollapsed(true)}
              title="Свий легендата"
              aria-label="Свий легендата"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/12 bg-[#131924] text-slate-300 transition-colors hover:border-[var(--accent)] hover:text-white shrink-0"
            >
              <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Fixed Filter & Sort Controls */}
        <div className="shrink-0 space-y-2 border-b border-white/[0.08] px-3 py-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              ref={isMobileDrawer ? mobileSearchInputRef : desktopSearchInputRef}
              type="search"
              data-testid={
                isMobileDrawer ? 'legend-search-input-mobile' : 'legend-search-input'
              }
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Филтрирай… (Ctrl+K)"
              aria-label="Филтрирай функция по име или ключова дума"
              className="h-8 w-full rounded-lg border border-white/12 bg-[#131924] pl-8 pr-7 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                aria-label="Изчисти филтъра"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Сортиране в групите"
            className="grid grid-cols-[1.35fr_1fr_0.65fr] gap-1 rounded-lg border border-white/10 bg-[#131924] p-0.5"
          >
            <button
              type="button"
              data-testid={
                isMobileDrawer ? 'legend-sort-auto-mobile' : 'legend-sort-auto'
              }
              aria-pressed={sortMode === 'auto'}
              title="Според мен (Авто) — подредба според твоите навици"
              onClick={() => setSortMode('auto')}
              className={`inline-flex h-7 items-center justify-center gap-1 rounded-md px-1.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                sortMode === 'auto'
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Според мен</span>
            </button>
            <button
              type="button"
              data-testid={
                isMobileDrawer ? 'legend-sort-importance-mobile' : 'legend-sort-importance'
              }
              aria-pressed={sortMode === 'importance'}
              title="Подредба по базова важност"
              onClick={() => setSortMode('importance')}
              className={`inline-flex h-7 items-center justify-center gap-1 rounded-md px-1.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                sortMode === 'importance'
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowUpDown className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Важност</span>
            </button>
            <button
              type="button"
              data-testid={
                isMobileDrawer ? 'legend-sort-alpha-mobile' : 'legend-sort-alpha'
              }
              aria-pressed={sortMode === 'alpha'}
              title="Азбучна подредба А–Я"
              onClick={() => setSortMode('alpha')}
              className={`inline-flex h-7 items-center justify-center gap-0.5 rounded-md px-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                sortMode === 'alpha'
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownAZ className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>А–Я</span>
            </button>
          </div>
        </div>

        {/* Scrollable Top 5 + 5 Groups List */}
        <nav
          ref={isMobileDrawer ? mobileNavRef : desktopNavRef}
          onScroll={() => syncScrollMetrics(isMobileDrawer)}
          data-testid={isMobileDrawer ? 'legend-scroll-nav-mobile' : 'legend-scroll-nav'}
          aria-label="Навигационна легенда по модули"
          className="legend-scrollbar flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 py-2.5 space-y-2"
        >
          {/* Compact Top 5 (Auto) Section */}
          {!isSearching && (
            <div
              data-testid="legend-top5-section"
              className="rounded-xl border border-[var(--accent)]/25 bg-[#121A2B]/90 px-2 py-2"
            >
              <div className="flex items-center justify-between gap-1.5 px-1 pb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles
                    className="h-3.5 w-3.5 text-[var(--accent-text)] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate text-[11px] font-bold tracking-tight text-white">
                    Твоите Топ 5 (Авто)
                  </span>
                </div>
                {uiAdaptation.lockedLayout && (
                  <span
                    title="Подредбата е заключена"
                    className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-amber-300 shrink-0"
                  >
                    <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                    Закл.
                  </span>
                )}
              </div>

              {topFiveModules.length === 0 ? (
                <p className="px-1 text-[10.5px] leading-snug text-slate-400">
                  Отваряй или търси функции — най-нужните ти 5 ще излизат автоматично тук.
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {topFiveModules.map(({ mod, score }, idx) => {
                    const isActive = spyActiveId === mod.id;
                    return (
                      <li key={`top5-${mod.id}`}>
                        <a
                          href={`#module-${mod.id}`}
                          data-testid={`legend-top5-link-${mod.id}`}
                          aria-current={isActive ? 'location' : undefined}
                          title={`${mod.title} — личен индекс ${score}`}
                          onClick={(e) => handleItemClick(e, mod, false)}
                          className={`group flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[11.5px] transition-colors ${
                            isActive
                              ? 'bg-[var(--accent-soft)] text-white font-semibold'
                              : 'text-slate-200 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          <span className="w-3.5 shrink-0 text-right font-mono text-[10px] font-bold tabular-nums text-[var(--accent-text)]">
                            {idx + 1}.
                          </span>
                          <span className="min-w-0 flex-1 truncate">{mod.title}</span>
                          <span className="shrink-0 font-mono text-[9.5px] tabular-nums text-slate-400">
                            {Math.round(score)}
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {totalMatches === 0 ? (
            <div className="px-2.5 py-6 text-center text-xs text-slate-400">
              Няма намерена функция за „{searchQuery}“.
            </div>
          ) : (
            LEGEND_GROUPS.map((group) => {
              const items = groupedModules.get(group.id) ?? [];
              if (isSearching && items.length === 0) return null;

              const isExpanded = isSearching ? true : openGroups[group.id];

              return (
                <div
                  key={group.id}
                  data-testid={`legend-group-${group.id}`}
                  className="rounded-xl border border-white/[0.06] bg-[#111723]/75"
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleGroup(group.id)}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors hover:bg-white/[0.03] rounded-xl"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${group.accentDotClass}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-bold text-slate-100">
                          {group.title}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <span className={`font-medium ${group.accentTextClass}`}>
                            {group.priorityLabel}
                          </span>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {items.length}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isExpanded ? (
                      <ChevronDown
                        className="h-3.5 w-3.5 text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="h-3.5 w-3.5 text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  {isExpanded && (
                    <ul className="space-y-0.5 px-1.5 pb-2 pt-0.5">
                      {items.map((mod, idx) => {
                        const isActive = spyActiveId === mod.id;
                        const personalScore =
                          effectiveSortMode === 'auto'
                            ? computePersonalScore(uiAdaptation.stats[mod.id])
                            : 0;
                        return (
                          <li key={mod.id}>
                            <a
                              href={`#module-${mod.id}`}
                              data-testid={`legend-link-${mod.id}`}
                              data-legend-item-id={mod.id}
                              aria-current={isActive ? 'location' : undefined}
                              title={
                                personalScore > 0
                                  ? `${mod.subtitle} (Личен индекс: ${personalScore})`
                                  : mod.subtitle
                              }
                              onClick={(e) => handleItemClick(e, mod)}
                              className={`group flex items-start gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                                isActive
                                  ? 'bg-[var(--accent-soft)] text-white font-semibold'
                                  : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                              }`}
                            >
                              <span
                                className={`mt-0.5 w-4 shrink-0 text-right font-mono text-[10px] tabular-nums ${
                                  isActive
                                    ? 'text-[var(--accent-text)] font-bold'
                                    : personalScore > 0
                                      ? 'text-[var(--accent-text)] font-semibold'
                                      : mod.isTopPriority
                                        ? 'text-slate-300 font-semibold'
                                        : 'text-slate-500'
                                }`}
                              >
                                {effectiveSortMode === 'auto' ? idx + 1 : mod.importance}
                              </span>

                              <span className="min-w-0 flex-1 leading-snug">
                                <span className="flex items-center gap-1.5">
                                  <span className="truncate">{mod.title}</span>
                                  {mod.isTopPriority && (
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${group.accentDotClass}`}
                                      title="Топ приоритет"
                                      aria-label="Топ приоритет"
                                    />
                                  )}
                                </span>
                              </span>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </nav>

        {/* Fixed Quick-Jump Slider Footer + Modular Control Center link */}
        <div
          data-testid={isMobileDrawer ? 'legend-slider-bar-mobile' : 'legend-slider-bar'}
          className="shrink-0 space-y-2 border-t border-white/10 bg-[#0B101A]/95 px-2.5 py-2"
        >
          {onOpenModuleControlCenter && (
            <button
              type="button"
              data-testid={
                isMobileDrawer
                  ? 'legend-open-module-control-mobile'
                  : 'legend-open-module-control'
              }
              onClick={() => {
                if (isMobileDrawer) onCloseMobile();
                onOpenModuleControlCenter();
              }}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/12 bg-[#131924] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white tabular-nums"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Контролен център</span>
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {featureCounts.enabledTotal}/{featureCounts.total}
              </span>
            </button>
          )}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid={
                isMobileDrawer ? 'legend-scroll-top-btn-mobile' : 'legend-scroll-top-btn'
              }
              onClick={() => handleScrollToEdge(isMobileDrawer, 'top')}
              disabled={!scrollMetrics.canScroll || scrollMetrics.pct === 0}
              title="Към началото (Горе)"
              aria-label="Скролни легендата до горе"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/12 bg-[#131924] text-slate-300 transition-colors hover:border-[var(--accent)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
            </button>

            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={scrollMetrics.pct}
              disabled={!scrollMetrics.canScroll}
              data-testid={
                isMobileDrawer ? 'legend-quick-slider-mobile' : 'legend-quick-slider'
              }
              aria-label="Бърз плъзгач за позиция в легендата"
              title={`Бърз плъзгач (${scrollMetrics.pct}%)`}
              onPointerDown={() => {
                isDraggingSliderRef.current = true;
              }}
              onPointerUp={() => {
                isDraggingSliderRef.current = false;
              }}
              onPointerCancel={() => {
                isDraggingSliderRef.current = false;
              }}
              onBlur={() => {
                isDraggingSliderRef.current = false;
              }}
              onChange={(e) =>
                handleQuickSliderChange(isMobileDrawer, Number(e.target.value))
              }
              className="legend-quick-slider flex-1 min-w-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            />

            <button
              type="button"
              data-testid={
                isMobileDrawer
                  ? 'legend-scroll-bottom-btn-mobile'
                  : 'legend-scroll-bottom-btn'
              }
              onClick={() => handleScrollToEdge(isMobileDrawer, 'bottom')}
              disabled={!scrollMetrics.canScroll || scrollMetrics.pct === 100}
              title="Към края (Долу)"
              aria-label="Скролни легендата до долу"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/12 bg-[#131924] text-slate-300 transition-colors hover:border-[var(--accent)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
            </button>

            <span
              data-testid={
                isMobileDrawer ? 'legend-scroll-percent-mobile' : 'legend-scroll-percent'
              }
              className="w-8 shrink-0 text-right font-mono text-[10px] font-semibold tabular-nums text-slate-300"
            >
              {scrollMetrics.pct}%
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Desktop Sticky Left Sidebar (lg+) */}
      <aside
        aria-label="Лява легенда с функциите"
        data-testid="feature-legend-sidebar"
        className={`hidden lg:block shrink-0 sticky top-[152px] self-start transition-[width] duration-200 ${
          collapsed ? 'w-[52px]' : 'w-[264px]'
        }`}
      >
        {collapsed ? (
          <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0F141F] py-3 px-1.5 max-h-[calc(100vh-12.5rem)] overflow-y-auto overscroll-contain legend-scrollbar">
            <button
              type="button"
              data-testid="legend-expand-btn"
              onClick={() => setCollapsed(false)}
              title="Разгъни легендата с функциите"
              aria-label="Разгъни легендата с функциите"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#131924] text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] hover:text-white"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="h-px w-6 bg-white/10" aria-hidden="true" />

            {LEGEND_GROUPS.map((group) => {
              const groupItems = groupedModules.get(group.id) ?? [];
              const firstModule =
                groupItems[0] ??
                LEGEND_MODULES.find((m) => m.groupId === group.id && m.importance === 1);
              const groupHasActive = LEGEND_MODULES.some(
                (m) => m.groupId === group.id && m.id === spyActiveId,
              );
              return (
                <button
                  key={group.id}
                  type="button"
                  title={`${group.title} (${group.priorityLabel}) — кликни за разгъване`}
                  aria-label={group.title}
                  onClick={() => {
                    setCollapsed(false);
                    setOpenGroups((prev) => ({ ...prev, [group.id]: true }));
                    if (firstModule) {
                      clickLockUntilRef.current = Date.now() + 900;
                      setSpyActiveId(firstModule.id);
                      onSelectModule(firstModule, { viaSearch: false });
                    }
                  }}
                  className={`flex h-9 w-9 flex-col items-center justify-center rounded-xl border text-[10px] font-mono font-bold tabular-nums transition-colors ${
                    groupHasActive
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                      : 'border-white/10 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span
                    className={`mb-0.5 h-1.5 w-1.5 rounded-full ${group.accentDotClass}`}
                    aria-hidden="true"
                  />
                  <span>{group.order}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex h-[calc(100vh-12.5rem)] max-h-[calc(100vh-12.5rem)] min-h-[320px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0F141F]">
            {renderLegendBody(false)}
          </div>
        )}
      </aside>

      {/* Mobile Slide-Over Drawer (< lg) */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Легенда с функциите"
          data-testid="feature-legend-mobile-drawer"
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full min-h-0 w-[min(86vw,300px)] flex-col border-r border-white/15 bg-[#0F141F] shadow-2xl">
            {renderLegendBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
