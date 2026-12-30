import { PBZS_BUILD_KEY_HEX, parseSaveArrayBuffer } from './lib/pbzs-browser.js';
import { analyzeParsedSave, diffAnalyses } from './lib/analyzer.js';
import { STORAGE_LANG, STORAGE_SPOILER, els, showError, state, t, uiHooks } from './ui/state.js';
import { clearAndAppend, copyText, h, slotLabel } from './ui/dom.js';
import {
  drawSearchHitRows,
  openAchievementDetail,
  openBossDetail,
  openCodexDetail,
  openDetailDrawer,
  openEquipmentDetail,
  openQuestDetail,
  openQuickSearch,
  openSettingsDialog,
  openShareCardModal,
  openSkillNodeDetail,
  renderQuickSearchResults,
} from './ui/drawers.js';
import { renderSummary } from './ui/render-summary.js';
import { renderSkills } from './ui/render-skills.js';
import { focusMapPin, renderMap } from './ui/render-map.js';
import { renderBosses } from './ui/render-bosses.js';
import { renderArsenal } from './ui/render-arsenal.js';
import { renderQuests } from './ui/render-quests.js';
import { renderCodex } from './ui/render-codex.js';
import { renderInventory } from './ui/render-inventory.js';
import { renderAchievements } from './ui/render-achievements.js';
import { loadRawJson } from './ui/render-raw.js';

Object.assign(uiHooks, {
  renderAll,
  activateTab,
  openCategory,
  focusMapPin,
  openDetailDrawer,
  openBossDetail,
  openEquipmentDetail,
  openQuestDetail,
  openCodexDetail,
  openAchievementDetail,
  openSkillNodeDetail,
  setLanguage,
  onCompareBaseChange,
  reanalyzeBrowserSave,
  fetchLocalAnalysis,
  loadRawJson,
  renderSkills,
  renderMap,
  renderBosses,
  renderArsenal,
  renderQuests,
  renderCodex,
  renderInventory,
  renderAchievements,
  renderSummary,
  switchToSlot,
});

function updateStaticChrome() {
  const txt = t();
  document.documentElement.lang = state.lang;
  document.title = txt.landing.pageTitle;
  document.querySelector('meta[name="description"]').content = txt.landing.description;
  const canonical = document.querySelector(`link[hreflang="${state.lang}"]`).href;
  document.querySelector('link[rel="canonical"]').href = canonical;
  const schema = document.querySelector('script[type="application/ld+json"]');
  const app = JSON.parse(schema.textContent);
  if (app.inLanguage !== state.lang) {
    Object.assign(app, { inLanguage: state.lang, name: document.title, description: txt.landing.description, url: canonical });
    schema.textContent = JSON.stringify(app);
    document.querySelector('meta[property="og:url"]').content = canonical;
    document.querySelector('meta[property="og:locale"]').content = state.lang === 'es' ? 'es_ES' : 'en_US';
    for (const tag of document.querySelectorAll('meta[property="og:title"], meta[name="twitter:title"]')) tag.content = document.title;
    for (const tag of document.querySelectorAll('meta[property="og:description"], meta[name="twitter:description"]')) tag.content = app.description;
  }
  document.getElementById('ui-subtitle').textContent = txt.appSubtitle;
  document.getElementById('privacy-text').textContent = txt.landing.privacy;
  document.getElementById('settings-btn').setAttribute('aria-label', txt.settings);
  document.querySelector('.rail-nav').setAttribute('aria-label', txt.navigation);
  document.querySelector('.tablist').setAttribute('aria-label', txt.sections);
  els.quickSearchBtn.setAttribute('aria-label', txt.quickSearch);
  els.sharePngBtn.setAttribute('aria-label', txt.sharePng);
  els.reloadBtn.title = txt.reload;
  document.getElementById('ui-readonly').textContent = txt.readOnly;
  document.getElementById('ui-spoiler-label').textContent = txt.spoilerGroupLabel;
  document.getElementById('ui-lang-label').textContent = txt.langGroupLabel;
  document.getElementById('ui-file-label').textContent = txt.fileLabel;
  document.getElementById('ui-slot-label').textContent = txt.slotLabel;
  document.getElementById('ui-reload-txt').textContent = txt.reload;
  document.getElementById('ui-load-txt').textContent = txt.loadFile;
  document.getElementById('ui-search-txt').textContent = txt.quickSearch;
  document.getElementById('ui-share-txt').textContent = txt.sharePng;
  document.getElementById('ui-drop-text').textContent = txt.dropOverlay;
  document.getElementById('detail-close-btn').textContent = txt.close;
  document.getElementById('share-close-btn').textContent = txt.close;
  document.getElementById('settings-close-btn').textContent = txt.close;
  document.getElementById('search-title').textContent = txt.searchModal.title;
  document.getElementById('share-title').textContent = txt.shareModal.title;
  document.getElementById('settings-title').textContent = txt.settingsModal.title;
  const starSpan = document.querySelector('#ui-star-link span');
  if (starSpan) starSpan.textContent = txt.starRepo;
  const kofiSpan = document.querySelector('#ui-kofi-link span');
  if (kofiSpan) kofiSpan.textContent = txt.kofiBtn;
  els.globalSearchInput.placeholder = txt.searchModal.placeholder;
  els.globalSearchInput.setAttribute('aria-label', txt.searchModal.title);

  const jump = document.getElementById('jump-section');
  jump.setAttribute('aria-label', txt.sections);
  clearAndAppend(jump, Object.entries(txt.tabs).map(([key, label]) =>
    h('option', { value: key, selected: key === state.activeTab }, label)));
  const spoilerLabels = { strict: txt.spoilerStrict, visited: txt.spoilerVisited, all: txt.spoilerAll };
  const spoilerTitles = { strict: txt.spoilerStrictTitle, visited: txt.spoilerVisitedTitle, all: txt.spoilerAllTitle };
  for (const btn of els.spoilerBtns) {
    btn.textContent = spoilerLabels[btn.dataset.spoiler];
    if (spoilerTitles[btn.dataset.spoiler]) btn.title = spoilerTitles[btn.dataset.spoiler];
    btn.setAttribute('aria-pressed', state.spoilerMode === btn.dataset.spoiler ? 'true' : 'false');
  }
  for (const btn of document.querySelectorAll('[data-lang]')) {
    btn.setAttribute(btn.matches('a') ? 'aria-current' : 'aria-pressed', String(state.lang === btn.dataset.lang));
  }
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const [, key] = el.dataset.i18n.split('.');
    if (txt.tabs[key]) el.textContent = txt.tabs[key];
  }
}

// Accessible Tabs
function activateTab(tabName, moveFocus = false) {
  if (state.activeTab !== tabName) window.scrollTo(0, 0);
  state.activeTab = tabName;
  const targetId = `tab-${tabName}`;
  for (const tab of els.tabs) {
    const selected = tab.id === targetId;
    tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    tab.tabIndex = selected ? 0 : -1;
    if (selected) {
      if (moveFocus) {
        const control = tab.offsetWidth ? tab : document.getElementById('jump-section');
        control.focus({ preventScroll: true });
      }
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  for (const panel of els.panels) {
    const isTarget = panel.id === `panel-${tabName}`;
    if (isTarget) { panel.removeAttribute('hidden'); panel.tabIndex = 0; }
    else { panel.setAttribute('hidden', 'until-found'); panel.removeAttribute('tabindex'); }
  }
  document.getElementById('jump-section').value = tabName;
  if (tabName === 'raw' && state.analysis) loadRawJson();
}

for (const tab of els.tabs) {
  tab.addEventListener('click', () => activateTab(tab.id.replace('tab-', ''), false));
  tab.addEventListener('keydown', (e) => {
    const idx = els.tabs.indexOf(tab);
    let nextIdx = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % els.tabs.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + els.tabs.length) % els.tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = els.tabs.length - 1;
    if (nextIdx !== null) { e.preventDefault(); activateTab(els.tabs[nextIdx].id.replace('tab-', ''), true); }
  });
}

for (const panel of els.panels) {
  panel.addEventListener('beforematch', () => activateTab(panel.id.replace('panel-', ''), false));
}


async function switchToSlot(slotName) {
  if (!slotName) return;
  try {
    if (state.parsedBrowserSave) await reanalyzeBrowserSave(slotName);
    else await fetchLocalAnalysis({ file: state.currentFile, slot: slotName });
  } catch (err) {
    showError(err.message);
  }
}


function renderLanding() {
  const txt = t().landing;
  els.layoutRoot.classList.add('is-landing');
  els.landing.hidden = false;
  els.panelsContainer.hidden = true;
  els.quickSearchBtn.hidden = true;
  els.sharePngBtn.hidden = true;
  els.reloadBtn.hidden = true;

  for (const element of els.landing.querySelectorAll('[data-copy]')) {
    element.textContent = txt[element.dataset.copy];
  }
}

document.getElementById('landing-pick-btn').addEventListener('click', () => els.fileUpload.click());
for (const button of els.landing.querySelectorAll('[data-demo]')) {
  button.addEventListener('click', () => loadDemoSave(button.dataset.demo));
}
els.landing.querySelector('.path-code-row button').addEventListener('click', e => {
  copyText(e.currentTarget.querySelector('[data-copy]'), els.landing.querySelector('code').textContent);
});


async function onCompareBaseChange(newBase) {
  state.compareBase = newBase;
  if (state.parsedBrowserSave && newBase !== '__auto__') {
    const catalogs = await ensureBrowserCatalogs();
    const baseAnalysis = analyzeParsedSave(state.parsedBrowserSave, catalogs, { slotName: newBase, lang: state.lang });
    state.sessionDiff = {
      available: true,
      baseFile: newBase,
      targetFile: state.analysis.selectedSlotName,
      diff: diffAnalyses(baseAnalysis, state.analysis),
    };
    renderSummary();
    return;
  }
  if (state.mode === 'local') {
    const params = new URLSearchParams({ target: state.currentFile, targetSlot: state.currentSlot || '', lang: state.lang });
    if (newBase.startsWith('slot:')) {
      params.set('base', state.currentFile);
      params.set('baseSlot', newBase.slice(5));
    } else if (newBase !== '__auto__') params.set('base', newBase);
    const res = await fetch(`/api/session-diff?${params.toString()}`);
    if (res.ok) state.sessionDiff = await res.json();
    renderSummary();
  }
}

const filterDefaults = { ...state.filters };
function openCategory(tab, options = {}) {
  const prefix = { inventory: 'inv', achievements: 'ach' }[tab] || tab;
  for (const [key, value] of Object.entries(filterDefaults)) {
    if (key.startsWith(prefix)) state.filters[key] = value;
  }
  Object.assign(state.filters, options);
  renderAll();
  activateTab(tab, true);
}


function updateTabBadges() {
  const { slot, global } = state.analysis;
  if (!slot) return;
  document.getElementById('badge-summary').textContent = `${slot.summary.overallCompletionPct}%`;
  const skillsBadge = document.getElementById('badge-skills');
  if (skillsBadge && slot.growth) skillsBadge.textContent = `${slot.growth.unlockedNodesCount}/${slot.growth.totalNodesCount}`;
  const mapBadge = document.getElementById('badge-map');
  if (mapBadge && slot.worldMap) mapBadge.textContent = `${slot.worldMap.summary.completedPins}/${slot.worldMap.summary.totalPins}`;
  document.getElementById('badge-bosses').textContent = `${slot.bosses.codexDefeatedCount ?? slot.bosses.defeatedCount}/${slot.bosses.totalCatalogBosses}`;
  const eqOwned = slot.equipment['main-weapon'].ownedCount + slot.equipment['phantom-weapon'].ownedCount + slot.equipment.accessory.ownedCount;
  const eqTotal = slot.equipment['main-weapon'].totalCount + slot.equipment['phantom-weapon'].totalCount + slot.equipment.accessory.totalCount;
  document.getElementById('badge-arsenal').textContent = `${eqOwned}/${eqTotal}`;

  const qBadge = document.getElementById('badge-quests');
  if (slot.quests.regretCount > 0) { qBadge.textContent = `! ${slot.quests.regretCount}`; qBadge.classList.add('is-alert'); }
  else { qBadge.textContent = `${slot.quests.succeededCount}/${slot.quests.total}`; qBadge.classList.remove('is-alert'); }

  document.getElementById('badge-codex').textContent = `${global.codex.discoveredCount}/${global.codex.total}`;
  document.getElementById('badge-inventory').textContent = String(slot.inventory.activeCount);
  document.getElementById('badge-achievements').textContent = `${global.achievements.unlockedCount}/${global.achievements.total || 66}`;
}

function renderAll() {
  updateStaticChrome();
  if (!state.analysis) { renderLanding(); return; }

  els.layoutRoot.classList.remove('is-landing');
  els.landing.hidden = true;
  els.panelsContainer.hidden = false;
  els.slotSelectorWrap.hidden = false;
  els.quickSearchBtn.hidden = false;
  els.sharePngBtn.hidden = false;
  els.reloadBtn.hidden = Boolean(state.parsedBrowserSave) || state.files.length === 0;

  clearAndAppend(
    els.slotSelect,
    state.analysis.slots.map((s) => h('option', { value: s.name, selected: s.name === state.analysis.selectedSlotName }, `${slotLabel(s.name)} · ${s.mapDisplay}`)),
  );

  const src = state.analysis.source;
  const txt = t();
  const leaveDemo = document.getElementById('leave-demo');
  leaveDemo.hidden = !src.demo;
  leaveDemo.textContent = txt.demo + ' · ' + txt.backHome;
  els.sourceLabel.hidden = Boolean(src.demo);
  els.sourceLabel.textContent = src.type === 'upload'
    ? `· ${txt.uploadSourcePrefix}: ${src.name} (${Math.round(src.size / 1024)} KB)`
    : `· ${txt.localSourcePrefix}: ${src.file} (${Math.round(src.size / 1024)} KB)`;

  updateTabBadges();
  renderSummary();
  renderSkills();
  renderMap();
  renderBosses();
  renderArsenal();
  renderQuests();
  renderCodex();
  renderInventory();
  renderAchievements();
  if (state.activeTab === 'raw') loadRawJson();
}

async function ensureBrowserCatalogs() {
  if (state.catalogs) return state.catalogs;
  const files = [
    ['equipment', 'equipment.json'], ['items', 'items.json'], ['bossDifficulties', 'bossDifficulties.json'],
    ['codexEnemies', 'codexEnemies.json'], ['codexBooks', 'codexBooks.json'], ['codexMemories', 'codexMemories.json'],
    ['codexMaps', 'codexMaps.json'], ['translations', 'translations.json'], ['achievements', 'achievements.json'],
    ['skills', 'skills.json'], ['worldMap', 'worldMap.json'],
  ];
  const entries = await Promise.all(files.map(async ([key, file]) => {
    const res = await fetch(`./catalogs/${file}`);
    if (!res.ok) throw new Error(`Failed loading catalog ${file}`);
    return [key, await res.json()];
  }));
  state.catalogs = Object.fromEntries(entries);
  return state.catalogs;
}

async function loadLocalFilesList() {
  const res = await fetch('/api/saves');
  const data = await res.json();
  state.files = data.files || [];
  els.localSelectors.hidden = state.files.length === 0;
  els.reloadBtn.hidden = state.files.length === 0;

  const groups = new Map();
  for (const f of state.files) {
    if (!groups.has(f.group)) groups.set(f.group, []);
    groups.get(f.group).push(f);
  }
  const optGroups = [];
  for (const [groupName, items] of groups.entries()) {
    optGroups.push(h('optgroup', { label: groupName }, items.map((item) => h('option', { value: item.id, selected: item.id === state.currentFile }, `${item.name} (${Math.round(item.size / 1024)} KB)`))));
  }
  clearAndAppend(els.fileSelect, optGroups);
}

async function fetchLocalExtras() {
  try {
    const params = new URLSearchParams({ target: state.currentFile, targetSlot: state.currentSlot || '', lang: state.lang });
    if (state.compareBase.startsWith('slot:')) {
      params.set('base', state.currentFile);
      params.set('baseSlot', state.compareBase.slice(5));
    } else if (state.compareBase !== '__auto__') params.set('base', state.compareBase);
    const res = await fetch(`/api/session-diff?${params.toString()}`);
    if (res.ok) state.sessionDiff = await res.json();
  } catch {
    state.sessionDiff = null;
  }
}

async function fetchLocalAnalysis({ file, slot } = {}) {
  showError('');
  const params = new URLSearchParams({ file: file || state.currentFile, lang: state.lang });
  if (slot) params.set('slot', slot);
  const res = await fetch(`/api/analyze?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Error');
  state.parsedBrowserSave = null;
  state.analysis = data;
  state.currentSlot = data.selectedSlotName;
  await fetchLocalExtras();
  renderAll();
}

async function reanalyzeBrowserSave(slotName = null) {
  const catalogs = await ensureBrowserCatalogs();
  const analysis = analyzeParsedSave(state.parsedBrowserSave, catalogs, { slotName, lang: state.lang });
  state.analysis = { source: state.browserSourceMeta, ...analysis };
  state.currentSlot = analysis.selectedSlotName;
  if (state.compareBase === state.currentSlot) state.compareBase = '__auto__';
  if (state.compareBase !== '__auto__' && state.parsedBrowserSave.slots.has(state.compareBase)) {
    const baseAnalysis = analyzeParsedSave(state.parsedBrowserSave, catalogs, { slotName: state.compareBase, lang: state.lang });
    state.sessionDiff = { available: true, baseFile: state.compareBase, targetFile: analysis.selectedSlotName, diff: diffAnalyses(baseAnalysis, state.analysis) };
  } else {
    state.sessionDiff = null;
  }
  renderAll();
}

async function openSave(file) {
  try {
    await handleSaveFileUpload(file);
  } catch (error) {
    showError(t().openFailed);
    const banner = els.errorBanner;
    banner.append(h('details', {}, h('summary', {}, t().details), h('code', {}, error.message)));
    banner.scrollIntoView({ block: 'center' });
  }
}

async function handleSaveFileUpload(fileObj) {
  showError('');
  const ab = await fileObj.arrayBuffer();
  await ensureBrowserCatalogs();
  const parsed = await parseSaveArrayBuffer(ab, state.customKeyHex || PBZS_BUILD_KEY_HEX);
  state.parsedBrowserSave = parsed;
  state.browserSourceMeta = { type: 'upload', name: fileObj.name, size: ab.byteLength };
  state.compareBase = '__auto__';
  state.sessionDiff = null;
  state.regretsTimeline = null;
  state.revealedKeys.clear();
  await reanalyzeBrowserSave(null);
}

function loadDemoSave(section) {
  showError('');
  ensureBrowserCatalogs().then(async () => {
    const demoSlots = new Map();
    demoSlots.set('__Advanced__', {
      name: '__Advanced__', uncompressedSize: 1000, compressedSize: 500,
      document: { Codex: { DiscoveredEnemies: ['/PBZCombatAsset/ActorData/Mobs/055_ZuoShang_Young/BP_Monster_ZuoShang_Young_Tutorial.BP_Monster_ZuoShang_Young_Tutorial_C', '/PBZCombatAsset/ActorData/Mobs/054_ZuoShang/BP_Monster_ZuoShang.BP_Monster_ZuoShang_C'] } },
    });
    demoSlots.set('__Achievements__', {
      name: '__Achievements__', uncompressedSize: 400, compressedSize: 200,
      document: { UnlockedIds: ['ACH_001', 'ACH_002'], Counters: { __ACH_046_Accessory: 2 }, CompletedElements: { __ACH_046_Accessory: ['AC_ActHit', 'AC_Attack'] } },
    });
    demoSlots.set('ManualSave1', {
      name: 'ManualSave1', uncompressedSize: 8000, compressedSize: 3000,
      document: {
        PBZGameSystem: { DateTimeString: '2026.12.16-18.10.00', CurrentCycleGameTime: 4200, CycleCount: 0, DifficultModeByte: 2, CurrentLevelName: 'PBZ_XiGu_WP', LastSaveActorID: 'Bell_NLES_001' },
        PBZDeathMeta: { DiedTimes: 4 },
        Player: { Dust: 4200, RemainingDays: 63 },
        BellManager: { ActivateBellIDs: ['Bell_NLES_001'], UnLockBigMapMaskWidgetNames: ['XiGu'] },
        MapSubsystem: { UnLockMaskInfos: { XiGu: { 0: ['Fog_1'] } } },
        BossRecord: { BP_Monster_ZuoShang: { Records: { '0_2': { AttemptCount: 1, KillCount: 1, BestTimeMs: 145200 } } } },
        Inventory: { MainWeapons: ['Tang'], CurrentMainWeaponID: 'Tang', ShaqiWeapons: ['BrutalAxe'], AccessoryIDs: ['AC_ActHit'], TopMedicine: 'Hulu', MainWeaponInfos: { Tang: { AcquiredCycle: 0 } }, ShaChiWeaponInfo: { BrutalAxe: { ShaChiWeaponLevel: 1 } }, AccessoryInfos: { AC_ActHit: { CurrentLevel: 0 } }, MedicineInfos: { Hulu: { CurrentLevel: 1, CurrentTime: 3, MaxTime: 3 } }, InventoryInfos: {} },
        Narrative: { NarrativeSavedQuests: [{ QuestClass: '/Game/PBZstory/PBZQuest/Simple/JianXiYiShi.JianXiYiShi_C', QuestCompletion: 'EQuestCompletion::QC_Started', QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchActivating', DirtyTime: '2026.12.16-18.00.00' }] }] },
      },
    });
    demoSlots.set('AutoSave0', {
      name: 'AutoSave0', uncompressedSize: 12000, compressedSize: 4000,
      document: {
        PBZGameSystem: { DateTimeString: '2026.12.16-20.00.00', CurrentCycleGameTime: 11420, CycleCount: 0, DifficultModeByte: 2, CurrentLevelName: 'PBZ_XiGu_WP', LastSaveActorID: 'Bell_NLES_006' },
        PBZDeathMeta: { DiedTimes: 14 },
        Player: { Dust: 18400, RemainingDays: 61 },
        BellManager: { ActivateBellIDs: ['Bell_NLES_001', 'Bell_NLES_002', 'Bell_NLES_006'], UnLockBigMapMaskWidgetNames: ['XiGu'] },
        MapSubsystem: { UnLockMaskInfos: { XiGu: { 0: ['Fog_1', 'Fog_2', 'Fog_3'] } }, FuJiZhiLin: { MapLockGroups: { 0: { SwitchLockJsonArray: [], ShaChiLockJsonArray: [{ Guid: 'PBZ_Fujizhilin_WP-BP_StoneWall_C_demo', ActorLocation: { X: -50790, Y: 143187, Z: -510 }, NeedShaChiWeaponIds: ['BrutalAxe'] }] } } } },
        AbilityNode_RenewalHun: { AbilityNodes: { HeiShi1: 1, HeiShi2: 1, ShaChiHuPo1: 1, MemoryFlower1: 1, TopRongShuZhiXin1: 1 } },
        BossRecord: { BP_Monster_ZuoShang: { Records: { '0_2': { AttemptCount: 1, KillCount: 1, BestTimeMs: 145200 } } }, BP_Monster_PengMeng_Axe: { Records: { '0_2': { AttemptCount: 5, KillCount: 1, BestTimeMs: 118400 } } } },
        Inventory: { MainWeapons: ['Tang'], CurrentMainWeaponID: 'Tang', ShaqiWeapons: ['BrutalAxe'], AccessoryIDs: ['AC_ActHit', 'AC_Attack'], TopMedicine: 'Hulu', MainWeaponInfos: { Tang: { AcquiredCycle: 0 } }, ShaChiWeaponInfo: { BrutalAxe: { ShaChiWeaponLevel: 3, AcquiredCycle: 0 } }, AccessoryInfos: { AC_ActHit: { CurrentLevel: 0 }, AC_Attack: { CurrentLevel: 0 } }, MedicineInfos: { Hulu: { CurrentLevel: 1, CurrentTime: 3, MaxTime: 3 } }, InventoryInfos: { Item_001: { CurrentAmount: 2, MaxAmount: 2 }, Item_Piece_001: { CurrentAmount: 3, MaxAmount: 11 }, Item_Piece_002: { CurrentAmount: 2, MaxAmount: 6 }, I_060002: { CurrentAmount: 1, MaxAmount: 2 }, F_02001: { CurrentAmount: 1, MaxAmount: 1 }, F_06031: { CurrentAmount: 1, MaxAmount: 1 } } },
        Narrative: { NarrativeSavedQuests: [{ QuestClass: '/Game/PBZstory/PBZQuest/Main/MainCh1-ShiXinCun.MainCh1-ShiXinCun_C', QuestCompletion: 'EQuestCompletion::QC_Started', QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchActivating', DirtyTime: '2026.12.16-19.55.00' }] }, { QuestClass: '/Game/PBZstory/PBZQuest/Collect/RongShuZhiXin.RongShuZhiXin_C', QuestCompletion: 'EQuestCompletion::QC_Started', QuestBranches: [{ BranchID: '1', TasksProgress: [1, 0, 0, 0, 0], BranchType: 'EBranchType::BranchActivating', DirtyTime: '2026.12.16-19.40.00' }] }, { QuestClass: '/Game/PBZstory/PBZQuest/Simple/JianXiYiShi.JianXiYiShi_C', QuestCompletion: 'EQuestCompletion::QC_Failed', QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchLocked', DirtyTime: '2026.12.16-19.30.00' }] }] },
      },
    });
    state.parsedBrowserSave = { version: 3, slotCount: 4, slots: demoSlots };
    state.browserSourceMeta = { type: 'upload', demo: true, name: 'Demo_Save.sav', size: 12400 };
    state.compareBase = 'ManualSave1';
    state.revealedKeys.clear();
    await reanalyzeBrowserSave('AutoSave0');
    activateTab(section, true);
    window.scrollTo(0, 0);
  }).catch(err => showError(err.message));
}

// Listeners
document.getElementById('jump-section').addEventListener('change', e => activateTab(e.target.value));
document.querySelector('.upload-btn').addEventListener('click', () => els.fileUpload.click());
document.getElementById('leave-demo').addEventListener('click', () => location.reload());
for (const btn of els.spoilerBtns) {
  btn.addEventListener('click', () => { state.spoilerMode = btn.dataset.spoiler; localStorage.setItem(STORAGE_SPOILER, state.spoilerMode); renderAll(); });
}

async function setLanguage(lang) {
  if (!['en', 'es'].includes(lang) || lang === state.lang) return;
  state.lang = lang;
  showError('');
  localStorage.setItem(STORAGE_LANG, state.lang);
  const url = new URL(location.href);
  url.pathname = new URL(lang === 'es' ? './es.html' : './', url).pathname;
  url.searchParams.delete('lang');
  history.replaceState(null, '', url);
  updateStaticChrome();
  if (state.parsedBrowserSave) await reanalyzeBrowserSave(state.currentSlot);
  else if (state.analysis && state.mode === 'local') await fetchLocalAnalysis({ file: state.currentFile, slot: state.currentSlot });
  else renderLanding();
}

for (const btn of els.langBtns) {
  btn.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setLanguage(btn.dataset.lang);
  });
}

els.fileSelect.addEventListener('change', async (e) => {
  state.currentFile = e.target.value; state.regretsTimeline = null; state.revealedKeys.clear();
  try { await fetchLocalAnalysis({ file: state.currentFile }); } catch (err) { showError(err.message); }
});

els.slotSelect.addEventListener('change', async (e) => { await switchToSlot(e.target.value); });
els.reloadBtn.addEventListener('click', async () => {
  try { await loadLocalFilesList(); await fetchLocalAnalysis({ file: state.currentFile, slot: state.currentSlot }); } catch (err) { showError(err.message); }
});

els.quickSearchBtn.addEventListener('click', openQuickSearch);
els.sharePngBtn.addEventListener('click', openShareCardModal);
els.settingsBtn.addEventListener('click', openSettingsDialog);
els.globalSearchInput.addEventListener('input', (e) => renderQuickSearchResults(e.target.value));
els.globalSearchInput.addEventListener('keydown', (e) => {
  if (state.searchHits.length === 0) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); state.searchSelectedIdx = (state.searchSelectedIdx + 1) % state.searchHits.length; drawSearchHitRows(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); state.searchSelectedIdx = (state.searchSelectedIdx - 1 + state.searchHits.length) % state.searchHits.length; drawSearchHitRows(); }
  else if (e.key === 'Enter') { e.preventDefault(); state.searchHits[state.searchSelectedIdx]?.onPick(); }
});

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openQuickSearch(); }
});

els.fileUpload.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  e.target.value = '';
  await openSave(file);
});

window.addEventListener('dragover', (e) => { e.preventDefault(); els.dropOverlay.hidden = false; });
window.addEventListener('dragleave', (e) => { if (e.relatedTarget === null) els.dropOverlay.hidden = true; });
window.addEventListener('drop', async (e) => {
  e.preventDefault(); els.dropOverlay.hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  await openSave(file);
});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !swReloaded) {
      swReloaded = true;
      window.location.reload();
    }
  });
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

(async () => {
  updateStaticChrome();
  try {
    // GitHub Pages has no API; skip the probe there to avoid a 404 in the console.
    if (!/(^|\.)github\.io$/i.test(location.hostname)) {
      const health = await fetch('/api/health');
      if (health.ok) {
        const hJson = await health.json();
        if (hJson.localSavesAvailable) {
          state.mode = 'local';
          await loadLocalFilesList();
          if (state.files.length > 0) {
            state.currentFile = state.files[0].id;
            await fetchLocalAnalysis({ file: state.currentFile });
            return;
          }
        }
      }
    }
  } catch { /* static hosting mode */ }

  state.mode = 'browser';
  renderLanding();
})();

