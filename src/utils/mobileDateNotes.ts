import type { DailyBiometricLog, DatingProfile } from '../types/fitness';
import { formatBgNumericDate } from './fitnessMath';

export interface BuildMobileNotesChecklistParams {
  dailyLogs: DailyBiometricLog[];
  todayKey: string;
  selectedProfile?: DatingProfile | null;
}

export interface MobileNotesChecklistResult {
  text: string;
  detectedStimulants: string[];
  hasActiveStimulants: boolean;
  dynamicBiometricsLine: string;
  profileLine: string | null;
}

const STIMULANT_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'кофеин', regex: /кофеин|кафе|еспресо|енергийна|преуъркаут|preworkout/i },
  { label: 'никотин', regex: /никотин|цигар|вейп|айкос|iqos|снюс|тютюн/i },
  { label: 'алкохол', regex: /алкохол|бира|вино|уиски|водка|ракия|коктейл/i },
];

function extractFirstMemoryLine(memoryContext: string): string | null {
  const lines = memoryContext
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-•*]\s*/, ''))
    .filter((line) => line.length > 0);
  if (lines.length === 0) return null;
  const first = lines[0];
  return first.length > 130 ? `${first.slice(0, 127).trimEnd()}…` : first;
}

/**
 * Pure 0-API generator for a 20-second Phone Notes checklist.
 * Pulls live stimulant / vascular / sleep context from today's database.json log
 * and optional stage + 1 memory line from the selected dating profile.
 */
export function buildMobileNotesChecklist({
  dailyLogs,
  todayKey,
  selectedProfile = null,
}: BuildMobileNotesChecklistParams): MobileNotesChecklistResult {
  const todayLog =
    dailyLogs.find((d) => d.date === todayKey) ??
    [...dailyLogs]
      .filter((d) => d.date <= todayKey)
      .sort((a, b) => b.date.localeCompare(a.date))[0] ??
    null;

  const isTodayExact = todayLog?.date === todayKey;
  const detectedStimulants: string[] = [];

  if (todayLog && isTodayExact) {
    const habitText = [
      ...(todayLog.completedHabits ?? []),
      todayLog.notes ?? '',
    ].join(' | ');

    for (const pattern of STIMULANT_PATTERNS) {
      if (pattern.regex.test(habitText)) {
        detectedStimulants.push(pattern.label);
      }
    }

    if (todayLog.vascularStressors === true && detectedStimulants.length === 0) {
      detectedStimulants.push('съдови стресори (кофеин/никотин/стрес)');
    }
  }

  const hasActiveStimulants = detectedStimulants.length > 0;
  let dynamicBiometricsLine: string;

  if (hasActiveStimulants) {
    dynamicBiometricsLine = `Днес (${formatBgNumericDate(todayKey)}): активен ${detectedStimulants.join(' + ')} → изпий 500–750 мл вода с щипка сол и направи 60 сек бавно носово дишане (5с/6с), за да отпуснеш съдовете и кортизола.`;
  } else if (
    todayLog &&
    typeof todayLog.sleepHours === 'number' &&
    todayLog.sleepHours > 0 &&
    todayLog.sleepHours < 6.5
  ) {
    dynamicBiometricsLine = `Днес (${formatBgNumericDate(todayKey)}): по-кратък сън (${todayLog.sleepHours.toFixed(1)} ч) → намали темпото, пази енергията и заложи на по-дълга загрявка и дишане вместо бързане.`;
  } else if (todayLog && isTodayExact) {
    const extras: string[] = [];
    if (typeof todayLog.sleepHours === 'number' && todayLog.sleepHours > 0) {
      extras.push(`сън ${todayLog.sleepHours.toFixed(1)} ч`);
    }
    if (typeof todayLog.hrv === 'number' && todayLog.hrv > 0) {
      extras.push(`HRV ${Math.round(todayLog.hrv)} ms`);
    }
    dynamicBiometricsLine = `Днес (${formatBgNumericDate(todayKey)}): чист профил без активни стимуланти${
      extras.length > 0 ? ` (${extras.join(', ')})` : ''
    } → хидратирай се умерено и влез спокойно в момента.`;
  } else {
    dynamicBiometricsLine = `Днес (${formatBgNumericDate(todayKey)}): изпий чаша вода 60 мин преди срещата и направи 5 бавни издишвания за спокойно присъствие.`;
  }

  let profileLine: string | null = null;
  if (selectedProfile) {
    const stageText = selectedProfile.stage?.trim() || 'Запознанство';
    const memLine = extractFirstMemoryLine(selectedProfile.memoryContext ?? '');
    profileLine = memLine
      ? `Профил: ${selectedProfile.name} (${stageText}) — ${memLine}`
      : `Профил: ${selectedProfile.name} (${stageText})`;
  }

  const lines: string[] = [
    `КАРТА ЗА ТЕЛЕФОНА · ${formatBgNumericDate(todayKey)}`,
    '',
    '20-СЕКУНДЕН ЧЕКЛИСТ:',
    '1) Дишане и отпускане: 5с бавно вдишване в корема + Обратен Кегел (отпусни тазовото дъно и челюстта), 6с бавно издишване с нисък глас.',
    '2) Присъствие без бързане: излез от главата, усети допира, температурата и дишането; води бавно и спокойно.',
    '3) Контрол на темпото (7–8/10): при 7.5–8/10 смени ритъма или направи 10–15с пауза с дълбоко издишване и отпускане на таза.',
    '4) Aftercare + хидратация: 10–15 мин близост, топлина, спокойно присъствие и чаша вода след това.',
    '',
    'КОНТЕКСТ ЗА ДНЕС:',
    `• ${dynamicBiometricsLine}`,
  ];

  if (profileLine) {
    lines.push(`• ${profileLine}`);
  }

  return {
    text: lines.join('\n'),
    detectedStimulants,
    hasActiveStimulants,
    dynamicBiometricsLine,
    profileLine,
  };
}
