export type MuscleId =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'abs'
  | 'legs';

export type ThemeAccent = 'blue' | 'green' | 'purple' | 'orange';

export type BodyView = 'front' | 'back';

export type RecoveryMode = 'auto' | 'manual';

export type MuscleGainMode = 'auto' | 'manual';

export type MuscleAllocationMode = 'default' | 'custom_percent';

export type MuscleAllocationScope = 'trained_only' | 'all_groups';

export interface MuscleAllocationConfig {
  mode?: MuscleAllocationMode;
  scope?: MuscleAllocationScope;
  percents?: Partial<Record<MuscleId, number>>;
}

export type MuscleGrowthCalculationMode = 'bio_realistic' | 'legacy_auto';

export type TrainingExperienceLevel = 'beginner' | 'intermediate' | 'advanced';

export type VitalsAnabolicState =
  | 'healthy'
  | 'recovering'
  | 'illness_mild'
  | 'illness_severe';

export interface MuscleGrowthSettings {
  calculationMode?: MuscleGrowthCalculationMode; // по подразбиране 'bio_realistic' (старото автоматично остава достъпно при избор)
  trainingExperience?: TrainingExperienceLevel; // определя реалистичния таван г/ден (25г / 15г / 8г при идеални условия)
  baseMuscleMassKg?: number; // начална чиста мускулна маса в кг (опционално; ползва и DayLog.muscleMassKg ако липсва)
  allowMildCatabolismOnIllness?: boolean; // по подразбиране true — при тежка болест/дълго гладуване може да отчете лек спад (-3 до -10 г/ден)
}

export interface BioDayMuscleSummary {
  date: string;
  dailyMuscleChangeGrams: number;
  vitalsHealthState: VitalsAnabolicState;
  vitalsReasonBg?: string;
  stimulusScore: number;
  healthIndex: number;
  shortReasonBg: string;
  trainedMusclesFromHevy?: MuscleId[];
}

export interface UserProfile {
  name: string;
  heightCm: number | '';
  weightKg: number | '';
}

export type BiaMeasurementCondition =
  | 'Сутрин на гладно'
  | 'През деня'
  | 'След тренировка';

export interface BodyMeasurements {
  weightKg?: number;
  muscleMassKg?: number;
  skeletalMuscleKg?: number;
  skeletalMusclePercent?: number;
  bodyFatPercent?: number;
  bodyFatKg?: number;
  fatMassKg?: number;
  bodyWaterKg?: number;
  bodyWaterPercent?: number;
  bmrKcal?: number;
  biaMeasuredAt?: string;
}

export interface DayLog extends BodyMeasurements {
  date: string; // YYYY-MM-DD
  sleepHours: number;
  huaweiSleepScore?: number; // 0-100 points from Huawei Watch GT 6
  recoveryMode?: RecoveryMode; // 'auto' (from Huawei GT 6 / sleep) or 'manual'
  manualRecoveryPercent?: number; // 0-100 manual override when recoveryMode === 'manual'
  muscleGainMode?: MuscleGainMode; // 'auto' (scaled by sleep & recovery) or 'manual' (exact grams for the day)
  baseDailyGainGrams?: number; // optional custom daily base grams (before recovery scaling) for this day
  manualGainGrams?: number; // exact grams gained for this day when muscleGainMode === 'manual'
  manualMuscleGrams?: Partial<Record<MuscleId, number>>; // optional exact grams per muscle group for this day
  trained?: boolean; // explicit trained flag (defaults to muscles.length > 0)
  muscles: MuscleId[];
}

export type GoalType = 'target_weight' | 'muscle_mass_gain' | 'weight_loss';

export type GoalTimeMode = 'calendar_duration' | 'until_date' | 'estimate_time';

export type DurationUnit = 'days' | 'weeks' | 'months';

export type MuscleGoalUnit = 'g' | 'kg';

export interface FitnessGoal {
  id: 'goal-1' | 'goal-2' | 'goal-3';
  slotIndex: 1 | 2 | 3;
  enabled: boolean;
  title: string;
  type: GoalType;
  timeMode: GoalTimeMode;
  targetValue: number;
  muscleUnit: MuscleGoalUnit;
  startDate: string; // YYYY-MM-DD
  startWeightKg?: number;
  durationValue: number;
  durationUnit: DurationUnit;
  targetDate: string; // YYYY-MM-DD
}

export interface GoalEvaluation {
  goalId: FitnessGoal['id'];
  displayTitle: string;
  typeLabel: string;
  timeModeLabel: string;
  progressPercent: number;
  isCompleted: boolean;
  hasRequiredData: boolean;
  missingDataMessage?: string;
  currentText: string;
  targetText: string;
  remainingText: string;
  deadlineDate?: string;
  totalDays?: number;
  daysRemaining?: number;
  requiredPaceText?: string;
  actualPaceText?: string;
  estimatedDaysTotal?: number;
  estimatedDaysRemaining?: number;
  estimatedDurationText?: string;
  estimatedCompletionDate?: string;
  estimationNote?: string;
}

export interface HevySet {
  setIndex: number;
  setType?: string;
  weightKg?: number;
  reps?: number;
  distanceKm?: number;
  durationSeconds?: number;
  rpe?: number;
}

export interface HevyExercise {
  title: string;
  notes?: string;
  sets: HevySet[];
  totalVolumeKg: number;
  maxWeightKg: number;
}

export type TrainingGoalPhase = 'hypertrophy' | 'maintenance' | 'fat_loss';

export type CoachSubPriority =
  | 'boxing_explosiveness'
  | 'calisthenics_relative'
  | 'max_strength_1rm'
  | 'recovery_joints';

export type TodayScenarioId =
  | 'standard'
  | 'express_35'
  | 'evening_boxing'
  | 'pr_attack'
  | 'light_fatigue';

export type NutritionGoal = 'recomp' | 'lean_bulk' | 'cut';

export interface UserSettings {
  goal: TrainingGoalPhase;
  intervalsApiKey?: string;
  geminiApiKey?: string;
  externalGeminiFitnessUrl?: string;
  targetWeight?: number;
  subPriorities?: CoachSubPriority[];
  nutritionGoal?: NutritionGoal;
  targetProteinPerKg?: number;
}

export type AutoProteinApplyTrigger =
  | 'immediately_today'
  | 'after_hour'
  | 'missed_days_only';

export interface AutoProteinConfig {
  enabled: boolean;                    // по подразбиране false, докато потребителят не си въведе стойността и го включи
  defaultProteinGrams: number;         // зададеното от потребителя количество (напр. 160)
  useSplitForWorkoutDays?: boolean;    // опционално: различен протеин в тренировъчен vs. почивен ден (по подразбиране false)
  workoutDayProteinGrams?: number;     // напр. 170
  restDayProteinGrams?: number;        // напр. 150
  applyTrigger: AutoProteinApplyTrigger; // по подразбиране 'immediately_today' (попълва автоматично днешния и пропуснатите дни след включването)
  applyAfterHour?: number;             // напр. 20 (20:00 ч.), използва се при 'after_hour'
  pauseOnActiveIllness?: boolean;      // опционално (по подразбиране false): ако е true, не авто-попълва в дни с активна болест/температура
  enabledSinceDate?: string;           // YYYY-MM-DD — от коя дата да попълва пропуснатите дни автоматично
}

export type WorkoutEnvironment = 'gym' | 'street' | 'home';

export interface HevyWorkout {
  id: string;
  title: string;
  startTime: string;
  endTime?: string;
  date: string; // YYYY-MM-DD
  description?: string;
  environment?: WorkoutEnvironment;
  exercises: HevyExercise[];
  totalVolumeKg: number;
  maxWeightKg: number;
  totalSets: number;
  importedAt: string;
}

export interface WatchActivityRecord {
  id?: string;
  type: string; // Run, TrailRun, Hike, Walk, Ride, AlpineSki, BackcountrySki, Snowboard
  name: string;
  distance?: number; // meters
  moving_time?: number; // seconds
  total_elevation_gain?: number; // meters
  average_heartrate?: number; // bpm
  max_heartrate?: number; // bpm
  max_speed?: number; // m/s
  calories?: number; // kcal
  start_date_local?: string;
}

export type MorningErectionQuality = 'strong' | 'moderate' | 'none';

export type PerformanceStaminaLevel = 'low' | 'good' | 'peak';

export type RefractoryPeriodBucket = 'under_15m' | '15_to_45m' | 'over_45m';

export interface MaleHealthT60Checklist {
  tacticalWindow: boolean;
  fluidControl: boolean;
  breathingReset: boolean;
  cleanBloodFlow: boolean;
}

export interface MaleHealthDatePrepPlan {
  enabled: boolean;
  targetDate: string; // YYYY-MM-DD
  targetTimeHm: string; // HH:MM (24h local time)
  t60Checklist?: MaleHealthT60Checklist;
  updatedAt?: string;
}

export type MainFocusPillar =
  | 'training'
  | 'study_projects'
  | 'social_dating'
  | 'errands_work';

export type EnergyRoiStatus = 'charged' | 'neutral' | 'drained';

export type PersonalCodexCategory = 'training' | 'dating' | 'sleep_mindset';

export interface PersonalCodexRule {
  id: string;
  rule: string;
  category: PersonalCodexCategory;
  active: boolean;
}

export interface ProstateVascularHabits {
  breakSitting: boolean;
  pelvicRelaxation: boolean;
  electrolytesHydration: boolean;
  nitricOxideZincFood: boolean;
  noVasoconstrictors: boolean;
}

export interface DailyBiometricLog {
  date: string; // YYYY-MM-DD (1 entry per date)
  weightKg?: number;
  sleepHours?: number;
  sleepStartTime?: string; // HH:MM local bedtime (optional, synced from Intervals.icu when available)
  sleepEndTime?: string; // HH:MM local wake time (optional, synced from Intervals.icu when available)
  deepSleepSecs?: number; // deep sleep duration in seconds (from Intervals.icu / watch)
  remSleepSecs?: number; // REM sleep duration in seconds (from Intervals.icu / watch)
  sleepQuality?: number; // 1-5 subjective freshness
  restingHr?: number; // bpm
  hrv?: number; // Heart Rate Variability (ms, e.g. rMSSD/SDNN from smartwatch)
  caloriesKcal?: number; // food intake (kcal)
  proteinGrams?: number;
  proteinAutoFilled?: boolean; // true когато proteinGrams е попълнено автоматично от AutoProteinConfig
  proteinAutoSkipped?: boolean; // true когато потребителят изрично е изтрил авто-попълнения протеин за тази дата
  cardioDistanceKm?: number;
  cardioDurationMinutes?: number;
  cardioElevationGainM?: number; // elevation gain (m) from watch Run/TrailRun/Hike/Walk
  watchActivities?: WatchActivityRecord[]; // Detailed cardio & mountain activities from Intervals.icu
  steps?: number; // daily steps from smartwatch
  activeCalories?: number; // active burned calories (kcal) from smartwatch
  restingCalories?: number; // optional resting/BMR calories (kcal)
  completedHabits: string[];
  notes?: string; // optional short note for the day / workout
  sexCount?: number; // брой сексуални актове за деня (0, 1, 2, 3+)
  sexTimeHm?: string; // HH:MM локален час (за обратното броене при 24-48ч възстановяване)
  masturbationCount?: number; // брой мастурбации за деня (0, 1, 2, 3+)
  masturbationTimeHm?: string; // HH:MM локален час на разтоварване (за проверка на 3-6 ч прозорец и калибрация)
  pornFree?: boolean; // отметка „Без порно / чист допамин“
  morningErection?: MorningErectionQuality; // сутрешна ерекция ('strong' | 'moderate' | 'none')
  libidoScore?: number; // либидо и сексуална енергия (1–5)
  pelvicFloorDone?: boolean; // тренировка за тазово дъно (Kegel / Reverse Kegel)
  preDatePrimingDone?: boolean; // 3-минутна настройка преди среща (Присъствие, Глас и Социална Увереност)
  vascularStressors?: boolean; // съдови спирачки през деня (алкохол, никотин или силен стрес)
  lastNicotineTime?: string; // HH:MM последен прием на никотин за деня
  lastCaffeineTime?: string; // HH:MM последен прием на кофеин за деня
  prostateVascularHabits?: ProstateVascularHabits; // 5 дневни навика за простата и съдов кръвоток
  performanceHardness?: number; // самооценка твърдост 1–5 (при sexCount >= 1)
  performanceStamina?: PerformanceStaminaLevel; // самооценка контрол и издръжливост ('low' | 'good' | 'peak') при sexCount >= 1
  refractoryPeriod?: RefractoryPeriodBucket; // време за презареждане ('under_15m' | '15_to_45m' | 'over_45m') при sexCount >= 2
  emergencyResetActive?: boolean; // Протокол „Анти-спирала“ (1-клик кризисен рестарт за деня)
  mainFocusPillar?: MainFocusPillar; // Основна сфера на фокус за деня
  energyRoi?: EnergyRoiStatus; // Дали денят е заредил или изцедил енергията
  codexFollowed?: boolean; // Дали е спазен Личният Кодекс днес
  bodyTempC?: number; // телесна температура (°C, напр. 36.6)
  spo2Percent?: number; // кислородна сатурация (%, напр. 98)
  respiratoryRate?: number; // честота на дишане в покой/сън (вдишвания/мин, напр. 14)
  bloodPressureSys?: number; // систолично кръвно налягане (mmHg, напр. 120)
  bloodPressureDia?: number; // диастолично кръвно налягане (mmHg, напр. 80)
  skinTempDeviationC?: number; // отклонение на кожна температура от часовника (°C, напр. +0.5)
  vitalFeelingNote?: string; // кратка бележка за физическото усещане/симптоми
  // BIA телесен състав от часовник (преизползва съществуващите ключове + опционални разширения)
  muscleMassKg?: number; // съществуващ ключ за скелетен мускул (кг)
  skeletalMuscleKg?: number; // опционален алиас за скелетен мускул (кг)
  skeletalMusclePercent?: number; // скелетен мускул (%)
  bodyFatPercent?: number; // процент подкожни мазнини (%)
  bodyFatKg?: number; // съществуващ ключ за мастна маса (кг)
  fatMassKg?: number; // опционален алиас за мастна маса (кг)
  bodyWaterKg?: number; // телесна вода (кг)
  bodyWaterPercent?: number; // телесна вода (%)
  bmrKcal?: number; // базов метаболизъм BMR от BIA сензора (kcal)
  biaMeasuredAt?: string; // условия на измерване ('Сутрин на гладно' | 'През деня' | 'След тренировка')
  watchSyncedAt?: string; // ISO timestamp when synced from Huawei Watch / Intervals.icu
  updatedAt?: string;
}

export type IllnessEpisodeStatus = 'active' | 'recovering' | 'resolved';

export type VitalsClassification = 'illness' | 'sleep_debt' | 'overtraining' | 'mixed';

export interface IllnessDailyCheckin {
  date: string; // YYYY-MM-DD
  severity1to10: number;
  tempC?: number;
  rhr?: number;
  hrv?: number;
  note?: string;
}

export interface IllnessEpisode {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  status: IllnessEpisodeStatus;
  primaryClassification: VitalsClassification;
  peakTempC?: number;
  summary?: string;
  symptoms: string[];
  dailyCheckins: IllnessDailyCheckin[];
  estimatedRecoveryDays: number;
}

export type CoachAdviceTier = 'critical' | 'optimization' | 'achievement';

export interface CoachAdviceCard {
  id: string;
  tier: CoachAdviceTier;
  tierLabel: string;
  category: string;
  title: string;
  message: string;
  evidence: string;
}

export interface RelativeStrengthEntry {
  exerciseTitle: string;
  date: string;
  bodyWeightKg: number;
  addedWeightKg: number;
  totalLoadKg: number;
  reps: number;
  realTotal1RM: number;
  strengthToWeightRatio: number;
}

export interface WeeklyMuscleVolumeItem {
  groupId: string;
  label: string;
  pattern: 'push' | 'pull' | 'legs' | 'core';
  /** Effective working sets (1.0 per primary + 0.5 per secondary) */
  sets: number;
  primarySets: number;
  secondarySets: number;
  effectiveSets: number;
  status: 'low' | 'optimal' | 'high';
}

export interface CoachAnalysisReport {
  cards: CoachAdviceCard[];
  relativeStrength: RelativeStrengthEntry[];
  weeklyVolume: WeeklyMuscleVolumeItem[];
  pushSets7d: number;
  pullSets7d: number;
  pushPullDiffPercent: number | null;
  latestBodyWeightKg: number | null;
  avgWeightRecent7d: number | null;
  avgWeightPrev7d: number | null;
  weightWeeklyChangePct: number | null;
  avgProteinLast5d: number | null;
  avgProteinPerKgLast5d: number | null;
  avgRestingHr7d: number | null;
  latestRestingHr: number | null;
  avgSleepLast2d: number | null;
  avgSteps4d: number | null;
  avgSteps7d: number | null;
  avgActiveCalories7d: number | null;
  avgTdee7d: number | null;
  avgCaloricBalance7d: number | null;
  latestSteps24h: number | null;
  trainingGoal?: TrainingGoalPhase;
  recentHiddenPrCount?: number;
}

export type SupplementCycleMode = 'continuous' | 'cyclic';

export interface SupplementCycleConfig {
  name: string;
  mode: SupplementCycleMode;
  onWeeks: number;
  offWeeks: number;
  startDate: string; // YYYY-MM-DD
}

export type DetailedMuscleId =
  | 'chest'
  | 'front_delts'
  | 'side_delts'
  | 'rear_delts'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'traps_upper_back'
  | 'lats'
  | 'lower_back'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves';

export type MuscleRecoveryZoneStatus = 'fatigued' | 'recovering' | 'recovered';

export interface MuscleRecoveryExerciseHit {
  exerciseTitle: string;
  workoutTitle: string;
  date: string;
  hoursAgo: number;
  role: 'primary' | 'secondary';
  workingSets: number;
}

export interface DetailedMuscleRecoveryItem {
  id: DetailedMuscleId;
  label: string;
  view: 'front' | 'back' | 'both';
  status: MuscleRecoveryZoneStatus;
  statusLabel: string;
  hoursSinceLast: number | null;
  lastTrainedDate: string | null;
  recentEffectiveSets48h: number;
  lastSessionSets: number;
  recoveryTargetHours: number;
  dominantLoadRole: 'primary' | 'secondary' | 'none';
  recentExercises: MuscleRecoveryExerciseHit[];
  primaryExercises: MuscleRecoveryExerciseHit[];
  secondaryExercises: MuscleRecoveryExerciseHit[];
  recommendation: string;
}

export type AcwrZone = 'undertraining' | 'sweet_spot' | 'elevated' | 'high_risk';

export interface AcwrDailyPoint {
  date: string;
  shortLabel: string;
  strengthLoad: number;
  cardioLoad: number;
  totalLoad: number;
  acute7d: number;
  chronicWeeklyAvg28d: number;
  acwr: number | null;
}

export interface AcwrReport {
  anchorDate: string;
  acuteLoad7d: number;
  chronicWeeklyAvg28d: number;
  acwr: number | null;
  zone: AcwrZone | null;
  zoneLabel: string;
  zoneAdvice: string;
  strengthSharePct: number;
  cardioSharePct: number;
  dailySeries28d: AcwrDailyPoint[];
}

export interface BeatLogSetSummary {
  workingSetsCount: number;
  lastWeightKg: number;
  minReps: number;
  maxReps: number;
  repsLabel: string;
  avgRpe: number | null;
  maxRpe: number | null;
  bestEstimated1RM: number;
  isBodyweightOnly: boolean;
}

export interface BeatLogExerciseTarget {
  exerciseTitle: string;
  lastDate: string;
  lastWorkoutTitle: string;
  strategy: 'increase_weight' | 'increase_reps';
  lastSummary: BeatLogSetSummary;
  lastLine: string;
  targetLine: string;
  targetWeightKg: number;
  targetRepsText: string;
  targetEstimated1RM: number;
  rpeNote: string;
}

export type StandardTier = 'beginner' | 'intermediate' | 'advanced' | 'elite';

export interface StrengthStandardEntry {
  id: string;
  label: string;
  matchedExerciseTitle: string;
  isBodyweightLift: boolean;
  date: string;
  bestWeightKg: number;
  bestAddedWeightKg: number;
  bestReps: number;
  bodyWeightKg: number;
  estimated1RM: number;
  ratioToBodyWeight: number;
  tier: StandardTier;
  tierLabel: string;
  nextTierLabel: string | null;
  nextTierTargetKg: number | null;
  kgRemainingToNext: number | null;
  progressPercent: number;
  thresholds: {
    intermediate: number;
    advanced: number;
    elite: number;
  };
}

export interface RunningHybridStandardEntry {
  distanceTargetKm: 5 | 10;
  label: string;
  bestDistanceKm: number;
  bestDurationMin: number;
  date: string;
  isProjected: boolean;
  paceMinPerKm: number;
  paceText: string;
  estimatedTimeSeconds: number;
  estimatedTimeText: string;
  tier: StandardTier;
  tierLabel: string;
  nextTierLabel: string | null;
  nextTierTargetSeconds: number | null;
  secondsRemainingToNext: number | null;
  progressPercent: number;
}

export interface SupplementCycleStatus {
  phase: 'continuous' | 'on' | 'off' | 'upcoming';
  badgeText: string;
  dayInPhase: number | null;
  phaseTotalDays: number | null;
}

export interface SupplementMetricComparison {
  onAvg: number | null;
  offAvg: number | null;
  onCount: number;
  offCount: number;
  diffPercent: number | null;
}

export interface SupplementImpactAnalysis {
  name: string;
  config: SupplementCycleConfig;
  cycleStatus: SupplementCycleStatus;
  daysOnCount: number;
  daysOffCount: number;
  sleepQuality: SupplementMetricComparison;
  restingHr: SupplementMetricComparison;
  workoutVolume: SupplementMetricComparison;
  peak1RM: SupplementMetricComparison;
}

export interface CustomExerciseMapping {
  primary: DetailedMuscleId[];
  secondary: DetailedMuscleId[];
}

export type CustomExerciseMappings = Record<string, CustomExerciseMapping>;

export type LiveAiCoachMode = 'training' | 'lover' | 'recovery' | 'research';

export interface LiveAiCoachSource {
  title: string;
  uri: string;
}

export interface SavedCoachProtocol {
  id: string;
  date: string;
  mode: LiveAiCoachMode;
  question: string;
  answer: string;
  sources?: LiveAiCoachSource[];
}

export type PersonalWinCategory = 'social' | 'discipline' | 'mindset';

export interface PersonalWinEntry {
  id: string;
  date: string; // YYYY-MM-DD
  text: string;
  category: PersonalWinCategory;
}

export interface DatingProfileNote {
  id: string;
  date: string; // YYYY-MM-DD
  text: string;
  important?: boolean;
  source?: 'manual' | 'gemini';
}

export type DatingInteractionInitiator = 'me' | 'her' | 'mutual';
export type DatingInteractionMeetupSuggestion = 'me' | 'her' | 'none';
export type DatingInteractionEffortLevel = 'low' | 'balanced' | 'chasing';

export interface DatingProfileInteraction {
  id: string;
  date: string; // YYYY-MM-DD
  initiator: DatingInteractionInitiator;
  suggestedMeetup: DatingInteractionMeetupSuggestion;
  effortLevel: DatingInteractionEffortLevel;
  note?: string;
}

export interface DatingProfileFlagsTracker {
  greenFlags: string[];
  redFlags: string[];
}

export type AiToneMode = 'human' | 'balanced' | 'scientific';

export type BackgroundResourceMode = 'paused' | 'eco' | 'normal' | 'turbo';

export interface ResourceControlSettings {
  maxRamLimitMb: number;
  backgroundMode: BackgroundResourceMode;
  autoEmergencyBrake: boolean;
  maxCpuLagMs: number;
}

export interface AiRoutingTrace {
  usedInternet: boolean;
  webSourcesCount: number;
  usedLocalRulesCount: number;
  usedGemini?: boolean;
  usedDeepMode: boolean;
  confidenceScore: number;
  autoDecisionReason?: string;
}

export type AiAnswerSourceKind = 'api' | 'local_db';

export interface AiMessageMeta {
  usedGemini: boolean;
  answerSource?: AiAnswerSourceKind;
  localSourceDetail?: string;
  modelName?: string;
  requestedModelId?: string;
  switchedFromModel?: string;
  fallbackUsed?: boolean;
  toneUsed?: AiToneMode;
  routingTrace?: AiRoutingTrace;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestampHm?: string;
  createdAt?: string;
  question?: string;
  sources?: LiveAiCoachSource[];
  aiMeta?: AiMessageMeta;
}

export interface DatingProfile {
  id: string;
  name: string;
  stage: string;
  memoryContext: string;
  intimacyNotes?: string;
  notes?: DatingProfileNote[];
  interactions?: DatingProfileInteraction[];
  flagsTracker?: DatingProfileFlagsTracker;
  externalGeminiChatUrl?: string;
  aiChatMessages?: ChatMessage[];
  updatedAt?: string;
}

export type DecisionCategory = 'dating' | 'training' | 'finance' | 'personal';
export type DecisionMentalState =
  | 'calm_logic'
  | 'gut_feeling'
  | 'emotional_impulse';
export type DecisionReviewDays = 7 | 14 | 30;

export interface DecisionLogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  category: DecisionCategory;
  decision: string;
  expectedOutcome: string;
  mentalState: DecisionMentalState;
  reviewDays: DecisionReviewDays;
  reviewDate: string; // YYYY-MM-DD
  actualOutcome?: string;
  wasRight?: boolean;
}

export type ExpertDomain = 'sport' | 'health' | 'sexology_love';

export type ExpertDomainSelection = 'auto' | ExpertDomain;

export type LocalBrainDomain = 'sport' | 'health' | 'sexology_love' | 'style';

export type LocalBrainCategory = 'style' | 'biometrics' | 'training' | 'dating';

export type LocalBrainSource =
  | 'chat_local'
  | 'chat_auto'
  | 'stats_auto'
  | 'feedback'
  | 'manual'
  | 'gemini_mentor';

export interface LocalBrainRule {
  id: string;
  text: string;
  keywords: string[];
  category: LocalBrainCategory;
  domain?: LocalBrainDomain;
  weight: number;
  hits: number;
  usedCount?: number;
  lastUsedAt?: string;
  verified?: boolean;
  updatedAt: string;
  source: LocalBrainSource;
}

export interface BrainIqHistoryPoint {
  date: string; // YYYY-MM-DD
  iq: number;
}

export interface BrainTelemetry {
  thumbsUp: number;
  thumbsDown: number;
  visualAnalysesCount: number;
  geminiConsultationsCount: number;
  iqHistory?: BrainIqHistoryPoint[];
}

export type MediaGalleryTag =
  | 'Форма / Спорт'
  | 'Храна'
  | 'Биометрия / Изследвания'
  | 'Лично / Отношения';

export interface MediaGalleryItem {
  id: string;
  date: string; // YYYY-MM-DD
  tag: string;
  note?: string;
  imageId: string;
}

export type LearningSourceId = 'science' | 'youtube' | 'reddit' | 'stackexchange';

export type FitnessHealthDomain = 'sport' | 'health';

export interface BackgroundLearningConfig {
  customBatchTarget?: number; // последно въведен брой теми за ръчна сесия (1..10000, без таван от 50)
  itemsPerCycle?: number; // свободен брой нови записи на 1 фонов цикъл (>= 1)
  dailyMaxItems?: number; // свободен дневен лимит за тихо фоново учене (>= 1)
}

export type LearningSessionStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'error';

export interface LearningSessionProgress {
  status: LearningSessionStatus;
  targetCount: number; // зададеният от потребителя брой (напр. 250)
  addedCount: number; // реално научени нови до момента
  duplicateCount: number; // пропуснати дубликати
  failedCount: number; // таймаути / грешки
  startedAtMs: number;
  activeElapsedMs: number; // реално време в работа (без времето на пауза)
  emaMsPerAddedItem: number | null; // изгладено средно време (EMA) за 1 нов запис
  etaRemainingMs: number | null; // изчислено оставащо време в ms
  estimatedFinishTimestampMs: number | null; // очакван час на приключване
  itemsPerMinute: number; // текуща скорост (нови/мин)
  currentSourceLabel: string; // напр. „OpenAlex (стр. 5) • hypertrophy volume“
  currentTopic?: string;
  currentDomain?: FitnessHealthDomain;
  currentPage?: number;
  stopReason?: string;
}

export interface WebAutoLearnSettings {
  enabled: boolean;
  backgroundIntervalHours?: number;
  autoResearchInChat: boolean;
  autoAskGeminiWhenUnsure: boolean;
  lastAutoSyncDate?: string;
  customTopics?: string[];
  enabledLearningSources?: LearningSourceId[];
  crawlCursors?: Record<string, number>;
  backgroundLearningConfig?: BackgroundLearningConfig;
}

export type WebKnowledgeSourceName =
  | 'OpenAlex'
  | 'EuropePMC'
  | 'Wikipedia'
  | 'YouTube'
  | 'Reddit'
  | 'StackExchange'
  | 'GeminiMentor';

export type StorageFullPolicy = 'auto_prune_least_used' | 'pause_learning';

export type MemorySizeUnit = 'MB' | 'GB';

export interface SiteLimitsConfig {
  // 1. Лимит на оперативната памет (RAM) на сайта в браузъра
  maxSiteRamMb: number; // Свободно въвеждане от потребителя (минимум 64 MB, до 32768 MB / 32 GB)
  ramInputUnit?: MemorySizeUnit; // Предпочитана мерна единица в полето за RAM
  ramSoftWarningPercent?: number; // по подразбиране 80 (%)
  autoRamBrakeEnabled: boolean; // по подразбиране true

  // 2. Лимит на дисковата памет за файловете с информация (database.json + IndexedDB знания + снимки)
  maxTotalStorageMb: number; // Свободно въвеждане (минимум 5 MB, поддържа 10 GB = 10240 MB, 20 GB, 50 GB и др.)
  storageInputUnit?: MemorySizeUnit; // Предпочитана мерна единица в полето за файлове
  autoScaleSubLimits?: boolean; // по подразбиране true — автоматично разпределя общия лимит (80% Знания, 18% Снимки, 2% database.json)
  maxKnowledgeDbMb: number; // Редактируемо ръчно, когато autoScaleSubLimits === false
  maxImagesVaultMb: number; // Редактируемо ръчно, когато autoScaleSubLimits === false
  maxDatabaseJsonMb: number; // Предупредителен праг за database.json
  onStorageFullPolicy: StorageFullPolicy; // по подразбиране 'auto_prune_least_used'
}

export interface BrainPruneHistoryEntry {
  date: string;
  removedCount: number;
  freedKb: number;
  savedLoadMs: number;
}

export interface BrainRetentionSettings {
  autoPruneEnabled: boolean;
  pruneIntervalDays: number;
  minPrunePercent: number;
  unusedThresholdDays: number;
  lastPruneDate?: string;
  pruneHistory?: BrainPruneHistoryEntry[];
}

export interface WebKnowledgeItem {
  id: string;
  domain: ExpertDomain;
  topic: string;
  title: string;
  summary: string;
  detailedNotes?: string;
  keyTakeaways?: string[];
  usedCount?: number;
  lastUsedAt?: string;
  pinned?: boolean;
  sourceName: WebKnowledgeSourceName;
  url: string;
  year?: number;
  citations?: number;
  keywords: string[];
  confidence?: number;
  learnedAt: string;
}

export interface UiModuleUsageStat {
  clicks: number;
  searchHits: number;
  totalFindTimeMs: number;
  findSamples: number;
  dwellSeconds: number;
  lastUsedAt: string;
}

export interface UiAdaptationState {
  enabled: boolean;
  lockedLayout: boolean;
  lockedOrder?: string[];
  resetAt?: string;
  stats: Record<string, UiModuleUsageStat>;
}

export type AiModelTier = 'pro' | 'flash' | 'lite';

export interface DiscoveredAiModel {
  id: string;
  displayName: string;
  tier: AiModelTier;
  description?: string;
}

export interface AiModelSelection {
  mode: 'auto' | 'manual';
  selectedModelId: string;
  allowFallbackOnLimit: boolean;
  discoveredModels?: DiscoveredAiModel[];
  lastDiscoveredAt?: string;
}

export interface ModelQuotaCustomLimit {
  rpd: number;
  rpm: number;
}

export interface ModelQuotaUsage {
  usedToday: number;
  recentTimestampsMs: number[];
  tokensEstToday: number;
  exhaustedUntilReset?: boolean;
  cooldownUntilMs?: number;
  lastError?: string;
}

export interface ApiQuotaState {
  lastPacificResetDate: string; // YYYY-MM-DD в часова зона America/Los_Angeles
  customLimits?: Record<string, ModelQuotaCustomLimit>;
  usageByModel: Record<string, ModelQuotaUsage>;
}

export type IntradayHealthTrend = 'better' | 'same' | 'worse';

export type IntradayHealthSource = 'quick_bar' | 'chat_auto' | 'triage';

export interface IntradayHealthCheckin {
  id: string;
  timestampIso: string; // точният час през деня
  date: string; // YYYY-MM-DD
  trend?: IntradayHealthTrend;
  feelingScore1to10?: number; // 1 = много зле, 10 = напълно добре
  tempC?: number;
  rhr?: number;
  spo2Percent?: number;
  symptoms: string[]; // напр. ['гърло', 'втрисане', 'главоболие']
  takenActionsOrMeds: string[]; // напр. ['Парацетамол 500мг', 'Вода + електролити', 'Гаргара']
  note?: string; // свободен текст как се чувства
  source: IntradayHealthSource;
}

export type PainInjuryStatus = 'active' | 'improving' | 'resolved';

export type PainInjuryZone =
  | 'shoulder'
  | 'elbow'
  | 'wrist'
  | 'lower_back'
  | 'upper_back_neck'
  | 'knee'
  | 'hip'
  | 'ankle'
  | 'chest_pec'
  | 'other';

export type PainInjurySide = 'left' | 'right' | 'both' | 'center';

export type PainInjuryType = 'sharp' | 'dull_ache' | 'stiffness' | 'tendon_pull';

export interface PainInjuryCheckin {
  date: string; // YYYY-MM-DD
  severity1to10: number;
  note?: string;
}

export interface PainInjuryEntry {
  id: string;
  dateStarted: string; // YYYY-MM-DD
  dateResolved?: string; // YYYY-MM-DD
  status: PainInjuryStatus;
  zone: PainInjuryZone;
  side: PainInjurySide;
  severity1to10: number; // 1–10
  painType: PainInjuryType;
  triggerExercises: string[]; // напр. ['Incline Bench Press', 'Dips']
  rehabOrWarmupNote?: string; // напр. „Band pull-aparts + външна ротация, без долна позиция под 90°“
  checkins?: PainInjuryCheckin[];
}

export interface DiaryState {
  profile: UserProfile;
  themeAccent: ThemeAccent;
  dailyMuscleGainGrams?: number; // user-configured daily base muscle gain (g/day at 100% recovery)
  autoAccrueDaily?: boolean; // auto-create/fill missed days up to today
  accrueOnRestDays?: boolean; // accrue daily base muscle mass even on rest days
  muscleAllocationMode?: MuscleAllocationMode; // 'default' (anatomical) or 'custom_percent'
  muscleAllocationScope?: MuscleAllocationScope; // 'trained_only' or 'all_groups'
  muscleAllocations?: Partial<Record<MuscleId, number>>; // custom % per muscle group (0-100)
  muscleGrowthSettings?: MuscleGrowthSettings; // интелигентен физиологичен модел (по подразбиране bio_realistic)
  logs: Record<string, DayLog>;
  goals: FitnessGoal[];
  hevyWorkouts?: HevyWorkout[];
  dailyLogs?: DailyBiometricLog[];
  habitItems?: string[];
  dailyStepsGoal?: number;
  supplementCycles?: Record<string, SupplementCycleConfig>;
  analysisManualWeightKg?: number;
  customExerciseMappings?: CustomExerciseMappings;
  userSettings?: UserSettings;
  datePrepPlan?: MaleHealthDatePrepPlan;
  geminiApiKey?: string;
  externalGeminiFitnessUrl?: string;
  savedCoachProtocols?: SavedCoachProtocol[];
  personalWins?: PersonalWinEntry[];
  datingProfiles?: DatingProfile[];
  decisionLogs?: DecisionLogEntry[];
  personalCodex?: PersonalCodexRule[];
  localBrainRules?: LocalBrainRule[];
  brainTelemetry?: BrainTelemetry;
  mediaGallery?: MediaGalleryItem[];
  webAutoLearnSettings?: WebAutoLearnSettings;
  backgroundLearningConfig?: BackgroundLearningConfig;
  brainRetentionSettings?: BrainRetentionSettings;
  uiAdaptation?: UiAdaptationState;
  aiToneMode?: AiToneMode;
  autopilotEnabled?: boolean;
  resourceControlSettings?: ResourceControlSettings;
  siteLimitsConfig?: SiteLimitsConfig;
  illnessEpisodes?: IllnessEpisode[];
  intradayHealthCheckins?: IntradayHealthCheckin[];
  painInjuries?: PainInjuryEntry[];
  aiModelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  siteUiMode?: SiteUiModeConfig;
  geminiExportPrefs?: GeminiCustomExportConfig;
  detailedGoalsProfile?: DetailedGoalsAndRoutineProfile;
  dailyExecution?: DailyExecutionState;
  workspaceLayout?: WorkspaceLayoutConfig;
  autoProteinConfig?: AutoProteinConfig;
  recycleBin?: SiteRecycleBinConfig;
}

export type GeminiExportScopeMode = 'all' | 'last_n_days' | 'custom_range';

export type GeminiExportFileFormat = 'md' | 'txt' | 'json';

export type GeminiExportKnowledgeDetailLevel =
  | 'pinned_only'
  | 'compact_index'
  | 'full_summaries';

export type GeminiExportKnowledgeSource =
  | 'science'
  | 'youtube'
  | 'reddit'
  | 'stackexchange'
  | 'manual';

export type GeminiExportChatHistoryScope = 'vitals_only' | 'all_chats';

export interface GeminiCustomExportSections {
  profileAndGoals: boolean;              // Профил, цели и активни настройки
  sleepAndReadiness: boolean;            // Сън (общо/Deep/REM/сънен дълг), CNS Tap Test, готовност, енергия
  extendedVitals: boolean;               // HRV, RHR, температура, SpO2, дишане, кръвно, кожна темп.
  illnessAndIntradayCheckins: boolean;   // Епизоди на боледуване + почасови Vitals чекини + приети OTC лекарства
  workoutsAndHevy: boolean;              // Hevy тренировки (упражнения, серии, тежести, обем, рекорди, стави/делоуд)
  nutritionAndHydration: boolean;        // Хранене, макроси, калории, хидратация и електролити
  stimulantsAndSaboteurs: boolean;       // Кофеин, никотин, саботьори, „Извън рутина“
  bodyWeightAndSteps: boolean;           // Тегло, крачки и телесни метрики
  habitsAndExperiments: boolean;         // Навици, 90-дневен Heatmap и N=1 експерименти
  decisionsCodexAndNotes: boolean;       // Дневник на решенията, Личен Кодекс, Лични победи и дневни бележки
  galleryMetadata: boolean;              // Метаданни на снимките от галерията (дата, таг, бележка — БЕЗ Base64)
  personalBrainRules: boolean;           // Лични правила от localBrainRules
  webKnowledgeLibrary: boolean;          // Научени статии / YouTube / Reddit / StackExchange от IndexedDB
  aiChatHistory: boolean;                // История на AI чатовете
}

export interface GeminiCustomExportConfig {
  // 1. Времеви обхват
  scopeMode: GeminiExportScopeMode;
  lastNDays: number;                 // 1, 2, 3, 7, 14, 30 или произволно число
  customStartDate?: string;          // YYYY-MM-DD (при 'custom_range')
  customEndDate?: string;            // YYYY-MM-DD (при 'custom_range')

  // 2. Формат и структура
  fileFormat: GeminiExportFileFormat; // по подразбиране 'md' (специализиран за Gemini)
  includeGeminiInstructions: boolean; // <gemini_instructions> блок най-отгоре
  includeExecutiveSummary: boolean;   // <executive_analytics> (предварително сметнати 14д/30д/общи средни и PRs)

  // 3. Индивидуални отметки за ВСЯКА категория данни в сайта
  sections: GeminiCustomExportSections;

  // 4. Фини под-филтри за по-големите секции
  brainRulesFilter?: {
    domains: ('sport' | 'health')[];       // по подразбиране ['sport', 'health']
    verifiedOnly: boolean;                 // само потвърдени правила
  };
  knowledgeLibraryOptions?: {
    detailLevel: GeminiExportKnowledgeDetailLevel; // по подразбиране 'compact_index'
    sources: GeminiExportKnowledgeSource[];        // свободен избор на източници
    domains: ('sport' | 'health')[];
  };
  chatHistoryScope?: GeminiExportChatHistoryScope;
}

export interface FeatureTogglesConfig {
  // Индивидуални AI и умни функции (потребителят сам избира коя да остане!)
  aiVitalsTriageAndChat?: boolean;      // 🩺 Vitals AI преглед („Болен или недоспал?“) + дневен чат за лечение
  aiGeneralFitnessCoach?: boolean;      // 💬 Общ AI Фитнес & Здраве Коуч чат
  aiSelfLearningBrain?: boolean;        // 🧠 Самообучаващ се мозък, лични правила & Bot IQ
  aiBackgroundWebLearning?: boolean;    // 🌐 Фоново учене от YouTube, Reddit, StackExchange & научни бази
  aiGeminiApiEngine?: boolean;          // ☁️ Вграден Gemini API (селектор на модели & брояч на квоти) — ако е false, останалите включени AI функции (напр. Vitals) работят 100% локално с 0 API
  aiGeminiExportAndBridge?: boolean;    // 📤 Експорт на .md/.json файлове и бутон „Отвори в Gemini Pro (0 API)“
  aiResourceGuardPanel?: boolean;       // 🛡️ Монитор на RAM & Лимити на файловете

  // Отделни модули на сайта (всички опционални, по подразбиране true; скриването НИКОГА не трие данни)
  moduleVitals14dMonitor?: boolean;     // 🩺 14-дневен Vitals Монитор & Епизоди на боледуване
  moduleActivityCharts?: boolean;       // 📊 Графики на дневна активност & енергия (в таб Днес)
  moduleWeeklyScorecard?: boolean;      // 🏆 Седмична оценка & дисциплина
  moduleAntiSpiral?: boolean;           // 🛡️ Анти-спирала & Бърз рестарт
  moduleVisualMediaVault?: boolean;     // 🖼️ Визуална Галерия & Снимки на прогреса
  moduleUiAdaptation?: boolean;         // 🧭 Адаптивен интерфейс (авто-подреждане)
  moduleHevyWorkouts?: boolean;         // 🏋️ Hevy Тренировки & Прогрес
  moduleGoalsAndAdvice?: boolean;       // 🎯 Цели & Интелигентни препоръки
  moduleBodyAndMuscles?: boolean;       // 🧍 3D Тяло, Сравнение & Мускулен растеж
  moduleCalendarHistory?: boolean;      // 📅 Календар & История на записите
  moduleDailyPlannerAndGuide?: boolean; // 🗓️ План на деня & Кога да влизам в сайта
}

export type SiteUiModePresetId =
  | 'full'
  | 'vitals_local_only'
  | 'fitness_no_ai'
  | 'minimal_tracker'
  | 'custom';

export interface SiteUiModeConfig {
  preset?: SiteUiModePresetId;
  featureToggles?: FeatureTogglesConfig;
  updatedAt?: string;
}

export interface MuscleDefinition {
  id: MuscleId;
  label: string;
  anatomicalLabel: string;
  primaryView: BodyView;
  availableViews: BodyView[];
  baseGainGrams: number;
  description: string;
}

export type RecoveryStatus =
  | 'optimal'
  | 'good'
  | 'moderate'
  | 'fatigued'
  | 'exhausted';

export interface RecoveryOptions {
  huaweiSleepScore?: number;
  recoveryMode?: RecoveryMode;
  manualRecoveryPercent?: number;
}

export interface RecoveryInfo {
  sleepHours: number;
  huaweiSleepScore?: number;
  mode: RecoveryMode;
  source: 'manual' | 'huawei_gt6' | 'sleep_hours';
  multiplier: number;
  percentage: number;
  status: RecoveryStatus;
  label: string;
  isFatigued: boolean;
}

export interface MuscleCumulativeStats {
  muscleId: MuscleId;
  totalGrams: number;
  workoutCount: number;
  trainedOnDate: boolean;
  gainedOnDate: number;
}

export interface DateSnapshotStats {
  date: string;
  sleepHours: number;
  huaweiSleepScore?: number;
  recovery: RecoveryInfo;
  gainMode: MuscleGainMode;
  effectiveBaseDailyGrams?: number;
  trainedMuscles: MuscleId[];
  gainedOnDateTotal: number;
  totalCumulativeGrams: number;
  totalWorkouts: number;
  byMuscle: Record<MuscleId, MuscleCumulativeStats>;
  calculationMode?: MuscleGrowthCalculationMode;
  vitalsHealthState?: VitalsAnabolicState;
  bioReasonBg?: string;
}

export type SleepAdvicePriority = 'critical' | 'caution' | 'positive' | 'info';

export interface SleepAdviceItem {
  id: string;
  priority: SleepAdvicePriority;
  priorityLabel: string;
  category: string;
  title: string;
  body: string;
  action: string;
}

export interface SleepRecoveryInsights {
  hasLoggedData: boolean;
  headline: string;
  todaySleepHours: number;
  todayHuaweiScore?: number;
  todayRecovery: RecoveryInfo;
  loggedDays7d: number;
  avgSleepHours7d: number | null;
  avgHuaweiScore7d: number | null;
  fatiguedDays7d: number;
  hoursSpread7d: number | null;
  tips: SleepAdviceItem[];
}

export interface SevenDayDaySummary {
  date: string;
  trained: boolean;
  muscles: string[];
  gainedGrams: number;
  sleepHours: number;
  huaweiSleepScore?: number;
  recoveryPercentage: number;
  isFatigued: boolean;
  weightKg?: number;
}

export interface SevenDayTrainingSummary {
  startDate: string;
  endDate: string;
  workoutDays7d: number;
  restDays7d: number;
  totalGained7dGrams: number;
  avgSleepHours7d: number | null;
  avgHuaweiScore7d: number | null;
  fatiguedDays7d: number;
  muscleFrequency: Record<string, number>;
  days: SevenDayDaySummary[];
}

export type AiReadinessTier = 'peak' | 'good' | 'moderate' | 'fatigued';

export interface AiReadinessResult {
  score: number; // 0-100
  tier: AiReadinessTier;
  diagnosisHeadline: string;
  diagnosisDetail: string;
  adaptationSummary: string;
  factors: {
    sleepScore: number | null;
    avgSleepHours48h: number | null;
    avgFreshness48h: number | null;
    rhrScore: number | null;
    latestRestingHr: number | null;
    avgRestingHr14d: number | null;
    rhrDeltaBpm: number | null;
    acwrScore: number | null;
    acwr: number | null;
    streakScore: number;
    consecutiveTrainingDays: number;
    highStepsLegFatigue: boolean;
    recentSteps24h: number | null;
  };
}

export interface AdaptedExerciseItem {
  exerciseTitle: string;
  originalSets: number;
  originalWeightKg: number;
  originalRepsLabel: string;
  adaptedSets: number;
  adaptedWeightKg: number;
  adaptedRepsText: string;
  targetRpeText: string;
  adjustmentNote: string;
}

export interface AdaptedWorkoutPlan {
  routineTitle: string;
  readinessScore: number;
  modeLabel: string;
  exercises: AdaptedExerciseItem[];
}

export interface DiscoveredPattern {
  id: string;
  title: string;
  category: string;
  hasEnoughData: boolean;
  collectedSamples: number;
  requiredSamples: number;
  progressLabel: string;
  insightText: string;
  evidenceText: string;
  impactDirection: 'positive' | 'caution' | 'neutral';
}

export type WorkoutGeneratorGoal =
  | 'strength'
  | 'hypertrophy'
  | 'quick_40'
  | 'recovery_deload';

export interface GeneratedWorkoutExercise {
  exerciseTitle: string;
  targetMuscleLabel: string;
  sets: number;
  repsText: string;
  recommendedWeightKg: number | null;
  restSeconds: number;
  reason: string;
  isFromUserHistory: boolean;
}

export interface GeneratedWorkoutPlan {
  goal: WorkoutGeneratorGoal;
  goalLabel: string;
  estimatedMinutes: number;
  focusSummary: string;
  exercises: GeneratedWorkoutExercise[];
}

export type CoachChatIntent =
  | 'goal_environment_progress'
  | 'train_heavy_today'
  | 'stagnation_plateau'
  | 'exercise_add_swap'
  | 'deload_check'
  | 'strength_weight_cardio_balance'
  | 'lagging_muscle'
  | 'caloric_balance'
  | 'neat_steps'
  | 'general_status';

export interface CoachChatResponse {
  id: string;
  question: string;
  intent: CoachChatIntent;
  headline: string;
  analysis: string;
  metrics: string[];
  actionSteps: string[];
}

export type DetailedPrimaryFocus =
  | 'hypertrophy'
  | 'recomp'
  | 'fat_loss'
  | 'strength'
  | 'health_longevity';

export type RoutineActivityLevel = 'sitting' | 'mixed' | 'standing_walking';

export type PreferredGymWindow =
  | 'morning'
  | 'midday'
  | 'afternoon'
  | 'evening'
  | 'flexible';

export type EnergyPeakWindow = 'morning' | 'afternoon' | 'evening';

export type TrainsFastedOrFed = 'fasted' | 'light_snack' | 'full_meal';

export type WeekendStyle =
  | 'same_as_weekday'
  | 'more_flexible_gym'
  | 'active_walks_rest';

export interface RoutineWorkOrStudyBlock {
  label: string;
  start: string;
  end: string;
  activityLevel: RoutineActivityLevel;
}

export interface DeepInterviewAnswer {
  stage: string;
  questionId: string;
  question: string;
  answer: string;
}

export interface DetailedGoalsAndRoutineProfile {
  // 1. Конкретни, измерими цели
  goals: {
    primaryFocus: DetailedPrimaryFocus;
    dailyStepsTarget: number;
    minStepsFloor: number;
    workoutsPerWeekTarget: number;
    preferredWorkoutDays: string[];
    workoutDurationMinutes: number;
    gymCommuteOneWayMinutes: number;
    targetSleepHours: number;
    targetWeightKg?: number;
    targetBodyFatPercent?: number;
    targetSkeletalMuscleKg?: number;
    targetDeadlineDate?: string;
    customGoalStatements: string[];
  };

  // 2. Реален делничен и уикенд график
  routine: {
    weekdayWakeTime: string;
    weekdayBedTime: string;
    weekendWakeTime: string;
    weekendBedTime: string;
    workOrStudyBlocks: RoutineWorkOrStudyBlock[];
    fixedObligationsNote?: string;
    preferredGymWindow: PreferredGymWindow;
    gymAvoidCrowdHours?: string;
    energyPeakWindow: EnergyPeakWindow;
    energyCrashTime?: string;
    mealsPerDay: number;
    firstMealTime: string;
    lastMealTime: string;
    trainsFastedOrFed: TrainsFastedOrFed;
    caffeineHabitNote?: string;
    walkingOpportunities: string[];
    biggestObstacles: string[];
    weekendStyle: WeekendStyle;
  };

  // 3. История и резюме от дълбокото AI интервю
  interviewCompletedAt?: string;
  interviewAnswers: DeepInterviewAnswer[];
  aiMasterBlueprintSummaryBg?: string;
}

export type DailyExecutionDayType =
  | 'auto'
  | 'weekday'
  | 'weekend'
  | 'busy_day'
  | 'recovery_day';

export type DailyScheduleBlockCategory =
  | 'morning'
  | 'work_focus'
  | 'walk_steps'
  | 'workout'
  | 'nutrition'
  | 'recovery_sleep'
  | 'site_checkin';

export interface DailyScheduleBlock {
  id: string;
  startTime: string;
  endTime: string;
  title: string;
  category: DailyScheduleBlockCategory;
  details: string;
  stepsEst?: number;
  targetModuleId?: string;
}

export interface DailyExecutionState {
  date: string;
  dayType: DailyExecutionDayType;
  completedBlockIds: string[];
  customAdjustmentsNote?: string;
  aiAdjustedScheduleBlocks?: DailyScheduleBlock[];
}

export interface WorkspaceFolder {
  id: string;
  title: string;
  icon?: string;
  collapsedByDefault?: boolean; // при true папката стартира сгъната и НЕ монтира модулите вътре до отваряне
  columns?: 1 | 2;              // подредба вътре в папката (1 или 2 колони)
  moduleIds: string[];          // точен ред на модулите в папката
}

export interface WorkspaceTab {
  id: string;
  title: string;
  icon: string;
  hidden?: boolean;             // скрит таб (не се показва в менюто и модулите му не се зареждат)
  folders: WorkspaceFolder[];
}

export interface WorkspaceLayoutPreset {
  id: string;
  name: string;
  savedAt: string;
  tabs: WorkspaceTab[];
  hiddenModuleIds: string[];
  customTitles?: Record<string, string>;
  moduleSizes?: Record<string, 'full' | 'half'>;
}

export interface WorkspaceLayoutConfig {
  version: number;
  defaultTabId?: string;
  uiDensity?: 'normal' | 'compact';
  sidebarVisibleByDefault?: boolean;
  tabs: WorkspaceTab[];
  hiddenModuleIds: string[];              // скрити модули — НЕ се монтират и НЕ пускат фонови процеси
  customTitles?: Record<string, string>;  // ръчно преименувани модули
  moduleSizes?: Record<string, 'full' | 'half'>; // цяла или половин ширина
  presets?: WorkspaceLayoutPreset[];
}

export type RecycleBinCategory =
  | 'workspace_tab'
  | 'workspace_folder'
  | 'workspace_preset'
  | 'brain_rule'
  | 'codex_rule'
  | 'decision_log'
  | 'experiment'
  | 'coach_protocol'
  | 'other_record';

export interface RecycleBinEntry {
  trashId: string;
  category: RecycleBinCategory;
  title: string;                 // четимо име на български за списъка в кошчето
  subtitle?: string;             // кратко описание (напр. „Папка от таб Днес • 4 модула“)
  deletedAt: string;             // ISO дата
  originalParentId?: string;     // напр. tabId за изтрита папка или път за възстановяване
  originalIndex?: number;
  payload: unknown;              // оригиналният лек обект за 100% точно възстановяване
}

export interface SiteRecycleBinConfig {
  retentionDays: 7 | 30 | 90 | 0; // по подразбиране 30 (0 = никога не чисти автоматично)
  entries: RecycleBinEntry[];
}



