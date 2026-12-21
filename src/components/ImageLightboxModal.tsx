import { useEffect } from 'react';
import { X, ZoomIn } from 'lucide-react';

interface ImageLightboxModalProps {
  src: string | null;
  caption?: string;
  onClose: () => void;
}

export function ImageLightboxModal({ src, caption, onClose }: ImageLightboxModalProps) {
  useEffect(() => {
    if (!src) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Преглед на снимка"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[92vh] max-w-[92vw] flex-col items-center gap-3"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Затвори"
          className="absolute -right-2 -top-2 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-slate-900/95 text-slate-200 shadow-lg transition hover:bg-rose-500/30 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <img
          src={src}
          alt={caption || 'Прикачена снимка'}
          className="max-h-[82vh] max-w-[88vw] rounded-2xl border border-white/15 bg-slate-900 object-contain shadow-2xl"
        />

        {caption && (
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900/90 px-4 py-2 text-xs text-slate-200">
            <ZoomIn className="h-3.5 w-3.5 text-sky-300" />
            <span>{caption}</span>
          </div>
        )}
      </div>
    </div>
  );
}
