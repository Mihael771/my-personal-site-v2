import { useMemo } from 'react';
import {
  BatteryCharging,
  BatteryLow,
  HeartPulse,
  Zap,
} from 'lucide-react';
import type { DailyBiometricLog } from '../../types/fitness';
import { computeEnergyRoiReport } from '../../utils/energyRoiAndCodex';

interface EnergyRoiDrainCardProps {
  dailyLogs: DailyBiometricLog[];
  onNavigateToCheckin?: () => void;
}

export function EnergyRoiDrainCard({
  dailyLogs,
  onNavigateToCheckin,
}: EnergyRoiDrainCardProps) {
  const report = useMemo(() => computeEnergyRoiReport(dailyLogs), [dailyLogs]);

  return (
    <section
      data-testid="energy-roi-drain-card"
      data-module-id="analysis-energy-roi"
      aria-label="Карта на енергийните течове (Energy ROI & Drain)"
      className="rounded-2xl border border-white/10 bg-[#0F141F] p-5 space-y-4"
    >
      {/* Заглавие и обобщение */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Zap
              className="h-4 w-4 text-amber-400 shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-bold text-white sm:text-lg">
              Карта на енергийните течове (Energy ROI &amp; Drain)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Кои сфери на живота те зареждат и кои те изцеждат — съпоставено със средния HRV на следващата сутрин.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
          {report.totalTaggedDays > 0 ? (
            <span className="font-mono tabular-nums text-slate-300">
              {report.totalTaggedDays} отбелязани дни
            </span>
          ) : (
            onNavigateToCheckin && (
              <button
                type="button"
                onClick={onNavigateToCheckin}
                className="inline-flex h-8 items-center rounded-lg border border-white/15 bg-[#131924] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-[var(--accent)] hover:text-white whitespace-nowrap"
              >
                Отбележи в „Дневен запис“
              </button>
            )
          )}
        </div>
      </div>

      {/* Бързи изводи: Най-зареждаща vs Най-изцеждаща сфера */}
      {(report.topChargingPillar || report.topDrainingPillar) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <BatteryCharging
                className="h-4 w-4 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-emerald-300/90">
                  Най-зареждаща сфера
                </div>
                <div className="truncate text-xs font-bold text-white">
                  {report.topChargingPillar
                    ? report.topChargingPillar.label
                    : 'Няма данни'}
                </div>
              </div>
            </div>
            {report.topChargingPillar?.chargedPct !== null &&
              report.topChargingPillar && (
                <span className="font-mono text-sm font-bold tabular-nums text-emerald-300 shrink-0">
                  {report.topChargingPillar.chargedPct}%
                </span>
              )}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/25 bg-rose-950/20 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <BatteryLow
                className="h-4 w-4 text-rose-400 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-rose-300/90">
                  Основен енергиен теч
                </div>
                <div className="truncate text-xs font-bold text-white">
                  {report.topDrainingPillar
                    ? report.topDrainingPillar.label
                    : 'Няма отчетени течове'}
                </div>
              </div>
            </div>
            {report.topDrainingPillar?.drainedPct !== null &&
              report.topDrainingPillar && (
                <span className="font-mono text-sm font-bold tabular-nums text-rose-300 shrink-0">
                  {report.topDrainingPillar.drainedPct}%
                </span>
              )}
          </div>
        </div>
      )}

      {/* Таблица по сфери */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <th className="py-2 pr-3">Сфера на фокус</th>
              <th className="px-2 py-2 text-right">Дни</th>
              <th className="px-3 py-2">Зареждащи vs. Изцеждащи</th>
              <th className="py-2 pl-3 text-right">
                <span className="inline-flex items-center justify-end gap-1">
                  <HeartPulse className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  <span>HRV следваща сутрин</span>
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {report.rows.map((row) => (
              <tr
                key={row.pillar}
                data-testid={`energy-roi-row-${row.pillar}`}
                className="transition-colors hover:bg-white/[0.02]"
              >
                <td className="py-3 pr-3 font-semibold text-white whitespace-nowrap">
                  {row.label}
                </td>
                <td className="px-2 py-3 text-right font-mono tabular-nums text-slate-300">
                  {row.totalDays}
                </td>
                <td className="px-3 py-3">
                  {row.ratedDays > 0 ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                        <span className="font-semibold text-emerald-300">
                          +{row.chargedPct}% зареждащи ({row.chargedDays})
                        </span>
                        <span className="text-slate-400">
                          {row.neutralPct}% неутр.
                        </span>
                        <span className="font-semibold text-rose-300">
                          -{row.drainedPct}% изцеждащи ({row.drainedDays})
                        </span>
                      </div>
                      <div
                        role="img"
                        aria-label={`${row.label}: ${row.chargedPct}% зареждащи, ${row.neutralPct}% неутрални, ${row.drainedPct}% изцеждащи`}
                        className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.07]"
                      >
                        <div
                          className="h-full bg-emerald-400"
                          style={{ width: `${row.chargedPct ?? 0}%` }}
                        />
                        <div
                          className="h-full bg-slate-500/70"
                          style={{ width: `${row.neutralPct ?? 0}%` }}
                        />
                        <div
                          className="h-full bg-rose-400"
                          style={{ width: `${row.drainedPct ?? 0}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <span className="text-slate-500">
                      {row.totalDays > 0
                        ? 'Има дни без оценка на енергията'
                        : 'Няма отбелязани дни'}
                    </span>
                  )}
                </td>
                <td className="py-3 pl-3 text-right font-mono tabular-nums whitespace-nowrap">
                  {row.nextMorningAvgHrv !== null ? (
                    <div>
                      <span className="text-sm font-bold text-sky-300">
                        {row.nextMorningAvgHrv} ms
                      </span>
                      <span className="ml-1.5 text-[10px] text-slate-500">
                        (n={row.nextMorningHrvSamples})
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {report.totalTaggedDays === 0 && (
        <p className="rounded-xl border border-white/[0.07] bg-[#131924] px-3.5 py-2.5 text-xs text-slate-400">
          Започни да избираш сферата на фокус и енергийния баланс с 2 клика в „Дневен запис“ — тук автоматично ще се изчисли кои дейности вдигат или свалят сутрешния ти HRV.
        </p>
      )}
    </section>
  );
}
