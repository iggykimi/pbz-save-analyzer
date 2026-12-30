import { els, isEntityVisible, isRegionVisible, state, t, uiHooks } from './state.js';
import { bannerImg, clearAndAppend, h, pct, pillBtn, searchText } from './dom.js';

export function renderCodex() {
  const txt = t().codex;
  const { global, slot } = state.analysis;
  const f = state.filters;
  const q = searchText(f.codexSearch);

  let sourceRows = [];
  if (f.codexKind === 'enemies') {
    sourceRows = global.codex.enemies.map((e) => ({ id: e.id, name: e.name, regionId: e.ownMapId, region: e.mapName, regionOrder: e.regionOrder, regionVisited: e.regionVisited, extra: e.enemyTypeLabel, enemyType: e.enemyType, owned: e.discovered, isBoss: e.isBoss }));
  } else if (f.codexKind === 'books') {
    sourceRows = slot.literature.books.items.map((b) => ({ ...b, regionId: b.ownMapId, region: b.mapName, extra: txt.books }));
  } else if (f.codexKind === 'pages') {
    sourceRows = slot.literature.pages.items.map((p) => ({ ...p, regionId: p.ownMapId, region: p.mapName, extra: txt.pages }));
  } else if (f.codexKind === 'flowers') {
    sourceRows = slot.literature.flowers.items.map((fl) => ({ ...fl, regionId: fl.ownMapId, region: fl.mapName, extra: txt.flowers }));
  } else {
    sourceRows = slot.literature.petals.items.map((pt) => ({ ...pt, regionId: pt.ownMapId, region: pt.mapName, extra: txt.petals }));
  }

  const ownedSourceCount = sourceRows.filter((x) => x.owned).length;
  const banner = h(
    'section',
    { class: 'section-banner codex-bg' },
    bannerImg('codex', '60% 45%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), txt.bannerDesc ? h('p', {}, txt.bannerDesc) : null),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, `${ownedSourceCount} / ${sourceRows.length}`), h('span', { class: 'section-banner-lbl' }, txt[f.codexKind] || txt.enemies)),
  );

  const filtered = sourceRows.filter((r) => {
    const key = `codex:${f.codexKind}:${r.id}`;
    const visible = isEntityVisible(r, key);
    if (f.codexStatus === 'owned' && !r.owned) return false;
    if (f.codexStatus === 'missing' && r.owned) return false;
    if (f.codexRegion !== 'all' && r.regionId !== f.codexRegion) return false;
    if (q) {
      if (!visible) return false;
      if (!searchText(`${r.name} ${r.id} ${r.region} ${r.extra}`).includes(q)) return false;
    }
    return true;
  });

  const kindPills = h(
    'div',
    { class: 'pill-group' },
    pillBtn(txt.enemies, `${global.codex.discoveredCount}/${global.codex.total}`, f.codexKind === 'enemies', () => { f.codexKind = 'enemies'; renderCodex(); }, 'ico-codex'),
    pillBtn(txt.books, `${slot.literature.books.ownedCount}/${slot.literature.books.total}`, f.codexKind === 'books', () => { f.codexKind = 'books'; renderCodex(); }, 'ico-codex'),
    pillBtn(txt.pages, `${slot.literature.pages.ownedCount}/${slot.literature.pages.total}`, f.codexKind === 'pages', () => { f.codexKind = 'pages'; renderCodex(); }),
    pillBtn(txt.flowers, `${slot.literature.flowers.ownedCount}/${slot.literature.flowers.total}`, f.codexKind === 'flowers', () => { f.codexKind = 'flowers'; renderCodex(); }, 'ico-flower'),
    pillBtn(txt.petals, `${slot.literature.petals.ownedCount}/${slot.literature.petals.total}`, f.codexKind === 'petals', () => { f.codexKind = 'petals'; renderCodex(); }),
  );

  const rightControls = h(
    'div',
    { class: 'search-row' },
    h(
      'div',
      { class: 'pill-group' },
      pillBtn(txt.all, sourceRows.length, f.codexStatus === 'all', () => { f.codexStatus = 'all'; renderCodex(); }),
      pillBtn(txt.owned, ownedSourceCount, f.codexStatus === 'owned', () => { f.codexStatus = 'owned'; renderCodex(); }),
      pillBtn(txt.missing, sourceRows.length - ownedSourceCount, f.codexStatus === 'missing', () => { f.codexStatus = 'missing'; renderCodex(); }),
    ),
    h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.codexSearch, onInput: (e) => { f.codexSearch = e.target.value; renderCodex(); } }),
  );

  const regionChipBar = h(
    'div',
    { class: 'region-chip-bar' },
    h('button', { type: 'button', class: `region-chip ${f.codexRegion === 'all' ? 'is-active' : ''}`, onClick: () => { f.codexRegion = 'all'; renderCodex(); } }, `${txt.allRegions} (${sourceRows.length})`),
    slot.regionProgress.map((r) => {
      const regVis = isRegionVisible(r);
      const countInReg = sourceRows.filter((x) => x.regionId === r.id);
      if (countInReg.length === 0) return null;
      const doneInReg = countInReg.filter((x) => x.owned).length;
      return h(
        'button',
        {
          type: 'button',
          class: `region-chip ${f.codexRegion === r.id ? 'is-active' : ''} ${!regVis ? 'is-locked' : ''}`,
          onClick: () => { if (regVis) { f.codexRegion = f.codexRegion === r.id ? 'all' : r.id; renderCodex(); } },
        },
        h('span', { class: 'mono', style: 'font-size:14px;opacity:0.75' }, `#${String(r.order).padStart(2, '0')}`),
        h('span', { class: !regVis ? 'masked-label' : '' }, regVis ? r.name : t().summary.hiddenRegionName),
        h('span', { class: 'num', style: 'font-size:14px;opacity:0.8' }, `${doneInReg}/${countInReg.length}`),
      );
    }),
  );

  const isLoreCardMode = f.codexKind === 'flowers' || f.codexKind === 'books';

  const renderEntry = (r) => {
    const key = `codex:${f.codexKind}:${r.id}`;
    const visible = isEntityVisible(r, key);

    if (isLoreCardMode) {
      let subIndicator = null;
      if (f.codexKind === 'flowers' && r.totalPetalsCount > 0) {
        subIndicator = h(
          'div',
          { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--text-muted)' },
          h('div', { class: 'pip-strip', style: 'flex:1' }, r.childPetals.map((pt) => h('span', { class: `pip-dot ${pt.owned ? 'max' : ''}` }))),
          h('span', { class: 'mono' }, `${r.ownedPetalsCount}/${r.totalPetalsCount} ${txt.petalsProgress}`),
        );
      } else if (f.codexKind === 'books' && r.totalPagesCount > 0) {
        subIndicator = h(
          'div',
          { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--text-muted)' },
          h('div', { class: 'meter', style: 'flex:1' }, h('div', { class: 'meter-fill jade', style: `width:${pct(r.ownedPagesCount, r.totalPagesCount)}%` })),
          h('span', { class: 'mono' }, `${r.ownedPagesCount}/${r.totalPagesCount} ${txt.pagesProgress}`),
        );
      }
      return h(
        'article',
        {
          class: `entity-card ${!r.owned && visible ? 'is-undiscovered' : ''} ${!visible ? 'is-masked' : 'is-clickable'}`,
          onClick: () => { if (visible) uiHooks.openCodexDetail(r, f.codexKind); },
        },
        h(
          'div',
          { class: 'entity-head' },
          h('div', {}, h('div', { class: `entity-name ${!visible ? 'masked-label' : ''}` }, visible ? r.name : txt.hiddenEntry), h('div', { class: 'entity-sub' }, r.extra)),
          visible
            ? h('div', { style: 'display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end' }, f.codexKind === 'flowers' ? h('span', { class: `badge ${r.isWhiteFlower ? 'flower-badge-white' : 'flower-badge-blue'}` }, r.isWhiteFlower ? txt.whiteBadge : txt.blueBadge) : null, r.owned ? h('span', { class: 'badge badge-jade' }, txt.owned) : null)
            : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(key); renderCodex(); } }, txt.revealBtn),
        ),
        subIndicator,
      );
    }

    // Compact index row (no repeated missing pills)
    const dotCls = r.isBoss ? 'is-boss' : ((r.enemyType === 'HumanMaster' || r.enemyType === 'Puppet') ? 'is-elite' : '');
    return h(
      'article',
      {
        class: `bestiary-row ${!r.owned && visible ? 'is-missing' : ''} ${!visible ? 'is-masked' : 'is-clickable'}`,
        onClick: () => { if (visible) uiHooks.openCodexDetail(r, f.codexKind); },
      },
      h(
        'div',
        { class: 'bestiary-left' },
        h('span', { class: `type-dot ${dotCls}`, 'aria-hidden': 'true' }),
        h(
          'div',
          { class: 'bestiary-text' },
          h('span', { class: `bestiary-name ${!visible ? 'masked-label' : ''}` }, visible ? r.name : txt.hiddenEntry),
          h('span', { class: 'bestiary-type' }, visible ? r.extra : '—'),
        ),
      ),
      visible
        ? (r.owned ? h('span', { class: 'bestiary-check', 'aria-label': txt.owned }, '✓') : null)
        : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(key); renderCodex(); } }, txt.revealBtn),
    );
  };

  let codexBody;
  if (filtered.length === 0) {
    codexBody = h('div', { class: 'empty-state' }, t().noMatches);
  } else {
    const regionMapOrder = new Map(slot.regionProgress.map((rp) => [rp.id, rp]));
    const byRegion = new Map();
    for (const r of filtered) {
      const rp = regionMapOrder.get(r.regionId);
      const rOrder = rp?.order ?? r.regionOrder ?? 99;
      const rKey = `${String(rOrder).padStart(2, '0')}::${r.regionId || 'General'}`;
      if (!byRegion.has(rKey)) {
        byRegion.set(rKey, { name: rp?.name || r.region || 'General', order: rOrder, visited: rp ? rp.visited : Boolean(r.regionVisited), items: [] });
      }
      byRegion.get(rKey).items.push(r);
    }
    const groups = [...byRegion.values()].sort((a, b) => a.order - b.order);

    codexBody = h(
      'div',
      { class: 'region-accordions' },
      groups.map((grp) => {
        const regVis = state.spoilerMode === 'all' || grp.visited;
        const doneCount = grp.items.filter((x) => x.owned).length;
        const donePct = pct(doneCount, grp.items.length);
        const openByDefault = grp.visited || Boolean(q) || f.codexRegion !== 'all' || f.codexStatus !== 'all';
        return h(
          'details',
          { class: 'region-accordion', open: openByDefault ? true : undefined },
          h(
            'summary',
            { class: 'region-acc-head' },
            h(
              'div',
              { class: 'region-acc-left' },
              h('span', { class: 'mono', style: 'font-size:11.5px;color:var(--text-dim)' }, grp.order < 99 ? `#${String(grp.order).padStart(2, '0')}` : '★'),
              h('span', { class: `region-acc-title ${!regVis ? 'masked-label' : ''}` }, regVis ? grp.name : t().summary.hiddenRegionName),
            ),
            h(
              'div',
              { class: 'region-acc-right' },
              h('div', { class: 'meter region-acc-meter' }, h('div', { class: `meter-fill ${donePct === 100 ? 'jade' : ''}`, style: `width:${donePct}%` })),
              h('span', { class: 'badge badge-muted num' }, `${doneCount} / ${grp.items.length}`),
              h('span', { class: 'region-acc-chevron', 'aria-hidden': 'true' }, '›'),
            ),
          ),
          h('div', { class: 'region-acc-body' }, h('div', { class: isLoreCardMode ? 'lore-grid' : 'bestiary-grid' }, grp.items.map(renderEntry))),
        );
      }),
    );
  }

  clearAndAppend(els.codex, banner, h('section', { class: 'ed-section' }, h('div', { class: 'toolbar' }, kindPills, rightControls), regionChipBar, codexBody));
}
