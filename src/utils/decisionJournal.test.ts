import assert from 'node:assert/strict';
import test from 'node:test';
import type { DecisionLogEntry } from '../types/fitness';
import {
  addDaysToIsoDate,
  computeDecisionJournalReport,
  createDecisionLogEntry,
  sanitizeDecisionLogs,
} from './decisionJournal';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';

test('createDecisionLogEntry calculates exact 7/14/30-day reviewDate and sanitizes cleanly through parseDiaryPayload', () => {
  const entry = createDecisionLogEntry({
    date: '2026-12-01',
    category: 'dating',
    decision: 'Давам 4 дни пространство без да пиша пръв',
    expectedOutcome: 'Тя ще инициира контакт, ако има реален интерес',
    mentalState: 'calm_logic',
    reviewDays: 7,
  });

  assert.ok(entry);
  assert.equal(entry.reviewDate, '2026-12-08');
  assert.equal(addDaysToIsoDate('2026-12-01', 14), '2026-12-15');
  assert.equal(addDaysToIsoDate('2026-12-01', 30), '2026-12-31');

  const base = createInitialDiaryState();
  // Backward compatibility: legacy payload without decisionLogs parses with undefined
  const legacyParsed = parseDiaryPayload(JSON.stringify(base));
  assert.equal(legacyParsed.ok, true);
  assert.equal(legacyParsed.state?.decisionLogs, undefined);

  // Round-trip persistence of decisionLogs
  const withDecisions = parseDiaryPayload(
    JSON.stringify({
      ...base,
      decisionLogs: sanitizeDecisionLogs([
        entry,
        {
          id: 'bad-entry',
          date: '2026-12-01',
          decision: '',
          expectedOutcome: 'missing decision text',
        },
      ]),
    }),
  );
  assert.equal(withDecisions.ok, true);
  assert.equal(withDecisions.state?.decisionLogs?.length, 1);
  assert.equal(withDecisions.state?.decisionLogs?.[0].reviewDate, '2026-12-08');
  assert.equal(withDecisions.state?.decisionLogs?.[0].category, 'dating');
});

test('computeDecisionJournalReport flags due reviews and compares calm/intuition vs emotional impulse accuracy', () => {
  const todayKey = '2026-12-08';

  const logs: DecisionLogEntry[] = [
    // Due today (reviewDate === todayKey, wasRight === undefined)
    {
      id: 'd-due-1',
      date: '2026-12-01',
      category: 'dating',
      decision: 'Спирам да преследвам',
      expectedOutcome: 'Пише първа до уикенда',
      mentalState: 'calm_logic',
      reviewDays: 7,
      reviewDate: '2026-12-08',
    },
    // Overdue (reviewDate < todayKey, wasRight === undefined)
    {
      id: 'd-due-2',
      date: '2026-11-20',
      category: 'training',
      decision: 'Сменям обема на гърди на 12 серии',
      expectedOutcome: 'По-добро възстановяване и нов PR',
      mentalState: 'gut_feeling',
      reviewDays: 14,
      reviewDate: '2026-12-04',
    },
    // Upcoming (reviewDate > todayKey)
    {
      id: 'd-up',
      date: '2026-12-06',
      category: 'finance',
      decision: 'Отлагам покупката за 30 дни',
      expectedOutcome: 'Желанието ще мине',
      mentalState: 'calm_logic',
      reviewDays: 30,
      reviewDate: '2027-01-05',
    },
    // Reviewed: 2 right calm/gut, 1 wrong calm/gut => 67%
    {
      id: 'r1',
      date: '2026-11-01',
      category: 'training',
      decision: 'Правя deload седмица',
      expectedOutcome: 'HRV се вдига и болката в рамото минава',
      mentalState: 'calm_logic',
      reviewDays: 7,
      reviewDate: '2026-11-08',
      actualOutcome: 'HRV +9 ms, рамото се оправи',
      wasRight: true,
    },
    {
      id: 'r2',
      date: '2026-11-02',
      category: 'personal',
      decision: 'Отказвам хаотичния проект',
      expectedOutcome: 'Освобождавам фокус за главната цел',
      mentalState: 'gut_feeling',
      reviewDays: 14,
      reviewDate: '2026-11-16',
      actualOutcome: 'Спестих 20 часа и завърших приоритета',
      wasRight: true,
    },
    {
      id: 'r3',
      date: '2026-11-03',
      category: 'finance',
      decision: 'Купувам джаджата веднага',
      expectedOutcome: 'Ще я ползвам всеки ден',
      mentalState: 'emotional_impulse',
      reviewDays: 14,
      reviewDate: '2026-11-17',
      actualOutcome: 'Стои в шкафа',
      wasRight: false,
    },
    {
      id: 'r4',
      date: '2026-11-04',
      category: 'dating',
      decision: 'Пращам дълго обяснително съобщение ядосан',
      expectedOutcome: 'Ще се изясним',
      mentalState: 'emotional_impulse',
      reviewDays: 7,
      reviewDate: '2026-11-11',
      actualOutcome: 'Създаде излишно напрежение',
      wasRight: false,
    },
  ];

  const report = computeDecisionJournalReport(logs, todayKey);

  assert.equal(report.totalCount, 7);
  assert.equal(report.dueForReview.length, 2);
  assert.equal(report.dueForReview[0].id, 'd-due-2'); // oldest due first
  assert.equal(report.dueForReview[1].id, 'd-due-1');
  assert.equal(report.upcoming.length, 1);
  assert.equal(report.reviewed.length, 4);

  // Overall: 2/4 = 50%
  assert.equal(report.overall.accuracyPct, 50);
  // Calm + Intuition: 2/2 = 100%
  assert.equal(report.calmOrGut.accuracyPct, 100);
  assert.equal(report.calmOrGut.rightCount, 2);
  assert.equal(report.calmOrGut.totalCount, 2);
  // Emotional impulse: 0/2 = 0%
  assert.equal(report.emotionalImpulse.accuracyPct, 0);
  assert.equal(report.emotionalImpulse.totalCount, 2);
  assert.match(report.comparisonInsight, /\+100% по-точен/);
});
