import { els, isEntityVisible, isRegionVisible, showError, state, t, uiHooks } from './state.js';
import { bannerImg, buildTable, clearAndAppend, copyText, formatDuration, formatMs, h, pct, pillBtn, searchText, svgIcon } from './dom.js';
import { formatQuestBranchStatus } from './drawers.js';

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

export function renderArsenal() {
  const txt = t().arsenal;
  const { equipment } = state.analysis.slot;
  const f = state.filters;
  const catData = equipment[f.arsenalCat];
  const q = searchText(f.arsenalSearch);

  const banner = h(
    'section',
    { class: 'section-banner arsenal-bg' },
    bannerImg('arsenal', '62% 45%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), txt.bannerDesc ? h('p', {}, txt.bannerDesc) : null),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, `${catData.ownedCount} / ${catData.totalCount}`), h('span', { class: 'section-banner-lbl' }, catData.label)),
  );

  let filtered = catData.items.filter((item) => {
    const key = `eq:${item.id}`;
    const visible = isEntityVisible(item, key);
    if (f.arsenalStatus === 'owned' && !item.owned) return false;
    if (f.arsenalStatus === 'missing' && item.owned) return false;
    if (q) {
      if (!visible) return false;
      if (!searchText(`${item.name} ${item.id}`).includes(q)) return false;
    }
    return true;
  });

  if (f.arsenalSort === 'level') filtered = filtered.toSorted((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  else if (f.arsenalSort === 'name') filtered = filtered.toSorted((a, b) => a.name.localeCompare(b.name));

  const catPills = h(
    'div',
    { class: 'pill-group' },
    [
      ['main-weapon', txt.mainWeapon, 'ico-sword'],
      ['phantom-weapon', txt.phantomWeapon, 'ico-spear'],
      ['accessory', txt.accessory, 'ico-ring'],
    ].map(([catKey, label, ico]) => {
      const c = equipment[catKey];
      return pillBtn(label, `${c.ownedCount}/${c.totalCount}`, f.arsenalCat === catKey, () => { f.arsenalCat = catKey; renderArsenal(); }, ico);
    }),
  );

  const rightControls = h(
    'div',
    { class: 'search-row' },
    h(
      'div',
      { class: 'pill-group' },
      pillBtn(txt.all, catData.items.length, f.arsenalStatus === 'all', () => { f.arsenalStatus = 'all'; renderArsenal(); }),
      pillBtn(txt.owned, catData.ownedCount, f.arsenalStatus === 'owned', () => { f.arsenalStatus = 'owned'; renderArsenal(); }),
      pillBtn(txt.missing, catData.items.length - catData.ownedCount, f.arsenalStatus === 'missing', () => { f.arsenalStatus = 'missing'; renderArsenal(); }),
    ),
    h('select', { 'aria-label': t().bosses.sortLabel, onChange: (e) => { f.arsenalSort = e.target.value; renderArsenal(); } }, [
      ['equipped', txt.sortEquipped],
      ['level', txt.sortLevel],
      ['name', txt.sortName],
    ].map(([v, l]) => h('option', { value: v, selected: f.arsenalSort === v }, l))),
    h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.arsenalSearch, onInput: (e) => { f.arsenalSearch = e.target.value; renderArsenal(); } }),
  );

  const renderEqCard = (item) => {
    const key = `eq:${item.id}`;
    const visible = isEntityVisible(item, key);
    const lvlPct = item.owned && item.maxLevel > 0 ? pct(item.level, item.maxLevel) : 0;

    const levelIndicator = item.maxLevel > 0 && item.maxLevel <= 12
      ? h('div', { class: 'pip-strip' }, Array.from({ length: item.maxLevel }, (_, idx) => h('span', { class: `pip-dot ${item.owned && idx < item.level ? (lvlPct === 100 ? 'max' : 'on') : ''}` })))
      : h('div', { class: 'meter' }, h('div', { class: `meter-fill ${lvlPct === 100 ? 'gold' : 'jade'}`, style: `width:${lvlPct}%` }));

    return h(
      'article',
      {
        class: `entity-card ${item.equipped ? 'is-equipped' : (!item.owned && visible ? 'is-undiscovered' : '')} ${!visible ? 'is-masked' : 'is-clickable'}`,
        onClick: () => { if (visible) uiHooks.openEquipmentDetail(item, catData.label); },
      },
      h(
        'div',
        { class: 'entity-head' },
        h('div', {}, h('div', { class: `entity-name ${!visible ? 'masked-label' : ''}` }, visible ? item.name : txt.hiddenName), h('div', { class: 'entity-sub' }, visible ? catData.label : '—')),
        visible
          ? (item.isActiveMain
              ? h('span', { class: 'badge seal-stamp' }, txt.activeBadge)
              : item.equipped
                ? h('span', { class: 'badge seal-stamp is-gold' }, txt.equippedBadge)
                : item.owned
                  ? h('span', { class: 'badge badge-jade' }, txt.owned)
                  : null)
          : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(key); renderArsenal(); } }, txt.revealBtn),
      ),
      levelIndicator,
      h('div', { class: 'entity-stats num' }, h('span', {}, `${txt.level}: ${item.owned ? item.level : '—'} / ${item.maxLevel}`), item.snapSoul ? h('span', { class: 'badge seal-stamp is-gold' }, svgIcon('ico-flame'), txt.soulTemper) : h('span', {}, item.acquiredCycle !== null ? `${txt.cycle} ${item.acquiredCycle + 1}` : '—')),
    );
  };

  const equippedList = filtered.filter((x) => x.equipped);
  const ownedOtherList = filtered.filter((x) => x.owned && !x.equipped);
  const missingList = filtered.filter((x) => !x.owned);

  const arsenalBodyNodes = [];
  if (filtered.length === 0) {
    arsenalBodyNodes.push(h('div', { class: 'empty-state' }, t().noMatches));
  } else {
    if (equippedList.length && f.arsenalStatus !== 'missing' && !q) {
      arsenalBodyNodes.push(
        h(
          'div',
          { class: 'equipped-band' },
          h('strong', { style: 'font-size:14px;color:#f6ca78' }, `${txt.equippedNowTitle} (${equippedList.length})`),
          h('div', { class: 'entity-grid' }, equippedList.map(renderEqCard)),
        ),
      );
    }
    const mainOwned = (f.arsenalStatus !== 'missing' && !q) ? ownedOtherList : filtered.filter((x) => x.owned);
    if (mainOwned.length) {
      arsenalBodyNodes.push(
        h('div', { class: 'quest-group' }, equippedList.length ? h('div', { class: 'quest-group-head' }, h('h3', { class: 'quest-group-title' }, txt.ownedSectionTitle), h('span', { class: 'badge badge-muted num' }, String(mainOwned.length))) : null, h('div', { class: 'entity-grid' }, mainOwned.map(renderEqCard))),
      );
    }
    if (missingList.length) {
      arsenalBodyNodes.push(
        h('div', { class: 'quest-group' }, mainOwned.length || equippedList.length ? h('div', { class: 'quest-group-head' }, h('h3', { class: 'quest-group-title' }, txt.missingSectionTitle), h('span', { class: 'badge badge-muted num' }, String(missingList.length))) : null, h('div', { class: 'entity-grid' }, missingList.map(renderEqCard))),
      );
    }
  }

  clearAndAppend(els.arsenal, banner, h('section', { class: 'ed-section' }, h('div', { class: 'toolbar' }, catPills, rightControls), ...arsenalBodyNodes));
}

export function renderQuests() {
  const txt = t().quests;
  const { quests } = state.analysis.slot;
  const f = state.filters;
  const qSearch = searchText(f.questsSearch);

  const banner = h(
    'section',
    { class: 'section-banner quests-bg' },
    bannerImg('quests', '64% 38%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), txt.bannerDesc ? h('p', {}, txt.bannerDesc) : null),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, `${quests.succeededCount} / ${quests.total}`), h('span', { class: 'section-banner-lbl' }, txt.succeeded)),
  );

  const startedCount = quests.quests.filter((x) => x.completion === 'QC_Started').length;
  const succeededCount = quests.quests.filter((x) => x.completion === 'QC_Succeded').length;
  const summaryStrip = h(
    'div',
    { class: 'stat-strip' },
    h('div', { class: 'stat-cell' }, h('span', { class: 'stat-label' }, txt.regret), h('div', { class: `stat-val num ${quests.regretCount > 0 ? 'is-accent' : 'is-jade'}` }, String(quests.regretCount))),
    h('div', { class: 'stat-cell' }, h('span', { class: 'stat-label' }, txt.started), h('div', { class: 'stat-val is-gold num' }, String(startedCount))),
    h('div', { class: 'stat-cell' }, h('span', { class: 'stat-label' }, txt.succeeded), h('div', { class: 'stat-val is-jade num' }, String(succeededCount))),
  );

  const filtered = quests.quests.filter((q) => {
    if (f.questsType !== 'all' && q.type !== f.questsType) return false;
    if (f.questsStatus === 'regret' && !q.isRegret) return false;
    if (f.questsStatus === 'started' && q.completion !== 'QC_Started') return false;
    if (f.questsStatus === 'succeeded' && q.completion !== 'QC_Succeded') return false;
    if (qSearch && !searchText(`${q.displayName} ${q.shortName} ${q.typeLabel}`).includes(qSearch)) return false;
    return true;
  });

  const statusPills = h(
    'div',
    { class: 'pill-group' },
    pillBtn(txt.all, quests.storyTotal, f.questsStatus === 'all', () => { f.questsStatus = 'all'; renderQuests(); }),
    pillBtn(txt.regret, quests.regretCount, f.questsStatus === 'regret', () => { f.questsStatus = 'regret'; renderQuests(); }),
    pillBtn(txt.started, quests.quests.filter((x) => x.completion === 'QC_Started').length, f.questsStatus === 'started', () => { f.questsStatus = 'started'; renderQuests(); }),
    pillBtn(txt.succeeded, quests.quests.filter((x) => x.completion === 'QC_Succeded').length, f.questsStatus === 'succeeded', () => { f.questsStatus = 'succeeded'; renderQuests(); }),
  );

  const controls = h(
    'div',
    { class: 'search-row' },
    h('select', { 'aria-label': txt.allTypes, onChange: (e) => { f.questsType = e.target.value; renderQuests(); } }, [
      ['all', txt.allTypes],
      ['Main', state.lang === 'es' ? 'Principal' : 'Main Story'],
      ['Branch', state.lang === 'es' ? 'Historia Secundaria' : 'Side Tale'],
      ['Simple', state.lang === 'es' ? 'Secundaria' : 'Side Quest'],
      ['Collect', state.lang === 'es' ? 'Colección' : 'Collection'],
    ].map(([val, label]) => h('option', { value: val, selected: f.questsType === val }, label))),
    h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.questsSearch, onInput: (e) => { f.questsSearch = e.target.value; renderQuests(); } }),
  );

  const renderQuestRow = (q) => {
    let badge;
    if (q.isFailed) badge = h('span', { class: 'badge badge-crimson' }, txt.failedBadge);
    else if (q.hasLockedBranch) badge = h('span', { class: 'badge badge-crimson' }, txt.lockedBadge);
    else if (q.completion === 'QC_Started') badge = h('span', { class: 'badge badge-gold' }, txt.activeBadge);
    else badge = h('span', { class: 'badge badge-jade' }, txt.okBadge);

    const salvageSlot = q.salvageInfo?.lastSalvageSlot;

    return h(
      'article',
      { class: `quest-row ${q.isRegret ? 'is-regret' : ''}`, onClick: () => uiHooks.openQuestDetail(q) },
      h(
        'div',
        { class: 'quest-row-main' },
        h('button', { type: 'button', class: 'quest-row-title' }, q.displayName),
        h('div', { class: 'quest-row-meta' }, q.typeLabel, q.collectProgress ? h('span', { class: 'mono', style: 'color:#f6ca78' }, `· ${q.collectProgress.done}/${q.collectProgress.total}`) : null),
      ),
      h(
        'div',
        { class: 'quest-row-actions' },
        salvageSlot
          ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); switchToSlot(salvageSlot.slotName); } }, `${txt.salvageNote}: ${slotLabel(salvageSlot.slotName)} →`)
          : null,
        badge,
      ),
    );
  };

  let listContent;
  if (filtered.length === 0) {
    listContent = h('div', { class: 'empty-state' }, t().noMatches);
  } else if (f.questsStatus === 'all' && f.questsType === 'all' && !qSearch) {
    const groups = [
      { title: txt.groupRegret, items: filtered.filter((q) => q.isRegret) },
      { title: txt.groupMain, items: filtered.filter((q) => !q.isRegret && q.type === 'Main') },
      { title: txt.groupBranch, items: filtered.filter((q) => !q.isRegret && q.type === 'Branch') },
      { title: txt.groupSimple, items: filtered.filter((q) => !q.isRegret && q.type === 'Simple') },
      { title: txt.groupCollect, items: filtered.filter((q) => !q.isRegret && (q.type === 'Collect' || q.type === 'Other')) },
    ].filter((g) => g.items.length > 0);

    listContent = h(
      'div',
      { class: 'quest-groups' },
      groups.map((g) =>
        h(
          'section',
          { class: 'quest-group' },
          h('div', { class: 'quest-group-head' }, h('h2', { class: 'quest-group-title' }, g.title), h('span', { class: 'badge badge-muted num' }, String(g.items.length))),
          h('div', { class: 'quest-list' }, g.items.map(renderQuestRow)),
        ),
      ),
    );
  } else {
    listContent = h('div', { class: 'quest-list' }, filtered.map(renderQuestRow));
  }

  const tutorialDrawer = quests.tutorials.length
    ? h('details', { class: 'tutorial-drawer' }, h('summary', {}, `${txt.tutorialsTitle} (${quests.tutorials.length})`), h('div', { class: 'quest-list', style: 'margin-top:12px' }, quests.tutorials.map(renderQuestRow)))
    : null;

  clearAndAppend(els.quests, banner, summaryStrip, h('section', { class: 'ed-section' }, h('div', { class: 'toolbar' }, statusPills, controls), listContent, tutorialDrawer));
}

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

export function renderInventory() {
  const txt = t().inventory;
  const { inventory, medicines } = state.analysis.slot;
  const f = state.filters;
  const q = searchText(f.invSearch);

  const banner = h(
    'section',
    { class: 'section-banner inventory-bg' },
    bannerImg('inventory', '70% 45%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), txt.bannerDesc ? h('p', {}, txt.bannerDesc) : null),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, String(inventory.activeCount)), h('span', { class: 'section-banner-lbl' }, txt.current)),
  );

  const groups = ['all', ...new Set(inventory.entries.map((e) => e.group))];
  const groupLabelMap = new Map(inventory.entries.map((e) => [e.group, e.groupLabel]));

  const filtered = inventory.entries.filter((e) => {
    if (f.invGroup !== 'all' && e.group !== f.invGroup) return false;
    if (q && !searchText(`${e.name} ${e.id} ${e.groupLabel}`).includes(q)) return false;
    return true;
  });

  const medsSection = medicines.length
    ? h(
        'section',
        { class: 'ed-section' },
        h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-gourd'), txt.medicinesTitle)),
        h(
          'div',
          { class: 'stat-strip' },
          medicines.map((m) =>
            h(
              'div',
              { class: 'stat-cell' },
              h('div', { class: 'stat-label' }, h('span', {}, `${txt.level} ${m.currentLevel}`), m.equippedSlot ? h('span', { class: 'badge seal-stamp is-gold', style: 'margin-left:auto' }, m.equippedSlot === 'top' ? t().summary.topMed : t().summary.bottomMed) : null),
              h('div', { class: 'stat-val' }, m.name),
              h('div', { class: 'pip-strip', style: 'margin-top:6px' }, Array.from({ length: Math.max(1, m.maxTime) }, (_, i) => h('span', { class: `pip-dot ${i < m.currentTime ? 'on' : ''}` }))),
              h('div', { class: 'stat-sub num', style: 'margin-top:4px' }, `${txt.uses}: ${m.currentTime} / ${m.maxTime}`),
            ),
          ),
        ),
      )
    : null;

  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h('div', { class: 'pill-group' }, groups.map((g) => pillBtn(g === 'all' ? txt.all : (groupLabelMap.get(g) || g), g === 'all' ? inventory.entries.length : inventory.entries.filter((e) => e.group === g).length, f.invGroup === g, () => { f.invGroup = g; renderInventory(); }))),
    h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.invSearch, onInput: (e) => { f.invSearch = e.target.value; renderInventory(); } }),
  );

  const rows = filtered.map((e) =>
    h(
      'tr',
      { class: e.currentAmount === 0 ? 'row-dim' : '' },
      h('th', { scope: 'row' }, e.name),
      h('td', {}, e.groupLabel),
      h('td', { class: 'num' }, String(e.currentAmount)),
      h('td', { class: 'num' }, String(e.maxAmount)),
      h('td', {}, e.firstAddTime ? formatSaveDate(e.firstAddTime) : '—'),
    ),
  );

  clearAndAppend(els.inventory, banner, medsSection, h('section', { class: 'ed-section' }, toolbar, filtered.length ? buildTable(txt.item, [txt.item, txt.category, txt.current, txt.max, txt.firstSeen], rows, `--label-2:"${txt.category}";--label-3:"${txt.current}";--label-4:"${txt.max}";--label-5:"${txt.firstSeen}";`) : h('div', { class: 'empty-state' }, t().noMatches)));
}

export function renderAchievements() {
  const txt = t().achievements;
  const { achievements } = state.analysis.global;
  const items = achievements.items || [];
  const f = state.filters;
  const q = searchText(f.achSearch);

  const totalCount = achievements.total || items.length;
  const unlockedPct = pct(achievements.unlockedCount, totalCount);
  const missableTotal = items.filter((a) => a.missable).length;

  const banner = h(
    'section',
    { class: 'section-banner achievements-bg' },
    bannerImg('achievements', '64% 34%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), txt.bannerDesc ? h('p', {}, txt.bannerDesc) : null),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, `${achievements.unlockedCount} / ${totalCount}`), h('span', { class: 'section-banner-lbl num' }, `${unlockedPct}%`)),
  );

  const isAchVisible = a => a.unlocked || !a.hidden || state.spoilerMode === 'all' || state.revealedKeys.has(`ach:${a.id}`);
  const inProgressItems = items.filter(a => a.inProgress);
  const visibleProgress = inProgressItems.filter(isAchVisible);
  const groups = [
    ['unlocked', txt.unlockedStat, items.filter(a => a.unlocked).length],
    ['inprogress', txt.inProgressStat, inProgressItems.length],
    ['unstarted', txt.unstarted, items.filter(a => !a.inProgress && !a.unlocked).length],
  ];
  const summarySection = h('section', { class: 'achievement-summary' },
    h('div', { class: 'achievement-track', 'aria-hidden': 'true' },
      groups.map(([key, , count]) => h('span', { class: key, style: 'flex:' + count }))),
    h('div', { class: 'achievement-legend' }, groups.map(([key, label, count]) =>
      h('button', { type: 'button', class: 'legend-item', 'aria-pressed': String(f.achStatus === key),
        onClick: () => {
          f.achStatus = f.achStatus === key ? 'all' : key;
          f.achCategory = 'all';
          f.achSearch = '';
          renderAchievements();
          els.achievements.querySelector('.toolbar').scrollIntoView({ block: 'center' });
        },
      }, h('span', { class: key, 'aria-hidden': 'true' }), label, h('strong', { class: 'num' }, count)))),
  );

  const spotlightSection = (f.achStatus === 'all' || f.achStatus === 'inprogress') && !q && f.achCategory === 'all' && visibleProgress.length > 0
    ? h(
        'section',
        { class: 'ed-section' },
        h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.spotlightTitle)),
        h(
          'div',
          { class: 'ach-progress-grid' },
          visibleProgress.map((a) => {
            const pPct = a.target ? pct(a.count, a.target) : 0;
            return h(
              'div',
              { class: 'ach-progress-card' },
              h('div', { class: 'entity-head' }, h('div', {}, h('div', { class: 'entity-name' }, a.name), h('div', { class: 'entity-sub' }, a.desc)), h('span', { class: 'badge badge-gold num' }, a.target ? `${a.count} / ${a.target}` : String(a.count))),
              a.target ? h('div', { class: 'meter' }, h('div', { class: 'meter-fill gold', style: `width:${pPct}%` })) : null,
              a.elements?.length
                ? h(
                    'details',
                    { class: 'ach-elements-drawer' },
                    h('summary', {}, `${txt.elementsList} (${a.elements.length})`),
                    h('div', { class: 'ach-chip-list' }, a.elements.map((el) => h('span', { class: 'ach-chip' }, el.name))),
                  )
                : null,
            );
          }),
        ),
      )
    : null;

  const filtered = items.filter((a) => {
    const vis = isAchVisible(a);
    if (f.achStatus === 'unlocked' && !a.unlocked) return false;
    if (f.achStatus === 'inprogress' && !a.inProgress) return false;
    if (f.achStatus === 'unstarted' && (a.unlocked || a.inProgress)) return false;
    if (f.achStatus === 'locked' && a.unlocked) return false;
    if (f.achStatus === 'missable' && !a.missable) return false;
    if (f.achCategory !== 'all' && a.category !== f.achCategory) return false;
    if (q) {
      if (!vis) return false;
      if (!searchText(`${a.name} ${a.desc} ${a.id} ${a.categoryLabel}`).includes(q)) return false;
    }
    return true;
  });

  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h(
      'div',
      { class: 'pill-group' },
      pillBtn(txt.filterAll, items.length, f.achStatus === 'all', () => { f.achStatus = 'all'; renderAchievements(); }),
      pillBtn(txt.filterUnlocked, achievements.unlockedCount, f.achStatus === 'unlocked', () => { f.achStatus = 'unlocked'; renderAchievements(); }),
      pillBtn(txt.filterInProgress, inProgressItems.length, f.achStatus === 'inprogress', () => { f.achStatus = 'inprogress'; renderAchievements(); }),
      pillBtn(txt.unstarted, groups[2][2], f.achStatus === 'unstarted', () => { f.achStatus = 'unstarted'; renderAchievements(); }),
      pillBtn(txt.filterLocked, items.length - achievements.unlockedCount, f.achStatus === 'locked', () => { f.achStatus = 'locked'; renderAchievements(); }),
      pillBtn(txt.filterMissable, missableTotal, f.achStatus === 'missable', () => { f.achStatus = 'missable'; renderAchievements(); }),
    ),
    h(
      'div',
      { class: 'search-row' },
      h('select', { 'aria-label': t().inventory.category, onChange: (e) => { f.achCategory = e.target.value; renderAchievements(); } }, [
        ['all', txt.allCategories],
        ['story', txt.catStory],
        ['boss', txt.catBoss],
        ['side', txt.catSide],
        ['explore', txt.catExplore],
        ['combat', txt.catCombat],
      ].map(([val, lbl]) => h('option', { value: val, selected: f.achCategory === val }, lbl))),
      h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.achSearch, onInput: (e) => { f.achSearch = e.target.value; renderAchievements(); } }),
    ),
  );

  const listEl = filtered.length
    ? h(
        'div',
        { class: 'ach-list' },
        filtered.map((a) => {
          const vis = isAchVisible(a);
          const hasBlockers = a.blockedByQuests?.length > 0;
          const salvageSlot = hasBlockers ? a.blockedByQuests.find((b) => b.salvageSlot)?.salvageSlot : null;
          const dotCls = a.unlocked ? 'is-unlocked' : (a.inProgress ? 'is-progress' : '');

          return h(
            'article',
            {
              class: `ach-row ${!a.unlocked ? 'is-locked' : ''} ${hasBlockers ? 'is-blocked' : ''}`,
              onClick: () => { if (vis) uiHooks.openAchievementDetail(a); },
            },
            h('span', { class: `ach-state-dot ${dotCls}`, 'aria-hidden': 'true' }, a.unlocked ? '✓' : (a.inProgress ? '•' : '')),
            h(
              'div',
              { class: 'ach-row-main' },
              h('div', { class: `ach-row-title ${!vis ? 'masked-label' : ''}` }, vis ? a.name : txt.hiddenTitle),
              h('div', { class: 'ach-row-desc' }, vis ? a.desc : txt.hiddenDesc),
              vis && hasBlockers
                ? h(
                    'div',
                    { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:4px;font-size:14px;color:#ff9a9a' },
                    h('span', {}, `${txt.blockedAlert}: ${a.blockedByQuests.map((b) => b.displayName).join(', ')}`),
                    salvageSlot
                      ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); switchToSlot(salvageSlot.slotName); } }, `${t().summary.salvageInSlot}: ${slotLabel(salvageSlot.slotName)} →`)
                      : null,
                  )
                : null,
            ),
            h(
              'div',
              { class: 'ach-row-right' },
              h('span', { class: 'badge badge-muted' }, a.categoryLabel),
              a.missable ? h('span', { class: 'badge badge-gold' }, txt.missableBadge) : null,
              a.hidden && !a.unlocked ? h('span', { class: 'badge badge-muted' }, txt.hiddenBadge) : null,
              a.target && (a.count > 0 || a.unlocked) ? h('span', { class: `badge num ${a.unlocked ? 'badge-jade' : 'badge-gold'}` }, `${a.count}/${a.target}`) : null,
              !vis
                ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(`ach:${a.id}`); renderAchievements(); } }, txt.revealBtn)
                : null,
            ),
          );
        }),
      )
    : h('div', { class: 'empty-state' }, t().noMatches);

  clearAndAppend(els.achievements, banner, summarySection, spotlightSection, h('section', { class: 'ed-section' }, h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.allTitle)), toolbar, listEl));
}

export function renderHighlightedJson(preEl, jsonString) {
  const fragment = document.createDocumentFragment();
  const tokenRe = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let lastIndex = 0;

  for (const match of jsonString.matchAll(tokenRe)) {
    if (match.index > lastIndex) fragment.append(document.createTextNode(jsonString.slice(lastIndex, match.index)));
    const full = match[0];
    const span = document.createElement('span');
    if (match[1] !== undefined && match[2] !== undefined) {
      span.className = 'j-key'; span.textContent = match[1]; fragment.append(span, document.createTextNode(match[2]));
    } else if (match[1] !== undefined) {
      span.className = 'j-str'; span.textContent = full; fragment.append(span);
    } else if (match[3] !== undefined) {
      span.className = 'j-bool'; span.textContent = full; fragment.append(span);
    } else {
      span.className = 'j-num'; span.textContent = full; fragment.append(span);
    }
    lastIndex = match.index + full.length;
  }
  if (lastIndex < jsonString.length) fragment.append(document.createTextNode(jsonString.slice(lastIndex)));
  preEl.replaceChildren(fragment);
}

export async function loadRawJson() {
  if (!state.analysis) return;
  const txt = t().raw;
  const allSlots = state.analysis.container.allSlotNames || [];
  const targetSlot = state.filters.rawSlot && allSlots.includes(state.filters.rawSlot) ? state.filters.rawSlot : state.analysis.selectedSlotName || allSlots[0];
  state.filters.rawSlot = targetSlot;

  let dataObj = null;
  let slotKeys = [];
  if (state.parsedBrowserSave) {
    const s = state.parsedBrowserSave.slots.get(targetSlot);
    const doc = s?.document;
    if (doc && typeof doc === 'object') {
      slotKeys = Object.keys(doc);
      dataObj = state.filters.rawKey !== '*' && Object.prototype.hasOwnProperty.call(doc, state.filters.rawKey) ? doc[state.filters.rawKey] : doc;
    } else dataObj = s?.rawText ?? null;
  } else {
    const params = new URLSearchParams({ slot: targetSlot, file: state.currentFile });
    if (state.filters.rawKey && state.filters.rawKey !== '*') params.set('key', state.filters.rawKey);
    const res = await fetch(`/api/raw?${params.toString()}`);
    const payload = await res.json();
    dataObj = payload.data;
    if (targetSlot === state.analysis.selectedSlotName && state.analysis.slot?.rawKeys) slotKeys = state.analysis.slot.rawKeys;
  }

  let jsonText = JSON.stringify(dataObj, null, 2) || '';
  if (state.filters.rawSearch.trim()) {
    const needle = state.filters.rawSearch.trim().toLowerCase();
    jsonText = jsonText.split('\n').filter((l) => l.toLowerCase().includes(needle)).join('\n');
  }
  if (jsonText.length > 220000) jsonText = jsonText.slice(0, 220000) + '\n\n/* Truncated for display — select a section key */';

  const keyOptions = ['*', ...slotKeys];
  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h(
      'div',
      { class: 'search-row' },
      h('select', { 'aria-label': txt.slotLabel, onChange: (e) => { state.filters.rawSlot = e.target.value; state.filters.rawKey = '*'; loadRawJson(); } }, allSlots.map((s) => h('option', { value: s, selected: s === targetSlot }, s))),
      h('select', { 'aria-label': txt.keyLabel, onChange: (e) => { state.filters.rawKey = e.target.value; loadRawJson(); } }, keyOptions.map((k) => h('option', { value: k, selected: state.filters.rawKey === k }, k === '*' ? txt.fullDoc : k))),
      h('input', { type: 'search', placeholder: txt.filterPlaceholder, value: state.filters.rawSearch, onInput: (e) => { state.filters.rawSearch = e.target.value; loadRawJson(); } }),
    ),
    h('button', { type: 'button', class: 'btn btn-ghost', onClick: async (e) => { await copyText(e.currentTarget, jsonText); } }, txt.copyJson),
  );

  const pre = h('pre', { class: 'json-viewer' });
  renderHighlightedJson(pre, jsonText);
  clearAndAppend(els.raw, toolbar, pre);
}

