import test from 'node:test';
import assert from 'node:assert/strict';

import {
  importGeminiChatToVault,
  parseGeminiChatIntoKnowledgeBlocks,
} from './geminiChatImporter';
import {
  clearWebKnowledgeForTests,
  computeWebKnowledgeStats,
  getAllWebKnowledge,
} from './imageVault';
import { DEFAULT_BRAIN_TELEMETRY, calculateBotIQ } from './localBrain';

test('parseGeminiChatIntoKnowledgeBlocks splits long text into <=600 char semantic blocks, auto-detects domains in general mode, and cleans chat markers', () => {
  const longChat = `
You said:
Как да подобря хипертрофията, съня и либидото?

Gemini said:
# Хипертрофия и прогресивно натоварване
За максимален мускулен растеж при набирания, лежанка и клек поддържай между 10 и 18 тежки серии седмично на мускулна група с 1 до 2 повторения в резерв (RIR). Механичното напрежение в разтегната позиция и контролираната ексцентрична фаза от 2-3 секунди стимулират най-силно миофибриларната хипертрофия.

# Сън и HRV възстановяване
Осигури 7.5 до 8.5 часа сън в хладна тъмна стая и спри кофеина поне 8 часа преди лягане, за да защитиш дълбокия сън, HRV и сутрешния кортизолов ритъм. Магнезий бисглицинат 300 мг вечер подпомага парасимпатиковата нервна система.

# Сексуално здраве и интимност
Редовната комуникация на среща, спокойното темпо и упражненията за тазово дъно (обратен кегел) подобряват кръвотока, ерекцията, либидото и увереността в интимната близост.
`;

  const preview = parseGeminiChatIntoKnowledgeBlocks(longChat, {
    domainChoice: 'general',
    maxChunkChars: 600,
  });

  assert.ok(preview.items.length >= 3);
  for (const item of preview.items) {
    assert.ok(item.summary.length <= 600, `Block exceeded 600 chars: ${item.summary.length}`);
    assert.equal(item.sourceName, 'GeminiMentor');
    assert.ok(item.keywords.length >= 2);
    assert.ok(!item.summary.includes('Gemini said:'));
  }

  assert.ok(preview.byDomain.sport >= 1);
  assert.ok(preview.byDomain.health >= 1);
  assert.ok(preview.byDomain.sexology_love >= 1);
});

test('parseGeminiChatIntoKnowledgeBlocks handles oversized >1500 char paragraph on sentence boundaries and unlimited (>60) blocks without cap', () => {
  const longParagraph = Array.from(
    { length: 20 },
    (_, i) =>
      `Изречение номер ${i + 1} описва конкретен биомеханичен детайл за силовата тренировка, стабилността на раменния пояс и прогресията на тежестите с уникален индекс alpha${i + 1}x.`,
  ).join(' ');

  const splitPreview = parseGeminiChatIntoKnowledgeBlocks(longParagraph, {
    domainChoice: 'sport',
    maxChunkChars: 600,
  });
  assert.ok(splitPreview.items.length >= 4);
  for (const item of splitPreview.items) {
    assert.ok(item.summary.length <= 600);
    assert.equal(item.domain, 'sport');
  }

  // Unlimited blocks (>60 unique blocks)
  const manyBlocksText = Array.from(
    { length: 65 },
    (_, i) =>
      `## Тема ${i + 1}\nУникално знание номер ${i + 1} с код blocktoken${i + 1}z относно възстановяването, биометрията и адаптацията при високи натоварвания в ден ${i + 1}.`,
  ).join('\n\n');

  const unlimitedPreview = parseGeminiChatIntoKnowledgeBlocks(manyBlocksText, {
    domainChoice: 'general',
  });
  assert.equal(unlimitedPreview.items.length, 65, 'Must NOT cap imported blocks at 50');
});

test('importGeminiChatToVault deduplicates internal + existing IndexedDB blocks, tags dating profile, and raises Bot IQ', async () => {
  await clearWebKnowledgeForTests();
  const iqBefore = calculateBotIQ(
    [],
    computeWebKnowledgeStats(await getAllWebKnowledge()),
    DEFAULT_BRAIN_TELEMETRY,
  ).totalIq;

  const profileChat = `
# Първа среща и динамика
Мария реагира много позитивно на спокойна увереност, хумор и конкретни предложения за вечерна разходка, вместо дълго чатене без план.

Мария реагира много позитивно на спокойна увереност, хумор и конкретни предложения за вечерна разходка, вместо дълго чатене без план.

# Граници и реципрочност
Когато дадеш пространство след среща, тя сама инициира следващия контакт до 24 часа — избягвай двойни съобщения и пази баланса 50/50.
`;

  const firstImport = await importGeminiChatToVault(profileChat, {
    domainChoice: 'sexology_love',
    profileName: 'Мария',
    topicHint: 'Динамика след среща',
  });

  assert.equal(firstImport.addedCount, 2);
  assert.equal(firstImport.skippedDuplicatesCount, 1);
  assert.equal(firstImport.totalVaultCount, 2);
  assert.ok(firstImport.profileSummaryText.includes('Мария'));
  assert.ok(firstImport.itemsAdded.every((i) => i.sourceName === 'GeminiMentor'));
  assert.ok(firstImport.itemsAdded.every((i) => i.domain === 'sexology_love'));
  assert.ok(firstImport.itemsAdded.every((i) => i.topic.includes('Мария')));
  assert.ok(firstImport.itemsAdded.every((i) => i.keywords.includes('мария')));

  // Re-importing the exact same chat + 1 new block skips old blocks and adds only the 1 new block
  const extendedChat = `${profileChat}\n\n# Нова идея за уикенда\nПредложи кратко пътуване или джаз бар в събота вечер, където атмосферата предразполага към близост и смях.`;
  const secondImport = await importGeminiChatToVault(extendedChat, {
    domainChoice: 'sexology_love',
    profileName: 'Мария',
  });

  assert.equal(secondImport.addedCount, 1);
  assert.ok(secondImport.skippedDuplicatesCount >= 2);
  assert.equal(secondImport.totalVaultCount, 3);

  const iqAfter = calculateBotIQ(
    [],
    computeWebKnowledgeStats(await getAllWebKnowledge()),
    DEFAULT_BRAIN_TELEMETRY,
  ).totalIq;
  assert.ok(iqAfter > iqBefore, `Expected Bot IQ to rise (${iqBefore} -> ${iqAfter})`);
});
