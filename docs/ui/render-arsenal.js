import { els, isEntityVisible, state, t, uiHooks } from './state.js';
import { bannerImg, clearAndAppend, h, pct, pillBtn, searchText, svgIcon } from './dom.js';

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
