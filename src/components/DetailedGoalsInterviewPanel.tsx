import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Compass,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiModelSelection,
  ApiQuotaState,
  DailyBiometricLog,
  DeepInterviewAnswer,
  DetailedGoalsAndRoutineProfile,
  DetailedPrimaryFocus,
  DiaryState,
  EnergyPeakWindow,
  HevyWorkout,
  PainInjuryEntry,
  PreferredGymWindow,
  RoutineActivityLevel,
  TrainsFastedOrFed,
  WeekendStyle,
} from '../types/fitness';
import {
  ACTIVITY_LEVEL_LABELS,
  DEEP_INTERVIEW_QUESTIONS,
  DEEP_INTERVIEW_STAGES,
  ENERGY_PEAK_LABELS,
  GYM_WINDOW_LABELS,
  OBSTACLE_PRESETS,
  PRIMARY_FOCUS_LABELS,
  TRAINS_FED_LABELS,
  WALKING_OPPORTUNITY_PRESETS,
  WEEKDAY_SHORT_LABELS,
  WEEKEND_STYLE_LABELS,
  applyInterviewAnswersToProfile,
  buildDefaultDetailedGoalsProfile,
  generateMasterBlueprintWithAi,
} from '../utils/dailyPlannerEngine';

export interface DetailedGoalsInterviewPanelProps {
  diaryState: DiaryState;
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  painInjuries?: PainInjuryEntry[];
  geminiApiKey?: string;
  aiModelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  geminiApiEnabled?: boolean;
  onSaveApiQuotaState?: (next: ApiQuotaState) => Promise<void> | void;
  onSaveProfile: (
    nextProfile: DetailedGoalsAndRoutineProfile,
    options?: { syncBrainRules?: boolean },
  ) => Promise<void> | void;
  onJumpToModule?: (moduleId: string) => void;
  onHandoffToLiveCoach?: (question: string) => void;
}

export function DetailedGoalsInterviewPanel({
  diaryState,
  dailyLogs,
  hevyWorkouts,
  painInjuries = [],
  geminiApiKey,
  aiModelSelection,
  apiQuotaState,
  geminiApiEnabled = true,
  onSaveApiQuotaState,
  onSaveProfile,
  onJumpToModule,
  onHandoffToLiveCoach,
}: DetailedGoalsInterviewPanelProps) {
  const initialProfile = useMemo(
    () => diaryState.detailedGoalsProfile ?? buildDefaultDetailedGoalsProfile(diaryState),
    [diaryState],
  );

  const [draft, setDraft] = useState<DetailedGoalsAndRoutineProfile>(initialProfile);
  const [activeTab, setActiveTab] = useState<'interview' | 'editor'>(() =>
    diaryState.detailedGoalsProfile?.interviewCompletedAt ? 'editor' : 'interview',
  );
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answerMap, setAnswerMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const a of initialProfile.interviewAnswers) {
      map[a.questionId] = a.answer;
    }
    return map;
  });
  const [newGoalStatement, setNewGoalStatement] = useState('');
  const [saving, setSaving] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (diaryState.detailedGoalsProfile) {
      setDraft(diaryState.detailedGoalsProfile);
      const nextMap: Record<string, string> = {};
      for (const a of diaryState.detailedGoalsProfile.interviewAnswers) {
        nextMap[a.questionId] = a.answer;
      }
      setAnswerMap((prev) => ({ ...prev, ...nextMap }));
    }
  }, [diaryState.detailedGoalsProfile]);

  const currentQuestion = DEEP_INTERVIEW_QUESTIONS[questionIndex] ?? DEEP_INTERVIEW_QUESTIONS[0];
  const answeredCount = useMemo(
    () =>
      DEEP_INTERVIEW_QUESTIONS.filter((q) => (answerMap[q.id] ?? '').trim().length > 0).length,
    [answerMap],
  );

  const stageProgress = useMemo(() => {
    return DEEP_INTERVIEW_STAGES.map((stage) => {
      const qs = DEEP_INTERVIEW_QUESTIONS.filter((q) => q.stageId === stage.id);
      const done = qs.filter((q) => (answerMap[q.id] ?? '').trim().length > 0).length;
      const firstIndex = DEEP_INTERVIEW_QUESTIONS.findIndex((q) => q.stageId === stage.id);
      return { ...stage, total: qs.length, done, firstIndex };
    });
  }, [answerMap]);

  function buildAnswersArray(): DeepInterviewAnswer[] {
    return DEEP_INTERVIEW_QUESTIONS.map((q) => ({
      stage: q.stageTitle,
      questionId: q.id,
      question: q.question,
      answer: (answerMap[q.id] ?? '').trim(),
    })).filter((a) => a.answer.length > 0);
  }

  function handleSelectQuickOption(option: string) {
    const q = currentQuestion;
    setAnswerMap((prev) => {
      const existing = (prev[q.id] ?? '').trim();
      if (!q.multiSelect) {
        return { ...prev, [q.id]: option };
      }
      const parts = existing
        ? existing
            .split(/,\s*/)
            .map((p) => p.trim())
            .filter(Boolean)
        : [];
      const exists = parts.includes(option);
      const nextParts = exists ? parts.filter((p) => p !== option) : [...parts, option];
      return { ...prev, [q.id]: nextParts.join(', ') };
    });
  }

  async function handleSaveProgressOnly() {
    setSaving(true);
    setFeedback(null);
    try {
      const answers = buildAnswersArray();
      const hydrated = applyInterviewAnswersToProfile(draft, answers);
      setDraft(hydrated);
      await onSaveProfile(hydrated, { syncBrainRules: true });
      setFeedback(`Запазени са ${answers.length}/${DEEP_INTERVIEW_QUESTIONS.length} отговора и целите са синхронизирани.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleFinishInterviewAndSynthesize() {
    setSynthesizing(true);
    setFeedback(null);
    try {
      const answers = buildAnswersArray();
      const nowIso = new Date().toISOString();
      const hydrated = applyInterviewAnswersToProfile(draft, answers, nowIso);
      const bp = await generateMasterBlueprintWithAi({
        profile: hydrated,
        dailyLogs,
        hevyWorkouts,
        painInjuries,
        geminiApiKey,
        aiModelSelection,
        apiQuotaState,
        onQuotaStateChange: (nextQuota) => {
          void onSaveApiQuotaState?.(nextQuota);
        },
        geminiApiEnabled,
      });
      const finalProfile: DetailedGoalsAndRoutineProfile = {
        ...hydrated,
        aiMasterBlueprintSummaryBg: bp.summaryBg,
      };
      setDraft(finalProfile);
      await onSaveProfile(finalProfile, { syncBrainRules: true });
      setFeedback(
        bp.usedGemini
          ? `Интервюто е запазено и стратегията е синтезирана с ${bp.modelUsed} + синхронизирана с целите и Локалния Мозък.`
          : 'Интервюто е запазено и стратегията е синтезирана 100% локално (0 API) + синхронизирана с целите и Локалния Мозък.',
      );
    } finally {
      setSynthesizing(false);
    }
  }

  async function handleSaveEditorForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const answers = buildAnswersArray();
      const merged: DetailedGoalsAndRoutineProfile = {
        ...draft,
        interviewAnswers: answers.length > 0 ? answers : draft.interviewAnswers,
      };
      await onSaveProfile(merged, { syncBrainRules: true });
      setFeedback('Подробните цели и реалният график са запазени и синхронизирани с базата и AI коуча.');
    } finally {
      setSaving(false);
    }
  }

  function togglePreferredDay(day: string) {
    setDraft((prev) => {
      const exists = prev.goals.preferredWorkoutDays.includes(day);
      const nextDays = exists
        ? prev.goals.preferredWorkoutDays.filter((d) => d !== day)
        : [...prev.goals.preferredWorkoutDays, day];
      return {
        ...prev,
        goals: {
          ...prev.goals,
          preferredWorkoutDays: nextDays,
          workoutsPerWeekTarget: Math.max(1, nextDays.length),
        },
      };
    });
  }

  function toggleRoutineListItem(field: 'walkingOpportunities' | 'biggestObstacles', value: string) {
    setDraft((prev) => {
      const list = prev.routine[field];
      const next = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
      return {
        ...prev,
        routine: {
          ...prev.routine,
          [field]: next,
        },
      };
    });
  }

  function handleAddGoalStatement() {
    const clean = newGoalStatement.trim();
    if (!clean) return;
    setDraft((prev) => ({
      ...prev,
      goals: {
        ...prev.goals,
        customGoalStatements: [clean, ...prev.goals.customGoalStatements].slice(0, 10),
      },
    }));
    setNewGoalStatement('');
  }

  function handleAddWorkBlock() {
    setDraft((prev) => ({
      ...prev,
      routine: {
        ...prev.routine,
        workOrStudyBlocks: [
          ...prev.routine.workOrStudyBlocks,
          { label: 'Нов блок', start: '14:00', end: '17:00', activityLevel: 'sitting' as const },
        ].slice(0, 6),
      },
    }));
  }

  return (
    <section
      data-module-id="detailed-goals-interview"
      data-testid="detailed-goals-interview-panel"
      className="scroll-mt-36 rounded-2xl border border-white/10 bg-[#0F141F] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
            🎯 Подробни цели, Реален график & Дълбоко AI интервю
          </h2>
          <p className="text-xs leading-relaxed text-slate-400">
            Настрой измеримите си цели и реалния си делничен/уикенд график. Всичко се синхронизира с
            дневния план, целта за крачки, Локалния Мозък и AI Коуча.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-300">
          <span>
            Интервю: <strong className="text-white">{answeredCount}/{DEEP_INTERVIEW_QUESTIONS.length}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Крачки: <strong className="text-white">{draft.goals.dailyStepsTarget.toLocaleString('bg-BG')}</strong>
          </span>
          {onJumpToModule && (
            <button
              type="button"
              onClick={() => onJumpToModule('daily-execution-planner')}
              className="ml-1 inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs font-sans font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Към Плана на деня</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="mt-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="Режим на подробни цели">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'interview'}
          data-testid="goals-tab-interview"
          onClick={() => setActiveTab('interview')}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors ${
            activeTab === 'interview'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
              : 'border-white/10 bg-[#141B27] text-slate-300 hover:border-white/25 hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Дълбоко AI интервю ({DEEP_INTERVIEW_QUESTIONS.length} въпроса)</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'editor'}
          data-testid="goals-tab-editor"
          onClick={() => setActiveTab('editor')}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors ${
            activeTab === 'editor'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
              : 'border-white/10 bg-[#141B27] text-slate-300 hover:border-white/25 hover:text-white'
          }`}
        >
          <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Подробни цели и реален график</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="detailed-goals-feedback"
          className="mt-4 rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-2.5 text-xs text-emerald-200"
        >
          {feedback}
        </div>
      )}

      {/* TAB 1: Deep 24-Question Multi-Step Interview */}
      {activeTab === 'interview' && (
        <div className="mt-5 space-y-4">
          {/* Stage navigator */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {stageProgress.map((st) => {
              const isCurrentStage = st.id === currentQuestion.stageId;
              const stageComplete = st.done === st.total;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setQuestionIndex(Math.max(0, st.firstIndex))}
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    isCurrentStage
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                      : stageComplete
                        ? 'border-emerald-500/35 bg-[#141B27] text-emerald-200 hover:border-emerald-400/50'
                        : 'border-white/10 bg-[#141B27] text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="truncate text-[11px] font-semibold">{st.title}</div>
                  <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
                    {st.done}/{st.total} отговора
                  </div>
                </button>
              );
            })}
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{currentQuestion.stageTitle}</span>
              <span className="font-mono tabular-nums text-slate-300">
                Въпрос {questionIndex + 1} от {DEEP_INTERVIEW_QUESTIONS.length}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-200"
                style={{
                  width: `${Math.round(((questionIndex + 1) / DEEP_INTERVIEW_QUESTIONS.length) * 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Active Question Card */}
          <div
            data-testid="interview-question-card"
            className="rounded-xl border border-white/10 bg-[#141B27] p-4 sm:p-5"
          >
            <label
              htmlFor={`interview-answer-${currentQuestion.id}`}
              className="block font-display text-base font-bold leading-snug text-white"
            >
              {questionIndex + 1}. {currentQuestion.question}
            </label>
            <p className="mt-1 text-xs text-slate-400">{currentQuestion.hint}</p>

            {currentQuestion.quickOptions && currentQuestion.quickOptions.length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-2">
                {currentQuestion.quickOptions.map((opt) => {
                  const currentVal = answerMap[currentQuestion.id] ?? '';
                  const selected = currentQuestion.multiSelect
                    ? currentVal
                        .split(/,\s*/)
                        .map((s) => s.trim())
                        .includes(opt)
                    : currentVal.trim() === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleSelectQuickOption(opt)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                          : 'border-white/12 bg-[#0F141F] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />}
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <textarea
              id={`interview-answer-${currentQuestion.id}`}
              data-testid="interview-answer-textarea"
              rows={3}
              value={answerMap[currentQuestion.id] ?? ''}
              onChange={(e) =>
                setAnswerMap((prev) => ({ ...prev, [currentQuestion.id]: e.target.value }))
              }
              placeholder={currentQuestion.placeholder}
              className="mt-3.5 w-full rounded-xl border border-white/12 bg-[#0B101A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
            />

            {/* Question Navigation */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                data-testid="interview-prev-btn"
                disabled={questionIndex === 0}
                onClick={() => setQuestionIndex((i) => Math.max(0, i - 1))}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/12 bg-[#0F141F] px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Назад</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="interview-save-progress-btn"
                  disabled={saving || synthesizing}
                  onClick={handleSaveProgressOnly}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0F141F] px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 disabled:opacity-50"
                >
                  <span>{saving ? 'Запис…' : 'Запази дотук'}</span>
                </button>

                {questionIndex < DEEP_INTERVIEW_QUESTIONS.length - 1 ? (
                  <button
                    type="button"
                    data-testid="interview-next-btn"
                    onClick={() =>
                      setQuestionIndex((i) => Math.min(DEEP_INTERVIEW_QUESTIONS.length - 1, i + 1))
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
                  >
                    <span>Следващ въпрос</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}

                <button
                  type="button"
                  data-testid="interview-finish-synthesize-btn"
                  disabled={synthesizing || saving}
                  onClick={handleFinishInterviewAndSynthesize}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-4 text-xs font-bold text-emerald-200 transition-colors hover:border-emerald-400 hover:text-white disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {synthesizing
                      ? 'Синтезирам стратегия…'
                      : 'Завърши и синтезирай стратегия'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Full Structured Editor for Goals & Real Routine */}
      {activeTab === 'editor' && (
        <form onSubmit={handleSaveEditorForm} className="mt-5 space-y-6">
          {/* Section A: Concrete Goals */}
          <div className="rounded-xl border border-white/10 bg-[#141B27] p-4 sm:p-5">
            <h3 className="font-display text-sm font-bold text-white">
              1. Конкретни измерими цели
            </h3>
            <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Главен фокус</span>
                <select
                  data-testid="goals-primary-focus-select"
                  value={draft.goals.primaryFocus}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      goals: {
                        ...prev.goals,
                        primaryFocus: e.target.value as DetailedPrimaryFocus,
                      },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 text-xs text-white focus:border-[var(--accent)] focus:outline-none"
                >
                  {(Object.keys(PRIMARY_FOCUS_LABELS) as DetailedPrimaryFocus[]).map((k) => (
                    <option key={k} value={k}>
                      {PRIMARY_FOCUS_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Цел крачки / ден</span>
                <input
                  type="number"
                  min={2000}
                  max={40000}
                  step={500}
                  data-testid="goals-daily-steps-input"
                  value={draft.goals.dailyStepsTarget}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      goals: {
                        ...prev.goals,
                        dailyStepsTarget: Math.max(2000, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Минимум крачки в зает ден (floor)</span>
                <input
                  type="number"
                  min={1500}
                  max={30000}
                  step={500}
                  value={draft.goals.minStepsFloor}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      goals: {
                        ...prev.goals,
                        minStepsFloor: Math.max(1500, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Цел сън (часове)</span>
                <input
                  type="number"
                  min={5}
                  max={11}
                  step={0.5}
                  value={draft.goals.targetSleepHours}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      goals: {
                        ...prev.goals,
                        targetSleepHours: Number(e.target.value) || 8,
                      },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Тренировка (мин) / Път в посока (мин)</span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={20}
                    max={180}
                    aria-label="Продължителност на тренировка в минути"
                    value={draft.goals.workoutDurationMinutes}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        goals: {
                          ...prev.goals,
                          workoutDurationMinutes: Number(e.target.value) || 60,
                        },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    max={90}
                    aria-label="Път до залата в минути"
                    value={draft.goals.gymCommuteOneWayMinutes}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        goals: {
                          ...prev.goals,
                          gymCommuteOneWayMinutes: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Целево тегло (кг) / Мазнини (%)</span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step={0.5}
                    placeholder="кг"
                    aria-label="Целево тегло в килограми"
                    value={draft.goals.targetWeightKg ?? ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        goals: {
                          ...prev.goals,
                          targetWeightKg: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 font-mono text-xs tabular-nums text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                  />
                  <input
                    type="number"
                    step={0.5}
                    placeholder="%"
                    aria-label="Целеви процент мазнини"
                    value={draft.goals.targetBodyFatPercent ?? ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        goals: {
                          ...prev.goals,
                          targetBodyFatPercent: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 font-mono text-xs tabular-nums text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Скелетен мускул (кг) / Целеви срок</span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step={0.5}
                    placeholder="мускул кг"
                    aria-label="Целеви скелетен мускул в килограми"
                    value={draft.goals.targetSkeletalMuscleKg ?? ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        goals: {
                          ...prev.goals,
                          targetSkeletalMuscleKg: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 font-mono text-xs tabular-nums text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                  />
                  <input
                    type="date"
                    aria-label="Целеви срок"
                    value={draft.goals.targetDeadlineDate ?? ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        goals: {
                          ...prev.goals,
                          targetDeadlineDate: e.target.value || undefined,
                        },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-2 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </label>
            </div>

            {/* Preferred workout days */}
            <div className="mt-4">
              <div className="text-xs text-slate-400">
                Предпочитани тренировъчни дни ({draft.goals.workoutsPerWeekTarget}x/седм)
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {WEEKDAY_SHORT_LABELS.map((day) => {
                  const active = draft.goals.preferredWorkoutDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={active}
                      onClick={() => togglePreferredDay(day)}
                      className={`min-h-[34px] min-w-[44px] rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-white'
                          : 'border-white/12 bg-[#0F141F] text-slate-400 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom goal statements */}
            <div className="mt-4 space-y-2">
              <div className="text-xs text-slate-400">Лични формулирани цели</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newGoalStatement}
                  onChange={(e) => setNewGoalStatement(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddGoalStatement();
                    }
                  }}
                  placeholder="Напр. Да сваля мазнините до 13% без да губя сила на лежанка…"
                  className="h-9 flex-1 rounded-lg border border-white/12 bg-[#0B101A] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddGoalStatement}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-[#0F141F] px-3 text-xs font-semibold text-slate-200 hover:border-white/30"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Добави</span>
                </button>
              </div>
              {draft.goals.customGoalStatements.length > 0 && (
                <ul className="space-y-1.5">
                  {draft.goals.customGoalStatements.map((stmt, idx) => (
                    <li
                      key={`${stmt}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0F141F] px-3 py-2 text-xs text-slate-200"
                    >
                      <span>{stmt}</span>
                      <button
                        type="button"
                        aria-label="Премахни цел"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            goals: {
                              ...prev.goals,
                              customGoalStatements: prev.goals.customGoalStatements.filter(
                                (_, i) => i !== idx,
                              ),
                            },
                          }))
                        }
                        className="text-slate-500 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Section B: Real Weekday & Weekend Routine */}
          <div className="rounded-xl border border-white/10 bg-[#141B27] p-4 sm:p-5">
            <h3 className="font-display text-sm font-bold text-white">
              2. Реален делничен и уикенд график
            </h3>

            <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Ставане делник</span>
                <input
                  type="time"
                  value={draft.routine.weekdayWakeTime}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: { ...prev.routine, weekdayWakeTime: e.target.value },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-2.5 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Лягане делник</span>
                <input
                  type="time"
                  value={draft.routine.weekdayBedTime}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: { ...prev.routine, weekdayBedTime: e.target.value },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-2.5 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Ставане уикенд</span>
                <input
                  type="time"
                  value={draft.routine.weekendWakeTime}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: { ...prev.routine, weekendWakeTime: e.target.value },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-2.5 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Лягане уикенд</span>
                <input
                  type="time"
                  value={draft.routine.weekendBedTime}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: { ...prev.routine, weekendBedTime: e.target.value },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-2.5 font-mono text-xs tabular-nums text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </label>
            </div>

            {/* Work/Study blocks */}
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Блокове за работа / учене (делник)</span>
                <button
                  type="button"
                  onClick={handleAddWorkBlock}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Добави блок</span>
                </button>
              </div>
              {draft.routine.workOrStudyBlocks.map((blk, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-white/8 bg-[#0F141F] p-2.5 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    value={blk.label}
                    aria-label="Име на работен блок"
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        routine: {
                          ...prev.routine,
                          workOrStudyBlocks: prev.routine.workOrStudyBlocks.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item,
                          ),
                        },
                      }))
                    }
                    className="h-9 rounded-lg border border-white/10 bg-[#0B101A] px-2.5 text-xs text-white sm:col-span-4"
                  />
                  <input
                    type="time"
                    value={blk.start}
                    aria-label="Начало на блок"
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        routine: {
                          ...prev.routine,
                          workOrStudyBlocks: prev.routine.workOrStudyBlocks.map((item, i) =>
                            i === idx ? { ...item, start: e.target.value } : item,
                          ),
                        },
                      }))
                    }
                    className="h-9 rounded-lg border border-white/10 bg-[#0B101A] px-2 font-mono text-xs tabular-nums text-white sm:col-span-2"
                  />
                  <input
                    type="time"
                    value={blk.end}
                    aria-label="Край на блок"
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        routine: {
                          ...prev.routine,
                          workOrStudyBlocks: prev.routine.workOrStudyBlocks.map((item, i) =>
                            i === idx ? { ...item, end: e.target.value } : item,
                          ),
                        },
                      }))
                    }
                    className="h-9 rounded-lg border border-white/10 bg-[#0B101A] px-2 font-mono text-xs tabular-nums text-white sm:col-span-2"
                  />
                  <select
                    value={blk.activityLevel}
                    aria-label="Ниво на движение"
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        routine: {
                          ...prev.routine,
                          workOrStudyBlocks: prev.routine.workOrStudyBlocks.map((item, i) =>
                            i === idx
                              ? { ...item, activityLevel: e.target.value as RoutineActivityLevel }
                              : item,
                          ),
                        },
                      }))
                    }
                    className="h-9 rounded-lg border border-white/10 bg-[#0B101A] px-2 text-xs text-white sm:col-span-3"
                  >
                    {(Object.keys(ACTIVITY_LEVEL_LABELS) as RoutineActivityLevel[]).map((k) => (
                      <option key={k} value={k}>
                        {ACTIVITY_LEVEL_LABELS[k]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label="Изтрий работен блок"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        routine: {
                          ...prev.routine,
                          workOrStudyBlocks: prev.routine.workOrStudyBlocks.filter(
                            (_, i) => i !== idx,
                          ),
                        },
                      }))
                    }
                    className="inline-flex h-9 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:border-rose-500/40 hover:text-rose-300 sm:col-span-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            {/* Gym, Energy, Meals, Weekend */}
            <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Предпочитан прозорец за зала</span>
                <select
                  value={draft.routine.preferredGymWindow}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: {
                        ...prev.routine,
                        preferredGymWindow: e.target.value as PreferredGymWindow,
                      },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 text-xs text-white"
                >
                  {(Object.keys(GYM_WINDOW_LABELS) as PreferredGymWindow[]).map((k) => (
                    <option key={k} value={k}>
                      {GYM_WINDOW_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Пик на енергия</span>
                <select
                  value={draft.routine.energyPeakWindow}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: {
                        ...prev.routine,
                        energyPeakWindow: e.target.value as EnergyPeakWindow,
                      },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 text-xs text-white"
                >
                  {(Object.keys(ENERGY_PEAK_LABELS) as EnergyPeakWindow[]).map((k) => (
                    <option key={k} value={k}>
                      {ENERGY_PEAK_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Трениране (гладно / нахранен)</span>
                <select
                  value={draft.routine.trainsFastedOrFed}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: {
                        ...prev.routine,
                        trainsFastedOrFed: e.target.value as TrainsFastedOrFed,
                      },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 text-xs text-white"
                >
                  {(Object.keys(TRAINS_FED_LABELS) as TrainsFastedOrFed[]).map((k) => (
                    <option key={k} value={k}>
                      {TRAINS_FED_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Първо / Последно хранене</span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="time"
                    aria-label="Първо хранене"
                    value={draft.routine.firstMealTime}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        routine: { ...prev.routine, firstMealTime: e.target.value },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-2 font-mono text-xs tabular-nums text-white"
                  />
                  <input
                    type="time"
                    aria-label="Последно хранене"
                    value={draft.routine.lastMealTime}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        routine: { ...prev.routine, lastMealTime: e.target.value },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-2 font-mono text-xs tabular-nums text-white"
                  />
                </div>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Кофеин правило</span>
                <input
                  type="text"
                  value={draft.routine.caffeineHabitNote ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: { ...prev.routine, caffeineHabitNote: e.target.value },
                    }))
                  }
                  placeholder="Напр. 2 кафета, последно до 14:00"
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 text-xs text-white placeholder:text-slate-500"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Стил за уикенда</span>
                <select
                  value={draft.routine.weekendStyle}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      routine: {
                        ...prev.routine,
                        weekendStyle: e.target.value as WeekendStyle,
                      },
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-white/12 bg-[#0B101A] px-3 text-xs text-white"
                >
                  {(Object.keys(WEEKEND_STYLE_LABELS) as WeekendStyle[]).map((k) => (
                    <option key={k} value={k}>
                      {WEEKEND_STYLE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Walking opportunities & Obstacles */}
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <div className="text-xs text-slate-400">Възможности за трупане на крачки</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {WALKING_OPPORTUNITY_PRESETS.map((opt) => {
                    const active = draft.routine.walkingOpportunities.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleRoutineListItem('walkingOpportunities', opt)}
                        className={`min-h-[32px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                            : 'border-white/12 bg-[#0F141F] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400">Най-чести пречки (срещу които планът пази)</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {OBSTACLE_PRESETS.map((opt) => {
                    const active = draft.routine.biggestObstacles.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleRoutineListItem('biggestObstacles', opt)}
                        className={`min-h-[32px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-amber-500/45 bg-amber-950/35 text-amber-200'
                            : 'border-white/12 bg-[#0F141F] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              data-testid="goals-profile-save-btn"
              disabled={saving || synthesizing}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Запазване…' : 'Запази профила и синхронизирай целите'}</span>
            </button>

            <button
              type="button"
              disabled={synthesizing || saving}
              onClick={handleFinishInterviewAndSynthesize}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-[#141B27] px-4 text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>{synthesizing ? 'Обновявам стратегията…' : 'Обнови Master Blueprint'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Synthesized Master Blueprint Box */}
      {draft.aiMasterBlueprintSummaryBg && (
        <div
          data-testid="master-blueprint-box"
          className="mt-5 rounded-xl border border-white/12 bg-[#141B27] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-2.5">
            <h3 className="font-display text-sm font-bold text-white">
              Лична стратегия (Master Blueprint)
            </h3>
            {onHandoffToLiveCoach && (
              <button
                type="button"
                onClick={() =>
                  onHandoffToLiveCoach(
                    'Прегледай подробните ми цели, реалния ми график и Master Blueprint стратегията и ми кажи кое е най-важното за тази седмица.',
                  )
                }
                className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
              >
                Обсъди с AI Коуча →
              </button>
            )}
          </div>
          <div className="mt-3 whitespace-pre-line text-xs leading-relaxed text-slate-200">
            {draft.aiMasterBlueprintSummaryBg}
          </div>
        </div>
      )}
    </section>
  );
}
