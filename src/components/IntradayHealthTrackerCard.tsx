import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  HeartPulse,
  MessageSquare,
  Pill,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Thermometer,
  Trash2,
  TrendingDown,
  TrendingUp,
  Minus,
} from 'lucide-react';
import type {
  AiModelSelection,
  ApiQuotaState,
  DailyBiometricLog,
  HevyWorkout,
  IllnessEpisode,
  IntradayHealthCheckin,
  IntradayHealthSource,
  IntradayHealthTrend,
  LocalBrainRule,
} from '../types/fitness';
import {
  QUICK_ACTION_MED_CHIPS,
  QUICK_SYMPTOM_CHIPS,
  evaluateTreatmentSafety,
  extractCheckinFromChatMessage,
  formatIntradayHealthContextBlock,
  formatTimeHm,
  generateLocalBrowserHealthReply,
  summarizeIntradayTimeline,
} from '../utils/vitalsChatSync';
import {
  computeVitalsBaselines,
  extractLatestVitalsSnapshot,
} from '../utils/vitalsTriageEngine';
import {
  GeminiApiError,
  callGeminiWaterfallText,
  recordCoachQuotaRequest,
  setCoachQuotaCooldown,
} from '../utils/liveAiCoach';
import { AiAnswerSourceFooter } from './AiMessageMetaBar';
import { AiModelSelectorBar } from './AiModelSelectorBar';

interface IntradayHealthTrackerCardProps {
  todayKey: string;
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  illnessEpisodes?: IllnessEpisode[];
  intradayHealthCheckins: IntradayHealthCheckin[];
  localBrainRules?: LocalBrainRule[];
  geminiApiKey?: string;
  aiModelSelection?: AiModelSelection;
  apiQuotaState?: ApiQuotaState;
  onSaveIntradayHealthCheckins: (next: IntradayHealthCheckin[]) => Promise<void>;
  onSaveAiModelSelection?: (next: AiModelSelection) => Promise<void>;
  onSaveApiQuotaState?: (next: ApiQuotaState) => Promise<void>;
  onHandoffToLiveCoach?: (promptText: string) => void;
  geminiApiEnabled?: boolean;
}

interface DaytimeChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestampHm: string;
  engineLabel?: string;
  usedApi?: boolean;
  modelName?: string;
  switchedFromModel?: string;
  fallbackUsed?: boolean;
  autoLoggedSummary?: string;
}

const SOURCE_LABEL_BG: Record<IntradayHealthSource, string> = {
  quick_bar: 'Бърз чекин',
  chat_auto: 'От чат',
  triage: 'Vitals триаж',
};

const QUICK_CHAT_PROMPTS: string[] = [
  'Чувствам се по-зле, какво да променя?',
  'Мога ли да пия още парацетамол?',
  'Мога ли да тренирам утре?',
  'Оцени динамиката ми днес',
];

function parseOptFloat(raw: string): number | undefined {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function renderFormattedMessageText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const isItalicLine =
      line.length > 2 && line.startsWith('_') && line.endsWith('_');
    const cleanLine = isItalicLine ? line.slice(1, -1) : line;
    const parts = cleanLine.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span
        key={lineIdx}
        className={
          isItalicLine
            ? 'block text-[11px] italic text-slate-400'
            : 'block'
        }
      >
        {parts.length === 0 || (parts.length === 1 && parts[0] === '')
          ? '\u00A0'
          : parts.map((part, pIdx) =>
              part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
                <strong key={pIdx} className="font-semibold text-white">
                  {part.slice(2, -2)}
                </strong>
              ) : (
                <React.Fragment key={pIdx}>{part}</React.Fragment>
              ),
            )}
      </span>
    );
  });
}

export function IntradayHealthTrackerCard({
  todayKey,
  dailyLogs,
  hevyWorkouts,
  illnessEpisodes = [],
  intradayHealthCheckins,
  localBrainRules = [],
  geminiApiKey = '',
  aiModelSelection,
  apiQuotaState,
  onSaveIntradayHealthCheckins,
  onSaveAiModelSelection,
  onSaveApiQuotaState,
  onHandoffToLiveCoach,
  geminiApiEnabled = true,
}: IntradayHealthTrackerCardProps) {
  // Quick Check-in Bar state
  const [trend, setTrend] = useState<IntradayHealthTrend>('same');
  const [feelingScore, setFeelingScore] = useState<number>(6);
  const [tempStr, setTempStr] = useState('');
  const [rhrStr, setRhrStr] = useState('');
  const [spo2Str, setSpo2Str] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [selectedMeds, setSelectedMeds] = useState<string[]>([]);
  const [customNote, setCustomNote] = useState('');
  const [savingCheckin, setSavingCheckin] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  // Daytime Treatment Chat state
  const hasApiKey = geminiApiEnabled && geminiApiKey.trim().length > 0;
  const [chatEngine, setChatEngine] = useState<'local' | 'gemini'>(
    hasApiKey ? 'gemini' : 'local',
  );
  const effectiveChatEngine: 'local' | 'gemini' = geminiApiEnabled
    ? chatEngine
    : 'local';
  const [autoLogFromChat, setAutoLogFromChat] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<DaytimeChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [lastCandidateSafetyText, setLastCandidateSafetyText] = useState('');

  const todayCheckins = useMemo(
    () =>
      [...intradayHealthCheckins]
        .filter((c) => c.date === todayKey)
        .sort((a, b) => a.timestampIso.localeCompare(b.timestampIso)),
    [intradayHealthCheckins, todayKey],
  );

  const summary = useMemo(
    () => summarizeIntradayTimeline(intradayHealthCheckins, todayKey),
    [intradayHealthCheckins, todayKey],
  );

  const vitalsSnapshot = useMemo(
    () => extractLatestVitalsSnapshot(dailyLogs, todayKey),
    [dailyLogs, todayKey],
  );

  const baselines = useMemo(
    () => computeVitalsBaselines(dailyLogs, hevyWorkouts, todayKey),
    [dailyLogs, hevyWorkouts, todayKey],
  );

  // Live safety evaluation combines recorded check-ins + currently selected meds/note + latest chat candidate
  const safetyReport = useMemo(() => {
    const candidateItems: string[] = [
      ...selectedMeds,
      ...(customNote.trim() ? [customNote.trim()] : []),
      ...(chatInput.trim() ? [chatInput.trim()] : []),
      ...(lastCandidateSafetyText ? [lastCandidateSafetyText] : []),
    ];
    return evaluateTreatmentSafety(intradayHealthCheckins, candidateItems);
  }, [intradayHealthCheckins, selectedMeds, customNote, chatInput, lastCandidateSafetyText]);

  function toggleSymptom(id: string) {
    setSelectedSymptoms((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleMed(id: string) {
    setSelectedMeds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSaveQuickCheckin(e: React.FormEvent) {
    e.preventDefault();
    if (savingCheckin) return;

    const tempVal = parseOptFloat(tempStr);
    const rhrVal = parseOptFloat(rhrStr);
    const spo2Val = parseOptFloat(spo2Str);
    const nowIso = new Date().toISOString();

    const entry: IntradayHealthCheckin = {
      id: `ihc_${todayKey}_${Date.now().toString(36)}`,
      timestampIso: nowIso,
      date: todayKey,
      trend,
      feelingScore1to10: feelingScore,
      ...(tempVal !== undefined && tempVal >= 34 && tempVal <= 43
        ? { tempC: Math.round(tempVal * 10) / 10 }
        : {}),
      ...(rhrVal !== undefined && rhrVal >= 30 && rhrVal <= 220
        ? { rhr: Math.round(rhrVal) }
        : {}),
      ...(spo2Val !== undefined && spo2Val >= 70 && spo2Val <= 100
        ? { spo2Percent: Math.round(spo2Val) }
        : {}),
      symptoms: selectedSymptoms,
      takenActionsOrMeds: selectedMeds,
      ...(customNote.trim() ? { note: customNote.trim().slice(0, 500) } : {}),
      source: 'quick_bar',
    };

    setSavingCheckin(true);
    try {
      await onSaveIntradayHealthCheckins([...intradayHealthCheckins, entry]);
      setTempStr('');
      setRhrStr('');
      setSpo2Str('');
      setSelectedSymptoms([]);
      setSelectedMeds([]);
      setCustomNote('');
      setSaveToast(`Чекинът в ${formatTimeHm(nowIso)} е записан в базата.`);
      window.setTimeout(() => setSaveToast(null), 3500);
    } finally {
      setSavingCheckin(false);
    }
  }

  async function handleDeleteCheckin(id: string) {
    const next = intradayHealthCheckins.filter((c) => c.id !== id);
    await onSaveIntradayHealthCheckins(next);
  }

  async function handleSendChatMessage(overridePrompt?: string) {
    const text = (overridePrompt ?? chatInput).trim();
    if (!text || chatLoading) return;

    const nowIso = new Date().toISOString();
    const nowHm = formatTimeHm(nowIso);
    setChatInput('');
    setLastCandidateSafetyText(text);

    // 1. Optional auto-extraction of daytime check-in from chat
    let updatedCheckins = intradayHealthCheckins;
    let autoLoggedSummary: string | undefined;

    if (autoLogFromChat) {
      const extracted = extractCheckinFromChatMessage(text, nowIso, todayKey);
      if (extracted.shouldLog) {
        updatedCheckins = [...intradayHealthCheckins, extracted.checkin];
        await onSaveIntradayHealthCheckins(updatedCheckins);
        autoLoggedSummary = `Авто-записан чекин (${nowHm}): ${extracted.matchedSignals.slice(0, 4).join(' • ')}`;
      }
    }

    const userMsg: DaytimeChatMessage = {
      id: `u_${Date.now().toString(36)}`,
      role: 'user',
      text,
      timestampHm: nowHm,
      autoLoggedSummary,
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatLoading(true);

    try {
      const useGemini = geminiApiEnabled && effectiveChatEngine === 'gemini' && hasApiKey;
      if (!useGemini) {
        const localResult = generateLocalBrowserHealthReply({
          userMessage: text,
          vitalsSnapshot,
          baselines,
          intradayCheckins: updatedCheckins,
          illnessEpisodes,
          localBrainRules,
          todayKey,
        });
        setChatMessages([
          ...nextHistory,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: localResult.answerBg,
            timestampHm: formatTimeHm(new Date().toISOString()),
            engineLabel: 'Локален браузърен мозък (0 API)',
            usedApi: false,
          },
        ]);
        return;
      }

      // Built-in Gemini API path (strictly NO google_search, respects aiModelRegistry + quotaTracker + 503/429 fallback)
      const safetyNow = evaluateTreatmentSafety(updatedCheckins, text);
      const intradayBlock = formatIntradayHealthContextBlock(
        updatedCheckins,
        todayKey,
        700,
      );
      const systemInstruction = [
        'Ти си спортен лекар и здравен асистент през деня. Пиши кратко, ясно и практично на естествен български език.',
        'КРИТИЧНИ ПРАВИЛА ЗА БЕЗОПАСНОСТ:',
        '1. НИКОГА не предписвай антибиотици или рецептурни лекарства.',
        '2. Проверявай стриктно за дублирани активни съставки (напр. Парацетамол + Тайлол Хот / Фервекс / Колдрекс; Ибупрофен + Аспирин) и интервалите между приемите.',
        '3. При температура >= 39°C, SpO2 < 94%, задух, болка в гърдите или прогресивно влошаване насочвай към лекар.',
        '',
        `ДНЕШНИ VITALS: RHR ${vitalsSnapshot.restingHr ?? 'няма'} bpm (14д делта ${baselines.rhrDeltaBpm ?? 'няма'}), HRV ${vitalsSnapshot.hrv ?? 'няма'} ms (спад ${baselines.hrvDropPercent ?? 'няма'}%), Сън ${vitalsSnapshot.sleepHours ?? 'няма'} ч, Темп ${vitalsSnapshot.bodyTempC ?? 'няма'}°C, SpO2 ${vitalsSnapshot.spo2Percent ?? 'няма'}%.`,
        intradayBlock || 'Няма предходни почасови чекини днес.',
        safetyNow.alerts.length > 0
          ? `АКТИВНИ СИГНАЛИ ЗА БЕЗОПАСНОСТ (ЗАДЪЛЖИТЕЛНО КОМЕНТИРАЙ ПЪРВО): ${safetyNow.alerts.map((a) => `${a.titleBg} — ${a.detailBg}`).join(' | ')}`
          : 'Няма активни сигнали за лекарствени конфликти.',
      ].join('\n');

      const contents = nextHistory.slice(-8).map((m) => ({
        role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
        parts: [{ text: m.text }],
      }));

      try {
        const result = await callGeminiWaterfallText({
          apiKey: geminiApiKey.trim(),
          systemInstruction,
          contents,
          modelSelection: aiModelSelection,
          apiQuotaState,
          onQuotaStateChange: (next) => {
            void onSaveApiQuotaState?.(next);
          },
          generationConfig: { temperature: 0.35 },
        });
        recordCoachQuotaRequest();
        const switchNote = result.switchedFromModel
          ? `\n\n_(Превключен модел при лимит: избран ${result.switchedFromModel} → превключен на ${result.modelName})_`
          : '';
        setChatMessages([
          ...nextHistory,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: `${result.text}${switchNote}`,
            timestampHm: formatTimeHm(new Date().toISOString()),
            engineLabel: `Gemini API · ${result.modelName}`,
            usedApi: true,
            modelName: result.modelName,
            switchedFromModel: result.switchedFromModel,
            fallbackUsed: result.fallbackUsed,
          },
        ]);
      } catch (err) {
        if (
          err instanceof GeminiApiError &&
          (err.httpStatus === 429 || err.apiStatus === 'RESOURCE_EXHAUSTED')
        ) {
          setCoachQuotaCooldown(err.retryAfterSeconds ?? 60);
        }
        const localFallback = generateLocalBrowserHealthReply({
          userMessage: text,
          vitalsSnapshot,
          baselines,
          intradayCheckins: updatedCheckins,
          illnessEpisodes,
          localBrainRules,
          todayKey,
        });
        setChatMessages([
          ...nextHistory,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: `${localFallback.answerBg}\n\n_(Gemini API временно не е наличен — отговорихме безопасно с локалния браузърен мозък.)_`,
            timestampHm: formatTimeHm(new Date().toISOString()),
            engineLabel: 'Локален резервен мозък (0 API)',
            usedApi: false,
          },
        ]);
      }
    } finally {
      setChatLoading(false);
    }
  }

  function handleOpenInLiveCoach() {
    if (!onHandoffToLiveCoach) return;
    const block = formatIntradayHealthContextBlock(
      intradayHealthCheckins,
      todayKey,
      650,
    );
    const prompt = block
      ? `Оцени почасовото ми състояние и безопасността на лечението днес:\n${block}\nКакво да променя за следващите 6 часа и кога е безопасно да тренирам?`
      : 'Провери днешните ми Vitals (RHR, HRV, сън, температура) и дай план как да се възстановя най-бързо днес.';
    onHandoffToLiveCoach(prompt);
  }

  return (
    <section
      data-module-id="intraday-health-chat"
      data-testid="intraday-health-tracker"
      className="rounded-2xl border border-sky-500/25 bg-[#0F141F] p-4 sm:p-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-300">
              <HeartPulse className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-base font-bold text-white sm:text-lg">
              Почасов здравен чекин &amp; Чат за лечение
            </h2>
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              {geminiApiEnabled ? '100% локално + Gemini API' : '100% локално (0 API)'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Проследявай симптомите, температурата и приетите лекарства през деня. Системата следи за дублирани активни съставки (OTC) и синхронизира с Vitals и AI Коуча.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="intraday-count-badge"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141B27] px-2.5 py-1.5 text-xs font-medium text-slate-200 tabular-nums"
          >
            <Clock className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span>{summary.count} чекина днес</span>
          </span>
          {onHandoffToLiveCoach && (
            <button
              type="button"
              onClick={handleOpenInLiveCoach}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25"
            >
              <span>Продължи в AI Коуч (Live)</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Live Summary Strip when check-ins exist */}
      {summary.count > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#141B27] px-3 py-2 text-xs text-slate-200 tabular-nums">
          {summary.tempTrajectoryBg && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/5 px-2 py-1">
              <Thermometer className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>{summary.tempTrajectoryBg}</span>
            </span>
          )}
          {summary.feelingTrajectoryBg && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/5 px-2 py-1">
              <Activity className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>Усещане: {summary.feelingTrajectoryBg}</span>
            </span>
          )}
          {summary.uniqueActionsOrMedsToday.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/5 px-2 py-1">
              <Pill className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>Прието днес: {summary.uniqueActionsOrMedsToday.join(', ')}</span>
            </span>
          )}
        </div>
      )}

      {/* Live OTC Treatment Safety & Red-Flag Banner */}
      {safetyReport.alerts.length > 0 && (
        <div
          role="alert"
          data-testid="intraday-safety-banner"
          className="mt-4 space-y-2"
        >
          {safetyReport.alerts.map((alert) => {
            const isDanger = alert.severity === 'danger';
            return (
              <div
                key={alert.id}
                className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                  isDanger
                    ? 'border-rose-500/45 bg-rose-950/50 text-rose-100'
                    : 'border-amber-500/40 bg-amber-950/40 text-amber-100'
                }`}
              >
                {isDanger ? (
                  <ShieldAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-0.5">
                  <p className="font-semibold">{alert.titleBg}</p>
                  <p className="text-[11px] leading-relaxed opacity-90">
                    {alert.detailBg}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Two-column layout: Left = Quick Check-in + Hourly Timeline, Right = Interactive Treatment Chat */}
      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: Quick Check-in Bar & Today's Timeline */}
        <div className="space-y-4 lg:col-span-6">
          <form
            onSubmit={handleSaveQuickCheckin}
            className="space-y-3.5 rounded-xl border border-white/10 bg-[#141B27] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                1. Бърз чекин сега
              </h3>
              {saveToast && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{saveToast}</span>
                </span>
              )}
            </div>

            {/* Trend buttons */}
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-slate-400">
                Как се променя състоянието ти?
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'better' as const,
                      label: 'По-добре',
                      icon: TrendingUp,
                      activeClass:
                        'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
                    },
                    {
                      id: 'same' as const,
                      label: 'Същото',
                      icon: Minus,
                      activeClass:
                        'border-sky-400/60 bg-sky-500/20 text-sky-200',
                    },
                    {
                      id: 'worse' as const,
                      label: 'По-зле',
                      icon: TrendingDown,
                      activeClass:
                        'border-rose-400/60 bg-rose-500/20 text-rose-200',
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = trend === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTrend(item.id)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? item.activeClass
                          : 'border-white/10 bg-[#0F141F] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Feeling 1-10 scale */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-400">
                  Самочувствие (1 = много зле, 10 = напълно добре)
                </span>
                <span className="font-bold text-white tabular-nums">
                  {feelingScore}/10
                </span>
              </div>
              <div className="grid grid-cols-10 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                  const active = feelingScore === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      aria-label={`Самочувствие ${num} от 10`}
                      aria-pressed={active}
                      onClick={() => setFeelingScore(num)}
                      className={`h-8 rounded-md border text-xs font-semibold tabular-nums transition-colors ${
                        active
                          ? num <= 4
                            ? 'border-rose-400 bg-rose-500/25 text-rose-100'
                            : num <= 7
                              ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                              : 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                          : 'border-white/10 bg-[#0F141F] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick numeric vitals */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label
                  htmlFor="intraday-temp-input"
                  className="mb-1 block text-[11px] font-medium text-slate-400"
                >
                  Темп. (°C)
                </label>
                <input
                  id="intraday-temp-input"
                  type="text"
                  inputMode="decimal"
                  placeholder="напр. 37.8"
                  value={tempStr}
                  onChange={(e) => setTempStr(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 tabular-nums focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="intraday-rhr-input"
                  className="mb-1 block text-[11px] font-medium text-slate-400"
                >
                  Пулс (bpm)
                </label>
                <input
                  id="intraday-rhr-input"
                  type="text"
                  inputMode="numeric"
                  placeholder="напр. 82"
                  value={rhrStr}
                  onChange={(e) => setRhrStr(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 tabular-nums focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="intraday-spo2-input"
                  className="mb-1 block text-[11px] font-medium text-slate-400"
                >
                  SpO2 (%)
                </label>
                <input
                  id="intraday-spo2-input"
                  type="text"
                  inputMode="numeric"
                  placeholder="напр. 98"
                  value={spo2Str}
                  onChange={(e) => setSpo2Str(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0F141F] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 tabular-nums focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Symptoms chips */}
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-slate-400">
                Симптоми в момента
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_SYMPTOM_CHIPS.map((chip) => {
                  const active = selectedSymptoms.includes(chip.id);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleSymptom(chip.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                          : 'border-white/10 bg-[#0F141F] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Taken actions / OTC meds chips */}
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-slate-400">
                Приети мерки / лекарства (OTC)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_ACTION_MED_CHIPS.map((chip) => {
                  const active = selectedMeds.includes(chip.id);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleMed(chip.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                          : 'border-white/10 bg-[#0F141F] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Note + Save */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <label htmlFor="intraday-note-input" className="sr-only">
                Бележка как се чувстваш
              </label>
              <input
                id="intraday-note-input"
                type="text"
                placeholder="Кратко как се чувстваш или друго лекарство…"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                className="flex-1 rounded-lg border border-white/15 bg-[#0F141F] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                data-testid="intraday-save-checkin-btn"
                disabled={savingCheckin}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-60 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{savingCheckin ? 'Запис…' : 'Запиши чекин'}</span>
              </button>
            </div>
          </form>

          {/* Today's Hourly Timeline */}
          <div className="rounded-xl border border-white/10 bg-[#141B27] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Почасова хронология днес ({todayKey})
              </h3>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {todayCheckins.length} записа
              </span>
            </div>

            {todayCheckins.length === 0 ? (
              <p className="rounded-lg border border-dashed border-white/10 bg-[#0F141F] px-3 py-4 text-center text-xs text-slate-400">
                Нямаш почасови чекини днес. Запиши бърз чекин горе или просто напиши в чата как се чувстваш.
              </p>
            ) : (
              <div
                data-testid="intraday-timeline-list"
                className="max-h-64 space-y-2 overflow-y-auto pr-1"
              >
                {[...todayCheckins].reverse().map((ci) => {
                  const hm = formatTimeHm(ci.timestampIso);
                  const trendBadge =
                    ci.trend === 'better'
                      ? { text: 'По-добре', cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' }
                      : ci.trend === 'worse'
                        ? { text: 'По-зле', cls: 'text-rose-300 bg-rose-500/15 border-rose-500/30' }
                        : ci.trend === 'same'
                          ? { text: 'Същото', cls: 'text-sky-300 bg-sky-500/15 border-sky-500/30' }
                          : null;

                  return (
                    <div
                      key={ci.id}
                      className="rounded-lg border border-white/10 bg-[#0F141F] p-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                          <span className="font-bold text-white">{hm}</span>
                          <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300">
                            {SOURCE_LABEL_BG[ci.source]}
                          </span>
                          {trendBadge && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${trendBadge.cls}`}
                            >
                              {trendBadge.text}
                            </span>
                          )}
                          {ci.feelingScore1to10 !== undefined && (
                            <span className="font-semibold text-slate-200">
                              {ci.feelingScore1to10}/10
                            </span>
                          )}
                          {ci.tempC !== undefined && (
                            <span className="font-semibold text-amber-300">
                              {ci.tempC.toFixed(1)}°C
                            </span>
                          )}
                          {ci.rhr !== undefined && (
                            <span className="text-slate-300">RHR {ci.rhr}</span>
                          )}
                          {ci.spo2Percent !== undefined && (
                            <span className="text-sky-300">
                              SpO2 {ci.spo2Percent}%
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`Изтрий чекин ${hm}`}
                          onClick={() => void handleDeleteCheckin(ci.id)}
                          className="rounded p-1 text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      {(ci.symptoms.length > 0 || ci.takenActionsOrMeds.length > 0) && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {ci.symptoms.map((sym) => (
                            <span
                              key={sym}
                              className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200"
                            >
                              {sym}
                            </span>
                          ))}
                          {ci.takenActionsOrMeds.map((med) => (
                            <span
                              key={med}
                              className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-200"
                            >
                              {med}
                            </span>
                          ))}
                        </div>
                      )}

                      {ci.note && (
                        <p className="mt-1 text-[11px] text-slate-400">
                          {ci.note}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Interactive Daytime Treatment Chat */}
        <div className="flex flex-col rounded-xl border border-white/10 bg-[#141B27] p-3.5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-1.5">
              <MessageSquare className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                2. Интерактивен чат за лечение
              </h3>
            </div>

            {/* Engine selector: 100% Local Browser Brain vs Built-in Gemini API */}
            <div className="inline-flex rounded-lg border border-white/10 bg-[#0F141F] p-0.5">
              <button
                type="button"
                aria-pressed={effectiveChatEngine === 'local'}
                onClick={() => setChatEngine('local')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  effectiveChatEngine === 'local'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Brain className="h-3 w-3" aria-hidden="true" />
                <span>Локален мозък (0 API)</span>
              </button>
              {geminiApiEnabled && (
                <button
                  type="button"
                  aria-pressed={effectiveChatEngine === 'gemini'}
                  disabled={!hasApiKey}
                  title={
                    hasApiKey
                      ? 'Използвай вградения Gemini API с избрания модел'
                      : 'Въведи Gemini API ключ в таб „AI Коуч & Система“, за да активираш'
                  }
                  onClick={() => setChatEngine('gemini')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                    effectiveChatEngine === 'gemini'
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>Вграден Gemini API</span>
                </button>
              )}
            </div>
          </div>

          {/* Model selector when Gemini API mode is active */}
          {geminiApiEnabled && effectiveChatEngine === 'gemini' && hasApiKey && onSaveAiModelSelection && (
            <div className="mt-2.5">
              <AiModelSelectorBar
                geminiApiKey={geminiApiKey}
                modelSelection={aiModelSelection}
                apiQuotaState={apiQuotaState}
                onSaveModelSelection={onSaveAiModelSelection}
                compact
              />
            </div>
          )}

          {/* Auto-log toggle */}
          <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
            <input
              type="checkbox"
              checked={autoLogFromChat}
              onChange={(e) => setAutoLogFromChat(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-white/25 bg-[#0F141F] text-sky-500 focus:ring-sky-500"
            />
            <span>
              Авто-записвай симптоми, температура и лекарства от чата в хронологията
            </span>
          </label>

          {/* Chat Messages */}
          <div
            data-testid="intraday-chat-messages"
            className="mt-3 flex-1 space-y-2.5 overflow-y-auto rounded-lg border border-white/10 bg-[#0F141F] p-3 min-h-[360px] max-h-[580px]"
          >
            {chatMessages.length === 0 ? (
              <div className="flex h-full flex-col justify-center space-y-3 py-4 text-center">
                <p className="text-xs text-slate-300">
                  Напиши как се чувстваш сега (напр.{' '}
                  <span className="text-sky-300">
                    „38.1 температура, боли ме гърлото, пих чай — мога ли да пия Тайлол Хот?“
                  </span>
                  ).
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {QUICK_CHAT_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSendChatMessage(prompt)}
                      className="rounded-lg border border-white/10 bg-[#141B27] px-2.5 py-1.5 text-[11px] text-slate-300 transition-colors hover:border-sky-400/40 hover:text-white"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'ml-6 border border-sky-500/30 bg-sky-500/15 text-slate-100'
                      : 'mr-4 border border-white/10 bg-[#141B27] text-slate-200'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span className="font-semibold">
                      {msg.role === 'user' ? 'Ти' : msg.engineLabel ?? 'Здравен асистент'}
                    </span>
                    <span className="tabular-nums">{msg.timestampHm}</span>
                  </div>
                  <div className="space-y-0.5">
                    {renderFormattedMessageText(msg.text)}
                  </div>
                  {msg.autoLoggedSummary && (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>{msg.autoLoggedSummary}</span>
                    </p>
                  )}
                  {msg.role === 'assistant' && (
                    <AiAnswerSourceFooter
                      testId={`intraday-chat-source-footer-${msg.id}`}
                      compact
                      source={msg.usedApi ? 'api' : 'local_db'}
                      modelName={msg.usedApi ? msg.modelName : undefined}
                      switchedFromModel={msg.switchedFromModel}
                      fallbackUsed={msg.fallbackUsed}
                      detailText={
                        msg.usedApi
                          ? undefined
                          : 'Vitals + почасови чекини + OTC проверка'
                      }
                    />
                  )}
                </div>
              ))
            )}
            {chatLoading && (
              <div className="rounded-xl border border-white/10 bg-[#141B27] px-3 py-2 text-xs text-slate-400">
                Анализирам симптомите, Vitals и безопасността на приема…
              </div>
            )}
          </div>

          {/* Chat Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendChatMessage();
            }}
            className="mt-2.5 flex gap-2"
          >
            <label htmlFor="intraday-chat-input" className="sr-only">
              Напиши как се чувстваш или попитай за лечението
            </label>
            <input
              id="intraday-chat-input"
              data-testid="intraday-chat-input"
              type="text"
              placeholder="Напиши как се чувстваш, темп., или попитай за лекарство…"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              className="flex-1 rounded-lg border border-white/15 bg-[#0F141F] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              data-testid="intraday-chat-send-btn"
              disabled={chatLoading || !chatInput.trim()}
              aria-label="Изпрати съобщение в чата за лечение"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Изпрати</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
