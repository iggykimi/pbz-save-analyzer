// Shared pure-ES save analysis engine (runs identically in browser & Node.js)

const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

const DIFFICULTY_MODE_MAP = {
  es: { 0: 'Auxiliar', 1: 'Historia', 2: 'Normal', 3: 'Difícil', 4: '66 Días' },
  en: { 0: 'Auxiliary', 1: 'Story', 2: 'Normal', 3: 'Hard', 4: '66 Days' },
};

const QUEST_TYPE_LABELS = {
  es: { Main: 'Principal', Branch: 'Historia secundaria', Simple: 'Secundaria', Collect: 'Colección', Tutorial: 'Tutorial', Other: 'Otra' },
  en: { Main: 'Main Story', Branch: 'Side Tale', Simple: 'Side Quest', Collect: 'Collection', Tutorial: 'Tutorial', Other: 'Other' },
};

const DIFF_TIER_LABELS = {
  es: { Auxiliary: 'Auxiliar', Story: 'Historia', Normal: 'Normal', Hard: 'Difícil', '66 Days': '66 Días' },
  en: { Auxiliary: 'Auxiliary', Story: 'Story', Normal: 'Normal', Hard: 'Hard', '66 Days': '66 Days' },
};

const ITEM_GROUP_LABELS = {
  es: { consumable: 'Consumible / Piedra', 'weapon-material': 'Material de Forja', 'snap-soul-material': 'Soul Temper', book: 'Libro / Página', memory: 'Flor / Pétalo', 'quest-key': 'Objeto Clave', other: 'Otro' },
  en: { consumable: 'Consumable / Relic', 'weapon-material': 'Forging Material', 'snap-soul-material': 'Soul Temper', book: 'Book / Page', memory: 'Memory / Petal', 'quest-key': 'Key Item', other: 'Other' },
};

const ACH_CATEGORY_LABELS = {
  es: { story: 'Historia', boss: 'Jefes', side: 'Secundarias', explore: 'Colección y Mejora', combat: 'Combate', other: 'Otros' },
  en: { story: 'Story', boss: 'Bosses', side: 'Side Tales', explore: 'Collection & Upgrades', combat: 'Combat', other: 'Other' },
};

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function containsCjk(str) {
  return typeof str === 'string' && CJK_RE.test(str);
}

function readableId(id) {
  return String(id || '')
    .replace(/^BP_Monster_/, '')
    .replace(/^AC_/, '')
    .replace(/^Tutorial_/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
}

function cleanText(candidate, fallbackId) {
  if (typeof candidate === 'string' && candidate.trim() && !containsCjk(candidate)) {
    return candidate.trim();
  }
  return readableId(fallbackId) || String(fallbackId || '—');
}

function pickLocalized(dictEntry, catalogEntry, fallbackId, lang) {
  if (dictEntry) {
    const val = dictEntry[lang] || dictEntry.en || dictEntry.es;
    if (val && !containsCjk(val)) return val;
  }
  if (catalogEntry) {
    const val = catalogEntry[lang] || catalogEntry.en;
    if (val && !containsCjk(val)) return val;
  }
  return cleanText(null, fallbackId);
}

function buildCatalogIndex(catalogs, lang) {
  const tr = catalogs.translations || {};
  const mapsList = (catalogs.codexMaps?.maps || []).map((m) => {
    const t = tr.maps?.[m.id];
    const name = t ? (t[lang] || t.en || t.es) : cleanText(m.en, m.id);
    return { id: m.id, name, order: t?.order ?? m.order ?? 99 };
  });
  mapsList.sort((a, b) => a.order - b.order);

  const mapByLower = new Map(mapsList.map((m) => [m.id.toLowerCase(), m]));

  function resolveMap(rawMapId) {
    if (!rawMapId || rawMapId === 'None') return null;
    const lower = String(rawMapId).toLowerCase();
    const direct = mapByLower.get(lower);
    if (direct) return direct;
    for (const [k, m] of mapByLower.entries()) {
      if (lower.includes(k)) return m;
    }
    return null;
  }

  const equipmentById = new Map((catalogs.equipment || []).map((e) => [e.id, e]));
  const itemById = new Map((catalogs.items || []).map((i) => [i.id, i]));
  const diffByKey = new Map((catalogs.bossDifficulties || []).map((d) => [d.key, d]));
  const memoryEntries = [...(catalogs.codexMemories?.flowers || []), ...(catalogs.codexMemories?.petals || [])];
  const memoryById = new Map(memoryEntries.map((m) => [m.id, m]));
  const achCatalog = Array.isArray(catalogs.achievements) ? catalogs.achievements : [];

  return { tr, mapsList, resolveMap, equipmentById, itemById, diffByKey, memoryById, achCatalog };
}

function formatDifficulty(key, idx, lang) {
  const hit = idx.diffByKey.get(key);
  const tiers = DIFF_TIER_LABELS[lang] || DIFF_TIER_LABELS.en;
  if (hit && hit.en) {
    let label = hit.en;
    for (const [enTier, locTier] of Object.entries(tiers)) {
      label = label.replace(enTier, locTier);
    }
    if (lang === 'es') {
      label = label.replace(/^Cycle\s+(\d+)/, 'Ciclo $1');
    }
    return { key, label, order: hit.order ?? 999 };
  }
  return { key, label: key, order: 999 };
}

function normalizeAchId(raw) {
  const m = /^__?(ACH_\d+)(?:_.*)?$/i.exec(String(raw || '').trim());
  return m ? m[1].toUpperCase() : String(raw || '').trim();
}

function resolveAchievementElement(raw, idx, lang) {
  const key = String(raw || '').trim();
  let name;
  const eqCat = idx.equipmentById.get(key);
  if (eqCat || idx.tr.equipment?.[key]) {
    name = pickLocalized(idx.tr.equipment?.[key], eqCat, key, lang);
  } else {
    const memCat = idx.memoryById.get(key);
    if (memCat || idx.tr.items?.[key]) {
      name = pickLocalized(idx.tr.items?.[key], memCat, key, lang);
    } else {
      name = translateAchievementElement(key, idx, lang);
    }
  }
  return { id: containsCjk(key) ? name : key, name };
}

function translateAchievementElement(raw, idx, lang) {
  if (!containsCjk(raw)) return raw;
  const direct = idx.tr.achievementElements?.[raw];
  if (direct) return direct[lang] || direct.en || direct.es;

  const prefixMap = {
    zlgw: 'ZhuLinGuWu', xg: 'XiGu', fjzl: 'FuJiZhiLin', ljc: 'LuJiaCun',
    pz: 'PangZhen', hj: 'HouJie', zddy: 'ZhengDaoDaYing', mgh: 'MeiGuHu',
    ddsd: 'DengDingShanDao', mgyj: 'MeiGu_YiJi', xm: 'XiMeng', dhy: 'DuanHunYa', dhs: 'DuanHunShan',
  };
  const parts = String(raw).split('.');
  const regionCode = prefixMap[parts[0]?.toLowerCase()];
  const region = regionCode ? idx.resolveMap(regionCode)?.name : null;
  if (region) {
    return lang === 'es' ? `${region} · Hito completado` : `${region} · Milestone cleared`;
  }
  return lang === 'es' ? 'Hito de progreso registrado' : 'Milestone recorded';
}

function isPlayableSlot(name, doc) {
  if (!doc || typeof doc !== 'object') return false;
  if (name === '__Advanced__' || name === '__Achievements__') return false;
  return Boolean(doc.PBZGameSystem || doc.Inventory || doc.Narrative);
}

function mapBellToRegion(bellId) {
  const s = String(bellId || '');
  if (s.startsWith('Bell_NLES') || s.startsWith('Bell_QingDaoFu')) return 'XiGu';
  if (s.startsWith('Bell_LZSJ') || s.startsWith('Bell_FJZL') || s.startsWith('Brokenbell_Fuji')) return 'FuJiZhiLin';
  if (s.startsWith('Bell_SXC') || s.startsWith('BrokenBell_LJC')) return 'LuJiaCun';
  if (s.startsWith('Bell_SZ') || s.startsWith('Bell_PZ') || s.startsWith('Bell_DP')) return 'PangZhen';
  if (s.startsWith('Brokenbell_DaYing') || s.startsWith('Bell_ZDDY') || s.startsWith('Bell_YXZR')) return 'ZhengDaoDaYing';
  if (s.startsWith('Bell_MGH') || s.startsWith('BrokenBell_MGH') || s.startsWith('Bell_LYZ')) return 'MeiGuHu';
  if (s.startsWith('Bell_DDSD')) return 'DengDingShanDao';
  if (s.startsWith('BrokenBell_HSSYJ')) return 'MeiGu_YiJi';
  if (s.startsWith('Bell_XM')) return 'XiMeng';
  if (s.startsWith('Bell_DHY') || s.startsWith('BrokenBell_DHY')) return 'DuanHunYa';
  if (s.startsWith('Bell_DHS') || s.startsWith('BrokenBell_DHS')) return 'DuanHunShan';
  return null;
}

function buildGlobalData(slotsMap, catalogs, idx, lang) {
  const adv = slotsMap.get('__Advanced__')?.document || null;
  const ach = slotsMap.get('__Achievements__')?.document || null;
  const codex = isPlainObject(adv?.Codex) ? adv.Codex : {};

  const discoveredSet = new Set(
    (Array.isArray(codex.DiscoveredEnemies) ? codex.DiscoveredEnemies : [])
      .filter((x) => typeof x === 'string')
      .map((x) => x.toLowerCase()),
  );
  const revealedSet = new Set(
    (Array.isArray(codex.RevealedEnemies) ? codex.RevealedEnemies : [])
      .filter((x) => typeof x === 'string')
      .map((x) => x.toLowerCase()),
  );

  const enemies = (catalogs.codexEnemies?.enemies || []).map((e) => {
    const cls = String(e.enemyClass || '').toLowerCase();
    const mapInfo = idx.resolveMap(e.ownMapId);
    const enemyTypeRaw = e.enemyType || (e.isBoss ? 'Boss' : 'Mob');
    const enemyTypeLabel =
      idx.tr.enemyTypes?.[enemyTypeRaw]?.[lang] ||
      (e.isBoss ? (lang === 'es' ? 'Jefe' : 'Boss') : (lang === 'es' ? 'Enemigo' : 'Enemy'));

    return {
      id: e.id,
      name: pickLocalized(idx.tr.enemies?.[e.id], e, e.id, lang),
      isBoss: Boolean(e.isBoss),
      enemyType: enemyTypeRaw,
      enemyTypeLabel,
      ownMapId: mapInfo?.id || e.ownMapId || '',
      mapName: mapInfo?.name || cleanText(e.ownMapId, e.ownMapId || 'Unknown'),
      regionOrder: mapInfo?.order ?? 99,
      displayOrder: e.displayOrder ?? 9999,
      discovered: discoveredSet.has(cls),
      revealed: revealedSet.has(cls),
    };
  });

  enemies.sort((a, b) => a.regionOrder - b.regionOrder || a.displayOrder - b.displayOrder);

  const unlockedIds = Array.isArray(ach?.UnlockedIds) ? ach.UnlockedIds : [];
  const unlockedSet = new Set(unlockedIds.map((id) => normalizeAchId(id)));
  const countersObj = isPlainObject(ach?.Counters) ? ach.Counters : {};
  const completedElementsObj = isPlainObject(ach?.CompletedElements) ? ach.CompletedElements : {};
  const platformPending = Array.isArray(ach?.PlatformPending) ? ach.PlatformPending : [];

  const mergedCounterMap = new Map();
  const counterKeys = new Set([...Object.keys(countersObj), ...Object.keys(completedElementsObj)]);
  for (const rawKey of counterKeys) {
    const normId = normalizeAchId(rawKey);
    const rawEls = Array.isArray(completedElementsObj[rawKey]) ? completedElementsObj[rawKey] : [];
    const resolvedEls = rawEls.map((el) => resolveAchievementElement(el, idx, lang));
    const countVal = typeof countersObj[rawKey] === 'number' ? countersObj[rawKey] : resolvedEls.length;
    const prev = mergedCounterMap.get(normId);
    if (!prev) {
      mergedCounterMap.set(normId, { id: normId, rawId: rawKey, count: countVal, elements: resolvedEls });
    } else {
      const seenEl = new Set(prev.elements.map((e) => e.id));
      for (const el of resolvedEls) {
        if (!seenEl.has(el.id)) {
          prev.elements.push(el);
          seenEl.add(el.id);
        }
      }
      prev.count = Math.max(prev.count, countVal);
    }
  }

  const counters = [...mergedCounterMap.values()]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((c) => ({ id: c.id, rawId: c.rawId, count: c.count, elements: c.elements }));

  const catLabels = ACH_CATEGORY_LABELS[lang] || ACH_CATEGORY_LABELS.en;
  const catalogAchMap = new Map(idx.achCatalog.map((a) => [a.id, a]));
  const items = idx.achCatalog.map((entry) => {
    const loc = entry[lang] || entry.en || {};
    const unlocked = unlockedSet.has(entry.id);
    const cEntry = mergedCounterMap.get(entry.id);
    const metaCount = entry.isMeta ? unlockedIds.filter((x) => normalizeAchId(x) !== 'ACH_066').length : (cEntry?.count ?? 0);
    const count = unlocked && entry.target ? Math.max(metaCount, entry.target) : metaCount;
    const elements = cEntry?.elements || [];
    return {
      id: entry.id,
      name: loc.name || entry.id,
      desc: loc.desc || '',
      category: entry.category || 'other',
      categoryLabel: catLabels[entry.category] || catLabels.other,
      hidden: Boolean(entry.hidden),
      missable: Boolean(entry.missable),
      isMeta: Boolean(entry.isMeta),
      unlocked,
      count,
      target: entry.target ?? null,
      elements,
      inProgress: !unlocked && count > 0,
      questShortNames: Array.isArray(entry.questShortNames) ? entry.questShortNames : [],
      blockedByQuests: [],
    };
  });

  // Fallback for any unknown unlocked or counter IDs not yet in catalog
  for (const rawId of new Set([...unlockedSet, ...mergedCounterMap.keys()])) {
    if (catalogAchMap.has(rawId)) continue;
    const unlocked = unlockedSet.has(rawId);
    const cEntry = mergedCounterMap.get(rawId);
    const count = cEntry?.count ?? 0;
    items.push({
      id: rawId,
      name: rawId,
      desc: '',
      category: 'other',
      categoryLabel: catLabels.other,
      hidden: false,
      missable: false,
      isMeta: false,
      unlocked,
      count,
      target: null,
      elements: cEntry?.elements || [],
      inProgress: !unlocked && count > 0,
      questShortNames: [],
      blockedByQuests: [],
    });
  }

  return {
    hasAdvanced: Boolean(adv),
    hasAchievements: Boolean(ach),
    lastContinueSlot: adv?.LastContinueSlot || null,
    codex: {
      total: enemies.length,
      discoveredCount: enemies.filter((e) => e.discovered).length,
      revealedCount: enemies.filter((e) => e.revealed).length,
      bossTotal: enemies.filter((e) => e.isBoss).length,
      bossDiscoveredCount: enemies.filter((e) => e.isBoss && e.discovered).length,
      enemies,
    },
    achievements: {
      total: items.length,
      unlockedIds,
      unlockedCount: items.filter((a) => a.unlocked).length,
      inProgressCount: items.filter((a) => a.inProgress).length,
      missableCount: items.filter((a) => a.missable).length,
      counters,
      items,
      platformPending,
    },
  };
}

function detectVisitedRegions(doc, globalEnemies, idx) {
  const visited = new Set(['ZhuLinGuWu']);
  const fogByRegion = {};

  const bells = isPlainObject(doc.BellManager) ? doc.BellManager : {};
  for (const rawName of Array.isArray(bells.UnLockBigMapMaskWidgetNames) ? bells.UnLockBigMapMaskWidgetNames : []) {
    const m = idx.resolveMap(rawName);
    if (m) visited.add(m.id);
  }
  if (isPlainObject(bells.RecentlyInteractedBellIDByMap)) {
    for (const rawMap of Object.keys(bells.RecentlyInteractedBellIDByMap)) {
      const m = idx.resolveMap(rawMap);
      if (m) visited.add(m.id);
    }
  }

  const mapSub = isPlainObject(doc.MapSubsystem) ? doc.MapSubsystem : {};
  const masks = isPlainObject(mapSub.UnLockMaskInfos) ? mapSub.UnLockMaskInfos : {};
  for (const [rawRegion, layers] of Object.entries(masks)) {
    const count = isPlainObject(layers)
      ? Object.values(layers).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0)
      : 0;
    const m = idx.resolveMap(rawRegion);
    if (m && count > 0) {
      visited.add(m.id);
      fogByRegion[m.id] = (fogByRegion[m.id] || 0) + count;
    }
  }

  const gs = isPlainObject(doc.PBZGameSystem) ? doc.PBZGameSystem : {};
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  for (const raw of [inv.CurrentMapID, gs.CurrentLevelName]) {
    const m = idx.resolveMap(raw);
    if (m) visited.add(m.id);
  }

  const bossRoot = isPlainObject(doc.BossRecord) ? doc.BossRecord : {};
  const bossById = new Map(globalEnemies.filter((e) => e.isBoss).map((e) => [e.id, e]));
  for (const bossId of Object.keys(bossRoot)) {
    const e = bossById.get(bossId);
    if (e) {
      const m = idx.resolveMap(e.ownMapId);
      if (m) visited.add(m.id);
    }
  }

  return { visited, fogByRegion };
}

function analyzeExploration(doc, fogByRegion, idx) {
  const bells = isPlainObject(doc.BellManager) ? doc.BellManager : {};
  const activatedBells = Array.isArray(bells.ActivateBellIDs) ? bells.ActivateBellIDs : [];
  const craneBells = Array.isArray(bells.ActivateCraneBellIDs) ? bells.ActivateCraneBellIDs : [];
  const totalFogZones = Object.values(fogByRegion).reduce((s, n) => s + n, 0);

  const bellsByRegion = {};
  const craneBellsByRegion = {};
  for (const b of activatedBells) {
    const r = mapBellToRegion(b);
    if (r) bellsByRegion[r] = (bellsByRegion[r] || 0) + 1;
  }
  for (const b of craneBells) {
    const r = mapBellToRegion(b);
    if (r) craneBellsByRegion[r] = (craneBellsByRegion[r] || 0) + 1;
  }

  const lam = isPlainObject(doc.LevelActorManager) ? doc.LevelActorManager : {};
  const chestsByRegion = {};
  let chestsCount = 0;
  for (const key of Object.keys(lam)) {
    if (!key.includes('BP_Chest')) continue;
    chestsCount++;
    const mapPrefix = key.split('-')[0] || '';
    const m = idx?.resolveMap?.(mapPrefix);
    const regionId = m?.id || (mapPrefix.includes('Huanshuyiji') ? 'MeiGu_YiJi' : null);
    if (regionId) chestsByRegion[regionId] = (chestsByRegion[regionId] || 0) + 1;
  }

  return {
    activatedBellsCount: activatedBells.length,
    bellCatalogTotal: 161,
    craneBellsCount: craneBells.length,
    chestsCount,
    chestsByRegion,
    totalFogZones,
    fogByRegion,
    bellsByRegion,
    craneBellsByRegion,
  };
}

function analyzeBosses(doc, globalEnemies, visitedRegions, idx, lang) {
  const bossRoot = isPlainObject(doc.BossRecord) ? doc.BossRecord : {};
  const codexBossById = new Map();
  for (const e of globalEnemies) {
    if (e.isBoss) codexBossById.set(e.id, e);
  }

  const allBossIds = new Set([...codexBossById.keys(), ...Object.keys(bossRoot)]);
  const rows = [];
  let totalKills = 0;
  let totalBossDeaths = 0;
  let defeatedCount = 0;
  let firstTryCount = 0;
  let totalBestTimeMs = 0;

  for (const bossId of allBossIds) {
    const codexEntry = codexBossById.get(bossId);
    const saveEntry = isPlainObject(bossRoot[bossId]) ? bossRoot[bossId] : null;
    const recordsObj = isPlainObject(saveEntry?.Records) ? saveEntry.Records : {};

    const recordEntries = Object.entries(recordsObj)
      .filter(([, val]) => isPlainObject(val))
      .map(([diffKey, val]) => {
        const diff = formatDifficulty(diffKey, idx, lang);
        const attemptCount = typeof val.AttemptCount === 'number' ? val.AttemptCount : 0;
        const killCount = typeof val.KillCount === 'number' ? val.KillCount : 0;
        const deathCount = Math.max(0, attemptCount - killCount);
        const bestTimeMs = killCount > 0 && Number.isFinite(val.BestTimeMs) && val.BestTimeMs > 0 ? val.BestTimeMs : null;
        return {
          difficultyKey: diffKey,
          difficultyLabel: diff.label,
          difficultyOrder: diff.order,
          attemptCount,
          killCount,
          deathCount,
          defeated: killCount > 0,
          bestTimeMs,
        };
      })
      .sort((a, b) => a.difficultyOrder - b.difficultyOrder);

    const bossKills = recordEntries.reduce((sum, r) => sum + r.killCount, 0);
    const bossDeaths = recordEntries.reduce((sum, r) => sum + r.deathCount, 0);
    const defeated = recordEntries.some((r) => r.defeated);
    const totalAttempts = recordEntries.reduce((sum, r) => sum + r.attemptCount, 0);
    const attempted = totalAttempts > 0 || defeated;
    const firstTry = defeated && totalAttempts === bossKills && bossDeaths === 0;
    const bestTimes = recordEntries.map((r) => r.bestTimeMs).filter((t) => t !== null);
    const bestTimeMs = bestTimes.length > 0 ? Math.min(...bestTimes) : null;

    totalKills += bossKills;
    totalBossDeaths += bossDeaths;
    if (defeated) {
      defeatedCount++;
      if (bestTimeMs !== null) totalBestTimeMs += bestTimeMs;
    }
    if (firstTry) firstTryCount++;

    const ownMapId = codexEntry?.ownMapId || '';
    const mapInfo = idx.resolveMap(ownMapId);
    const regionId = mapInfo?.id || ownMapId || (bossId === 'BP_Monster_HookMan' ? 'XiGu' : 'Unknown');
    const resolvedFallbackMap = idx.resolveMap(regionId);
    const regionOrder = mapInfo?.order ?? resolvedFallbackMap?.order ?? 99;
    const regionName = mapInfo?.name || resolvedFallbackMap?.name || (lang === 'es' ? 'Otra zona' : 'Other Area');
    const regionVisited = visitedRegions.has(regionId) || attempted;

    rows.push({
      bossId,
      name: codexEntry ? codexEntry.name : pickLocalized(idx.tr.enemies?.[bossId], null, bossId, lang),
      isCodexBoss: Boolean(codexEntry),
      ownMapId: regionId,
      mapName: regionName,
      regionOrder,
      regionVisited,
      displayOrder: codexEntry?.displayOrder ?? 9999,
      discovered: Boolean(codexEntry?.discovered || attempted),
      defeated,
      attempted,
      firstTry,
      totalAttempts,
      totalKills: bossKills,
      totalDeaths: bossDeaths,
      bestTimeMs,
      records: recordEntries,
    });
  }

  rows.sort((a, b) => a.regionOrder - b.regionOrder || a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

  const mapHighlight = (b) => ({
    bossId: b.bossId,
    name: b.name,
    mapName: b.mapName,
    deaths: b.totalDeaths,
    kills: b.totalKills,
    bestTimeMs: b.bestTimeMs,
  });

  const topHardestBosses = rows
    .filter((b) => b.attempted && b.totalDeaths > 0)
    .sort((a, b) => b.totalDeaths - a.totalDeaths || (b.bestTimeMs ?? 0) - (a.bestTimeMs ?? 0))
    .slice(0, 6)
    .map(mapHighlight);

  const topLongestBosses = rows
    .filter((b) => b.defeated && typeof b.bestTimeMs === 'number' && b.bestTimeMs > 0)
    .sort((a, b) => b.bestTimeMs - a.bestTimeMs)
    .slice(0, 6)
    .map(mapHighlight);

  const deathsBeforeWins = rows.reduce((sum, b) => sum + (b.defeated ? b.totalDeaths : 0), 0);
  const codexDefeatedCount = rows.filter((r) => r.isCodexBoss && r.defeated).length;

  return {
    totalCatalogBosses: codexBossById.size,
    totalEncounters: rows.length,
    codexDefeatedCount,
    defeatedCount,
    attemptedCount: rows.filter((r) => r.attempted).length,
    firstTryCount,
    totalKills,
    totalBossDeaths,
    avgDeathsPerDefeated: defeatedCount > 0 ? Number((deathsBeforeWins / defeatedCount).toFixed(1)) : null,
    totalBestTimeMs,
    topHardestBosses,
    topLongestBosses,
    rows,
  };
}

function analyzeEquipment(doc, catalogs, idx, lang) {
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  const equippedMain = new Set((Array.isArray(inv.MainWeapons) ? inv.MainWeapons : []).filter((x) => x && x !== 'None'));
  const activeMainId = typeof inv.CurrentMainWeaponID === 'string' ? inv.CurrentMainWeaponID : '';
  const equippedPhantom = new Set((Array.isArray(inv.ShaqiWeapons) ? inv.ShaqiWeapons : []).filter((x) => x && x !== 'None'));
  const equippedAccessories = new Set((Array.isArray(inv.AccessoryIDs) ? inv.AccessoryIDs : []).filter((x) => x && x !== 'None'));

  const specs = [
    { category: 'main-weapon', label: lang === 'es' ? 'Armas principales' : 'Main Weapons', field: 'MainWeaponInfos', levelField: 'WeaponLevel', defaultLevel: 1, eqSet: equippedMain },
    { category: 'phantom-weapon', label: 'Phantom Edges', field: 'ShaChiWeaponInfo', levelField: 'ShaChiWeaponLevel', defaultLevel: 1, eqSet: equippedPhantom },
    { category: 'accessory', label: lang === 'es' ? 'Accesorios' : 'Accessories', field: 'AccessoryInfos', levelField: 'CurrentLevel', defaultLevel: 0, eqSet: equippedAccessories },
  ];

  const categories = {};
  for (const spec of specs) {
    const infos = isPlainObject(inv[spec.field]) ? inv[spec.field] : {};
    const catalogItems = (catalogs.equipment || []).filter((e) => e.category === spec.category);
    const seenIds = new Set();
    const items = [];

    for (const catItem of catalogItems) {
      seenIds.add(catItem.id);
      const ownedRec = isPlainObject(infos[catItem.id]) ? infos[catItem.id] : null;
      const owned = ownedRec !== null;
      const rawLevel = owned ? ownedRec[spec.levelField] : null;
      const level = owned ? (typeof rawLevel === 'number' ? rawLevel : spec.defaultLevel) : 0;

      items.push({
        id: catItem.id,
        category: spec.category,
        name: pickLocalized(idx.tr.equipment?.[catItem.id], catItem, catItem.id, lang),
        owned,
        equipped: owned && spec.eqSet.has(catItem.id),
        isActiveMain: spec.category === 'main-weapon' && catItem.id === activeMainId,
        level,
        maxLevel: catItem.maxLevel ?? 1,
        snapSoul: Boolean(ownedRec?.AlreadySnapSoul),
        acquiredCycle: ownedRec?.AcquiredCycle ?? null,
        acquiredAt: ownedRec?.DateTime || ownedRec?.DirtyTime || null,
        uncatalogued: false,
      });
    }

    for (const [id, ownedRec] of Object.entries(infos)) {
      if (seenIds.has(id) || !isPlainObject(ownedRec)) continue;
      const rawLevel = ownedRec[spec.levelField];
      const level = typeof rawLevel === 'number' ? rawLevel : spec.defaultLevel;
      items.push({
        id,
        category: spec.category,
        name: pickLocalized(idx.tr.equipment?.[id], null, id, lang),
        owned: true,
        equipped: spec.eqSet.has(id),
        isActiveMain: spec.category === 'main-weapon' && id === activeMainId,
        level,
        maxLevel: Math.max(level, spec.defaultLevel),
        snapSoul: Boolean(ownedRec.AlreadySnapSoul),
        acquiredCycle: ownedRec.AcquiredCycle ?? null,
        acquiredAt: ownedRec.DateTime || ownedRec.DirtyTime || null,
        uncatalogued: true,
      });
    }

    items.sort((a, b) => {
      if (a.equipped !== b.equipped) return a.equipped ? -1 : 1;
      if (a.owned !== b.owned) return a.owned ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    categories[spec.category] = {
      category: spec.category,
      label: spec.label,
      ownedCount: items.filter((i) => i.owned).length,
      totalCount: catalogItems.length,
      items,
    };
  }

  return categories;
}

function analyzeMedicines(doc, idx, lang) {
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  const meds = isPlainObject(inv.MedicineInfos) ? inv.MedicineInfos : {};
  const topMed = typeof inv.TopMedicine === 'string' ? inv.TopMedicine : '';
  const bottomMed = typeof inv.BottomMedicine === 'string' ? inv.BottomMedicine : '';

  return Object.entries(meds).map(([id, val]) => ({
    id,
    name: pickLocalized(idx.tr.medicines?.[id], idx.itemById.get(id), id, lang),
    currentLevel: val?.CurrentLevel ?? 0,
    currentTime: val?.CurrentTime ?? 0,
    maxTime: val?.MaxTime ?? 0,
    equippedSlot: id === topMed ? 'top' : (id === bottomMed ? 'bottom' : null),
  }));
}

function analyzeLoadout(doc, equipment, medicines) {
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  const findEq = (cat, id) => equipment[cat]?.items.find((x) => x.id === id) || null;
  const findMed = (id) => medicines.find((m) => m.id === id) || null;

  const mainIds = (Array.isArray(inv.MainWeapons) ? inv.MainWeapons : []).filter((x) => x && x !== 'None');
  const activeMainWeaponId = typeof inv.CurrentMainWeaponID === 'string' ? inv.CurrentMainWeaponID : '';
  const phantomIds = (Array.isArray(inv.ShaqiWeapons) ? inv.ShaqiWeapons : []).filter((x) => x && x !== 'None');
  const accessoryIds = Array.isArray(inv.AccessoryIDs) ? inv.AccessoryIDs : [];

  return {
    activeMainWeaponId,
    mainWeapons: mainIds.map((id) => findEq('main-weapon', id)).filter(Boolean),
    phantomWeapons: phantomIds.map((id) => findEq('phantom-weapon', id)).filter(Boolean),
    accessorySlotTotal: accessoryIds.length || 6,
    accessories: accessoryIds.filter((x) => x && x !== 'None').map((id) => findEq('accessory', id)).filter(Boolean),
    topMedicine: inv.TopMedicine && inv.TopMedicine !== 'None' ? findMed(inv.TopMedicine) : null,
    bottomMedicine: inv.BottomMedicine && inv.BottomMedicine !== 'None' ? findMed(inv.BottomMedicine) : null,
  };
}

function cleanBranchId(raw) {
  return String(raw || '').replace(/^PBZQuestBranch_/i, '').trim();
}

function branchSortRank(branchId) {
  const s = String(branchId || '').trim();
  const isSide = /^S/i.test(s);
  const numMatch = s.match(/(\d+)/);
  const primary = numMatch ? Number(numMatch[1]) : 999;
  return `${isSide ? '1' : '0'}-${String(primary).padStart(4, '0')}-${s}`;
}

function parseQuestsList(doc, idx, lang) {
  const narrative = isPlainObject(doc.Narrative) ? doc.Narrative : {};
  const savedQuests = Array.isArray(narrative.NarrativeSavedQuests) ? narrative.NarrativeSavedQuests : [];
  const typeLabels = QUEST_TYPE_LABELS[lang] || QUEST_TYPE_LABELS.en;

  return savedQuests.map((q) => {
    const qc = String(q.QuestClass || '');
    const parts = qc.split('/');
    const questTypeRaw = parts.length >= 5 ? parts[4] : 'Other';
    const filePart = parts[parts.length - 1] || qc;
    const shortName = filePart.split('.')[0];

    const completionRaw = String(q.QuestCompletion || '');
    const completion = completionRaw.includes('::') ? completionRaw.split('::')[1] : completionRaw;

    const branches = (Array.isArray(q.QuestBranches) ? q.QuestBranches : []).map((b) => {
      const btRaw = String(b.BranchType || '');
      const branchType = btRaw.includes('::') ? btRaw.split('::')[1] : btRaw;
      const branchId = cleanBranchId(b.BranchID);
      const tasksProgress = Array.isArray(b.TasksProgress) ? b.TasksProgress.map((n) => Number(n) || 0) : [];
      return { branchId, branchType, dirtyTime: b.DirtyTime || '', tasksProgress };
    });
    branches.sort((a, b) => branchSortRank(a.branchId).localeCompare(branchSortRank(b.branchId)));

    let collectProgress = null;
    if (questTypeRaw === 'Collect') {
      const activeOrDone = branches.find((b) => b.tasksProgress.length > 0 && b.branchType === 'BranchActivating')
        || branches.find((b) => b.tasksProgress.length > 0);
      if (activeOrDone) {
        const done = activeOrDone.tasksProgress.filter((n) => n > 0).length;
        collectProgress = { done, total: activeOrDone.tasksProgress.length };
      }
    }

    const branchSummary = {
      total: branches.length,
      done: branches.filter((b) => b.branchType === 'BranchCompleted').length,
      active: branches.filter((b) => b.branchType === 'BranchActivating').length,
      locked: branches.filter((b) => b.branchType === 'BranchLocked').length,
      untouched: branches.filter((b) => b.branchType === 'None' || !['BranchCompleted', 'BranchActivating', 'BranchLocked'].includes(b.branchType)).length,
    };

    const hasLockedBranch = branchSummary.locked > 0;
    const isFailed = completion === 'QC_Failed';
    const isRegret = isFailed || hasLockedBranch;
    const lastDirtyTime = branches.map((b) => b.dirtyTime).filter(Boolean).sort().pop() || '';
    const displayName = pickLocalized(idx.tr.quests?.[shortName], null, shortName, lang);

    return {
      shortName,
      questClass: qc,
      displayName,
      type: questTypeRaw,
      typeLabel: typeLabels[questTypeRaw] || questTypeRaw,
      completion,
      branches,
      branchSummary,
      hasLockedBranch,
      isFailed,
      isRegret,
      collectProgress,
      lastDirtyTime,
    };
  });
}

export function buildContainerRegretsTimeline(parsed, currentSlotName, idx, lang) {
  const currentDoc = parsed.slots.get(currentSlotName)?.document;
  if (!currentDoc) return [];

  const currentQuests = parseQuestsList(currentDoc, idx, lang);
  const regretQuests = currentQuests.filter((q) => q.isRegret);
  if (regretQuests.length === 0) return [];

  // Sort all playable slots in container chronologically oldest -> newest
  const orderedSlots = [];
  for (const [slotName, s] of parsed.slots.entries()) {
    if (!isPlayableSlot(slotName, s.document)) continue;
    const dt = String(s.document.PBZGameSystem?.DateTimeString || '');
    const qMap = new Map(parseQuestsList(s.document, idx, lang).map((q) => [q.shortName, q]));
    orderedSlots.push({ slotName, dateTime: dt, qMap });
  }
  orderedSlots.sort((a, b) => a.dateTime.localeCompare(b.dateTime));

  return regretQuests.map((rq) => {
    let lastSalvageSlot = null;
    let firstFailedSlot = null;
    for (const snap of orderedSlots) {
      const q = snap.qMap.get(rq.shortName);
      if (!q) continue;
      if (!q.isRegret) {
        lastSalvageSlot = { slotName: snap.slotName, dateTime: snap.dateTime, completion: q.completion };
      } else if (!firstFailedSlot) {
        firstFailedSlot = { slotName: snap.slotName, dateTime: snap.dateTime };
      }
    }
    return {
      shortName: rq.shortName,
      displayName: rq.displayName,
      typeLabel: rq.typeLabel,
      isFailed: rq.isFailed,
      lastSalvageSlot,
      firstFailedSlot,
    };
  });
}

function analyzeQuests(doc, parsed, currentSlotName, idx, lang) {
  const allQuests = parseQuestsList(doc, idx, lang);
  const containerRegrets = buildContainerRegretsTimeline(parsed, currentSlotName, idx, lang);
  const regretByName = new Map(containerRegrets.map((r) => [r.shortName, r]));

  const enriched = allQuests.map((q) => ({
    ...q,
    salvageInfo: regretByName.get(q.shortName) || null,
  }));

  const tutorials = enriched.filter((q) => q.type === 'Tutorial');
  const storyQuests = enriched.filter((q) => q.type !== 'Tutorial');

  const typeOrder = { Main: 0, Branch: 1, Simple: 2, Collect: 3, Other: 4 };
  const statusWeight = (q) => (q.isRegret ? 0 : q.completion === 'QC_Started' ? 1 : q.completion === 'QC_Succeded' ? 2 : 3);

  storyQuests.sort((a, b) => {
    const sw = statusWeight(a) - statusWeight(b);
    if (sw !== 0) return sw;
    const tw = (typeOrder[a.type] ?? 9) - (typeOrder[b.type] ?? 9);
    if (tw !== 0) return tw;
    return b.lastDirtyTime.localeCompare(a.lastDirtyTime);
  });

  return {
    total: allQuests.length,
    storyTotal: storyQuests.length,
    tutorialTotal: tutorials.length,
    succeededCount: allQuests.filter((q) => q.completion === 'QC_Succeded').length,
    startedCount: allQuests.filter((q) => q.completion === 'QC_Started').length,
    failedCount: allQuests.filter((q) => q.completion === 'QC_Failed').length,
    regretCount: allQuests.filter((q) => q.isRegret).length,
    containerRegrets,
    quests: storyQuests,
    tutorials,
  };
}

function analyzeLiterature(doc, catalogs, visitedRegions, idx, lang) {
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  const infos = isPlainObject(inv.InventoryInfos) ? inv.InventoryInfos : {};

  const ownedSet = new Set();
  for (const [id, val] of Object.entries(infos)) {
    if (!isPlainObject(val)) continue;
    if ((typeof val.CurrentAmount === 'number' && val.CurrentAmount > 0) || (typeof val.MaxAmount === 'number' && val.MaxAmount > 0)) {
      ownedSet.add(id);
    }
  }

  const bookNameMap = new Map();
  for (const b of catalogs.codexBooks?.books || []) {
    bookNameMap.set(b.id, cleanText(b.en, b.id));
  }

  const mapEntry = (row, kind) => {
    const mapInfo = idx.resolveMap(row.ownMapId);
    const regionId = mapInfo?.id || row.ownMapId || '';
    const owned = ownedSet.has(row.id);

    let name = cleanText(row.en, row.id);
    if (kind === 'page' && (!row.en || containsCjk(row.en))) {
      const parentName = bookNameMap.get(row.parentId) || row.parentId || '';
      name = lang === 'es'
        ? (parentName ? `Página de "${parentName}" (${row.id})` : `Página ${row.id}`)
        : (parentName ? `Page of "${parentName}" (${row.id})` : `Page ${row.id}`);
    }

    return {
      id: row.id,
      kind,
      name,
      ownMapId: regionId,
      mapName: mapInfo?.name || 'General',
      regionOrder: mapInfo?.order ?? 99,
      regionVisited: !regionId || visitedRegions.has(regionId) || owned,
      parentId: row.parentId || '',
      isWhiteFlower: Boolean(row.isWhiteFlower),
      displayOrder: row.displayOrder ?? 9999,
      owned,
    };
  };

  const sortEntries = (arr) =>
    arr.sort((a, b) => a.regionOrder - b.regionOrder || a.displayOrder - b.displayOrder || a.id.localeCompare(b.id));

  const pages = sortEntries((catalogs.codexBooks?.pages || []).map((p) => mapEntry(p, 'page')));
  const pagesByParent = new Map();
  for (const p of pages) {
    if (!p.parentId) continue;
    if (!pagesByParent.has(p.parentId)) pagesByParent.set(p.parentId, []);
    pagesByParent.get(p.parentId).push(p);
  }

  const books = sortEntries((catalogs.codexBooks?.books || []).map((b) => {
    const base = mapEntry(b, 'book');
    const children = pagesByParent.get(base.id) || [];
    return {
      ...base,
      childPages: children,
      ownedPagesCount: children.filter((c) => c.owned).length,
      totalPagesCount: children.length,
    };
  }));

  const petals = sortEntries((catalogs.codexMemories?.petals || []).map((p) => mapEntry(p, 'petal')));
  const petalsByParent = new Map();
  for (const pt of petals) {
    if (!pt.parentId) continue;
    if (!petalsByParent.has(pt.parentId)) petalsByParent.set(pt.parentId, []);
    petalsByParent.get(pt.parentId).push(pt);
  }

  const flowers = sortEntries((catalogs.codexMemories?.flowers || []).map((f) => {
    const base = mapEntry(f, 'flower');
    const children = petalsByParent.get(base.id) || [];
    return {
      ...base,
      childPetals: children,
      ownedPetalsCount: children.filter((c) => c.owned).length,
      totalPetalsCount: children.length,
    };
  }));

  return {
    books: { ownedCount: books.filter((x) => x.owned).length, total: books.length, items: books },
    pages: { ownedCount: pages.filter((x) => x.owned).length, total: pages.length, items: pages },
    flowers: { ownedCount: flowers.filter((x) => x.owned).length, total: flowers.length, items: flowers },
    petals: { ownedCount: petals.filter((x) => x.owned).length, total: petals.length, items: petals },
  };
}

function analyzeInventory(doc, idx, lang, literature) {
  const readingNames = new Map(Object.values(literature).flatMap(group => group.items.map(item => [item.id, item.name])));
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  const infos = isPlainObject(inv.InventoryInfos) ? inv.InventoryInfos : {};
  const groupLabels = ITEM_GROUP_LABELS[lang] || ITEM_GROUP_LABELS.en;

  const entries = [];
  for (const [id, val] of Object.entries(infos)) {
    if (!isPlainObject(val)) continue;
    const cat = idx.itemById.get(id);
    let group = 'other';
    if (cat) group = cat.category || 'consumable';
    else if (id.startsWith('Book_') || id.startsWith('Page_') || id.startsWith('R_')) group = 'book';
    else if (id.startsWith('F_') || id.startsWith('FA_')) group = 'memory';
    else if (id.startsWith('T_') || id.startsWith('K_') || id.startsWith('I_')) group = 'quest-key';

    entries.push({
      id,
      name: pickLocalized(idx.tr.items?.[id], cat || { en: readingNames.get(id) }, id, lang),
      group,
      groupLabel: groupLabels[group] || group,
      currentAmount: typeof val.CurrentAmount === 'number' ? val.CurrentAmount : 0,
      maxAmount: typeof val.MaxAmount === 'number' ? val.MaxAmount : 0,
      acquiredCycle: val.AcquiredCycle ?? null,
      firstAddTime: val.FirstAddTime || '',
    });
  }

  entries.sort((a, b) => b.currentAmount - a.currentAmount || a.name.localeCompare(b.name));
  return { totalRecords: entries.length, activeCount: entries.filter((e) => e.currentAmount > 0).length, entries };
}

function buildRegionProgress(idx, visitedRegions, exploration, bosses, enemies, literature) {
  return idx.mapsList.map((m) => {
    const rBosses = bosses.rows.filter((b) => b.ownMapId === m.id);
    const rEnemies = enemies.filter((e) => e.ownMapId === m.id);
    const rBooks = literature.books.items.filter((b) => b.ownMapId === m.id);
    const rFlowers = literature.flowers.items.filter((f) => f.ownMapId === m.id);

    return {
      id: m.id,
      name: m.name,
      order: m.order,
      visited: visitedRegions.has(m.id),
      fogZones: exploration.fogByRegion[m.id] || 0,
      bellsCount: exploration.bellsByRegion[m.id] || 0,
      craneBellsCount: exploration.craneBellsByRegion[m.id] || 0,
      chestsCount: exploration.chestsByRegion?.[m.id] || 0,
      bosses: { done: rBosses.filter((b) => b.defeated).length, total: rBosses.length },
      enemies: { done: rEnemies.filter((e) => e.discovered).length, total: rEnemies.length },
      books: { done: rBooks.filter((b) => b.owned).length, total: rBooks.length },
      flowers: { done: rFlowers.filter((f) => f.owned).length, total: rFlowers.length },
    };
  });
}

function buildCleanupChecklist(regionProgress) {
  return regionProgress
    .filter((r) => r.visited)
    .map((r) => {
      const missingBosses = Math.max(0, r.bosses.total - r.bosses.done);
      const missingFlowers = Math.max(0, r.flowers.total - r.flowers.done);
      const missingBooks = Math.max(0, r.books.total - r.books.done);
      const missingEnemies = Math.max(0, r.enemies.total - r.enemies.done);
      const totalMissing = missingBosses + missingFlowers + missingBooks;
      return {
        regionId: r.id,
        regionName: r.name,
        order: r.order,
        missingBosses,
        missingFlowers,
        missingBooks,
        missingEnemies,
        totalMissing,
      };
    })
    .filter((r) => r.totalMissing > 0 || r.missingEnemies > 0);
}

function analyzeGrowth(doc, literature, quests, equipment, inventory, visitedRegions, catalogs, idx, lang) {
  const skillsCat = catalogs.skills || null;
  const abilityNodes = isPlainObject(doc.AbilityNode_RenewalHun?.AbilityNodes) ? doc.AbilityNode_RenewalHun.AbilityNodes : {};
  const climaxNodes = isPlainObject(doc.AbilityNode_RenewalHun_Climax?.AbilityNodes) ? doc.AbilityNode_RenewalHun_Climax.AbilityNodes : {};
  const invInfos = isPlainObject(doc.Inventory?.InventoryInfos) ? doc.Inventory.InventoryInfos : {};
  const lam = isPlainObject(doc.LevelActorManager) ? doc.LevelActorManager : {};
  const player = isPlainObject(doc.Player) ? doc.Player : {};
  const gs = isPlainObject(doc.PBZGameSystem) ? doc.PBZGameSystem : {};

  const rowKeys = ['blackstone', 'amber', 'flower', 'banyanTop', 'banyanBottom'];
  const rows = Object.fromEntries(rowKeys.map((k) => [k, []]));
  let unlockedNodesCount = 0;

  if (skillsCat?.nodes) {
    for (const node of skillsCat.nodes) {
      const level = typeof abilityNodes[node.id] === 'number' ? abilityNodes[node.id] : 0;
      const unlocked = level > 0;
      if (unlocked) unlockedNodesCount++;
      const loc = node[lang] || node.en || {};
      const entry = {
        id: node.id,
        row: node.row,
        col: node.col,
        currency: node.currency,
        repeatable: Boolean(node.repeatable),
        name: loc.name || node.id,
        desc: loc.desc || '',
        level,
        unlocked,
        climaxFlag: Boolean(climaxNodes[node.id]),
        isNext: false,
      };
      if (rows[node.row]) rows[node.row].push(entry);
    }
    for (const rk of rowKeys) {
      rows[rk].sort((a, b) => a.col - b.col);
      const nextNode = rows[rk].find((n) => !n.unlocked);
      if (nextNode) nextNode.isNext = true;
    }
  }

  const getItemCounts = (id) => {
    const rec = isPlainObject(invInfos[id]) ? invInfos[id] : null;
    return {
      current: typeof rec?.CurrentAmount === 'number' ? rec.CurrentAmount : 0,
      max: typeof rec?.MaxAmount === 'number' ? rec.MaxAmount : 0,
    };
  };

  const bsShard = getItemCounts('Item_Piece_001');
  const bsFull = getItemCounts('Item_001');
  const bsTotalCollected = bsShard.max;
  const blackstone = {
    shardsCurrent: bsShard.current,
    shardsCollected: bsTotalCollected,
    shardsTotal: 40,
    completed: bsFull.max,
    completedCurrent: bsFull.current,
    shardsToNext: bsTotalCollected >= 40 ? 0 : (4 - (bsShard.current % 4)),
  };

  const amShard = getItemCounts('Item_Piece_002');
  const amFull = getItemCounts('Item_002');
  const amTotalCollected = amShard.max;
  const amber = {
    shardsCurrent: amShard.current,
    shardsCollected: amTotalCollected,
    shardsTotal: 40,
    completed: amFull.max,
    completedCurrent: amFull.current,
    shardsToNext: amTotalCollected >= 40 ? 0 : (4 - (amShard.current % 4)),
  };

  const banyanItem = getItemCounts('I_060002');
  const allQuests = [...(quests?.quests || [])];
  const rongShuQ = allQuests.find((q) => q.shortName === 'RongShuZhiXin');
  const rongShuProgress = rongShuQ?.branches?.[0]?.tasksProgress || [];
  const lamKeys = Object.keys(lam);

  const trees = (skillsCat?.banyanTrees || []).map((t) => {
    const fromQuest = rongShuProgress[t.taskIndex] > 0;
    const mapNeedle = t.mapId.toLowerCase();
    const fromLam = !fromQuest && lamKeys.some((k) => k.toLowerCase().includes('visagetree') && k.toLowerCase().includes(mapNeedle));
    const done = Boolean(fromQuest || fromLam);
    const loc = t[lang] || t.en || {};
    const mapInfo = idx.resolveMap(t.mapId);
    return {
      id: t.id,
      taskIndex: t.taskIndex,
      mapId: t.mapId,
      mapName: mapInfo?.name || t.mapId,
      worldRegionId: t.worldRegionId,
      pinId: t.pinId,
      name: loc.name || t.id,
      bell: loc.bell || '',
      hint: loc.hint || '',
      done,
      visited: visitedRegions.has(t.mapId) || done,
    };
  });
  const treesDone = trees.filter((t) => t.done).length;

  const shopSys = isPlainObject(doc.ShopSystem) ? doc.ShopSystem : {};
  const unlockTags = Array.isArray(shopSys.UnLockShopTags) ? shopSys.UnLockShopTags.map(String) : [];
  const jiaoTuQ = allQuests.find((q) => q.shortName === 'JiaoTuSanKu');
  const jiaoTuB2 = jiaoTuQ?.branches?.find((b) => String(b.branchId) === '2')?.tasksProgress || [];

  const hideouts = (skillsCat?.zhangHideouts || []).map((hd) => {
    const fromQuest = jiaoTuB2[hd.taskIndex] > 0;
    const fromShop = unlockTags.some((tag) => tag.toLowerCase().startsWith(`${hd.shopTag}.`));
    const done = Boolean(fromQuest || fromShop);
    const loc = hd[lang] || hd.en || {};
    const mapInfo = idx.resolveMap(hd.mapId);
    return {
      id: hd.id,
      taskIndex: hd.taskIndex,
      mapId: hd.mapId,
      mapName: mapInfo?.name || hd.mapId,
      worldRegionId: hd.worldRegionId,
      pinId: hd.pinId,
      name: loc.name || hd.id,
      hint: loc.hint || '',
      done,
      visited: visitedRegions.has(hd.mapId) || done,
    };
  });
  const hideoutsDone = hideouts.filter((h) => h.done).length;

  const dust = typeof player.Dust === 'number' ? player.Dust : 0;
  const shopHeartPrice = 100000;
  const shopBoughtEstimate = Math.max(0, Math.min(3, banyanItem.max - treesDone));
  const shopHeartsRemaining = Math.max(0, 3 - shopBoughtEstimate);

  const banyan = {
    heartsCurrent: banyanItem.current,
    heartsCollected: banyanItem.max,
    heartsTotal: 8,
    heartsRemaining: Math.max(0, 8 - banyanItem.max),
    dust,
    shopHeartPrice,
    affordableShopHearts: Math.min(shopHeartsRemaining, Math.floor(dust / shopHeartPrice)),
    shopBoughtEstimate,
    shopHeartsRemaining,
    shopMax: 3,
    trees,
    treesDone,
    treesTotal: trees.length || 5,
    hideouts,
    hideoutsDone,
    hideoutsTotal: hideouts.length || 5,
  };

  // Enrich Memory Flowers with HP bonus, Blue/White split, hints & quick-win sorting
  const flowerHints = skillsCat?.flowerHints || {};
  const regionToWorld = new Map();
  if (catalogs.worldMap?.regions) {
    for (const r of catalogs.worldMap.regions) {
      for (const mid of r.mapIds) regionToWorld.set(mid, r.id);
    }
  }
  const petalToPin = new Map();
  if (catalogs.worldMap?.pins) {
    for (const p of catalogs.worldMap.pins) {
      if (p.sync?.type === 'petal' && p.sync.petalId) {
        petalToPin.set(p.sync.petalId, { regionId: p.regionId, pinId: p.id });
      }
    }
  }

  const flowerDetails = (literature?.flowers?.items || []).map((f) => {
    const hpBonusPct = f.totalPetalsCount <= 2 ? 5 : (f.totalPetalsCount <= 4 ? 7 : 10);
    const missingPetals = (f.childPetals || []).filter((p) => !p.owned);
    const missingPetalsCount = f.owned
      ? 0
      : (f.totalPetalsCount > 0 ? missingPetals.length : 1);
    const hintObj = flowerHints[f.id] || null;
    const hint = hintObj ? (hintObj[lang] || hintObj.en || '') : '';
    const firstMissingPin = missingPetals.map((p) => petalToPin.get(p.id)).find(Boolean)
      || (f.childPetals || []).map((p) => petalToPin.get(p.id)).find(Boolean)
      || null;
    const worldRegionId = firstMissingPin?.regionId || regionToWorld.get(f.ownMapId) || null;
    return {
      ...f,
      hpBonusPct,
      missingPetalsCount,
      missingPetals,
      hint,
      worldRegionId,
      mapPinId: firstMissingPin?.pinId || null,
    };
  });

  const easyFlowers = flowerDetails
    .filter((f) => !f.owned)
    .sort((a, b) => {
      if (a.regionVisited !== b.regionVisited) return a.regionVisited ? -1 : 1;
      if (a.missingPetalsCount !== b.missingPetalsCount) return a.missingPetalsCount - b.missingPetalsCount;
      return a.regionOrder - b.regionOrder || a.name.localeCompare(b.name);
    });

  const blueFlowers = flowerDetails.filter((f) => !f.isWhiteFlower);
  const whiteFlowers = flowerDetails.filter((f) => f.isWhiteFlower);
  const flowers = {
    completedTotal: flowerDetails.filter((f) => f.owned).length,
    totalFlowers: flowerDetails.length,
    blueDone: blueFlowers.filter((f) => f.owned).length,
    blueTotal: blueFlowers.length,
    whiteDone: whiteFlowers.filter((f) => f.owned).length,
    whiteTotal: whiteFlowers.length,
    petalsDone: literature?.petals?.ownedCount || 0,
    petalsTotal: literature?.petals?.total || 0,
    easyCountVisited: easyFlowers.filter((f) => f.regionVisited && f.missingPetalsCount <= 1).length,
  };

  // Shop stock parsing
  const shopItemMap = Array.isArray(shopSys.ShopItemMap) ? shopSys.ShopItemMap : [];
  const remainingShopItems = [];
  for (const shop of shopItemMap) {
    const tag = String(shop.ShopGroupTag || '');
    for (const item of Array.isArray(shop.Items) ? shop.Items : []) {
      const amount = typeof item.CurrentAmount === 'number' ? item.CurrentAmount : 0;
      if (amount <= 0) continue;
      const rawId = String(item.ItemID || '');
      const cleanId = rawId.replace(/^(XiGu|Xigu)_HuoLang_/, '');
      remainingShopItems.push({
        shopTag: tag.replace(/^BuyShop\./, ''),
        itemId: rawId,
        name: pickLocalized(idx.tr.items?.[cleanId] || idx.tr.items?.[rawId], idx.itemById.get(cleanId), cleanId, lang),
        amount,
      });
    }
  }
  const shops = {
    unlockedShops: unlockTags.map((tag) => {
      const prefix = tag.split('.')[0]?.toLowerCase() || '';
      const mapCode = { fjzl: 'FuJiZhiLin', ljc: 'LuJiaCun', pz: 'PangZhen', mgh: 'MeiGuHu', xm: 'XiMeng' }[prefix];
      const mapInfo = mapCode ? idx.resolveMap(mapCode) : null;
      return {
        tag: mapInfo ? mapInfo.name : tag,
        regionId: mapInfo?.id || '',
      };
    }),
    remainingItems: remainingShopItems,
  };

  // Point-of-no-return gentle warning
  const lateVisited = ['MeiGuHu', 'DengDingShanDao', 'MeiGu_YiJi', 'XiMeng'].some((m) => visitedRegions.has(m));
  const activeMissables = allQuests.filter((q) => q.completion === 'QC_Started' && ['XueMaiJueXing', 'HuXinMiMi', 'BaiShanMiWen', 'SanMianHunDun', 'LanJiaGongZi', 'GeJueXieZi', 'RongShuZhiXin', 'MiaoShouKongKong'].includes(q.shortName));
  const pointOfNoReturn = !gs.bIsFinishGame && lateVisited && activeMissables.length > 0
    ? {
        active: true,
        pendingQuests: activeMissables.map((q) => ({ shortName: q.shortName, displayName: q.displayName, typeLabel: q.typeLabel })),
      }
    : null;

  return {
    unlockedNodesCount,
    totalNodesCount: skillsCat?.nodes?.length || 32,
    rows,
    resources: { blackstone, amber, banyan, flowers },
    flowerDetails,
    easyFlowers,
    shops,
    pointOfNoReturn,
  };
}

function analyzeWorldLocks(doc, equipment, inventory, catalogs, idx, lang) {
  const mapSub = isPlainObject(doc.MapSubsystem) ? doc.MapSubsystem : {};
  const skipKeys = new Set(['AlreadyOpenMapUI', 'UnLockMaskInfos', 'EndedLockObjGuids']);
  const phantomById = new Map((equipment['phantom-weapon']?.items || []).map((w) => [w.id, w]));
  const invById = new Map((inventory?.entries || []).map((it) => [it.id, it]));
  const regionToWorld = new Map();
  if (catalogs.worldMap?.regions) {
    for (const r of catalogs.worldMap.regions) {
      for (const mid of r.mapIds) regionToWorld.set(mid, r.id);
    }
  }

  const locks = [];
  for (const [rawRegion, regionObj] of Object.entries(mapSub)) {
    if (skipKeys.has(rawRegion) || !isPlainObject(regionObj)) continue;
    const mapInfo = idx.resolveMap(rawRegion);
    const regionId = mapInfo?.id || rawRegion;
    const regionName = mapInfo?.name || rawRegion;
    const regionOrder = mapInfo?.order ?? 99;
    const worldRegionId = regionToWorld.get(regionId) || null;
    const groups = isPlainObject(regionObj.MapLockGroups) ? regionObj.MapLockGroups : {};

    for (const grp of Object.values(groups)) {
      if (!isPlainObject(grp)) continue;

      for (const sw of Array.isArray(grp.SwitchLockJsonArray) ? grp.SwitchLockJsonArray : []) {
        if (!isPlainObject(sw)) continue;
        const guid = String(sw.Guid || '');
        const blockerClass = guid.split('-')[1]?.split('_C_')[0] || 'BP_LockedDoor';
        const unlocked = Boolean(sw.bUnLocked);
        const needItems = Object.entries(isPlainObject(sw.NeedItems) ? sw.NeedItems : {}).map(([kId, qty]) => {
          const invRec = invById.get(kId);
          const needed = Number(qty) || 1;
          const owned = invRec?.currentAmount || 0;
          return {
            id: kId,
            name: pickLocalized(idx.tr.items?.[kId], idx.itemById.get(kId), kId, lang),
            needed,
            owned,
          };
        });
        const canOpenNow = !unlocked && needItems.length > 0 && needItems.every((k) => k.owned >= k.needed);
        locks.push({
          guid,
          lockType: 'key',
          blockerClass,
          blockerLabel: pickLocalized(idx.tr.blockerTypes?.[blockerClass], null, blockerClass, lang),
          regionId,
          worldRegionId,
          regionName,
          regionOrder,
          unlocked,
          canOpenNow,
          location: isPlainObject(sw.ActorLocation) ? sw.ActorLocation : null,
          needItems,
          needWeapons: [],
        });
      }

      for (const sc of Array.isArray(grp.ShaChiLockJsonArray) ? grp.ShaChiLockJsonArray : []) {
        if (!isPlainObject(sc)) continue;
        const guid = String(sc.Guid || '');
        const blockerClass = guid.split('-')[1]?.split('_C_')[0] || 'BP_ShaChiBlocker';
        const unlocked = Boolean(sc.bUnLocked);
        const needWeapons = (Array.isArray(sc.NeedShaChiWeaponIds) ? sc.NeedShaChiWeaponIds : []).map((wId) => {
          const eq = phantomById.get(wId);
          return {
            id: wId,
            name: eq?.name || pickLocalized(idx.tr.equipment?.[wId], null, wId, lang),
            owned: Boolean(eq?.owned),
          };
        });
        const canOpenNow = !unlocked && needWeapons.some((w) => w.owned);
        locks.push({
          guid,
          lockType: 'shachi',
          blockerClass,
          blockerLabel: pickLocalized(idx.tr.blockerTypes?.[blockerClass], null, blockerClass, lang),
          regionId,
          worldRegionId,
          regionName,
          regionOrder,
          unlocked,
          canOpenNow,
          location: isPlainObject(sc.ActorLocation) ? sc.ActorLocation : null,
          needItems: [],
          needWeapons,
        });
      }
    }
  }

  locks.sort((a, b) => {
    const rank = (x) => (x.canOpenNow ? 0 : (!x.unlocked ? 1 : 2));
    return rank(a) - rank(b) || a.regionOrder - b.regionOrder || a.blockerLabel.localeCompare(b.blockerLabel);
  });

  return {
    total: locks.length,
    unlockedCount: locks.filter((l) => l.unlocked).length,
    lockedCount: locks.filter((l) => !l.unlocked).length,
    canOpenNowCount: locks.filter((l) => l.canOpenNow).length,
    locks,
  };
}

const MAP_CAT_LABELS = {
  es: { banyan: 'Baniano', flower: 'Flor de Memoria', hideout: 'Guarida de Zhang', treasure: 'Tesoro', pillar: 'Pilar del Dragón', ribbon: 'Cinta Roja', gear: 'Equipo / Temple' },
  en: { banyan: 'Banyan Tree', flower: 'Memory Flower', hideout: 'Zhang Hideout', treasure: 'Treasure', pillar: 'Dragon Pillar', ribbon: 'Red Ribbon', gear: 'Gear / Temper' },
};

function analyzeWorldMap(regionProgress, equipment, inventory, literature, growth, worldLocks, quests, visitedRegions, catalogs, lang) {
  const wm = catalogs.worldMap;
  if (!wm || !Array.isArray(wm.regions) || !Array.isArray(wm.pins)) return null;

  const petalMap = new Map((literature?.petals?.items || []).map((p) => [p.id, p]));
  const flowerMap = new Map((literature?.flowers?.items || []).map((f) => [f.id, f]));
  const questMap = new Map((quests?.quests || []).map((q) => [q.shortName, q]));
  const invMap = new Map((inventory?.entries || []).map((it) => [it.id, it]));
  const eqOwnedSet = new Set();
  for (const cat of Object.values(equipment || {})) {
    for (const item of cat.items || []) if (item.owned) eqOwnedSet.add(item.id);
  }
  const catLabels = MAP_CAT_LABELS[lang] || MAP_CAT_LABELS.en;
  const rpById = new Map((regionProgress || []).map((r) => [r.id, r]));

  const pins = wm.pins.map((pin) => {
    const sync = pin.sync || {};
    let completed = false;
    if (sync.type === 'banyan') completed = Boolean(growth?.resources?.banyan?.trees?.[sync.taskIndex]?.done);
    else if (sync.type === 'hideout') completed = Boolean(growth?.resources?.banyan?.hideouts?.[sync.taskIndex]?.done);
    else if (sync.type === 'petal') {
      completed = Boolean(petalMap.get(sync.petalId)?.owned || flowerMap.get(sync.flowerId)?.owned);
    } else if (sync.type === 'quest') {
      completed = questMap.get(sync.questId)?.completion === 'QC_Succeded';
    } else if (sync.type === 'questBranch') {
      const q = questMap.get(sync.questId);
      const br = q?.branches?.find((b) => String(b.branchId) === String(sync.branchId));
      completed = br?.branchType === 'BranchCompleted';
    } else if (sync.type === 'equipment') {
      completed = eqOwnedSet.has(sync.equipmentId);
    } else if (sync.type === 'item') {
      completed = (invMap.get(sync.itemId)?.maxAmount || 0) > 0;
    }

    const loc = pin[lang] || pin.en || {};
    return {
      id: pin.id,
      regionId: pin.regionId,
      category: pin.category,
      categoryLabel: catLabels[pin.category] || pin.category,
      group: pin.group,
      x: pin.x,
      y: pin.y,
      name: loc.name || pin.id,
      hint: loc.hint || '',
      completed,
      flowerId: sync.flowerId || null,
      petalId: sync.petalId || null,
    };
  });

  const regions = wm.regions.map((r) => {
    const visited = r.mapIds.some((mid) => visitedRegions.has(mid));
    const rPins = pins.filter((p) => p.regionId === r.id);
    let bossesDone = 0; let bossesTotal = 0; let flowersDone = 0; let flowersTotal = 0;
    let bellsCount = 0; let chestsCount = 0;
    for (const mid of r.mapIds) {
      const rp = rpById.get(mid);
      if (!rp) continue;
      bossesDone += rp.bosses.done; bossesTotal += rp.bosses.total;
      flowersDone += rp.flowers.done; flowersTotal += rp.flowers.total;
      bellsCount += rp.bellsCount; chestsCount += rp.chestsCount || 0;
    }
    const openableLocksCount = (worldLocks?.locks || []).filter((l) => r.mapIds.includes(l.regionId) && l.canOpenNow).length;
    const easyFlowersCount = (growth?.easyFlowers || []).filter((f) => r.mapIds.includes(f.ownMapId) && f.missingPetalsCount <= 1).length;
    const pendingBanyans = rPins.filter((p) => p.category === 'banyan' && !p.completed).length;

    return {
      id: r.id,
      order: r.order,
      mapIds: r.mapIds,
      name: r[lang] || r.en,
      sheetPos: r.sheetPos,
      svgPaths: r.svgPaths,
      visited,
      bossesDone,
      bossesTotal,
      flowersDone,
      flowersTotal,
      bellsCount,
      chestsCount,
      openableLocksCount,
      easyFlowersCount,
      pendingBanyans,
      pinsTotal: rPins.length,
      pinsCompleted: rPins.filter((p) => p.completed).length,
      pinsPending: rPins.filter((p) => !p.completed).length,
    };
  });

  const regionVisitedMap = new Map(regions.map((r) => [r.id, r.visited]));
  for (const p of pins) p.regionVisited = Boolean(regionVisitedMap.get(p.regionId));

  return {
    regions,
    passages: wm.passages || [],
    pins,
    summary: {
      totalPins: pins.length,
      completedPins: pins.filter((p) => p.completed).length,
      pendingPins: pins.filter((p) => !p.completed).length,
      visitedRegionsCount: regions.filter((r) => r.visited).length,
      totalRegionsCount: regions.length,
    },
  };
}

function analyzeSlotSummary(slotName, doc, globalData, bosses, equipment, quests, literature, regionProgress, exploration, idx, lang) {
  const gs = isPlainObject(doc.PBZGameSystem) ? doc.PBZGameSystem : {};
  const player = isPlainObject(doc.Player) ? doc.Player : {};
  const deathMeta = isPlainObject(doc.PBZDeathMeta) ? doc.PBZDeathMeta : {};
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};

  const cycleCount = typeof gs.CycleCount === 'number' ? gs.CycleCount : 0;
  const cycleRecordCount = isPlainObject(gs.CycleRecords) ? Object.keys(gs.CycleRecords).length : 0;
  const cycleDisplay = Math.max(cycleCount, cycleRecordCount) + 1;

  const gameTimeSeconds =
    typeof gs.CurrentCycleGameTime === 'number'
      ? gs.CurrentCycleGameTime
      : typeof gs.HasGameTime === 'number'
        ? gs.HasGameTime
        : 0;

  const currentMapRaw =
    inv.CurrentMapID && inv.CurrentMapID !== 'None' ? inv.CurrentMapID : gs.CurrentLevelName || '';
  const currentMapInfo = idx.resolveMap(currentMapRaw);

  const mainWep = equipment['main-weapon'];
  const shaChi = equipment['phantom-weapon'];
  const acc = equipment.accessory;
  const diffMode = typeof gs.DifficultModeByte === 'number' ? gs.DifficultModeByte : null;
  const diffLabels = DIFFICULTY_MODE_MAP[lang] || DIFFICULTY_MODE_MAP.en;

  const diedTimes = typeof deathMeta.DiedTimes === 'number' ? deathMeta.DiedTimes : 0;
  const worldDeaths = Math.max(0, diedTimes - bosses.totalBossDeaths);

  const attemptedBosses = bosses.rows.filter((b) => b.attempted);
  const nemesisBoss = attemptedBosses.filter((b) => b.totalDeaths > 0).sort((a, b) => b.totalDeaths - a.totalDeaths)[0] || null;
  const fastestBoss = bosses.rows.filter((b) => b.defeated && b.bestTimeMs !== null).sort((a, b) => a.bestTimeMs - b.bestTimeMs)[0] || null;

  const cleanestRegion = regionProgress
    .filter((r) => r.visited && r.bosses.total > 0)
    .sort((a, b) => (b.bosses.done / b.bosses.total) - (a.bosses.done / a.bosses.total) || a.order - b.order)[0] || null;

  const progressBars = [
    { id: 'bosses', label: lang === 'es' ? 'Jefes derrotados' : 'Bosses Defeated', tab: 'bosses', current: bosses.codexDefeatedCount, total: bosses.totalCatalogBosses },
    { id: 'main-weapons', label: lang === 'es' ? 'Armas principales' : 'Main Weapons', tab: 'arsenal', current: mainWep.ownedCount, total: mainWep.totalCount },
    { id: 'phantom-edges', label: 'Phantom Edges', tab: 'arsenal', current: shaChi.ownedCount, total: shaChi.totalCount },
    { id: 'accessories', label: lang === 'es' ? 'Accesorios' : 'Accessories', tab: 'arsenal', current: acc.ownedCount, total: acc.totalCount },
    { id: 'codex-enemies', label: lang === 'es' ? 'Códice de enemigos' : 'Enemy Codex', tab: 'codex', current: globalData.codex.discoveredCount, total: globalData.codex.total },
    { id: 'books', label: lang === 'es' ? 'Libros y documentos' : 'Books & Lore', tab: 'codex', current: literature.books.ownedCount, total: literature.books.total },
    { id: 'flowers', label: lang === 'es' ? 'Flores de Memoria' : 'Memory Flowers', tab: 'codex', current: literature.flowers.ownedCount, total: literature.flowers.total },
    { id: 'quests', label: lang === 'es' ? 'Misiones completadas' : 'Quests Completed', tab: 'quests', current: quests.succeededCount, total: quests.total },
  ];

  const sumRatios = progressBars.reduce((accSum, bar) => accSum + (bar.total > 0 ? Math.min(1, bar.current / bar.total) : 0), 0);
  const overallCompletionPct = Math.round((sumRatios / progressBars.length) * 100);

  return {
    slotName,
    dateTime: gs.DateTimeString || '',
    gameTimeSeconds,
    cycleDisplay,
    difficultyMode: diffMode,
    difficultyLabel: diffMode !== null ? (diffLabels[diffMode] || `Mode ${diffMode}`) : '—',
    isFinished: Boolean(gs.bIsFinishGame),
    diedTimes,
    worldDeaths,
    bossDeaths: bosses.totalBossDeaths,
    dust: typeof player.Dust === 'number' ? player.Dust : 0,
    remainingDays: typeof player.RemainingDays === 'number' ? player.RemainingDays : null,
    spiritShadow: typeof player.SpiritShadow === 'number' ? player.SpiritShadow : null,
    currentMapId: currentMapInfo?.id || '',
    currentMapName: currentMapInfo?.name || cleanText(gs.CurrentLevelName, gs.CurrentLevelName || '—'),
    lastSaveActorId: gs.LastSaveActorID || '',
    overallCompletionPct,
    activatedBellsCount: exploration.activatedBellsCount,
    craneBellsCount: exploration.craneBellsCount,
    totalFogZones: exploration.totalFogZones,
    firstTryCount: bosses.firstTryCount,
    totalBestTimeMs: bosses.totalBestTimeMs,
    cleanestRegion: cleanestRegion ? { id: cleanestRegion.id, name: cleanestRegion.name, done: cleanestRegion.bosses.done, total: cleanestRegion.bosses.total } : null,
    nemesis: nemesisBoss ? { bossId: nemesisBoss.bossId, name: nemesisBoss.name, mapName: nemesisBoss.mapName, deaths: nemesisBoss.totalDeaths, kills: nemesisBoss.totalKills } : null,
    fastestKill: fastestBoss ? { bossId: fastestBoss.bossId, name: fastestBoss.name, mapName: fastestBoss.mapName, bestTimeMs: fastestBoss.bestTimeMs } : null,
    visitedRegionCount: regionProgress.filter((r) => r.visited).length,
    totalRegionCount: regionProgress.length,
    progressBars,
  };
}

export function diffAnalyses(baseAnalysis, targetAnalysis) {
  if (!baseAnalysis?.slot || !targetAnalysis?.slot) return null;
  const b = baseAnalysis.slot;
  const t = targetAnalysis.slot;

  const baseBossSet = new Set(b.bosses.rows.filter((x) => x.defeated).map((x) => x.bossId));
  const newBosses = t.bosses.rows
    .filter((x) => x.defeated && !baseBossSet.has(x.bossId))
    .map((x) => ({ bossId: x.bossId, name: x.name, mapName: x.mapName }));

  const eqCats = ['main-weapon', 'phantom-weapon', 'accessory'];
  const baseEq = new Set();
  for (const c of eqCats) {
    for (const item of b.equipment[c]?.items || []) {
      if (item.owned) baseEq.add(`${c}:${item.id}`);
    }
  }
  const newEquipment = [];
  for (const c of eqCats) {
    for (const item of t.equipment[c]?.items || []) {
      if (item.owned && !baseEq.has(`${c}:${item.id}`)) {
        newEquipment.push({ id: item.id, name: item.name, category: c });
      }
    }
  }

  const baseDoneQuests = new Set(b.quests.quests.filter((q) => q.completion === 'QC_Succeded').map((q) => q.shortName));
  const newQuestsCompleted = t.quests.quests
    .filter((q) => q.completion === 'QC_Succeded' && !baseDoneQuests.has(q.shortName))
    .map((q) => ({ shortName: q.shortName, displayName: q.displayName }));

  const baseFlowers = new Set(b.literature.flowers.items.filter((f) => f.owned).map((f) => f.id));
  const newFlowers = t.literature.flowers.items
    .filter((f) => f.owned && !baseFlowers.has(f.id))
    .map((f) => ({ id: f.id, name: f.name }));

  const baseBooks = new Set(b.literature.books.items.filter((bk) => bk.owned).map((bk) => bk.id));
  const newBooks = t.literature.books.items
    .filter((bk) => bk.owned && !baseBooks.has(bk.id))
    .map((bk) => ({ id: bk.id, name: bk.name }));

  return {
    playtimeDeltaSec: Math.max(0, (t.summary.gameTimeSeconds || 0) - (b.summary.gameTimeSeconds || 0)),
    deathsDelta: Math.max(0, (t.summary.diedTimes || 0) - (b.summary.diedTimes || 0)),
    dustDelta: (t.summary.dust || 0) - (b.summary.dust || 0),
    newBellsCount: Math.max(0, (t.exploration?.activatedBellsCount || 0) - (b.exploration?.activatedBellsCount || 0)),
    newFogCount: Math.max(0, (t.exploration?.totalFogZones || 0) - (b.exploration?.totalFogZones || 0)),
    newCodexCount: Math.max(0, (targetAnalysis.global.codex.discoveredCount || 0) - (baseAnalysis.global.codex.discoveredCount || 0)),
    newBosses,
    newEquipment,
    newQuestsCompleted,
    newFlowers,
    newBooks,
  };
}

export function analyzeParsedSave(parsed, catalogs, options = {}) {
  const lang = options.lang === 'es' ? 'es' : 'en';
  const requestedSlotName = options.slotName || null;
  const idx = buildCatalogIndex(catalogs, lang);
  const globalData = buildGlobalData(parsed.slots, catalogs, idx, lang);

  const playableSlots = [];
  for (const [name, slot] of parsed.slots.entries()) {
    if (!isPlayableSlot(name, slot.document)) continue;
    const gs = slot.document.PBZGameSystem || {};
    const inv = slot.document.Inventory || {};
    const cycleCount = typeof gs.CycleCount === 'number' ? gs.CycleCount : 0;
    const cycleRecordCount = isPlainObject(gs.CycleRecords) ? Object.keys(gs.CycleRecords).length : 0;
    const mapRaw = inv.CurrentMapID && inv.CurrentMapID !== 'None' ? inv.CurrentMapID : gs.CurrentLevelName;
    const mapInfo = idx.resolveMap(mapRaw);

    playableSlots.push({
      name,
      dateTime: gs.DateTimeString || '',
      gameTimeSeconds: typeof gs.CurrentCycleGameTime === 'number' ? gs.CurrentCycleGameTime : (gs.HasGameTime ?? 0),
      cycleDisplay: Math.max(cycleCount, cycleRecordCount) + 1,
      mapDisplay: mapInfo?.name || cleanText(gs.CurrentLevelName, gs.CurrentLevelName || '—'),
      uncompressedSize: slot.uncompressedSize,
      compressedSize: slot.compressedSize,
    });
  }

  playableSlots.sort((a, b) => String(b.dateTime || '').localeCompare(String(a.dateTime || '')));

  const selectedSlotName =
    requestedSlotName &&
    parsed.slots.has(requestedSlotName) &&
    isPlayableSlot(requestedSlotName, parsed.slots.get(requestedSlotName).document)
      ? requestedSlotName
      : playableSlots[0]?.name || null;

  let slotAnalysis = null;
  if (selectedSlotName) {
    const doc = parsed.slots.get(selectedSlotName).document;
    const { visited: visitedRegions, fogByRegion } = detectVisitedRegions(doc, globalData.codex.enemies, idx);
    const exploration = analyzeExploration(doc, fogByRegion, idx);

    const enemiesWithRegionFlag = globalData.codex.enemies.map((e) => ({
      ...e,
      regionVisited: visitedRegions.has(e.ownMapId) || e.discovered,
    }));
    globalData.codex.enemies = enemiesWithRegionFlag;

    const bosses = analyzeBosses(doc, enemiesWithRegionFlag, visitedRegions, idx, lang);
    const equipment = analyzeEquipment(doc, catalogs, idx, lang);
    const medicines = analyzeMedicines(doc, idx, lang);
    const loadout = analyzeLoadout(doc, equipment, medicines);
    const quests = analyzeQuests(doc, parsed, selectedSlotName, idx, lang);

    // Cross-link blocked/failed quests to locked achievements
    const questByShort = new Map(quests.quests.map((q) => [q.shortName, q]));
    for (const achItem of globalData.achievements.items) {
      if (achItem.unlocked || !achItem.questShortNames?.length) continue;
      const blockers = [];
      for (const qs of achItem.questShortNames) {
        const q = questByShort.get(qs);
        if (q && q.isRegret) {
          blockers.push({
            shortName: q.shortName,
            displayName: q.displayName,
            salvageSlot: q.salvageInfo?.lastSalvageSlot || null,
          });
        }
      }
      achItem.blockedByQuests = blockers;
    }
    const literature = analyzeLiterature(doc, catalogs, visitedRegions, idx, lang);
    const inventory = analyzeInventory(doc, idx, lang, literature);
    const growth = analyzeGrowth(doc, literature, quests, equipment, inventory, visitedRegions, catalogs, idx, lang);
    const worldLocks = analyzeWorldLocks(doc, equipment, inventory, catalogs, idx, lang);
    const regionProgress = buildRegionProgress(idx, visitedRegions, exploration, bosses, enemiesWithRegionFlag, literature);
    const worldMap = analyzeWorldMap(regionProgress, equipment, inventory, literature, growth, worldLocks, quests, visitedRegions, catalogs, lang);
    const cleanupChecklist = buildCleanupChecklist(regionProgress);
    const summary = analyzeSlotSummary(
      selectedSlotName,
      doc,
      globalData,
      bosses,
      equipment,
      quests,
      literature,
      regionProgress,
      exploration,
      idx,
      lang,
    );

    slotAnalysis = {
      summary,
      loadout,
      exploration,
      regionProgress,
      cleanupChecklist,
      growth,
      worldLocks,
      worldMap,
      bosses,
      equipment,
      quests,
      literature,
      inventory,
      medicines,
      rawKeys: Object.keys(doc),
    };
  }

  return {
    lang,
    container: {
      version: parsed.version,
      slotCount: parsed.slotCount,
      allSlotNames: [...parsed.slots.keys()],
    },
    slots: playableSlots,
    selectedSlotName,
    global: globalData,
    slot: slotAnalysis,
  };
}
