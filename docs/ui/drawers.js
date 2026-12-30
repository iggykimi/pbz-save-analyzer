import { PBZS_BUILD_KEY_HEX, validateKeyHex } from '../lib/pbzs-browser.js';
import { STORAGE_KEY, STORAGE_SPOILER, els, isEntityVisible, state, t, uiHooks } from './state.js';
import { bannerImg, clearAndAppend, copyText, enableDialogLightDismissFallback, fillRoundRect, formatDuration, formatMs, h, pct, searchText, svgIcon } from './dom.js';

export function formatQuestBranchStatus(branchType) {
  const txt = t().quests;
  if (branchType === 'BranchCompleted') return { cls: 'ok', label: txt.branchOk };
  if (branchType === 'BranchActivating') return { cls: 'active', label: txt.branchActive };
  if (branchType === 'BranchLocked') return { cls: 'locked', label: txt.branchLocked };
  if (branchType === 'None') return { cls: '', label: txt.branchNone };
  return { cls: '', label: branchType };
}

// Detail drawer (stat strip, dl specs, wrapping Copy ID)
export function openDetailDrawer({ kicker, title, summaryStats = [], specs = [], internalId = null, wikiQuery, extraSection = null }) {
  const dTxt = t().drawer;
  els.detailKicker.textContent = kicker;
  els.detailTitle.textContent = title;

  const summaryEl = summaryStats.length
    ? h(
        'div',
        { class: 'stat-strip' },
        summaryStats.map(([k, v, cls]) =>
          h('div', { class: 'stat-cell' }, h('span', { class: 'stat-label' }, k), h('span', { class: `stat-val num ${cls || ''}` }, v)),
        ),
      )
    : null;

  const specListEl = specs.length
    ? h(
        'dl',
        { class: 'spec-list' },
        specs.map(([k, v]) =>
          h('div', { class: 'spec-row' }, h('dt', { class: 'spec-key' }, k), h('dd', { class: 'spec-val' }, v)),
        ),
      )
    : null;

  const idBoxEl = internalId
    ? h(
        'div',
        { class: 'id-copy-box' },
        h(
          'div',
          { class: 'id-copy-head' },
          h('span', { class: 'spec-key' }, dTxt.idLabel),
          h('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            onClick: async (e) => {
              await copyText(e.currentTarget, internalId);
            },
          }, svgIcon('ico-copy'), dTxt.copyId),
        ),
        h('code', { class: 'id-code mono' }, internalId),
      )
    : null;

  const wikiUrl = `https://phantombladezero.wiki.fextralife.com/Search?q=${encodeURIComponent(wikiQuery)}`;
  const mapUrl = `https://mapgenie.io/phantom-blade-zero/maps/world?search=${encodeURIComponent(wikiQuery)}`;
  const extRow = h(
    'div',
    { style: 'display:flex;flex-wrap:wrap;gap:8px;padding-top:8px;border-top:1px solid var(--border)' },
    h('a', { href: wikiUrl, target: '_blank', rel: 'noopener noreferrer', class: 'btn btn-ghost' }, svgIcon('ico-external'), dTxt.wikiBtn),
    h('a', { href: mapUrl, target: '_blank', rel: 'noopener noreferrer', class: 'btn btn-ghost' }, svgIcon('ico-external'), dTxt.mapBtn),
  );

  clearAndAppend(els.detailBody, summaryEl, specListEl, extraSection, extRow, idBoxEl && h('details', {}, h('summary', {}, t().details), idBoxEl));
  els.detailDialog.showModal();
}

export function openBossDetail(b) {
  const txt = t().bosses;
  const statusText = b.firstTry ? `${txt.defeated} (${txt.firstTry})` : (b.defeated ? txt.defeated : (b.attempted ? txt.attempted : txt.pending));
  const summaryStats = [
    [t().attempts, String(b.totalAttempts)],
    [txt.kills, String(b.totalKills), b.defeated ? 'is-jade' : ''],
    [txt.deaths, String(b.totalDeaths), b.totalDeaths > 0 ? 'is-accent' : ''],
    [txt.bestTime, formatMs(b.bestTimeMs), 'is-gold'],
  ];
  const specs = [
    [txt.region, b.mapName],
    [txt.status, b.isCodexBoss ? statusText : `${statusText} · ${txt.extraEncounterBadge}`],
  ];
  for (const rec of b.records) {
    specs.push([rec.difficultyLabel, `${t().attempts}: ${rec.attemptCount} · ${txt.kills}: ${rec.killCount} · ${txt.bestTime}: ${formatMs(rec.bestTimeMs)}`]);
  }
  openDetailDrawer({ kicker: txt.bannerTitle, title: b.name, summaryStats, specs, internalId: b.bossId, wikiQuery: b.name });
}

export function openEquipmentDetail(item, catLabel) {
  const txt = t().arsenal;
  openDetailDrawer({
    kicker: catLabel,
    title: item.name,
    wikiQuery: item.name,
    internalId: item.id,
    summaryStats: [
      [txt.level, `${item.owned ? item.level : 0} / ${item.maxLevel}`, item.owned && item.level === item.maxLevel ? 'is-gold' : ''],
      [txt.soulTemper, item.snapSoul ? '✓' : '—', item.snapSoul ? 'is-gold' : ''],
      [txt.equippedBadge, item.isActiveMain ? txt.activeBadge : (item.equipped ? '✓' : '—'), item.equipped ? 'is-jade' : ''],
    ],
    specs: [
      [txt.cycle, item.acquiredCycle !== null ? `${txt.cycle} ${item.acquiredCycle + 1}` : '—'],
      [t().drawer.acquiredLabel, item.acquiredAt ? formatSaveDate(item.acquiredAt) : '—'],
    ],
  });
}

export function openQuestDetail(q) {
  const txt = t().quests;
  const branchSection = h(
    'div',
    { style: 'display:flex;flex-direction:column;gap:8px' },
    h(
      'details',
      { class: 'checklist-list' },
      h('summary', {}, t().drawer.branchesList),
      q.branches.length
        ? q.branches.map((b) => {
            const st = formatQuestBranchStatus(b.branchType);
            const badgeCls = st.cls === 'ok' ? 'badge-jade' : (st.cls === 'active' ? 'badge-gold' : (st.cls === 'locked' ? 'badge-crimson' : 'badge-muted'));
            return h(
              'div',
              { class: 'checklist-row' },
              h('span', {}, `${txt.branchPrefix} ${b.branchId}`),
              h('div', { style: 'display:flex;align-items:center;gap:8px;flex:none' }, h('span', { class: 'mono', style: 'font-size:14px;color:var(--text-dim)' }, b.dirtyTime ? formatSaveDate(b.dirtyTime) : '—'), h('span', { class: `badge ${badgeCls}` }, st.label)),
            );
          })
        : h('span', { class: 'entity-sub' }, txt.noBranches),
    ),
    q.salvageInfo?.lastSalvageSlot
      ? h(
          'div',
          { class: 'action-strip' },
          h('strong', {}, `${t().summary.salvageInSlot}: ${slotLabel(q.salvageInfo.lastSalvageSlot.slotName)}`),
          h('span', { class: 'entity-sub' }, formatSaveDate(q.salvageInfo.lastSalvageSlot.dateTime)),
          h('button', { type: 'button', class: 'btn btn-crimson btn-sm', onClick: () => { els.detailDialog.close(); switchToSlot(q.salvageInfo.lastSalvageSlot.slotName); } }, t().summary.jumpToSlot),
        )
      : null,
  );

  openDetailDrawer({
    kicker: q.typeLabel,
    title: q.displayName,
    wikiQuery: q.displayName,
    internalId: q.shortName,
    specs: [
      [t().bosses.status, q.isFailed ? txt.failedBadge : (q.hasLockedBranch ? txt.lockedBadge : (q.completion === 'QC_Started' ? txt.activeBadge : txt.okBadge))],
    ],
    extraSection: branchSection,
  });
}

export function openCodexDetail(entry, kind) {
  const txt = t().codex;
  let extraSection = null;
  const children = kind === 'flowers' ? entry.childPetals : (kind === 'books' ? entry.childPages : null);
  const flowerMeta = kind === 'flowers' && state.analysis?.slot?.growth?.flowerDetails
    ? state.analysis.slot.growth.flowerDetails.find((fd) => fd.id === entry.id)
    : null;
  const blocks = [];
  if (flowerMeta?.hint) {
    blocks.push(h('div', { class: 'action-strip is-clean' }, h('strong', { style: 'font-size:13.5px' }, txt.hintLabel), h('span', { style: 'font-size:13.5px;color:var(--text-muted)' }, flowerMeta.hint)));
  }
  if (children && children.length > 0) {
    blocks.push(
      h(
        'div',
        { style: 'display:flex;flex-direction:column;gap:8px' },
        h('strong', { style: 'font-size:14px' }, kind === 'flowers' ? t().drawer.petalsList : t().drawer.pagesList),
        h(
          'div',
          { class: 'checklist-list' },
          children.map((c) => {
            const vis = isEntityVisible(c, `codex:${kind === 'flowers' ? 'petals' : 'pages'}:${c.id}`);
            return h(
              'div',
              { class: 'checklist-row' },
              h('span', { class: !vis ? 'masked-label' : '' }, vis ? c.name : txt.hiddenEntry),
              c.owned ? h('span', { class: 'badge badge-jade' }, '✓') : h('span', { class: 'badge badge-muted' }, '—'),
            );
          }),
        ),
      ),
    );
  }
  if (flowerMeta?.worldRegionId && state.analysis?.slot?.worldMap) {
    blocks.push(
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', style: 'align-self:flex-start', onClick: () => { els.detailDialog.close(); uiHooks.focusMapPin(flowerMeta.worldRegionId, flowerMeta.mapPinId); } }, t().skills.showOnMap),
    );
  }
  if (blocks.length) extraSection = h('div', { style: 'display:flex;flex-direction:column;gap:12px' }, blocks);

  const specs = [
    [t().drawer.regionLabel, entry.region],
    [t().bosses.status, entry.owned ? txt.owned : txt.missing],
  ];
  if (flowerMeta) {
    specs.push([t().skills.maxHpBonus, `+${flowerMeta.hpBonusPct}%`]);
    specs.push([txt.flowers, flowerMeta.isWhiteFlower ? txt.whiteBadge : txt.blueBadge]);
  }

  openDetailDrawer({
    kicker: entry.extra,
    title: entry.name,
    wikiQuery: entry.name,
    internalId: entry.id,
    specs,
    extraSection,
  });
}

export function openAchievementDetail(ach) {
  const txt = t().achievements;
  const progressStr = ach.target ? `${ach.count} / ${ach.target}` : (ach.unlocked ? '✓' : '0 / 1');
  const specs = [
    [txt.progressLabel, progressStr],
    [t().inventory.category, ach.categoryLabel],
    [t().bosses.status, ach.unlocked ? txt.unlockedBadge : txt.lockedBadge],
  ];

  const blocks = [];
  if (ach.blockedByQuests?.length) {
    for (const blk of ach.blockedByQuests) {
      blocks.push(
        h(
          'div',
          { class: 'action-strip' },
          h('strong', {}, `${txt.blockedAlert}: ${blk.displayName}`),
          blk.salvageSlot
            ? h('button', { type: 'button', class: 'btn btn-crimson btn-sm', onClick: () => { els.detailDialog.close(); switchToSlot(blk.salvageSlot.slotName); } }, `${t().summary.salvageInSlot}: ${slotLabel(blk.salvageSlot.slotName)}`)
            : null,
        ),
      );
    }
  }
  if (ach.elements?.length) {
    blocks.push(
      h(
        'div',
        { style: 'display:flex;flex-direction:column;gap:8px' },
        h('strong', { style: 'font-size:14px' }, `${txt.elementsList} (${ach.elements.length})`),
        h('div', { class: 'ach-chip-list' }, ach.elements.map((el) => h('span', { class: 'ach-chip' }, el.name))),
      ),
    );
  }

  openDetailDrawer({
    kicker: `${ach.categoryLabel}${ach.missable ? ` · ${txt.missableBadge}` : ''}`,
    title: ach.name,
    wikiQuery: ach.name,
    internalId: ach.id,
    specs: [[t().bosses.status, ach.desc], ...specs],
    extraSection: blocks.length ? h('div', { style: 'display:flex;flex-direction:column;gap:12px' }, blocks) : null,
  });
}

// Settings Dialog
export function openSettingsDialog() {
  const sTxt = t().settingsModal;
  const input = h('input', { type: 'text', value: state.customKeyHex, placeholder: sTxt.aesPlaceholder, class: 'mono', style: 'width:100%' });
  const msgEl = h('div', { class: 'entity-sub' });

  const body = h(
    'div',
    { style: 'display:flex;flex-direction:column;gap:14px' },
    h(
      'details',
      {},
      h('summary', {}, t().advanced),
      h('strong', {}, sTxt.aesTitle),
      h('p', { style: 'margin:0;color:var(--text-muted);font-size:14px' }, sTxt.aesDesc),
      input,
      h(
        'div',
        { style: 'display:flex;flex-wrap:wrap;gap:8px;margin-top:4px' },
        h('button', { type: 'button', class: 'btn btn-crimson', onClick: () => {
          const raw = input.value.trim();
          if (!raw) { state.customKeyHex = ''; localStorage.removeItem(STORAGE_KEY); msgEl.textContent = sTxt.keySaved; return; }
          const valid = validateKeyHex(raw);
          if (!valid) { msgEl.textContent = sTxt.keyInvalid; return; }
          state.customKeyHex = valid; localStorage.setItem(STORAGE_KEY, valid); msgEl.textContent = sTxt.keySaved;
        } }, sTxt.saveKeyBtn),
        h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => { input.value = ''; state.customKeyHex = ''; localStorage.removeItem(STORAGE_KEY); msgEl.textContent = sTxt.keySaved; } }, sTxt.resetKeyBtn),
      ),
      msgEl,
    ),
    h(
      'div',
      { style: 'display:flex;flex-wrap:wrap;gap:8px;padding-top:12px;border-top:1px solid var(--border)' },
      h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => { state.revealedKeys.clear(); uiHooks.renderAll(); els.settingsDialog.close(); } }, sTxt.spoilersResetBtn),
      state.analysis?.slot
        ? h('button', { type: 'button', class: 'btn btn-ghost', onClick: async (e) => {
            const s = state.analysis.slot.summary;
            const lines = [`# Phantom Blade Zero — ${s.slotName}`, `- ${t().summary.completionTitle}: **${s.overallCompletionPct}%**`, `- ${t().summary.playtime}: ${formatDuration(s.gameTimeSeconds)}`, `- ${t().summary.deaths}: ${s.diedTimes}`, ...s.progressBars.map((p) => `- ${p.label}: ${p.current} / ${p.total}`)];
            await copyText(e.currentTarget, lines.join('\n'));
          } }, sTxt.exportMdBtn)
        : null,
    ),
  );

  clearAndAppend(els.settingsBody, body);
  els.settingsDialog.showModal();
}

// Ctrl+K Quick Search with Keyboard Navigation
export function openQuickSearch() {
  if (!state.analysis?.slot) return;
  els.globalSearchInput.value = '';
  renderQuickSearchResults('');
  els.searchDialog.showModal();
  els.globalSearchInput.focus();
}

export function renderQuickSearchResults(query) {
  const q = searchText(query);
  state.searchHits = [];
  state.searchSelectedIdx = 0;

  if (!q) {
    clearAndAppend(els.globalSearchResults, h('div', { class: 'empty-state' }, t().searchModal.empty));
    return;
  }

  const { slot, global } = state.analysis;
  const hits = [];

  for (const b of slot.bosses.rows) {
    if (!isEntityVisible(b, `boss:${b.bossId}`)) continue;
    if (searchText(`${b.name} ${b.mapName}`).includes(q)) {
      hits.push({ label: b.name, meta: `${t().tabs.bosses} · ${b.mapName}`, onPick: () => { els.searchDialog.close(); openBossDetail(b); } });
    }
  }
  for (const catKey of ['main-weapon', 'phantom-weapon', 'accessory']) {
    const cat = slot.equipment[catKey];
    for (const item of cat.items) {
      if (!isEntityVisible(item, `eq:${item.id}`)) continue;
      if (searchText(`${item.name} ${item.id}`).includes(q)) {
        hits.push({ label: item.name, meta: `${cat.label} · ${item.owned ? t().arsenal.owned : t().arsenal.missing}`, onPick: () => { els.searchDialog.close(); openEquipmentDetail(item, cat.label); } });
      }
    }
  }
  for (const quest of slot.quests.quests) {
    if (searchText(`${quest.displayName} ${quest.typeLabel}`).includes(q)) {
      hits.push({ label: quest.displayName, meta: `${t().tabs.quests} · ${quest.typeLabel}`, onPick: () => { els.searchDialog.close(); openQuestDetail(quest); } });
    }
  }
  for (const fl of slot.literature.flowers.items) {
    if (!isEntityVisible(fl, `codex:flowers:${fl.id}`)) continue;
    if (searchText(`${fl.name} ${fl.mapName}`).includes(q)) {
      hits.push({ label: fl.name, meta: `${t().codex.flowers} · ${fl.mapName}`, onPick: () => { els.searchDialog.close(); openCodexDetail({ ...fl, extra: t().codex.flowers, region: fl.mapName }, 'flowers'); } });
    }
  }
  for (const bk of slot.literature.books.items) {
    if (!isEntityVisible(bk, `codex:books:${bk.id}`)) continue;
    if (searchText(`${bk.name} ${bk.mapName}`).includes(q)) {
      hits.push({ label: bk.name, meta: `${t().codex.books} · ${bk.mapName}`, onPick: () => { els.searchDialog.close(); openCodexDetail({ ...bk, extra: t().codex.books, region: bk.mapName }, 'books'); } });
    }
  }
  for (const e of global.codex.enemies) {
    if (e.isBoss || !isEntityVisible(e, `codex:enemies:${e.id}`)) continue;
    if (searchText(`${e.name} ${e.mapName}`).includes(q)) {
      hits.push({ label: e.name, meta: `${t().codex.enemies} · ${e.mapName}`, onPick: () => { els.searchDialog.close(); openCodexDetail({ ...e, extra: e.enemyTypeLabel, region: e.mapName }, 'enemies'); } });
    }
  }
  for (const a of global.achievements.items || []) {
    const achVis = state.spoilerMode === 'all' || a.unlocked || !a.hidden || state.revealedKeys.has(`ach:${a.id}`);
    if (!achVis) continue;
    if (searchText(`${a.name} ${a.desc} ${a.id}`).includes(q)) {
      hits.push({ label: a.name, meta: `${t().tabs.achievements} · ${a.unlocked ? t().achievements.unlockedBadge : t().achievements.lockedBadge}`, onPick: () => { els.searchDialog.close(); openAchievementDetail(a); } });
    }
  }
  if (slot.growth?.rows) {
    for (const nodes of Object.values(slot.growth.rows)) {
      for (const n of nodes) {
        if (searchText(`${n.name} ${n.desc} ${n.id}`).includes(q)) {
          hits.push({ label: n.name, meta: `${t().tabs.skills} · ${n.unlocked ? t().skills.nodeUnlocked : t().skills.nodeLocked}`, onPick: () => { els.searchDialog.close(); openSkillNodeDetail(n); } });
        }
      }
    }
    for (const tr of slot.growth.resources?.banyan?.trees || []) {
      if (searchText(`${tr.name} ${tr.mapName} ${tr.bell}`).includes(q)) {
        hits.push({ label: tr.name, meta: `${t().skills.banyanTreesHead} · ${tr.done ? t().skills.doneBadge : t().skills.pendingBadge}`, onPick: () => { els.searchDialog.close(); uiHooks.focusMapPin(tr.worldRegionId, tr.pinId); } });
      }
    }
  }

  state.searchHits = hits.slice(0, 20);
  if (state.searchHits.length === 0) {
    clearAndAppend(els.globalSearchResults, h('div', { class: 'empty-state' }, t().noMatches));
    return;
  }

  drawSearchHitRows();
}

export function drawSearchHitRows() {
  clearAndAppend(
    els.globalSearchResults,
    state.searchHits.map((hit, i) =>
      h('button', { type: 'button', class: `search-hit ${i === state.searchSelectedIdx ? 'is-selected' : ''}`, onClick: hit.onPick }, h('span', { style: 'font-weight:600' }, hit.label), h('span', { class: 'entity-sub' }, hit.meta)),
    ),
  );
}

// Share card preview modal + PNG copy/download
export async function openShareCardModal() {
  if (!state.analysis?.slot) return;
  const s = state.analysis.slot.summary;
  const b = state.analysis.slot.bosses;
  const txt = t();
  const ach = state.analysis.global?.achievements || {};

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  canvas.className = 'share-preview-canvas';
  const ctx = canvas.getContext('2d');

  const loadImg = (src) => new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src; });
  if (document.fonts?.ready) { try { await document.fonts.ready; } catch { /* ignore */ } }
  const [bgImg, emblemImg] = await Promise.all([loadImg('./assets/share-bg.webp'), loadImg('./assets/apple-touch-icon.png')]);

  ctx.fillStyle = '#0b0a0a';
  ctx.fillRect(0, 0, 1200, 630);
  if (bgImg) ctx.drawImage(bgImg, 0, 0, 1200, 630);

  let grad = ctx.createLinearGradient(0, 0, 1200, 0);
  grad.addColorStop(0, 'rgba(11,10,10,0.97)');
  grad.addColorStop(0.42, 'rgba(11,10,10,0.9)');
  grad.addColorStop(0.7, 'rgba(11,10,10,0.62)');
  grad.addColorStop(1, 'rgba(11,10,10,0.24)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1200, 630);
  grad = ctx.createLinearGradient(0, 400, 0, 630);
  grad.addColorStop(0, 'rgba(11,10,10,0)');
  grad.addColorStop(1, 'rgba(11,10,10,0.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 400, 1200, 230);

  ctx.strokeStyle = 'rgba(239,233,223,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 1152, 582);

  const font = '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const cream = '#efe9df';
  const muted = '#beb6a8';
  const accent = '#c23024';

  if (emblemImg) {
    ctx.save();
    fillRoundRect(ctx, 54, 48, 44, 44, 10);
    ctx.clip();
    ctx.drawImage(emblemImg, 54, 48, 44, 44);
    ctx.restore();
    ctx.strokeStyle = 'rgba(239,233,223,0.22)';
    ctx.lineWidth = 1.5;
    fillRoundRect(ctx, 54, 48, 44, 44, 10);
    ctx.stroke();
  }
  ctx.fillStyle = muted;
  ctx.font = `700 15px ${font}`;
  ctx.fillText(`PHANTOM BLADE ZERO · ${txt.appSubtitle.toUpperCase()}`, 112, 76, 860);

  // Headline stat only (no region or boss names, so the card is spoiler-safe)
  const pct = Math.max(0, Math.min(100, Number(s.overallCompletionPct) || 0));
  ctx.fillStyle = '#d3ccbf';
  ctx.font = `600 14px ${font}`;
  ctx.fillText(txt.summary.completionTitle.toUpperCase(), 56, 178);
  ctx.fillStyle = cream;
  ctx.font = `800 104px ${font}`;
  ctx.fillText(`${pct}%`, 50, 288);

  const barX = 56;
  const barY = 318;
  const barW = 520;
  const barH = 10;
  ctx.fillStyle = 'rgba(239,233,223,0.14)';
  fillRoundRect(ctx, barX, barY, barW, barH, 5);
  ctx.fill();
  if (pct > 0) {
    ctx.fillStyle = accent;
    fillRoundRect(ctx, barX, barY, Math.max(barH, (barW * pct) / 100), barH, 5);
    ctx.fill();
  }

  const stats = [
    [txt.summary.playtime, formatDuration(s.gameTimeSeconds)],
    [txt.bosses.defeated, `${b.codexDefeatedCount ?? b.defeatedCount} / ${b.totalCatalogBosses}`],
    [txt.achievements.unlockedStat, `${ach.unlockedCount ?? 0} / ${ach.total || 66}`],
    [txt.summary.deaths, String(s.diedTimes)],
  ];
  stats.forEach(([lbl, val], i) => {
    const x = 56 + i * 170;
    ctx.fillStyle = muted;
    ctx.font = `600 12px ${font}`;
    ctx.fillText(lbl.toUpperCase(), x, 388, 155);
    ctx.fillStyle = cream;
    ctx.font = `700 21px ${font}`;
    ctx.fillText(val, x, 420, 155);
  });

  ctx.fillStyle = cream;
  ctx.font = `700 16px ${font}`;
  ctx.fillText('iggykimi.github.io/pbz-save-analyzer', 56, 590);
  ctx.textAlign = 'right';
  ctx.fillStyle = muted;
  ctx.font = `500 11px ${font}`;
  ctx.fillText('© PARAWULIN PRODUCTION LIMITED / S-GAME', 1146, 590);
  ctx.textAlign = 'left';

  const actions = h(
    'div',
    { style: 'display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end' },
    h('button', { type: 'button', class: 'btn btn-ghost', onClick: async (e) => {
      const button = e.currentTarget;
      try {
        const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        button.textContent = `${txt.shareModal.copiedImg} ✓`;
      } catch {
        button.textContent = txt.copyFailed;
      }
    } }, txt.shareModal.copyImg),
    h('button', { type: 'button', class: 'btn btn-crimson', onClick: () => {
      const link = document.createElement('a');
      link.download = `pbz-progress-${s.slotName}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } }, txt.shareModal.downloadPng),
  );

  clearAndAppend(els.shareBody, canvas, actions);
  els.shareDialog.showModal();
}


export function openSkillNodeDetail(node) {
  const txt = t().skills;
  const currencyLabel = {
    free: txt.nodeFree,
    blackstone: txt.blackstoneTitle,
    amber: txt.amberTitle,
    flower: txt.flowersTitle,
    banyan: txt.banyanTitle,
  }[node.currency] || node.currency;

  const statusText = node.unlocked
    ? (node.repeatable ? `${txt.nodeUnlocked} (${t().levelShort} ${node.level})` : txt.nodeUnlocked)
    : (node.isNext ? txt.nodeNext : txt.nodeLocked);

  openDetailDrawer({
    kicker: `${txt.treeTitle} · ${currencyLabel}`,
    title: node.name,
    wikiQuery: node.name,
    internalId: node.id,
    summaryStats: [
      [t().bosses.status, statusText, node.unlocked ? 'is-jade' : (node.isNext ? 'is-gold' : '')],
      [t().arsenal.level, String(node.level), node.unlocked ? 'is-jade' : ''],
    ],
    specs: [
      [t().drawer.regionLabel, currencyLabel],
      [txt.nodeRepeatable, node.repeatable ? '✓' : '—'],
      [t().bosses.status, node.desc],
    ],
  });
}

