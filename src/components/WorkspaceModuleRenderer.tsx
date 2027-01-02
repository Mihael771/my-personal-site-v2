import { useEffect, useState } from 'react';
import type {
  AiModelSelection,
  AiToneMode,
  ApiQuotaState,
  AutoProteinConfig,
  BodyView,
  BrainRetentionSettings,
  BrainTelemetry,
  CoachSubPriority,
  CustomExerciseMapping,
  DailyBiometricLog,
  DailyExecutionState,
  DatingProfile,
  DateSnapshotStats,
  DayLog,
  DecisionLogEntry,
  DetailedGoalsAndRoutineProfile,
  DiaryState,
  FitnessGoal,
  GeminiCustomExportConfig,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  LocalBrainRule,
  MediaGalleryItem,
  MuscleAllocationConfig,
  MuscleGainMode,
  MuscleGrowthSettings,
  MuscleId,
  NutritionGoal,
  PainInjuryEntry,
  PersonalCodexRule,
  PersonalWinEntry,
  RecoveryMode,
  ResourceControlSettings,
  SavedCoachProtocol,
  SiteLimitsConfig,
  SupplementCycleConfig,
  TrainingGoalPhase,
  UiAdaptationState,
  UserProfile,
  WebAutoLearnSettings,
  WebKnowledgeItem,
} from '../types/fitness';
import type { BioDayMuscleSummary } from '../types/fitness';
import type { MuscleAndHealthReport } from '../utils/muscleAndHealthEngine';
import type { ResolvedFeatureToggles } from '../utils/moduleToggleManager';
import type { ModuleFocusRequest } from '../utils/moduleSearchIndex';
import type { AppPage, NavLocation } from '../utils/navigation';
import type { HuaweiSleepImportEntry } from '../utils/fitnessMath';
import type { BiaMeasurementDraftInput } from '../utils/biaAnalytics';
import type { HevyAutoSyncResult } from '../services/hevyAutoSync';
import type { CoachSubTab } from '../utils/navigation';
import { DEFAULT_AI_MODEL_SELECTION } from '../utils/aiModelRegistry';
import { DEFAULT_DAILY_STEPS_GOAL, DEFAULT_HABIT_ITEMS } from '../utils/dailyLogs';
import { buildDefaultDetailedGoalsProfile } from '../utils/dailyPlannerEngine';
import { getAllWebKnowledge } from '../utils/imageVault';
import { resourceGuard, type ResourceGuardSnapshot } from '../utils/resourceGuard';
import { isLocalServerHost } from '../services/storageService';

import { AnalysisPreparationPage } from './AnalysisPreparationPage';
import { AntiSpiralResetBanner } from './AntiSpiralResetBanner';
import { ApiQuotaTrackerPanel } from './ApiQuotaTrackerPanel';
import { BiaBodyCompositionPanel } from './BiaBodyCompositionPanel';
import { BodyComparisonStage } from './BodyComparisonStage';
import { DailyActivityEnergyCharts } from './DailyActivityEnergyCharts';
import { DailyCheckInPage } from './DailyCheckInPage';
import { DailyExecutionPlannerCard } from './DailyExecutionPlannerCard';
import { DatabaseHistoryTable } from './DatabaseHistoryTable';
import { DetailedGoalsInterviewPanel } from './DetailedGoalsInterviewPanel';
import { ExtendedVitalsMonitorCard } from './ExtendedVitalsMonitorCard';
import { GeminiExportPanel } from './GeminiExportPanel';
import { GoalsSection } from './GoalsSection';
import { HevyWorkoutsPage } from './HevyWorkoutsPage';
import { IntelligentCoachPage } from './IntelligentCoachPage';
import { IntradayHealthTrackerCard } from './IntradayHealthTrackerCard';
import { LiveCoachPage, type LiveCoachPendingPrompt } from './LiveCoachPage';
import { ManualBackupBar } from './ManualBackupBar';
import { MuscleGroupCards } from './MuscleGroupCards';
import { MuscleGrowthChart } from './MuscleGrowthChart';
import { PastDayCalendarPanel } from './PastDayCalendarPanel';
import { ProfileSleepToolbar } from './ProfileSleepToolbar';
import { ResourceGuardPanel } from './ResourceGuardPanel';
import { SiteRecycleBinPanel } from './SiteRecycleBinPanel';
import { SiteUsageGuideCard } from './SiteUsageGuideCard';
import { SleepRecoveryAdvicePanel } from './SleepRecoveryAdvicePanel';
import { UiAdaptationPanel } from './UiAdaptationPanel';
import { VitalsIllnessTriageCard } from './VitalsIllnessTriageCard';

/**
 * Lightweight mounted-only wrapper: subscribes to resourceGuard ONLY when mounted.
 */
function LazyResourceGuardModule({
  diaryState,
  siteLimitsConfig,
  actualStartupLoadMs,
  onSaveSiteLimitsConfig,
}: {
  diaryState: DiaryState;
  siteLimitsConfig?: SiteLimitsConfig;
  actualStartupLoadMs?: number | null;
  onSaveSiteLimitsConfig: (next: SiteLimitsConfig) => Promise<void>;
}) {
  const [snapshot, setSnapshot] = useState<ResourceGuardSnapshot>(() =>
    resourceGuard.getSnapshot(),
  );

  useEffect(() => {
    const unsub = resourceGuard.subscribe(setSnapshot);
    return () => unsub();
  }, []);

  return (
    <ResourceGuardPanel
      snapshot={snapshot}
      diaryState={diaryState}
      siteLimitsConfig={siteLimitsConfig}
      actualStartupLoadMs={actualStartupLoadMs}
      onSaveSiteLimitsConfig={onSaveSiteLimitsConfig}
    />
  );
}

/**
 * Lightweight mounted-only wrapper: loads IndexedDB web knowledge ONLY when mounted.
 */
function LazyGeminiExportModule({
  diaryState,
  onSaveExportPrefs,
}: {
  diaryState: DiaryState;
  onSaveExportPrefs: (next: GeminiCustomExportConfig) => Promise<void>;
}) {
  const [webKnowledge, setWebKnowledge] = useState<WebKnowledgeItem[]>([]);

  useEffect(() => {
    let active = true;
    void getAllWebKnowledge()
      .then((items) => {
        if (active) setWebKnowledge(items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return (
    <GeminiExportPanel
      diaryState={diaryState}
      webKnowledge={webKnowledge}
      liveChatTurns={[]}
      onSaveExportPrefs={onSaveExportPrefs}
    />
  );
}

export interface WorkspaceModuleContext {
  state: DiaryState;
  todayKey: string;
  todayStats: DateSnapshotStats;
  todayEntry?: DayLog;
  todayTrained: boolean;
  todayEmergencyResetActive: boolean;
  loggedDaysCount: number;
  pastDate: string;
  onPastDateChange: (nextDate: string) => void;
  availablePastDates: string[];
  pastStats: DateSnapshotStats;
  bodyView: BodyView;
  onBodyViewChange: (view: BodyView) => void;
  allocationConfig?: MuscleAllocationConfig;
  activeBioDailyMap?: Record<string, BioDayMuscleSummary>;
  baseMuscleMassKg?: number | null;
  muscleAndHealthReport: MuscleAndHealthReport;
  latestBodyWeightKg: number | null;
  activeTrainingGoal: TrainingGoalPhase;
  calendarTargetDate: string | null;
  onCalendarTargetDateConsumed: () => void;
  onSelectCalendarDateForEdit: (dateKey: string) => void;
  featureToggles: ResolvedFeatureToggles;
  uiAdaptation: UiAdaptationState;
  moduleFocusRequest: ModuleFocusRequest | null;
  pendingCoachPrompt: LiveCoachPendingPrompt | null;
  onConsumePendingCoachPrompt: () => void;
  onHandoffToLiveCoach: (promptText: string, mode?: 'training' | 'recovery') => void;
  actualStartupLoadMs: number | null;

  // Navigation & jump handlers
  onNavigateLocation: (loc: NavLocation) => void;
  onNavigatePage: (page: AppPage, scrollTargetId?: string) => void;
  onJumpToModule: (moduleId: string) => void;
  onOpenModuleControlCenter: () => void;

  // Domain action handlers
  onProfileChange: (next: UserProfile) => void;
  onTodaySleepChange: (hours: number) => void;
  onTodayHuaweiScoreChange: (score: number | undefined) => void;
  onTodayRecoveryModeChange: (mode: RecoveryMode, manualPercent?: number) => void;
  onDailyBaseGainChange: (grams: number | undefined) => void;
  onTodayMuscleGainModeChange: (mode: MuscleGainMode, manualGrams?: number) => void;
  onApplyHuaweiImport: (entries: HuaweiSleepImportEntry[]) => void;
  onToggleTodayTrained: () => void;
  onAutoAccrueDailyChange: (enabled: boolean) => void;
  onAccrueOnRestDaysChange: (enabled: boolean) => void;
  onApplyBulkBackfill: (mergedLogs: Record<string, DayLog>) => void;
  onUpdateMuscleGrowthSettings: (patch: Partial<MuscleGrowthSettings>) => void;
  onToggleTodayMuscle: (muscleId: MuscleId) => void;
  onLoadSampleWeek: () => void;
  onAllocationChange: (next: MuscleAllocationConfig) => void;
  onTodayPerMuscleManualChange: (nextMap: Partial<Record<MuscleId, number>>) => void;
  onClearTodayPerMuscleManual: () => void;
  onSaveBiaMeasurement: (draft: BiaMeasurementDraftInput) => Promise<void> | void;
  onDeleteBiaMeasurement: (date: string) => Promise<void> | void;
  onUpdateGoal: (slot: 1 | 2 | 3, goal: FitnessGoal) => void;
  onSaveDayLog: (log: DayLog, fillEmptyToToday?: boolean) => void;
  onDeleteDayLog: (dateKey: string) => void;
  onToggleDateTrained: (dateKey: string) => void;
  onSimulateNextDay: () => void;
  onAfterRestore: () => Promise<void>;
  onResetAll: () => void;
  onSaveHevyWorkouts: (next: HevyWorkout[]) => Promise<void>;
  onSaveCustomExerciseMapping: (
    exerciseTitle: string,
    mapping: CustomExerciseMapping | null,
  ) => Promise<void>;
  onUpdatePainInjuries: (next: PainInjuryEntry[]) => Promise<void>;
  onCheckHevyDownloads: () => Promise<HevyAutoSyncResult | null>;
  onSaveAiModelSelection: (next: AiModelSelection) => Promise<void>;
  onSaveApiQuotaState: (next: ApiQuotaState) => Promise<void>;
  onSaveIntradayHealthCheckins: (next: IntradayHealthCheckin[]) => Promise<void>;
  onSaveIntervalsApiKey: (nextKey: string) => Promise<void>;
  onSaveDailyBiometricLog: (entry: DailyBiometricLog) => Promise<void>;
  onDeleteDailyBiometricLog: (dateKey: string) => Promise<void>;
  onUpdateHabitItems: (next: string[]) => Promise<void>;
  onUpdateDailyStepsGoal: (nextGoal: number) => Promise<void>;
  onSaveIllnessEpisode: (episode: IllnessEpisode) => Promise<void>;
  onUpdateIllnessEpisodes: (next: IllnessEpisode[]) => Promise<void>;
  onToggleTodayEmergencyReset: (nextActive?: boolean) => Promise<void>;
  onSaveDailyExecution: (next: DailyExecutionState) => Promise<void>;
  onSaveDetailedGoalsProfile: (
    nextProfile: DetailedGoalsAndRoutineProfile,
    options?: { syncBrainRules?: boolean },
  ) => Promise<void>;
  onChangeTrainingGoal: (nextGoal: TrainingGoalPhase) => Promise<void>;
  onChangeSubPriorities: (next: CoachSubPriority[]) => Promise<void>;
  onSavePersonalWin: (win: PersonalWinEntry) => Promise<void>;
  onDeletePersonalWin: (winId: string) => Promise<void>;
  onSaveDecisionLog: (entry: DecisionLogEntry) => Promise<void>;
  onDeleteDecisionLog: (decisionId: string) => Promise<void>;
  onSavePersonalCodex: (next: PersonalCodexRule[]) => Promise<void>;
  onSaveSupplementCycle: (config: SupplementCycleConfig) => Promise<void>;
  onSaveAnalysisManualWeight: (weightKg: number | undefined) => Promise<void>;
  onUpdateTargetWeight: (weightKg: number | undefined) => Promise<void>;
  onUpdateNutritionSettings: (patch: {
    nutritionGoal?: NutritionGoal;
    targetProteinPerKg?: number;
  }) => Promise<void>;
  onSaveAutoProteinConfig: (
    next: AutoProteinConfig,
    options?: { fromDateOverride?: string },
  ) => Promise<{ filledCount: number; updatedCount: number }>;
  onSaveGeminiApiKey: (nextKey: string) => Promise<void>;
  onSaveExternalGeminiFitnessUrl: (nextUrl: string) => Promise<void>;
  onSaveCoachProtocol: (protocol: SavedCoachProtocol) => Promise<void>;
  onDeleteCoachProtocol: (protocolId: string) => Promise<void>;
  onSaveDatingProfile: (profile: DatingProfile) => Promise<void>;
  onDeleteDatingProfile: (profileId: string) => Promise<void>;
  onSaveLocalBrainRules: (next: LocalBrainRule[]) => Promise<void>;
  onSaveBrainTelemetry: (next: BrainTelemetry) => Promise<void>;
  onSaveMediaGallery: (next: MediaGalleryItem[]) => Promise<void>;
  onSaveWebAutoLearnSettings: (next: WebAutoLearnSettings) => Promise<void>;
  onSaveBrainRetentionSettings: (next: BrainRetentionSettings) => Promise<void>;
  onSaveAiToneMode: (nextTone: AiToneMode) => Promise<void>;
  onSaveAutopilotEnabled: (enabled: boolean) => Promise<void>;
  onSaveResourceControlSettings: (next: ResourceControlSettings) => Promise<void>;
  onSaveSiteLimitsConfig: (next: SiteLimitsConfig) => Promise<void>;
  onSaveGeminiExportPrefs: (next: GeminiCustomExportConfig) => Promise<void>;
  onUpdateUiAdaptation: (next: UiAdaptationState) => void;
  onResetUiAdaptation: () => void;
  onRestoreLightTrashEntry: (trashId: string) => Promise<{ ok: boolean; message: string }>;
  onDeleteLightTrashEntryPermanently: (trashId: string) => Promise<void>;
  onEmptyLightTrashBin: () => Promise<void>;
  onPurgeExpiredLightTrashBin: () => Promise<number>;
  onUpdateRecycleBinRetentionDays: (days: 7 | 30 | 90 | 0) => Promise<void>;
  onRestoreVaultMediaGalleryItem: (galleryItem: MediaGalleryItem) => Promise<void>;
  onRefreshWebKnowledgeFromTrash: () => Promise<void>;
}

interface WorkspaceModuleRendererProps {
  moduleId: string;
  ctx: WorkspaceModuleContext;
}

export function WorkspaceModuleRenderer({
  moduleId,
  ctx,
}: WorkspaceModuleRendererProps) {
  const { state, todayKey, featureToggles } = ctx;
  const dailyLogs = state.dailyLogs ?? [];
  const hevyWorkouts = state.hevyWorkouts ?? [];
  const habitItems = state.habitItems ?? DEFAULT_HABIT_ITEMS;
  const dailyStepsGoal = state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL;
  const geminiApiKey = state.userSettings?.geminiApiKey ?? state.geminiApiKey ?? '';
  const externalGeminiFitnessUrl =
    state.externalGeminiFitnessUrl ??
    state.userSettings?.externalGeminiFitnessUrl ??
    '';
  const illnessEpisodes = state.illnessEpisodes ?? [];
  const intradayHealthCheckins = state.intradayHealthCheckins ?? [];
  const painInjuries = state.painInjuries ?? [];
  const localBrainRules = state.localBrainRules ?? [];
  const effectiveDetailedProfile =
    state.detailedGoalsProfile ??
    buildDefaultDetailedGoalsProfile({
      dailyStepsGoal,
      userSettings: { goal: ctx.activeTrainingGoal },
    });

  switch (moduleId) {
    // =========================================================================
    // 1. Днес & Vitals
    // =========================================================================
    case 'anti-spiral-reset':
      return (
        <AntiSpiralResetBanner
          todayKey={todayKey}
          active={ctx.todayEmergencyResetActive}
          onToggle={(next) => ctx.onToggleTodayEmergencyReset(next)}
          showInactiveBar
          registerModuleId
        />
      );

    case 'checkin-daily-form':
      return (
        <div data-module-id="checkin-daily-form">
          <DailyCheckInPage
            workspaceCoreOnly
            dailyLogs={dailyLogs}
            habitItems={habitItems}
            hevyWorkouts={hevyWorkouts}
            profileWeightKg={state.profile.weightKg}
            profileHeightCm={state.profile.heightCm}
            dailyStepsGoal={dailyStepsGoal}
            trainingGoal={ctx.activeTrainingGoal}
            intervalsApiKey={state.userSettings?.intervalsApiKey ?? ''}
            geminiApiKey={geminiApiKey}
            externalGeminiFitnessUrl={externalGeminiFitnessUrl}
            aiModelSelection={state.aiModelSelection}
            apiQuotaState={state.apiQuotaState}
            illnessEpisodes={illnessEpisodes}
            intradayHealthCheckins={intradayHealthCheckins}
            localBrainRules={localBrainRules}
            onSaveAiModelSelection={ctx.onSaveAiModelSelection}
            onSaveApiQuotaState={ctx.onSaveApiQuotaState}
            onSaveIntradayHealthCheckins={ctx.onSaveIntradayHealthCheckins}
            onHandoffToLiveCoach={(promptText) =>
              ctx.onHandoffToLiveCoach(promptText, 'recovery')
            }
            onSaveIntervalsApiKey={ctx.onSaveIntervalsApiKey}
            onSaveDailyLog={ctx.onSaveDailyBiometricLog}
            onDeleteDailyLog={ctx.onDeleteDailyBiometricLog}
            onUpdateHabitItems={ctx.onUpdateHabitItems}
            onUpdateStepsGoal={ctx.onUpdateDailyStepsGoal}
            onSaveHevyWorkouts={ctx.onSaveHevyWorkouts}
            onCheckHevyDownloads={
              isLocalServerHost() ? ctx.onCheckHevyDownloads : undefined
            }
            onSaveIllnessEpisode={ctx.onSaveIllnessEpisode}
            onOpenVitalsMonitor={() => ctx.onJumpToModule('extended-vitals-monitor')}
            onOpenBiaPanel={() => ctx.onJumpToModule('bia-body-composition')}
            emergencyResetActive={ctx.todayEmergencyResetActive}
            onToggleEmergencyReset={ctx.onToggleTodayEmergencyReset}
            detailedGoalsProfile={state.detailedGoalsProfile}
            dailyExecution={state.dailyExecution}
            painInjuries={painInjuries}
            onSaveDailyExecution={ctx.onSaveDailyExecution}
            onJumpToModule={ctx.onJumpToModule}
            uiAdaptation={ctx.uiAdaptation}
            featureToggles={featureToggles}
            autoProteinConfig={state.autoProteinConfig}
            targetProteinPerKg={state.userSettings?.targetProteinPerKg}
            onSaveAutoProteinConfig={ctx.onSaveAutoProteinConfig}
          />
        </div>
      );

    case 'vitals-illness-triage':
      return (
        <VitalsIllnessTriageCard
          dailyLogs={dailyLogs}
          hevyWorkouts={hevyWorkouts}
          todayKey={todayKey}
          geminiApiKey={geminiApiKey}
          externalGeminiFitnessUrl={externalGeminiFitnessUrl}
          aiModelSelection={state.aiModelSelection}
          apiQuotaState={state.apiQuotaState}
          intradayHealthCheckins={intradayHealthCheckins}
          illnessEpisodes={illnessEpisodes}
          localBrainRules={localBrainRules}
          onSaveAiModelSelection={ctx.onSaveAiModelSelection}
          onSaveApiQuotaState={ctx.onSaveApiQuotaState}
          onSaveIllnessEpisode={ctx.onSaveIllnessEpisode}
          onAddIntradayCheckin={async (entry) => {
            await ctx.onSaveIntradayHealthCheckins([...intradayHealthCheckins, entry]);
          }}
          onOpenVitalsMonitor={() => ctx.onJumpToModule('extended-vitals-monitor')}
          geminiApiEnabled={featureToggles.aiGeminiApiEngine}
          geminiBridgeEnabled={featureToggles.aiGeminiExportAndBridge}
        />
      );

    case 'intraday-health-chat':
      return (
        <IntradayHealthTrackerCard
          todayKey={todayKey}
          dailyLogs={dailyLogs}
          hevyWorkouts={hevyWorkouts}
          illnessEpisodes={illnessEpisodes}
          intradayHealthCheckins={intradayHealthCheckins}
          localBrainRules={localBrainRules}
          geminiApiKey={geminiApiKey}
          aiModelSelection={state.aiModelSelection}
          apiQuotaState={state.apiQuotaState}
          onSaveIntradayHealthCheckins={ctx.onSaveIntradayHealthCheckins}
          onSaveAiModelSelection={ctx.onSaveAiModelSelection}
          onSaveApiQuotaState={ctx.onSaveApiQuotaState}
          onHandoffToLiveCoach={
            featureToggles.aiGeneralFitnessCoach
              ? (promptText) => ctx.onHandoffToLiveCoach(promptText, 'recovery')
              : undefined
          }
          geminiApiEnabled={featureToggles.aiGeminiApiEngine}
        />
      );

    case 'daily-execution-planner':
      return (
        <DailyExecutionPlannerCard
          todayKey={todayKey}
          profile={effectiveDetailedProfile}
          execution={state.dailyExecution}
          dailyLogs={dailyLogs}
          hevyWorkouts={hevyWorkouts}
          illnessEpisodes={illnessEpisodes}
          painInjuries={painInjuries}
          geminiApiKey={geminiApiKey}
          aiModelSelection={state.aiModelSelection}
          apiQuotaState={state.apiQuotaState}
          geminiApiEnabled={featureToggles.aiGeminiApiEngine}
          hasCompletedInterview={Boolean(
            state.detailedGoalsProfile?.interviewCompletedAt,
          )}
          onSaveApiQuotaState={ctx.onSaveApiQuotaState}
          onSaveExecution={ctx.onSaveDailyExecution}
          onJumpToModule={ctx.onJumpToModule}
        />
      );

    case 'site-usage-guide':
      return (
        <SiteUsageGuideCard
          todayKey={todayKey}
          profile={effectiveDetailedProfile}
          execution={state.dailyExecution}
          dailyLogs={dailyLogs}
          hevyWorkouts={hevyWorkouts}
          intradayHealthCheckins={intradayHealthCheckins}
          illnessEpisodes={illnessEpisodes}
          autoProteinConfig={state.autoProteinConfig}
          onJumpToModule={ctx.onJumpToModule}
        />
      );

    case 'checkin-activity-charts':
      return (
        <div data-module-id="checkin-activity-charts">
          <DailyActivityEnergyCharts
            dailyLogs={dailyLogs}
            dailyStepsGoal={dailyStepsGoal}
            latestWeightKg={ctx.latestBodyWeightKg}
            profileHeightCm={state.profile.heightCm}
            todayKey={todayKey}
          />
        </div>
      );

    // =========================================================================
    // 2. Тренировки, Тяло & Цели
    // =========================================================================
    case 'hevy-workouts':
    case 'hevy-today-lift':
    case 'hevy-library':
      return (
        <HevyWorkoutsPage
          workspaceSection={
            moduleId === 'hevy-today-lift'
              ? 'today-lift'
              : moduleId === 'hevy-library'
                ? 'library'
                : 'history'
          }
          workouts={hevyWorkouts}
          bodyWeightKg={ctx.latestBodyWeightKg}
          dailyLogs={dailyLogs}
          illnessEpisodes={illnessEpisodes}
          painInjuries={painInjuries}
          customExerciseMappings={state.customExerciseMappings}
          onSaveWorkouts={ctx.onSaveHevyWorkouts}
          onSaveCustomExerciseMapping={ctx.onSaveCustomExerciseMapping}
          onUpdatePainInjuries={ctx.onUpdatePainInjuries}
          onCheckHevyDownloads={
            isLocalServerHost() ? ctx.onCheckHevyDownloads : undefined
          }
          moduleFocusRequest={ctx.moduleFocusRequest}
        />
      );

    case 'body-overview-3d':
      return (
        <div data-module-id="body-overview-3d" className="space-y-4">
          <ProfileSleepToolbar
            todayKey={todayKey}
            logs={state.logs}
            profile={state.profile}
            onProfileChange={ctx.onProfileChange}
            sleepHours={ctx.todayStats.sleepHours}
            onSleepChange={ctx.onTodaySleepChange}
            huaweiSleepScore={ctx.todayEntry?.huaweiSleepScore}
            onHuaweiScoreChange={ctx.onTodayHuaweiScoreChange}
            recoveryMode={ctx.todayStats.recovery.mode}
            manualRecoveryPercent={ctx.todayEntry?.manualRecoveryPercent}
            onRecoveryModeChange={ctx.onTodayRecoveryModeChange}
            dailyBaseGainGrams={state.dailyMuscleGainGrams}
            onDailyBaseGainChange={ctx.onDailyBaseGainChange}
            todayGainMode={ctx.todayStats.gainMode}
            manualTodayGainGrams={ctx.todayEntry?.manualGainGrams}
            onTodayGainModeChange={ctx.onTodayMuscleGainModeChange}
            onApplyHuaweiImport={ctx.onApplyHuaweiImport}
            recovery={ctx.todayStats.recovery}
            gainedTodayGrams={ctx.todayStats.gainedOnDateTotal}
            totalCumulativeGrams={ctx.todayStats.totalCumulativeGrams}
            loggedDaysCount={ctx.loggedDaysCount}
            todayTrained={ctx.todayTrained}
            onToggleTodayTrained={ctx.onToggleTodayTrained}
            autoAccrueDaily={Boolean(state.autoAccrueDaily)}
            onAutoAccrueDailyChange={ctx.onAutoAccrueDailyChange}
            accrueOnRestDays={Boolean(state.accrueOnRestDays)}
            onAccrueOnRestDaysChange={ctx.onAccrueOnRestDaysChange}
            allocationConfig={ctx.allocationConfig}
            onApplyBackfill={ctx.onApplyBulkBackfill}
            onJumpToAllocation={() => ctx.onJumpToModule('muscles-growth')}
            muscleGrowthReport={ctx.muscleAndHealthReport}
            muscleGrowthSettings={state.muscleGrowthSettings}
            onUpdateMuscleGrowthSettings={ctx.onUpdateMuscleGrowthSettings}
          />

          <BodyComparisonStage
            bodyView={ctx.bodyView}
            onViewChange={ctx.onBodyViewChange}
            pastDate={ctx.pastDate}
            onPastDateChange={ctx.onPastDateChange}
            availablePastDates={ctx.availablePastDates}
            pastStats={ctx.pastStats}
            todayStats={ctx.todayStats}
            todayKey={todayKey}
            onToggleTodayMuscle={ctx.onToggleTodayMuscle}
            onLoadSampleWeek={ctx.onLoadSampleWeek}
          />
        </div>
      );

    case 'muscles-growth':
      return (
        <div data-module-id="muscles-growth" className="space-y-4">
          <MuscleGroupCards
            todayStats={ctx.todayStats}
            todayEntry={ctx.todayEntry}
            dailyBaseGainGrams={state.dailyMuscleGainGrams}
            accrueOnRestDays={Boolean(state.accrueOnRestDays)}
            allocationConfig={ctx.allocationConfig}
            onToggleMuscle={ctx.onToggleTodayMuscle}
            onAllocationChange={ctx.onAllocationChange}
            onTodayPerMuscleManualChange={ctx.onTodayPerMuscleManualChange}
            onClearTodayPerMuscleManual={ctx.onClearTodayPerMuscleManual}
            muscleGrowthReport={ctx.muscleAndHealthReport}
            muscleGrowthSettings={state.muscleGrowthSettings}
            onUpdateMuscleGrowthSettings={ctx.onUpdateMuscleGrowthSettings}
          />

          <MuscleGrowthChart
            logs={state.logs}
            todayKey={todayKey}
            dailyBaseGainGrams={state.dailyMuscleGainGrams}
            accrueOnRestDays={Boolean(state.accrueOnRestDays)}
            allocationConfig={ctx.allocationConfig}
            bioDailyMap={ctx.activeBioDailyMap}
            baseMuscleMassKg={ctx.baseMuscleMassKg ?? undefined}
          />
        </div>
      );

    case 'bia-body-composition':
      return (
        <BiaBodyCompositionPanel
          dailyLogs={dailyLogs}
          legacyLogs={state.logs}
          todayKey={todayKey}
          profileWeightKg={
            typeof state.profile.weightKg === 'number'
              ? state.profile.weightKg
              : undefined
          }
          muscleReport={ctx.muscleAndHealthReport}
          onSaveBiaMeasurement={ctx.onSaveBiaMeasurement}
          onDeleteBiaMeasurement={ctx.onDeleteBiaMeasurement}
        />
      );

    case 'detailed-goals-interview':
      return (
        <DetailedGoalsInterviewPanel
          diaryState={state}
          dailyLogs={dailyLogs}
          hevyWorkouts={hevyWorkouts}
          painInjuries={painInjuries}
          geminiApiKey={geminiApiKey}
          aiModelSelection={state.aiModelSelection}
          apiQuotaState={state.apiQuotaState}
          geminiApiEnabled={featureToggles.aiGeminiApiEngine}
          onSaveApiQuotaState={ctx.onSaveApiQuotaState}
          onSaveProfile={ctx.onSaveDetailedGoalsProfile}
          onJumpToModule={ctx.onJumpToModule}
          onHandoffToLiveCoach={
            featureToggles.aiGeneralFitnessCoach
              ? (promptText) => ctx.onHandoffToLiveCoach(promptText, 'training')
              : undefined
          }
        />
      );

    case 'goals-tracker':
      return (
        <div data-module-id="goals-tracker" className="space-y-4">
          <GoalsSection
            state={state}
            todayKey={todayKey}
            onUpdateGoal={ctx.onUpdateGoal}
            reportOverride={ctx.muscleAndHealthReport}
          />
          <SleepRecoveryAdvicePanel
            logs={state.logs}
            todayKey={todayKey}
            dailyBaseGainGrams={state.dailyMuscleGainGrams}
            accrueOnRestDays={Boolean(state.accrueOnRestDays)}
            allocationConfig={ctx.allocationConfig}
            onJumpToSleep={() => ctx.onJumpToModule('checkin-daily-form')}
          />
        </div>
      );

    // =========================================================================
    // 3. Анализ & Интелигентен Коуч
    // =========================================================================
    case 'extended-vitals-monitor':
      return (
        <ExtendedVitalsMonitorCard
          dailyLogs={dailyLogs}
          hevyWorkouts={hevyWorkouts}
          todayKey={todayKey}
          illnessEpisodes={illnessEpisodes}
          onUpdateIllnessEpisodes={ctx.onUpdateIllnessEpisodes}
          onOpenTriage={() => ctx.onJumpToModule('vitals-illness-triage')}
        />
      );

    case 'coach-readiness-hub':
    case 'coach-training-lab':
    case 'coach-deload-planner':
    case 'coach-habits-lab':
    case 'coach-anabolic-env': {
      const subTab: CoachSubTab =
        moduleId === 'coach-readiness-hub'
          ? 'readiness'
          : moduleId === 'coach-training-lab' || moduleId === 'coach-deload-planner'
            ? 'weekly-plan'
            : moduleId === 'coach-habits-lab'
              ? 'habit-detective'
              : 'testosterone-anabolic';
      return (
        <div data-module-id={moduleId}>
          <IntelligentCoachPage
            workspaceLockedSubTab
            activeSubTab={subTab}
            onSelectSubTab={() => undefined}
            hevyWorkouts={hevyWorkouts}
            dailyLogs={dailyLogs}
            habitItems={habitItems}
            legacyLogs={state.logs}
            profile={state.profile}
            dailyStepsGoal={dailyStepsGoal}
            customExerciseMappings={state.customExerciseMappings}
            trainingGoal={ctx.activeTrainingGoal}
            subPriorities={state.userSettings?.subPriorities ?? []}
            targetWeight={state.userSettings?.targetWeight}
            onChangeTrainingGoal={ctx.onChangeTrainingGoal}
            onChangeSubPriorities={ctx.onChangeSubPriorities}
            onNavigateLocation={ctx.onNavigateLocation}
            onNavigate={(page) => ctx.onNavigatePage(page)}
            painInjuries={painInjuries}
            onUpdatePainInjuries={ctx.onUpdatePainInjuries}
            moduleFocusRequest={ctx.moduleFocusRequest}
            uiAdaptation={ctx.uiAdaptation}
          />
        </div>
      );
    }

    case 'weekly-auto-audit':
    case 'analysis-strength-boxing':
    case 'analysis-mev-mrv':
    case 'analysis-mountain-cardio':
    case 'analysis-beat-log':
    case 'analysis-supplements': {
      const analysisSubTab =
        moduleId === 'weekly-auto-audit'
          ? 'weekly-review'
          : moduleId === 'analysis-strength-boxing'
            ? 'strength-boxing'
            : moduleId === 'analysis-mev-mrv'
              ? 'biorhythm-body'
              : moduleId === 'analysis-mountain-cardio'
                ? 'acwr'
                : moduleId === 'analysis-beat-log'
                  ? 'beat-log'
                  : 'supplements';
      return (
        <div data-module-id={moduleId}>
          <AnalysisPreparationPage
            workspaceLockedSubTab
            hideExtendedVitalsCard
            activeSubTab={analysisSubTab}
            onSelectSubTab={() => undefined}
            hevyWorkouts={hevyWorkouts}
            dailyLogs={dailyLogs}
            habitItems={habitItems}
            supplementCycles={state.supplementCycles ?? {}}
            profile={state.profile}
            dailyStepsGoal={dailyStepsGoal}
            trainingGoal={ctx.activeTrainingGoal}
            analysisManualWeightKg={state.analysisManualWeightKg}
            targetWeight={state.userSettings?.targetWeight}
            userSettings={state.userSettings}
            externalGeminiFitnessUrl={externalGeminiFitnessUrl}
            customExerciseMappings={state.customExerciseMappings}
            personalWins={state.personalWins ?? []}
            onAddPersonalWin={ctx.onSavePersonalWin}
            onDeletePersonalWin={ctx.onDeletePersonalWin}
            decisionLogs={state.decisionLogs ?? []}
            onSaveDecisionLog={ctx.onSaveDecisionLog}
            onDeleteDecisionLog={ctx.onDeleteDecisionLog}
            personalCodex={state.personalCodex ?? []}
            onSavePersonalCodex={ctx.onSavePersonalCodex}
            onSaveCycleConfig={ctx.onSaveSupplementCycle}
            onUpdateHabitItems={ctx.onUpdateHabitItems}
            onSaveManualWeight={ctx.onSaveAnalysisManualWeight}
            onSaveTargetWeight={ctx.onUpdateTargetWeight}
            onSaveNutritionSettings={ctx.onUpdateNutritionSettings}
            autoProteinConfig={state.autoProteinConfig}
            onSaveAutoProteinConfig={ctx.onSaveAutoProteinConfig}
            onNavigateLocation={ctx.onNavigateLocation}
            onNavigate={(page) => ctx.onNavigatePage(page)}
            illnessEpisodes={illnessEpisodes}
            intradayHealthCheckins={intradayHealthCheckins}
            painInjuries={painInjuries}
            legacyLogs={state.logs}
            muscleGrowthSettings={state.muscleGrowthSettings}
            onUpdateMuscleGrowthSettings={ctx.onUpdateMuscleGrowthSettings}
            muscleAndHealthReport={ctx.muscleAndHealthReport}
            onUpdateIllnessEpisodes={ctx.onUpdateIllnessEpisodes}
            onOpenVitalsTriage={() => ctx.onJumpToModule('vitals-illness-triage')}
            moduleFocusRequest={ctx.moduleFocusRequest}
            uiAdaptation={ctx.uiAdaptation}
            featureToggles={featureToggles}
          />
        </div>
      );
    }

    // =========================================================================
    // 4. AI Коуч, База & Инструменти
    // =========================================================================
    case 'live-ai-coach':
    case 'local-self-learning-brain':
    case 'visual-media-vault': {
      const section =
        moduleId === 'local-self-learning-brain'
          ? 'brain'
          : moduleId === 'visual-media-vault'
            ? 'media'
            : 'chat';
      return (
        <LiveCoachPage
          workspaceSection={section}
          dailyLogs={dailyLogs}
          hevyWorkouts={hevyWorkouts}
          geminiApiKey={geminiApiKey}
          externalGeminiFitnessUrl={externalGeminiFitnessUrl}
          savedProtocols={state.savedCoachProtocols ?? []}
          datingProfiles={[]}
          localBrainRules={localBrainRules}
          brainTelemetry={state.brainTelemetry}
          mediaGallery={state.mediaGallery ?? []}
          webAutoLearnSettings={state.webAutoLearnSettings}
          brainRetentionSettings={state.brainRetentionSettings}
          aiToneMode={state.aiToneMode}
          autopilotEnabled={state.autopilotEnabled}
          resourceControlSettings={state.resourceControlSettings}
          siteLimitsConfig={state.siteLimitsConfig}
          aiModelSelection={state.aiModelSelection}
          apiQuotaState={state.apiQuotaState}
          intradayHealthCheckins={intradayHealthCheckins}
          diaryState={state}
          actualStartupLoadMs={ctx.actualStartupLoadMs}
          onSaveGeminiApiKey={ctx.onSaveGeminiApiKey}
          onSaveExternalGeminiFitnessUrl={ctx.onSaveExternalGeminiFitnessUrl}
          onSaveProtocol={ctx.onSaveCoachProtocol}
          onDeleteProtocol={ctx.onDeleteCoachProtocol}
          onSaveDatingProfile={ctx.onSaveDatingProfile}
          onDeleteDatingProfile={ctx.onDeleteDatingProfile}
          onSaveLocalBrainRules={ctx.onSaveLocalBrainRules}
          onSaveBrainTelemetry={ctx.onSaveBrainTelemetry}
          onSaveMediaGallery={ctx.onSaveMediaGallery}
          onSaveWebAutoLearnSettings={ctx.onSaveWebAutoLearnSettings}
          onSaveBrainRetentionSettings={ctx.onSaveBrainRetentionSettings}
          onSaveAiToneMode={ctx.onSaveAiToneMode}
          onSaveAutopilotEnabled={ctx.onSaveAutopilotEnabled}
          onSaveResourceControlSettings={ctx.onSaveResourceControlSettings}
          onSaveSiteLimitsConfig={ctx.onSaveSiteLimitsConfig}
          onSaveAiModelSelection={ctx.onSaveAiModelSelection}
          onSaveApiQuotaState={ctx.onSaveApiQuotaState}
          onSaveIntradayHealthCheckins={ctx.onSaveIntradayHealthCheckins}
          onSaveGeminiExportPrefs={ctx.onSaveGeminiExportPrefs}
          uiAdaptation={ctx.uiAdaptation}
          onUpdateUiAdaptation={ctx.onUpdateUiAdaptation}
          onResetUiAdaptation={ctx.onResetUiAdaptation}
          onJumpToModule={ctx.onJumpToModule}
          moduleFocusRequest={ctx.moduleFocusRequest}
          pendingPrompt={section === 'chat' ? ctx.pendingCoachPrompt : null}
          onConsumePendingPrompt={ctx.onConsumePendingCoachPrompt}
          featureToggles={featureToggles}
          onOpenModuleControlCenter={ctx.onOpenModuleControlCenter}
        />
      );
    }

    case 'gemini-file-export':
      return (
        <LazyGeminiExportModule
          diaryState={state}
          onSaveExportPrefs={ctx.onSaveGeminiExportPrefs}
        />
      );

    case 'ai-quota-tracker':
      return (
        <ApiQuotaTrackerPanel
          apiQuotaState={state.apiQuotaState}
          modelSelection={state.aiModelSelection}
          onSaveApiQuotaState={ctx.onSaveApiQuotaState}
          onSelectModel={(modelId) => {
            const base = state.aiModelSelection ?? DEFAULT_AI_MODEL_SELECTION;
            void ctx.onSaveAiModelSelection({
              ...base,
              mode: 'manual',
              selectedModelId: modelId,
            });
          }}
        />
      );

    case 'resource-guard-panel':
      return (
        <LazyResourceGuardModule
          diaryState={state}
          siteLimitsConfig={state.siteLimitsConfig}
          actualStartupLoadMs={ctx.actualStartupLoadMs}
          onSaveSiteLimitsConfig={ctx.onSaveSiteLimitsConfig}
        />
      );

    case 'ui-adaptation-panel':
      return (
        <UiAdaptationPanel
          uiAdaptation={ctx.uiAdaptation}
          onUpdateAdaptation={ctx.onUpdateUiAdaptation}
          onResetAdaptation={ctx.onResetUiAdaptation}
          onJumpToModule={ctx.onJumpToModule}
        />
      );

    case 'system-calendar':
      return (
        <div data-module-id="system-calendar">
          <PastDayCalendarPanel
            logs={state.logs}
            todayKey={todayKey}
            defaultDailyBaseGainGrams={state.dailyMuscleGainGrams}
            accrueOnRestDays={Boolean(state.accrueOnRestDays)}
            allocationConfig={ctx.allocationConfig}
            bioDailyMap={ctx.activeBioDailyMap}
            selectedDateOverride={ctx.calendarTargetDate}
            onSelectedDateOverrideConsumed={ctx.onCalendarTargetDateConsumed}
            onSaveDayLog={ctx.onSaveDayLog}
            onDeleteDayLog={ctx.onDeleteDayLog}
            onInspectInComparison={(dateKey) => {
              ctx.onPastDateChange(dateKey);
              ctx.onJumpToModule('body-overview-3d');
            }}
          />
        </div>
      );

    case 'system-database-history':
      return (
        <div data-module-id="system-database-history">
          <DatabaseHistoryTable
            logs={state.logs}
            dailyBaseGainGrams={state.dailyMuscleGainGrams}
            accrueOnRestDays={Boolean(state.accrueOnRestDays)}
            allocationConfig={ctx.allocationConfig}
            bioDailyMap={ctx.activeBioDailyMap}
            onToggleTrained={ctx.onToggleDateTrained}
            onSelectDateForEdit={ctx.onSelectCalendarDateForEdit}
            onDeleteDayLog={ctx.onDeleteDayLog}
            onSimulateNextDay={ctx.onSimulateNextDay}
          />
        </div>
      );

    case 'system-manual-backup':
      return (
        <div data-module-id="system-manual-backup">
          <ManualBackupBar
            state={state}
            onAfterRestore={ctx.onAfterRestore}
            onLoadSampleWeek={ctx.onLoadSampleWeek}
            onResetAll={ctx.onResetAll}
            onOpenGeminiExporter={
              featureToggles.aiGeminiExportAndBridge
                ? () => ctx.onJumpToModule('gemini-file-export')
                : undefined
            }
          />
        </div>
      );

    case 'site-recycle-bin':
      return (
        <SiteRecycleBinPanel
          recycleBin={state.recycleBin}
          onRestoreLightEntry={ctx.onRestoreLightTrashEntry}
          onDeleteLightEntryPermanently={ctx.onDeleteLightTrashEntryPermanently}
          onEmptyLightBin={ctx.onEmptyLightTrashBin}
          onPurgeExpiredLightBin={ctx.onPurgeExpiredLightTrashBin}
          onUpdateRetentionDays={ctx.onUpdateRecycleBinRetentionDays}
          onRestoreVaultMediaItem={ctx.onRestoreVaultMediaGalleryItem}
          onRefreshWebKnowledge={ctx.onRefreshWebKnowledgeFromTrash}
        />
      );

    default:
      return null;
  }
}
