import {
  Camera,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
} from 'react';
import type { MediaGalleryItem, MediaGalleryTag } from '../types/fitness';
import {
  buildImageDataUrl,
  compressImageFile,
  getImageFromVault,
  moveImageToTrashVault,
  saveImageToVault,
} from '../utils/imageVault';

export const MEDIA_GALLERY_TAGS: MediaGalleryTag[] = [
  'Форма / Спорт',
  'Храна',
  'Биометрия / Изследвания',
  'Лично / Отношения',
];

interface VisualMediaVaultCardProps {
  mediaGallery: MediaGalleryItem[];
  onSaveMediaGallery: (next: MediaGalleryItem[]) => Promise<void> | void;
  onAnalyzeWithCoach: (item: MediaGalleryItem, dataUrl: string) => void;
  onOpenLightbox: (src: string, caption?: string) => void;
}

export function VisualMediaVaultCard({
  mediaGallery,
  onSaveMediaGallery,
  onAnalyzeWithCoach,
  onOpenLightbox,
}: VisualMediaVaultCardProps) {
  const [selectedTag, setSelectedTag] = useState<MediaGalleryTag>('Форма / Спорт');
  const [filterTag, setFilterTag] = useState<string>('all');
  const [noteInput, setNoteInput] = useState('');
  const [dateInput, setDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, { dataUrl: string; sizeKb: number }>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const missingIds = mediaGallery
      .map((item) => item.imageId)
      .filter((id) => !thumbs[id]);
    if (missingIds.length === 0) return;

    void Promise.all(
      missingIds.map(async (id) => {
        const stored = await getImageFromVault(id);
        return { id, stored };
      }),
    ).then((results) => {
      if (!active) return;
      const patch: Record<string, { dataUrl: string; sizeKb: number }> = {};
      for (const { id, stored } of results) {
        if (stored) {
          patch[id] = {
            dataUrl: buildImageDataUrl(stored.base64, stored.mimeType),
            sizeKb: stored.sizeKb,
          };
        }
      }
      if (Object.keys(patch).length > 0) {
        setThumbs((prev) => ({ ...prev, ...patch }));
      }
    });

    return () => {
      active = false;
    };
  }, [mediaGallery, thumbs]);

  const filteredItems = useMemo(() => {
    if (filterTag === 'all') return mediaGallery;
    return mediaGallery.filter((item) => item.tag === filterTag);
  }, [mediaGallery, filterTag]);

  async function ingestFiles(files: FileList | File[]) {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setStatusMessage('Избери валиден файл със снимка (JPG, PNG, WebP).');
      return;
    }

    setUploading(true);
    setStatusMessage(null);
    try {
      const newItems: MediaGalleryItem[] = [];
      const newThumbs: Record<string, { dataUrl: string; sizeKb: number }> = {};

      for (const file of imageFiles.slice(0, 4)) {
        const compressed = await compressImageFile(file, 1280, 0.78);
        const saved = await saveImageToVault({
          ...compressed,
          label: noteInput.trim() || selectedTag,
        });
        newThumbs[saved.id] = {
          dataUrl: buildImageDataUrl(saved.base64, saved.mimeType),
          sizeKb: saved.sizeKb,
        };
        newItems.push({
          id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          date: dateInput || new Date().toISOString().slice(0, 10),
          tag: selectedTag,
          ...(noteInput.trim() ? { note: noteInput.trim().slice(0, 320) } : {}),
          imageId: saved.id,
        });
      }

      setThumbs((prev) => ({ ...prev, ...newThumbs }));
      await onSaveMediaGallery([...newItems, ...mediaGallery]);
      setNoteInput('');
      setStatusMessage(
        `Запазени ${newItems.length} снимк${newItems.length === 1 ? 'а' : 'и'} в локалния IndexedDB Vault (database.json остава лек).`,
      );
    } catch {
      setStatusMessage('Неуспешна обработка на снимката.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteItem(item: MediaGalleryItem) {
    await moveImageToTrashVault(item, 'manual');
    await onSaveMediaGallery(mediaGallery.filter((m) => m.id !== item.id));
    setThumbs((prev) => {
      const next = { ...prev };
      delete next[item.imageId];
      return next;
    });
    setStatusMessage('Снимката е преместена в Кошчето (IndexedDB) — можеш да я възстановиш.');
  }

  function handleDrop(e: ReactDragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void ingestFiles(e.dataTransfer.files);
    }
  }

  function handlePaste(e: ReactClipboardEvent<HTMLDivElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void ingestFiles(files);
    }
  }

  return (
    <section
      data-module-id="visual-media-vault"
      onPaste={handlePaste}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`rounded-3xl border p-5 shadow-xl transition ${
        isDragging
          ? 'border-sky-400/70 bg-sky-500/10'
          : 'border-white/10 bg-slate-900/75'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-500/15 text-sky-300">
              <ImageIcon className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-white">
              Визуален дневник / Галерия
            </h2>
            <span className="rounded-lg border border-white/10 bg-slate-950/60 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
              {mediaGallery.length} снимки · IndexedDB
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Качвай (или пусни / Ctrl+V) снимки на форма, храна, часовник/изследвания или чатове и ги изпращай с 1 клик към AI Коуча.
          </p>
        </div>
      </div>

      {/* Upload toolbar */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
        <select
          value={selectedTag}
          onChange={(e) => setSelectedTag(e.target.value as MediaGalleryTag)}
          aria-label="Категория снимка"
          className="rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-white outline-none focus:border-sky-400/50 sm:col-span-3"
        >
          {MEDIA_GALLERY_TAGS.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateInput}
          onChange={(e) => setDateInput(e.target.value)}
          aria-label="Дата на снимката"
          className="rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-white outline-none focus:border-sky-400/50 sm:col-span-2"
        />

        <input
          type="text"
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder="Кратка бележка (напр. Сутрешна форма 78 кг, обяд, HRV графика)..."
          className="rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400/50 sm:col-span-4"
        />

        <div className="flex items-center gap-2 sm:col-span-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void ingestFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/20 px-3 py-2 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-50"
          >
            {uploading ? (
              <Upload className="h-3.5 w-3.5 animate-pulse" />
            ) : (
              <Camera className="h-3.5 w-3.5" />
            )}
            <span>{uploading ? 'Компресиране...' : 'Качи снимка'}</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="mt-2.5 rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          {statusMessage}
        </div>
      )}

      {/* Tag filters */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFilterTag('all')}
          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
            filterTag === 'all'
              ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
              : 'border-white/10 bg-slate-950/50 text-slate-400 hover:text-slate-200'
          }`}
        >
          Всички ({mediaGallery.length})
        </button>
        {MEDIA_GALLERY_TAGS.map((tag) => {
          const count = mediaGallery.filter((m) => m.tag === tag).length;
          return (
            <button
              key={tag}
              type="button"
              onClick={() => setFilterTag(tag)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                filterTag === tag
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
                  : 'border-white/10 bg-slate-950/50 text-slate-400 hover:text-slate-200'
              }`}
            >
              {tag} ({count})
            </button>
          );
        })}
      </div>

      {/* Gallery Grid */}
      {filteredItems.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-slate-950/40 px-4 py-6 text-center text-xs text-slate-400">
          Няма снимки в тази категория. Пусни файл тук, натисни „Качи снимка“ или използвай <span className="font-semibold text-slate-200">Ctrl + V</span>.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {filteredItems.map((item) => {
            const thumb = thumbs[item.imageId];
            return (
              <div
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-950/70"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (thumb?.dataUrl) {
                      onOpenLightbox(
                        thumb.dataUrl,
                        `${item.tag} · ${item.date}${item.note ? ` — ${item.note}` : ''}`,
                      );
                    }
                  }}
                  className="group relative aspect-[4/3] w-full overflow-hidden bg-slate-900"
                >
                  {thumb?.dataUrl ? (
                    <img
                      src={thumb.dataUrl}
                      alt={item.note || item.tag}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-slate-500">
                      Локална снимка
                    </div>
                  )}
                  <span className="absolute left-2 top-2 rounded-md bg-slate-950/80 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                    {item.tag}
                  </span>
                  <span className="absolute right-2 top-2 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {item.date}
                  </span>
                </button>

                <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                  <p className="line-clamp-2 text-[11px] text-slate-300">
                    {item.note || 'Без бележка'}
                  </p>

                  <div className="flex items-center justify-between gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={!thumb?.dataUrl}
                      onClick={() => {
                        if (thumb?.dataUrl) {
                          onAnalyzeWithCoach(item, thumb.dataUrl);
                        }
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-indigo-400/35 bg-indigo-500/20 px-2 py-1.5 text-[11px] font-semibold text-indigo-100 transition hover:bg-indigo-500/30 disabled:opacity-40"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Анализирай с AI Коуча</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteItem(item)}
                      aria-label="Изтрий снимка"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 transition hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
