import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyzeParsedSave } from '../docs/lib/analyzer.js';

const catalogs = Object.fromEntries([
  'equipment', 'items', 'bossDifficulties', 'codexEnemies', 'codexBooks',
  'codexMemories', 'codexMaps', 'translations', 'achievements', 'skills', 'worldMap',
].map((name) => [name, JSON.parse(readFileSync(new URL(`../docs/catalogs/${name}.json`, import.meta.url)))]));

const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

function analyzeDoc(document, lang = 'en') {
  const slots = new Map([['AutoSave0', { document }]]);
  return analyzeParsedSave({ slots }, catalogs, { lang }).slot;
}

test('skills.json and worldMap.json contain zero CJK characters', () => {
  const skillsRaw = readFileSync(new URL('../docs/catalogs/skills.json', import.meta.url), 'utf8');
  const mapRaw = readFileSync(new URL('../docs/catalogs/worldMap.json', import.meta.url), 'utf8');
  assert.equal(CJK_RE.test(skillsRaw), false, 'skills.json should have zero CJK');
  assert.equal(CJK_RE.test(mapRaw), false, 'worldMap.json should have zero CJK');
  assert.equal(catalogs.skills.nodes.length, 32);
  assert.equal(catalogs.worldMap.regions.length, 8);
  assert.equal(catalogs.worldMap.pins.length, 74);
});

test('analyzeGrowth tracks 32 nodes, shard bottlenecks, Banyan trees, and hideouts', () => {
  const slot = analyzeDoc({
    PBZGameSystem: { CurrentLevelName: 'PBZ_Houjie_WP' },
    Player: { Dust: 250000 },
    AbilityNode_RenewalHun: {
      AbilityNodes: {
        HeiShi1: 1, HeiShi2: 1, HeiShi3: 1,
        ShaChiHuPo1: 1,
        MemoryFlower1: 1,
        TopRongShuZhiXin1: 1,
        BottomRongShuZhiXin1: 1,
      },
    },
    Inventory: {
      InventoryInfos: {
        Item_Piece_001: { CurrentAmount: 3, MaxAmount: 27 },
        Item_001: { CurrentAmount: 6, MaxAmount: 6 },
        Item_Piece_002: { CurrentAmount: 2, MaxAmount: 10 },
        Item_002: { CurrentAmount: 2, MaxAmount: 2 },
        I_060002: { CurrentAmount: 0, MaxAmount: 3 },
      },
    },
    Narrative: {
      NarrativeSavedQuests: [
        {
          QuestClass: '/Game/PBZstory/PBZQuest/Collect/RongShuZhiXin.RongShuZhiXin_C',
          QuestCompletion: 'EQuestCompletion::QC_Started',
          QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchActivating', TasksProgress: [1, 0, 1, 0, 0] }],
        },
        {
          QuestClass: '/Game/PBZstory/PBZQuest/Collect/JiaoTuSanKu.JiaoTuSanKu_C',
          QuestCompletion: 'EQuestCompletion::QC_Started',
          QuestBranches: [
            { BranchID: '1', BranchType: 'EBranchType::BranchCompleted', TasksProgress: [] },
            { BranchID: '2', BranchType: 'EBranchType::BranchActivating', TasksProgress: [1, 0, 1, 0, 0] },
          ],
        },
      ],
    },
  });

  const g = slot.growth;
  assert.equal(g.totalNodesCount, 32);
  assert.equal(g.unlockedNodesCount, 7);
  assert.equal(g.rows.blackstone.find((n) => n.isNext)?.id, 'HeiShi4');
  assert.equal(g.resources.blackstone.shardsToNext, 1);
  assert.equal(g.resources.amber.shardsToNext, 2);
  assert.equal(g.resources.banyan.treesDone, 2);
  assert.equal(g.resources.banyan.hideoutsDone, 2);
  assert.equal(g.resources.banyan.shopBoughtEstimate, 1);
  assert.equal(g.resources.banyan.affordableShopHearts, 2);
});

test('easyFlowers ranks visited 1-petal flowers first with HP bonuses and Blue/White split', () => {
  const slot = analyzeDoc({
    PBZGameSystem: { CurrentLevelName: 'PBZ_LuJiaCun_WP' },
    BellManager: { UnLockBigMapMaskWidgetNames: ['LuJiaCun'] },
    Inventory: {
      InventoryInfos: {
        F_05032: { CurrentAmount: 1, MaxAmount: 1 },
        F_05033: { CurrentAmount: 1, MaxAmount: 1 },
        F_05034: { CurrentAmount: 1, MaxAmount: 1 },
      },
    },
  });

  const fl = slot.growth.resources.flowers;
  assert.equal(fl.whiteTotal, 6);
  assert.equal(fl.blueTotal, 31);
  const top = slot.growth.easyFlowers[0];
  assert.equal(top.id, 'FA_0503');
  assert.equal(top.missingPetalsCount, 1);
  assert.equal(top.hpBonusPct, 7);
  assert.equal(top.isWhiteFlower, false);
});

test('analyzeWorldLocks detects openable Sha-Chi barriers and key doors accurately', () => {
  const slot = analyzeDoc({
    PBZGameSystem: {},
    Inventory: {
      ShaqiWeapons: ['TigerCannon'],
      ShaChiWeaponInfo: { TigerCannon: { ShaChiWeaponLevel: 1 } },
      InventoryInfos: {
        K_05001: { CurrentAmount: 1, MaxAmount: 1 },
      },
    },
    MapSubsystem: {
      FuJiZhiLin: {
        MapLockGroups: {
          0: {
            SwitchLockJsonArray: [],
            ShaChiLockJsonArray: [
              { Guid: 'PBZ_Fujizhilin_WP-BP_StoneWall_C_1', NeedShaChiWeaponIds: ['TigerCannon'], ActorLocation: { X: 1, Y: 2, Z: 3 } },
            ],
          },
        },
      },
      LuJiaCun: {
        MapLockGroups: {
          0: {
            SwitchLockJsonArray: [
              { Guid: 'PBZ_LuJiaCun_WP-BP_SingleDoor_Poverty_C_1', NeedItems: { K_05001: 1 } },
              { Guid: 'PBZ_LuJiaCun_WP-BP_SingleDoor_Poverty_C_2', NeedItems: { K_05006: 1 } },
            ],
            ShaChiLockJsonArray: [],
          },
        },
      },
    },
  });

  assert.equal(slot.worldLocks.total, 3);
  assert.equal(slot.worldLocks.lockedCount, 3);
  assert.equal(slot.worldLocks.canOpenNowCount, 2);
  assert.equal(slot.worldLocks.locks[0].canOpenNow, true);
  assert.equal(slot.worldLocks.locks[2].canOpenNow, false);
});

test('analyzeWorldMap syncs pin completion state and maps all bell prefixes', () => {
  const slot = analyzeDoc({
    PBZGameSystem: {},
    BellManager: {
      ActivateBellIDs: [
        'Bell_QingDaoFu',
        'Bell_LZSJ_001',
        'Bell_SXC_01',
        'Bell_SZ_001',
        'Bell_YXZR_001',
        'Bell_LYZ_001',
        'Bell_DDSD_001',
        'BrokenBell_HSSYJ_01',
        'Bell_XM_001',
      ],
    },
    Inventory: {
      InventoryInfos: {
        F_06031: { CurrentAmount: 1, MaxAmount: 1 },
      },
    },
    Narrative: {
      NarrativeSavedQuests: [
        {
          QuestClass: '/Game/PBZstory/PBZQuest/Collect/RongShuZhiXin.RongShuZhiXin_C',
          QuestCompletion: 'EQuestCompletion::QC_Started',
          QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchActivating', TasksProgress: [1, 0, 0, 0, 0] }],
        },
      ],
    },
  });

  assert.equal(slot.exploration.bellsByRegion.XiGu, 1);
  assert.equal(slot.exploration.bellsByRegion.FuJiZhiLin, 1);
  assert.equal(slot.exploration.bellsByRegion.LuJiaCun, 1);
  assert.equal(slot.exploration.bellsByRegion.PangZhen, 1);
  assert.equal(slot.exploration.bellsByRegion.ZhengDaoDaYing, 1);
  assert.equal(slot.exploration.bellsByRegion.MeiGuHu, 1);
  assert.equal(slot.exploration.bellsByRegion.DengDingShanDao, 1);
  assert.equal(slot.exploration.bellsByRegion.MeiGu_YiJi, 1);
  assert.equal(slot.exploration.bellsByRegion.XiMeng, 1);

  const banyanPin = slot.worldMap.pins.find((p) => p.id === 'c-banyan-912501');
  const flowerPin = slot.worldMap.pins.find((p) => p.id === 'c-pz-lion1');
  const otherPin = slot.worldMap.pins.find((p) => p.id === 'c-pz-lion2');
  assert.equal(banyanPin.completed, true);
  assert.equal(flowerPin.completed, true);
  assert.equal(otherPin.completed, false);
});
