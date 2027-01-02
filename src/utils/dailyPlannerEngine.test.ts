import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialDiaryState, parseDiaryPayload } from './fitnessMath';
import {
  DEEP_INTERVIEW_QUESTIONS,
  applyInterviewAnswersToProfile,
  buildDefaultDetailedGoalsProfile,
  buildLocalMasterBlueprintSummaryBg,
  computeSiteUsageTouchpoints,
  extractRoutineBrainRules,
  formatDetailedGoalsAndRoutineContextBlock,
  generateDeterministicDailySchedule,
  parseBusyRangesFromNote,
  sanitizeDailyExecutionState,
  sanitizeDetailedGoalsProfile,
  syncLegacyFieldsFromDetailedProfile,
} from './dailyPlannerEngine';
import type { DiaryState } from '../types/fitness';

describe('dailyPlannerEngine', () => {
  it('exposes 20+ strictly fitness/health/vitals deep interview questions with zero dating/love content', () => {
    assert.ok(DEEP_INTERVIEW_QUESTIONS.length >= 24);
    const forbiddenRx = /(любов|дейтинг|гадже|секс|флирт|dating|lover|sexology)/i;
    for (const q of DEEP_INTERVIEW_QUESTIONS) {
      assert.equal(forbiddenRx.test(q.question), false, `Forbidden term in ${q.id}`);
      assert.equal(forbiddenRx.test(q.hint), false, `Forbidden hint in ${q.id}`);
      assert.equal(forbiddenRx.test(q.placeholder), false, `Forbidden placeholder in ${q.id}`);
    }
  });

  it('hydrates defaults from legacy DiaryState and syncs legacy fields without breaking unrelated settings', () => {
    const base: DiaryState = {
      ...createInitialDiaryState(),
      dailyStepsGoal: 11500,
      userSettings: {
        goal: 'fat_loss',
        nutritionGoal: 'cut',
        targetWeight: 79.5,
        targetProteinPerKg: 2.1,
      },
    };
    const profile = buildDefaultDetailedGoalsProfile(base);
    assert.equal(profile.goals.dailyStepsTarget, 11500);
    assert.equal(profile.goals.primaryFocus, 'fat_loss');
    assert.equal(profile.goals.targetWeightKg, 79.5);

    const updated = {
      ...profile,
      goals: {
        ...profile.goals,
        primaryFocus: 'recomp' as const,
        dailyStepsTarget: 10500,
        targetWeightKg: 81,
      },
    };
    const patch = syncLegacyFieldsFromDetailedProfile(base, updated);
    assert.equal(patch.dailyStepsGoal, 10500);
    assert.equal(patch.userSettings?.nutritionGoal, 'recomp');
    assert.equal(patch.userSettings?.targetWeight, 81);
    assert.equal(patch.userSettings?.targetProteinPerKg, 2.1);
  });

  it('applies deep interview answers into structured goals and routine fields', () => {
    const defaults = buildDefaultDetailedGoalsProfile();
    const hydrated = applyInterviewAnswersToProfile(
      defaults,
      [
        {
          stage: '1. Цели и измерим резултат',
          questionId: 'q_primary_focus',
          question: 'Фокус',
          answer: 'Рекомпозиция (мускул + по-малко мазнини)',
        },
        {
          stage: '1. Цели и измерим резултат',
          questionId: 'q_body_metrics_target',
          question: 'Метрики',
          answer: '82 кг, 13% мазнини, 39 кг скелетен мускул до 2026-10-01',
        },
        {
          stage: '1. Цели и измерим резултат',
          questionId: 'q_steps_targets',
          question: 'Крачки',
          answer: 'Цел 12 000 / минимум 7 500',
        },
        {
          stage: '2. Сън, хронотип и енергия',
          questionId: 'q_weekday_sleep',
          question: 'Сън делник',
          answer: 'Ставам 07:00, лягам 23:00',
        },
        {
          stage: '3. Работа, учене и твърди ангажименти',
          questionId: 'q_work_hours',
          question: 'Работа',
          answer: '09:00-13:00 и 14:00-18:00',
        },
        {
          stage: '4. Зала, логистика и възстановяване',
          questionId: 'q_workouts_per_week',
          question: 'Тренировки',
          answer: '4 пъти: Пон, Вт, Чет, Пет',
        },
        {
          stage: '4. Зала, логистика и възстановяване',
          questionId: 'q_gym_duration_commute',
          question: 'Време',
          answer: '70 мин тренировка, 15 мин път',
        },
      ],
      '2026-04-10T09:00:00Z',
    );

    assert.equal(hydrated.goals.primaryFocus, 'recomp');
    assert.equal(hydrated.goals.targetWeightKg, 82);
    assert.equal(hydrated.goals.targetBodyFatPercent, 13);
    assert.equal(hydrated.goals.targetSkeletalMuscleKg, 39);
    assert.equal(hydrated.goals.targetDeadlineDate, '2026-10-01');
    assert.equal(hydrated.goals.dailyStepsTarget, 12000);
    assert.equal(hydrated.goals.minStepsFloor, 7500);
    assert.equal(hydrated.routine.weekdayWakeTime, '07:00');
    assert.equal(hydrated.routine.weekdayBedTime, '23:00');
    assert.equal(hydrated.routine.workOrStudyBlocks.length, 2);
    assert.equal(hydrated.goals.workoutDurationMinutes, 70);
    assert.equal(hydrated.goals.gymCommuteOneWayMinutes, 15);
    assert.equal(hydrated.interviewCompletedAt, '2026-04-10T09:00:00Z');
  });

  it('parses Bulgarian custom busy ranges and adapts the daily schedule around Vitals & notes', () => {
    const busy = parseBusyRangesFromNote('Днес съм на среща 14-16ч и лекар 18:30-19:30');
    assert.equal(busy.length, 2);
    assert.equal(busy[0].startMin, 14 * 60);
    assert.equal(busy[0].endMin, 16 * 60);
    assert.equal(busy[1].startMin, 18 * 60 + 30);
    assert.equal(busy[1].endMin, 19 * 60 + 30);

    const profile = buildDefaultDetailedGoalsProfile();
    // Monday (2026-04-06 is Monday) -> normally workout day
    const normalPlan = generateDeterministicDailySchedule({
      profile,
      execution: {
        date: '2026-04-06',
        dayType: 'weekday',
        completedBlockIds: [],
        customAdjustmentsNote: 'Среща 14-16ч',
      },
      todayKey: '2026-04-06',
      dailyLogs: [{ date: '2026-04-06', sleepHours: 8, restingHr: 54, hrv: 70, completedHabits: [] }],
      hevyWorkouts: [],
      nowMinutes: 9 * 60 + 30,
    });
    assert.equal(normalPlan.isWorkoutDay, true);
    assert.equal(normalPlan.vitalsTone, 'green');
    assert.ok(normalPlan.blocks.some((b) => b.id === 'custom-busy-1'));
    assert.ok(normalPlan.blocks.some((b) => b.category === 'workout'));

    // Active illness downgrades workout to recovery automatically in auto mode
    const sickPlan = generateDeterministicDailySchedule({
      profile,
      execution: {
        date: '2026-04-06',
        dayType: 'auto',
        completedBlockIds: [],
      },
      todayKey: '2026-04-06',
      dailyLogs: [{ date: '2026-04-06', sleepHours: 6, bodyTempC: 37.9, completedHabits: [] }],
      hevyWorkouts: [],
      illnessEpisodes: [
        {
          id: 'ep_active',
          startDate: '2026-04-06',
          status: 'active',
          primaryClassification: 'illness',
          estimatedRecoveryDays: 3,
          summary: 'Настинка',
          symptoms: ['Температура'],
          dailyCheckins: [],
        },
      ],
    });
    assert.equal(sickPlan.effectiveDayType, 'recovery_day');
    assert.equal(sickPlan.vitalsTone, 'red');
    assert.equal(sickPlan.isWorkoutDay, false);
    assert.equal(sickPlan.targetStepsToday, profile.goals.minStepsFloor);
  });

  it('computes live NOW indicator and auto-checkoff from database.json in site usage touchpoints', () => {
    const profile = buildDefaultDetailedGoalsProfile();
    const guide = computeSiteUsageTouchpoints({
      profile,
      execution: {
        date: '2026-04-06',
        dayType: 'weekday',
        completedBlockIds: ['morning-vitals-start', 'work-block-1'],
      },
      todayKey: '2026-04-06',
      dailyLogs: [
        {
          date: '2026-04-06',
          sleepHours: 7.8,
          hrv: 66,
          restingHr: 55,
          steps: 9800,
          proteinGrams: 165,
          completedHabits: ['Креатин'],
        },
      ],
      hevyWorkouts: [
        {
          id: 'w_today',
          title: 'Upper A',
          startTime: '2026-04-06T18:00:00Z',
          endTime: '2026-04-06T19:00:00Z',
          date: '2026-04-06',
          exercises: [],
          totalVolumeKg: 5200,
          maxWeightKg: 95,
          totalSets: 14,
          importedAt: '2026-04-06T19:05:00Z',
        },
      ],
      nowMinutes: 8 * 60, // 08:00 -> inside morning start window (07:30-09:00)
    });

    assert.equal(guide.nowHm, '08:00');
    assert.equal(guide.activeTouchpointId, 'touch-morning-start');
    assert.equal(guide.touchpoints[0].isNow, true);
    assert.equal(guide.completedCount, 5);
    assert.equal(guide.totalCount, 5);
    for (const tp of guide.touchpoints) {
      assert.ok(tp.actions.length >= 1);
      assert.ok(tp.actions[0].moduleId.length > 0);
    }
  });

  it('builds local Master Blueprint, context block, brain rules, and round-trips through parseDiaryPayload', () => {
    const profile = buildDefaultDetailedGoalsProfile();
    const summary = buildLocalMasterBlueprintSummaryBg(profile, [], []);
    assert.ok(summary.includes('Стратегия за целта'));
    assert.ok(summary.includes('крачки'));

    const ctx = formatDetailedGoalsAndRoutineContextBlock(profile);
    assert.ok(ctx.includes('ПОДРОБНИ ЦЕЛИ И РЕАЛЕН ГРАФИК'));

    const rules = extractRoutineBrainRules(profile, []);
    assert.ok(rules.length >= 3);

    const sanitizedProfile = sanitizeDetailedGoalsProfile(profile);
    assert.ok(sanitizedProfile);
    const sanitizedExec = sanitizeDailyExecutionState({
      date: '2026-04-06',
      dayType: 'busy_day',
      completedBlockIds: ['morning-vitals-start'],
      customAdjustmentsNote: 'Среща 14-16ч',
    });
    assert.ok(sanitizedExec);

    // Backward compatibility with legacy DBs without the new fields
    const legacyParsed = parseDiaryPayload(JSON.stringify(createInitialDiaryState()));
    assert.equal(legacyParsed.ok, true);
    if (legacyParsed.ok) {
      assert.equal(legacyParsed.state.detailedGoalsProfile, undefined);
      assert.equal(legacyParsed.state.dailyExecution, undefined);
    }

    // Round-trip persistence through parseDiaryPayload
    const populated: DiaryState = {
      ...createInitialDiaryState(),
      detailedGoalsProfile: sanitizedProfile,
      dailyExecution: sanitizedExec,
    };
    const roundTrip = parseDiaryPayload(JSON.stringify(populated));
    assert.equal(roundTrip.ok, true);
    if (roundTrip.ok) {
      assert.equal(
        roundTrip.state.detailedGoalsProfile?.goals.dailyStepsTarget,
        sanitizedProfile.goals.dailyStepsTarget,
      );
      assert.equal(roundTrip.state.dailyExecution?.dayType, 'busy_day');
      assert.deepEqual(roundTrip.state.dailyExecution?.completedBlockIds, ['morning-vitals-start']);
    }
  });
});
