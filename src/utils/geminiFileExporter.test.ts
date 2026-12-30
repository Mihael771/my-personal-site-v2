import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  DiaryState,
  GeminiCustomExportConfig,
  WebKnowledgeItem,
} from '../types/fitness';
import {
  buildCustomGeminiExport,
  DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
  GEMINI_EXPORT_PRESETS,
  GEMINI_SECTION_KEYS,
  mergeGeminiCustomExportConfig,
  sanitizeGeminiCustomExportConfig,
  stripDeprecatedAndSecretFields,
  type ExportableChatTurn,
} from './geminiFileExporter';
import { parseDiaryPayload } from './fitnessMath';

const FAKE_BASE64_IMAGE =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';

function createRichFixtureState(): DiaryState {
  const rawState: DiaryState & Record<string, unknown> = {
    profile: {
      name: 'Георги',
      heightCm: 180,
      weightKg: 82.5,
    },
    themeAccent: 'green',
    dailyStepsGoal: 10000,
    logs: {},
    goals: [
      {
        id: 'goal-1',
        slotIndex: 1,
        enabled: true,
        title: 'Рекомпозиция 80 кг',
        type: 'target_weight',
        timeMode: 'until_date',
        targetValue: 80,
        muscleUnit: 'kg',
        startDate: '2026-03-01',
        startWeightKg: 84,
        durationValue: 12,
        durationUnit: 'weeks',
        targetDate: '2026-06-01',
      },
    ],
    geminiApiKey: 'AIzaSySECRET_TEST_KEY_DO_NOT_LEAK_999',
    userSettings: {
      goal: 'hypertrophy',
      geminiApiKey: 'AIzaSySECRET_NESTED_KEY_DO_NOT_LEAK_777',
      intervalsApiKey: 'int_secret_token_do_not_leak_888',
      intervalsAthleteId: 'i12345',
    } as DiaryState['userSettings'] & Record<string, unknown>,
    dailyLogs: [
      {
        date: '2026-04-01',
        weightKg: 83.2,
        sleepHours: 7.4,
        deepSleepSecs: 5400,
        remSleepSecs: 6120,
        sleepQuality: 4,
        hrv: 56,
        restingHr: 53,
        bodyTempC: 36.5,
        spo2Percent: 98,
        respiratoryRate: 14,
        bloodPressureSys: 118,
        bloodPressureDia: 76,
        steps: 9800,
        activeCalories: 540,
        caloriesKcal: 2450,
        proteinGrams: 165,
        energyRoi: 'charged',
        lastCaffeineTime: '13:30',
        lastNicotineTime: '15:00',
        vascularStressors: false,
        completedHabits: ['Вода 3L', 'Протеин'],
        notes: `Стар запис от 1 април. Вграден тест: ${FAKE_BASE64_IMAGE}`,
        // Legacy deprecated fields on old daily log
        sexCount: 2,
        libidoScore: 5,
        morningErection: 'strong',
        masturbationCount: 1,
        pornFree: true,
      },
      {
        date: '2026-04-12',
        weightKg: 82.6,
        sleepHours: 6.2,
        deepSleepSecs: 3960,
        remSleepSecs: 4680,
        sleepQuality: 2,
        hrv: 42,
        restingHr: 61,
        bodyTempC: 37.4,
        spo2Percent: 97,
        respiratoryRate: 16,
        skinTempDeviationC: 0.6,
        steps: 6100,
        activeCalories: 320,
        caloriesKcal: 2100,
        proteinGrams: 145,
        energyRoi: 'drained',
        emergencyResetActive: true,
        vitalFeelingNote: 'Леко втрисане и умора',
        completedHabits: ['Вода 3L'],
        notes: 'Главоболие следобед, почивка.',
      },
      {
        date: '2026-04-15',
        weightKg: 82.4,
        sleepHours: 8.1,
        deepSleepSecs: 6480,
        remSleepSecs: 7200,
        sleepQuality: 5,
        hrv: 64,
        restingHr: 51,
        bodyTempC: 36.6,
        spo2Percent: 99,
        respiratoryRate: 13,
        steps: 12400,
        activeCalories: 680,
        caloriesKcal: 2650,
        proteinGrams: 178,
        energyRoi: 'charged',
        lastCaffeineTime: '12:00',
        completedHabits: ['Вода 3L', 'Протеин', '10K крачки'],
        notes: 'Отлично възстановяване и силна тренировка.',
      },
    ],
    hevyWorkouts: [
      {
        id: 'w-old',
        date: '2026-04-01',
        title: 'Стар Push ден',
        startTime: '2026-04-01T17:00:00.000Z',
        endTime: '2026-04-01T18:00:00.000Z',
        totalVolumeKg: 450,
        maxWeightKg: 90,
        totalSets: 1,
        importedAt: '2026-04-01T18:05:00.000Z',
        exercises: [
          {
            title: 'Bench Press (Barbell)',
            totalVolumeKg: 450,
            maxWeightKg: 90,
            sets: [{ setIndex: 0, setType: 'normal', weightKg: 90, reps: 5, rpe: 8 }],
          },
        ],
      },
      {
        id: 'w-recent',
        date: '2026-04-15',
        title: 'Горна част — Сила',
        startTime: '2026-04-15T17:00:00.000Z',
        endTime: '2026-04-15T18:08:00.000Z',
        totalVolumeKg: 1030,
        maxWeightKg: 95,
        totalSets: 3,
        importedAt: '2026-04-15T18:10:00.000Z',
        exercises: [
          {
            title: 'Bench Press (Barbell)',
            totalVolumeKg: 950,
            maxWeightKg: 95,
            sets: [
              { setIndex: 0, setType: 'normal', weightKg: 95, reps: 5, rpe: 8.5 },
              { setIndex: 1, setType: 'normal', weightKg: 95, reps: 5, rpe: 9 },
            ],
          },
          {
            title: 'Pull Up',
            totalVolumeKg: 80,
            maxWeightKg: 10,
            sets: [{ setIndex: 0, setType: 'normal', weightKg: 10, reps: 8, rpe: 8 }],
          },
        ],
      },
    ],
    illnessEpisodes: [
      {
        id: 'ill-1',
        startDate: '2026-04-11',
        endDate: '2026-04-13',
        status: 'recovering',
        primaryClassification: 'illness',
        peakTempC: 37.4,
        summary: 'Лека настинка без антибиотици',
        symptoms: ['Хрема', 'Умора'],
        estimatedRecoveryDays: 2,
        dailyCheckins: [
          {
            date: '2026-04-12',
            severity1to10: 4,
            tempC: 37.4,
            rhr: 61,
            hrv: 42,
            note: 'Повече течности и сън.',
          },
        ],
      },
    ],
    intradayHealthCheckins: [
      {
        id: 'chk-1',
        date: '2026-04-12',
        timestampIso: '2026-04-12T14:30:00.000Z',
        trend: 'better',
        feelingScore1to10: 6,
        tempC: 37.4,
        rhr: 62,
        spo2Percent: 97,
        symptoms: ['Хрема', 'Главоболие'],
        takenActionsOrMeds: ['Парацетамол 500мг', 'Вода + електролити'],
        note: 'След парацетамол температурата спадна.',
        source: 'quick_bar',
      },
    ],
    habitItems: ['Вода 3L', 'Протеин', '10K крачки'],
    supplementCycles: {
      creatine: {
        name: 'Креатин монохидрат 5г',
        mode: 'continuous',
        onWeeks: 12,
        offWeeks: 0,
        startDate: '2026-03-20',
      },
    },
    decisionLogs: [
      {
        id: 'dec-1',
        date: '2026-04-14',
        category: 'training',
        decision: '20% по-нисък обем за 3 дни след настинка',
        expectedOutcome: 'По-бързо възстановяване на HRV',
        mentalState: 'calm_logic',
        reviewDays: 7,
        reviewDate: '2026-04-21',
      },
      {
        id: 'dec-deprecated',
        date: '2026-04-14',
        category: 'dating',
        decision: 'Стар дейтинг запис за филтриране',
        expectedOutcome: 'Не трябва да попада в експорта',
        mentalState: 'calm_logic',
        reviewDays: 7,
        reviewDate: '2026-04-21',
      },
    ],
    personalCodex: [
      {
        id: 'codex-1',
        rule: 'Никакъв кофеин след 14:00 за защита на дълбокия сън.',
        category: 'sleep_mindset',
        active: true,
      },
      {
        id: 'codex-deprecated',
        rule: 'Старо дейтинг правило за кодекса — да се изключи.',
        category: 'dating',
        active: true,
      },
    ],
    personalWins: [
      {
        id: 'win-1',
        date: '2026-04-15',
        text: 'Нов PR на лежанка 95 кг x 5',
        category: 'discipline',
      },
    ],
    mediaGallery: [
      {
        id: 'gal-1',
        date: '2026-04-15',
        tag: 'Форма / Спорт',
        note: 'Сутрешна проверка на формата',
        imageId: 'img-1',
        base64: FAKE_BASE64_IMAGE,
      } as DiaryState['mediaGallery'] extends Array<infer V> | undefined
        ? V & Record<string, unknown>
        : never,
      {
        id: 'gal-deprecated',
        date: '2026-04-15',
        tag: 'Лично / Отношения',
        note: 'Стар личен таг — трябва да се изключи',
        imageId: 'img-2',
        base64: FAKE_BASE64_IMAGE,
      } as DiaryState['mediaGallery'] extends Array<infer V> | undefined
        ? V & Record<string, unknown>
        : never,
    ],
    localBrainRules: [
      {
        id: 'rule-sport-verified',
        domain: 'sport',
        category: 'training',
        text: '1.8-2.2 г/кг протеин дневно оптимизира хипертрофията.',
        keywords: ['протеин', 'хипертрофия'],
        weight: 5,
        hits: 3,
        verified: true,
        source: 'manual',
        updatedAt: '2026-04-10',
      },
      {
        id: 'rule-health-unverified',
        domain: 'health',
        category: 'biometrics',
        text: 'Кофеин след 14:30 сваля Deep Sleep с ~20%.',
        keywords: ['кофеин', 'сън'],
        weight: 3,
        hits: 1,
        verified: false,
        source: 'stats_auto',
        updatedAt: '2026-04-12',
      },
      {
        id: 'rule-deprecated-love',
        domain: 'sexology_love',
        category: 'dating',
        text: 'Сексологично правило — не трябва да се експортира.',
        keywords: ['дейтинг'],
        weight: 4,
        hits: 1,
        verified: true,
        source: 'manual',
        updatedAt: '2026-04-05',
      },
    ],
    savedCoachProtocols: [
      {
        id: 'proto-vitals',
        date: '2026-04-12',
        mode: 'recovery',
        question: 'Vitals триаж при температура 37.4',
        answer: 'Хидратация, почивка и следене на RHR/SpO2.',
      },
      {
        id: 'proto-training',
        date: '2026-04-15',
        mode: 'training',
        question: 'Прогресия на лежанка',
        answer: 'Добави 2.5 кг при 2 успешни серии с RPE <= 8.5.',
      },
      {
        id: 'proto-deprecated',
        date: '2026-04-10',
        mode: 'lover',
        question: 'Стар протокол',
        answer: 'Не трябва да попада в експорта.',
      },
    ],
    // Top-level deprecated love/dating tables
    datingProfiles: [
      { id: 'dp-1', name: 'Секретен дейтинг профил' } as unknown as NonNullable<
        DiaryState['datingProfiles']
      >[number],
    ],
    socialDynamicsLogs: [{ id: 'sd-1', note: 'Стар социален лог' }],
    datePrepPlan: {
      enabled: true,
      targetDate: '2026-04-20',
      targetTimeHm: '19:00',
    },
  };

  return rawState;
}

function createFixtureWebKnowledge(): WebKnowledgeItem[] {
  return [
    {
      id: 'wk-science-sport',
      sourceName: 'OpenAlex',
      domain: 'sport',
      topic: 'hypertrophy',
      title: 'Mechanical tension and hypertrophy volume',
      summary: 'Механичното напрежение близо до отказ е основният стимул за хипертрофия.',
      keyTakeaways: ['10-20 работни серии седмично на мускулна група'],
      url: 'https://openalex.org/W123',
      keywords: ['hypertrophy', 'tension'],
      pinned: true,
      learnedAt: '2026-04-14T10:00:00.000Z',
    },
    {
      id: 'wk-youtube-health',
      sourceName: 'YouTube',
      domain: 'health',
      topic: 'sleep',
      title: 'Huberman Sleep & Circadian Light Protocol',
      summary: 'Сутрешната слънчева светлина в първите 30 минути закотвя кортизоловия пик.',
      keyTakeaways: ['10-15 мин директна дневна светлина сутрин'],
      url: 'https://youtube.com/watch?v=test1',
      keywords: ['sleep', 'circadian'],
      pinned: false,
      learnedAt: '2026-04-13T10:00:00.000Z',
    },
    {
      id: 'wk-reddit-sport',
      sourceName: 'Reddit',
      domain: 'sport',
      topic: 'deload',
      title: 'r/weightroom Deload experiences',
      summary: 'Намаляване на обема с 40% при запазена тежест чисти умората най-ефективно.',
      keyTakeaways: ['Запази интензитета, намали сериите'],
      url: 'https://reddit.com/r/weightroom/test',
      keywords: ['deload', 'volume'],
      pinned: false,
      learnedAt: '2026-04-12T10:00:00.000Z',
    },
    {
      id: 'wk-se-health',
      sourceName: 'StackExchange',
      domain: 'health',
      topic: 'hrv',
      title: 'HRV drop during mild viral infection',
      summary: 'Спад на HRV с >15% често предхожда клиничните симптоми с 24 часа.',
      keyTakeaways: ['При спад на HRV + висок RHR намали натоварването'],
      url: 'https://fitness.stackexchange.com/questions/123',
      keywords: ['hrv', 'illness'],
      pinned: true,
      learnedAt: '2026-04-11T10:00:00.000Z',
    },
    {
      id: 'wk-manual-health',
      sourceName: 'GeminiMentor',
      domain: 'health',
      topic: 'electrolytes',
      title: 'Личен ментор протокол за електролити',
      summary: '1000 mg натрий при интензивно потене предотвратява крампи и главоболие.',
      keyTakeaways: ['Натрий + калий сутрин и около тренировка'],
      url: 'local://mentor/electrolytes',
      keywords: ['electrolytes', 'sodium'],
      pinned: false,
      learnedAt: '2026-04-10T10:00:00.000Z',
    },
    {
      id: 'wk-deprecated-love',
      sourceName: 'Reddit',
      domain: 'sexology_love',
      topic: 'dating',
      title: 'Забранена любовна тема',
      summary: 'Тази статия никога не трябва да попада в експорта.',
      keyTakeaways: ['Филтрирана'],
      url: 'https://reddit.com/r/dating/test',
      keywords: ['dating'],
      pinned: true,
      learnedAt: '2026-04-14T10:00:00.000Z',
    },
  ];
}

function createFixtureChatTurns(): ExportableChatTurn[] {
  return [
    {
      id: 'turn-vitals-1',
      date: '2026-04-12',
      timestampHm: '14:40',
      role: 'user',
      mode: 'vitals',
      text: 'Температурата ми е 37.4 и пулсът е +8 удара, да тренирам ли?',
      isVitals: true,
    },
    {
      id: 'turn-coach-1',
      date: '2026-04-15',
      timestampHm: '09:15',
      role: 'assistant',
      mode: 'coach',
      text: 'HRV е възстановен на 64 ms — готов си за тежка горна част.',
      isVitals: false,
    },
    {
      id: 'turn-deprecated-lover',
      date: '2026-04-15',
      timestampHm: '20:00',
      role: 'user',
      mode: 'lover',
      text: 'Стар любовен чат — никога да не влиза в експорта.',
      isVitals: false,
    },
  ];
}

function allSections(value: boolean): GeminiCustomExportConfig['sections'] {
  const out = {} as GeminiCustomExportConfig['sections'];
  for (const key of GEMINI_SECTION_KEYS) {
    out[key] = value;
  }
  return out;
}

test('Time scopes: last_n_days (1, 5, 30), custom_range (normal & inverted), and all', () => {
  const state = createRichFixtureState();
  const baseConfig: GeminiCustomExportConfig = {
    ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
    sections: {
      ...allSections(false),
      sleepAndReadiness: true,
      workoutsAndHevy: true,
    },
  };

  // last_n_days = 1 (only 2026-04-15)
  const last1 = buildCustomGeminiExport(
    state,
    { ...baseConfig, scopeMode: 'last_n_days', lastNDays: 1 },
    { anchorDate: '2026-04-15' },
  );
  assert.equal(last1.stats.startDate, '2026-04-15');
  assert.equal(last1.stats.endDate, '2026-04-15');
  assert.match(last1.content, /2026-04-15/);
  assert.doesNotMatch(last1.content, /Стар Push ден/);

  // arbitrary last_n_days = 5 (2026-04-11..2026-04-15)
  const last5 = buildCustomGeminiExport(
    state,
    { ...baseConfig, scopeMode: 'last_n_days', lastNDays: 5 },
    { anchorDate: '2026-04-15' },
  );
  assert.equal(last5.stats.startDate, '2026-04-11');
  assert.equal(last5.stats.endDate, '2026-04-15');
  assert.match(last5.content, /2026-04-12/);
  assert.match(last5.content, /2026-04-15/);
  assert.doesNotMatch(last5.content, /Стар Push ден/);

  // custom_range with inverted dates (automatically swapped)
  const invertedRange = buildCustomGeminiExport(
    state,
    {
      ...baseConfig,
      scopeMode: 'custom_range',
      customStartDate: '2026-04-13',
      customEndDate: '2026-04-10',
    },
    { anchorDate: '2026-04-15' },
  );
  assert.equal(invertedRange.stats.startDate, '2026-04-10');
  assert.equal(invertedRange.stats.endDate, '2026-04-13');
  assert.match(invertedRange.content, /2026-04-12/);
  assert.doesNotMatch(invertedRange.content, /Горна част — Сила/);

  // all scope includes 2026-04-01 through 2026-04-15
  const allScope = buildCustomGeminiExport(
    state,
    { ...baseConfig, scopeMode: 'all' },
    { anchorDate: '2026-04-15' },
  );
  assert.equal(allScope.stats.startDate, null);
  assert.match(allScope.content, /Стар Push ден/);
  assert.match(allScope.content, /Горна част — Сила/);
});

test('Formats (md, txt, json) & structural toggles (instructions, executive summary)', () => {
  const state = createRichFixtureState();
  const baseConfig: GeminiCustomExportConfig = {
    ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
    scopeMode: 'all',
    sections: {
      ...allSections(false),
      profileAndGoals: true,
      workoutsAndHevy: true,
    },
  };

  // Markdown with both instructions & executive summary enabled
  const mdFull = buildCustomGeminiExport(
    state,
    {
      ...baseConfig,
      fileFormat: 'md',
      includeGeminiInstructions: true,
      includeExecutiveSummary: true,
    },
    { anchorDate: '2026-04-15' },
  );
  assert.ok(mdFull.filename.endsWith('.md'));
  assert.match(mdFull.content, /<gemini_instructions>/);
  assert.match(mdFull.content, /<executive_analytics>/);
  assert.match(mdFull.content, /<profile_and_goals>/);
  assert.match(mdFull.content, /<workouts_and_hevy>/);

  // Markdown with both instructions & executive summary disabled
  const mdBare = buildCustomGeminiExport(
    state,
    {
      ...baseConfig,
      fileFormat: 'md',
      includeGeminiInstructions: false,
      includeExecutiveSummary: false,
    },
    { anchorDate: '2026-04-15' },
  );
  assert.doesNotMatch(mdBare.content, /<gemini_instructions>/);
  assert.doesNotMatch(mdBare.content, /<executive_analytics>/);

  // Plain text format
  const txtExport = buildCustomGeminiExport(
    state,
    { ...baseConfig, fileFormat: 'txt' },
    { anchorDate: '2026-04-15' },
  );
  assert.ok(txtExport.filename.endsWith('.txt'));
  assert.match(txtExport.content, /ФИЗИОПРОГРЕС — ПЕРСОНАЛИЗИРАН ЕКСПОРТ ЗА GEMINI/);
  assert.match(txtExport.content, /=== /);

  // JSON format — valid JSON containing ONLY enabled sections
  const jsonExport = buildCustomGeminiExport(
    state,
    { ...baseConfig, fileFormat: 'json' },
    { anchorDate: '2026-04-15' },
  );
  assert.ok(jsonExport.filename.endsWith('.json'));
  const parsed = JSON.parse(jsonExport.content);
  assert.equal(parsed.meta.secretsStripped, true);
  assert.equal(parsed.meta.deprecatedFieldsStripped, true);
  assert.equal(parsed.meta.base64ImagesStripped, true);
  assert.deepEqual(Object.keys(parsed.sections).sort(), [
    'profileAndGoals',
    'workoutsAndHevy',
  ]);
  assert.ok(parsed.geminiInstructions);
  assert.ok(parsed.executiveAnalytics);
});

test('Individual toggling of all 14 categories reflects in JSON sections and per-section token stats', () => {
  const state = createRichFixtureState();
  const context = {
    webKnowledge: createFixtureWebKnowledge(),
    liveChatTurns: createFixtureChatTurns(),
    anchorDate: '2026-04-15',
  };

  for (const activeKey of GEMINI_SECTION_KEYS) {
    const sections = allSections(false);
    sections[activeKey] = true;

    const payload = buildCustomGeminiExport(
      state,
      {
        ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
        scopeMode: 'all',
        fileFormat: 'json',
        includeGeminiInstructions: false,
        includeExecutiveSummary: false,
        sections,
      },
      context,
    );

    const parsed = JSON.parse(payload.content);
    assert.deepEqual(Object.keys(parsed.sections), [activeKey]);
    assert.equal(payload.stats.enabledSectionsCount, 1);

    for (const k of GEMINI_SECTION_KEYS) {
      const st = payload.stats.sectionStats[k];
      if (k === activeKey) {
        assert.equal(st.enabled, true);
        assert.ok(st.approxTokens > 0, `Expected tokens > 0 for active section ${k}`);
      } else {
        assert.equal(st.enabled, false);
        assert.equal(st.approxTokens, 0, `Expected tokens === 0 for disabled section ${k}`);
        assert.equal(st.sizeBytes, 0);
      }
    }
  }
});

test('Sub-filters: personalBrainRules (domains & verifiedOnly), webKnowledgeLibrary (detail/sources/domains), aiChatHistory (vitals_only vs all_chats)', () => {
  const state = createRichFixtureState();
  const context = {
    webKnowledge: createFixtureWebKnowledge(),
    liveChatTurns: createFixtureChatTurns(),
    anchorDate: '2026-04-15',
  };

  // 1. Brain rules: sport + verifiedOnly
  const rulesSportVerified = buildCustomGeminiExport(
    state,
    {
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
      scopeMode: 'all',
      sections: { ...allSections(false), personalBrainRules: true },
      brainRulesFilter: { domains: ['sport'], verifiedOnly: true },
    },
    context,
  );
  assert.match(rulesSportVerified.content, /1\.8-2\.2 г\/кг протеин/);
  assert.doesNotMatch(rulesSportVerified.content, /Кофеин след 14:30/);
  assert.doesNotMatch(rulesSportVerified.content, /Сексологично правило/);

  // 2. Web knowledge: pinned_only vs full_summaries + source filtering
  const kbPinned = buildCustomGeminiExport(
    state,
    {
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
      scopeMode: 'all',
      sections: { ...allSections(false), webKnowledgeLibrary: true },
      knowledgeLibraryOptions: {
        detailLevel: 'pinned_only',
        sources: ['science', 'youtube', 'reddit', 'stackexchange', 'manual'],
        domains: ['sport', 'health'],
      },
    },
    context,
  );
  assert.match(kbPinned.content, /Mechanical tension and hypertrophy volume/);
  assert.match(kbPinned.content, /HRV drop during mild viral infection/);
  assert.doesNotMatch(kbPinned.content, /Huberman Sleep/);
  assert.doesNotMatch(kbPinned.content, /Забранена любовна тема/);

  const kbYoutubeOnlyFull = buildCustomGeminiExport(
    state,
    {
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
      scopeMode: 'all',
      sections: { ...allSections(false), webKnowledgeLibrary: true },
      knowledgeLibraryOptions: {
        detailLevel: 'full_summaries',
        sources: ['youtube'],
        domains: ['health'],
      },
    },
    context,
  );
  assert.match(kbYoutubeOnlyFull.content, /Huberman Sleep/);
  assert.match(kbYoutubeOnlyFull.content, /10-15 мин директна дневна светлина сутрин/);
  assert.doesNotMatch(kbYoutubeOnlyFull.content, /Mechanical tension/);
  assert.doesNotMatch(kbYoutubeOnlyFull.content, /r\/weightroom/);

  // 3. AI Chat history: vitals_only vs all_chats
  const chatVitalsOnly = buildCustomGeminiExport(
    state,
    {
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
      scopeMode: 'all',
      sections: { ...allSections(false), aiChatHistory: true },
      chatHistoryScope: 'vitals_only',
    },
    context,
  );
  assert.match(chatVitalsOnly.content, /Vitals триаж при температура 37\.4/);
  assert.match(chatVitalsOnly.content, /Температурата ми е 37\.4/);
  assert.doesNotMatch(chatVitalsOnly.content, /Прогресия на лежанка/);
  assert.doesNotMatch(chatVitalsOnly.content, /Стар любовен чат/);

  const chatAll = buildCustomGeminiExport(
    state,
    {
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
      scopeMode: 'all',
      sections: { ...allSections(false), aiChatHistory: true },
      chatHistoryScope: 'all_chats',
    },
    context,
  );
  assert.match(chatAll.content, /Vitals триаж при температура 37\.4/);
  assert.match(chatAll.content, /Прогресия на лежанка/);
  assert.match(chatAll.content, /готов си за тежка горна част/);
  assert.doesNotMatch(chatAll.content, /Стар любовен чат/);
  assert.doesNotMatch(chatAll.content, /Стар протокол/);
});

test('Security & Privacy: NEVER leaks API keys, Base64 images, or deprecated love/dating/sexology fields in md, txt, or json', () => {
  const state = createRichFixtureState();
  const context = {
    webKnowledge: createFixtureWebKnowledge(),
    liveChatTurns: createFixtureChatTurns(),
    anchorDate: '2026-04-15',
  };

  const fullConfig: GeminiCustomExportConfig = {
    ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG,
    scopeMode: 'all',
    includeGeminiInstructions: true,
    includeExecutiveSummary: true,
    sections: allSections(true),
  };

  const forbiddenStrings = [
    'AIzaSySECRET_TEST_KEY',
    'AIzaSySECRET_NESTED_KEY',
    'int_secret_token_do_not_leak',
    'data:image/jpeg;base64,',
    '/9j/4AAQSkZJRgABAQAAAQABAAD',
    'datingProfiles',
    'socialDynamicsLogs',
    'datePrepPlan',
    'sexCount',
    'libidoScore',
    'morningErection',
    'masturbationCount',
    'pornFree',
    'Секретен дейтинг профил',
    'Стар дейтинг запис за филтриране',
    'Старо дейтинг правило за кодекса',
    'Стар личен таг — трябва да се изключи',
    'Сексологично правило',
    'Забранена любовна тема',
    'Стар любовен чат',
    'Стар протокол',
  ];

  for (const fileFormat of ['md', 'txt', 'json'] as const) {
    const payload = buildCustomGeminiExport(
      state,
      { ...fullConfig, fileFormat },
      context,
    );

    // Ensure gallery metadata IS present cleanly without Base64
    assert.match(payload.content, /Сутрешна проверка на формата/);

    for (const forbidden of forbiddenStrings) {
      assert.ok(
        !payload.content.includes(forbidden),
        `Format ${fileFormat} leaked forbidden string: ${forbidden}`,
      );
    }
  }

  // Direct unit check on stripDeprecatedAndSecretFields
  const cleaned = stripDeprecatedAndSecretFields({
    safe: 'ok',
    geminiApiKey: 'secret',
    sexCount: 1,
    datingProfiles: ['x'],
    nested: {
      libidoScore: 8,
      base64: FAKE_BASE64_IMAGE,
      note: `Текст ${FAKE_BASE64_IMAGE}`,
    },
  });
  assert.deepEqual(cleaned, {
    safe: 'ok',
    nested: {
      note: 'Текст [премахната Base64 снимка]',
    },
  });
});

test('Presets, config sanitizer & DiaryState parseDiaryPayload backward compatibility', () => {
  // All presets apply cleanly
  for (const preset of GEMINI_EXPORT_PRESETS) {
    const applied = preset.apply(DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG);
    const sanitized = sanitizeGeminiCustomExportConfig(applied);
    assert.ok(sanitized);
    assert.equal(Object.keys(sanitized.sections).length, GEMINI_SECTION_KEYS.length);
  }

  // Backward compatibility: legacy database.json without geminiExportPrefs
  const legacyRaw = {
    profile: { name: 'Тест', heightCm: 178, weightKg: 80 },
    logs: {},
    goals: [],
    dailyLogs: [],
    hevyWorkouts: [],
  };
  const parsedLegacyRes = parseDiaryPayload(JSON.stringify(legacyRaw));
  assert.equal(parsedLegacyRes.ok, true);
  if (parsedLegacyRes.ok) {
    assert.equal(parsedLegacyRes.state.geminiExportPrefs, undefined);
  }

  // Round-trip: database.json with custom geminiExportPrefs preserves valid fields & clamps invalid ones
  const customPrefs = mergeGeminiCustomExportConfig({
    scopeMode: 'custom_range',
    lastNDays: 99999,
    customStartDate: '2026-04-01',
    customEndDate: '2026-04-15',
    fileFormat: 'txt',
    includeGeminiInstructions: false,
    sections: {
      ...DEFAULT_GEMINI_CUSTOM_EXPORT_CONFIG.sections,
      galleryMetadata: true,
      webKnowledgeLibrary: true,
    },
    brainRulesFilter: {
      domains: ['sport'],
      verifiedOnly: true,
    },
    knowledgeLibraryOptions: {
      detailLevel: 'full_summaries',
      sources: ['science', 'youtube'],
      domains: ['health'],
    },
    chatHistoryScope: 'vitals_only',
  });

  const parsedWithPrefsRes = parseDiaryPayload(
    JSON.stringify({
      ...legacyRaw,
      geminiExportPrefs: customPrefs,
    }),
  );
  assert.equal(parsedWithPrefsRes.ok, true);
  if (parsedWithPrefsRes.ok) {
    const prefs = parsedWithPrefsRes.state.geminiExportPrefs;
    assert.ok(prefs);
    assert.equal(prefs.scopeMode, 'custom_range');
    assert.equal(prefs.fileFormat, 'txt');
    assert.equal(prefs.includeGeminiInstructions, false);
    assert.equal(prefs.sections.galleryMetadata, true);
    assert.equal(prefs.brainRulesFilter?.verifiedOnly, true);
    assert.deepEqual(prefs.knowledgeLibraryOptions?.sources, ['science', 'youtube']);
    assert.equal(prefs.chatHistoryScope, 'vitals_only');
  }
});
