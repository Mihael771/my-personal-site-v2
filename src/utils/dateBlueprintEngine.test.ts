import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DATE_BUDGET_OPTIONS,
  DATE_STAGE_OPTIONS,
  DATE_TIME_OPTIONS,
  DATE_WEATHER_OPTIONS,
  formatDateBlueprintAsText,
  generateDateBlueprint,
} from './dateBlueprintEngine';

test('generateDateBlueprint returns an exact 3-part Bulgarian scenario for all 36 combinations of Stage × Budget × Time × Weather', () => {
  let combinationsChecked = 0;

  for (const stage of DATE_STAGE_OPTIONS) {
    for (const budget of DATE_BUDGET_OPTIONS) {
      for (const timeOfDay of DATE_TIME_OPTIONS) {
        for (const weather of DATE_WEATHER_OPTIONS) {
          combinationsChecked += 1;
          const res = generateDateBlueprint({
            stage: stage.id,
            budget: budget.id,
            timeOfDay: timeOfDay.id,
            weather: weather.id,
          });

          assert.equal(
            res.matchType,
            'exact',
            `Expected exact match for ${stage.id}/${budget.id}/${timeOfDay.id}/${weather.id}`,
          );
          assert.ok(res.scenario.title.length > 5);
          assert.ok(res.scenario.part1.title.length > 5);
          assert.ok(res.scenario.part1.description.length > 15);
          assert.ok(res.scenario.transition.length > 10);
          assert.ok(res.scenario.part2.title.length > 5);
          assert.ok(res.scenario.part2.description.length > 15);
          assert.equal(res.scenario.conversationSparks.length, 3);
          assert.equal(res.scenario.logistics.length, 2);
        }
      }
    }
  }

  assert.equal(combinationsChecked, 36);
});

test('generateDateBlueprint rotates cleanly to a different variant when seenIds is passed', () => {
  const filters = {
    stage: 'first_date' as const,
    budget: 'minimal' as const,
    timeOfDay: 'day' as const,
    weather: 'outdoor_warm' as const,
  };

  const first = generateDateBlueprint(filters, []);
  const second = generateDateBlueprint(filters, [first.scenario.id]);
  const third = generateDateBlueprint(filters, [
    first.scenario.id,
    second.scenario.id,
  ]);

  assert.notEqual(first.scenario.id, second.scenario.id);
  assert.notEqual(second.scenario.id, third.scenario.id);
  assert.equal(second.scenario.stage, 'first_date');
  assert.equal(second.scenario.weather, 'outdoor_warm');

  const text = formatDateBlueprintAsText(first.scenario);
  assert.match(text, /ПЛАН ЗА СРЕЩА:/);
  assert.match(text, /1\. ДВУЕТАПНА СТРУКТУРА/);
  assert.match(text, /2\. 3 ЕСТЕСТВЕНИ ТЕМИ \/ ЗАКАЧКИ/);
  assert.match(text, /3\. 2 ПРАКТИЧНИ ЛОГИСТИЧНИ ДЕТАЙЛА/);
});
