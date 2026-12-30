import { els, isEntityVisible, state, t, uiHooks } from './state.js';
import { bannerImg, buildTable, clearAndAppend, formatDuration, formatMs, formatSaveDate, h, pct, slotLabel, svgIcon } from './dom.js';
import { formatQuestBranchStatus } from './drawers.js';

export function buildCompletionRing(percent, label) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, percent)) / 100) * circumference;

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('class', 'ring-svg');
  svg.setAttribute('viewBox', '0 0 108 108');
  const track = document.createElementNS(svgNs, 'circle');
  track.setAttribute('class', 'ring-track'); track.setAttribute('cx', '54'); track.setAttribute('cy', '54'); track.setAttribute('r', String(radius));
  const prog = document.createElementNS(svgNs, 'circle');
  prog.setAttribute('class', 'ring-prog'); prog.setAttribute('cx', '54'); prog.setAttribute('cy', '54'); prog.setAttribute('r', String(radius));
  prog.setAttribute('stroke-dasharray', String(circumference)); prog.setAttribute('stroke-dashoffset', String(offset));
  svg.append(track, prog);

  return h('button', { type: 'button', class: 'ring-card', onClick: () => document.querySelector('.progress-link').focus() }, h('div', { class: 'ring-wrap' }, svg, h('span', { class: 'ring-num num' }, `${percent}%`)), h('span', { class: 'ring-caption' }, label));
}

export async function scanTimeMachineBackups(container) {
  const txt = t().summary;
  clearAndAppend(container, h('div', { class: 'entity-sub' }, txt.timeMachineLoading));
  try {
    const res = await fetch(`/api/regrets-timeline?lang=${state.lang}`);
    const data = await res.json();
    if (!data.available || !data.regrets?.length) { clearAndAppend(container, h('div', { class: 'entity-sub' }, '—')); return; }
    state.regretsTimeline = data;
    renderRegretsTimelineResults(container, data);
  } catch (err) {
    clearAndAppend(container, h('div', { class: 'entity-sub' }, err.message));
  }
}

export function renderRegretsTimelineResults(container, data) {
  const txt = t().summary;
  clearAndAppend(
    container,
    data.regrets.map((r) =>
      h(
        'div',
        {},
        h('strong', {}, r.displayName),
        ' → ',
        r.lastSalvageBackup
          ? h('span', { style: 'color:#72eab6' }, `${txt.timeMachineFound} ${r.lastSalvageBackup.file} · ${r.lastSalvageBackup.slot} (${formatSaveDate(r.lastSalvageBackup.dateTime)})`)
          : h('span', { style: 'color:var(--text-muted)' }, txt.timeMachineNone),
      ),
    ),
  );
}


export function renderSummary() {
  const txt = t().summary;
  const { slot, slots } = state.analysis;
  if (!slot) return;
  const s = slot.summary;

  const litPips = s.remainingDays !== null ? Math.ceil((s.remainingDays / 66) * 22) : 0;
  const lifespanSeal = s.remainingDays !== null
    ? h(
        'div',
        { class: 'lifespan-seal' },
        h('div', { class: 'lifespan-head' }, h('span', {}, txt.daysRemaining), h('span', { class: 'mono' }, `${s.remainingDays} / 66 ${txt.daysLeftUnit}`)),
        h('div', { class: 'lifespan-segments' }, Array.from({ length: 22 }, (_, i) => h('span', { class: `life-pip ${i < litPips ? (s.remainingDays <= 15 ? 'danger' : 'alive') : ''}` }))),
      )
    : null;

  const hero = h(
    'section',
    { class: 'hero-banner' },
    bannerImg('overview', '68% 36%'),
    h(
      'div',
      {},
      h('div', { class: 'hero-kicker' }, h('span', { class: 'badge badge-crimson' }, `${txt.cycle} ${s.cycleDisplay} · ${s.difficultyLabel}`), h('span', {}, formatSaveDate(s.dateTime))),
      h('h1', { class: 'hero-region' }, s.currentMapName),
      h(
        'div',
        { class: 'hero-stats-strip' },
        h('div', { class: 'h-stat' }, h('span', { class: 'h-stat-label' }, txt.playtime), h('span', { class: 'h-stat-val num' }, formatDuration(s.gameTimeSeconds))),
        h('div', { class: 'h-stat' }, h('span', { class: 'h-stat-label' }, txt.deaths), h('span', { class: 'h-stat-val num' }, String(s.diedTimes))),
        h('div', { class: 'h-stat' }, h('span', { class: 'h-stat-label' }, txt.dust), h('span', { class: 'h-stat-val num' }, s.dust.toLocaleString(state.lang === 'es' ? 'es-ES' : 'en-US'))),
        h('div', { class: 'h-stat' }, h('span', { class: 'h-stat-label' }, txt.bells), h('span', { class: 'h-stat-val num' }, String(s.activatedBellsCount))),
        h('div', { class: 'h-stat' }, h('span', { class: 'h-stat-label' }, txt.fogZones), h('span', { class: 'h-stat-val num' }, String(s.totalFogZones))),
      ),
      lifespanSeal,
    ),
    buildCompletionRing(s.overallCompletionPct, txt.completionTitle),
  );

  // Equipped loadout
  const lo = slot.loadout;
  const loadoutSection = lo
    ? h(
        'section',
        { class: 'ed-section' },
        h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-sword'), txt.loadoutTitle)),
        h(
          'div',
          { class: 'loadout-grid' },
          h(
            'div',
            { class: 'loadout-col' },
            h('div', { class: 'loadout-col-head' }, svgIcon('ico-sword'), txt.loadoutMain),
            lo.mainWeapons.length
              ? lo.mainWeapons.map((w) =>
                  h('button', { type: 'button', class: `loadout-item-btn ${w.isActiveMain ? 'is-active' : ''}`, onClick: () => uiHooks.openEquipmentDetail(w, t().arsenal.mainWeapon) }, h('span', { style: 'font-weight:600' }, w.name), h('span', { class: 'mono', style: 'font-size:14px;color:var(--text-muted)' }, w.isActiveMain ? `${txt.activeBadge} · ${t().levelShort} ${w.level}` : `${t().levelShort} ${w.level}`)),
                )
              : h('span', { class: 'entity-sub' }, txt.emptySlot),
          ),
          h(
            'div',
            { class: 'loadout-col' },
            h('div', { class: 'loadout-col-head' }, svgIcon('ico-spear'), txt.loadoutPhantom),
            lo.phantomWeapons.length
              ? lo.phantomWeapons.map((w) =>
                  h('button', { type: 'button', class: 'loadout-item-btn', onClick: () => uiHooks.openEquipmentDetail(w, t().arsenal.phantomWeapon) }, h('span', { style: 'font-weight:600' }, w.name), h('span', { class: 'mono', style: 'font-size:14px;color:var(--text-muted)' }, `${t().levelShort} ${w.level}`)),
                )
              : h('span', { class: 'entity-sub' }, txt.emptySlot),
          ),
          h(
            'div',
            { class: 'loadout-col' },
            h('div', { class: 'loadout-col-head' }, svgIcon('ico-ring'), `${txt.loadoutAcc} (${lo.accessories.length}/${lo.accessorySlotTotal})`),
            lo.accessories.length
              ? lo.accessories.map((a) =>
                  h('button', { type: 'button', class: 'loadout-item-btn', onClick: () => uiHooks.openEquipmentDetail(a, t().arsenal.accessory) }, h('span', { style: 'font-weight:600' }, a.name), a.level > 0 ? h('span', { class: 'mono', style: 'font-size:14px' }, `+${a.level}`) : null),
                )
              : h('span', { class: 'entity-sub' }, txt.emptySlot),
          ),
          h(
            'div',
            { class: 'loadout-col' },
            h('div', { class: 'loadout-col-head' }, svgIcon('ico-gourd'), txt.loadoutMed),
            [
              [txt.topMed, lo.topMedicine],
              [txt.bottomMed, lo.bottomMedicine],
            ].map(([slotLbl, m]) =>
              m
                ? h('div', { class: 'loadout-item-btn', style: 'cursor:default' }, h('span', { style: 'font-weight:600' }, m.name), h('span', { class: 'mono', style: 'font-size:14px;color:var(--text-muted)' }, `${slotLbl} · ${m.currentTime}/${m.maxTime}`))
                : h('span', { class: 'entity-sub' }, `${slotLbl}: ${txt.emptySlot}`),
            ),
          ),
        ),
      )
    : null;

  // Missable quests and slot lookup
  const regrets = slot.quests.quests.filter((q) => q.isRegret);
  const tmBox = h('div', { class: 'tm-results', hidden: !state.regretsTimeline });
  if (state.regretsTimeline) renderRegretsTimelineResults(tmBox, state.regretsTimeline);

  const regretStrip = regrets.length > 0
    ? h(
        'section',
        { class: 'action-strip' },
        h(
          'div',
          { class: 'ed-head' },
          h('strong', {}, `${txt.regretsTitle} (${regrets.length})`),
          state.mode === 'local'
            ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { tmBox.hidden = false; scanTimeMachineBackups(tmBox); } }, svgIcon('ico-clock'), txt.timeMachineBtn)
            : null,
        ),
        h(
          'div',
          { class: 'regret-rows' },
          regrets.map((q) => {
            const salvage = q.salvageInfo?.lastSalvageSlot;
            return h(
              'div',
              { class: 'regret-row' },
              h('button', { type: 'button', class: 'regret-chip-btn', onClick: () => uiHooks.openQuestDetail(q) }, `${q.displayName} · ${q.isFailed ? t().quests.failedBadge : t().quests.lockedBadge}`),
              salvage
                ? h(
                    'div',
                    { style: 'display:flex;align-items:center;gap:8px;font-size:14px' },
                    h('span', { style: 'color:#72eab6' }, `${txt.salvageInSlot}: ${slotLabel(salvage.slotName)} (${formatSaveDate(salvage.dateTime)})`),
                    h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => uiHooks.switchToSlot(salvage.slotName) }, txt.jumpToSlot),
                  )
                : null,
            );
          }),
        ),
        tmBox,
      )
    : h('section', { class: 'action-strip is-clean' }, h('strong', {}, txt.noRegretsTitle), txt.noRegretsDesc ? h('span', { style: 'color:var(--text-muted);font-size:14px' }, txt.noRegretsDesc) : null);

  // Slot comparator
  const compareOptions = [];
  if (state.mode === 'local') {
    compareOptions.push(['__auto__', txt.compareDailyOpt]);
    for (const sItem of slots) {
      if (sItem.name !== state.analysis.selectedSlotName) compareOptions.push([`slot:${sItem.name}`, `${t().slotLabel}: ${slotLabel(sItem.name)} (${formatSaveDate(sItem.dateTime)})`]);
    }
    for (const f of state.files) {
      if (f.id !== state.currentFile) compareOptions.push([f.id, `${f.group}: ${f.name}`]);
    }
  } else {
    for (const sItem of slots) {
      if (sItem.name !== state.analysis.selectedSlotName) compareOptions.push([sItem.name, `${slotLabel(sItem.name)} (${formatSaveDate(sItem.dateTime)})`]);
    }
  }

  let compareSection = null;
  if (compareOptions.length > 0) {
    const d = state.sessionDiff?.diff;
    const hasDelta = d && (d.newBellsCount || d.playtimeDeltaSec > 0 || d.newBosses?.length || d.newEquipment?.length || d.newQuestsCompleted?.length || d.newFlowers?.length || d.newBooks?.length);

    compareSection = h(
      'section',
      { class: 'compare-band' },
      h(
        'div',
        { class: 'compare-top' },
        h('div', { style: 'display:flex;align-items:center;gap:8px;font-weight:700' }, svgIcon('ico-compare'), txt.compareTitle),
        h(
          'label',
          { style: 'display:flex;align-items:center;gap:8px;font-size:14px;color:var(--text-muted)' },
          txt.compareBase,
          h('select', { style: 'min-height:28px;font-size:14px', onChange: (e) => uiHooks.onCompareBaseChange(e.target.value) }, [
            state.mode === 'browser' && state.compareBase === '__auto__' ? h('option', { value: '__auto__', selected: true }, '—') : null,
            ...compareOptions.map(([val, lbl]) => h('option', { value: val, selected: state.compareBase === val }, lbl)),
          ]),
        ),
      ),
      hasDelta
        ? h(
            'div',
            { class: 'compare-deltas' },
            h('span', { class: 'mono badge badge-muted' }, `+${formatDuration(d.playtimeDeltaSec)}`),
            d.newBosses?.length ? h('span', { class: 'badge badge-jade' }, `+${d.newBosses.length} ${d.newBosses.length === 1 ? txt.sessionNewBossesOne : txt.sessionNewBosses}`) : null,
            d.newEquipment?.length ? h('span', { class: 'badge badge-gold' }, `+${d.newEquipment.length} ${d.newEquipment.length === 1 ? txt.sessionNewGearOne : txt.sessionNewGear}`) : null,
            d.newQuestsCompleted?.length ? h('span', { class: 'badge badge-muted' }, `+${d.newQuestsCompleted.length} ${d.newQuestsCompleted.length === 1 ? txt.sessionNewQuestsOne : txt.sessionNewQuests}`) : null,
            d.newFlowers?.length ? h('span', { class: 'badge badge-gold' }, `+${d.newFlowers.length} ${d.newFlowers.length === 1 ? txt.sessionNewFlowersOne : txt.sessionNewFlowers}`) : null,
            d.newBooks?.length ? h('span', { class: 'badge badge-muted' }, `+${d.newBooks.length} ${d.newBooks.length === 1 ? txt.sessionNewBooksOne : txt.sessionNewBooks}`) : null,
            d.newBellsCount ? h('span', { class: 'badge badge-muted' }, `+${d.newBellsCount} ${d.newBellsCount === 1 ? txt.sessionBell : txt.bellsShort}`) : null,
          )
        : h('span', { class: 'entity-sub' }, txt.compareNoChanges),
      hasDelta
        ? h(
            'details',
            { style: 'font-size:14px;color:var(--text-muted)' },
            h('summary', { style: 'cursor:pointer;font-weight:600' }, txt.compareDetails),
            h(
              'ul',
              { style: 'margin:6px 0 0;padding-left:18px' },
              ...(d.newBosses || []).map((x) => h('li', {}, `${t().tabs.bosses}: ${x.name}`)),
              ...(d.newEquipment || []).map((x) => h('li', {}, `${t().tabs.arsenal}: ${x.name}`)),
              ...(d.newQuestsCompleted || []).map((x) => h('li', {}, `${t().tabs.quests}: ${x.displayName}`)),
              ...(d.newFlowers || []).map((x) => h('li', {}, `${t().codex.flowers}: ${x.name}`)),
              ...(d.newBooks || []).map((x) => h('li', {}, `${t().codex.books}: ${x.name}`)),
            ),
          )
        : null,
    );
  }

  // Combat highlights
  const highlightsSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.highlightsTitle)),
    h(
      'div',
      { class: 'stat-strip' },
      h('div', { class: 'stat-cell' }, h('span', { class: 'stat-label' }, txt.nemesis), h('div', { class: 'stat-val is-accent' }, s.nemesis ? s.nemesis.name : '—'), h('div', { class: 'stat-sub num' }, s.nemesis ? `${s.nemesis.deaths} ${t().bosses.deaths.toLowerCase()} · ${s.nemesis.mapName}` : '—')),
      h('div', { class: 'stat-cell' }, h('span', { class: 'stat-label' }, txt.fastestKill), h('div', { class: 'stat-val is-jade num' }, s.fastestKill ? formatMs(s.fastestKill.bestTimeMs) : '—'), h('div', { class: 'stat-sub' }, s.fastestKill ? s.fastestKill.name : '—')),
      h('div', { class: 'stat-cell' }, h('span', { class: 'stat-label' }, svgIcon('ico-crown'), t().bosses.firstTryStat), h('div', { class: 'stat-val is-gold num' }, `${s.firstTryCount} / ${slot.bosses.defeatedCount}`)),
      h('div', { class: 'stat-cell' }, h('span', { class: 'stat-label' }, t().failedAttempts), h('div', { class: 'stat-val num' }, String(s.bossDeaths))),
    ),
  );

  // Campaign Regions
  const regionCards = slot.regionProgress.map((r) => {
    const visible = isRegionVisible(r);
    const bossPct = pct(r.bosses.done, r.bosses.total);
    return h(
      'button',
      {
        type: 'button',
        disabled: !visible, class: `region-card ${!r.visited ? 'is-locked' : ''}`,
        onClick: () => { if (visible) { uiHooks.openCategory('codex', { codexRegion: r.id }); } },
      },
      h('div', { class: 'region-top' }, h('span', { class: 'mono' }, `#${String(r.order).padStart(2, '0')}`), h('span', { class: 'num' }, visible ? `${r.bosses.done}/${r.bosses.total} ${txt.bossesShort}` : txt.unvisited)),
      h('div', { class: `region-name ${!visible ? 'masked-label' : ''}` }, visible ? r.name : txt.hiddenRegionName),
      h('div', { class: 'meter' }, h('div', { class: `meter-fill ${bossPct === 100 ? 'jade' : ''}`, style: `width:${visible ? bossPct : 0}%` })),
      visible
        ? h('div', { class: 'region-foot num' }, h('span', {}, `${txt.bells} · ${r.bellsCount}`), r.flowers.total ? h('span', {}, `${txt.flowersShort} · ${r.flowers.done}/${r.flowers.total}`) : null, h('span', {}, `${txt.fogShort} · ${r.fogZones}`))
        : null,
    );
  });

  const journeySection = h('section', { class: 'ed-section' }, h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-compass-pin'), txt.journeyTitle), h('span', { class: 'badge badge-muted num' }, `${s.visitedRegionCount} / ${s.totalRegionCount}`)), h('div', { class: 'region-grid' }, regionCards));

  // Cleanup checklist
  const cleanupSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.cleanupTitle)),
    slot.cleanupChecklist.length
      ? h(
          'div',
          { class: 'cleanup-grid' },
          slot.cleanupChecklist.map((c) =>
            h(
              'div',
              { class: 'cleanup-card' },
              h('strong', { style: 'font-size:14px' }, `#${String(c.order).padStart(2, '0')} · ${c.regionName}`),
              h(
                'div',
                { class: 'cleanup-tags' },
                c.missingBosses > 0 ? h('button', { type: 'button', class: 'cleanup-btn badge-crimson num', onClick: () => { uiHooks.openCategory('bosses', { bossesStatus: 'pending', bossesRegion: c.regionId }); } }, `${c.missingBosses} ${txt.bossesShort} →`) : null,
                c.missingFlowers > 0 ? h('button', { type: 'button', class: 'cleanup-btn badge-gold num', onClick: () => { uiHooks.openCategory('codex', { codexKind: 'flowers', codexStatus: 'missing', codexRegion: c.regionId }); } }, `${c.missingFlowers} ${txt.flowersShort} →`) : null,
                c.missingBooks > 0 ? h('button', { type: 'button', class: 'cleanup-btn badge-muted num', onClick: () => { uiHooks.openCategory('codex', { codexKind: 'books', codexStatus: 'missing', codexRegion: c.regionId }); } }, `${c.missingBooks} ${txt.booksShort} →`) : null,
              ),
            ),
          ),
        )
      : h('div', { class: 'empty-state' }, txt.cleanupAllClear),
  );

  // Category grid
  const catIconMap = { bosses: 'ico-bosses', 'main-weapons': 'ico-sword', 'phantom-edges': 'ico-spear', accessories: 'ico-ring', 'codex-enemies': 'ico-codex', books: 'ico-codex', flowers: 'ico-flower', quests: 'ico-quests' };
  const categories = h('section', { class: 'ed-section', id: 'category-progress' },
    h('div', { class: 'ed-head' },
      h('h2', { class: 'ed-title' }, txt.categoriesTitle),
      h('details', { class: 'progress-help' },
        h('summary', {}, t().howCalculated), h('p', {}, t().progressNote)),
    ),
    h('div', { class: 'progress-list' }, s.progressBars.map(p => {
      const percent = pct(p.current, p.total);
      return h('button', {
        type: 'button', class: 'progress-link',
        onClick: () => {
          const options = {};
          if (p.tab === 'arsenal') options.arsenalCat = {
            'main-weapons': 'main-weapon', 'phantom-edges': 'phantom-weapon', accessories: 'accessory',
          }[p.id];
          if (p.tab === 'codex') options.codexKind = p.id === 'codex-enemies' ? 'enemies' : p.id;
          uiHooks.openCategory(p.tab, options);
        },
      },
        h('span', { class: 'progress-name' }, svgIcon(catIconMap[p.id]), p.label),
        h('span', { class: 'num' }, p.current + ' / ' + p.total),
        h('span', { class: 'meter' }, h('span', { class: 'meter-fill', style: 'width:' + percent + '%' })),
        h('strong', { class: 'num' }, p.total ? percent + '%' : '—'),
      );
    })),
  );
  const growth = slot.growth;
  let growthStrip = null;
  if (growth) {
    const bs = growth.resources.blackstone;
    const am = growth.resources.amber;
    const bn = growth.resources.banyan;
    const fl = growth.resources.flowers;
    const openableCount = slot.worldLocks?.canOpenNowCount || 0;
    const awayText = (n) => (n === 1 ? txt.shardsAwayOne : txt.shardsAwayMany.replace('{n}', String(n)));
    growthStrip = h(
      'section',
      { class: 'growth-shortcut-strip' },
      h(
        'div',
        { class: 'growth-shortcut-badges' },
        h('strong', { style: 'font-size:14px' }, txt.growthTitle),
        bs.shardsToNext > 0 && bs.shardsToNext <= 2
          ? h('span', { class: 'badge badge-gold num' }, `${t().skills.blackstoneTitle}: ${awayText(bs.shardsToNext)}`)
          : null,
        am.shardsToNext > 0 && am.shardsToNext <= 2
          ? h('span', { class: 'badge badge-gold num' }, `${t().skills.amberTitle}: ${awayText(am.shardsToNext)}`)
          : null,
        h('span', { class: 'badge badge-muted num' }, `${txt.banyanHeartsShort}: ${bn.heartsCollected}/${bn.heartsTotal}`),
        fl.easyCountVisited > 0
          ? h('span', { class: 'badge flower-badge-blue num' }, `${txt.easyFlowersLabel}: ${fl.easyCountVisited}`)
          : null,
        openableCount > 0
          ? h('span', { class: 'badge badge-jade num' }, `${txt.openableLocksLabel}: ${openableCount}`)
          : null,
      ),
      h(
        'div',
        { class: 'growth-shortcut-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => uiHooks.activateTab('skills', true) }, txt.openSkills),
        slot.worldMap ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => uiHooks.activateTab('map', true) }, txt.openMap) : null,
      ),
    );
  }
  clearAndAppend(els.summary, hero, regretStrip, growthStrip, categories, highlightsSection, loadoutSection, compareSection, cleanupSection, journeySection);
}

// --- Skills & Growth Tab ---
