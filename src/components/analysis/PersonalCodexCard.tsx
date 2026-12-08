import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Edit3,
  HeartPulse,
  Moon,
  Plus,
  ScrollText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DailyBiometricLog,
  PersonalCodexCategory,
  PersonalCodexRule,
} from '../../types/fitness';
import {
  CODEX_CATEGORY_LABELS,
  CODEX_CATEGORY_LIST,
  DEFAULT_PERSONAL_CODEX_RULES,
  computePersonalCodexStats,
} from '../../utils/energyRoiAndCodex';

interface PersonalCodexCardProps {
  dailyLogs: DailyBiometricLog[];
  rules: PersonalCodexRule[];
  onSaveRules: (nextRules: PersonalCodexRule[]) => Promise<void>;
}

const CATEGORY_TEXT_CLASS: Record<PersonalCodexCategory, string> = {
  training: 'text-sky-300',
  dating: 'text-amber-300',
  sleep_mindset: 'text-emerald-300',
};

function formatDelta(
  value: number | null,
  unit: string,
): { text: string; toneClass: string } | null {
  if (value === null) return null;
  if (value === 0) return { text: `0${unit}`, toneClass: 'text-slate-400' };
  const sign = value > 0 ? '+' : '';
  return {
    text: `${sign}${value}${unit}`,
    toneClass: value > 0 ? 'text-emerald-300' : 'text-rose-300',
  };
}

export function PersonalCodexCard({
  dailyLogs,
  rules,
  onSaveRules,
}: PersonalCodexCardProps) {
  const isUsingStarterPreview = rules.length === 0;
  const displayedRules = useMemo<PersonalCodexRule[]>(
    () => (rules.length > 0 ? rules : [...DEFAULT_PERSONAL_CODEX_RULES]),
    [rules],
  );

  const stats = useMemo(
    () => computePersonalCodexStats(dailyLogs),
    [dailyLogs],
  );

  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleCategory, setNewRuleCategory] =
    useState<PersonalCodexCategory>('sleep_mindset');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRuleText, setEditRuleText] = useState('');
  const [editRuleCategory, setEditRuleCategory] =
    useState<PersonalCodexCategory>('sleep_mindset');

  const activeRulesCount = displayedRules.filter((r) => r.active).length;

  async function persistNextRules(nextList: PersonalCodexRule[]) {
    setSaving(true);
    try {
      await onSaveRules(nextList);
    } finally {
      setSaving(false);
    }
  }

  async function handleAdoptStarterRules() {
    await persistNextRules([...DEFAULT_PERSONAL_CODEX_RULES]);
  }

  async function handleToggleRuleActive(ruleId: string) {
    const next = displayedRules.map((item) =>
      item.id === ruleId ? { ...item, active: !item.active } : item,
    );
    await persistNextRules(next);
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    const clean = newRuleText.trim();
    if (!clean || saving) return;
    const created: PersonalCodexRule = {
      id: `codex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      rule: clean.slice(0, 220),
      category: newRuleCategory,
      active: true,
    };
    const base = rules.length > 0 ? rules : [...DEFAULT_PERSONAL_CODEX_RULES];
    await persistNextRules([...base, created]);
    setNewRuleText('');
  }

  function startEdit(rule: PersonalCodexRule) {
    setEditingId(rule.id);
    setEditRuleText(rule.rule);
    setEditRuleCategory(rule.category);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId || !editRuleText.trim() || saving) return;
    const next = displayedRules.map((item) =>
      item.id === editingId
        ? {
            ...item,
            rule: editRuleText.trim().slice(0, 220),
            category: editRuleCategory,
          }
        : item,
    );
    await persistNextRules(next);
    setEditingId(null);
  }

  async function handleDeleteRule(ruleId: string) {
    const next = displayedRules.filter((item) => item.id !== ruleId);
    await persistNextRules(next);
    if (editingId === ruleId) {
      setEditingId(null);
    }
  }

  const sleepDelta = formatDelta(stats.sleepDeltaHours, 'ч');
  const hrvDelta = formatDelta(stats.hrvDeltaMs, ' ms');
  const successDelta = formatDelta(stats.successDeltaPct, '%');

  return (
    <section
      data-testid="personal-codex-card"
      data-module-id="analysis-personal-codex"
      aria-label="Личен Кодекс и статистика на правилата"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 space-y-5"
    >
      {/* Заглавие */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <ScrollText
              className="h-4 w-4 text-emerald-400 shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-bold text-white sm:text-lg">
              Личен Кодекс и статистика на правилата
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Твоите непоклатими принципи + директно сравнение на съня, HRV и успешните дни при спазен срещу нарушен кодекс.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs shrink-0">
          <span className="font-mono tabular-nums text-slate-300">
            {activeRulesCount} активни правила
          </span>
          {stats.adherencePct !== null && (
            <>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono font-bold tabular-nums text-emerald-300">
                {stats.adherencePct}% спазване ({stats.followed.daysCount}/
                {stats.totalTrackedDays})
              </span>
            </>
          )}
        </div>
      </div>

      {/* Сравнение: Спазен Кодекс vs. Нарушен Кодекс */}
      <div
        data-testid="codex-comparison-panel"
        className="grid grid-cols-1 gap-3 md:grid-cols-3"
      >
        {/* Метрика 1: Среден сън */}
        <div className="rounded-xl border border-white/10 bg-[#131924] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Moon className="h-3.5 w-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              <span>Среден сън</span>
            </span>
            {sleepDelta && (
              <span
                className={`font-mono text-xs font-bold tabular-nums ${sleepDelta.toneClass}`}
              >
                {sleepDelta.text}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
                Спазен ({stats.followed.daysCount}д)
              </div>
              <div
                data-testid="codex-followed-sleep"
                className="font-mono text-base font-bold tabular-nums text-white"
              >
                {stats.followed.avgSleepHours !== null
                  ? `${stats.followed.avgSleepHours} ч`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-rose-300/80">
                Нарушен ({stats.broken.daysCount}д)
              </div>
              <div
                data-testid="codex-broken-sleep"
                className="font-mono text-base font-bold tabular-nums text-slate-300"
              >
                {stats.broken.avgSleepHours !== null
                  ? `${stats.broken.avgSleepHours} ч`
                  : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Метрика 2: Среден HRV */}
        <div className="rounded-xl border border-white/10 bg-[#131924] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <HeartPulse
                className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span>Среден HRV</span>
            </span>
            {hrvDelta && (
              <span
                className={`font-mono text-xs font-bold tabular-nums ${hrvDelta.toneClass}`}
              >
                {hrvDelta.text}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
                Спазен
              </div>
              <div
                data-testid="codex-followed-hrv"
                className="font-mono text-base font-bold tabular-nums text-white"
              >
                {stats.followed.avgHrv !== null
                  ? `${stats.followed.avgHrv} ms`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-rose-300/80">
                Нарушен
              </div>
              <div
                data-testid="codex-broken-hrv"
                className="font-mono text-base font-bold tabular-nums text-slate-300"
              >
                {stats.broken.avgHrv !== null
                  ? `${stats.broken.avgHrv} ms`
                  : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Метрика 3: Дял успешни дни */}
        <div className="rounded-xl border border-white/10 bg-[#131924] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Sparkles
                className="h-3.5 w-3.5 text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <span>Успешни дни</span>
            </span>
            {successDelta && (
              <span
                className={`font-mono text-xs font-bold tabular-nums ${successDelta.toneClass}`}
              >
                {successDelta.text}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
                Спазен
              </div>
              <div
                data-testid="codex-followed-success"
                className="font-mono text-base font-bold tabular-nums text-white"
              >
                {stats.followed.successfulDaysPct !== null
                  ? `${stats.followed.successfulDaysPct}%`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-rose-300/80">
                Нарушен
              </div>
              <div
                data-testid="codex-broken-success"
                className="font-mono text-base font-bold tabular-nums text-slate-300"
              >
                {stats.broken.successfulDaysPct !== null
                  ? `${stats.broken.successfulDaysPct}%`
                  : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Списък с правила */}
      <div className="space-y-2.5">
        {isUsingStarterPreview && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-3.5 py-2.5 text-xs">
            <span className="text-emerald-200">
              Показани са 4 примерни стартови правила. Можеш да ги запазиш, редактираш или добавиш свои.
            </span>
            <button
              type="button"
              data-testid="codex-adopt-starters-btn"
              disabled={saving}
              onClick={() => void handleAdoptStarterRules()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Запази стартовите правила</span>
            </button>
          </div>
        )}

        <ul
          data-testid="personal-codex-rules-list"
          className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#111722]"
        >
          {displayedRules.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <li
                key={item.id}
                data-testid={`codex-rule-${item.id}`}
                className="px-3.5 py-2.5"
              >
                {isEditing ? (
                  <form
                    onSubmit={handleSaveEdit}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <input
                      type="text"
                      value={editRuleText}
                      onChange={(e) => setEditRuleText(e.target.value)}
                      aria-label="Редактирай правило"
                      className="h-9 flex-1 rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
                    />
                    <select
                      value={editRuleCategory}
                      onChange={(e) =>
                        setEditRuleCategory(
                          e.target.value as PersonalCodexCategory,
                        )
                      }
                      aria-label="Категория на правилото"
                      className="h-9 rounded-lg border border-white/15 bg-[#0F141F] px-2.5 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
                    >
                      {CODEX_CATEGORY_LIST.map((cat) => (
                        <option key={cat} value={cat}>
                          {CODEX_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="submit"
                        disabled={saving || !editRuleText.trim()}
                        className="inline-flex h-9 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)] disabled:opacity-45"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Запази</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Откажи редакцията"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-[#131924] text-slate-400 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleToggleRuleActive(item.id)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      {item.active ? (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="mt-0.5 h-4 w-4 text-slate-600 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs leading-relaxed ${
                            item.active
                              ? 'font-medium text-white'
                              : 'line-through text-slate-500'
                          }`}
                        >
                          {item.rule}
                        </p>
                        <span
                          className={`text-[10px] font-semibold ${
                            item.active
                              ? CATEGORY_TEXT_CLASS[item.category]
                              : 'text-slate-600'
                          }`}
                        >
                          {CODEX_CATEGORY_LABELS[item.category]}
                          {!item.active ? ' · На пауза' : ''}
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        aria-label="Редактирай правилото"
                        className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-white/[0.06] hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDeleteRule(item.id)}
                        aria-label="Изтрий правилото"
                        className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Форма за добавяне на ново правило */}
      <form
        onSubmit={handleAddRule}
        data-testid="codex-add-rule-form"
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          data-testid="codex-new-rule-input"
          value={newRuleText}
          onChange={(e) => setNewRuleText(e.target.value)}
          placeholder="Добави ново лично правило към Кодекса…"
          className="h-9 flex-1 rounded-lg border border-white/15 bg-[#131924] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
        />
        <select
          data-testid="codex-new-rule-category"
          value={newRuleCategory}
          onChange={(e) =>
            setNewRuleCategory(e.target.value as PersonalCodexCategory)
          }
          aria-label="Категория на новото правило"
          className="h-9 rounded-lg border border-white/15 bg-[#131924] px-2.5 text-xs text-white focus:border-[var(--accent)] focus:outline-none shrink-0"
        >
          {CODEX_CATEGORY_LIST.map((cat) => (
            <option key={cat} value={cat}>
              {CODEX_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          data-testid="codex-add-rule-submit"
          disabled={saving || !newRuleText.trim()}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Добави правило</span>
        </button>
      </form>
    </section>
  );
}
