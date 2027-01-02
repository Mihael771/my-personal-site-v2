import {
  AlertTriangle,
  BookOpen,
  Brain,
  Check,
  Clock,
  Database,
  FileText,
  Folder,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  MediaGalleryItem,
  RecycleBinEntry,
  SiteRecycleBinConfig,
} from '../types/fitness';
import {
  buildImageDataUrl,
  deleteTrashVaultEntryPermanently,
  emptyTrashVault,
  getAllTrashVaultEntries,
  purgeExpiredTrashVaultEntries,
  restoreTrashVaultEntry,
  TRASH_VAULT_CHANGED_EVENT,
  type VaultTrashEntry,
  type VaultTrashImagePayload,
} from '../utils/imageVault';
import {
  getDaysRemainingInTrash,
  RECYCLE_BIN_CATEGORY_META,
  RECYCLE_BIN_RETENTION_OPTIONS,
  resolveRecycleBinConfig,
} from '../utils/recycleBinEngine';
import { formatBytesCompact } from '../utils/storageDiagnostics';

type FilterGroup =
  | 'all'
  | 'workspace'
  | 'brain'
  | 'records'
  | 'vault_images'
  | 'vault_knowledge';

interface SiteRecycleBinPanelProps {
  recycleBin?: SiteRecycleBinConfig;
  onRestoreLightEntry: (trashId: string) => Promise<{ ok: boolean; message: string }>;
  onDeleteLightEntryPermanently: (trashId: string) => Promise<void>;
  onEmptyLightBin: () => Promise<void>;
  onPurgeExpiredLightBin: () => Promise<number>;
  onUpdateRetentionDays: (days: 7 | 30 | 90 | 0) => Promise<void>;
  onRestoreVaultMediaItem: (galleryItem: MediaGalleryItem) => Promise<void>;
  onRefreshWebKnowledge: () => Promise<void>;
}

type UnifiedTrashRow =
  | {
      storage: 'light';
      trashId: string;
      title: string;
      subtitle?: string;
      deletedAt: string;
      filterGroup: 'workspace' | 'brain' | 'records';
      badgeLabel: string;
      entry: RecycleBinEntry;
    }
  | {
      storage: 'vault';
      trashId: string;
      title: string;
      subtitle?: string;
      deletedAt: string;
      filterGroup: 'vault_images' | 'vault_knowledge';
      badgeLabel: string;
      sizeBytes: number;
      thumbDataUrl?: string;
      entry: VaultTrashEntry;
    };

function formatDeletedAtBg(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso.slice(0, 10);
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
}

export function SiteRecycleBinPanel({
  recycleBin,
  onRestoreLightEntry,
  onDeleteLightEntryPermanently,
  onEmptyLightBin,
  onPurgeExpiredLightBin,
  onUpdateRetentionDays,
  onRestoreVaultMediaItem,
  onRefreshWebKnowledge,
}: SiteRecycleBinPanelProps) {
  const resolvedBin = useMemo(() => resolveRecycleBinConfig(recycleBin), [recycleBin]);
  const [vaultEntries, setVaultEntries] = useState<VaultTrashEntry[]>([]);
  const [loadingVault, setLoadingVault] = useState(true);
  const [filterGroup, setFilterGroup] = useState<FilterGroup>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmEmptyAll, setConfirmEmptyAll] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'ok' | 'info' | 'warn';
    text: string;
  } | null>(null);

  const loadVaultEntries = useCallback(async () => {
    setLoadingVault(true);
    try {
      const items = await getAllTrashVaultEntries();
      setVaultEntries(items);
    } finally {
      setLoadingVault(false);
    }
  }, []);

  useEffect(() => {
    void loadVaultEntries();
    if (typeof window === 'undefined') return;
    const handler = () => {
      void loadVaultEntries();
    };
    window.addEventListener(TRASH_VAULT_CHANGED_EVENT, handler);
    return () => {
      window.removeEventListener(TRASH_VAULT_CHANGED_EVENT, handler);
    };
  }, [loadVaultEntries]);

  const unifiedRows = useMemo<UnifiedTrashRow[]>(() => {
    const lightRows: UnifiedTrashRow[] = resolvedBin.entries.map((entry) => {
      const meta = RECYCLE_BIN_CATEGORY_META[entry.category];
      return {
        storage: 'light',
        trashId: entry.trashId,
        title: entry.title,
        subtitle: entry.subtitle,
        deletedAt: entry.deletedAt,
        filterGroup: meta.group,
        badgeLabel: meta.shortLabel,
        entry,
      };
    });

    const vaultRows: UnifiedTrashRow[] = vaultEntries.map((entry) => {
      let thumbDataUrl: string | undefined;
      if (entry.kind === 'media_image') {
        const imgPayload = entry.payload as VaultTrashImagePayload;
        if (imgPayload?.vaultImage?.base64) {
          thumbDataUrl = buildImageDataUrl(
            imgPayload.vaultImage.base64,
            imgPayload.vaultImage.mimeType,
          );
        }
      }
      return {
        storage: 'vault',
        trashId: entry.trashId,
        title: entry.title,
        subtitle: entry.subtitle,
        deletedAt: entry.deletedAt,
        filterGroup: entry.kind === 'media_image' ? 'vault_images' : 'vault_knowledge',
        badgeLabel: entry.kind === 'media_image' ? 'Снимка' : 'AI Знание',
        sizeBytes: entry.sizeBytes,
        thumbDataUrl,
        entry,
      };
    });

    return [...lightRows, ...vaultRows].sort((a, b) =>
      b.deletedAt.localeCompare(a.deletedAt),
    );
  }, [resolvedBin.entries, vaultEntries]);

  const counts = useMemo(() => {
    const map: Record<FilterGroup, number> = {
      all: unifiedRows.length,
      workspace: 0,
      brain: 0,
      records: 0,
      vault_images: 0,
      vault_knowledge: 0,
    };
    for (const row of unifiedRows) {
      map[row.filterGroup] += 1;
    }
    return map;
  }, [unifiedRows]);

  const totalVaultBytes = useMemo(
    () => vaultEntries.reduce((sum, item) => sum + Math.max(0, item.sizeBytes || 0), 0),
    [vaultEntries],
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (filterGroup !== 'all' && row.filterGroup !== filterGroup) return false;
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        (row.subtitle?.toLowerCase().includes(q) ?? false) ||
        row.badgeLabel.toLowerCase().includes(q)
      );
    });
  }, [unifiedRows, filterGroup, searchQuery]);

  async function handleRestore(row: UnifiedTrashRow) {
    if (busyId) return;
    setBusyId(row.trashId);
    setConfirmDeleteId(null);
    try {
      if (row.storage === 'light') {
        const res = await onRestoreLightEntry(row.trashId);
        setStatusBanner({
          tone: res.ok ? 'ok' : 'warn',
          text: res.message,
        });
      } else {
        const res = await restoreTrashVaultEntry(row.trashId);
        if (!res) {
          setStatusBanner({
            tone: 'warn',
            text: 'Елементът вече не съществува в IndexedDB Кошчето.',
          });
        } else if (res.kind === 'media_image') {
          await onRestoreVaultMediaItem(res.galleryItem);
          setStatusBanner({
            tone: 'ok',
            text: `Снимката „${row.title}“ е възстановена в Галерията и IndexedDB.`,
          });
        } else if (res.kind === 'web_knowledge') {
          await onRefreshWebKnowledge();
          setStatusBanner({
            tone: 'ok',
            text: `Научният запис „${row.title}“ е възстановен в AI Мозъка (IndexedDB).`,
          });
        }
        await loadVaultEntries();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handlePermanentDelete(row: UnifiedTrashRow) {
    if (busyId) return;
    setBusyId(row.trashId);
    setConfirmDeleteId(null);
    try {
      if (row.storage === 'light') {
        await onDeleteLightEntryPermanently(row.trashId);
      } else {
        await deleteTrashVaultEntryPermanently(row.trashId);
        await loadVaultEntries();
      }
      setStatusBanner({
        tone: 'info',
        text: `Изтрито завинаги: „${row.title}“.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleEmptyAll() {
    if (bulkBusy) return;
    setBulkBusy(true);
    setConfirmEmptyAll(false);
    try {
      const lightCount = resolvedBin.entries.length;
      if (lightCount > 0) {
        await onEmptyLightBin();
      }
      const vaultCount = await emptyTrashVault();
      await loadVaultEntries();
      setStatusBanner({
        tone: 'info',
        text: `Кошчето е изпразнено завинаги (${lightCount + vaultCount} елемента премахнати).`,
      });
    } finally {
      setBulkBusy(false);
    }
  }

  async function handlePurgeExpiredNow() {
    if (bulkBusy) return;
    setBulkBusy(true);
    try {
      const purgedLight = await onPurgeExpiredLightBin();
      const purgedVault = await purgeExpiredTrashVaultEntries(resolvedBin.retentionDays);
      await loadVaultEntries();
      const total = purgedLight + purgedVault;
      setStatusBanner({
        tone: 'info',
        text:
          total > 0
            ? `Авто-почистване: премахнати ${total} изтекли елемента.`
            : 'Няма изтекли елементи според текущия срок за пазене.',
      });
    } finally {
      setBulkBusy(false);
    }
  }

  function renderCategoryIcon(row: UnifiedTrashRow) {
    if (row.storage === 'vault') {
      return row.entry.kind === 'media_image' ? (
        <ImageIcon className="h-4 w-4 text-sky-300" />
      ) : (
        <BookOpen className="h-4 w-4 text-violet-300" />
      );
    }
    switch (row.entry.category) {
      case 'workspace_tab':
      case 'workspace_preset':
        return <LayoutGrid className="h-4 w-4 text-emerald-300" />;
      case 'workspace_folder':
        return <Folder className="h-4 w-4 text-emerald-300" />;
      case 'brain_rule':
        return <Brain className="h-4 w-4 text-cyan-300" />;
      case 'coach_protocol':
        return <Sparkles className="h-4 w-4 text-amber-300" />;
      default:
        return <FileText className="h-4 w-4 text-slate-300" />;
    }
  }

  return (
    <section
      data-module-id="site-recycle-bin"
      className="rounded-3xl border border-white/10 bg-[#0F141F]/95 p-5 shadow-xl"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-rose-400/25 bg-rose-500/10 text-rose-300">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-white">
                Кошче (Recycle Bin)
              </h2>
              <p className="text-xs text-slate-400">
                Възстановяване с 1 клик на изтрити табове, папки, профили, правила, записи, снимки и AI знания
              </p>
            </div>
          </div>
        </div>

        {/* Retention & Bulk Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#131926] px-3 py-1.5 text-xs text-slate-300">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            <span>Пази:</span>
            <select
              value={resolvedBin.retentionDays}
              onChange={(e) => {
                const next = Number(e.target.value) as 7 | 30 | 90 | 0;
                void onUpdateRetentionDays(next);
              }}
              className="bg-transparent font-medium text-white outline-none"
            >
              {RECYCLE_BIN_RETENTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-slate-900 text-white">
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => void handlePurgeExpiredNow()}
            disabled={bulkBusy || resolvedBin.retentionDays === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#131926] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/20 hover:bg-white/5 disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${bulkBusy ? 'animate-spin' : ''}`} />
            Почисти изтеклите
          </button>

          {!confirmEmptyAll ? (
            <button
              type="button"
              onClick={() => setConfirmEmptyAll(true)}
              disabled={bulkBusy || unifiedRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Изпразни кошчето
            </button>
          ) : (
            <div className="flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-950/60 px-2.5 py-1 text-xs">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-300" />
              <span className="text-rose-100">Завинаги ({unifiedRows.length})?</span>
              <button
                type="button"
                onClick={() => void handleEmptyAll()}
                className="rounded-lg bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-500"
              >
                Да
              </button>
              <button
                type="button"
                onClick={() => setConfirmEmptyAll(false)}
                className="rounded-lg bg-white/10 px-2 py-0.5 text-slate-200 hover:bg-white/20"
              >
                Отказ
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Storage Overview Strip */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-[#131926] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Общо в Кошчето</span>
            <Trash2 className="h-3.5 w-3.5 text-rose-300" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
            {unifiedRows.length}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {resolvedBin.entries.length} леки • {vaultEntries.length} в IndexedDB
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#131926] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>database.json (леки обекти)</span>
            <Database className="h-3.5 w-3.5 text-emerald-300" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
            {resolvedBin.entries.length}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Табове, папки, профили, правила, решения и логове
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#131926] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>IndexedDB Vault (тежки)</span>
            <HardDrive className="h-3.5 w-3.5 text-sky-300" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
            {formatBytesCompact(totalVaultBytes)}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {counts.vault_images} снимки • {counts.vault_knowledge} AI знания (НИКОГА в database.json)
          </p>
        </div>
      </div>

      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`mt-3 flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
            statusBanner.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : statusBanner.tone === 'warn'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                : 'border-sky-500/30 bg-sky-500/10 text-sky-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0" />
            <span>{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="rounded-lg p-1 text-current opacity-70 hover:opacity-100"
            aria-label="Затвори съобщението"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter Bar + Search */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Всички' },
              { id: 'workspace', label: 'Интерфейс' },
              { id: 'brain', label: 'AI & Протоколи' },
              { id: 'records', label: 'Записи & Кодекс' },
              { id: 'vault_images', label: 'Снимки' },
              { id: 'vault_knowledge', label: 'AI Знания' },
            ] as Array<{ id: FilterGroup; label: string }>
          ).map((tab) => {
            const active = filterGroup === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterGroup(tab.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/10 bg-[#131926] text-slate-300 hover:border-white/20 hover:text-white'
                }`}
              >
                {tab.label}{' '}
                <span className="ml-1 font-mono text-[11px] tabular-nums opacity-75">
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Търси в кошчето..."
            className="w-full rounded-xl border border-white/10 bg-[#131926] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
          />
        </div>
      </div>

      {/* Items List */}
      <div className="mt-4 space-y-2">
        {loadingVault && unifiedRows.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#131926] p-8 text-center text-xs text-slate-400">
            Зареждане на локалното Кошче...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-[#131926]/60 p-8 text-center">
            <Trash2 className="mx-auto h-7 w-7 text-slate-500" />
            <p className="mt-2 text-sm font-medium text-slate-200">
              {unifiedRows.length === 0
                ? 'Кошчето е празно'
                : 'Няма елементи по избрания филтър'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {unifiedRows.length === 0
                ? 'Всеки изтрит таб, папка, профил, AI правило, запис, снимка или знание ще се появи тук за лесно възстановяване.'
                : 'Пробвай друг филтър или изчисти полето за търсене.'}
            </p>
          </div>
        ) : (
          filteredRows.map((row) => {
            const daysLeft = getDaysRemainingInTrash(
              row.deletedAt,
              resolvedBin.retentionDays,
            );
            const isBusy = busyId === row.trashId;
            const isConfirming = confirmDeleteId === row.trashId;

            return (
              <div
                key={row.trashId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#131926] p-3.5 transition hover:border-white/20"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {row.storage === 'vault' && row.thumbDataUrl ? (
                    <img
                      src={row.thumbDataUrl}
                      alt={row.title}
                      className="h-12 w-12 shrink-0 rounded-xl border border-white/10 object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0F141F]">
                      {renderCategoryIcon(row)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-white">
                        {row.title}
                      </span>
                      <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                        {row.badgeLabel}
                      </span>
                      {row.storage === 'vault' ? (
                        <span className="rounded-md border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-200">
                          IndexedDB • {formatBytesCompact(row.sizeBytes)}
                        </span>
                      ) : (
                        <span className="rounded-md border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">
                          database.json
                        </span>
                      )}
                    </div>

                    {row.subtitle && (
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        {row.subtitle}
                      </p>
                    )}

                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span className="font-mono tabular-nums">
                        Изтрито: {formatDeletedAtBg(row.deletedAt)}
                      </span>
                      <span>
                        {daysLeft === null
                          ? 'Без авто-изтриване'
                          : daysLeft === 0
                            ? 'Изтича днес'
                            : `Остават ${daysLeft} дни`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRestore(row)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Възстанови
                  </button>

                  {!isConfirming ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(row.trashId)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                      title="Изтрий завинаги"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Завинаги
                    </button>
                  ) : (
                    <div className="flex items-center gap-1 rounded-xl border border-rose-500/50 bg-rose-950/70 px-2 py-1 text-xs">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePermanentDelete(row)}
                        className="rounded-md bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-500"
                      >
                        Изтрий
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-md bg-white/10 px-2 py-0.5 text-slate-200 hover:bg-white/20"
                      >
                        Не
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
