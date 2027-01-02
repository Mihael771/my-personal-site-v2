import { useEffect, useMemo, useRef, useState } from 'react';
import { AnalysisPreparationPage } from './components/AnalysisPreparationPage';
import { AntiSpiralResetBanner } from './components/AntiSpiralResetBanner';
import { BiaBodyCompositionPanel } from './components/BiaBodyCompositionPanel';
import { BodyComparisonStage } from './components/BodyComparisonStage';
import { DailyCheckInPage } from './components/DailyCheckInPage';
import { DatabaseHistoryTable } from './components/DatabaseHistoryTable';
import { DetailedGoalsInterviewPanel } from './components/DetailedGoalsInterviewPanel';
import { GoalsSection } from './components/GoalsSection';
import { HeaderBar } from './components/HeaderBar';
import { HevyWorkoutsPage } from './components/HevyWorkoutsPage';
import { IntelligentCoachPage } from './components/IntelligentCoachPage';
import {
  LiveCoachPage,
  type LiveCoachPendingPrompt,
} from './components/LiveCoachPage';
import { MaleHealthTabPage } from './components/MaleHealthTabPage';
import { ManualBackupBar } from './components/ManualBackupBar';
import { MuscleGroupCards } from './components/MuscleGroupCards';
import { MuscleGrowthChart } from './components/MuscleGrowthChart';
import { PastDayCalendarPanel } from './components/PastDayCalendarPanel';
import { ProfileSleepToolbar } from './components/ProfileSleepToolbar';
import { SleepRecoveryAdvicePanel } from './components/SleepRecoveryAdvicePanel';
import { WeeklyScorecardBanner } from './components/WeeklyScorecardBanner';
import { CloudSyncModal } from './components/CloudSyncModal';
import { FeatureLegendSidebar } from './components/FeatureLegendSidebar';
import { ModuleControlCenterModal } from './components/ModuleControlCenterModal';
import { OfflineStatusBanner } from './components/PWAInstallButton';
import {
  LEGEND_MODULES,
  type LegendModuleItem,
  type ModuleFocusRequest,
} from './utils/moduleSearchIndex';
import {
  DEFAULT_UI_ADAPTATION,
  UI_ADAPTATION_SYNC_INTERVAL_MS,
  clearCachedUiAdaptation,
  loadCachedUiAdaptation,
  mergeUiAdaptationStates,
  recordModuleDwell,
  recordModuleInteraction,
  saveCachedUiAdaptation,
} from './utils/adaptiveUiEngine';
import {
  processHevyAutoSync,
  type HevyAutoSyncResult,
} from './services/hevyAutoSync';
import {
  checkForNewerGistVersionOnStartup,
  isBrowserOnline,
  isLocalServerHost,
  loadDiaryStateHybrid,
  loadGistConfig,
  saveDiaryStateHybrid,
  type CloudSyncStatus,
} from './services/storageService';
import { isWeeklyReviewBannerDay } from './utils/weeklyScorecard';
import {
  DEFAULT_DAILY_STEPS_GOAL,
  DEFAULT_HABIT_ITEMS,
  deleteDailyBiometricLog,
  getLatestDailyWeight,
  sanitizeDailyStepsGoal,
  sanitizeHabitItemsArray,
  sanitizeMaleHealthDatePrepPlan,
  upsertDailyBiometricLog,
} from './utils/dailyLogs';
import {
  applyBiaDraftToDailyLog,
  clearBiaFieldsFromDailyLog,
  clearBiaFieldsFromLegacyLog,
  type BiaMeasurementDraftInput,
} from './utils/biaAnalytics';
import {
  getLocationHash,
  getLocationKey,
  loadPreviousLocation,
  normalizeLocation,
  parseLocationFromHash,
  savePreviousLocation,
  type AppPage,
  type NavLocation,
} from './utils/navigation';
import {
  normalizeExerciseKey,
  sanitizeCustomExerciseMappings,
} from './utils/exerciseMuscleEngine';
import {
  DEFAULT_TRAINING_GOAL,
  sanitizeNutritionGoal,
  sanitizeSubPriorities,
  sanitizeTargetProteinPerKg,
  sanitizeTargetWeight,
  sanitizeTrainingGoal,
} from './utils/hiddenProgressAndEnvironment';
import {
  extractRoutineBrainRules,
  sanitizeDailyExecutionState,
  sanitizeDetailedGoalsProfile,
  syncLegacyFieldsFromDetailedProfile,
} from './utils/dailyPlannerEngine';
import type {
  BodyView,
  CoachSubPriority,
  CustomExerciseMapping,
  CustomExerciseMappings,
  DailyBiometricLog,
  DailyExecutionState,
  DatingProfile,
  DayLog,
  DecisionLogEntry,
  DetailedGoalsAndRoutineProfile,
  DiaryState,
  FitnessGoal,
  GeminiCustomExportConfig,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  MaleHealthDatePrepPlan,
  MuscleAllocationConfig,
  MuscleGainMode,
  MuscleGrowthSettings,
  MuscleId,
  NutritionGoal,
  PainInjuryEntry,
  PersonalWinEntry,
  AiModelSelection,
  AiToneMode,
  ApiQuotaState,
  RecoveryMode,
  ResourceControlSettings,
  SavedCoachProtocol,
  SiteLimitsConfig,
  SiteUiModeConfig,
  SupplementCycleConfig,
  ThemeAccent,
  TrainingGoalPhase,
  UiAdaptationState,
  UserProfile,
  WebKnowledgeItem,
} from './types/fitness';
import {
  buildSelectiveStateCleanupPatch,
  executeSelectiveWebKnowledgeCleanup,
  isPageEnabled,
  resolveFeatureToggles,
  sanitizeSiteUiMode,
  type SelectiveCleanupTargetId,
} from './utils/moduleToggleManager';
import { sanitizeAiModelSelection } from './utils/aiModelRegistry';
import { sanitizeApiQuotaState, saveLocalApiQuotaState } from './utils/quotaTracker';
import { sanitizeIllnessEpisodes } from './utils/vitalsTriageEngine';
import { sanitizeIntradayHealthCheckins } from './utils/vitalsChatSync';
import { sanitizePainInjuries } from './utils/injuryGuardEngine';
import { sanitizeGeminiCustomExportConfig } from './utils/geminiFileExporter';
import {
  resourceGuard,
  sanitizeAiToneMode,
  sanitizeResourceControlSettings,
  sanitizeSiteLimitsConfig,
} from './utils/resourceGuard';
import { sanitizeDecisionLogs } from './utils/decisionJournal';
import { sanitizePersonalCodex } from './utils/energyRoiAndCodex';
import {
  sanitizeBrainTelemetry,
  sanitizeLocalBrainRules,
  sanitizeWebAutoLearnSettings,
} from './utils/localBrain';
import { getAllWebKnowledge, sanitizeMediaGallery } from './utils/imageVault';
import {
  executeBrainPrune,
  formatBytesCompact,
  recordStartupLoadMs,
  resolveBrainRetentionSettings,
  sanitizeBrainRetentionSettings,
  shouldRunScheduledAutoPrune,
} from './utils/storageDiagnostics';
import {
  sanitizeDatingProfiles,
  sanitizeExternalGeminiUrl,
  sanitizeGeminiApiKey,
  sanitizeSavedCoachProtocols,
} from './utils/liveAiCoach';
import { sanitizePersonalWins } from './utils/personalMomentumEngine';
import {
  DEFAULT_SLEEP_HOURS,
  MUSCLE_GROUPS,
  applyAutoDailyRollover,
  clampDailyMuscleGainGrams,
  clampHuaweiSleepScore,
  clampManualDayGainGrams,
  clampManualRecoveryPercent,
  clampSleepHours,
  computeStatsUpToDate,
  createInitialDiaryState,
  createSampleDiaryLogs,
  createSampleGoals,
  getAllocationConfigFromState,
  getLatestPastLoggedDate,
  getLocalDateKey,
  roundGrams,
  sanitizeBodyMeasurements,
  sanitizeManualMuscleGramsMap,
  sanitizeMuscleGrowthSettings,
  sanitizeMusclePercentMap,
  shiftDateKey,
  type HuaweiSleepImportEntry,
} from './utils/fitnessMath';
import {
  computeMuscleAndHealthReport,
  resolveMuscleGrowthSettings,
} from './utils/muscleAndHealthEngine';

export default function App() {
  const todayKey = useMemo(() => getLocalDateKey(), []);

  const [state, setState] = useState<DiaryState>(() => createInitialDiaryState());
  const stateRef = useRef<DiaryState>(state);
  stateRef.current = state;

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [bodyView, setBodyView] = useState<BodyView>('front');
  const [pastDate, setPastDate] = useState<string>(() => shiftDateKey(todayKey, -1));
  const [calendarTargetDate, setCalendarTargetDate] = useState<string | null>(null);
  const [activeLocation, setActiveLocation] = useState<NavLocation>(() =>
    typeof window !== 'undefined'
      ? parseLocationFromHash(window.location.hash)
      : { page: 'checkin' },
  );
  const activeLocationRef = useRef<NavLocation>(activeLocation);
  activeLocationRef.current = activeLocation;

  const [previousLocation, setPreviousLocation] = useState<NavLocation | null>(
    () => loadPreviousLocation(),
  );

  const activePage: AppPage = activeLocation.page;

  const featureToggles = useMemo(
    () => resolveFeatureToggles(state.siteUiMode),
    [state.siteUiMode],
  );

  const [weeklyBannerDismissed, setWeeklyBannerDismissed] = useState(false);
  const showWeeklyBanner = useMemo(
    () =>
      featureToggles.moduleWeeklyScorecard &&
      !weeklyBannerDismissed &&
      !(
        activeLocation.page === 'analysis' &&
        activeLocation.analysisSubTab === 'weekly-review'
      ) &&
      activeLocation.page !== 'weekly' &&
      isWeeklyReviewBannerDay(todayKey),
    [
      featureToggles.moduleWeeklyScorecard,
      weeklyBannerDismissed,
      activeLocation,
      todayKey,
    ],
  );

  const [hevyAutoSyncNotice, setHevyAutoSyncNotice] = useState<{
    message: string;
    isNew: boolean;
  } | null>(null);
  const [brainPruneNotice, setBrainPruneNotice] = useState<string | null>(null);
  const [actualStartupLoadMs, setActualStartupLoadMs] = useState<number | null>(null);

  const [cloudSyncModalOpen, setCloudSyncModalOpen] = useState(false);
  const [moduleControlCenterOpen, setModuleControlCenterOpen] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>(() => {
    const cfg = loadGistConfig();
    if (!cfg.token || !cfg.gistId) return 'unconfigured';
    return isBrowserOnline() ? 'idle' : 'offline';
  });
  const [cloudSyncMessage, setCloudSyncMessage] = useState<string | null>(null);

  const [legendMobileOpen, setLegendMobileOpen] = useState(false);
  const [moduleFocusRequest, setModuleFocusRequest] =
    useState<ModuleFocusRequest | null>(null);
  const [activeLegendModuleId, setActiveLegendModuleId] = useState<string | null>(
    null,
  );
  const [pendingCoachPrompt, setPendingCoachPrompt] =
    useState<LiveCoachPendingPrompt | null>(null);

  const [uiAdaptation, setUiAdaptation] = useState<UiAdaptationState>(() => {
    const cached = loadCachedUiAdaptation();
    return cached ?? { ...DEFAULT_UI_ADAPTATION, stats: {} };
  });
  const uiAdaptationRef = useRef<UiAdaptationState>(uiAdaptation);
  uiAdaptationRef.current = uiAdaptation;
  const uiAdaptationDirtyRef = useRef<boolean>(false);
  const navStopwatchRef = useRef<{ startedAt: number | null; viaSearch: boolean }>({
    startedAt: null,
    viaSearch: false,
  });
  const activeDwellModuleRef = useRef<string | null>(null);
  const lastInteractionAtRef = useRef<number>(Date.now());
  const lastModuleTrackRef = useRef<{ moduleId: string; ts: number }>({
    moduleId: '',
    ts: 0,
  });
  const mainContentRef = useRef<HTMLElement | null>(null);

  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const profileSaveTimerRef = useRef<number | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const moduleFocusSeqRef = useRef<number>(0);
  const coachPromptSeqRef = useRef<number>(0);
  const moduleHighlightCleanupRef = useRef<(() => void) | null>(null);
  const moduleScrollRetryTimersRef = useRef<number[]>([]);
  const hevyAutoSyncInFlightRef = useRef(false);
  const hevyAutoSyncToastTimerRef = useRef<number | null>(null);

  function handleSyncStatusUpdate(status: CloudSyncStatus, message?: string) {
    setCloudSyncStatus(status);
    setCloudSyncMessage(message ?? null);
  }

  function persistHybrid(nextState: DiaryState): Promise<void> {
    const payload: DiaryState =
      nextState.uiAdaptation !== undefined
        ? nextState
        : { ...nextState, uiAdaptation: uiAdaptationRef.current };
    return saveDiaryStateHybrid(payload, {
      onSyncStatusChange: handleSyncStatusUpdate,
    }).then(() => undefined);
  }

  function enqueuePersist(nextState: DiaryState) {
    saveQueueRef.current = saveQueueRef.current
      .then(() => persistHybrid(nextState))
      .catch((err) => {
        console.error('Failed to persist diary state:', err);
      });
  }

  function flushUiAdaptationToDatabase(explicitNext?: UiAdaptationState) {
    const nextAdaptation = explicitNext ?? uiAdaptationRef.current;
    if (!explicitNext && !uiAdaptationDirtyRef.current) {
      return;
    }
    uiAdaptationDirtyRef.current = false;
    const nextState: DiaryState = {
      ...stateRef.current,
      uiAdaptation: nextAdaptation,
    };
    stateRef.current = nextState;
    setState(nextState);
    enqueuePersist(nextState);
  }

  function startNavigationStopwatch(viaSearch: boolean) {
    navStopwatchRef.current = {
      startedAt: Date.now(),
      viaSearch,
    };
  }

  function trackModuleUsage(
    moduleId: string,
    opts?: { viaSearch?: boolean; force?: boolean },
  ) {
    const cleanId = moduleId.trim();
    if (!cleanId) return;

    const now = Date.now();
    lastInteractionAtRef.current = now;
    activeDwellModuleRef.current = cleanId;

    // Avoid duplicate click bursts on the exact same card within 600ms
    if (
      !opts?.force &&
      lastModuleTrackRef.current.moduleId === cleanId &&
      now - lastModuleTrackRef.current.ts < 600
    ) {
      return;
    }
    lastModuleTrackRef.current = { moduleId: cleanId, ts: now };

    const stopwatch = navStopwatchRef.current;
    const findTimeMs =
      stopwatch.startedAt !== null ? now - stopwatch.startedAt : null;
    const viaSearch = Boolean(opts?.viaSearch || stopwatch.viaSearch);

    // Stop the hidden stopwatch once the user reaches their target module
    navStopwatchRef.current = { startedAt: null, viaSearch: false };

    const nextAdaptation = recordModuleInteraction(uiAdaptationRef.current, {
      moduleId: cleanId,
      viaSearch,
      findTimeMs,
      nowIso: new Date(now).toISOString(),
    });
    uiAdaptationRef.current = nextAdaptation;
    uiAdaptationDirtyRef.current = true;
    saveCachedUiAdaptation(nextAdaptation);
    setUiAdaptation(nextAdaptation);
  }

  function handleUpdateUiAdaptation(nextAdaptation: UiAdaptationState) {
    uiAdaptationRef.current = nextAdaptation;
    saveCachedUiAdaptation(nextAdaptation);
    setUiAdaptation(nextAdaptation);
    flushUiAdaptationToDatabase(nextAdaptation);
  }

  function handleResetUiAdaptation() {
    clearCachedUiAdaptation();
    const fresh: UiAdaptationState = {
      enabled: uiAdaptationRef.current.enabled,
      lockedLayout: false,
      resetAt: new Date().toISOString(),
      stats: {},
    };
    uiAdaptationRef.current = fresh;
    saveCachedUiAdaptation(fresh);
    setUiAdaptation(fresh);
    flushUiAdaptationToDatabase(fresh);
  }

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const startupStartMs =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        const { state: fetched } = await loadDiaryStateHybrid();
        if (!active) return;

        let resolvedState = fetched;
        const isDemoRequested =
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).get('demo') === '1';

        if (isDemoRequested && Object.keys(fetched.logs).length === 0) {
          resolvedState = {
            ...fetched,
            profile: fetched.profile.name
              ? fetched.profile
              : { name: 'Александър', heightCm: 181, weightKg: 79 },
            logs: createSampleDiaryLogs(todayKey),
            goals: fetched.goals.some((g) => g.enabled)
              ? fetched.goals
              : createSampleGoals(todayKey),
          };
          enqueuePersist(resolvedState);
        }

        const rolledOver = applyAutoDailyRollover(resolvedState, todayKey);
        if (rolledOver.changed) {
          resolvedState = rolledOver.state;
          enqueuePersist(resolvedState);
        }

        const mergedUiAdaptation = mergeUiAdaptationStates(
          resolvedState.uiAdaptation,
          loadCachedUiAdaptation(),
        );
        uiAdaptationRef.current = mergedUiAdaptation;
        saveCachedUiAdaptation(mergedUiAdaptation);
        setUiAdaptation(mergedUiAdaptation);

        // If local cache had unsynced telemetry newer than disk, schedule for next 45s batch flush
        if (
          JSON.stringify(mergedUiAdaptation.stats) !==
          JSON.stringify(resolvedState.uiAdaptation?.stats ?? {})
        ) {
          uiAdaptationDirtyRef.current = true;
        }

        stateRef.current = resolvedState;
        setState(resolvedState);
        const latestPast = getLatestPastLoggedDate(resolvedState.logs, todayKey);
        if (latestPast) {
          setPastDate(latestPast);
        }

        const measuredStartupMs = Math.max(
          1,
          Math.round(
            (typeof performance !== 'undefined' ? performance.now() : Date.now()) -
              startupStartMs,
          ),
        );
        recordStartupLoadMs(measuredStartupMs);
        setActualStartupLoadMs(measuredStartupMs);
        setLoaded(true);

        // Background non-blocking 30-day automatic brain retention check
        void (async () => {
          try {
            const currentRetention = resolveBrainRetentionSettings(
              resolvedState.brainRetentionSettings,
            );
            if (!currentRetention.lastPruneDate) {
              const initialized = {
                ...currentRetention,
                lastPruneDate: todayKey,
              };
              const updatedState: DiaryState = {
                ...stateRef.current,
                brainRetentionSettings: initialized,
              };
              stateRef.current = updatedState;
              if (active) setState(updatedState);
              enqueuePersist(updatedState);
              return;
            }
            if (shouldRunScheduledAutoPrune(currentRetention, todayKey)) {
              const webItems = await getAllWebKnowledge();
              if (!active) return;
              const pruneRes = await executeBrainPrune(webItems, currentRetention);
              const updatedState: DiaryState = {
                ...stateRef.current,
                brainRetentionSettings: pruneRes.nextSettings,
              };
              stateRef.current = updatedState;
              if (active) setState(updatedState);
              enqueuePersist(updatedState);
              if (active && pruneRes.removedCount > 0) {
                setBrainPruneNotice(
                  `Автоматично 30-дневно почистване на мозъка: изтрити ${pruneRes.removedCount} неизползвани теми, освободени ${formatBytesCompact(pruneRes.freedBytes)} (~${pruneRes.savedLoadMs} ms по-бързо зареждане).`,
                );
              }
            }
          } catch {
            // Never block app startup on retention maintenance failure
          }
        })();

        // Background non-blocking check for a newer GitHub Gist version on startup
        const gistCfg = loadGistConfig();
        if (gistCfg.token && gistCfg.gistId) {
          if (!isBrowserOnline()) {
            handleSyncStatusUpdate('offline');
          } else {
            handleSyncStatusUpdate('syncing');
            const cloudCheck = await checkForNewerGistVersionOnStartup({
              currentLocalState: resolvedState,
            });
            if (!active) return;
            if (cloudCheck.offline) {
              handleSyncStatusUpdate('offline');
            } else if (cloudCheck.error) {
              handleSyncStatusUpdate('error', cloudCheck.error);
            } else {
              if (cloudCheck.updatedFromCloud && cloudCheck.state) {
                stateRef.current = cloudCheck.state;
                setState(cloudCheck.state);
                const cloudPast = getLatestPastLoggedDate(
                  cloudCheck.state.logs,
                  todayKey,
                );
                if (cloudPast) setPastDate(cloudPast);
              }
              handleSyncStatusUpdate('synced');
            }
          }
        }
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Неуспешно зареждане на локалната база данни.',
        );
        setLoaded(true);
      }
    }

    void bootstrap();

    return () => {
      active = false;
      if (profileSaveTimerRef.current !== null) {
        window.clearTimeout(profileSaveTimerRef.current);
      }
    };
  }, [todayKey]);

  // Автоматично обновяване на статуса при загуба/възстановяване на интернет връзка на телефона
  useEffect(() => {
    if (!loaded || typeof window === 'undefined') return;
    let active = true;

    function handleOffline() {
      const cfg = loadGistConfig();
      if (cfg.token && cfg.gistId) {
        handleSyncStatusUpdate('offline', 'Офлайн — промените се пазят локално');
      }
    }

    async function handleOnline() {
      const cfg = loadGistConfig();
      if (!cfg.token || !cfg.gistId || !active) return;
      handleSyncStatusUpdate('syncing');
      try {
        const cloudCheck = await checkForNewerGistVersionOnStartup({
          currentLocalState: stateRef.current,
        });
        if (!active) return;
        if (cloudCheck.error) {
          handleSyncStatusUpdate('error', cloudCheck.error);
          return;
        }
        if (cloudCheck.updatedFromCloud && cloudCheck.state) {
          stateRef.current = cloudCheck.state;
          setState(cloudCheck.state);
          const cloudPast = getLatestPastLoggedDate(cloudCheck.state.logs, todayKey);
          if (cloudPast) setPastDate(cloudPast);
          handleSyncStatusUpdate('synced');
        } else {
          // Push any offline local edits made while disconnected
          await saveDiaryStateHybrid(stateRef.current, {
            onSyncStatusChange: handleSyncStatusUpdate,
          });
        }
      } catch {
        if (active) {
          handleSyncStatusUpdate('error', 'Неуспешна автоматична синхронизация след връщане онлайн.');
        }
      }
    }

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      active = false;
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [loaded, todayKey]);

  useEffect(() => {
    if (!loaded || !state.autoAccrueDaily) return;
    const timerId = window.setInterval(() => {
      const currentKey = getLocalDateKey();
      const rolled = applyAutoDailyRollover(stateRef.current, currentKey);
      if (rolled.changed) {
        stateRef.current = rolled.state;
        setState(rolled.state);
        enqueuePersist(rolled.state);
      }
    }, 60000);
    return () => window.clearInterval(timerId);
  }, [loaded, state.autoAccrueDaily]);

  function showHevySyncBanner(message: string, isNew: boolean) {
    setHevyAutoSyncNotice({ message, isNew });
    if (hevyAutoSyncToastTimerRef.current !== null) {
      window.clearTimeout(hevyAutoSyncToastTimerRef.current);
    }
    hevyAutoSyncToastTimerRef.current = window.setTimeout(() => {
      setHevyAutoSyncNotice(null);
    }, 12000);
  }

  async function triggerHevyDownloadsSync(
    manual: boolean = false,
  ): Promise<HevyAutoSyncResult | null> {
    if (typeof window === 'undefined' || !isLocalServerHost()) return null;
    if (hevyAutoSyncInFlightRef.current) return null;
    if (!manual && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return null;
    }

    hevyAutoSyncInFlightRef.current = true;
    try {
      const result = await processHevyAutoSync({
        existingWorkouts: stateRef.current.hevyWorkouts ?? [],
        onSaveWorkouts: handleSaveHevyWorkouts,
      });

      if (result.synced && result.filename) {
        const message =
          result.addedCount > 0
            ? `⚡ Засечен „${result.filename}“ — автоматично добавени ${result.addedCount} нови тренировки в Hevy!`
            : `⚡ Засечен „${result.filename}“ — 0 нови (всички ${result.totalParsed} тренировки вече са синхронизирани).`;
        showHevySyncBanner(message, result.addedCount > 0);
      } else if (manual) {
        const message = result.filename
          ? `Файлът „${result.filename}“ в Downloads не съдържа валидни Hevy тренировки.`
          : 'Няма намерен Hevy/workout CSV файл в папка Downloads.';
        showHevySyncBanner(message, false);
      }

      return result;
    } catch (err) {
      console.error('Hevy auto-sync error:', err);
      if (manual) {
        showHevySyncBanner('Грешка при проверка на папка Downloads за Hevy CSV.', false);
      }
      return null;
    } finally {
      hevyAutoSyncInFlightRef.current = false;
    }
  }

  // Автоматично засичане и импорт на workout/hevy *.csv от Downloads САМО на локалния сървър (localhost/127.0.0.1)
  useEffect(() => {
    if (!loaded || typeof window === 'undefined' || !isLocalServerHost()) return;
    let active = true;

    async function runHevyDownloadsCheck() {
      if (!active) return;
      await triggerHevyDownloadsSync(false);
    }

    // Проверка веднага при зареждане
    void runHevyDownloadsCheck();

    // Проверка на всеки 5 секунди докато табът е активен
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      void runHevyDownloadsCheck();
    }, 5000);

    // Незабавна проверка при връщане в таба (след клик на Export Workouts в Hevy)
    function handleWindowFocusOrVisible() {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      void runHevyDownloadsCheck();
    }

    window.addEventListener('focus', handleWindowFocusOrVisible);
    document.addEventListener('visibilitychange', handleWindowFocusOrVisible);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleWindowFocusOrVisible);
      document.removeEventListener('visibilitychange', handleWindowFocusOrVisible);
      if (hevyAutoSyncToastTimerRef.current !== null) {
        window.clearTimeout(hevyAutoSyncToastTimerRef.current);
      }
    };
  }, [loaded]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', state.themeAccent);
  }, [state.themeAccent]);

  // Behavioral UI Adaptation: delegated module interaction listener, active dwell tracker, and 45s batch flush
  useEffect(() => {
    if (!loaded || typeof window === 'undefined') return;

    function handleMainInteraction(e: Event) {
      const target = e.target as HTMLElement | null;
      const moduleEl = target?.closest<HTMLElement>('[data-module-id]');
      if (!moduleEl) return;
      const moduleId = moduleEl.dataset.moduleId;
      if (!moduleId) return;

      const now = Date.now();
      lastInteractionAtRef.current = now;
      const prevModule = activeDwellModuleRef.current;
      activeDwellModuleRef.current = moduleId;

      const hasPendingStopwatch = navStopwatchRef.current.startedAt !== null;
      const switchedModule = prevModule !== moduleId;
      const cooldownPassed = now - lastModuleTrackRef.current.ts > 8_000;

      if (hasPendingStopwatch || switchedModule || cooldownPassed) {
        trackModuleUsage(moduleId);
      }
    }

    const mainEl = mainContentRef.current;
    mainEl?.addEventListener('click', handleMainInteraction, { passive: true });
    mainEl?.addEventListener('change', handleMainInteraction, { passive: true });

    // Active dwell heartbeat every 5s (only in memory/localStorage — zero database.json writes)
    const dwellTimerId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const activeId = activeDwellModuleRef.current;
      if (!activeId) return;
      if (Date.now() - lastInteractionAtRef.current > 30_000) return;

      const nextAdaptation = recordModuleDwell(uiAdaptationRef.current, activeId, 5);
      uiAdaptationRef.current = nextAdaptation;
      uiAdaptationDirtyRef.current = true;
      saveCachedUiAdaptation(nextAdaptation);
      setUiAdaptation(nextAdaptation);
    }, 5_000);

    // Batched sync to database.json at most once every 45 seconds
    const batchFlushTimerId = window.setInterval(() => {
      if (uiAdaptationDirtyRef.current) {
        flushUiAdaptationToDatabase();
      }
    }, UI_ADAPTATION_SYNC_INTERVAL_MS);

    function handleVisibilityFlush() {
      if (document.visibilityState === 'hidden' && uiAdaptationDirtyRef.current) {
        saveCachedUiAdaptation(uiAdaptationRef.current);
        flushUiAdaptationToDatabase();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityFlush);

    return () => {
      mainEl?.removeEventListener('click', handleMainInteraction);
      mainEl?.removeEventListener('change', handleMainInteraction);
      window.clearInterval(dwellTimerId);
      window.clearInterval(batchFlushTimerId);
      document.removeEventListener('visibilitychange', handleVisibilityFlush);
    };
  }, [loaded]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    function syncLocationFromHash() {
      const next = parseLocationFromHash(window.location.hash);
      const current = activeLocationRef.current;
      if (getLocationKey(next) !== getLocationKey(current)) {
        setPreviousLocation(current);
        savePreviousLocation(current);
      }
      setActiveLocation(next);
    }

    if (!window.location.hash) {
      window.history.replaceState(
        null,
        '',
        getLocationHash(activeLocationRef.current),
      );
    }

    window.addEventListener('hashchange', syncLocationFromHash);
    window.addEventListener('popstate', syncLocationFromHash);
    return () => {
      window.removeEventListener('hashchange', syncLocationFromHash);
      window.removeEventListener('popstate', syncLocationFromHash);
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
    };
  }, []);

  function navigateToLocation(
    rawLocation: NavLocation,
    scrollTargetId?: string,
    focusIfInput: boolean = false,
    skipScrollTop: boolean = false,
    fromLegendJump: boolean = false,
  ) {
    const next = normalizeLocation(rawLocation);
    const current = activeLocationRef.current;
    const isTabSwitch = getLocationKey(next) !== getLocationKey(current);
    if (isTabSwitch) {
      setPreviousLocation(current);
      savePreviousLocation(current);
      // Batch-sync accumulated UI telemetry on tab switch
      if (uiAdaptationDirtyRef.current) {
        flushUiAdaptationToDatabase();
      }
      if (!fromLegendJump) {
        activeDwellModuleRef.current = null;
        startNavigationStopwatch(false);
      }
    }
    activeLocationRef.current = next;
    setActiveLocation(next);

    if (typeof window !== 'undefined') {
      const nextHash = getLocationHash(next);
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, '', nextHash);
      }

      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }

      if (scrollTargetId) {
        scrollTimerRef.current = window.setTimeout(() => {
          const el = document.getElementById(scrollTargetId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (focusIfInput && el instanceof HTMLInputElement) {
              el.focus({ preventScroll: true });
            }
          }
        }, 40);
      } else if (!skipScrollTop) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }
  }

  function handleJumpToLegendModuleId(moduleId: string) {
    const mod = LEGEND_MODULES.find((m) => m.id === moduleId);
    if (mod) {
      handleSelectLegendModule(mod, { viaSearch: false });
    }
  }

  function handleSelectLegendModule(
    mod: LegendModuleItem,
    meta?: { viaSearch: boolean },
  ) {
    if (mod.id === 'module-control-center') {
      setModuleControlCenterOpen(true);
      setLegendMobileOpen(false);
      return;
    }

    trackModuleUsage(mod.id, { viaSearch: meta?.viaSearch, force: true });

    moduleFocusSeqRef.current += 1;
    const seq = moduleFocusSeqRef.current;

    setActiveLegendModuleId(mod.id);
    setModuleFocusRequest({
      moduleId: mod.id,
      fallbackModuleId: mod.fallbackModuleId,
      subAction: mod.subAction,
      seq,
    });

    navigateToLocation(mod.location, undefined, false, true, true);

    if (typeof window === 'undefined') return;

    // Clear pending retries and previous highlight
    for (const t of moduleScrollRetryTimersRef.current) {
      window.clearTimeout(t);
    }
    moduleScrollRetryTimersRef.current = [];
    moduleHighlightCleanupRef.current?.();
    moduleHighlightCleanupRef.current = null;

    const focusTargetElement = (el: HTMLElement) => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('module-legend-highlight');
      // Force reflow so re-clicking the same module restarts the 2s glow animation
      void el.offsetWidth;
      el.classList.add('module-legend-highlight');

      const cleanupTimer = window.setTimeout(() => {
        el.classList.remove('module-legend-highlight');
      }, 2050);

      moduleHighlightCleanupRef.current = () => {
        window.clearTimeout(cleanupTimer);
        el.classList.remove('module-legend-highlight');
      };
    };

    const tryFindAndFocus = (allowFallback: boolean): boolean => {
      const primary = document.querySelector<HTMLElement>(
        `[data-module-id="${mod.id}"]`,
      );
      if (primary) {
        focusTargetElement(primary);
        return true;
      }
      if (allowFallback && mod.fallbackModuleId) {
        const fallbackEl = document.querySelector<HTMLElement>(
          `[data-module-id="${mod.fallbackModuleId}"]`,
        );
        if (fallbackEl) {
          focusTargetElement(fallbackEl);
          return true;
        }
      }
      return false;
    };

    window.requestAnimationFrame(() => {
      const t1 = window.setTimeout(() => {
        if (!tryFindAndFocus(false)) {
          const t2 = window.setTimeout(() => {
            tryFindAndFocus(true);
          }, 140);
          moduleScrollRetryTimersRef.current.push(t2);
        }
      }, 100);
      moduleScrollRetryTimersRef.current.push(t1);
    });
  }

  function navigateToPage(
    page: AppPage,
    scrollTargetId?: string,
    focusIfInput: boolean = false,
  ) {
    navigateToLocation({ page }, scrollTargetId, focusIfInput);
  }

  const allocationConfig = useMemo(
    () => getAllocationConfigFromState(state),
    [state.muscleAllocationMode, state.muscleAllocationScope, state.muscleAllocations],
  );

  const activeTrainingGoal: TrainingGoalPhase =
    state.userSettings?.goal ?? DEFAULT_TRAINING_GOAL;

  const muscleGrowthSettingsResolved = useMemo(
    () => resolveMuscleGrowthSettings(state.muscleGrowthSettings, state.logs),
    [state.muscleGrowthSettings, state.logs],
  );

  const muscleAndHealthReport = useMemo(
    () =>
      computeMuscleAndHealthReport({
        dailyLogs: state.dailyLogs ?? [],
        hevyWorkouts: state.hevyWorkouts ?? [],
        habitItems: state.habitItems ?? DEFAULT_HABIT_ITEMS,
        profile: state.profile,
        todayKey,
        dailyStepsGoal: state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL,
        trainingGoal: activeTrainingGoal,
        customExerciseMappings: state.customExerciseMappings,
        illnessEpisodes: state.illnessEpisodes,
        intradayHealthCheckins: state.intradayHealthCheckins,
        legacyLogs: state.logs,
        muscleGrowthSettings: state.muscleGrowthSettings,
      }),
    [
      state.dailyLogs,
      state.hevyWorkouts,
      state.habitItems,
      state.profile,
      todayKey,
      state.dailyStepsGoal,
      activeTrainingGoal,
      state.customExerciseMappings,
      state.illnessEpisodes,
      state.intradayHealthCheckins,
      state.logs,
      state.muscleGrowthSettings,
    ],
  );

  const activeBioDailyMap = useMemo(
    () =>
      muscleGrowthSettingsResolved.calculationMode === 'bio_realistic'
        ? muscleAndHealthReport.bioDailyMap
        : undefined,
    [muscleGrowthSettingsResolved.calculationMode, muscleAndHealthReport.bioDailyMap],
  );

  const availablePastDates = useMemo(() => {
    const dates = new Set<string>();
    for (const d of Object.keys(state.logs)) {
      if (d >= todayKey) continue;
      const entry = state.logs[d];
      if (
        entry.muscles.length > 0 ||
        Boolean(entry.trained) ||
        (entry.muscleGainMode === 'manual' && (entry.manualGainGrams ?? 0) > 0) ||
        Boolean(state.accrueOnRestDays && state.dailyMuscleGainGrams)
      ) {
        dates.add(d);
      }
    }
    if (activeBioDailyMap) {
      for (const [d, bio] of Object.entries(activeBioDailyMap)) {
        if (
          d < todayKey &&
          (bio.dailyMuscleChangeGrams !== 0 ||
            (bio.trainedMusclesFromHevy?.length ?? 0) > 0)
        ) {
          dates.add(d);
        }
      }
    }
    return Array.from(dates).sort();
  }, [
    state.logs,
    todayKey,
    state.accrueOnRestDays,
    state.dailyMuscleGainGrams,
    activeBioDailyMap,
  ]);

  const todayStats = useMemo(
    () =>
      computeStatsUpToDate(
        state.logs,
        todayKey,
        state.dailyMuscleGainGrams,
        state.accrueOnRestDays,
        allocationConfig,
        activeBioDailyMap,
      ),
    [
      state.logs,
      todayKey,
      state.dailyMuscleGainGrams,
      state.accrueOnRestDays,
      allocationConfig,
      activeBioDailyMap,
    ],
  );

  const pastStats = useMemo(
    () =>
      computeStatsUpToDate(
        state.logs,
        pastDate,
        state.dailyMuscleGainGrams,
        state.accrueOnRestDays,
        allocationConfig,
        activeBioDailyMap,
      ),
    [
      state.logs,
      pastDate,
      state.dailyMuscleGainGrams,
      state.accrueOnRestDays,
      allocationConfig,
      activeBioDailyMap,
    ],
  );

  const todayEntry = state.logs[todayKey];
  const loggedDaysCount = useMemo(() => {
    const keys = new Set(Object.keys(state.logs));
    if (activeBioDailyMap) {
      for (const d of Object.keys(activeBioDailyMap)) {
        keys.add(d);
      }
    }
    return keys.size;
  }, [state.logs, activeBioDailyMap]);
  const todayTrained = Boolean(
    todayEntry && (todayEntry.trained || todayEntry.muscles.length > 0),
  );
  const latestBodyWeightKg = useMemo(
    () => getLatestDailyWeight(state.dailyLogs ?? [], state.profile.weightKg),
    [state.dailyLogs, state.profile.weightKg],
  );

  function commitState(updater: (prev: DiaryState) => DiaryState) {
    const nextState = updater(stateRef.current);
    stateRef.current = nextState;
    setState(nextState);
    enqueuePersist(nextState);
  }

  function handleUpdateMuscleGrowthSettings(patch: Partial<MuscleGrowthSettings>) {
    commitState((prev) => {
      const merged: MuscleGrowthSettings = {
        ...(prev.muscleGrowthSettings ?? {}),
        ...patch,
      };
      if ('baseMuscleMassKg' in patch && patch.baseMuscleMassKg === undefined) {
        delete merged.baseMuscleMassKg;
      }
      const cleaned = sanitizeMuscleGrowthSettings(merged);
      const nextState: DiaryState = {
        ...prev,
        ...(cleaned ? { muscleGrowthSettings: cleaned } : {}),
      };
      if (!cleaned) {
        delete nextState.muscleGrowthSettings;
      }
      return nextState;
    });
  }

  function handleThemeChange(accent: ThemeAccent) {
    commitState((prev) => ({ ...prev, themeAccent: accent }));
  }

  function handleProfileChange(profile: UserProfile) {
    const nextState: DiaryState = { ...stateRef.current, profile };
    stateRef.current = nextState;
    setState(nextState);

    if (profileSaveTimerRef.current !== null) {
      window.clearTimeout(profileSaveTimerRef.current);
    }
    profileSaveTimerRef.current = window.setTimeout(() => {
      enqueuePersist(stateRef.current);
    }, 300);
  }

  function handleTodaySleepChange(hours: number) {
    const cleanHours = clampSleepHours(hours);
    commitState((prev) => {
      const existing = prev.logs[todayKey] ?? {
        date: todayKey,
        sleepHours: DEFAULT_SLEEP_HOURS,
        muscles: [],
      };
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [todayKey]: {
            ...existing,
            sleepHours: cleanHours,
          },
        },
      };
    });
  }

  function handleTodayHuaweiScoreChange(rawScore: number | undefined) {
    const cleanScore = clampHuaweiSleepScore(rawScore);
    commitState((prev) => {
      const existing = prev.logs[todayKey] ?? {
        date: todayKey,
        sleepHours: DEFAULT_SLEEP_HOURS,
        muscles: [],
      };
      const nextEntry: DayLog = {
        ...existing,
        recoveryMode: 'auto',
      };
      if (cleanScore !== undefined) {
        nextEntry.huaweiSleepScore = cleanScore;
      } else {
        delete nextEntry.huaweiSleepScore;
      }
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [todayKey]: nextEntry,
        },
      };
    });
  }

  function handleTodayRecoveryModeChange(
    mode: RecoveryMode,
    manualPercent?: number,
  ) {
    commitState((prev) => {
      const existing = prev.logs[todayKey] ?? {
        date: todayKey,
        sleepHours: DEFAULT_SLEEP_HOURS,
        muscles: [],
      };
      const cleanManual = clampManualRecoveryPercent(manualPercent);
      const nextEntry: DayLog = {
        ...existing,
        recoveryMode: mode,
      };
      if (mode === 'manual' && cleanManual !== undefined) {
        nextEntry.manualRecoveryPercent = cleanManual;
      }
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [todayKey]: nextEntry,
        },
      };
    });
  }

  function handleDailyBaseGainChange(rawGrams: number | undefined) {
    const cleanGrams = clampDailyMuscleGainGrams(rawGrams);
    commitState((prev) => {
      const nextState: DiaryState = { ...prev };
      if (cleanGrams !== undefined) {
        nextState.dailyMuscleGainGrams = cleanGrams;
      } else {
        delete nextState.dailyMuscleGainGrams;
      }

      const existing = prev.logs[todayKey];
      if (existing) {
        const updatedToday: DayLog = {
          ...existing,
          muscleGainMode: 'auto',
        };
        delete updatedToday.baseDailyGainGrams;
        nextState.logs = {
          ...prev.logs,
          [todayKey]: updatedToday,
        };
      }
      return nextState;
    });
  }

  function handleTodayMuscleGainModeChange(
    mode: MuscleGainMode,
    manualGrams?: number,
  ) {
    commitState((prev) => {
      const existing = prev.logs[todayKey] ?? {
        date: todayKey,
        sleepHours: DEFAULT_SLEEP_HOURS,
        muscles: [],
      };
      const cleanManual = clampManualDayGainGrams(manualGrams);
      const nextEntry: DayLog = {
        ...existing,
        muscleGainMode: mode,
      };
      delete nextEntry.manualMuscleGrams;
      if (mode === 'manual') {
        nextEntry.manualGainGrams = cleanManual ?? 0;
      }
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [todayKey]: nextEntry,
        },
      };
    });
  }

  function handleAllocationChange(next: MuscleAllocationConfig) {
    const cleanPercents = sanitizeMusclePercentMap(next.percents);
    commitState((prev) => {
      const nextState: DiaryState = {
        ...prev,
      };
      if (next.mode === 'custom_percent') {
        nextState.muscleAllocationMode = 'custom_percent';
      } else {
        delete nextState.muscleAllocationMode;
      }
      if (next.scope) {
        nextState.muscleAllocationScope = next.scope;
      } else {
        delete nextState.muscleAllocationScope;
      }
      if (cleanPercents) {
        nextState.muscleAllocations = cleanPercents;
      } else {
        delete nextState.muscleAllocations;
      }
      return nextState;
    });
  }

  function handleTodayPerMuscleManualChange(nextMap: Partial<Record<MuscleId, number>>) {
    const sanitized = sanitizeManualMuscleGramsMap(nextMap) ?? {};
    const total = roundGrams(
      MUSCLE_GROUPS.reduce((sum, m) => sum + (sanitized[m.id] ?? 0), 0),
    );
    const activeMuscles = MUSCLE_GROUPS.filter((m) => (sanitized[m.id] ?? 0) > 0).map(
      (m) => m.id,
    );

    commitState((prev) => {
      const existing = prev.logs[todayKey] ?? {
        date: todayKey,
        sleepHours: DEFAULT_SLEEP_HOURS,
        muscles: [],
      };
      const nextEntry: DayLog = {
        ...existing,
        muscleGainMode: 'manual',
        manualGainGrams: total,
        manualMuscleGrams: sanitized,
        trained: total > 0,
        muscles: activeMuscles,
      };
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [todayKey]: nextEntry,
        },
      };
    });
  }

  function handleClearTodayPerMuscleManual() {
    commitState((prev) => {
      const existing = prev.logs[todayKey];
      if (!existing) return prev;
      const nextEntry: DayLog = {
        ...existing,
        muscleGainMode: 'auto',
      };
      delete nextEntry.manualMuscleGrams;
      delete nextEntry.manualGainGrams;
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [todayKey]: nextEntry,
        },
      };
    });
  }

  function handleApplyHuaweiImport(entries: HuaweiSleepImportEntry[]) {
    commitState((prev) => {
      const nextLogs = { ...prev.logs };
      for (const item of entries) {
        const existing = nextLogs[item.date] ?? {
          date: item.date,
          sleepHours: DEFAULT_SLEEP_HOURS,
          muscles: [],
        };
        nextLogs[item.date] = {
          ...existing,
          recoveryMode: 'auto',
          ...(item.sleepHours !== undefined ? { sleepHours: item.sleepHours } : {}),
          ...(item.huaweiSleepScore !== undefined
            ? { huaweiSleepScore: item.huaweiSleepScore }
            : {}),
        };
      }
      return {
        ...prev,
        logs: nextLogs,
      };
    });
  }

  function handleToggleTodayMuscle(muscleId: MuscleId) {
    commitState((prev) => {
      const existing = prev.logs[todayKey] ?? {
        date: todayKey,
        sleepHours: DEFAULT_SLEEP_HOURS,
        muscles: [],
      };
      const hasMuscle = existing.muscles.includes(muscleId);
      const nextMuscles = hasMuscle
        ? existing.muscles.filter((id) => id !== muscleId)
        : [...existing.muscles, muscleId];
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [todayKey]: {
            ...existing,
            trained: nextMuscles.length > 0,
            muscles: nextMuscles,
          },
        },
      };
    });
  }

  function handleToggleTodayTrained() {
    commitState((prev) => {
      const existing = prev.logs[todayKey] ?? {
        date: todayKey,
        sleepHours: DEFAULT_SLEEP_HOURS,
        muscles: [],
      };
      const currentlyTrained = Boolean(existing.trained || existing.muscles.length > 0);
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [todayKey]: {
            ...existing,
            trained: !currentlyTrained,
            ...(currentlyTrained ? { muscles: [] } : {}),
          },
        },
      };
    });
  }

  function handleToggleDateTrained(dateKey: string) {
    commitState((prev) => {
      const existing = prev.logs[dateKey];
      if (!existing) return prev;
      const currentlyTrained = Boolean(existing.trained || existing.muscles.length > 0);
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [dateKey]: {
            ...existing,
            trained: !currentlyTrained,
            ...(currentlyTrained ? { muscles: [] } : {}),
          },
        },
      };
    });
  }

  function handleAutoAccrueDailyChange(next: boolean) {
    commitState((prev) => {
      const baseState: DiaryState = {
        ...prev,
        ...(next ? { autoAccrueDaily: true } : {}),
      };
      if (!next) {
        delete baseState.autoAccrueDaily;
        return baseState;
      }
      return applyAutoDailyRollover(baseState, todayKey).state;
    });
  }

  function handleAccrueOnRestDaysChange(next: boolean) {
    commitState((prev) => {
      const nextState: DiaryState = { ...prev };
      if (next) {
        nextState.accrueOnRestDays = true;
      } else {
        delete nextState.accrueOnRestDays;
      }
      return nextState;
    });
  }

  function handleSimulateNextDay() {
    commitState((prev) => {
      const sorted = Object.keys(prev.logs).sort();
      const baseDate = sorted.length > 0 ? sorted[sorted.length - 1] : shiftDateKey(todayKey, -1);
      const nextDate = shiftDateKey(baseDate, 1);
      return {
        ...prev,
        logs: {
          ...prev.logs,
          [nextDate]: {
            date: nextDate,
            sleepHours: DEFAULT_SLEEP_HOURS,
            trained: false,
            muscles: [],
          },
        },
      };
    });
  }

  function handleApplyBulkBackfill(mergedLogs: Record<string, DayLog>) {
    commitState((prev) => ({
      ...prev,
      logs: mergedLogs,
    }));
    const latest = getLatestPastLoggedDate(mergedLogs, todayKey);
    if (latest) {
      setPastDate(latest);
    }
  }

  function handleUpdateGoal(slotIndex: 1 | 2 | 3, nextGoal: FitnessGoal) {
    commitState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.slotIndex === slotIndex ? nextGoal : g)),
    }));
  }

  function handleSaveDayLog(log: DayLog, fillEmptyToToday: boolean = false) {
    const cleanedMeasurements = sanitizeBodyMeasurements(log);
    const cleanScore = clampHuaweiSleepScore(log.huaweiSleepScore);
    const cleanManualPct = clampManualRecoveryPercent(log.manualRecoveryPercent);
    const cleanBaseGrams = clampDailyMuscleGainGrams(log.baseDailyGainGrams);
    const cleanManualGrams = clampManualDayGainGrams(log.manualGainGrams);
    const cleanManualMuscleGrams = sanitizeManualMuscleGramsMap(log.manualMuscleGrams);

    commitState((prev) => {
      const nextLogs: Record<string, DayLog> = {
        ...prev.logs,
        [log.date]: {
          date: log.date,
          sleepHours: clampSleepHours(log.sleepHours),
          ...(cleanScore !== undefined ? { huaweiSleepScore: cleanScore } : {}),
          ...(log.recoveryMode !== undefined ? { recoveryMode: log.recoveryMode } : {}),
          ...(cleanManualPct !== undefined
            ? { manualRecoveryPercent: cleanManualPct }
            : {}),
          ...(log.muscleGainMode !== undefined ? { muscleGainMode: log.muscleGainMode } : {}),
          ...(cleanBaseGrams !== undefined ? { baseDailyGainGrams: cleanBaseGrams } : {}),
          ...(cleanManualGrams !== undefined ? { manualGainGrams: cleanManualGrams } : {}),
          ...(cleanManualMuscleGrams !== undefined
            ? { manualMuscleGrams: cleanManualMuscleGrams }
            : {}),
          trained: Boolean(log.trained || log.muscles.length > 0),
          muscles: Array.from(new Set(log.muscles)),
          ...cleanedMeasurements,
        },
      };

      if (fillEmptyToToday && log.date < todayKey) {
        const cleanMuscles = Array.from(new Set(log.muscles));
        const cleanSleep = clampSleepHours(log.sleepHours);
        let cursor = shiftDateKey(log.date, 1);
        let guard = 0;
        while (cursor <= todayKey && guard < 3660) {
          guard += 1;
          if (!nextLogs[cursor]) {
            nextLogs[cursor] = {
              date: cursor,
              sleepHours: cleanSleep,
              ...(log.muscleGainMode !== undefined ? { muscleGainMode: log.muscleGainMode } : {}),
              ...(cleanBaseGrams !== undefined ? { baseDailyGainGrams: cleanBaseGrams } : {}),
              ...(cleanManualGrams !== undefined ? { manualGainGrams: cleanManualGrams } : {}),
              trained: Boolean(log.trained || cleanMuscles.length > 0 || (cleanManualGrams ?? 0) > 0),
              muscles: cleanMuscles,
            };
          }
          cursor = shiftDateKey(cursor, 1);
        }
      }

      return {
        ...prev,
        profile:
          log.date === todayKey && cleanedMeasurements.weightKg !== undefined
            ? { ...prev.profile, weightKg: cleanedMeasurements.weightKg }
            : prev.profile,
        logs: nextLogs,
      };
    });

    if (log.date < todayKey && log.muscles.length > 0) {
      setPastDate(log.date);
    }
  }

  function handleDeleteDayLog(dateKey: string) {
    commitState((prev) => {
      const nextLogs = { ...prev.logs };
      delete nextLogs[dateKey];
      return { ...prev, logs: nextLogs };
    });
  }

  function handleLoadSampleWeek() {
    const sampleLogs = createSampleDiaryLogs(todayKey);
    commitState((prev) => ({
      ...prev,
      logs: {
        ...sampleLogs,
        ...prev.logs,
      },
      goals: prev.goals.some((g) => g.enabled)
        ? prev.goals
        : createSampleGoals(todayKey),
    }));
    const latest = getLatestPastLoggedDate(sampleLogs, todayKey);
    if (latest) setPastDate(latest);
  }

  async function handleSaveHevyWorkouts(nextWorkouts: HevyWorkout[]) {
    const prevState = stateRef.current;
    const nextState: DiaryState = {
      ...prevState,
      ...(nextWorkouts.length > 0 ? { hevyWorkouts: nextWorkouts } : {}),
    };
    if (nextWorkouts.length === 0) {
      delete nextState.hevyWorkouts;
    }

    stateRef.current = nextState;
    setState(nextState);

    const persistPromise = saveQueueRef.current.then(() =>
      persistHybrid(nextState),
    );
    saveQueueRef.current = persistPromise.catch((err) => {
      console.error('Failed to persist workouts:', err);
    });

    try {
      await persistPromise;
    } catch (err) {
      stateRef.current = prevState;
      setState(prevState);
      throw err;
    }
  }

  async function persistFullStateWithRollback(nextState: DiaryState) {
    const prevState = stateRef.current;
    stateRef.current = nextState;
    setState(nextState);

    const persistPromise = saveQueueRef.current.then(() =>
      persistHybrid(nextState),
    );
    saveQueueRef.current = persistPromise.catch((err) => {
      console.error('Failed to persist diary state:', err);
    });

    try {
      await persistPromise;
    } catch (err) {
      stateRef.current = prevState;
      setState(prevState);
      throw err;
    }
  }

  async function handleSaveDailyBiometricLog(entry: DailyBiometricLog) {
    const prevState = stateRef.current;
    const nextDailyLogs = upsertDailyBiometricLog(
      prevState.dailyLogs ?? [],
      entry,
    );
    const nextState: DiaryState = {
      ...prevState,
      dailyLogs: nextDailyLogs,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleToggleTodayEmergencyReset(explicitNext?: boolean) {
    const prevState = stateRef.current;
    const existingToday = (prevState.dailyLogs ?? []).find(
      (d) => d.date === todayKey,
    );
    const nextActive =
      typeof explicitNext === 'boolean'
        ? explicitNext
        : !Boolean(existingToday?.emergencyResetActive);

    const nextEntry: DailyBiometricLog = existingToday
      ? {
          ...existingToday,
          emergencyResetActive: nextActive,
        }
      : {
          date: todayKey,
          completedHabits: [],
          emergencyResetActive: nextActive,
        };

    await handleSaveDailyBiometricLog(nextEntry);
  }

  async function handleDeleteDailyBiometricLog(dateKey: string) {
    const prevState = stateRef.current;
    const nextDailyLogs = deleteDailyBiometricLog(
      prevState.dailyLogs ?? [],
      dateKey,
    );
    const nextState: DiaryState = {
      ...prevState,
      ...(nextDailyLogs.length > 0 ? { dailyLogs: nextDailyLogs } : {}),
    };
    if (nextDailyLogs.length === 0) {
      delete nextState.dailyLogs;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveBiaMeasurement(draft: BiaMeasurementDraftInput) {
    const prevState = stateRef.current;
    const existingDaily = (prevState.dailyLogs ?? []).find(
      (d) => d.date === draft.date,
    );
    const updatedDaily = applyBiaDraftToDailyLog(existingDaily, draft);
    const nextDailyLogs = upsertDailyBiometricLog(
      prevState.dailyLogs ?? [],
      updatedDaily,
    );

    // If this date also had legacy BIA values in state.logs, clean them so dailyLogs is the single clean source of truth
    const existingLegacy = prevState.logs[draft.date];
    const nextLogs = existingLegacy
      ? {
          ...prevState.logs,
          [draft.date]: clearBiaFieldsFromLegacyLog(existingLegacy),
        }
      : prevState.logs;

    const nextState: DiaryState = {
      ...prevState,
      dailyLogs: nextDailyLogs,
      logs: nextLogs,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleDeleteBiaMeasurement(dateKey: string) {
    const prevState = stateRef.current;
    const nextDailyLogs = (prevState.dailyLogs ?? []).map((entry) =>
      entry.date === dateKey ? clearBiaFieldsFromDailyLog(entry) : entry,
    );
    const existingLegacy = prevState.logs[dateKey];
    const nextLogs = existingLegacy
      ? {
          ...prevState.logs,
          [dateKey]: clearBiaFieldsFromLegacyLog(existingLegacy),
        }
      : prevState.logs;

    const nextState: DiaryState = {
      ...prevState,
      dailyLogs: nextDailyLogs,
      logs: nextLogs,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveDatePrepPlan(plan: MaleHealthDatePrepPlan) {
    const prevState = stateRef.current;
    const cleaned = sanitizeMaleHealthDatePrepPlan(plan);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { datePrepPlan: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.datePrepPlan;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdateHabitItems(nextHabits: string[]) {
    const prevState = stateRef.current;
    const cleaned = sanitizeHabitItemsArray(nextHabits) ?? [];
    const nextState: DiaryState = {
      ...prevState,
      habitItems: cleaned,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdateDailyStepsGoal(nextGoal: number) {
    const prevState = stateRef.current;
    const cleaned = sanitizeDailyStepsGoal(nextGoal) ?? DEFAULT_DAILY_STEPS_GOAL;
    const nextState: DiaryState = {
      ...prevState,
      dailyStepsGoal: cleaned,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdateTrainingGoal(nextGoal: TrainingGoalPhase) {
    const prevState = stateRef.current;
    const cleaned = sanitizeTrainingGoal(nextGoal) ?? DEFAULT_TRAINING_GOAL;
    const existingGeminiKey =
      prevState.userSettings?.geminiApiKey ?? prevState.geminiApiKey;
    const nextState: DiaryState = {
      ...prevState,
      userSettings: {
        ...(prevState.userSettings ?? { goal: DEFAULT_TRAINING_GOAL }),
        ...(existingGeminiKey ? { geminiApiKey: existingGeminiKey } : {}),
        goal: cleaned,
      },
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdateSubPriorities(
    nextSubPriorities: CoachSubPriority[],
  ) {
    const prevState = stateRef.current;
    const cleaned = sanitizeSubPriorities(nextSubPriorities);
    const prevSettings = prevState.userSettings ?? { goal: DEFAULT_TRAINING_GOAL };
    const existingGeminiKey = prevSettings.geminiApiKey ?? prevState.geminiApiKey;
    const existingExternalGeminiUrl =
      prevSettings.externalGeminiFitnessUrl ?? prevState.externalGeminiFitnessUrl;
    const nextSettings = {
      ...prevSettings,
      goal: prevSettings.goal ?? DEFAULT_TRAINING_GOAL,
      ...(prevSettings.intervalsApiKey
        ? { intervalsApiKey: prevSettings.intervalsApiKey }
        : {}),
      ...(existingGeminiKey ? { geminiApiKey: existingGeminiKey } : {}),
      ...(existingExternalGeminiUrl
        ? { externalGeminiFitnessUrl: existingExternalGeminiUrl }
        : {}),
      ...(prevSettings.targetWeight !== undefined
        ? { targetWeight: prevSettings.targetWeight }
        : {}),
    };
    if (cleaned && cleaned.length > 0) {
      nextSettings.subPriorities = cleaned;
    } else {
      delete nextSettings.subPriorities;
    }
    const nextState: DiaryState = {
      ...prevState,
      userSettings: nextSettings,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdateIntervalsApiKey(nextKey: string) {
    const prevState = stateRef.current;
    const cleanedKey = nextKey.trim().slice(0, 200);
    const prevSettings = prevState.userSettings ?? { goal: DEFAULT_TRAINING_GOAL };
    const existingGeminiKey = prevSettings.geminiApiKey ?? prevState.geminiApiKey;
    const existingExternalGeminiUrl =
      prevSettings.externalGeminiFitnessUrl ?? prevState.externalGeminiFitnessUrl;
    const nextSettings = {
      ...prevSettings,
      goal: prevSettings.goal ?? DEFAULT_TRAINING_GOAL,
      ...(existingGeminiKey ? { geminiApiKey: existingGeminiKey } : {}),
      ...(existingExternalGeminiUrl
        ? { externalGeminiFitnessUrl: existingExternalGeminiUrl }
        : {}),
    };
    if (cleanedKey) {
      nextSettings.intervalsApiKey = cleanedKey;
    } else {
      delete nextSettings.intervalsApiKey;
    }
    const nextState: DiaryState = {
      ...prevState,
      userSettings: nextSettings,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdateTargetWeight(nextWeight: number | undefined) {
    const prevState = stateRef.current;
    const cleaned = sanitizeTargetWeight(nextWeight);
    const prevSettings = prevState.userSettings ?? { goal: DEFAULT_TRAINING_GOAL };
    const existingGeminiKey = prevSettings.geminiApiKey ?? prevState.geminiApiKey;
    const existingExternalGeminiUrl =
      prevSettings.externalGeminiFitnessUrl ?? prevState.externalGeminiFitnessUrl;
    const nextSettings = {
      ...prevSettings,
      goal: prevSettings.goal ?? DEFAULT_TRAINING_GOAL,
      ...(existingGeminiKey ? { geminiApiKey: existingGeminiKey } : {}),
      ...(existingExternalGeminiUrl
        ? { externalGeminiFitnessUrl: existingExternalGeminiUrl }
        : {}),
    };
    if (cleaned !== undefined) {
      nextSettings.targetWeight = cleaned;
    } else {
      delete nextSettings.targetWeight;
    }
    const nextState: DiaryState = {
      ...prevState,
      userSettings: nextSettings,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdateNutritionSettings(patch: {
    nutritionGoal?: NutritionGoal;
    targetProteinPerKg?: number;
  }) {
    const prevState = stateRef.current;
    const prevSettings = prevState.userSettings ?? { goal: DEFAULT_TRAINING_GOAL };
    const nextSettings = {
      ...prevSettings,
      goal: prevSettings.goal ?? DEFAULT_TRAINING_GOAL,
    };
    if (patch.nutritionGoal !== undefined) {
      const cleanGoal = sanitizeNutritionGoal(patch.nutritionGoal);
      if (cleanGoal) {
        nextSettings.nutritionGoal = cleanGoal;
      }
    }
    if (patch.targetProteinPerKg !== undefined) {
      const cleanProt = sanitizeTargetProteinPerKg(patch.targetProteinPerKg);
      if (cleanProt !== undefined) {
        nextSettings.targetProteinPerKg = cleanProt;
      }
    }
    const nextState: DiaryState = {
      ...prevState,
      userSettings: nextSettings,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveGeminiApiKey(nextKey: string) {
    const prevState = stateRef.current;
    const cleanedKey = sanitizeGeminiApiKey(nextKey);
    const prevSettings = prevState.userSettings ?? { goal: DEFAULT_TRAINING_GOAL };
    const nextUserSettings = {
      ...prevSettings,
      goal: prevSettings.goal ?? DEFAULT_TRAINING_GOAL,
    };
    if (cleanedKey) {
      nextUserSettings.geminiApiKey = cleanedKey;
    } else {
      delete nextUserSettings.geminiApiKey;
    }
    const nextState: DiaryState = {
      ...prevState,
      userSettings: nextUserSettings,
    };
    // Keep canonical storage in userSettings.geminiApiKey; legacy root key stays readable as fallback.
    delete nextState.geminiApiKey;
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveExternalGeminiFitnessUrl(nextUrl: string) {
    const prevState = stateRef.current;
    const cleanedUrl = sanitizeExternalGeminiUrl(nextUrl);
    const prevSettings = prevState.userSettings ?? { goal: DEFAULT_TRAINING_GOAL };
    const nextUserSettings = {
      ...prevSettings,
      goal: prevSettings.goal ?? DEFAULT_TRAINING_GOAL,
    };
    if (cleanedUrl) {
      nextUserSettings.externalGeminiFitnessUrl = cleanedUrl;
    } else {
      delete nextUserSettings.externalGeminiFitnessUrl;
    }

    const nextState: DiaryState = {
      ...prevState,
      userSettings: nextUserSettings,
      ...(cleanedUrl ? { externalGeminiFitnessUrl: cleanedUrl } : {}),
    };
    if (!cleanedUrl) {
      delete nextState.externalGeminiFitnessUrl;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveDatingProfile(profile: DatingProfile) {
    const prevState = stateRef.current;
    const existingList = prevState.datingProfiles ?? [];
    const existsIndex = existingList.findIndex((p) => p.id === profile.id);
    const merged =
      existsIndex >= 0
        ? existingList.map((p) => (p.id === profile.id ? profile : p))
        : [profile, ...existingList];
    const cleaned = sanitizeDatingProfiles(merged);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { datingProfiles: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.datingProfiles;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleDeleteDatingProfile(profileId: string) {
    const prevState = stateRef.current;
    const remaining = (prevState.datingProfiles ?? []).filter(
      (p) => p.id !== profileId,
    );
    const cleaned = sanitizeDatingProfiles(remaining);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { datingProfiles: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.datingProfiles;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveDecisionLog(entry: DecisionLogEntry) {
    const prevState = stateRef.current;
    const existingList = prevState.decisionLogs ?? [];
    const existsIndex = existingList.findIndex((d) => d.id === entry.id);
    const merged =
      existsIndex >= 0
        ? existingList.map((d) => (d.id === entry.id ? entry : d))
        : [entry, ...existingList];
    const cleaned = sanitizeDecisionLogs(merged);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { decisionLogs: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.decisionLogs;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveIllnessEpisode(episode: IllnessEpisode) {
    const prevState = stateRef.current;
    const existingList = prevState.illnessEpisodes ?? [];
    const existsIndex = existingList.findIndex((ep) => ep.id === episode.id);
    const merged =
      existsIndex >= 0
        ? existingList.map((ep) => (ep.id === episode.id ? episode : ep))
        : [episode, ...existingList];
    const cleaned = sanitizeIllnessEpisodes(merged);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { illnessEpisodes: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.illnessEpisodes;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdateIllnessEpisodes(nextEpisodes: IllnessEpisode[]) {
    const prevState = stateRef.current;
    const cleaned = sanitizeIllnessEpisodes(nextEpisodes);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { illnessEpisodes: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.illnessEpisodes;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleUpdatePainInjuries(nextEntries: PainInjuryEntry[]) {
    const prevState = stateRef.current;
    const cleaned = sanitizePainInjuries(nextEntries);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { painInjuries: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.painInjuries;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleDeleteDecisionLog(decisionId: string) {
    const prevState = stateRef.current;
    const remaining = (prevState.decisionLogs ?? []).filter(
      (d) => d.id !== decisionId,
    );
    const cleaned = sanitizeDecisionLogs(remaining);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { decisionLogs: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.decisionLogs;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSavePersonalCodex(nextRules: DiaryState['personalCodex']) {
    const prevState = stateRef.current;
    const cleaned = sanitizePersonalCodex(nextRules ?? []);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { personalCodex: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.personalCodex;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveLocalBrainRules(nextRules: DiaryState['localBrainRules']) {
    const prevState = stateRef.current;
    const cleaned = sanitizeLocalBrainRules(nextRules ?? []);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { localBrainRules: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.localBrainRules;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveBrainTelemetry(nextTelemetry: DiaryState['brainTelemetry']) {
    const prevState = stateRef.current;
    const cleaned = sanitizeBrainTelemetry(nextTelemetry);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { brainTelemetry: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.brainTelemetry;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveMediaGallery(nextGallery: DiaryState['mediaGallery']) {
    const prevState = stateRef.current;
    const cleaned = sanitizeMediaGallery(nextGallery ?? []);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { mediaGallery: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.mediaGallery;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveWebAutoLearnSettings(
    nextSettings: DiaryState['webAutoLearnSettings'],
  ) {
    const prevState = stateRef.current;
    const cleaned = sanitizeWebAutoLearnSettings(nextSettings);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { webAutoLearnSettings: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.webAutoLearnSettings;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveBrainRetentionSettings(
    nextSettings: DiaryState['brainRetentionSettings'],
  ) {
    const prevState = stateRef.current;
    const cleaned = sanitizeBrainRetentionSettings(nextSettings);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { brainRetentionSettings: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.brainRetentionSettings;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveAiToneMode(nextTone: AiToneMode) {
    const prevState = stateRef.current;
    const cleaned = sanitizeAiToneMode(nextTone) ?? 'human';
    const nextState: DiaryState = {
      ...prevState,
      aiToneMode: cleaned,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveAutopilotEnabled(enabled: boolean) {
    const prevState = stateRef.current;
    const nextState: DiaryState = {
      ...prevState,
      autopilotEnabled: Boolean(enabled),
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveResourceControlSettings(nextSettings: ResourceControlSettings) {
    const prevState = stateRef.current;
    const cleaned = sanitizeResourceControlSettings(nextSettings);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { resourceControlSettings: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.resourceControlSettings;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveSiteLimitsConfig(nextLimits: SiteLimitsConfig) {
    const prevState = stateRef.current;
    const cleaned = sanitizeSiteLimitsConfig(nextLimits);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { siteLimitsConfig: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.siteLimitsConfig;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveAiModelSelection(nextSelection: AiModelSelection) {
    const prevState = stateRef.current;
    const cleaned = sanitizeAiModelSelection(nextSelection);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { aiModelSelection: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.aiModelSelection;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveApiQuotaState(nextQuota: ApiQuotaState) {
    const prevState = stateRef.current;
    const cleaned = sanitizeApiQuotaState(nextQuota);
    if (cleaned) {
      saveLocalApiQuotaState(cleaned);
    }
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { apiQuotaState: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.apiQuotaState;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveIntradayHealthCheckins(
    nextCheckins: IntradayHealthCheckin[],
  ) {
    const prevState = stateRef.current;
    const cleaned = sanitizeIntradayHealthCheckins(nextCheckins) ?? [];
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned.length > 0 ? { intradayHealthCheckins: cleaned } : {}),
    };
    if (cleaned.length === 0) {
      delete nextState.intradayHealthCheckins;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveDetailedGoalsProfile(
    nextProfile: DetailedGoalsAndRoutineProfile,
    options?: { syncBrainRules?: boolean },
  ) {
    const prevState = stateRef.current;
    const cleaned = sanitizeDetailedGoalsProfile(nextProfile);
    if (!cleaned) return;
    const syncedPatch = syncLegacyFieldsFromDetailedProfile(prevState, cleaned);
    const nextBrainRules = options?.syncBrainRules
      ? extractRoutineBrainRules(cleaned, prevState.localBrainRules ?? [])
      : prevState.localBrainRules;
    const nextState: DiaryState = {
      ...prevState,
      ...syncedPatch,
      ...(nextBrainRules && nextBrainRules.length > 0
        ? { localBrainRules: nextBrainRules }
        : {}),
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveDailyExecution(nextExecution: DailyExecutionState) {
    const prevState = stateRef.current;
    const cleaned = sanitizeDailyExecutionState(nextExecution);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { dailyExecution: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.dailyExecution;
    }
    await persistFullStateWithRollback(nextState);
  }

  useEffect(() => {
    resourceGuard.syncSettingsFromState(state.resourceControlSettings);
  }, [state.resourceControlSettings]);

  useEffect(() => {
    resourceGuard.syncSiteLimitsFromState(state.siteLimitsConfig);
  }, [state.siteLimitsConfig]);

  useEffect(() => {
    resourceGuard.setMemoryEstimatorCallback(() => {
      try {
        return JSON.stringify(stateRef.current).length;
      } catch {
        return 0;
      }
    });
    resourceGuard.setPersistenceCallback((nextSettings) => {
      void handleSaveResourceControlSettings(nextSettings);
    });
    resourceGuard.setSiteLimitsPersistenceCallback((nextLimits) => {
      void handleSaveSiteLimitsConfig(nextLimits);
    });
    return () => {
      resourceGuard.setMemoryEstimatorCallback(null);
      resourceGuard.setPersistenceCallback(null);
      resourceGuard.setSiteLimitsPersistenceCallback(null);
    };
  }, []);

  async function handleSaveCoachProtocol(protocol: SavedCoachProtocol) {
    const prevState = stateRef.current;
    const merged = [
      protocol,
      ...(prevState.savedCoachProtocols ?? []).filter((p) => p.id !== protocol.id),
    ];
    const cleaned = sanitizeSavedCoachProtocols(merged);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { savedCoachProtocols: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.savedCoachProtocols;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleDeleteCoachProtocol(protocolId: string) {
    const prevState = stateRef.current;
    const remaining = (prevState.savedCoachProtocols ?? []).filter(
      (p) => p.id !== protocolId,
    );
    const cleaned = sanitizeSavedCoachProtocols(remaining);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { savedCoachProtocols: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.savedCoachProtocols;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSavePersonalWin(win: PersonalWinEntry) {
    const prevState = stateRef.current;
    const merged = [
      win,
      ...(prevState.personalWins ?? []).filter((w) => w.id !== win.id),
    ];
    const cleaned = sanitizePersonalWins(merged);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { personalWins: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.personalWins;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleDeletePersonalWin(winId: string) {
    const prevState = stateRef.current;
    const remaining = (prevState.personalWins ?? []).filter(
      (w) => w.id !== winId,
    );
    const cleaned = sanitizePersonalWins(remaining);
    const nextState: DiaryState = {
      ...prevState,
      ...(cleaned ? { personalWins: cleaned } : {}),
    };
    if (!cleaned) {
      delete nextState.personalWins;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveSupplementCycle(config: SupplementCycleConfig) {
    const prevState = stateRef.current;
    const nextCycles: Record<string, SupplementCycleConfig> = {
      ...(prevState.supplementCycles ?? {}),
      [config.name]: config,
    };
    const nextState: DiaryState = {
      ...prevState,
      supplementCycles: nextCycles,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveAnalysisManualWeight(weightKg: number | undefined) {
    const prevState = stateRef.current;
    const nextState: DiaryState = {
      ...prevState,
      ...(weightKg !== undefined ? { analysisManualWeightKg: weightKg } : {}),
    };
    if (weightKg === undefined) {
      delete nextState.analysisManualWeightKg;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveCustomExerciseMapping(
    exerciseTitle: string,
    mapping: CustomExerciseMapping | null,
  ) {
    const cleanTitle = exerciseTitle.trim();
    if (!cleanTitle) return;
    const prevState = stateRef.current;
    const targetNorm = normalizeExerciseKey(cleanTitle);

    const nextMappings: CustomExerciseMappings = {};
    for (const [k, v] of Object.entries(prevState.customExerciseMappings ?? {})) {
      if (normalizeExerciseKey(k) !== targetNorm) {
        nextMappings[k] = v;
      }
    }

    if (mapping && mapping.primary.length > 0) {
      nextMappings[cleanTitle] = mapping;
    }

    const sanitized = sanitizeCustomExerciseMappings(nextMappings);
    const nextState: DiaryState = {
      ...prevState,
      ...(sanitized ? { customExerciseMappings: sanitized } : {}),
    };
    if (!sanitized) {
      delete nextState.customExerciseMappings;
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveSiteUiMode(nextMode: SiteUiModeConfig) {
    const cleaned = sanitizeSiteUiMode(nextMode);
    const prevState = stateRef.current;
    const nextState: DiaryState = {
      ...prevState,
      siteUiMode: cleaned,
    };
    const nextResolved = resolveFeatureToggles(cleaned);
    if (!nextResolved.aiBackgroundWebLearning) {
      resourceGuard.stopAllBackgroundNow();
    }
    await persistFullStateWithRollback(nextState);
  }

  async function handleSaveGeminiExportPrefs(nextPrefs: GeminiCustomExportConfig) {
    const cleaned = sanitizeGeminiCustomExportConfig(nextPrefs);
    if (!cleaned) return;
    const prevState = stateRef.current;
    const nextState: DiaryState = {
      ...prevState,
      geminiExportPrefs: cleaned,
    };
    await persistFullStateWithRollback(nextState);
  }

  async function handleSelectiveKnowledgeCleanup(
    targets: SelectiveCleanupTargetId[],
    webKnowledgeSnapshot: WebKnowledgeItem[],
  ) {
    const { deletedCount } = await executeSelectiveWebKnowledgeCleanup(
      webKnowledgeSnapshot,
      targets,
    );
    const {
      nextState,
      removedRulesCount,
      removedProtocolsCount,
      resetTelemetry,
      resetCursors,
      stateChanged,
    } = buildSelectiveStateCleanupPatch(stateRef.current, targets);

    if (stateChanged) {
      await persistFullStateWithRollback(nextState);
    }

    return {
      deletedWebCount: deletedCount,
      removedRulesCount,
      removedProtocolsCount,
      resetTelemetry,
      resetCursors,
    };
  }

  function handleResetAll() {
    const fresh = createInitialDiaryState();
    commitState(() => fresh);
    setPastDate(shiftDateKey(todayKey, -1));
  }

  async function handleReloadAfterRestore() {
    const { state: refreshed } = await loadDiaryStateHybrid();
    stateRef.current = refreshed;
    setState(refreshed);
    const latestPast = getLatestPastLoggedDate(refreshed.logs, todayKey);
    if (latestPast) {
      setPastDate(latestPast);
    }
  }

  function handleApplyCloudSyncedState(nextState: DiaryState) {
    stateRef.current = nextState;
    setState(nextState);
    const latestPast = getLatestPastLoggedDate(nextState.logs, todayKey);
    if (latestPast) {
      setPastDate(latestPast);
    }
  }

  if (!loaded) {
    return (
      <div
        data-testid="database-loading-screen"
        className="flex min-h-screen items-center justify-center bg-[#080B11] px-4 text-slate-100"
      >
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0F141F] p-8 text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-white/15 border-t-[#3B82F6]" />
          <p className="mt-4 text-sm text-slate-300">
            Зареждане на личната фитнес база данни…
          </p>
        </div>
      </div>
    );
  }

  const todayEmergencyResetActive = Boolean(
    (state.dailyLogs ?? []).find((d) => d.date === todayKey)
      ?.emergencyResetActive,
  );

  const activePageEnabled = isPageEnabled(activePage, featureToggles);

  return (
    <div id="top" className="flex min-h-screen flex-col bg-[#080B11] text-slate-100">
      <HeaderBar
        activeLocation={activeLocation}
        previousLocation={previousLocation}
        onNavigateLocation={(loc) => navigateToLocation(loc)}
        themeAccent={state.themeAccent}
        onThemeChange={handleThemeChange}
        cloudSyncStatus={cloudSyncStatus}
        onOpenCloudSync={() => setCloudSyncModalOpen(true)}
        onOpenLegend={() => setLegendMobileOpen(true)}
        emergencyResetActive={todayEmergencyResetActive}
        onToggleEmergencyReset={() => void handleToggleTodayEmergencyReset()}
        featureToggles={featureToggles}
        onOpenModuleControlCenter={() => setModuleControlCenterOpen(true)}
      />

      <OfflineStatusBanner />

      {loadError && (
        <div
          role="alert"
          className="border-b border-rose-500/35 bg-rose-950/30 px-4 py-2.5 text-center text-xs text-rose-300"
        >
          {loadError}
        </div>
      )}

      {hevyAutoSyncNotice && (
        <div
          role="status"
          data-testid="hevy-auto-sync-banner"
          className="border-b border-emerald-500/45 bg-emerald-950/55 px-4 py-2.5 text-xs text-emerald-100"
        >
          <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 sm:px-2">
            <span className="font-semibold text-emerald-200">
              {hevyAutoSyncNotice.message}
            </span>
            <button
              type="button"
              onClick={() => setHevyAutoSyncNotice(null)}
              aria-label="Затвори известието за Hevy синхронизация"
              className="rounded-md px-2 py-0.5 text-[11px] font-medium text-emerald-200/80 transition-colors hover:bg-emerald-500/20 hover:text-white whitespace-nowrap shrink-0"
            >
              Затвори
            </button>
          </div>
        </div>
      )}

      {brainPruneNotice && (
        <div
          role="status"
          data-testid="brain-auto-prune-banner"
          className="border-b border-sky-500/45 bg-sky-950/55 px-4 py-2.5 text-xs text-sky-100"
        >
          <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 sm:px-2">
            <span className="font-semibold text-sky-200">{brainPruneNotice}</span>
            <button
              type="button"
              onClick={() => setBrainPruneNotice(null)}
              aria-label="Затвори известието за автоматично почистване"
              className="rounded-md px-2 py-0.5 text-[11px] font-medium text-sky-200/80 transition-colors hover:bg-sky-500/20 hover:text-white whitespace-nowrap shrink-0"
            >
              Затвори
            </button>
          </div>
        </div>
      )}

      {showWeeklyBanner && (
        <WeeklyScorecardBanner
          dailyLogs={state.dailyLogs ?? []}
          hevyWorkouts={state.hevyWorkouts ?? []}
          habitItems={state.habitItems ?? DEFAULT_HABIT_ITEMS}
          profile={state.profile}
          todayKey={todayKey}
          dailyStepsGoal={state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL}
          onOpenWeeklyScorecard={() =>
            navigateToLocation({
              page: 'analysis',
              analysisSubTab: 'weekly-review',
            })
          }
          onDismiss={() => setWeeklyBannerDismissed(true)}
        />
      )}

      <div className="mx-auto flex w-full max-w-[1560px] flex-1 items-start gap-4 lg:px-4 lg:py-4">
        <FeatureLegendSidebar
          activeLocation={activeLocation}
          mobileOpen={legendMobileOpen}
          onCloseMobile={() => setLegendMobileOpen(false)}
          onOpenMobile={() => setLegendMobileOpen(true)}
          onSelectModule={handleSelectLegendModule}
          onSearchFilterStart={() => startNavigationStopwatch(true)}
          forcedActiveModuleId={activeLegendModuleId}
          uiAdaptation={uiAdaptation}
          featureToggles={featureToggles}
          onOpenModuleControlCenter={() => setModuleControlCenterOpen(true)}
        />

        <main
          ref={mainContentRef}
          className="min-w-0 flex-1 [&>section:first-child]:border-t-0"
        >
          {featureToggles.moduleAntiSpiral &&
            todayEmergencyResetActive &&
            activePage !== 'checkin' && (
              <div className="mx-auto max-w-[1280px] px-4 pt-4 sm:px-6">
                <AntiSpiralResetBanner
                  todayKey={todayKey}
                  active
                  onToggle={handleToggleTodayEmergencyReset}
                />
              </div>
            )}

          {!activePageEnabled && (
            <section
              data-testid="hidden-module-placeholder"
              className="mx-auto max-w-[780px] px-4 py-12 sm:px-6"
            >
              <div className="rounded-2xl border border-white/10 bg-[#0F141F] p-7 text-center">
                <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-500/10 text-sky-300 text-lg">
                  🎛️
                </div>
                <h2 className="mt-3 text-lg font-bold text-white">
                  Този модул е временно скрит от Контролния център
                </h2>
                <p className="mt-2 text-sm text-slate-300">
                  Всички твои фитнес, здравни и Vitals данни са 100% запазени и
                  непокътнати в базата данни. Можеш да включиш този модул отново
                  по всяко време.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigateToLocation({ page: 'checkin' })}
                    className="inline-flex h-10 items-center rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
                  >
                    Върни към Дневен запис
                  </button>
                  <button
                    type="button"
                    onClick={() => setModuleControlCenterOpen(true)}
                    className="inline-flex h-10 items-center rounded-lg border border-sky-400/35 bg-sky-500/15 px-4 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25"
                  >
                    Отвори Контролен център за модули
                  </button>
                </div>
              </div>
            </section>
          )}

          {activePageEnabled && activePage === 'overview' && (
            <div data-module-id="body-overview-3d">
              <ProfileSleepToolbar
                todayKey={todayKey}
                logs={state.logs}
                profile={state.profile}
                onProfileChange={handleProfileChange}
                sleepHours={todayStats.sleepHours}
                onSleepChange={handleTodaySleepChange}
                huaweiSleepScore={todayEntry?.huaweiSleepScore}
                onHuaweiScoreChange={handleTodayHuaweiScoreChange}
                recoveryMode={todayStats.recovery.mode}
                manualRecoveryPercent={todayEntry?.manualRecoveryPercent}
                onRecoveryModeChange={handleTodayRecoveryModeChange}
                dailyBaseGainGrams={state.dailyMuscleGainGrams}
                onDailyBaseGainChange={handleDailyBaseGainChange}
                todayGainMode={todayStats.gainMode}
                manualTodayGainGrams={todayEntry?.manualGainGrams}
                onTodayGainModeChange={handleTodayMuscleGainModeChange}
                onApplyHuaweiImport={handleApplyHuaweiImport}
                recovery={todayStats.recovery}
                gainedTodayGrams={todayStats.gainedOnDateTotal}
                totalCumulativeGrams={todayStats.totalCumulativeGrams}
                loggedDaysCount={loggedDaysCount}
                todayTrained={todayTrained}
                onToggleTodayTrained={handleToggleTodayTrained}
                autoAccrueDaily={Boolean(state.autoAccrueDaily)}
                onAutoAccrueDailyChange={handleAutoAccrueDailyChange}
                accrueOnRestDays={Boolean(state.accrueOnRestDays)}
                onAccrueOnRestDaysChange={handleAccrueOnRestDaysChange}
                allocationConfig={allocationConfig}
                onApplyBackfill={handleApplyBulkBackfill}
                onJumpToAllocation={() => navigateToPage('muscles', 'muscle-allocation')}
                muscleGrowthReport={muscleAndHealthReport}
                muscleGrowthSettings={state.muscleGrowthSettings}
                onUpdateMuscleGrowthSettings={handleUpdateMuscleGrowthSettings}
              />

              <BodyComparisonStage
                bodyView={bodyView}
                onViewChange={setBodyView}
                pastDate={pastDate}
                onPastDateChange={setPastDate}
                availablePastDates={availablePastDates}
                pastStats={pastStats}
                todayStats={todayStats}
                todayKey={todayKey}
                onToggleTodayMuscle={handleToggleTodayMuscle}
                onLoadSampleWeek={handleLoadSampleWeek}
              />
            </div>
          )}

          {activePageEnabled && activePage === 'muscles' && (
            <div data-module-id="muscles-growth">
              <MuscleGroupCards
                todayStats={todayStats}
                todayEntry={todayEntry}
                dailyBaseGainGrams={state.dailyMuscleGainGrams}
                accrueOnRestDays={Boolean(state.accrueOnRestDays)}
                allocationConfig={allocationConfig}
                onToggleMuscle={handleToggleTodayMuscle}
                onAllocationChange={handleAllocationChange}
                onTodayPerMuscleManualChange={handleTodayPerMuscleManualChange}
                onClearTodayPerMuscleManual={handleClearTodayPerMuscleManual}
                muscleGrowthReport={muscleAndHealthReport}
                muscleGrowthSettings={state.muscleGrowthSettings}
                onUpdateMuscleGrowthSettings={handleUpdateMuscleGrowthSettings}
              />

              <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
                <BiaBodyCompositionPanel
                  dailyLogs={state.dailyLogs ?? []}
                  legacyLogs={state.logs}
                  todayKey={todayKey}
                  profileWeightKg={
                    typeof state.profile.weightKg === 'number'
                      ? state.profile.weightKg
                      : undefined
                  }
                  muscleReport={muscleAndHealthReport}
                  onSaveBiaMeasurement={handleSaveBiaMeasurement}
                  onDeleteBiaMeasurement={handleDeleteBiaMeasurement}
                />
              </div>

              <MuscleGrowthChart
                logs={state.logs}
                todayKey={todayKey}
                dailyBaseGainGrams={state.dailyMuscleGainGrams}
                accrueOnRestDays={Boolean(state.accrueOnRestDays)}
                allocationConfig={allocationConfig}
                bioDailyMap={activeBioDailyMap}
                baseMuscleMassKg={muscleGrowthSettingsResolved.baseMuscleMassKg}
              />
            </div>
          )}

          {activePageEnabled && activePage === 'goals' && (
            <div data-module-id="goals-tracker">
              <div className="mx-auto max-w-[1280px] px-4 pt-6 sm:px-6">
                <DetailedGoalsInterviewPanel
                  diaryState={state}
                  dailyLogs={state.dailyLogs ?? []}
                  hevyWorkouts={state.hevyWorkouts ?? []}
                  painInjuries={state.painInjuries ?? []}
                  geminiApiKey={
                    state.userSettings?.geminiApiKey ?? state.geminiApiKey ?? ''
                  }
                  aiModelSelection={state.aiModelSelection}
                  apiQuotaState={state.apiQuotaState}
                  geminiApiEnabled={featureToggles.aiGeminiApiEngine}
                  onSaveApiQuotaState={handleSaveApiQuotaState}
                  onSaveProfile={handleSaveDetailedGoalsProfile}
                  onJumpToModule={handleJumpToLegendModuleId}
                  onHandoffToLiveCoach={
                    featureToggles.aiGeneralFitnessCoach
                      ? (promptText) => {
                          setPendingCoachPrompt({
                            mode: 'training',
                            question: promptText,
                            seq: Date.now(),
                          });
                          navigateToLocation({ page: 'live-coach' });
                        }
                      : undefined
                  }
                />
              </div>

              <GoalsSection
                state={state}
                todayKey={todayKey}
                onUpdateGoal={handleUpdateGoal}
                reportOverride={muscleAndHealthReport}
              />

              <section className="mx-auto max-w-[1280px] px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F141F] px-5 py-4">
                  <p className="text-sm text-slate-300">
                    Всички ръчни данни за тегло, сън, хранене, крачки и навици се въвеждат централизирано в <strong className="text-white">„Дневен запис“</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateToPage('checkin')}
                    className="inline-flex h-9 items-center rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                  >
                    Отвори Дневен запис
                  </button>
                </div>
              </section>

              <SleepRecoveryAdvicePanel
                logs={state.logs}
                todayKey={todayKey}
                dailyBaseGainGrams={state.dailyMuscleGainGrams}
                accrueOnRestDays={Boolean(state.accrueOnRestDays)}
                allocationConfig={allocationConfig}
                onJumpToSleep={() => navigateToPage('checkin')}
              />
            </div>
          )}

          {activePageEnabled && activePage === 'calendar' && (
            <PastDayCalendarPanel
              logs={state.logs}
              todayKey={todayKey}
              defaultDailyBaseGainGrams={state.dailyMuscleGainGrams}
              accrueOnRestDays={Boolean(state.accrueOnRestDays)}
              allocationConfig={allocationConfig}
              bioDailyMap={activeBioDailyMap}
              selectedDateOverride={calendarTargetDate}
              onSelectedDateOverrideConsumed={() => setCalendarTargetDate(null)}
              onSaveDayLog={handleSaveDayLog}
              onDeleteDayLog={handleDeleteDayLog}
              onInspectInComparison={(dateKey) => {
                setPastDate(dateKey);
                navigateToPage('overview', 'comparison');
              }}
            />
          )}

          {activePageEnabled && activePage === 'history' && (
            <>
              <div data-module-id="system-database-history">
                <DatabaseHistoryTable
                  logs={state.logs}
                  dailyBaseGainGrams={state.dailyMuscleGainGrams}
                  accrueOnRestDays={Boolean(state.accrueOnRestDays)}
                  allocationConfig={allocationConfig}
                  bioDailyMap={activeBioDailyMap}
                  onToggleTrained={handleToggleDateTrained}
                  onSelectDateForEdit={(dateKey) => {
                    setCalendarTargetDate(dateKey);
                    navigateToPage('calendar', 'calendar');
                  }}
                  onDeleteDayLog={handleDeleteDayLog}
                  onSimulateNextDay={handleSimulateNextDay}
                />
              </div>

              <div data-module-id="system-manual-backup">
                <ManualBackupBar
                  state={state}
                  onAfterRestore={handleReloadAfterRestore}
                  onLoadSampleWeek={handleLoadSampleWeek}
                  onResetAll={handleResetAll}
                  onOpenGeminiExporter={
                    featureToggles.aiGeminiExportAndBridge
                      ? () => handleJumpToLegendModuleId('gemini-file-export')
                      : undefined
                  }
                />
              </div>
            </>
          )}

          {activePageEnabled && activePage === 'hevy' && (
            <HevyWorkoutsPage
              workouts={state.hevyWorkouts ?? []}
              bodyWeightKg={latestBodyWeightKg}
              dailyLogs={state.dailyLogs ?? []}
              illnessEpisodes={state.illnessEpisodes ?? []}
              painInjuries={state.painInjuries ?? []}
              customExerciseMappings={state.customExerciseMappings}
              onSaveWorkouts={handleSaveHevyWorkouts}
              onSaveCustomExerciseMapping={handleSaveCustomExerciseMapping}
              onUpdatePainInjuries={handleUpdatePainInjuries}
              onCheckHevyDownloads={
                isLocalServerHost()
                  ? () => triggerHevyDownloadsSync(true)
                  : undefined
              }
              moduleFocusRequest={moduleFocusRequest}
            />
          )}

          {activePageEnabled && activePage === 'checkin' && (
            <DailyCheckInPage
              dailyLogs={state.dailyLogs ?? []}
              habitItems={state.habitItems ?? DEFAULT_HABIT_ITEMS}
              hevyWorkouts={state.hevyWorkouts ?? []}
              profileWeightKg={state.profile.weightKg}
              profileHeightCm={state.profile.heightCm}
              dailyStepsGoal={state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL}
              trainingGoal={activeTrainingGoal}
              intervalsApiKey={state.userSettings?.intervalsApiKey ?? ''}
              geminiApiKey={
                state.userSettings?.geminiApiKey ?? state.geminiApiKey ?? ''
              }
              externalGeminiFitnessUrl={
                state.externalGeminiFitnessUrl ??
                state.userSettings?.externalGeminiFitnessUrl ??
                ''
              }
              aiModelSelection={state.aiModelSelection}
              apiQuotaState={state.apiQuotaState}
              illnessEpisodes={state.illnessEpisodes ?? []}
              intradayHealthCheckins={state.intradayHealthCheckins ?? []}
              localBrainRules={state.localBrainRules ?? []}
              onSaveAiModelSelection={handleSaveAiModelSelection}
              onSaveApiQuotaState={handleSaveApiQuotaState}
              onSaveIntradayHealthCheckins={handleSaveIntradayHealthCheckins}
              onHandoffToLiveCoach={(promptText) => {
                setPendingCoachPrompt({
                  mode: 'recovery',
                  question: promptText,
                  seq: Date.now(),
                });
                navigateToLocation({ page: 'live-coach' });
              }}
              onSaveIntervalsApiKey={handleUpdateIntervalsApiKey}
              onSaveDailyLog={handleSaveDailyBiometricLog}
              onDeleteDailyLog={handleDeleteDailyBiometricLog}
              onUpdateHabitItems={handleUpdateHabitItems}
              onUpdateStepsGoal={handleUpdateDailyStepsGoal}
              onSaveHevyWorkouts={handleSaveHevyWorkouts}
              onCheckHevyDownloads={
                isLocalServerHost()
                  ? () => triggerHevyDownloadsSync(true)
                  : undefined
              }
              onSaveIllnessEpisode={handleSaveIllnessEpisode}
              onOpenVitalsMonitor={() => handleJumpToLegendModuleId('extended-vitals-monitor')}
              onOpenBiaPanel={() => handleJumpToLegendModuleId('bia-body-composition')}
              emergencyResetActive={todayEmergencyResetActive}
              onToggleEmergencyReset={handleToggleTodayEmergencyReset}
              detailedGoalsProfile={state.detailedGoalsProfile}
              dailyExecution={state.dailyExecution}
              painInjuries={state.painInjuries ?? []}
              onSaveDailyExecution={handleSaveDailyExecution}
              onJumpToModule={handleJumpToLegendModuleId}
              uiAdaptation={uiAdaptation}
              featureToggles={featureToggles}
            />
          )}

          {activePageEnabled && activePage === 'coach' && (
            <IntelligentCoachPage
              activeSubTab={activeLocation.coachSubTab ?? 'readiness'}
              onSelectSubTab={(subTab) =>
                navigateToLocation({ page: 'coach', coachSubTab: subTab })
              }
              hevyWorkouts={state.hevyWorkouts ?? []}
              dailyLogs={state.dailyLogs ?? []}
              habitItems={state.habitItems ?? DEFAULT_HABIT_ITEMS}
              legacyLogs={state.logs}
              profile={state.profile}
              dailyStepsGoal={state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL}
              customExerciseMappings={state.customExerciseMappings}
              trainingGoal={activeTrainingGoal}
              subPriorities={state.userSettings?.subPriorities ?? []}
              targetWeight={state.userSettings?.targetWeight}
              onChangeTrainingGoal={handleUpdateTrainingGoal}
              onChangeSubPriorities={handleUpdateSubPriorities}
              onNavigateLocation={(loc) => navigateToLocation(loc)}
              onNavigate={(page) => navigateToPage(page)}
              painInjuries={state.painInjuries ?? []}
              onUpdatePainInjuries={handleUpdatePainInjuries}
              moduleFocusRequest={moduleFocusRequest}
              uiAdaptation={uiAdaptation}
            />
          )}

          {activePageEnabled && activePage === 'analysis' && (
            <AnalysisPreparationPage
              activeSubTab={activeLocation.analysisSubTab ?? 'strength-boxing'}
              onSelectSubTab={(subTab) =>
                navigateToLocation({ page: 'analysis', analysisSubTab: subTab })
              }
              hevyWorkouts={state.hevyWorkouts ?? []}
              dailyLogs={state.dailyLogs ?? []}
              habitItems={state.habitItems ?? DEFAULT_HABIT_ITEMS}
              supplementCycles={state.supplementCycles ?? {}}
              profile={state.profile}
              dailyStepsGoal={state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL}
              trainingGoal={activeTrainingGoal}
              analysisManualWeightKg={state.analysisManualWeightKg}
              targetWeight={state.userSettings?.targetWeight}
              userSettings={state.userSettings}
              externalGeminiFitnessUrl={
                state.externalGeminiFitnessUrl ??
                state.userSettings?.externalGeminiFitnessUrl
              }
              customExerciseMappings={state.customExerciseMappings}
              personalWins={state.personalWins ?? []}
              onAddPersonalWin={handleSavePersonalWin}
              onDeletePersonalWin={handleDeletePersonalWin}
              decisionLogs={state.decisionLogs ?? []}
              onSaveDecisionLog={handleSaveDecisionLog}
              onDeleteDecisionLog={handleDeleteDecisionLog}
              personalCodex={state.personalCodex ?? []}
              onSavePersonalCodex={handleSavePersonalCodex}
              onSaveCycleConfig={handleSaveSupplementCycle}
              onUpdateHabitItems={handleUpdateHabitItems}
              onSaveManualWeight={handleSaveAnalysisManualWeight}
              onSaveTargetWeight={handleUpdateTargetWeight}
              onSaveNutritionSettings={handleUpdateNutritionSettings}
              onNavigateLocation={(loc) => navigateToLocation(loc)}
              onNavigate={(page) => navigateToPage(page)}
              illnessEpisodes={state.illnessEpisodes ?? []}
              intradayHealthCheckins={state.intradayHealthCheckins ?? []}
              painInjuries={state.painInjuries ?? []}
              legacyLogs={state.logs}
              muscleGrowthSettings={state.muscleGrowthSettings}
              onUpdateMuscleGrowthSettings={handleUpdateMuscleGrowthSettings}
              muscleAndHealthReport={muscleAndHealthReport}
              onUpdateIllnessEpisodes={handleUpdateIllnessEpisodes}
              onOpenVitalsTriage={() => handleJumpToLegendModuleId('vitals-illness-triage')}
              moduleFocusRequest={moduleFocusRequest}
              uiAdaptation={uiAdaptation}
              featureToggles={featureToggles}
            />
          )}

          {activePageEnabled && activePage === 'male-health' && (
            <MaleHealthTabPage
              dailyLogs={state.dailyLogs ?? []}
              hevyWorkouts={state.hevyWorkouts ?? []}
              customExerciseMappings={state.customExerciseMappings}
              bodyWeightKg={latestBodyWeightKg ?? null}
              dailyStepsGoal={state.dailyStepsGoal ?? DEFAULT_DAILY_STEPS_GOAL}
              datePrepPlan={state.datePrepPlan}
              datingProfiles={state.datingProfiles ?? []}
              onSaveDailyLog={handleSaveDailyBiometricLog}
              onSaveDatePrepPlan={handleSaveDatePrepPlan}
              onAskAiCoach={({ mode, question }) => {
                coachPromptSeqRef.current += 1;
                setPendingCoachPrompt({
                  mode,
                  question,
                  seq: coachPromptSeqRef.current,
                });
                navigateToLocation({ page: 'live-coach' });
              }}
              moduleFocusRequest={moduleFocusRequest}
              uiAdaptation={uiAdaptation}
            />
          )}

          {activePageEnabled && activePage === 'live-coach' && (
            <LiveCoachPage
              dailyLogs={state.dailyLogs ?? []}
              hevyWorkouts={state.hevyWorkouts ?? []}
              geminiApiKey={
                state.userSettings?.geminiApiKey ?? state.geminiApiKey ?? ''
              }
              externalGeminiFitnessUrl={
                state.externalGeminiFitnessUrl ??
                state.userSettings?.externalGeminiFitnessUrl ??
                ''
              }
              savedProtocols={state.savedCoachProtocols ?? []}
              datingProfiles={state.datingProfiles ?? []}
              localBrainRules={state.localBrainRules ?? []}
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
              intradayHealthCheckins={state.intradayHealthCheckins ?? []}
              diaryState={state}
              actualStartupLoadMs={actualStartupLoadMs}
              onSaveGeminiApiKey={handleSaveGeminiApiKey}
              onSaveExternalGeminiFitnessUrl={handleSaveExternalGeminiFitnessUrl}
              onSaveProtocol={handleSaveCoachProtocol}
              onDeleteProtocol={handleDeleteCoachProtocol}
              onSaveDatingProfile={handleSaveDatingProfile}
              onDeleteDatingProfile={handleDeleteDatingProfile}
              onSaveLocalBrainRules={handleSaveLocalBrainRules}
              onSaveBrainTelemetry={handleSaveBrainTelemetry}
              onSaveMediaGallery={handleSaveMediaGallery}
              onSaveWebAutoLearnSettings={handleSaveWebAutoLearnSettings}
              onSaveBrainRetentionSettings={handleSaveBrainRetentionSettings}
              onSaveAiToneMode={handleSaveAiToneMode}
              onSaveAutopilotEnabled={handleSaveAutopilotEnabled}
              onSaveResourceControlSettings={handleSaveResourceControlSettings}
              onSaveSiteLimitsConfig={handleSaveSiteLimitsConfig}
              onSaveAiModelSelection={handleSaveAiModelSelection}
              onSaveApiQuotaState={handleSaveApiQuotaState}
              onSaveIntradayHealthCheckins={handleSaveIntradayHealthCheckins}
              onSaveGeminiExportPrefs={handleSaveGeminiExportPrefs}
              uiAdaptation={uiAdaptation}
              onUpdateUiAdaptation={handleUpdateUiAdaptation}
              onResetUiAdaptation={handleResetUiAdaptation}
              onJumpToModule={(moduleId) => {
                const mod = LEGEND_MODULES.find((m) => m.id === moduleId);
                if (mod) {
                  handleSelectLegendModule(mod, { viaSearch: false });
                }
              }}
              moduleFocusRequest={moduleFocusRequest}
              pendingPrompt={pendingCoachPrompt}
              onConsumePendingPrompt={() => setPendingCoachPrompt(null)}
              featureToggles={featureToggles}
              onOpenModuleControlCenter={() => setModuleControlCenterOpen(true)}
            />
          )}
        </main>
      </div>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
          ФизиоПрогрес · Умен личен дневник за мускулна хипертрофия и възстановяване
        </div>
      </footer>

      <CloudSyncModal
        open={cloudSyncModalOpen}
        onClose={() => setCloudSyncModalOpen(false)}
        state={state}
        syncStatus={cloudSyncStatus}
        syncMessage={cloudSyncMessage}
        onSyncStatusChange={handleSyncStatusUpdate}
        onApplySyncedState={handleApplyCloudSyncedState}
      />

      <ModuleControlCenterModal
        open={moduleControlCenterOpen}
        onClose={() => setModuleControlCenterOpen(false)}
        diaryState={state}
        siteUiMode={state.siteUiMode}
        onSaveSiteUiMode={handleSaveSiteUiMode}
        onSelectiveKnowledgeCleanup={handleSelectiveKnowledgeCleanup}
      />
    </div>
  );
}
