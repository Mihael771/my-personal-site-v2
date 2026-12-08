import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Compass,
  Copy,
  RefreshCw,
} from 'lucide-react';
import {
  DATE_BUDGET_OPTIONS,
  DATE_STAGE_OPTIONS,
  DATE_TIME_OPTIONS,
  DATE_WEATHER_OPTIONS,
  formatDateBlueprintAsText,
  generateDateBlueprint,
  type DateBlueprintFilters,
  type DateBlueprintOption,
  type GenerateDateBlueprintResult,
} from '../utils/dateBlueprintEngine';

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function FilterGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  testIdPrefix,
}: {
  label: string;
  options: DateBlueprintOption<T>[];
  value: T;
  onChange: (next: T) => void;
  testIdPrefix: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-slate-300">{label}</div>
      <div
        role="group"
        aria-label={label}
        className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-[#131924] p-1"
      >
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              data-testid={`${testIdPrefix}-${opt.id}`}
              aria-pressed={active}
              onClick={() => onChange(opt.id)}
              className={`min-h-[36px] flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const DEFAULT_FILTERS: DateBlueprintFilters = {
  stage: 'first_date',
  budget: 'medium',
  timeOfDay: 'evening',
  weather: 'outdoor_warm',
};

export function DateBlueprintPlannerCard() {
  const [filters, setFilters] = useState<DateBlueprintFilters>(DEFAULT_FILTERS);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [result, setResult] = useState<GenerateDateBlueprintResult | null>(null);
  const [copied, setCopied] = useState(false);

  function handleFilterChange<K extends keyof DateBlueprintFilters>(
    key: K,
    nextVal: DateBlueprintFilters[K],
  ) {
    const nextFilters = { ...filters, [key]: nextVal };
    setFilters(nextFilters);
    setSeenIds([]);
    setCopied(false);
    // If a plan is already displayed, update immediately to match the new filters
    if (result) {
      const fresh = generateDateBlueprint(nextFilters, []);
      setResult(fresh);
      setSeenIds([fresh.scenario.id]);
    }
  }

  function handleGenerate() {
    const fresh = generateDateBlueprint(filters, []);
    setResult(fresh);
    setSeenIds([fresh.scenario.id]);
    setCopied(false);
  }

  function handleAnotherVariant() {
    const nextSeen =
      result && !seenIds.includes(result.scenario.id)
        ? [...seenIds, result.scenario.id]
        : seenIds;
    const next = generateDateBlueprint(filters, nextSeen);
    const updatedSeen = nextSeen.includes(next.scenario.id)
      ? [next.scenario.id]
      : [...nextSeen, next.scenario.id];
    setResult(next);
    setSeenIds(updatedSeen);
    setCopied(false);
  }

  async function handleCopyPlan() {
    if (!result) return;
    const text = formatDateBlueprintAsText(result.scenario);
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  }

  return (
    <section
      data-testid="date-blueprint-planner-card"
      data-module-id="date-blueprint-planner"
      aria-label="Генератор на сценарии за срещи"
      className="mt-5 rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      {/* Заглавна лента */}
      <div className="flex flex-col gap-2 border-b border-white/[0.08] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Compass
              className="h-4 w-4 text-[var(--accent-text)] shrink-0"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-white">
              Генератор на сценарии за срещи
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Двуетапен план, 3 естествени теми за разговор и 2 логистични детайла — мигновено и без API заявки.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap shrink-0">
          <span>Локална база</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-300">0 API</span>
        </div>
      </div>

      {/* 4-те филтъра */}
      <div className="mt-4 space-y-3">
        <FilterGroup
          label="Етап"
          options={DATE_STAGE_OPTIONS}
          value={filters.stage}
          onChange={(val) => handleFilterChange('stage', val)}
          testIdPrefix="blueprint-stage"
        />

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <FilterGroup
              label="Бюджет"
              options={DATE_BUDGET_OPTIONS}
              value={filters.budget}
              onChange={(val) => handleFilterChange('budget', val)}
              testIdPrefix="blueprint-budget"
            />
          </div>
          <div className="lg:col-span-3">
            <FilterGroup
              label="Част от деня"
              options={DATE_TIME_OPTIONS}
              value={filters.timeOfDay}
              onChange={(val) => handleFilterChange('timeOfDay', val)}
              testIdPrefix="blueprint-time"
            />
          </div>
          <div className="lg:col-span-4">
            <FilterGroup
              label="Условия"
              options={DATE_WEATHER_OPTIONS}
              value={filters.weather}
              onChange={(val) => handleFilterChange('weather', val)}
              testIdPrefix="blueprint-weather"
            />
          </div>
        </div>
      </div>

      {/* Бутони за генериране и ротация */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-white/[0.08] pt-4">
        <button
          type="button"
          data-testid="blueprint-generate-btn"
          onClick={handleGenerate}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] whitespace-nowrap shrink-0"
        >
          <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Генерирай план за среща</span>
        </button>

        <button
          type="button"
          data-testid="blueprint-another-btn"
          onClick={handleAnotherVariant}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#131924] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Друг вариант</span>
        </button>

        {result && (
          <button
            type="button"
            data-testid="blueprint-copy-btn"
            onClick={() => void handleCopyPlan()}
            className="ml-auto inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#131924] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-emerald-300">Копирано</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Копирай плана</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Резултат: Структуриран план в 3 части */}
      {!result ? (
        <div
          data-testid="blueprint-empty-state"
          className="mt-4 border-t border-white/[0.08] pt-4 text-xs text-slate-400"
        >
          Избери етапа, бюджета, частта от деня и условията по-горе и натисни{' '}
          <span className="font-semibold text-slate-200">
            „Генерирай план за среща“
          </span>{' '}
          за готов двуетапен сценарий.
        </div>
      ) : (
        <div
          data-testid="blueprint-result"
          className="mt-5 space-y-5 border-t border-white/10 pt-5"
        >
          {/* Заглавие на сценария и метаданни (clean unboxed text) */}
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-mono tabular-nums text-[var(--accent-text)]">
                Вариант {result.variantIndex}/{result.totalPoolSize}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {result.matchType === 'exact'
                  ? 'Точно съвпадение по филтрите'
                  : 'Близък алтернативен вариант'}
              </span>
            </div>
            <h3
              data-testid="blueprint-scenario-title"
              className="mt-1 text-base font-bold text-white text-balance"
            >
              {result.scenario.title}
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
              {result.scenario.vibeLine}
            </p>
          </div>

          {/* Част 1: Двуетапна структура */}
          <div className="space-y-3 border-t border-white/[0.08] pt-4">
            <h4 className="text-xs font-semibold text-slate-200">
              01. Двуетапна структура
            </h4>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    {result.scenario.part1.title}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                    {result.scenario.part1.duration}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  {result.scenario.part1.description}
                </p>
              </div>

              <div className="space-y-1 md:border-l md:border-white/[0.08] md:pl-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    {result.scenario.part2.title}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                    {result.scenario.part2.duration}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  {result.scenario.part2.description}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-lg bg-[#131924] px-3.5 py-2.5 text-xs text-slate-300">
              <ArrowRight
                className="mt-0.5 h-3.5 w-3.5 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold text-slate-200">
                  Плавен преход:{' '}
                </span>
                <span>{result.scenario.transition}</span>
              </div>
            </div>
          </div>

          {/* Част 2 и Част 3 в 2 колони */}
          <div className="grid grid-cols-1 gap-5 border-t border-white/[0.08] pt-4 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-7">
              <h4 className="text-xs font-semibold text-slate-200">
                02. 3 естествени теми / закачки (без интервю-въпроси)
              </h4>
              <ol className="divide-y divide-white/[0.06]">
                {result.scenario.conversationSparks.map((spark, idx) => (
                  <li
                    key={spark}
                    className="flex items-baseline gap-2.5 py-2 text-xs leading-relaxed text-slate-200"
                  >
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--accent-text)] shrink-0">
                      0{idx + 1}.
                    </span>
                    <span>{spark}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-2 border-t border-white/[0.08] pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <h4 className="text-xs font-semibold text-slate-200">
                03. 2 практични логистични детайла
              </h4>
              <ol className="divide-y divide-white/[0.06]">
                {result.scenario.logistics.map((detail, idx) => (
                  <li
                    key={detail}
                    className="flex items-baseline gap-2.5 py-2 text-xs leading-relaxed text-slate-300"
                  >
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-400 shrink-0">
                      0{idx + 1}.
                    </span>
                    <span>{detail}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
