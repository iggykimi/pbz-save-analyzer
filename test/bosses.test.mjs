import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyzeParsedSave } from '../docs/lib/analyzer.js';

const catalogs = Object.fromEntries([
  'equipment', 'items', 'bossDifficulties', 'codexEnemies', 'codexBooks',
  'codexMemories', 'codexMaps', 'translations', 'achievements',
].map(name => [name, JSON.parse(readFileSync(new URL(`../docs/catalogs/${name}.json`, import.meta.url)))]));

function analyze(records) {
  const document = { PBZGameSystem: {}, BossRecord: records };
  const slots = new Map([['AutoSave0', { document }]]);
  return analyzeParsedSave({ slots }, catalogs, { lang: 'en' }).slot;
}

const won = { Records: { '0_2': { AttemptCount: 3, KillCount: 1, BestTimeMs: 18000 } } };
const pending = { Records: { '0_2': { AttemptCount: 5, KillCount: 0, BestTimeMs: 0 } } };

test('a timed victory counts the two previous failed attempts', () => {
  const slot = analyze({ BP_Monster_ZuoShang: won });
  assert.equal(slot.bosses.totalBossDeaths, 2);
  assert.equal(slot.summary.fastestKill.bestTimeMs, 18000);
});

test('unfinished encounters do not inflate the average for defeated bosses', () => {
  const slot = analyze({ BP_Monster_ZuoShang: won, BP_Monster_PengMeng_Axe: pending });
  assert.equal(slot.bosses.totalBossDeaths, 7);
  assert.equal(slot.bosses.avgDeathsPerDefeated, 2);
});

test('an unfinished difficulty cannot replace a victory time with zero', () => {
  const mixed = { Records: { ...won.Records, '0_3': pending.Records['0_2'] } };
  const slot = analyze({ BP_Monster_ZuoShang: mixed });
  assert.equal(slot.summary.fastestKill.bestTimeMs, 18000);
  assert.equal(slot.bosses.topLongestBosses.length, 1);
});

test('a win without a recorded time is not a speed record', () => {
  const noTime = { Records: { '0_2': { AttemptCount: 1, KillCount: 1, BestTimeMs: 0 } } };
  assert.equal(analyze({ BP_Monster_ZuoShang: noTime }).summary.fastestKill, null);
});
