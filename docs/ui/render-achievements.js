import { els, state, t, uiHooks } from './state.js';
import { bannerImg, clearAndAppend, h, pct, pillBtn, searchText, slotLabel } from './dom.js';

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
                      ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); uiHooks.switchToSlot(salvageSlot.slotName); } }, `${t().summary.salvageInSlot}: ${slotLabel(salvageSlot.slotName)} →`)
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
