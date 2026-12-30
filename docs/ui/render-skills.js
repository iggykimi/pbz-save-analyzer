import { els, isEntityVisible, isRegionVisible, state, t, uiHooks } from './state.js';
import { bannerImg, clearAndAppend, h, pct, pillBtn, svgIcon } from './dom.js';

export function renderSkills() {
  const txt = t().skills;
  const slot = state.analysis?.slot;
  const growth = slot?.growth;
  if (!growth) return;
  const f = state.filters;
  const { blackstone, amber, banyan, flowers } = growth.resources;

  const banner = h(
    'section',
    { class: 'section-banner' },
    bannerImg('arsenal', '55% 38%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), h('p', {}, txt.bannerDesc)),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, `${growth.unlockedNodesCount} / ${growth.totalNodesCount}`), h('span', { class: 'section-banner-lbl' }, txt.nodesUnlocked)),
  );

  const ponrStrip = growth.pointOfNoReturn?.active
    ? h(
        'section',
        { class: 'action-strip' },
        h('strong', {}, txt.ponrTitle),
        h('span', { style: 'font-size:14px;color:var(--text-muted)' }, txt.ponrDesc),
        h('div', { class: 'ach-chip-list' }, growth.pointOfNoReturn.pendingQuests.map((q) => h('span', { class: 'ach-chip' }, q.displayName))),
      )
    : null;

  // Resource bottleneck cards
  const shardHint = (res) => (res.shardsToNext === 0
    ? txt.allCollected
    : `${txt.nextCompleteIn} ${res.shardsToNext} ${res.shardsToNext === 1 ? txt.shardOne : txt.shardsMany}`);

  const growthCards = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-flame'), txt.bottlenecksTitle)),
    h(
      'div',
      { class: 'growth-grid' },
      h(
        'div',
        { class: `growth-card ${blackstone.shardsToNext === 1 ? 'is-ready' : ''}` },
        h('div', { class: 'growth-card-head' }, h('span', { class: 'growth-card-title' }, txt.blackstoneTitle), h('span', { class: 'badge badge-gold num' }, shardHint(blackstone))),
        h('div', { class: 'growth-card-num num' }, `${blackstone.shardsCollected} / ${blackstone.shardsTotal}`),
        h('div', { class: 'meter' }, h('div', { class: 'meter-fill gold', style: `width:${pct(blackstone.shardsCollected, blackstone.shardsTotal)}%` })),
        h('div', { class: 'growth-card-meta num' }, h('span', {}, `${blackstone.completed} ${txt.completedLabel}`), h('span', {}, `${blackstone.shardsCurrent % 4}/4 ${txt.shardsLabel}`)),
      ),
      h(
        'div',
        { class: `growth-card ${amber.shardsToNext === 1 ? 'is-ready' : ''}` },
        h('div', { class: 'growth-card-head' }, h('span', { class: 'growth-card-title' }, txt.amberTitle), h('span', { class: 'badge badge-gold num' }, shardHint(amber))),
        h('div', { class: 'growth-card-num num' }, `${amber.shardsCollected} / ${amber.shardsTotal}`),
        h('div', { class: 'meter' }, h('div', { class: 'meter-fill gold', style: `width:${pct(amber.shardsCollected, amber.shardsTotal)}%` })),
        h('div', { class: 'growth-card-meta num' }, h('span', {}, `${amber.completed} ${txt.completedLabel}`), h('span', {}, `${amber.shardsCurrent % 4}/4 ${txt.shardsLabel}`)),
      ),
      h(
        'div',
        { class: `growth-card ${banyan.affordableShopHearts > 0 ? 'is-ready' : ''}` },
        h('div', { class: 'growth-card-head' }, h('span', { class: 'growth-card-title' }, txt.banyanTitle), banyan.affordableShopHearts > 0 ? h('span', { class: 'badge badge-jade num' }, `${txt.affordableNow} ${banyan.affordableShopHearts}`) : null),
        h('div', { class: 'growth-card-num num' }, `${banyan.heartsCollected} / ${banyan.heartsTotal}`),
        h('div', { class: 'meter' }, h('div', { class: 'meter-fill jade', style: `width:${pct(banyan.heartsCollected, banyan.heartsTotal)}%` })),
        h('div', { class: 'growth-card-meta num' }, h('span', {}, `${txt.treesLabel}: ${banyan.treesDone}/${banyan.treesTotal}`), h('span', {}, `${txt.shopLabel}: ${banyan.shopBoughtEstimate}/${banyan.shopMax}`)),
      ),
      h(
        'div',
        { class: 'growth-card' },
        h('div', { class: 'growth-card-head' }, h('span', { class: 'growth-card-title' }, txt.flowersTitle), h('span', { class: 'badge flower-badge-blue num' }, `${flowers.petalsDone}/${flowers.petalsTotal} ${txt.petalsLabel}`)),
        h('div', { class: 'growth-card-num num' }, `${flowers.completedTotal} / ${flowers.totalFlowers}`),
        h('div', { class: 'meter' }, h('div', { class: 'meter-fill', style: `width:${pct(flowers.completedTotal, flowers.totalFlowers)}%;background:#69c8ff` })),
        h('div', { class: 'growth-card-meta num' }, h('span', {}, `${txt.blueFlowers}: ${flowers.blueDone}/${flowers.blueTotal}`), h('span', {}, `${txt.whiteFlowers}: ${flowers.whiteDone}/${flowers.whiteTotal}`)),
      ),
    ),
  );

  // 32-node skill tree
  const laneMeta = [
    ['blackstone', txt.rowBlackstone],
    ['amber', txt.rowAmber],
    ['flower', txt.rowFlower],
    ['banyanTop', txt.rowBanyanTop],
    ['banyanBottom', txt.rowBanyanBottom],
  ];
  const treeSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-skills'), txt.treeTitle)),
    h(
      'div',
      { class: 'skill-tree' },
      laneMeta.map(([key, label]) => {
        const nodes = growth.rows[key] || [];
        const done = nodes.filter((n) => n.unlocked).length;
        return h(
          'div',
          { class: 'skill-lane' },
          h('div', { class: 'skill-lane-head' }, h('span', {}, label), h('span', { class: 'badge badge-muted num' }, `${done} / ${nodes.length}`)),
          h(
            'div',
            { class: 'skill-nodes-row' },
            nodes.map((n) => {
              const cls = n.unlocked ? 'is-unlocked' : (n.isNext ? 'is-next' : '');
              const stLabel = n.unlocked ? (n.repeatable ? `${t().levelShort} ${n.level}` : txt.nodeUnlocked) : (n.isNext ? txt.nodeNext : txt.nodeLocked);
              return h(
                'button',
                { type: 'button', class: `skill-node ${cls}`, onClick: () => uiHooks.openSkillNodeDetail(n) },
                h('div', { class: 'skill-node-top num' }, h('span', { class: 'mono' }, `#${n.col}`), n.repeatable ? h('span', { class: 'badge badge-muted', style: 'font-size:11px;padding:0 5px' }, txt.nodeRepeatable) : null),
                h('span', { class: 'skill-node-name' }, n.name),
                h('span', { class: 'skill-node-state' }, stLabel),
              );
            }),
          ),
        );
      }),
    ),
  );

  // Easy Memory Flowers Assistant
  let filteredFlowers = growth.easyFlowers.filter((fl) => {
    if (f.skillsFlowersVisitedOnly && !fl.regionVisited) return false;
    if (f.skillsFlowerFilter === 'easy' && fl.missingPetalsCount > 1) return false;
    if (f.skillsFlowerFilter === 'blue' && fl.isWhiteFlower) return false;
    if (f.skillsFlowerFilter === 'white' && !fl.isWhiteFlower) return false;
    return true;
  });

  const flowerSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-flower'), txt.easyFlowersTitle)),
    h('p', { style: 'margin:0;font-size:14px;color:var(--text-muted)' }, txt.easyFlowersDesc),
    h(
      'div',
      { class: 'toolbar' },
      h(
        'div',
        { class: 'pill-group' },
        pillBtn(txt.filterEasy, growth.easyFlowers.filter((x) => (!f.skillsFlowersVisitedOnly || x.regionVisited) && x.missingPetalsCount <= 1).length, f.skillsFlowerFilter === 'easy', () => { f.skillsFlowerFilter = 'easy'; renderSkills(); }),
        pillBtn(txt.filterAllPending, growth.easyFlowers.filter((x) => !f.skillsFlowersVisitedOnly || x.regionVisited).length, f.skillsFlowerFilter === 'all', () => { f.skillsFlowerFilter = 'all'; renderSkills(); }),
        pillBtn(txt.filterBlue, growth.easyFlowers.filter((x) => (!f.skillsFlowersVisitedOnly || x.regionVisited) && !x.isWhiteFlower).length, f.skillsFlowerFilter === 'blue', () => { f.skillsFlowerFilter = 'blue'; renderSkills(); }),
        pillBtn(txt.filterWhite, growth.easyFlowers.filter((x) => (!f.skillsFlowersVisitedOnly || x.regionVisited) && x.isWhiteFlower).length, f.skillsFlowerFilter === 'white', () => { f.skillsFlowerFilter = 'white'; renderSkills(); }),
      ),
      pillBtn(txt.visitedOnly, null, f.skillsFlowersVisitedOnly, () => { f.skillsFlowersVisitedOnly = !f.skillsFlowersVisitedOnly; renderSkills(); }),
    ),
    filteredFlowers.length
      ? h(
          'div',
          { class: 'lore-grid' },
          filteredFlowers.map((fl) => {
            const vis = isEntityVisible(fl, `codex:flowers:${fl.id}`);
            const key = `codex:flowers:${fl.id}`;
            return h(
              'article',
              { class: `entity-card ${!vis ? 'is-masked' : ''}` },
              h(
                'div',
                { class: 'entity-head' },
                h(
                  'div',
                  {},
                  h('div', { class: `entity-name ${!vis ? 'masked-label' : ''}` }, vis ? fl.name : t().codex.hiddenEntry),
                  h('div', { class: 'entity-sub' }, vis ? fl.mapName : t().summary.hiddenRegionName),
                ),
                h(
                  'div',
                  { style: 'display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end' },
                  h('span', { class: `badge ${fl.isWhiteFlower ? 'flower-badge-white' : 'flower-badge-blue'}` }, fl.isWhiteFlower ? t().codex.whiteBadge : t().codex.blueBadge),
                  h('span', { class: 'badge badge-jade num' }, `+${fl.hpBonusPct}% ${txt.maxHpBonus}`),
                ),
              ),
              vis
                ? [
                    fl.totalPetalsCount > 0
                      ? h(
                          'div',
                          { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;color:var(--text-muted)' },
                          h('div', { class: 'pip-strip', style: 'flex:1' }, fl.childPetals.map((pt) => h('span', { class: `pip-dot ${pt.owned ? 'max' : ''}` }))),
                          h('span', { class: 'mono' }, `${fl.ownedPetalsCount}/${fl.totalPetalsCount}`),
                        )
                      : h('div', { style: 'font-size:13px;color:var(--text-muted)' }, txt.singleFlower),
                    fl.missingPetals?.length
                      ? h('div', { style: 'font-size:13px;color:#efd39c' }, `${txt.missingPetals}: ${fl.missingPetals.map((p) => p.name).join(', ')}`)
                      : null,
                    fl.hint
                      ? h('details', { class: 'hint-drawer' }, h('summary', {}, txt.locationHint), h('p', {}, fl.hint))
                      : null,
                    h(
                      'div',
                      { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:auto' },
                      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => openCodexDetail({ ...fl, extra: t().codex.flowers, region: fl.mapName }, 'flowers') }, t().details),
                      fl.worldRegionId && slot.worldMap
                        ? h('button', { type: 'button', class: 'btn btn-crimson btn-sm', onClick: () => uiHooks.focusMapPin(fl.worldRegionId, fl.mapPinId) }, txt.showOnMap)
                        : null,
                    ),
                  ]
                : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', style: 'align-self:flex-start', onClick: () => { state.revealedKeys.add(key); renderSkills(); } }, t().codex.revealBtn),
            );
          }),
        )
      : h('div', { class: 'empty-state' }, t().noMatches),
  );

  // Banyan Trees (5) & Quick Hand Zhang Hideouts (5)
  const banyanSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-crown'), txt.banyanSectionTitle)),
    h(
      'div',
      { class: 'banyan-split-grid' },
      h(
        'div',
        { class: 'banyan-panel' },
        h('h3', {}, h('span', {}, txt.banyanTreesHead), h('span', { class: 'badge badge-gold num' }, `${banyan.treesDone}/${banyan.treesTotal}`)),
        banyan.trees.map((tr) =>
          h(
            'div',
            { class: `check-item ${tr.done ? 'is-done' : ''}` },
            h(
              'div',
              { class: 'check-item-main' },
              h('strong', {}, tr.name),
              h('span', { class: 'check-item-sub' }, `${tr.bell} · ${tr.hint}`),
            ),
            h(
              'div',
              { class: 'check-item-actions' },
              h('span', { class: `badge ${tr.done ? 'badge-jade' : 'badge-muted'}` }, tr.done ? txt.doneBadge : txt.pendingBadge),
              slot.worldMap ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => uiHooks.focusMapPin(tr.worldRegionId, tr.pinId) }, txt.showOnMap) : null,
            ),
          ),
        ),
      ),
      h(
        'div',
        { class: 'banyan-panel' },
        h('h3', {}, h('span', {}, txt.hideoutsHead), h('span', { class: 'badge badge-jade num' }, `${banyan.hideoutsDone}/${banyan.hideoutsTotal}`)),
        banyan.hideouts.map((hd) =>
          h(
            'div',
            { class: `check-item ${hd.done ? 'is-done' : ''}` },
            h(
              'div',
              { class: 'check-item-main' },
              h('strong', {}, hd.name),
              h('span', { class: 'check-item-sub' }, hd.hint),
            ),
            h(
              'div',
              { class: 'check-item-actions' },
              h('span', { class: `badge ${hd.done ? 'badge-jade' : 'badge-muted'}` }, hd.done ? txt.doneBadge : txt.pendingBadge),
              slot.worldMap ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => uiHooks.focusMapPin(hd.worldRegionId, hd.pinId) }, txt.showOnMap) : null,
            ),
          ),
        ),
        growth.shops?.remainingItems?.length
          ? h(
              'details',
              { class: 'hint-drawer' },
              h('summary', {}, `${txt.shopStockHead} (${growth.shops.remainingItems.length})`),
              h(
                'div',
                { class: 'checklist-list', style: 'margin-top:8px' },
                growth.shops.remainingItems.map((si) => h('div', { class: 'checklist-row' }, h('span', {}, `${si.name} (${si.shopTag})`), h('span', { class: 'badge badge-muted num' }, `×${si.amount}`))),
              ),
            )
          : null,
      ),
    ),
  );

  // World Locks (MapSubsystem)
  const wl = slot.worldLocks;
  let locksSection = null;
  if (wl) {
    const filteredLocks = wl.locks.filter((l) => {
      if (f.skillsLockFilter === 'openable') return l.canOpenNow;
      if (f.skillsLockFilter === 'locked') return !l.unlocked;
      return true;
    });
    locksSection = h(
      'section',
      { class: 'ed-section' },
      h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-lock'), txt.locksTitle), h('span', { class: 'badge badge-muted num' }, `${txt.chestsLabel}: ${slot.exploration?.chestsCount || 0}`)),
      h('p', { style: 'margin:0;font-size:14px;color:var(--text-muted)' }, txt.locksDesc),
      h(
        'div',
        { class: 'pill-group' },
        pillBtn(txt.locksOpenable, wl.canOpenNowCount, f.skillsLockFilter === 'openable', () => { f.skillsLockFilter = 'openable'; renderSkills(); }),
        pillBtn(txt.locksLocked, wl.lockedCount, f.skillsLockFilter === 'locked', () => { f.skillsLockFilter = 'locked'; renderSkills(); }),
        pillBtn(txt.locksAll, wl.total, f.skillsLockFilter === 'all', () => { f.skillsLockFilter = 'all'; renderSkills(); }),
      ),
      filteredLocks.length
        ? h(
            'div',
            { class: 'lock-list' },
            filteredLocks.map((l) => {
              const reqText = l.lockType === 'key'
                ? l.needItems.map((k) => `${k.name} (${k.owned}/${k.needed})`).join(', ')
                : l.needWeapons.map((w) => `${w.name}${w.owned ? ' ✓' : ''}`).join(', ');
              const locStr = l.location ? `${Math.round(l.location.X)}, ${Math.round(l.location.Y)}, ${Math.round(l.location.Z)}` : '';
              return h(
                'div',
                { class: `lock-row ${l.canOpenNow ? 'is-openable' : ''}` },
                h(
                  'div',
                  { class: 'lock-row-main' },
                  h('strong', {}, `${l.regionName} · ${l.blockerLabel}`),
                  h('div', { class: 'lock-row-meta' }, h('span', {}, `${txt.lockRequires}: ${reqText}`), locStr ? h('span', { class: 'mono', style: 'opacity:0.75' }, locStr) : null),
                ),
                h(
                  'div',
                  { class: 'lock-row-actions' },
                  l.canOpenNow
                    ? h('span', { class: 'badge badge-gold' }, txt.lockOpenableBadge)
                    : l.unlocked
                      ? h('span', { class: 'badge badge-jade' }, txt.lockUnlockedBadge)
                      : h('span', { class: 'badge badge-muted' }, txt.lockLockedBadge),
                  l.worldRegionId && slot.worldMap
                    ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => uiHooks.focusMapPin(l.worldRegionId, null) }, txt.showOnMap)
                    : null,
                ),
              );
            }),
          )
        : h('div', { class: 'empty-state' }, f.skillsLockFilter === 'openable' ? txt.lockNoOpenable : txt.lockEmpty),
    );
  }

  clearAndAppend(els.skills, banner, ponrStrip, growthCards, treeSection, flowerSection, banyanSection, locksSection);
}

// --- Interactive SVG World & Region Map Tab ---
