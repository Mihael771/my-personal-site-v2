import { useMemo } from 'react';
import type {
  CustomExerciseMappings,
  DailyBiometricLog,
  DayLog,
  DecisionLogEntry,
  DiaryState,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  MuscleGrowthSettings,
  NutritionGoal,
  PainInjuryEntry,
  PersonalCodexRule,
  PersonalWinEntry,
  SupplementCycleConfig,
  TrainingGoalPhase,
  UiAdaptationState,
  UserProfile,
} from '../types/fitness';
import type { MuscleAndHealthReport } from '../utils/muscleAndHealthEngine';
import {
  formatBgNumericDate,
  getLocalDateKey,
  shiftDateKey,
} from '../utils/fitnessMath';
import {
  ANALYSIS_PRIMARY_SUB_TABS,
  type AnalysisHubSubTab,
  type AppPage,
  type NavLocation,
} from '../utils/navigation';
import type { ModuleFocusRequest } from '../utils/moduleSearchIndex';
import { AcwrLoadTab } from './analysis/AcwrLoadTab';
import { AdaptiveNutritionCalculatorCard } from './analysis/AdaptiveNutritionCalculatorCard';
import { BeatTheLogTab } from './analysis/BeatTheLogTab';
import { BodyAndBiometricsChartsPanel } from './analysis/BodyAndBiometricsChartsPanel';
import { BoxingSessionsSummaryCard } from './analysis/BoxingSessionsSummaryCard';
import { EffortTrainingLoadCard } from './analysis/EffortTrainingLoadCard';
import { EnduranceHillScoreCard } from './analysis/EnduranceHillScoreCard';
import { HrvStatusCard } from './analysis/HrvStatusCard';
import { HypertrophyVolumeMevMrvPanel } from './analysis/HypertrophyVolumeMevMrvPanel';
import { MountainCardioPanel } from './analysis/MountainCardioPanel';
import { MuscleAndHealthStatusCard } from './analysis/MuscleAndHealthStatusCard';
import { OptimalTrainingTimePanel } from './analysis/OptimalTrainingTimePanel';
import { RelativeStrengthBoxingPanel } from './analysis/RelativeStrengthBoxingPanel';
import { SleepCoachingChronotypeCard } from './analysis/SleepCoachingChronotypeCard';
import { StrengthStandardsTab } from './analysis/StrengthStandardsTab';
import { SupplementCyclingTab } from './analysis/SupplementCyclingTab';
import { TrainingLoadAndDualStressCard } from './analysis/TrainingLoadAndDualStressCard';
import { EnergyRoiDrainCard } from './analysis/EnergyRoiDrainCard';
import { PersonalCodexCard } from './analysis/PersonalCodexCard';
import { WeeklySetsAndPrsPanel } from './analysis/WeeklySetsAndPrsPanel';
import { SleepArchitectureCard } from './coach/SleepArchitectureCard';
import { WeeklyScorecardPanel } from './coach/WeeklyScorecardPanel';
import { AdaptiveModuleStack } from './AdaptiveModuleStack';
import { ExtendedVitalsMonitorCard } from './ExtendedVitalsMonitorCard';
import {
  DEFAULT_FEATURE_TOGGLES,
  type ResolvedFeatureToggles,
} from '../utils/moduleToggleManager';

interface AnalysisPreparationPageProps {
  activeSubTab: AnalysisHubSubTab;
  onSelectSubTab: (subTab: AnalysisHubSubTab) => void;
  hevyWorkouts: HevyWorkout[];
  dailyLogs: DailyBiometricLog[];
  habitItems: string[];
  supplementCycles: Record<string, SupplementCycleConfig>;
  profile: UserProfile;
  dailyStepsGoal?: number;
  trainingGoal?: TrainingGoalPhase;
  analysisManualWeightKg?: number;
  targetWeight?: number;
  userSettings?: DiaryState['userSettings'];
  externalGeminiFitnessUrl?: string;
  customExerciseMappings?: CustomExerciseMappings;
  personalWins?: PersonalWinEntry[];
  onAddPersonalWin?: (win: PersonalWinEntry) => Promise<void>;
  onDeletePersonalWin?: (winId: string) => Promise<void>;
  decisionLogs?: DecisionLogEntry[];
  onSaveDecisionLog?: (entry: DecisionLogEntry) => Promise<void>;
  onDeleteDecisionLog?: (decisionId: string) => Promise<void>;
  personalCodex?: PersonalCodexRule[];
  onSavePersonalCodex?: (nextRules: PersonalCodexRule[]) => Promise<void>;
  onSaveCycleConfig: (config: SupplementCycleConfig) => Promise<void>;
  onUpdateHabitItems: (nextHabits: string[]) => Promise<void>;
  onSaveManualWeight: (weightKg: number | undefined) => Promise<void>;
  onSaveTargetWeight: (weightKg: number | undefined) => Promise<void>;
  onSaveNutritionSettings?: (patch: {
    nutritionGoal?: NutritionGoal;
    targetProteinPerKg?: number;
  }) => Promise<void>;
  autoProteinConfig?: DiaryState['autoProteinConfig'];
  onSaveAutoProteinConfig?: (
    next: NonNullable<DiaryState['autoProteinConfig']>,
    options?: { fromDateOverride?: string },
  ) => Promise<{ filledCount: number; updatedCount: number }>;
  onNavigateLocation: (location: NavLocation) => void;
  onNavigate?: (page: AppPage) => void;
  illnessEpisodes?: IllnessEpisode[];
  intradayHealthCheckins?: IntradayHealthCheckin[];
  painInjuries?: PainInjuryEntry[];
  legacyLogs?: Record<string, DayLog>;
  muscleGrowthSettings?: MuscleGrowthSettings;
  onUpdateMuscleGrowthSettings?: (patch: Partial<MuscleGrowthSettings>) => void;
  muscleAndHealthReport?: MuscleAndHealthReport;
  onUpdateIllnessEpisodes?: (nextEpisodes: IllnessEpisode[]) => Promise<void>;
  onOpenVitalsTriage?: () => void;
  moduleFocusRequest?: ModuleFocusRequest | null;
  uiAdaptation?: UiAdaptationState;
  featureToggles?: ResolvedFeatureToggles;
  workspaceLockedSubTab?: boolean;
  hideExtendedVitalsCard?: boolean;
}

const AUXILIARY_TAB_LABELS: Partial<Record<AnalysisHubSubTab, string>> = {
  acwr: 'Натоварване и риск (ACWR)',
  'beat-log': 'Победи дневника',
  standards: 'Нива на сила и стандарти',
  supplements: 'Цикли на добавките',
};

export function AnalysisPreparationPage({
  activeSubTab,
  onSelectSubTab,
  hevyWorkouts,
  dailyLogs,
  habitItems,
  supplementCycles,
  profile,
  dailyStepsGoal = 10000,
  trainingGoal = 'hypertrophy',
  analysisManualWeightKg,
  targetWeight,
  userSettings,
  externalGeminiFitnessUrl,
  customExerciseMappings,
  personalWins = [],
  onAddPersonalWin,
  onDeletePersonalWin,
  decisionLogs = [],
  onSaveDecisionLog,
  onDeleteDecisionLog,
  personalCodex = [],
  onSavePersonalCodex,
  onSaveCycleConfig,
  onUpdateHabitItems,
  onSaveManualWeight,
  onSaveTargetWeight,
  onSaveNutritionSettings,
  autoProteinConfig,
  onSaveAutoProteinConfig,
  onNavigateLocation,
  illnessEpisodes = [],
  intradayHealthCheckins = [],
  painInjuries = [],
  legacyLogs,
  muscleGrowthSettings,
  onUpdateMuscleGrowthSettings,
  muscleAndHealthReport,
  onUpdateIllnessEpisodes,
  onOpenVitalsTriage,
  moduleFocusRequest,
  uiAdaptation,
  featureToggles = DEFAULT_FEATURE_TOGGLES,
  workspaceLockedSubTab = false,
  hideExtendedVitalsCard = false,
}: AnalysisPreparationPageProps) {
  const todayKey = useMemo(() => getLocalDateKey(), []);
  const yesterdayKey = useMemo(() => shiftDateKey(todayKey, -1), [todayKey]);

  const fallbackWeightKg =
    typeof profile.weightKg === 'number' && Number.isFinite(profile.weightKg)
      ? profile.weightKg
      : analysisManualWeightKg ?? null;

  const activeAuxiliaryLabel = AUXILIARY_TAB_LABELS[activeSubTab] ?? null;

  return (
    <section
      id="analysis"
      data-testid="analysis-preparation-page"
      aria-label="Анализи и графики"
      className={workspaceLockedSubTab ? 'w-full' : 'mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8'}
    >
      {!workspaceLockedSubTab && (
        <>
          {/* Заглавие на раздела */}
          <div className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl text-balance">
                📊 Анализи и графики
              </h1>
              <p className="mt-1 max-w-2xl text-xs sm:text-sm text-slate-400">
                Относителна сила и боксова категория, биоритъм, сън, планинско кардио и пълен неделен обзор със серии и рекорди.
              </p>
              <p
                data-testid="analysis-date-boundary-note"
                className="mt-1.5 font-mono text-[11px] tabular-nums text-sky-300/90"
              >
                📊 Отчет по завършените записи до ВЧЕРА ({formatBgNumericDate(yesterdayKey)}) · Непопълнените данни за ДНЕС ({formatBgNumericDate(todayKey)}) не изкривяват тенденциите.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onNavigateLocation({ page: 'coach', coachSubTab: 'readiness' })
                }
                className="inline-flex h-9 items-center rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap"
              >
                🧠 Интелигентен треньор
              </button>
              <button
                type="button"
                onClick={() => onNavigateLocation({ page: 'hevy' })}
                className="inline-flex h-9 items-center rounded-lg border border-white/15 bg-[#141B27] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap"
              >
                Тренировки (Hevy)
              </button>
            </div>
          </div>

          {/* 3 основни подменюта (рендира се САМО активният под-таб) */}
          <div
            role="tablist"
            aria-label="Основни подраздели на Анализи и графики"
            data-testid="analysis-subtabs-bar"
            className="mt-5 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0F141F] p-1.5"
          >
            {ANALYSIS_PRIMARY_SUB_TABS.map((tab) => {
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`analysis-subtab-${tab.id}`}
                  onClick={() => onSelectSubTab(tab.id)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  <span aria-hidden="true">{tab.emoji}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}

            {activeAuxiliaryLabel && (
              <div
                data-testid={`analysis-subtab-aux-${activeSubTab}`}
                className="ml-auto inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-[#141B27] px-3 text-xs font-semibold text-white whitespace-nowrap"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                <span>{activeAuxiliaryLabel}</span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Активно съдържание — рендира се САМО избраният под-таб */}
      <div className={workspaceLockedSubTab ? '' : 'mt-6'}>
        {/* 3.1 ⚖️ Сила, Бокс и Категория */}
        {activeSubTab === 'strength-boxing' && (
          <div
            data-testid="analysis-panel-strength-boxing"
            data-module-id="analysis-strength-boxing"
            className="space-y-6"
          >
            <RelativeStrengthBoxingPanel
              hevyWorkouts={hevyWorkouts}
              dailyLogs={dailyLogs}
              profileWeightKg={profile.weightKg}
              analysisManualWeightKg={analysisManualWeightKg}
              targetWeight={targetWeight}
              onSaveTargetWeight={onSaveTargetWeight}
              onNavigateToHevy={() => onNavigateLocation({ page: 'hevy' })}
              onNavigateToCheckin={() => onNavigateLocation({ page: 'checkin' })}
            />

            <BoxingSessionsSummaryCard
              hevyWorkouts={hevyWorkouts}
              dailyLogs={dailyLogs}
            />
          </div>
        )}

        {/* 3.2 ⏰ Биоритъм, Сън и Тяло */}
        {activeSubTab === 'biorhythm-body' && (
          <div data-testid="analysis-panel-biorhythm-body">
            <AdaptiveModuleStack
              adaptation={uiAdaptation}
              className="space-y-6"
              items={[
                ...(!hideExtendedVitalsCard && featureToggles.moduleVitals14dMonitor
                  ? [
                      {
                        id: 'extended-vitals-monitor',
                        node: (
                          <ExtendedVitalsMonitorCard
                            dailyLogs={dailyLogs}
                            hevyWorkouts={hevyWorkouts}
                            todayKey={todayKey}
                            illnessEpisodes={illnessEpisodes}
                            onUpdateIllnessEpisodes={
                              onUpdateIllnessEpisodes ?? (async () => undefined)
                            }
                            onOpenTriage={
                              featureToggles.aiVitalsTriageAndChat
                                ? onOpenVitalsTriage ??
                                  (() => onNavigateLocation({ page: 'checkin' }))
                                : undefined
                            }
                          />
                        ),
                      },
                    ]
                  : []),
                {
                  id: 'analysis-hrv-timing',
                  node: (
                    <div data-module-id="analysis-hrv-timing" className="space-y-6">
                      <HrvStatusCard dailyLogs={dailyLogs} todayKey={todayKey} />
                      <OptimalTrainingTimePanel
                        hevyWorkouts={hevyWorkouts}
                        dailyLogs={dailyLogs}
                        fallbackWeightKg={fallbackWeightKg}
                        onNavigateToHevy={() => onNavigateLocation({ page: 'hevy' })}
                        onNavigateToCheckin={() => onNavigateLocation({ page: 'checkin' })}
                      />
                    </div>
                  ),
                },
                {
                  id: 'analysis-sleep-chronotype',
                  node: (
                    <div data-module-id="analysis-sleep-chronotype" className="space-y-6">
                      <SleepArchitectureCard dailyLogs={dailyLogs} todayKey={todayKey} />

                      <SleepCoachingChronotypeCard
                        dailyLogs={dailyLogs}
                        hevyWorkouts={hevyWorkouts}
                        todayKey={todayKey}
                      />
                    </div>
                  ),
                },
                {
                  id: 'analysis-adaptive-macros',
                  node: (
                    <div className="space-y-6">
                      <div data-module-id="analysis-adaptive-macros">
                        <AdaptiveNutritionCalculatorCard
                          dailyLogs={dailyLogs}
                          hevyWorkouts={hevyWorkouts}
                          profile={profile}
                          todayKey={todayKey}
                          analysisManualWeightKg={analysisManualWeightKg}
                          nutritionGoal={userSettings?.nutritionGoal}
                          targetProteinPerKg={userSettings?.targetProteinPerKg}
                          onSaveNutritionSettings={
                            onSaveNutritionSettings ?? (async () => undefined)
                          }
                          autoProteinConfig={autoProteinConfig}
                          onSaveAutoProteinConfig={onSaveAutoProteinConfig}
                        />
                      </div>

                      <BodyAndBiometricsChartsPanel
                        dailyLogs={dailyLogs}
                        dailyStepsGoal={dailyStepsGoal}
                        profileWeightKg={profile.weightKg}
                        profileHeightCm={profile.heightCm}
                        todayKey={todayKey}
                      />
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}

        {/* 3.3 🏆 Неделен обзор */}
        {activeSubTab === 'weekly-review' && (
          <div data-testid="analysis-panel-weekly-review" className="space-y-6">
            <MuscleAndHealthStatusCard
              dailyLogs={dailyLogs}
              hevyWorkouts={hevyWorkouts}
              habitItems={habitItems}
              profile={profile}
              todayKey={todayKey}
              dailyStepsGoal={dailyStepsGoal}
              trainingGoal={trainingGoal}
              customExerciseMappings={customExerciseMappings}
              illnessEpisodes={illnessEpisodes}
              intradayHealthCheckins={intradayHealthCheckins}
              legacyLogs={legacyLogs}
              muscleGrowthSettings={muscleGrowthSettings}
              onUpdateMuscleGrowthSettings={onUpdateMuscleGrowthSettings}
              reportOverride={muscleAndHealthReport}
            />

            <AdaptiveModuleStack
              adaptation={uiAdaptation}
              className="space-y-6"
              items={[
                {
                  id: 'weekly-auto-audit',
                  node: (
                    <div className="space-y-6">
                      <WeeklyScorecardPanel
                        dailyLogs={dailyLogs}
                        hevyWorkouts={hevyWorkouts}
                        habitItems={habitItems}
                        personalWins={personalWins}
                        userSettings={userSettings}
                        externalGeminiFitnessUrl={externalGeminiFitnessUrl}
                        profile={profile}
                        todayKey={todayKey}
                        dailyStepsGoal={dailyStepsGoal}
                        embedded
                      />

                      <EffortTrainingLoadCard
                        dailyLogs={dailyLogs}
                        hevyWorkouts={hevyWorkouts}
                        todayKey={todayKey}
                      />

                      <TrainingLoadAndDualStressCard
                        dailyLogs={dailyLogs}
                        hevyWorkouts={hevyWorkouts}
                        todayKey={todayKey}
                      />

                      <EnduranceHillScoreCard dailyLogs={dailyLogs} todayKey={todayKey} />
                    </div>
                  ),
                },
                {
                  id: 'analysis-mev-mrv',
                  node: (
                    <div data-module-id="analysis-mev-mrv">
                      <HypertrophyVolumeMevMrvPanel
                        hevyWorkouts={hevyWorkouts}
                        todayKey={todayKey}
                        customExerciseMappings={customExerciseMappings}
                      />
                    </div>
                  ),
                },
                {
                  id: 'decision-journal',
                  node: (
                    <WeeklySetsAndPrsPanel
                      hevyWorkouts={hevyWorkouts}
                      dailyLogs={dailyLogs}
                      profile={profile}
                      todayKey={todayKey}
                      customExerciseMappings={customExerciseMappings}
                      personalWins={personalWins}
                      onAddPersonalWin={onAddPersonalWin}
                      onDeletePersonalWin={onDeletePersonalWin}
                      decisionLogs={decisionLogs}
                      onSaveDecisionLog={onSaveDecisionLog}
                      onDeleteDecisionLog={onDeleteDecisionLog}
                      requestedRightTab={moduleFocusRequest?.subAction?.weeklyPanelTab}
                      requestSeq={moduleFocusRequest?.seq}
                    />
                  ),
                },
                {
                  id: 'analysis-energy-roi',
                  node: (
                    <EnergyRoiDrainCard
                      dailyLogs={dailyLogs}
                      onNavigateToCheckin={() => onNavigateLocation({ page: 'checkin' })}
                    />
                  ),
                },
                {
                  id: 'analysis-personal-codex',
                  node: (
                    <PersonalCodexCard
                      dailyLogs={dailyLogs}
                      rules={personalCodex}
                      onSaveRules={onSavePersonalCodex ?? (async () => undefined)}
                    />
                  ),
                },
              ]}
            />
          </div>
        )}

        {/* 3.4 🏔️ Планина и Кардио */}
        {activeSubTab === 'mountain-cardio' && (
          <div
            data-testid="analysis-panel-mountain-cardio"
            data-module-id="analysis-mountain-cardio"
          >
            <MountainCardioPanel
              dailyLogs={dailyLogs}
              todayKey={todayKey}
              onNavigateToCheckin={() => onNavigateLocation({ page: 'checkin' })}
            />
          </div>
        )}

        {/* Помощни подраздели (достъпни през „Още ▾“) */}
        {activeSubTab === 'acwr' && (
          <div data-module-id="analysis-acwr-standards">
            <AcwrLoadTab hevyWorkouts={hevyWorkouts} dailyLogs={dailyLogs} />
          </div>
        )}

        {activeSubTab === 'beat-log' && (
          <div data-module-id="analysis-beat-log">
            <BeatTheLogTab
              hevyWorkouts={hevyWorkouts}
              painInjuries={painInjuries}
              customExerciseMappings={customExerciseMappings}
              onNavigateToHevy={() => onNavigateLocation({ page: 'hevy' })}
            />
          </div>
        )}

        {activeSubTab === 'standards' && (
          <StrengthStandardsTab
            hevyWorkouts={hevyWorkouts}
            dailyLogs={dailyLogs}
            profileWeightKg={profile.weightKg}
            analysisManualWeightKg={analysisManualWeightKg}
            onSaveManualWeight={onSaveManualWeight}
          />
        )}

        {activeSubTab === 'supplements' && (
          <div data-module-id="analysis-supplements">
            <SupplementCyclingTab
              habitItems={habitItems}
              supplementCycles={supplementCycles}
              dailyLogs={dailyLogs}
              hevyWorkouts={hevyWorkouts}
              onSaveCycleConfig={onSaveCycleConfig}
              onUpdateHabitItems={onUpdateHabitItems}
            />
          </div>
        )}
      </div>
    </section>
  );
}
