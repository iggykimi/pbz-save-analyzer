import { els, state, t, uiHooks } from './state.js';
import { bannerImg, clearAndAppend, h, pillBtn, searchText, slotLabel } from './dom.js';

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
          ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); uiHooks.switchToSlot(salvageSlot.slotName); } }, `${txt.salvageNote}: ${slotLabel(salvageSlot.slotName)} →`)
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
