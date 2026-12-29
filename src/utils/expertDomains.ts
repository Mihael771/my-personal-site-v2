import type { AiToneMode, ExpertDomain, ExpertDomainSelection } from '../types/fitness';

export interface ExpertDomainMeta {
  id: ExpertDomain;
  label: string;
  shortLabel: string;
  badgeClass: string;
  accentHex: string;
  description: string;
}

export const EXPERT_DOMAIN_META: Record<ExpertDomain, ExpertDomainMeta> = {
  sport: {
    id: 'sport',
    label: 'Спорт, Сила & Хипертрофия',
    shortLabel: 'Спорт',
    badgeClass: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35',
    accentHex: '#10b981',
    description: 'Механично напрежение, прогресивно натоварване, RIR/RPE, рекомпозиция, макроси и превенция на травми.',
  },
  health: {
    id: 'health',
    label: 'Здраве, Биометрия & Възстановяване',
    shortLabel: 'Здраве',
    badgeClass: 'bg-sky-500/15 text-sky-200 border-sky-500/35',
    accentHex: '#38bdf8',
    description: 'Сън (REM/дълбок), HRV, RHR, циркаден ритъм, стрес/кортизол, добавки, метаболизъм и лабораторни маркери.',
  },
  sexology_love: {
    id: 'sexology_love',
    label: 'Сексология, Любов & Отношения',
    shortLabel: 'Сексология & Любов',
    badgeClass: 'bg-rose-500/15 text-rose-200 border-rose-500/35',
    accentHex: '#fb7185',
    description: 'Научно обоснована сексология, либидо, интимност, привличане, привързаност, граници и комуникация.',
  },
};

const SPORT_KEYWORDS =
  /(трениров|силов|хипертроф|мускул|клек|тяга|лег|бенч|набирания|кофич|рамо|гръб|гърди|крака|бицепс|трицепс|корем|калистеник|бокс|спаринг|бягане|кардио|темпо|маратон|прогресив|натоварван|rir|rpe|1rm|серии|повторения|обем|тонаж|делоуд|deload|рекомпозиц|мазнини|макрос|протеин|въглехидрат|калории|хранен|храна|ястие|порция|техника|форма|контуз|травм|болка в|коляно|кръст|лакът|сухожили|hevy|hypertrophy|strength|squat|deadlift|bench|pullup|calisthenics|running|macros|protein|recomp|periodization|workout|gym)/i;

const HEALTH_KEYWORDS =
  /(сън|заспиван|безсъни|rem|дълбок сън|hrv|rhr|пулс|сърдечен|биометри|часовник|huawei|garmin|whoop|oura|циркад|мелатонин|светлина|кортизол|стрес|нервна система|цнс|възстановяван|умора|изтощен|метаболиз|инсулин|глюкоза|холестерол|кръвн|изследван|лаборатор|анализ|витамин|магнез|цинк|креатин|омега|ашваганд|добавк|суплемент|кофеин|кафе|никотин|алкохол|хидратац|електролит|възпален|имун|щитовид|тестостерон|хормон|температур|треск|втрисан|гърло|кашлиц|хрема|настинк|грип|вирус|болен|болед|симптом|лечени|парацетамол|ибупрофен|нурофен|тайлол|фервекс|колдрекс|аспирин|гаргара|пастил|антибиотик|spo2|сатурац|дишан|задух|главобол|vitals|sleep|circadian|cortisol|stress|recovery|bloodwork|lab|supplement|magnesium|vitamin|metabolism|caffeine|nicotine|hydration|biomarker|fever|symptom|paracetamol|ibuprofen)/i;

const SEXOLOGY_LOVE_KEYWORDS =
  /(секс|сексолог|либидо|ерекц|възбуд|оргаз|еякулац|преждевремен|издръжливост в легло|интимн|тазово дъно|кегел|простат|сутрешна ерекц|цитрулин|азотен оксид|performance anxiety|тревожност в секса|любов|връзка|отношени|момиче|жена|жени|партньорк|среща|дейтинг|флирт|привличан|привързаност|attachment|граници|манипулац|реципрочн|пише ми|съобщение|чат с|скрийншот|отговор на|ревну|отхвърлян|харизма|самоувереност|сексуал|intimacy|libido|erection|arousal|pelvic floor|sexology|dating|attraction|relationship|boundaries|flirt|girl|woman|partner|texting)/i;

export interface DetectedDomainsResult {
  primary: ExpertDomain;
  activeDomains: ExpertDomain[];
  scores: Record<ExpertDomain, number>;
}

/**
 * Automatically detects the primary and secondary expert domains from Bulgarian/English text.
 */
export function detectDomains(
  userText: string,
  hasImage = false,
): DetectedDomainsResult {
  const text = (userText || '').toLowerCase();
  const countMatches = (rx: RegExp): number => {
    const globalRx = new RegExp(rx.source, 'gi');
    const matches = text.match(globalRx);
    return matches ? matches.length : 0;
  };

  const scores: Record<ExpertDomain, number> = {
    sport: countMatches(SPORT_KEYWORDS),
    health: countMatches(HEALTH_KEYWORDS),
    sexology_love: countMatches(SEXOLOGY_LOVE_KEYWORDS),
  };

  // Visual hints for common screenshot/photo phrasing
  if (hasImage) {
    if (/(чат|пише|отговори|съобщен|tinder|bumble|instagram|viber|whatsapp|dm)/i.test(text)) {
      scores.sexology_love += 2;
    }
    if (/(изследван|кръв|часовник|hrv|сън|графика|резултат)/i.test(text)) {
      scores.health += 2;
    }
    if (/(форма|физика|храна|ястие|калории|техника|клек|тяга|hevy|трениров)/i.test(text)) {
      scores.sport += 2;
    }
  }

  const ordered = (['sport', 'health', 'sexology_love'] as ExpertDomain[]).sort(
    (a, b) => scores[b] - scores[a],
  );

  const maxScore = scores[ordered[0]];
  if (maxScore === 0) {
    // Sensible default when query is short/general
    return {
      primary: 'sport',
      activeDomains: ['sport', 'health'],
      scores,
    };
  }

  const activeDomains = ordered.filter((d, idx) => idx === 0 || scores[d] >= Math.max(1, maxScore * 0.5));
  return {
    primary: ordered[0],
    activeDomains,
    scores,
  };
}

export function resolveEffectiveDomains(
  selection: ExpertDomainSelection,
  userText: string,
  hasImage = false,
): { primary: ExpertDomain; activeDomains: ExpertDomain[] } {
  if (selection !== 'auto') {
    return {
      primary: selection,
      activeDomains: [selection],
    };
  }
  const detected = detectDomains(userText, hasImage);
  return {
    primary: detected.primary,
    activeDomains: detected.activeDomains,
  };
}

const DOMAIN_PROMPTS: Record<ExpertDomain, { core: string; vision: string }> = {
  sport: {
    core: [
      'ЕКСПЕРТЕН МОДУЛ [СПОРТ, СИЛА & ХИПЕРТРОФИЯ]:',
      '- Мисли като елитен strength & hypertrophy треньор (научно базиран).',
      '- Работи с механично напрежение, прогресивно натоварване, RIR/RPE, оптимален седмичен обем по мускулни групи, калистеника, бягане/енергийни системи, телесна рекомпозиция, макронутриенти (протеин g/kg, калориен баланс), периодизация (мезоцикли/deload) и превенция на травми.',
      '- Давай точни числа: серии × повторения, RIR/RPE, почивки, темпо и корекции спрямо текущата умора.',
    ].join('\n'),
    vision:
      '- ПРИ ПРИКАЧЕНА СНИМКА (Спорт/Храна): оцени техниката/стойката или телесната форма обективно (силни/изоставащи групи без ласкателства); при снимка на храна дай ориентировъчен диапазон за калории, протеин, въглехидрати и мазнини; при скрийншот от тренировка анализирай обема, интензитета и следващата прогресия.',
  },
  health: {
    core: [
      'ЕКСПЕРТЕН МОДУЛ [ЗДРАВЕ, БИОМЕТРИЯ & ВЪЗСТАНОВЯВАНЕ]:',
      '- Мисли като специалист по спортна физиология, сън и биометрия.',
      '- Анализирай съня (обща продължителност, REM, дълбок сън, ефективност), HRV, пулс в покой (RHR), циркаден ритъм, хроничен стрес/кортизол, доказани добавки (дозировка, тайминг, взаимодействия), метаболизъм и лабораторни маркери.',
      '- При абнормални лабораторни стойности или тревожни физически симптоми дай научно обяснение на възможните фактори и изрично препоръчай консултация/преглед при лекар (без да поставяш клинична диагноза).',
    ].join('\n'),
    vision:
      '- ПРИ ПРИКАЧЕНА СНИМКА (Биометрия/Изследвания): разчети внимателно графиките от часовника (сън, HRV, RHR, стрес) или стойностите и референтните граници от лабораторния лист, открои ключовите отклонения и предложи конкретен план за действие и въпроси за лекар при нужда.',
  },
  sexology_love: {
    core: [
      'ЕКСПЕРТЕН МОДУЛ [СЕКСОЛОГИЯ, ЛЮБОВ & ПСИХОЛОГИЯ НА ОТНОШЕНИЯТА]:',
      '- Говори директно, зряло, научно обосновано и уважително — БЕЗ клишета, БЕЗ морализаторство и БЕЗ празни „pickup“ лозунги.',
      '- Покривай професионално: либидо, физиология на възбудата и съдово здраве (връзка между сън, стрес, спорт, никотин/кофеин, хормонален баланс и сексуална функция), тревожност за представяне (performance anxiety), интимна комуникация и партньорска динамика.',
      '- В любовта и отношенията анализирай психологията на привличането, стиловете на привързаност (attachment styles), реципрочността, личните граници и емоционалната стабилност.',
    ].join('\n'),
    vision:
      '- ПРИ ПРИКАЧЕН СКРИЙНШОТ НА ЧАТ / ОТНОШЕНИЯ: анализирай подтекста, нивото на инвестиция и интерес, наличието на граници или тестове, и предложи 2–3 конкретни, естествени и уважителни варианта за отговор (от калибрирано игрив до директен/граници), съобразени с контекста.',
  },
};

export function buildExpertDomainSystemPrompt(
  selection: ExpertDomainSelection,
  userText: string,
  hasImage = false,
): {
  primaryDomain: ExpertDomain;
  activeDomains: ExpertDomain[];
  promptBlock: string;
} {
  const { primary, activeDomains } = resolveEffectiveDomains(selection, userText, hasImage);

  const sections = activeDomains.map((domain) => {
    const spec = DOMAIN_PROMPTS[domain];
    return hasImage ? `${spec.core}\n${spec.vision}` : spec.core;
  });

  return {
    primaryDomain: primary,
    activeDomains,
    promptBlock: sections.join('\n\n'),
  };
}

export interface AiToneMeta {
  id: AiToneMode;
  label: string;
  shortLabel: string;
  emoji: string;
  description: string;
}

export const AI_TONE_META: Record<AiToneMode, AiToneMeta> = {
  human: {
    id: 'human',
    label: '🗣️ Човешки',
    shortLabel: 'Човешки',
    emoji: '🗣️',
    description: 'Естествен, директен разговор — като умен приятел и ментор без сух академичен жаргон.',
  },
  balanced: {
    id: 'balanced',
    label: '⚖️ Балансиран',
    shortLabel: 'Балансиран',
    emoji: '⚖️',
    description: 'Ясен, достъпен език с кратко обяснение „защо работи“ и ключовите числа.',
  },
  scientific: {
    id: 'scientific',
    label: '🔬 Научен',
    shortLabel: 'Научен',
    emoji: '🔬',
    description: 'Пълни физиологични/психологически механизми, термини, числа и цитирани проучвания.',
  },
};

/**
 * Injects explicit communication style rules into the Gemini system prompt.
 * Default is `'human'` so responses feel like a sharp friend/mentor rather than a dry research paper.
 */
export function buildToneSystemInstruction(toneMode: AiToneMode = 'human'): string {
  if (toneMode === 'scientific') {
    return [
      'СТИЛ НА ОБЩУВАНЕ [🔬 НАУЧЕН]:',
      '- Дай пълно, структурирано и научно обосновано обяснение: физиологични и психологически механизми, точни термини, дозировки/числа и позоваване на наличните проучвания.',
      '- Остани точен, обективен и конкретен за биометрията и личните правила на потребителя.',
    ].join('\n');
  }

  if (toneMode === 'balanced') {
    return [
      'СТИЛ НА ОБЩУВАНЕ [⚖️ БАЛАНСИРАН]:',
      '- Пиши на ясен, достъпен и естествен български език — без претрупан жаргон.',
      '- Дай конкретния план/ход и кратко, разбираемо „защо работи“ с ключовите числа (сън, HRV, серии, дози), без да превръщаш отговора в дълга лекция.',
    ].join('\n');
  }

  return [
    'СТИЛ НА ОБЩУВАНЕ [🗣️ ЧОВЕШКИ — ЗАДЪЛЖИТЕЛНО]:',
    '- Използвай научните проучвания, библиотеката и биометрията САМО ВЪТРЕШНО като основа за мислене, за да даваш максимално верни, умни и точни съвети.',
    '- Пиши на естествен, директен, жив, човешки български — като много умен, опитен приятел и ментор.',
    '- БЕЗ сух академичен жаргон, БЕЗ фрази от типа „Според проучванията...“, „Механизмът включва...“, „В заключение...“, „Научно доказано е...“ и БЕЗ дълги уводи и терминология (освен ако потребителят изрично не попита „защо научно“).',
    '- Мини директно към същината, практичния ход и конкретния съвет. При чат с момиче давай реални, естествени, кратки реплики, които звучат като написани от уверен жив човек, а не от робот или учебник.',
  ].join('\n');
}

/**
 * 2-step Internal Critic instruction injected automatically for complex/strategic queries or when Deep Mode is active.
 */
export function buildInternalCriticInstruction(): string {
  return [
    'ВЪТРЕШЕН КРИТИК (2-СТЪПКОВА САМОПРОВЕРКА — ИЗПЪЛНИ ТИХО ПРЕДИ ДА ОТГОВОРИШ):',
    '1) Вътрешно провери биометрията на потребителя, личните му правила от Локалния Мозък и наличната наука.',
    '2) Прегледай черновата си критично: изчисти всички клишета, общи приказки, слаби аргументи или противоречия с личните му правила и текущата умора.',
    '3) Изведи САМО финалния, пречистен, максимално точен отговор — БЕЗ да показваш черновата или да пишеш „Стъпка 1 / Стъпка 2“.',
  ].join('\n');
}

