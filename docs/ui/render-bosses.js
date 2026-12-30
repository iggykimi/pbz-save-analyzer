import { els, isEntityVisible, state, t, uiHooks } from './state.js';
import { bannerImg, buildTable, clearAndAppend, formatMs, h, pct, pillBtn, searchText, svgIcon } from './dom.js';

export function renderBosses() {
  const txt = t().bosses;
  const { bosses } = state.analysis.slot;
  const f = state.filters;
  const q = searchText(f.bossesSearch);

  const banner = h(
    'section',
    { class: 'section-banner bosses-bg' },
    bannerImg('bosses', '68% 42%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), txt.bannerDesc ? h('p', {}, txt.bannerDesc) : null),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, `${bosses.codexDefeatedCount ?? bosses.defeatedCount} / ${bosses.totalCatalogBosses}`), h('span', { class: 'section-banner-lbl' }, txt.onlyDefeated)),
  );

  const copy = t();
  const fastest = state.analysis.slot.summary.fastestKill;
  const masteryStrip = h('div', { class: 'stat-strip' },
    [
      [copy.attempts, bosses.rows.reduce((sum, boss) => sum + boss.totalAttempts, 0)],
      [txt.firstTryStat, bosses.defeatedCount ? bosses.firstTryCount + ' / ' + bosses.defeatedCount : '—'],
      [txt.avgDeathsStat, bosses.avgDeathsPerDefeated?.toLocaleString(state.lang) ?? '—'],
      [copy.fastestWin, fastest ? formatMs(fastest.bestTimeMs) : '—'],
    ].map(([label, value]) => h('div', { class: 'stat-cell' },
      h('span', { class: 'stat-label' }, label),
      h('strong', { class: 'stat-val num' }, value),
    )),
  );

  const modes = [
    { key: 'attempts', label: copy.attempts, note: copy.attemptNote, value: b => b.totalAttempts },
    { key: 'deaths', label: copy.failedAttempts, note: copy.failedNote, value: b => b.totalDeaths },
    { key: 'longest', label: copy.bestRecord, note: copy.timeNote, value: b => b.bestTimeMs },
  ];
  const mode = modes.find(m => m.key === f.bossesChartMode);
  const ranked = bosses.rows.filter(b => mode.value(b) > 0)
    .sort((a, b) => mode.value(b) - mode.value(a)).slice(0, 6);
  const chartSection = bosses.attemptedCount ? h('section', { class: 'boss-chart-card' },
    h('div', { class: 'bchart-head' },
      h('h2', { class: 'ed-title' }, copy.fights),
      h('div', { class: 'segmented', role: 'group', 'aria-label': copy.fights },
        modes.map(m => h('button', {
          type: 'button', class: 'seg-btn', 'aria-pressed': String(mode === m),
          onClick: () => {
            f.bossesChartMode = m.key;
            renderBosses();
            els.bosses.querySelector('.bchart-head [aria-pressed=true]').focus({ preventScroll: true });
          },
        }, m.label)),
      ),
    ),
    h('p', { class: 'chart-note' }, ranked.length ? mode.note : copy.noRecords),
    ranked.map(b => h('button', {
      type: 'button', class: 'fight-row', onClick: () => uiHooks.openBossDetail(b),
    },
      h('span', { class: 'fight-name' }, h('strong', {}, b.name), h('small', {}, b.mapName)),
      h('span', { class: 'fight-value num' }, mode.key === 'longest' ? formatMs(b.bestTimeMs) : mode.value(b)),
      h('span', { class: 'fight-track', 'aria-hidden': 'true' },
        h('span', { class: 'fight-fill ' + mode.key, style: 'width:' + (100 * mode.value(b) / mode.value(ranked[0])) + '%' }),
      ),
      h('span', { class: 'fight-result num' }, txt.kills + ' · ' + b.totalKills),
    )),
  ) : null;

  let filtered = bosses.rows.filter((b) => {
    const visible = isEntityVisible(b, `boss:${b.bossId}`);
    if (f.bossesStatus === 'defeated' && !b.defeated) return false;
    if (f.bossesStatus === 'pending' && b.defeated) return false;
    if (f.bossesSort === 'firstTry' && !b.firstTry) return false;
    if (f.bossesRegion !== 'all' && b.ownMapId !== f.bossesRegion) return false;
    if (q) {
      if (!visible) return false;
      if (!searchText(`${b.name} ${b.bossId} ${b.mapName}`).includes(q)) return false;
    }
    return true;
  });

  if (f.bossesSort === 'deaths') filtered = filtered.toSorted((a, b) => b.totalDeaths - a.totalDeaths || a.regionOrder - b.regionOrder);
  else if (f.bossesSort === 'fastest') filtered = filtered.toSorted((a, b) => (a.bestTimeMs ?? 9e9) - (b.bestTimeMs ?? 9e9));

  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h(
      'div',
      { class: 'pill-group' },
      pillBtn(txt.all, bosses.rows.length, f.bossesStatus === 'all', () => { f.bossesStatus = 'all'; f.bossesRegion = 'all'; renderBosses(); }),
      pillBtn(txt.onlyDefeated, bosses.defeatedCount, f.bossesStatus === 'defeated', () => { f.bossesStatus = 'defeated'; renderBosses(); }),
      pillBtn(txt.onlyMissing, bosses.rows.length - bosses.defeatedCount, f.bossesStatus === 'pending', () => { f.bossesStatus = 'pending'; renderBosses(); }),
    ),
    h(
      'div',
      { class: 'search-row' },
      h('select', { 'aria-label': txt.sortLabel, onChange: (e) => { f.bossesSort = e.target.value; renderBosses(); } }, [
        ['campaign', txt.sortCampaign],
        ['deaths', txt.sortDeaths],
        ['fastest', txt.sortFastest],
        ['firstTry', txt.sortFirstTry],
      ].map(([v, l]) => h('option', { value: v, selected: f.bossesSort === v }, l))),
      h(
        'div',
        { class: 'segmented' },
        h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': f.bossesView === 'cards' ? 'true' : 'false', onClick: () => { f.bossesView = 'cards'; renderBosses(); } }, txt.viewCards),
        h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': f.bossesView === 'table' ? 'true' : 'false', onClick: () => { f.bossesView = 'table'; renderBosses(); } }, txt.viewTable),
      ),
      h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.bossesSearch, onInput: (e) => { f.bossesSearch = e.target.value; renderBosses(); } }),
    ),
  );

  const renderBossCard = (b, showRegionInSub) => {
    const key = `boss:${b.bossId}`;
    const visible = isEntityVisible(b, key);
    const hasActivity = b.defeated || b.attempted;

    const statusBadge = b.firstTry
      ? h('span', { class: 'badge seal-stamp is-gold' }, svgIcon('ico-crown'), txt.firstTry)
      : b.defeated
        ? h('span', { class: 'badge badge-jade' }, txt.defeated)
        : b.attempted
          ? h('span', { class: 'badge badge-gold' }, txt.attempted)
          : h('span', { class: 'badge badge-muted' }, txt.pending);

    const subBits = [];
    if (visible) {
      if (b.records[0]?.difficultyLabel) subBits.push(b.records[0].difficultyLabel);
      else if (showRegionInSub) subBits.push(b.mapName);
      if (!b.isCodexBoss) subBits.push(txt.extraEncounterBadge);
    } else {
      subBits.push(txt.hiddenSub);
    }

    return h(
      'article',
      {
        class: `entity-card ${!hasActivity && visible ? 'is-undiscovered' : ''} ${!visible ? 'is-masked' : 'is-clickable'}`,
        onClick: () => { if (visible) uiHooks.openBossDetail(b); },
      },
      h(
        'div',
        { class: 'entity-head' },
        h(
          'div',
          {},
          h('div', { class: `entity-name ${!visible ? 'masked-label' : ''}` }, visible ? b.name : txt.hiddenTitle),
          subBits.length ? h('div', { class: 'entity-sub' }, subBits.join(' · ')) : null,
        ),
        visible
          ? statusBadge
          : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(key); renderBosses(); } }, txt.revealBtn),
      ),
      hasActivity
        ? h('div', { class: 'entity-stats num' }, h('span', {}, `${txt.kills}: ${b.totalKills}`), h('span', {}, `${txt.deaths}: ${b.totalDeaths}`), h('span', {}, `${txt.bestTime}: ${formatMs(b.bestTimeMs)}`))
        : null,
    );
  };

  const renderUndiscoveredItem = (b) => {
    const key = `boss:${b.bossId}`;
    const visible = isEntityVisible(b, key);
    return h(
      'div',
      {
        class: `boss-roster-item ${!visible ? 'is-masked' : 'is-clickable'}`,
        onClick: () => { if (visible) uiHooks.openBossDetail(b); },
      },
      h('span', { class: `boss-roster-name ${!visible ? 'masked-label' : ''}` }, visible ? b.name : txt.hiddenTitle),
      visible
        ? h('span', { style: 'font-size:14px;color:var(--text-dim);flex:none' }, b.isCodexBoss ? '—' : txt.extraEncounterBadge)
        : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(key); renderBosses(); } }, txt.revealBtn),
    );
  };

  let bodyEl;
  if (filtered.length === 0) {
    bodyEl = h('div', { class: 'empty-state' }, t().noMatches);
  } else if (f.bossesView === 'table') {
    const rows = filtered.map((b) => {
      const key = `boss:${b.bossId}`;
      const visible = isEntityVisible(b, key);
      const regionVis = state.spoilerMode === 'all' || b.regionVisited;
      const statusBadge = b.firstTry
        ? h('span', { class: 'badge seal-stamp is-gold' }, txt.firstTry)
        : b.defeated ? h('span', { class: 'badge badge-jade' }, txt.defeated) : b.attempted ? h('span', { class: 'badge badge-gold' }, txt.attempted) : h('span', { class: 'badge badge-muted' }, txt.pending);
      const diffText = b.records.length > 0 ? b.records.map((r) => r.difficultyLabel).join(', ') : '—';
      return h(
        'tr',
        { class: b.defeated ? '' : 'row-dim' },
        h('th', { scope: 'row' }, visible ? b.name : h('span', {}, h('span', { class: 'masked-label' }, txt.hiddenTitle), ' ', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { state.revealedKeys.add(key); renderBosses(); } }, txt.revealBtn))),
        h('td', {}, regionVis ? b.mapName : t().summary.hiddenRegionName),
        h('td', {}, statusBadge),
        h('td', {}, diffText),
        h('td', { class: 'num' }, String(b.totalKills)),
        h('td', { class: 'num' }, String(b.totalDeaths)),
        h('td', { class: 'num' }, formatMs(b.bestTimeMs)),
      );
    });
    bodyEl = buildTable(txt.bannerTitle, [txt.boss, txt.region, txt.status, txt.difficulty, txt.kills, txt.deaths, txt.bestTime], rows, `--label-2:"${txt.region}";--label-3:"${txt.status}";--label-4:"${txt.difficulty}";--label-5:"${txt.kills}";--label-6:"${txt.deaths}";--label-7:"${txt.bestTime}";`);
  } else if (f.bossesSort !== 'campaign') {
    bodyEl = h('div', { class: 'entity-grid' }, filtered.map((b) => renderBossCard(b, true)));
  } else {
    const byRegion = new Map();
    for (const b of filtered) {
      const regKey = `${String(b.regionOrder).padStart(2, '0')}::${b.ownMapId}`;
      if (!byRegion.has(regKey)) byRegion.set(regKey, { name: b.mapName, order: b.regionOrder, visited: b.regionVisited, items: [] });
      byRegion.get(regKey).items.push(b);
    }
    const groups = [...byRegion.values()].sort((a, b) => a.order - b.order);
    bodyEl = h(
      'div',
      { class: 'region-accordions' },
      groups.map((grp) => {
        const regVis = state.spoilerMode === 'all' || grp.visited;
        const doneCount = grp.items.filter((x) => x.defeated).length;
        const openByDefault = grp.visited || Boolean(q) || f.bossesStatus !== 'all' || f.bossesRegion !== 'all';
        const donePct = pct(doneCount, grp.items.length);
        const foughtItems = grp.items.filter((x) => x.defeated || x.attempted);
        const pendingItems = grp.items.filter((x) => !x.defeated && !x.attempted);

        return h(
          'details',
          { class: 'region-accordion', open: openByDefault ? true : undefined },
          h(
            'summary',
            { class: 'region-acc-head' },
            h(
              'div',
              { class: 'region-acc-left' },
              h('span', { class: 'mono', style: 'font-size:11.5px;color:var(--text-dim)' }, `#${String(grp.order).padStart(2, '0')}`),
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
          h(
            'div',
            { class: 'region-acc-body' },
            foughtItems.length ? h('div', { class: 'entity-grid' }, foughtItems.map((b) => renderBossCard(b, false))) : null,
            pendingItems.length
              ? h(
                  'div',
                  { style: 'display:flex;flex-direction:column;gap:6px' },
                  foughtItems.length ? h('span', { class: 'boss-roster-label' }, `${txt.undiscoveredSectionTitle} (${pendingItems.length})`) : null,
                  h('div', { class: 'boss-roster-grid' }, pendingItems.map(renderUndiscoveredItem)),
                )
              : null,
          ),
        );
      }),
    );
  }

  clearAndAppend(els.bosses, banner, masteryStrip, chartSection, h('section', { class: 'ed-section' }, toolbar, bodyEl));
}
