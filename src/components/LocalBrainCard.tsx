import { useMemo, useState } from 'react';
import {
  Brain,
  Check,
  Edit3,
  Minus,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DailyBiometricLog,
  HevyWorkout,
  LocalBrainCategory,
  LocalBrainRule,
  LocalBrainSource,
} from '../types/fitness';
import {
  discoverStatisticalRulesLocally,
  extractLocalKeywords,
  sanitizeLocalBrainRules,
} from '../utils/localBrain';

interface LocalBrainCardProps {
  rules: LocalBrainRule[];
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  onSaveRules: (nextRules: LocalBrainRule[]) => Promise<void>;
}

const CATEGORY_OPTIONS: Array<{ id: LocalBrainCategory; label: string }> = [
  { id: 'style', label: 'Стил' },
  { id: 'biometrics', label: 'Биометрия' },
  { id: 'training', label: 'Тренировки' },
  { id: 'dating', label: 'Срещи' },
];

const CATEGORY_LABELS: Record<LocalBrainCategory, string> = {
  style: 'Стил',
  biometrics: 'Биометрия',
  training: 'Тренировки',
  dating: 'Срещи',
};

const CATEGORY_BADGE_CLASSES: Record<LocalBrainCategory, string> = {
  style: 'border-violet-400/35 bg-violet-500/12 text-violet-200',
  biometrics: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200',
  training: 'border-sky-400/35 bg-sky-500/12 text-sky-200',
  dating: 'border-rose-400/35 bg-rose-500/12 text-rose-200',
};

const SOURCE_LABELS: Record<LocalBrainSource, string> = {
  chat_local: 'Чат (локално)',
  stats_auto: 'Авто-статистика',
  feedback: 'Оценка 👍/👎',
  manual: 'Ръчно',
};

export function LocalBrainCard({
  rules,
  dailyLogs,
  hevyWorkouts,
  onSaveRules,
}: LocalBrainCardProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | LocalBrainCategory>('all');
  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleCategory, setNewRuleCategory] = useState<LocalBrainCategory>('style');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editCategory, setEditCategory] = useState<LocalBrainCategory>('style');
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const filteredRules = useMemo(() => {
    const base =
      categoryFilter === 'all'
        ? rules
        : rules.filter((r) => r.category === categoryFilter);
    return [...base].sort(
      (a, b) => b.weight - a.weight || b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [rules, categoryFilter]);

  const totalHits = useMemo(
    () => rules.reduce((sum, r) => sum + (r.hits ?? 0), 0),
    [rules],
  );

  function flashStatus(msg: string) {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 5500);
  }

  async function handleRecalculateStats() {
    setSaving(true);
    try {
      const result = discoverStatisticalRulesLocally(dailyLogs, hevyWorkouts, rules);
      await onSaveRules(result.nextRules);
      flashStatus(result.summary);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddManualRule(e: React.FormEvent) {
    e.preventDefault();
    const clean = newRuleText.trim().slice(0, 320);
    if (clean.length < 4) return;
    setSaving(true);
    try {
      const rule: LocalBrainRule = {
        id: `brain_manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: clean.charAt(0).toUpperCase() + clean.slice(1),
        keywords: extractLocalKeywords(clean),
        category: newRuleCategory,
        weight: 6,
        hits: 0,
        updatedAt: new Date().toISOString(),
        source: 'manual',
      };
      const next = sanitizeLocalBrainRules([rule, ...rules]) ?? [];
      await onSaveRules(next);
      setNewRuleText('');
      flashStatus('Новото правило е запазено локално в database.json (0 API).');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(rule: LocalBrainRule) {
    setEditingId(rule.id);
    setEditText(rule.text);
    setEditCategory(rule.category);
  }

  async function handleSaveEdit(ruleId: string) {
    const clean = editText.trim().slice(0, 320);
    if (clean.length < 4) return;
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const updated = rules.map((r) =>
        r.id === ruleId
          ? {
              ...r,
              text: clean,
              category: editCategory,
              keywords: extractLocalKeywords(clean),
              updatedAt: nowIso,
            }
          : r,
      );
      await onSaveRules(sanitizeLocalBrainRules(updated) ?? []);
      setEditingId(null);
      flashStatus('Правилото е обновено локално.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAdjustWeight(ruleId: string, delta: number) {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const updated = rules.map((r) => {
        if (r.id !== ruleId) return r;
        const nextWeight = Math.max(1, Math.min(20, Math.round((r.weight + delta) * 10) / 10));
        return { ...r, weight: nextWeight, updatedAt: nowIso };
      });
      await onSaveRules(sanitizeLocalBrainRules(updated) ?? []);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    setSaving(true);
    try {
      const remaining = rules.filter((r) => r.id !== ruleId);
      await onSaveRules(remaining);
      if (editingId === ruleId) setEditingId(null);
      flashStatus('Правилото е премахнато от Локалния Мозък.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      data-module-id="local-self-learning-brain"
      data-testid="local-brain-card"
      aria-label="Локален Мозък (0 API обучение)"
      className="mt-6 rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6 space-y-5"
    >
      {/* Заглавие + бутон за локални корелации */}
      <div className="flex flex-col gap-4 border-b border-white/8 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Brain
              className="h-5 w-5 text-[var(--accent-text)] shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold text-white sm:text-xl">
              Локален Мозък (0 API обучение)
            </h2>
            <span className="rounded-md border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 tabular-nums">
              {rules.length} правила · {totalHits} ползвания
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Учи 100% локално от чата, оценките 👍/👎 и биометричните ти корелации без да
            харчи API заявки. Най-релевантните правила се вмъкват автоматично в AI Коуча и
            в „Отвори в Gemini Pro (0 API)“.
          </p>
        </div>

        <button
          type="button"
          data-testid="local-brain-recalculate-btn"
          disabled={saving}
          onClick={() => void handleRecalculateStats()}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/12 px-4 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-300 hover:bg-emerald-500/20 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 shrink-0 ${saving ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Преизчисли уроци от данните ми (Локално)</span>
        </button>
      </div>

      {statusMessage && (
        <div
          role="status"
          data-testid="local-brain-status"
          className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
        >
          {statusMessage}
        </div>
      )}

      {/* Бързо ръчно добавяне на правило */}
      <form
        onSubmit={(e) => void handleAddManualRule(e)}
        className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          data-testid="local-brain-add-input"
          value={newRuleText}
          onChange={(e) => setNewRuleText(e.target.value)}
          placeholder="Добави лично правило (напр. „Отговаряй сбито в 3 точки, без общи приказки“)…"
          aria-label="Текст на ново локално правило"
          className="h-10 flex-1 rounded-xl border border-white/12 bg-[#131924] px-3.5 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
        />
        <select
          aria-label="Категория на правилото"
          value={newRuleCategory}
          onChange={(e) => setNewRuleCategory(e.target.value as LocalBrainCategory)}
          className="h-10 rounded-xl border border-white/12 bg-[#131924] px-3 text-xs text-slate-200 focus:border-[var(--accent)] focus:outline-none"
        >
          {CATEGORY_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          data-testid="local-brain-add-btn"
          disabled={saving || newRuleText.trim().length < 4}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Добави</span>
        </button>
      </form>

      {/* Филтри по категория */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            categoryFilter === 'all'
              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-white'
              : 'border-white/10 bg-[#131924] text-slate-400 hover:text-white'
          }`}
        >
          Всички ({rules.length})
        </button>
        {CATEGORY_OPTIONS.map((cat) => {
          const count = rules.filter((r) => r.category === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                categoryFilter === cat.id
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-white'
                  : 'border-white/10 bg-[#131924] text-slate-400 hover:text-white'
              }`}
            >
              {cat.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Списък с научените правила */}
      {filteredRules.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/12 bg-[#131924]/50 p-5 text-center text-xs text-slate-400">
          {rules.length === 0
            ? 'Все още няма запазени правила. Напиши в чата напр. „Запомни: отговаряй ми кратко и директно“, оцени отговор с 👍/👎 или натисни „Преизчисли уроци от данните ми (Локално)“.'
            : 'Няма правила в избраната категория.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRules.map((rule) => {
            const isEditing = editingId === rule.id;
            const weightPct = Math.min(100, Math.round((rule.weight / 20) * 100));

            return (
              <div
                key={rule.id}
                data-testid={`local-brain-rule-${rule.id}`}
                className="rounded-xl border border-white/10 bg-[#131924] p-3.5 space-y-2.5"
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      rows={2}
                      className="w-full rounded-lg border border-white/15 bg-[#0B0F17] p-2.5 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <select
                        value={editCategory}
                        onChange={(e) =>
                          setEditCategory(e.target.value as LocalBrainCategory)
                        }
                        className="h-8 rounded-lg border border-white/15 bg-[#0B0F17] px-2.5 text-xs text-slate-200 focus:border-[var(--accent)] focus:outline-none"
                      >
                        {CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(rule.id)}
                          disabled={saving || editText.trim().length < 4}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)] disabled:opacity-45"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Запази</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/12 px-2.5 text-xs text-slate-300 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Отказ</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`rounded-md border px-2 py-0.5 font-semibold ${CATEGORY_BADGE_CLASSES[rule.category]}`}
                          >
                            {CATEGORY_LABELS[rule.category]}
                          </span>
                          <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-slate-400">
                            {SOURCE_LABELS[rule.source]}
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            Ползвано {rule.hits}×
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed text-slate-100">
                          {rule.text}
                        </p>
                      </div>

                      {/* Тежест + редакция / триене */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0F17] px-2 py-1">
                          <button
                            type="button"
                            aria-label="Намали тежестта"
                            disabled={saving || rule.weight <= 1}
                            onClick={() => void handleAdjustWeight(rule.id, -1)}
                            className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-35"
                          >
                            <Minus className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <span className="min-w-[68px] text-center font-mono text-[11px] font-semibold text-amber-300 tabular-nums">
                            Тежест {rule.weight}
                          </span>
                          <button
                            type="button"
                            aria-label="Увеличи тежестта"
                            disabled={saving || rule.weight >= 20}
                            onClick={() => void handleAdjustWeight(rule.id, 1)}
                            className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-35"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          aria-label="Редактирай правилото"
                          onClick={() => startEdit(rule)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#0B0F17] text-slate-300 transition-colors hover:border-white/25 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Изтрий правилото"
                          disabled={saving}
                          onClick={() => void handleDeleteRule(rule.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#0B0F17] text-slate-400 transition-colors hover:border-rose-500/45 hover:bg-rose-950/30 hover:text-rose-200 disabled:opacity-45"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Лента на тежестта + ключови думи */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {rule.keywords.slice(0, 6).map((kw) => (
                          <span
                            key={kw}
                            className="rounded bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
                          >
                            #{kw}
                          </span>
                        ))}
                      </div>
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-amber-400/80 transition-all"
                          style={{ width: `${weightPct}%` }}
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
