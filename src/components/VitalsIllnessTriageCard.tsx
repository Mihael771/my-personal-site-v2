import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  HeartPulse,
  Loader2,
  MessageSquare,
  Pill,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Thermometer,
} from 'lucide-react';
import type {
  AiModelSelection,
  ApiQuotaState,
  DailyBiometricLog,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  LocalBrainRule,
} from '../types/fitness';
import { resolveExternalGeminiTargetUrl } from '../utils/liveAiCoach';
import { AiAnswerSourceFooter } from './AiMessageMetaBar';
import { AiModelSelectorBar } from './AiModelSelectorBar';
import {
  askVitalsFollowUpChat,
  fetchAdaptiveFollowUpQuestions,
  fetchFinalVitalsAssessment,
} from '../utils/vitalsAiApi';
import {
  INITIAL_SYMPTOM_CHIPS,
  type AdaptiveFollowUpResponse,
  type FinalVitalsAssessment,
  type VitalsChatTurn,
  type VitalsQaAnswer,
  type VitalsSnapshot,
  buildVitalsExternalGeminiPacket,
  computeVitalsBaselines,
  extractLatestVitalsSnapshot,
} from '../utils/vitalsTriageEngine';

interface VitalsIllnessTriageCardProps {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  todayKey: string;
  geminiApiKey?: string;
  externalGeminiFitnessUrl?: string;
  aiModelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  intradayHealthCheckins?: IntradayHealthCheckin[];
  illnessEpisodes?: IllnessEpisode[];
  localBrainRules?: LocalBrainRule[];
  onSaveAiModelSelection?: (next: AiModelSelection) => Promise<void> | void;
  onSaveApiQuotaState?: (next: ApiQuotaState) => Promise<void> | void;
  onSaveIllnessEpisode: (episode: IllnessEpisode) => Promise<void>;
  onAddIntradayCheckin?: (entry: IntradayHealthCheckin) => Promise<void>;
  onOpenVitalsMonitor?: () => void;
  geminiApiEnabled?: boolean;
  geminiBridgeEnabled?: boolean;
}

type TriageStep = 'input' | 'questions' | 'result';

function parseOptNum(raw: string): number | undefined {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function toStr(val: number | undefined): string {
  return val !== undefined && Number.isFinite(val) ? String(val) : '';
}

function formatDeltaBadge(
  delta: number | null,
  unit: string,
  higherIsWorse: boolean,
): { text: string; tone: string } | null {
  if (delta === null || !Number.isFinite(delta)) return null;
  const sign = delta > 0 ? '+' : '';
  const rounded = Math.round(delta * 10) / 10;
  const isAlert = higherIsWorse ? rounded >= 2 : rounded <= -2;
  const tone = isAlert
    ? 'text-amber-300 bg-amber-500/15 border-amber-400/30'
    : 'text-slate-300 bg-slate-800/80 border-slate-700/80';
  return { text: `${sign}${rounded}${unit} vs 14д`, tone };
}

export function VitalsIllnessTriageCard({
  dailyLogs,
  hevyWorkouts,
  todayKey,
  geminiApiKey,
  externalGeminiFitnessUrl,
  aiModelSelection,
  apiQuotaState,
  intradayHealthCheckins = [],
  illnessEpisodes = [],
  localBrainRules = [],
  onSaveAiModelSelection,
  onSaveApiQuotaState,
  onSaveIllnessEpisode,
  onAddIntradayCheckin,
  onOpenVitalsMonitor,
  geminiApiEnabled = true,
  geminiBridgeEnabled = true,
}: VitalsIllnessTriageCardProps) {
  const effectiveGeminiApiKey = geminiApiEnabled ? (geminiApiKey ?? '') : '';
  const latestSnapshot = useMemo(
    () => extractLatestVitalsSnapshot(dailyLogs, todayKey),
    [dailyLogs, todayKey],
  );

  const [step, setStep] = useState<TriageStep>('input');

  // Screen 1 editable Vitals state (auto-filled from latest log)
  const [rhrStr, setRhrStr] = useState(() => toStr(latestSnapshot.restingHr));
  const [hrvStr, setHrvStr] = useState(() => toStr(latestSnapshot.hrv));
  const [sleepStr, setSleepStr] = useState(() => toStr(latestSnapshot.sleepHours));
  const [tempStr, setTempStr] = useState(() => toStr(latestSnapshot.bodyTempC));
  const [spo2Str, setSpo2Str] = useState(() => toStr(latestSnapshot.spo2Percent));
  const [respStr, setRespStr] = useState(() => toStr(latestSnapshot.respiratoryRate));
  const [bpSysStr, setBpSysStr] = useState(() => toStr(latestSnapshot.bloodPressureSys));
  const [bpDiaStr, setBpDiaStr] = useState(() => toStr(latestSnapshot.bloodPressureDia));
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [freeNote, setFreeNote] = useState(() => latestSnapshot.vitalFeelingNote ?? '');
  const [userEditedVitals, setUserEditedVitals] = useState(false);

  // Sync auto-filled vitals when dailyLogs change (unless user already manually edited inside triage)
  useEffect(() => {
    if (userEditedVitals || step !== 'input') return;
    setRhrStr(toStr(latestSnapshot.restingHr));
    setHrvStr(toStr(latestSnapshot.hrv));
    setSleepStr(toStr(latestSnapshot.sleepHours));
    setTempStr(toStr(latestSnapshot.bodyTempC));
    setSpo2Str(toStr(latestSnapshot.spo2Percent));
    setRespStr(toStr(latestSnapshot.respiratoryRate));
    setBpSysStr(toStr(latestSnapshot.bloodPressureSys));
    setBpDiaStr(toStr(latestSnapshot.bloodPressureDia));
    if (latestSnapshot.vitalFeelingNote && !freeNote) {
      setFreeNote(latestSnapshot.vitalFeelingNote);
    }
  }, [latestSnapshot, userEditedVitals, step]);

  // Screen 2 state
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionsData, setQuestionsData] = useState<AdaptiveFollowUpResponse | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string[]>>({});
  const [customDetails, setCustomDetails] = useState<Record<string, string>>({});

  // Screen 3 state
  const [loadingAssessment, setLoadingAssessment] = useState(false);
  const [assessment, setAssessment] = useState<FinalVitalsAssessment | null>(null);
  const [episodeSavedId, setEpisodeSavedId] = useState<string | null>(null);
  const [savingEpisode, setSavingEpisode] = useState(false);
  const [bridgeToast, setBridgeToast] = useState<string | null>(null);

  // Mini-chat state
  const [chatHistory, setChatHistory] = useState<VitalsChatTurn[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  const currentVitalsSnapshot: VitalsSnapshot = useMemo(
    () => ({
      date: todayKey,
      restingHr: parseOptNum(rhrStr),
      hrv: parseOptNum(hrvStr),
      sleepHours: parseOptNum(sleepStr),
      bodyTempC: parseOptNum(tempStr),
      spo2Percent: parseOptNum(spo2Str),
      respiratoryRate: parseOptNum(respStr),
      bloodPressureSys: parseOptNum(bpSysStr),
      bloodPressureDia: parseOptNum(bpDiaStr),
      skinTempDeviationC: latestSnapshot.skinTempDeviationC,
      vitalFeelingNote: freeNote.trim() || undefined,
      lastCaffeineTime: latestSnapshot.lastCaffeineTime,
      lastNicotineTime: latestSnapshot.lastNicotineTime,
      vascularStressors: latestSnapshot.vascularStressors,
    }),
    [
      todayKey,
      rhrStr,
      hrvStr,
      sleepStr,
      tempStr,
      spo2Str,
      respStr,
      bpSysStr,
      bpDiaStr,
      latestSnapshot.skinTempDeviationC,
      latestSnapshot.lastCaffeineTime,
      latestSnapshot.lastNicotineTime,
      latestSnapshot.vascularStressors,
      freeNote,
    ],
  );

  const baselines = useMemo(
    () => computeVitalsBaselines(dailyLogs, hevyWorkouts, todayKey, currentVitalsSnapshot),
    [dailyLogs, hevyWorkouts, todayKey, currentVitalsSnapshot],
  );

  const currentQaAnswers: VitalsQaAnswer[] = useMemo(() => {
    if (!questionsData) return [];
    return questionsData.questions.map((q) => ({
      questionId: q.id,
      question: q.question,
      selectedOptions: selectedAnswers[q.id] ?? [],
      customDetail: customDetails[q.id]?.trim() || undefined,
    }));
  }, [questionsData, selectedAnswers, customDetails]);

  const externalGeminiTargetUrl = useMemo(
    () => resolveExternalGeminiTargetUrl(externalGeminiFitnessUrl),
    [externalGeminiFitnessUrl],
  );

  function toggleSymptom(symptom: string) {
    setSelectedSymptoms((prev) =>
      prev.includes(symptom) ? prev.filter((s) => s !== symptom) : [...prev, symptom],
    );
  }

  function handleSelectOption(questionId: string, option: string, allowMultiSelect?: boolean) {
    setSelectedAnswers((prev) => {
      const existing = prev[questionId] ?? [];
      if (allowMultiSelect) {
        const next = existing.includes(option)
          ? existing.filter((o) => o !== option)
          : [...existing, option];
        return { ...prev, [questionId]: next };
      }
      return {
        ...prev,
        [questionId]: existing.includes(option) ? [] : [option],
      };
    });
  }

  async function handleStartStep1Analyze() {
    setLoadingQuestions(true);
    try {
      const response = await fetchAdaptiveFollowUpQuestions(
        currentVitalsSnapshot,
        baselines,
        selectedSymptoms,
        freeNote,
        {
          apiKey: effectiveGeminiApiKey,
          modelSelection: aiModelSelection,
          apiQuotaState,
          intradayHealthCheckins,
          illnessEpisodes,
          localBrainRules,
          onQuotaStateChange: (next) => {
            void onSaveApiQuotaState?.(next);
          },
        },
      );
      setQuestionsData(response);
      setSelectedAnswers({});
      setCustomDetails({});
      setAssessment(null);
      setEpisodeSavedId(null);
      setChatHistory([]);
      setStep('questions');
    } finally {
      setLoadingQuestions(false);
    }
  }

  async function handleFetchFinalAssessment() {
    setLoadingAssessment(true);
    try {
      const result = await fetchFinalVitalsAssessment(
        currentVitalsSnapshot,
        baselines,
        selectedSymptoms,
        freeNote,
        currentQaAnswers,
        {
          apiKey: effectiveGeminiApiKey,
          modelSelection: aiModelSelection,
          apiQuotaState,
          intradayHealthCheckins,
          illnessEpisodes,
          localBrainRules,
          onQuotaStateChange: (next) => {
            void onSaveApiQuotaState?.(next);
          },
        },
      );
      setAssessment(result);
      setEpisodeSavedId(null);
      setChatHistory([]);
      setStep('result');
    } finally {
      setLoadingAssessment(false);
    }
  }

  async function handleSendFollowUpChat(customPrompt?: string) {
    if (!assessment || chatLoading) return;
    const textToSend = (customPrompt ?? chatInput).trim();
    if (!textToSend) return;

    const userTurn: VitalsChatTurn = {
      role: 'user',
      text: textToSend,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...chatHistory, userTurn];
    setChatHistory(nextHistory);
    setChatInput('');
    setChatLoading(true);

    try {
      const reply = await askVitalsFollowUpChat(
        {
          vitalsSnapshot: currentVitalsSnapshot,
          baselines,
          initialSymptoms: selectedSymptoms,
          freeNote,
          qaAnswers: currentQaAnswers,
          assessment,
        },
        chatHistory,
        textToSend,
        {
          apiKey: effectiveGeminiApiKey,
          modelSelection: aiModelSelection,
          apiQuotaState,
          intradayHealthCheckins,
          illnessEpisodes,
          localBrainRules,
          onQuotaStateChange: (next) => {
            void onSaveApiQuotaState?.(next);
          },
        },
      );
      setChatHistory([
        ...nextHistory,
        {
          role: 'assistant',
          text: reply.fallbackNoticeBg
            ? `${reply.answerBg}\n\n${reply.fallbackNoticeBg}`
            : reply.answerBg,
          modelName: reply.modelName,
          source: reply.source,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  async function handleSaveEpisode() {
    if (!assessment || savingEpisode) return;
    setSavingEpisode(true);
    try {
      const severityGuess = assessment.redFlags.triggered
        ? 8
        : assessment.primaryClassification === 'illness'
          ? 6
          : 4;
      const episode: IllnessEpisode = {
        id: `ep_${todayKey}_${Date.now().toString(36)}`,
        startDate: todayKey,
        status: 'active',
        primaryClassification: assessment.primaryClassification,
        ...(currentVitalsSnapshot.bodyTempC !== undefined
          ? { peakTempC: currentVitalsSnapshot.bodyTempC }
          : {}),
        summary: assessment.verdictTitleBg.slice(0, 380),
        symptoms:
          selectedSymptoms.length > 0
            ? selectedSymptoms
            : freeNote.trim()
              ? [freeNote.trim().slice(0, 70)]
              : ['Обща умора'],
        dailyCheckins: [
          {
            date: todayKey,
            severity1to10: severityGuess,
            ...(currentVitalsSnapshot.bodyTempC !== undefined
              ? { tempC: currentVitalsSnapshot.bodyTempC }
              : {}),
            ...(currentVitalsSnapshot.restingHr !== undefined
              ? { rhr: Math.round(currentVitalsSnapshot.restingHr) }
              : {}),
            ...(currentVitalsSnapshot.hrv !== undefined
              ? { hrv: Math.round(currentVitalsSnapshot.hrv) }
              : {}),
            note: freeNote.trim() || assessment.verdictTitleBg.slice(0, 220),
          },
        ],
        estimatedRecoveryDays: Math.max(
          1,
          Math.round(
            (assessment.recoveryTimeline.estimatedDaysMin +
              assessment.recoveryTimeline.estimatedDaysMax) /
              2,
          ),
        ),
      };
      await onSaveIllnessEpisode(episode);
      if (onAddIntradayCheckin) {
        const feelingGuess = Math.max(1, Math.min(10, 11 - severityGuess));
        await onAddIntradayCheckin({
          id: `ihc_triage_${todayKey}_${Date.now().toString(36)}`,
          timestampIso: new Date().toISOString(),
          date: todayKey,
          feelingScore1to10: feelingGuess,
          ...(currentVitalsSnapshot.bodyTempC !== undefined
            ? { tempC: currentVitalsSnapshot.bodyTempC }
            : {}),
          ...(currentVitalsSnapshot.restingHr !== undefined
            ? { rhr: Math.round(currentVitalsSnapshot.restingHr) }
            : {}),
          ...(currentVitalsSnapshot.spo2Percent !== undefined
            ? { spo2Percent: Math.round(currentVitalsSnapshot.spo2Percent) }
            : {}),
          symptoms: selectedSymptoms,
          takenActionsOrMeds: [],
          note: `Vitals триаж: ${assessment.verdictTitleBg.slice(0, 220)}`,
          source: 'triage',
        });
      }
      setEpisodeSavedId(episode.id);
    } finally {
      setSavingEpisode(false);
    }
  }

  async function handleCopyExternalGeminiPacket() {
    const packet = buildVitalsExternalGeminiPacket({
      vitals: currentVitalsSnapshot,
      baselines,
      symptoms: selectedSymptoms,
      freeNote,
      qaAnswers: currentQaAnswers,
      assessment,
    });
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(packet);
      } else {
        const el = document.createElement('textarea');
        el.value = packet;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setBridgeToast('Пълният преглед е копиран! Натисни Ctrl+V в отворения Gemini Pro чат.');
    } catch {
      setBridgeToast('Отвори Gemini Pro и постави данните от прегледа.');
    }
    window.setTimeout(() => setBridgeToast(null), 5500);
  }

  function handleResetWizard() {
    setStep('input');
    setQuestionsData(null);
    setAssessment(null);
    setSelectedAnswers({});
    setCustomDetails({});
    setChatHistory([]);
    setEpisodeSavedId(null);
  }

  const rhrBadge = formatDeltaBadge(baselines.rhrDeltaBpm, ' bpm', true);
  const hrvBadge =
    baselines.hrvDropPercent !== null
      ? {
          text: `${baselines.hrvDropPercent > 0 ? '-' : '+'}${Math.abs(Math.round(baselines.hrvDropPercent))}% vs 14д`,
          tone:
            baselines.hrvDropPercent >= 15
              ? 'text-amber-300 bg-amber-500/15 border-amber-400/30'
              : 'text-slate-300 bg-slate-800/80 border-slate-700/80',
        }
      : null;
  const tempBadge = formatDeltaBadge(baselines.tempDelta, '°C', true);
  const respBadge = formatDeltaBadge(baselines.respRateDelta, '/мин', true);

  return (
    <section
      data-module-id="vitals-illness-triage"
      id="vitals-illness-triage"
      aria-labelledby="vitals-triage-heading"
      className="rounded-3xl border border-cyan-500/30 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-cyan-950/30 p-5 sm:p-6 shadow-xl shadow-slate-950/50"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/30 bg-cyan-500/15 text-cyan-300">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="vitals-triage-heading"
                className="text-lg sm:text-xl font-bold text-white tracking-tight"
              >
                🩺 AI Vitals Преглед: Болен или недоспал?
              </h2>
              <span className="rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                {step === 'input'
                  ? 'Стъпка 1 от 3'
                  : step === 'questions'
                    ? 'Стъпка 2 от 3'
                    : 'Стъпка 3 от 3'}
              </span>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">
              Сравнява днешните ти Vitals с личната ти 14-дневна база, задава точни уточняващи
              въпроси и дава план за възстановяване, зала и OTC грижа.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {step !== 'input' && (
            <button
              type="button"
              onClick={handleResetWizard}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700/80 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Нов преглед
            </button>
          )}
          {onOpenVitalsMonitor && (
            <button
              type="button"
              onClick={onOpenVitalsMonitor}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-800/70 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:border-cyan-400/40 hover:bg-slate-800 transition-colors"
            >
              <Activity className="h-3.5 w-3.5" />
              14д Монитор
            </button>
          )}
        </div>
      </div>

      {/* Избор на Gemini AI модел + оставаща квота за Vitals прегледа (или 100% локален 0 API режим) */}
      {geminiApiEnabled && onSaveAiModelSelection ? (
        <div className="mb-5">
          <AiModelSelectorBar
            modelSelection={aiModelSelection}
            apiQuotaState={apiQuotaState}
            geminiApiKey={geminiApiKey}
            compact
            testIdPrefix="vitals-ai-model"
            onSaveModelSelection={onSaveAiModelSelection}
          />
        </div>
      ) : !geminiApiEnabled ? (
        <div
          data-testid="vitals-local-zero-api-banner"
          className="mb-5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-100"
        >
          100% Локален режим (0 API) — Gemini API е изключен от Контролния център. Vitals триажът и уточняващите въпроси работят изцяло локално в браузъра.
        </div>
      ) : null}

      {/* SCREEN 1: Vitals + Initial Symptoms */}
      {step === 'input' && (
        <div className="space-y-5" data-testid="vitals-triage-screen-1">
          {/* Auto-filled Vitals Grid */}
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Днешни Vitals (попълнени автоматично, можеш да промениш)
              </h3>
              {baselines.sleepDebt3DaysHours !== null && baselines.sleepDebt3DaysHours > 0 && (
                <span className="rounded-lg border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-200">
                  3д сънен дълг: {baselines.sleepDebt3DaysHours.toFixed(1)} ч
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* RHR */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-950/60 p-3">
                <label
                  htmlFor="triage-rhr"
                  className="block text-[11px] font-semibold text-slate-400 mb-1"
                >
                  Пулс в покой (RHR)
                </label>
                <div className="flex items-baseline gap-1">
                  <input
                    id="triage-rhr"
                    type="number"
                    inputMode="decimal"
                    step="1"
                    placeholder="56"
                    value={rhrStr}
                    onChange={(e) => {
                      setUserEditedVitals(true);
                      setRhrStr(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400 shrink-0">bpm</span>
                </div>
                {rhrBadge && (
                  <span
                    className={`mt-1.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${rhrBadge.tone}`}
                  >
                    {rhrBadge.text}
                  </span>
                )}
              </div>

              {/* HRV */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-950/60 p-3">
                <label
                  htmlFor="triage-hrv"
                  className="block text-[11px] font-semibold text-slate-400 mb-1"
                >
                  HRV (ms)
                </label>
                <div className="flex items-baseline gap-1">
                  <input
                    id="triage-hrv"
                    type="number"
                    inputMode="decimal"
                    step="1"
                    placeholder="62"
                    value={hrvStr}
                    onChange={(e) => {
                      setUserEditedVitals(true);
                      setHrvStr(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400 shrink-0">ms</span>
                </div>
                {hrvBadge && (
                  <span
                    className={`mt-1.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${hrvBadge.tone}`}
                  >
                    {hrvBadge.text}
                  </span>
                )}
              </div>

              {/* Sleep */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-950/60 p-3">
                <label
                  htmlFor="triage-sleep"
                  className="block text-[11px] font-semibold text-slate-400 mb-1"
                >
                  Сън (часове)
                </label>
                <div className="flex items-baseline gap-1">
                  <input
                    id="triage-sleep"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    placeholder="7.5"
                    value={sleepStr}
                    onChange={(e) => {
                      setUserEditedVitals(true);
                      setSleepStr(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400 shrink-0">ч</span>
                </div>
                {baselines.sleepHours.avg14d !== null && (
                  <span className="mt-1.5 inline-block rounded-md border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                    14д ср.: {baselines.sleepHours.avg14d.toFixed(1)}ч
                  </span>
                )}
              </div>

              {/* Body Temp */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-950/60 p-3">
                <label
                  htmlFor="triage-temp"
                  className="block text-[11px] font-semibold text-slate-400 mb-1"
                >
                  Температура (°C)
                </label>
                <div className="flex items-baseline gap-1">
                  <input
                    id="triage-temp"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    placeholder="36.6"
                    value={tempStr}
                    onChange={(e) => {
                      setUserEditedVitals(true);
                      setTempStr(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400 shrink-0">°C</span>
                </div>
                {tempBadge && (
                  <span
                    className={`mt-1.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${tempBadge.tone}`}
                  >
                    {tempBadge.text}
                  </span>
                )}
              </div>

              {/* SpO2 */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-950/60 p-3">
                <label
                  htmlFor="triage-spo2"
                  className="block text-[11px] font-semibold text-slate-400 mb-1"
                >
                  Кислород SpO2 (%)
                </label>
                <div className="flex items-baseline gap-1">
                  <input
                    id="triage-spo2"
                    type="number"
                    inputMode="numeric"
                    step="1"
                    placeholder="98"
                    value={spo2Str}
                    onChange={(e) => {
                      setUserEditedVitals(true);
                      setSpo2Str(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400 shrink-0">%</span>
                </div>
              </div>

              {/* Respiratory Rate */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-950/60 p-3">
                <label
                  htmlFor="triage-resp"
                  className="block text-[11px] font-semibold text-slate-400 mb-1"
                >
                  Дишане (/мин)
                </label>
                <div className="flex items-baseline gap-1">
                  <input
                    id="triage-resp"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    placeholder="14"
                    value={respStr}
                    onChange={(e) => {
                      setUserEditedVitals(true);
                      setRespStr(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400 shrink-0">/мин</span>
                </div>
                {respBadge && (
                  <span
                    className={`mt-1.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${respBadge.tone}`}
                  >
                    {respBadge.text}
                  </span>
                )}
              </div>

              {/* Blood Pressure */}
              <div className="col-span-2 rounded-2xl border border-slate-700/70 bg-slate-950/60 p-3">
                <span className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Кръвно налягане (опционално, mmHg)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    aria-label="Систолично кръвно налягане"
                    type="number"
                    inputMode="numeric"
                    placeholder="120"
                    value={bpSysStr}
                    onChange={(e) => {
                      setUserEditedVitals(true);
                      setBpSysStr(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <span className="text-slate-400 font-bold">/</span>
                  <input
                    aria-label="Диастолично кръвно налягане"
                    type="number"
                    inputMode="numeric"
                    placeholder="80"
                    value={bpDiaStr}
                    onChange={(e) => {
                      setUserEditedVitals(true);
                      setBpDiaStr(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400 shrink-0">mmHg</span>
                </div>
              </div>
            </div>
          </div>

          {/* Initial Symptoms Chips */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Какво усещаш днес? (избери всички подходящи)
            </p>
            <div className="flex flex-wrap gap-2">
              {INITIAL_SYMPTOM_CHIPS.map((symptom) => {
                const active = selectedSymptoms.includes(symptom);
                return (
                  <button
                    key={symptom}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleSymptom(symptom)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100 shadow-sm shadow-cyan-500/20'
                        : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {active ? '✓ ' : ''}
                    {symptom}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1-sentence free note */}
          <div>
            <label
              htmlFor="triage-free-note"
              className="block mb-1.5 text-xs font-semibold text-slate-300"
            >
              С 1 изречение: как се чувстваш? (опционално)
            </label>
            <input
              id="triage-free-note"
              type="text"
              maxLength={240}
              placeholder="Напр.: Събудих се с тежка глава и леко драскане в гърлото след тежка тренировка вчера..."
              value={freeNote}
              onChange={(e) => setFreeNote(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          {/* Primary CTA */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-400">
              {!geminiApiEnabled
                ? '100% локален режим (0 API) — анализът и въпросите се изчисляват директно от твоята 14-дневна база без външни заявки.'
                : effectiveGeminiApiKey.trim()
                  ? 'Свързан с твоя Gemini API ключ (безплатен режим + автоматичен fallback).'
                  : 'Без API ключ: ще използва локалния резервен режим.'}
            </p>
            <button
              type="button"
              onClick={handleStartStep1Analyze}
              disabled={loadingQuestions}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-sky-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-60 transition-all cursor-pointer"
            >
              {loadingQuestions ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Анализирам Vitals и подготвям въпроси...
                </>
              ) : (
                <>🔍 Анализирай и задай уточняващи въпроси (AI)</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* SCREEN 2: Dynamic AI Follow-Up Questions */}
      {step === 'questions' && questionsData && (
        <div className="space-y-4" data-testid="vitals-triage-screen-2">
          {/* Initial Observation */}
          <div className="rounded-2xl border border-cyan-400/30 bg-cyan-500/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-200">
                <Sparkles className="h-3.5 w-3.5" />
                Първо впечатление от числата
              </span>
              <span className="rounded-md border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                {questionsData.source === 'gemini'
                  ? `✨ Gemini: ${questionsData.modelName}`
                  : '🛡️ Локален резервен режим'}
              </span>
            </div>
            <p className="text-sm text-slate-100 leading-relaxed">
              {questionsData.initialObservationBg}
            </p>
            {questionsData.fallbackNoticeBg && (
              <p className="mt-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {questionsData.fallbackNoticeBg}
              </p>
            )}
            <AiAnswerSourceFooter
              testId="vitals-step2-source-footer"
              compact
              source={questionsData.source === 'gemini' ? 'api' : 'local_db'}
              modelName={questionsData.source === 'gemini' ? questionsData.modelName : undefined}
              detailText={
                questionsData.source === 'gemini'
                  ? 'Адаптивни Vitals въпроси'
                  : '14д Vitals база + клинични правила'
              }
            />
          </div>

          {/* Question Cards */}
          <div className="space-y-3">
            {questionsData.questions.map((q, idx) => {
              const chosen = selectedAnswers[q.id] ?? [];
              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-slate-700/80 bg-slate-950/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">
                      {idx + 1}. {q.question}
                    </h3>
                    <span className="rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                      {q.whyAsking}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt) => {
                      const active = chosen.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectOption(q.id, opt, q.allowMultiSelect)}
                          className={`text-left rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-medium transition-all ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/20 text-white'
                              : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    aria-label={`Друго или добави детайл за въпрос ${idx + 1}`}
                    placeholder="Друго / добави детайл (опционално)..."
                    value={customDetails[q.id] ?? ''}
                    onChange={(e) =>
                      setCustomDetails((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              );
            })}
          </div>

          {/* Step 2 Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setStep('input')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Назад към Vitals
            </button>
            <button
              type="button"
              onClick={handleFetchFinalAssessment}
              disabled={loadingAssessment}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-60 transition-all cursor-pointer"
            >
              {loadingAssessment ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Изготвям диагноза и план...
                </>
              ) : (
                <>✅ Готово — кажи ми какво ми е и какво да правя</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* SCREEN 3: Structured Assessment Result + Mini-Chat + Save/Export */}
      {step === 'result' && assessment && (
        <div className="space-y-4" data-testid="vitals-triage-screen-3">
          {/* Model badge + fallback notice */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold ${
                assessment.source === 'gemini'
                  ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-100'
                  : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {assessment.source === 'gemini'
                ? `Използван API · Gemini: ${assessment.modelName}`
                : 'От собствената база данни (0 API)'}
            </span>
            <button
              type="button"
              onClick={() => setStep('questions')}
              className="text-xs font-semibold text-slate-400 hover:text-cyan-300 transition-colors"
            >
              ← Промени отговорите
            </button>
          </div>

          {assessment.fallbackNoticeBg && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
              {assessment.fallbackNoticeBg}
            </div>
          )}

          {/* RED FLAGS BLOCK */}
          {assessment.redFlags.triggered && (
            <div
              role="alert"
              className="rounded-2xl border-2 border-rose-500/70 bg-rose-950/60 p-4 space-y-2"
            >
              <div className="flex items-center gap-2 text-rose-200 font-bold text-sm">
                <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0" />
                {assessment.redFlags.urgency === 'urgent_now'
                  ? '🚨 ВНИМАНИЕ: Потърси спешна медицинска помощ / лекар веднага'
                  : '⚠️ Внимание: Налични са признаци за лекарски преглед'}
              </div>
              <ul className="space-y-1 text-xs sm:text-sm text-rose-100 list-disc pl-5">
                {assessment.redFlags.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Verdict & 3 Probability Bars */}
          <div className="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                {assessment.verdictTitleBg}
              </h3>
              <p className="mt-2 text-sm text-slate-200 leading-relaxed">
                {assessment.whyExplanationBg}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Illness */}
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3">
                <div className="flex items-center justify-between text-xs font-bold text-rose-200 mb-1.5">
                  <span>🦠 Болест</span>
                  <span>{assessment.probabilities.illnessPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-rose-400 transition-all"
                    style={{ width: `${assessment.probabilities.illnessPct}%` }}
                  />
                </div>
              </div>

              {/* Sleep Debt */}
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3">
                <div className="flex items-center justify-between text-xs font-bold text-sky-200 mb-1.5">
                  <span>😴 Недоспиване</span>
                  <span>{assessment.probabilities.sleepDebtPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-400 transition-all"
                    style={{ width: `${assessment.probabilities.sleepDebtPct}%` }}
                  />
                </div>
              </div>

              {/* Overtraining */}
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                <div className="flex items-center justify-between text-xs font-bold text-amber-200 mb-1.5">
                  <span>🏋️ Претренираност</span>
                  <span>{assessment.probabilities.overtrainingPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all"
                    style={{ width: `${assessment.probabilities.overtrainingPct}%` }}
                  />
                </div>
              </div>
            </div>

            <AiAnswerSourceFooter
              testId="vitals-step3-source-footer"
              source={assessment.source === 'gemini' ? 'api' : 'local_db'}
              modelName={assessment.source === 'gemini' ? assessment.modelName : undefined}
              detailText={
                assessment.source === 'gemini'
                  ? 'Vitals диагноза и план за възстановяване'
                  : 'Локален Vitals триаж двигател · 14д база'
              }
            />
          </div>

          {/* 3 Clean Action Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Card 1: Non-Medication + Gym */}
            <div className="rounded-2xl border border-emerald-500/25 bg-slate-950/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-emerald-200 flex items-center gap-1.5">
                  <HeartPulse className="h-4 w-4 text-emerald-400" />
                  🌿 Без лекарства + Зала
                </h4>
                <span
                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                    assessment.gymRecommendation.status === 'train_light'
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                      : assessment.gymRecommendation.status === 'walk_only'
                        ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                        : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                  }`}
                >
                  {assessment.gymRecommendation.status === 'train_light'
                    ? '🟢 Леко'
                    : assessment.gymRecommendation.status === 'walk_only'
                      ? '🟡 Само разходка'
                      : '🔴 Пълна почивка'}
                </span>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-1">
                <p className="font-bold text-white">{assessment.gymRecommendation.headline}</p>
                <p className="text-slate-300">
                  <span className="font-semibold text-slate-200">Връщане към зала: </span>
                  {assessment.gymRecommendation.returnCriteria}
                </p>
              </div>

              <ul className="space-y-2 text-xs text-slate-200">
                {assessment.nonMedicationPlan.map((stepItem, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{stepItem}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Card 2: OTC Medication Guidance */}
            <div className="rounded-2xl border border-sky-500/25 bg-slate-950/70 p-4 space-y-3">
              <h4 className="text-sm font-bold text-sky-200 flex items-center gap-1.5">
                <Pill className="h-4 w-4 text-sky-400" />
                💊 Лекарства без рецепта (OTC)
              </h4>

              <p className="text-xs text-slate-200 leading-relaxed rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                {assessment.otcMedicationGuidance.summaryNote}
              </p>

              {assessment.otcMedicationGuidance.items.length > 0 && (
                <div className="space-y-2.5">
                  {assessment.otcMedicationGuidance.items.map((item, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1 text-xs"
                    >
                      <p className="font-bold text-white">{item.symptom}</p>
                      <p className="text-slate-200">{item.optionsBg}</p>
                      <p className="text-[11px] text-amber-200/90 flex items-start gap-1">
                        <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5 text-amber-400" />
                        <span>{item.cautionBg}</span>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Card 3: Recovery Timeline */}
            <div className="rounded-2xl border border-violet-500/25 bg-slate-950/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-violet-200 flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-violet-400" />
                  ⏳ След колко време ще мине
                </h4>
                <span className="rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-xs font-bold text-violet-100">
                  {assessment.recoveryTimeline.estimatedDaysMin}–
                  {assessment.recoveryTimeline.estimatedDaysMax} дни
                </span>
              </div>

              <p className="text-xs text-slate-200 leading-relaxed">
                {assessment.recoveryTimeline.summaryBg}
              </p>

              {assessment.recoveryTimeline.dayByDay.length > 0 && (
                <div className="space-y-2">
                  {assessment.recoveryTimeline.dayByDay.map((d, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-xs"
                    >
                      <span className="font-bold text-violet-200">{d.dayLabel}: </span>
                      <span className="text-slate-200">{d.expectedBg}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-2.5 text-[11px] text-cyan-100 flex items-start gap-1.5">
                <Thermometer className="h-3.5 w-3.5 text-cyan-300 shrink-0 mt-0.5" />
                <span>
                  Обективен сигнал „Здрав“: 24–48 ч без температура + RHR до +3 bpm от 14д базата и
                  възстановяващ се HRV.
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Follow-Up Mini-Chat */}
          <div className="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5 text-cyan-400" />
              Попитай още по този преглед
            </h4>

            {/* Quick Suggested Prompts */}
            {assessment.suggestedFollowUpPrompts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {assessment.suggestedFollowUpPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={chatLoading}
                    onClick={() => handleSendFollowUpChat(prompt)}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400/50 hover:text-white transition-colors disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {/* Chat Turns */}
            {chatHistory.length > 0 && (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {chatHistory.map((turn, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl p-3 text-xs leading-relaxed ${
                      turn.role === 'user'
                        ? 'ml-8 bg-cyan-500/15 border border-cyan-400/30 text-cyan-50'
                        : 'mr-6 bg-slate-900 border border-slate-700/80 text-slate-200'
                    }`}
                  >
                    {turn.role === 'assistant' && turn.modelName && (
                      <div className="mb-1 text-[10px] font-semibold text-cyan-300">
                        {turn.modelName}
                      </div>
                    )}
                    <p className="whitespace-pre-line">{turn.text}</p>
                    {turn.role === 'assistant' && (
                      <AiAnswerSourceFooter
                        testId={`vitals-chat-source-footer-${idx}`}
                        compact
                        source={
                          turn.source === 'gemini' ||
                          (turn.source === undefined &&
                            Boolean(turn.modelName) &&
                            !/локален|local/i.test(turn.modelName ?? ''))
                            ? 'api'
                            : 'local_db'
                        }
                        modelName={
                          turn.source === 'gemini' ? turn.modelName : undefined
                        }
                        detailText={
                          turn.source === 'gemini'
                            ? undefined
                            : 'Vitals база + локални правила'
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Input Row */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendFollowUpChat();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                aria-label="Допълнителен въпрос по прегледа"
                placeholder="Попитай напр. „Мога ли да пия витамин C и магнезий?“..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={chatLoading}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                aria-label="Изпрати допълнителен въпрос"
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors"
              >
                {chatLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Питай
              </button>
            </form>
          </div>

          {/* Bottom 2 Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveEpisode}
                disabled={savingEpisode || Boolean(episodeSavedId)}
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all ${
                  episodeSavedId
                    ? 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-md shadow-emerald-500/20'
                }`}
              >
                {savingEpisode ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {episodeSavedId
                  ? 'Записано! Следи в 14д Vitals Монитор'
                  : '📌 Запиши и следи възстановяването ден по ден'}
              </button>

              {episodeSavedId && onOpenVitalsMonitor && (
                <button
                  type="button"
                  onClick={onOpenVitalsMonitor}
                  className="rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition-colors"
                >
                  Отвори Vitals Монитор →
                </button>
              )}
            </div>

            {geminiBridgeEnabled && (
              <a
                href={externalGeminiTargetUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  void handleCopyExternalGeminiPacket();
                }}
                className="inline-flex items-center gap-2 rounded-2xl border border-indigo-400/40 bg-indigo-500/15 px-4 py-2.5 text-xs sm:text-sm font-bold text-indigo-100 hover:bg-indigo-500/25 transition-colors"
              >
                <Copy className="h-4 w-4" />
                ✨ Отвори пълния преглед в Gemini Pro (0 API)
                <ExternalLink className="h-3.5 w-3.5 opacity-80" />
              </a>
            )}
          </div>

          {bridgeToast && (
            <p
              role="status"
              className="rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-100"
            >
              {bridgeToast}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
