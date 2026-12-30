import { els, state, t } from './state.js';
import { bannerImg, buildTable, clearAndAppend, formatSaveDate, h, pillBtn, searchText, svgIcon } from './dom.js';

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
