// Shared pure-ES save analysis engine (runs identically in browser & Node.js)

const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

const DIFFICULTY_MODE_MAP = {
  es: {
    0: 'Auxiliar',
    1: 'Historia',
    2: 'Normal',
    3: 'Difícil',
    4: '66 Días',
  },
  en: {
    0: 'Auxiliary',
    1: 'Story',
    2: 'Normal',
    3: 'Hard',
    4: '66 Days',
  },
};

const QUEST_TYPE_LABELS = {
  es: {
    Main: 'Principal',
    Branch: 'Historia Secundaria',
    Simple: 'Secundaria',
    Collect: 'Colección',
    Tutorial: 'Tutorial',
    Other: 'Otra',
  },
  en: {
    Main: 'Main Story',
    Branch: 'Side Tale',
    Simple: 'Side Quest',
    Collect: 'Collection',
    Tutorial: 'Tutorial',
    Other: 'Other',
  },
};

const DIFF_TIER_LABELS = {
  es: {
    Auxiliary: 'Auxiliar',
    Story: 'Historia',
    Normal: 'Normal',
    Hard: 'Difícil',
    '66 Days': '66 Días',
  },
  en: {
    Auxiliary: 'Auxiliary',
    Story: 'Story',
    Normal: 'Normal',
    Hard: 'Hard',
    '66 Days': '66 Days',
  },
};

const ITEM_GROUP_LABELS = {
  es: {
    consumable: 'Consumible / Piedra',
    'weapon-material': 'Material de Forja',
    'snap-soul-material': 'Soul Temper',
    book: 'Libro / Página',
    memory: 'Flor / Pétalo',
    'quest-key': 'Objeto Clave',
    other: 'Otro',
  },
  en: {
    consumable: 'Consumable / Relic',
    'weapon-material': 'Forging Material',
    'snap-soul-material': 'Soul Temper',
    book: 'Book / Page',
    memory: 'Memory / Petal',
    'quest-key': 'Key Item',
    other: 'Other',
  },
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
    return {
      id: m.id,
      name,
      order: t?.order ?? m.order ?? 99,
    };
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

  return { tr, mapsList, resolveMap, equipmentById, itemById, diffByKey };
}

function formatDifficulty(key, idx, lang) {
  const hit = idx.diffByKey.get(key);
  const tiers = DIFF_TIER_LABELS[lang] || DIFF_TIER_LABELS.en;
  if (hit && hit.en) {
    // e.g. "Cycle 1 · Hard" or "Hard"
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

function translateAchievementElement(raw, idx, lang) {
  if (!containsCjk(raw)) return raw;
  const direct = idx.tr.achievementElements?.[raw];
  if (direct) return direct[lang] || direct.en || direct.es;

  // Generic safe fallback for pattern "<region>.<action>.<target>" without leaking CJK
  const prefixMap = {
    zlgw: 'ZhuLinGuWu',
    xg: 'XiGu',
    fjzl: 'FuJiZhiLin',
    ljc: 'LuJiaCun',
    pz: 'PangZhen',
    hj: 'HouJie',
    zddy: 'ZhengDaoDaYing',
    mgh: 'MeiGuHu',
    ddsd: 'DengDingShanDao',
    mgyj: 'MeiGu_YiJi',
    xm: 'XiMeng',
    dhy: 'DuanHunYa',
    dhs: 'DuanHunShan',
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

  // Sort strictly by campaign regionOrder -> displayOrder
  enemies.sort((a, b) => a.regionOrder - b.regionOrder || a.displayOrder - b.displayOrder);

  const unlockedIds = Array.isArray(ach?.UnlockedIds) ? ach.UnlockedIds : [];
  const countersObj = isPlainObject(ach?.Counters) ? ach.Counters : {};
  const completedElementsObj = isPlainObject(ach?.CompletedElements) ? ach.CompletedElements : {};
  const platformPending = Array.isArray(ach?.PlatformPending) ? ach.PlatformPending : [];

  const counterKeys = new Set([
    ...Object.keys(countersObj),
    ...Object.keys(completedElementsObj),
  ]);
  const counters = [...counterKeys].sort().map((id) => {
    const rawEls = Array.isArray(completedElementsObj[id]) ? completedElementsObj[id] : [];
    const elements = rawEls.map((el) => translateAchievementElement(el, idx, lang));
    return {
      id,
      count: typeof countersObj[id] === 'number' ? countersObj[id] : elements.length,
      elements,
    };
  });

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
      unlockedIds,
      unlockedCount: unlockedIds.length,
      counters,
      platformPending,
    },
  };
}

function detectVisitedRegions(doc, globalEnemies, idx) {
  const visited = new Set(['ZhuLinGuWu']); // Prologue always considered visited for an active save

  // 1. MapSubsystem unlocked fog regions
  const mapSub = isPlainObject(doc.MapSubsystem) ? doc.MapSubsystem : {};
  const masks = isPlainObject(mapSub.UnLockMaskInfos) ? mapSub.UnLockMaskInfos : {};
  for (const rawRegion of Object.keys(masks)) {
    const m = idx.resolveMap(rawRegion);
    if (m) visited.add(m.id);
  }

  // 2. Current level / map ID
  const gs = isPlainObject(doc.PBZGameSystem) ? doc.PBZGameSystem : {};
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  for (const raw of [inv.CurrentMapID, gs.CurrentLevelName]) {
    const m = idx.resolveMap(raw);
    if (m) visited.add(m.id);
  }

  // 3. Regions of discovered codex enemies
  for (const e of globalEnemies) {
    if (e.discovered && e.ownMapId) {
      const m = idx.resolveMap(e.ownMapId);
      if (m) visited.add(m.id);
    }
  }

  // 4. Regions of attempted/defeated bosses in this slot
  const bossRoot = isPlainObject(doc.BossRecord) ? doc.BossRecord : {};
  const enemyById = new Map(globalEnemies.map((e) => [e.id, e]));
  for (const bossId of Object.keys(bossRoot)) {
    const e = enemyById.get(bossId);
    if (e) {
      const m = idx.resolveMap(e.ownMapId);
      if (m) visited.add(m.id);
    }
  }

  return visited;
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
        const bestTimeMs =
          typeof val.BestTimeMs === 'number' && val.BestTimeMs >= 0 ? val.BestTimeMs : null;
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
    const attempted = recordEntries.length > 0;
    const bestTimes = recordEntries.map((r) => r.bestTimeMs).filter((t) => t !== null);
    const bestTimeMs = bestTimes.length > 0 ? Math.min(...bestTimes) : null;

    totalKills += bossKills;
    totalBossDeaths += bossDeaths;
    if (defeated) defeatedCount++;

    const ownMapId = codexEntry?.ownMapId || '';
    const mapInfo = idx.resolveMap(ownMapId);
    const regionId = mapInfo?.id || ownMapId || 'Unknown';
    const regionOrder = mapInfo?.order ?? (bossId === 'BP_Monster_HookMan' ? 2 : 99);
    const regionName = mapInfo?.name || (bossId === 'BP_Monster_HookMan'
      ? idx.resolveMap('XiGu')?.name
      : (lang === 'es' ? 'Otra zona' : 'Other Area'));
    const regionVisited = visitedRegions.has(regionId) || attempted;

    rows.push({
      bossId,
      name: codexEntry
        ? codexEntry.name
        : pickLocalized(idx.tr.enemies?.[bossId], null, bossId, lang),
      ownMapId: regionId,
      mapName: regionName,
      regionOrder,
      regionVisited,
      displayOrder: codexEntry?.displayOrder ?? 9999,
      discovered: Boolean(codexEntry?.discovered || attempted),
      defeated,
      attempted,
      totalKills: bossKills,
      totalDeaths: bossDeaths,
      bestTimeMs,
      records: recordEntries,
    });
  }

  // Strictly order by campaign regionOrder -> displayOrder (NO alphabetical scramble)
  rows.sort((a, b) => a.regionOrder - b.regionOrder || a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

  return {
    totalCatalogBosses: codexBossById.size,
    defeatedCount,
    attemptedCount: rows.filter((r) => r.attempted).length,
    totalKills,
    totalBossDeaths,
    rows,
  };
}

function analyzeEquipment(doc, catalogs, idx, lang) {
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  const specs = [
    {
      category: 'main-weapon',
      label: lang === 'es' ? 'Armas Principales' : 'Main Weapons',
      field: 'MainWeaponInfos',
      levelField: 'WeaponLevel',
      defaultLevel: 1,
    },
    {
      category: 'phantom-weapon',
      label: 'Phantom Edges',
      field: 'ShaChiWeaponInfo',
      levelField: 'ShaChiWeaponLevel',
      defaultLevel: 1,
    },
    {
      category: 'accessory',
      label: lang === 'es' ? 'Accesorios' : 'Accessories',
      field: 'AccessoryInfos',
      levelField: 'CurrentLevel',
      defaultLevel: 0,
    },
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
        level,
        maxLevel: Math.max(level, spec.defaultLevel),
        snapSoul: Boolean(ownedRec.AlreadySnapSoul),
        acquiredCycle: ownedRec.AcquiredCycle ?? null,
        acquiredAt: ownedRec.DateTime || ownedRec.DirtyTime || null,
        uncatalogued: true,
      });
    }

    items.sort((a, b) => {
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

function analyzeQuests(doc, idx, lang) {
  const narrative = isPlainObject(doc.Narrative) ? doc.Narrative : {};
  const savedQuests = Array.isArray(narrative.NarrativeSavedQuests)
    ? narrative.NarrativeSavedQuests
    : [];
  const typeLabels = QUEST_TYPE_LABELS[lang] || QUEST_TYPE_LABELS.en;

  const allQuests = savedQuests.map((q) => {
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
      return {
        branchId: String(b.BranchID || ''),
        branchType,
        dirtyTime: b.DirtyTime || '',
      };
    });

    const hasLockedBranch = branches.some((b) => b.branchType === 'BranchLocked');
    const isFailed = completion === 'QC_Failed';
    const isRegret = isFailed || hasLockedBranch;
    const lastDirtyTime = branches.map((b) => b.dirtyTime).filter(Boolean).sort().pop() || '';
    const displayName = pickLocalized(idx.tr.quests?.[shortName], null, shortName, lang);

    return {
      shortName,
      displayName,
      type: questTypeRaw,
      typeLabel: typeLabels[questTypeRaw] || questTypeRaw,
      completion,
      branches,
      hasLockedBranch,
      isFailed,
      isRegret,
      lastDirtyTime,
    };
  });

  const tutorials = allQuests.filter((q) => q.type === 'Tutorial');
  const storyQuests = allQuests.filter((q) => q.type !== 'Tutorial');

  const typeOrder = { Main: 0, Branch: 1, Simple: 2, Collect: 3, Other: 4 };
  const statusWeight = (q) => {
    if (q.isRegret) return 0;
    if (q.completion === 'QC_Started') return 1;
    if (q.completion === 'QC_Succeded') return 2;
    return 3;
  };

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
    if (
      (typeof val.CurrentAmount === 'number' && val.CurrentAmount > 0) ||
      (typeof val.MaxAmount === 'number' && val.MaxAmount > 0)
    ) {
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
      mapName: mapInfo?.name || (lang === 'es' ? 'General' : 'General'),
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

  const books = sortEntries((catalogs.codexBooks?.books || []).map((b) => mapEntry(b, 'book')));
  const pages = sortEntries((catalogs.codexBooks?.pages || []).map((p) => mapEntry(p, 'page')));
  const flowers = sortEntries((catalogs.codexMemories?.flowers || []).map((f) => mapEntry(f, 'flower')));
  const petals = sortEntries((catalogs.codexMemories?.petals || []).map((p) => mapEntry(p, 'petal')));

  return {
    books: { ownedCount: books.filter((x) => x.owned).length, total: books.length, items: books },
    pages: { ownedCount: pages.filter((x) => x.owned).length, total: pages.length, items: pages },
    flowers: { ownedCount: flowers.filter((x) => x.owned).length, total: flowers.length, items: flowers },
    petals: { ownedCount: petals.filter((x) => x.owned).length, total: petals.length, items: petals },
  };
}

function analyzeInventory(doc, idx, lang) {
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
      name: pickLocalized(idx.tr.items?.[id], cat, id, lang),
      group,
      groupLabel: groupLabels[group] || group,
      currentAmount: typeof val.CurrentAmount === 'number' ? val.CurrentAmount : 0,
      maxAmount: typeof val.MaxAmount === 'number' ? val.MaxAmount : 0,
      acquiredCycle: val.AcquiredCycle ?? null,
      firstAddTime: val.FirstAddTime || '',
    });
  }

  entries.sort((a, b) => b.currentAmount - a.currentAmount || a.name.localeCompare(b.name));
  return {
    totalRecords: entries.length,
    activeCount: entries.filter((e) => e.currentAmount > 0).length,
    entries,
  };
}

function analyzeMedicines(doc, idx, lang) {
  const inv = isPlainObject(doc.Inventory) ? doc.Inventory : {};
  const meds = isPlainObject(inv.MedicineInfos) ? inv.MedicineInfos : {};
  return Object.entries(meds).map(([id, val]) => ({
    id,
    name: pickLocalized(idx.tr.medicines?.[id], idx.itemById.get(id), id, lang),
    currentLevel: val?.CurrentLevel ?? 0,
    currentTime: val?.CurrentTime ?? 0,
    maxTime: val?.MaxTime ?? 0,
  }));
}

function buildRegionProgress(idx, visitedRegions, bosses, enemies, literature) {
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
      bosses: { done: rBosses.filter((b) => b.defeated).length, total: rBosses.length },
      enemies: { done: rEnemies.filter((e) => e.discovered).length, total: rEnemies.length },
      books: { done: rBooks.filter((b) => b.owned).length, total: rBooks.length },
      flowers: { done: rFlowers.filter((f) => f.owned).length, total: rFlowers.length },
    };
  });
}

function analyzeSlotSummary(slotName, doc, globalData, bosses, equipment, quests, literature, regionProgress, idx, lang) {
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

  // Combat Highlights
  const attemptedBosses = bosses.rows.filter((b) => b.attempted);
  const nemesisBoss = attemptedBosses
    .filter((b) => b.totalDeaths > 0)
    .sort((a, b) => b.totalDeaths - a.totalDeaths)[0] || null;
  const fastestBoss = bosses.rows
    .filter((b) => b.defeated && b.bestTimeMs !== null)
    .sort((a, b) => a.bestTimeMs - b.bestTimeMs)[0] || null;

  const progressBars = [
    { id: 'bosses', label: lang === 'es' ? 'Jefes derrotados' : 'Bosses Defeated', tab: 'bosses', current: bosses.defeatedCount, total: bosses.totalCatalogBosses },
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
    nemesis: nemesisBoss
      ? { bossId: nemesisBoss.bossId, name: nemesisBoss.name, mapName: nemesisBoss.mapName, deaths: nemesisBoss.totalDeaths, kills: nemesisBoss.totalKills }
      : null,
    fastestKill: fastestBoss
      ? { bossId: fastestBoss.bossId, name: fastestBoss.name, mapName: fastestBoss.mapName, bestTimeMs: fastestBoss.bestTimeMs }
      : null,
    visitedRegionCount: regionProgress.filter((r) => r.visited).length,
    totalRegionCount: regionProgress.length,
    progressBars,
  };
}

export function analyzeParsedSave(parsed, catalogs, options = {}) {
  const lang = options.lang === 'en' ? 'en' : 'es';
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
    const visitedRegions = detectVisitedRegions(doc, globalData.codex.enemies, idx);
    const enemiesWithRegionFlag = globalData.codex.enemies.map((e) => ({
      ...e,
      regionVisited: visitedRegions.has(e.ownMapId) || e.discovered,
    }));
    globalData.codex.enemies = enemiesWithRegionFlag;

    const bosses = analyzeBosses(doc, enemiesWithRegionFlag, visitedRegions, idx, lang);
    const equipment = analyzeEquipment(doc, catalogs, idx, lang);
    const quests = analyzeQuests(doc, idx, lang);
    const literature = analyzeLiterature(doc, catalogs, visitedRegions, idx, lang);
    const inventory = analyzeInventory(doc, idx, lang);
    const medicines = analyzeMedicines(doc, idx, lang);
    const regionProgress = buildRegionProgress(idx, visitedRegions, bosses, enemiesWithRegionFlag, literature);
    const summary = analyzeSlotSummary(
      selectedSlotName,
      doc,
      globalData,
      bosses,
      equipment,
      quests,
      literature,
      regionProgress,
      idx,
      lang,
    );

    slotAnalysis = {
      summary,
      regionProgress,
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
