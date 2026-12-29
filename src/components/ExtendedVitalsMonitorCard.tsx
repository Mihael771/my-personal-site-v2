import { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Droplets,
  HeartPulse,
  PlusCircle,
  Stethoscope,
  Thermometer,
  Wind,
} from 'lucide-react';
import type {
  DailyBiometricLog,
  HevyWorkout,
  IllnessDailyCheckin,
  IllnessEpisode,
  VitalsClassification,
} from '../types/fitness';
import {
  computeVitalsBaselines,
  detectEarlyIllnessWarning,
} from '../utils/vitalsTriageEngine';

interface ExtendedVitalsMonitorCardProps {
  dailyLogs: DailyBiometricLog[];
  hevyWorkouts: HevyWorkout[];
  todayKey: string;
  illnessEpisodes: IllnessEpisode[];
  onUpdateIllnessEpisodes: (nextEpisodes: IllnessEpisode[]) => Promise<void>;
  onOpenTriage?: () => void;
}

const CLASSIFICATION_LABEL_BG: Record<VitalsClassification, string> = {
  illness: '🦠 Инфекция / Настинка',
  sleep_debt: '😴 Недоспиване',
  overtraining: '🏋️ Претренираност',
  mixed: '⚖️ Смесена умора',
};

const STATUS_BADGE: Record<
  IllnessEpisode['status'],
  { label: string; cls: string }
> = {
  active: {
    label: 'Активен',
    cls: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
  },
  recovering: {
    label: 'Възстановяване',
    cls: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  },
  resolved: {
    label: 'Излекуван',
    cls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  },
};

function parseOptNum(raw: string): number | undefined {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

export function ExtendedVitalsMonitorCard({
  dailyLogs,
  hevyWorkouts,
  todayKey,
  illnessEpisodes,
  onUpdateIllnessEpisodes,
  onOpenTriage,
}: ExtendedVitalsMonitorCardProps) {
  const baselines = useMemo(
    () => computeVitalsBaselines(dailyLogs, hevyWorkouts, todayKey),
    [dailyLogs, hevyWorkouts, todayKey],
  );
  const earlyWarning = useMemo(
    () => detectEarlyIllnessWarning(dailyLogs, todayKey),
    [dailyLogs, todayKey],
  );

  // Inline daily check-in state per episode
  const [checkinEpisodeId, setCheckinEpisodeId] = useState<string | null>(null);
  const [ciSeverity, setCiSeverity] = useState('5');
  const [ciTemp, setCiTemp] = useState('');
  const [ciRhr, setCiRhr] = useState('');
  const [ciHrv, setCiHrv] = useState('');
  const [ciNote, setCiNote] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const todayLog = useMemo(
    () => dailyLogs.find((l) => l.date === todayKey),
    [dailyLogs, todayKey],
  );

  function openCheckinForm(episode: IllnessEpisode) {
    setCheckinEpisodeId(episode.id);
    const lastSev = episode.dailyCheckins[episode.dailyCheckins.length - 1]?.severity1to10 ?? 5;
    setCiSeverity(String(Math.max(1, lastSev - 1)));
    setCiTemp(todayLog?.bodyTempC !== undefined ? String(todayLog.bodyTempC) : '');
    setCiRhr(todayLog?.restingHr !== undefined ? String(todayLog.restingHr) : '');
    setCiHrv(todayLog?.hrv !== undefined ? String(todayLog.hrv) : '');
    setCiNote('');
  }

  async function handleAddDailyCheckin(episodeId: string) {
    setSavingId(episodeId);
    try {
      const severityNum = Math.max(1, Math.min(10, Math.round(Number(ciSeverity) || 5)));
      const tempC = parseOptNum(ciTemp);
      const rhr = parseOptNum(ciRhr);
      const hrv = parseOptNum(ciHrv);
      const newCheckin: IllnessDailyCheckin = {
        date: todayKey,
        severity1to10: severityNum,
        ...(tempC !== undefined ? { tempC } : {}),
        ...(rhr !== undefined ? { rhr: Math.round(rhr) } : {}),
        ...(hrv !== undefined ? { hrv: Math.round(hrv) } : {}),
        ...(ciNote.trim() ? { note: ciNote.trim().slice(0, 260) } : {}),
      };

      const nextEpisodes = illnessEpisodes.map((ep) => {
        if (ep.id !== episodeId) return ep;
        const filtered = ep.dailyCheckins.filter((c) => c.date !== todayKey);
        const nextCheckins = [...filtered, newCheckin].sort((a, b) =>
          a.date.localeCompare(b.date),
        );
        const peakTemp =
          tempC !== undefined
            ? Math.max(ep.peakTempC ?? 0, tempC)
            : ep.peakTempC;
        const nextStatus: IllnessEpisode['status'] =
          ep.status === 'resolved'
            ? 'resolved'
            : severityNum <= 3
              ? 'recovering'
              : 'active';

        return {
          ...ep,
          status: nextStatus,
          ...(peakTemp !== undefined ? { peakTempC: peakTemp } : {}),
          dailyCheckins: nextCheckins,
        };
      });

      await onUpdateIllnessEpisodes(nextEpisodes);
      setCheckinEpisodeId(null);
    } finally {
      setSavingId(null);
    }
  }

  async function handleMarkResolved(episodeId: string) {
    setSavingId(episodeId);
    try {
      const nextEpisodes = illnessEpisodes.map((ep) =>
        ep.id === episodeId
          ? {
              ...ep,
              status: 'resolved' as const,
              endDate: todayKey,
            }
          : ep,
      );
      await onUpdateIllnessEpisodes(nextEpisodes);
      if (checkinEpisodeId === episodeId) {
        setCheckinEpisodeId(null);
      }
    } finally {
      setSavingId(null);
    }
  }

  const bpLatestText =
    baselines.bloodPressureSys.latestValue !== null &&
    baselines.bloodPressureDia.latestValue !== null
      ? `${baselines.bloodPressureSys.latestValue}/${baselines.bloodPressureDia.latestValue}`
      : '—';
  const bpBaseText =
    baselines.bloodPressureSys.avg14d !== null && baselines.bloodPressureDia.avg14d !== null
      ? `${baselines.bloodPressureSys.avg14d}/${baselines.bloodPressureDia.avg14d} mmHg`
      : 'няма 14д база';

  const cards = [
    {
      id: 'rhr',
      label: 'Пулс в покой (RHR)',
      icon: HeartPulse,
      value: baselines.rhr.latestValue !== null ? `${baselines.rhr.latestValue} bpm` : '—',
      baseline:
        baselines.rhr.avg14d !== null ? `14д база: ${baselines.rhr.avg14d} bpm` : 'няма 14д база',
      delta:
        baselines.rhrDeltaBpm !== null
          ? `${baselines.rhrDeltaBpm > 0 ? '+' : ''}${baselines.rhrDeltaBpm} bpm`
          : null,
      alert: baselines.rhrDeltaBpm !== null && baselines.rhrDeltaBpm >= 5,
    },
    {
      id: 'hrv',
      label: 'HRV (Възстановяване)',
      icon: Activity,
      value: baselines.hrv.latestValue !== null ? `${baselines.hrv.latestValue} ms` : '—',
      baseline:
        baselines.hrv.avg14d !== null ? `14д база: ${baselines.hrv.avg14d} ms` : 'няма 14д база',
      delta:
        baselines.hrvDropPercent !== null
          ? `${baselines.hrvDropPercent > 0 ? '-' : '+'}${Math.abs(Math.round(baselines.hrvDropPercent))}%`
          : null,
      alert: baselines.hrvDropPercent !== null && baselines.hrvDropPercent >= 15,
    },
    {
      id: 'temp',
      label: 'Температура',
      icon: Thermometer,
      value:
        baselines.bodyTempC.latestValue !== null
          ? `${baselines.bodyTempC.latestValue.toFixed(1)} °C`
          : '—',
      baseline:
        baselines.bodyTempC.avg14d !== null
          ? `14д база: ${baselines.bodyTempC.avg14d.toFixed(1)} °C`
          : 'Реф.: 36.6 °C',
      delta:
        baselines.tempDelta !== null
          ? `${baselines.tempDelta > 0 ? '+' : ''}${baselines.tempDelta.toFixed(1)} °C`
          : null,
      alert:
        baselines.bodyTempC.latestValue !== null && baselines.bodyTempC.latestValue >= 37.2,
    },
    {
      id: 'spo2',
      label: 'Кислород SpO2',
      icon: Droplets,
      value:
        baselines.spo2Percent.latestValue !== null ? `${baselines.spo2Percent.latestValue}%` : '—',
      baseline:
        baselines.spo2Percent.avg14d !== null
          ? `14д база: ${baselines.spo2Percent.avg14d}%`
          : 'Норма: 95–100%',
      delta:
        baselines.spo2Percent.latestValue !== null
          ? baselines.spo2Percent.latestValue < 95
            ? 'Под норма'
            : 'В норма'
          : null,
      alert:
        baselines.spo2Percent.latestValue !== null && baselines.spo2Percent.latestValue < 95,
    },
    {
      id: 'resp',
      label: 'Дишане (покой/сън)',
      icon: Wind,
      value:
        baselines.respiratoryRate.latestValue !== null
          ? `${baselines.respiratoryRate.latestValue} /мин`
          : '—',
      baseline:
        baselines.respiratoryRate.avg14d !== null
          ? `14д база: ${baselines.respiratoryRate.avg14d} /мин`
          : 'Норма: 12–18 /мин',
      delta:
        baselines.respRateDelta !== null
          ? `${baselines.respRateDelta > 0 ? '+' : ''}${baselines.respRateDelta} /мин`
          : null,
      alert:
        (baselines.respRateDelta !== null && baselines.respRateDelta >= 2) ||
        (baselines.respiratoryRate.latestValue !== null &&
          baselines.respiratoryRate.latestValue >= 20),
    },
    {
      id: 'bp',
      label: 'Кръвно налягане',
      icon: Activity,
      value: bpLatestText !== '—' ? `${bpLatestText} mmHg` : '—',
      baseline: `14д база: ${bpBaseText}`,
      delta:
        baselines.bloodPressureSys.latestValue !== null
          ? baselines.bloodPressureSys.latestValue >= 140
            ? 'Повишено'
            : 'В норма'
          : null,
      alert:
        baselines.bloodPressureSys.latestValue !== null &&
        baselines.bloodPressureSys.latestValue >= 140,
    },
  ];

  return (
    <section
      data-module-id="extended-vitals-monitor"
      id="extended-vitals-monitor"
      aria-labelledby="extended-vitals-monitor-heading"
      className="rounded-3xl border border-slate-700/80 bg-slate-900/90 p-5 sm:p-6 shadow-xl shadow-slate-950/40 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="extended-vitals-monitor-heading"
            className="text-lg font-bold text-white flex items-center gap-2"
          >
            <HeartPulse className="h-5 w-5 text-cyan-400" />
            Vitals Монитор & 14-дневни отклонения
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            Лична 14-дневна база за RHR, HRV, температура, SpO2, дишане и кръвно + дневник на
            епизодите на неразположение.
          </p>
        </div>

        {onOpenTriage && (
          <button
            type="button"
            onClick={onOpenTriage}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-100 hover:bg-cyan-500/25 transition-colors"
          >
            <Stethoscope className="h-3.5 w-3.5" />
            🩺 Провери с AI (Болен/недоспал)
          </button>
        )}
      </div>

      {/* Early warning mini-strip inside monitor */}
      {earlyWarning.triggered && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-amber-100">
            <span className="font-bold">⚠️ {earlyWarning.titleBg}: </span>
            <span>{earlyWarning.summaryBg}</span>
          </div>
          {onOpenTriage && (
            <button
              type="button"
              onClick={onOpenTriage}
              className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300 transition-colors"
            >
              Провери с AI сега
            </button>
          )}
        </div>
      )}

      {/* 6 Compact Vitals Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.id}
              className={`rounded-2xl border p-3.5 transition-colors ${
                card.alert
                  ? 'border-amber-400/45 bg-amber-500/10'
                  : 'border-slate-700/70 bg-slate-950/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-400">{card.label}</span>
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    card.alert ? 'text-amber-300' : 'text-cyan-400/80'
                  }`}
                />
              </div>
              <div className="mt-2 text-lg sm:text-xl font-bold text-white">{card.value}</div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[11px] text-slate-400">{card.baseline}</span>
                {card.delta && (
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                      card.alert
                        ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-800/80 text-slate-200'
                    }`}
                  >
                    {card.delta}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Illness / Recovery Episodes List */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Проследяване на епизоди ({illnessEpisodes.length})
          </h3>
        </div>

        {illnessEpisodes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 p-4 text-xs text-slate-400">
            Няма записани епизоди на неразположение. Когато направиш преглед в „🩺 Болен или
            недоспал?“ и натиснеш „Запиши и следи възстановяването“, епизодът ще се появи тук за
            ежедневни чекини.
          </div>
        ) : (
          <div className="space-y-3">
            {illnessEpisodes.map((ep) => {
              const badge = STATUS_BADGE[ep.status];
              const isOpenForm = checkinEpisodeId === ep.id;
              return (
                <div
                  key={ep.id}
                  className="rounded-2xl border border-slate-700/80 bg-slate-950/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-xs font-bold text-slate-200">
                          {CLASSIFICATION_LABEL_BG[ep.primaryClassification]}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          от {ep.startDate}
                          {ep.endDate ? ` до ${ep.endDate}` : ''}
                        </span>
                      </div>
                      {ep.summary && <p className="text-xs sm:text-sm font-semibold text-white">{ep.summary}</p>}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span>Симптоми: {ep.symptoms.join(', ') || '—'}</span>
                        {ep.peakTempC !== undefined && (
                          <span>• Пик темп.: {ep.peakTempC.toFixed(1)}°C</span>
                        )}
                        <span>• Прогноза: ~{ep.estimatedRecoveryDays} дни</span>
                      </div>
                    </div>

                    {ep.status !== 'resolved' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            isOpenForm ? setCheckinEpisodeId(null) : openCheckinForm(ep)
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25 transition-colors"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          Добави днешен чекин
                        </button>
                        <button
                          type="button"
                          disabled={savingId === ep.id}
                          onClick={() => handleMarkResolved(ep.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25 transition-colors disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Вече съм здрав
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Inline Daily Check-in Form */}
                  {isOpenForm && (
                    <div className="rounded-xl border border-cyan-500/30 bg-slate-900/90 p-3 space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div>
                          <label
                            htmlFor={`ci-sev-${ep.id}`}
                            className="block text-[11px] font-semibold text-slate-300 mb-1"
                          >
                            Тежест (1–10)
                          </label>
                          <input
                            id={`ci-sev-${ep.id}`}
                            type="number"
                            min={1}
                            max={10}
                            value={ciSeverity}
                            onChange={(e) => setCiSeverity(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`ci-temp-${ep.id}`}
                            className="block text-[11px] font-semibold text-slate-300 mb-1"
                          >
                            Темп. (°C)
                          </label>
                          <input
                            id={`ci-temp-${ep.id}`}
                            type="number"
                            step="0.1"
                            placeholder="36.8"
                            value={ciTemp}
                            onChange={(e) => setCiTemp(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`ci-rhr-${ep.id}`}
                            className="block text-[11px] font-semibold text-slate-300 mb-1"
                          >
                            RHR (bpm)
                          </label>
                          <input
                            id={`ci-rhr-${ep.id}`}
                            type="number"
                            placeholder="58"
                            value={ciRhr}
                            onChange={(e) => setCiRhr(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`ci-hrv-${ep.id}`}
                            className="block text-[11px] font-semibold text-slate-300 mb-1"
                          >
                            HRV (ms)
                          </label>
                          <input
                            id={`ci-hrv-${ep.id}`}
                            type="number"
                            placeholder="60"
                            value={ciHrv}
                            onChange={(e) => setCiHrv(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label="Бележка за днешния чекин"
                          placeholder="Кратка бележка (напр. „Гърлото почти мина, спах 8ч“)..."
                          value={ciNote}
                          onChange={(e) => setCiNote(e.target.value)}
                          className="flex-1 min-w-[200px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          disabled={savingId === ep.id}
                          onClick={() => handleAddDailyCheckin(ep.id)}
                          className="rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                        >
                          Запиши чекин
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Daily Checkins Timeline */}
                  {ep.dailyCheckins.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {ep.dailyCheckins.map((ci) => (
                        <div
                          key={ci.date}
                          className="rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-[11px] text-slate-200"
                        >
                          <span className="font-bold text-cyan-200">{ci.date}</span>
                          <span> • Тежест {ci.severity1to10}/10</span>
                          {ci.tempC !== undefined && <span> • {ci.tempC.toFixed(1)}°C</span>}
                          {ci.rhr !== undefined && <span> • RHR {ci.rhr}</span>}
                          {ci.hrv !== undefined && <span> • HRV {ci.hrv}</span>}
                          {ci.note && <span className="text-slate-400"> — {ci.note}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
