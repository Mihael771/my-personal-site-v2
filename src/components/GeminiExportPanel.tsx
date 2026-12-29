import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Lock,
} from 'lucide-react';
import type { DiaryState } from '../types/fitness';
import {
  GEMINI_EXPORT_RANGES,
  type GeminiExportFormat,
  type GeminiExportRange,
  buildGeminiExportPayload,
  triggerGeminiFileDownload,
} from '../utils/geminiExporter';

interface GeminiExportPanelProps {
  diaryState?: DiaryState;
}

export function GeminiExportPanel({ diaryState }: GeminiExportPanelProps) {
  const [range, setRange] = useState<GeminiExportRange>('7');
  const [format, setFormat] = useState<GeminiExportFormat>('markdown');
  const [showPreview, setShowPreview] = useState(false);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const payload = useMemo(() => {
    if (!diaryState) return null;
    return buildGeminiExportPayload(diaryState, range, format);
  }, [diaryState, range, format]);

  if (!diaryState || !payload) {
    return null;
  }

  function handleDownload() {
    if (!payload) return;
    triggerGeminiFileDownload(payload);
    setDownloadToast(`Изтеглен файл: ${payload.filename} (${payload.stats.sizeLabel})`);
    window.setTimeout(() => setDownloadToast(null), 5000);
  }

  async function handleCopy() {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      setDownloadToast('Копирането не успя — използвай бутона за изтегляне на файл.');
      window.setTimeout(() => setDownloadToast(null), 4000);
    }
  }

  const windowLabel = payload.stats.startDate
    ? `${payload.stats.startDate} → ${payload.stats.endDate}`
    : `Цялата база до ${payload.stats.endDate}`;

  return (
    <section
      data-module-id="gemini-file-export"
      data-testid="gemini-export-panel"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2">
            <FileText
              className="h-4 w-4 text-emerald-400 shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-bold text-white">
              Експорт на файлове за Gemini (0 API)
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Изтегли чист файл за директно качване в Gemini Web / AI Studio — за последните
            1, 2, 3, 7, 14 дни или цялата база данни. Всички API ключове се премахват автоматично.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200 whitespace-nowrap shrink-0">
          <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Без API ключове</span>
        </span>
      </div>

      {/* Избор на период и формат */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <span className="block text-[11px] font-semibold text-slate-400">
            Период за експорт:
          </span>
          <div
            role="group"
            aria-label="Период за експорт за Gemini"
            className="flex flex-wrap items-center gap-1.5"
          >
            {GEMINI_EXPORT_RANGES.map((opt) => {
              const active = range === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`gemini-export-range-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => setRange(opt.id)}
                  className={`min-h-[36px] rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'border-white/10 bg-[#131924] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {opt.shortLabelBg}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-[11px] font-semibold text-slate-400">
            Формат на файла:
          </span>
          <div
            role="group"
            aria-label="Формат на файла за Gemini"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#131924] p-1"
          >
            <button
              type="button"
              data-testid="gemini-export-format-markdown"
              aria-pressed={format === 'markdown'}
              onClick={() => setFormat('markdown')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                format === 'markdown'
                  ? 'bg-white/12 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Markdown (.md)</span>
            </button>
            <button
              type="button"
              data-testid="gemini-export-format-json"
              aria-pressed={format === 'json'}
              onClick={() => setFormat('json')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                format === 'json'
                  ? 'bg-white/12 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>JSON (.json)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Обобщение на подготвения файл */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#131924] p-3">
          <div className="text-[11px] text-slate-400">Обхват</div>
          <div
            data-testid="gemini-export-window"
            className="mt-0.5 font-mono text-xs font-semibold text-white"
          >
            {windowLabel}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#131924] p-3">
          <div className="text-[11px] text-slate-400">Дневни записи</div>
          <div
            data-testid="gemini-export-daily-count"
            className="mt-0.5 font-mono text-base font-bold tabular-nums text-white"
          >
            {payload.stats.dailyLogsCount}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#131924] p-3">
          <div className="text-[11px] text-slate-400">Тренировки / Витални</div>
          <div
            data-testid="gemini-export-workouts-count"
            className="mt-0.5 font-mono text-base font-bold tabular-nums text-white"
          >
            {payload.stats.workoutsCount} / {payload.stats.illnessCount}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#131924] p-3">
          <div className="text-[11px] text-slate-400">Размер / Токени</div>
          <div
            data-testid="gemini-export-size"
            className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-300"
          >
            {payload.stats.sizeLabel} · ~{payload.stats.approxTokens.toLocaleString('bg-BG')} т.
          </div>
        </div>
      </div>

      {/* Бутони за действие */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          data-testid="gemini-export-download-btn"
          onClick={handleDownload}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Изтегли файл ({payload.filename})</span>
        </button>

        <button
          type="button"
          data-testid="gemini-export-copy-btn"
          onClick={() => void handleCopy()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#131924] px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{copied ? 'Копирано!' : 'Копирай текста'}</span>
        </button>

        <button
          type="button"
          data-testid="gemini-export-preview-toggle"
          onClick={() => setShowPreview((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#131924] px-3 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap"
        >
          {showPreview ? (
            <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{showPreview ? 'Скрий прегледа' : 'Преглед на файла'}</span>
        </button>
      </div>

      {downloadToast && (
        <p
          role="status"
          data-testid="gemini-export-feedback"
          className="text-xs font-medium text-emerald-300"
        >
          {downloadToast}
        </p>
      )}

      {showPreview && (
        <div className="rounded-xl border border-white/10 bg-[#0B1019] p-3.5">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-mono">{payload.filename}</span>
            <span className="font-mono tabular-nums">
              Показани първите {Math.min(2600, payload.content.length)} от {payload.content.length} знака
            </span>
          </div>
          <pre
            data-testid="gemini-export-preview-content"
            className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-300"
          >
            {payload.content.slice(0, 2600)}
            {payload.content.length > 2600 ? '\n\n… (изтегли пълния файл за цялото съдържание)' : ''}
          </pre>
        </div>
      )}
    </section>
  );
}
