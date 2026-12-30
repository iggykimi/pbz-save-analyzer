import { UI_TEXT } from './lib/i18n.js';
import { parseSaveArrayBuffer, PBZS_BUILD_KEY_HEX, validateKeyHex } from './lib/pbzs-browser.js';
import { analyzeParsedSave, diffAnalyses } from './lib/analyzer.js';

const STORAGE_SPOILER = 'pbz_spoiler_mode';
const STORAGE_LANG = 'pbz_lang';
const STORAGE_KEY = 'pbz_custom_key';

const urlParams = new URLSearchParams(window.location.search);
const urlSpoiler = urlParams.get('spoilers');
const initialSpoiler = ['strict', 'visited', 'all'].includes(urlSpoiler)
  ? urlSpoiler
  : (['strict', 'visited', 'all'].includes(localStorage.getItem(STORAGE_SPOILER))
      ? localStorage.getItem(STORAGE_SPOILER)
      : 'strict');

const urlLang = urlParams.get('lang') || (document.documentElement.lang === 'es' ? 'es' : null);
const savedLang = localStorage.getItem(STORAGE_LANG);
const initialLang = ['es', 'en'].includes(urlLang)
  ? urlLang
  : (['es', 'en'].includes(savedLang) ? savedLang : (navigator.language.startsWith('es') ? 'es' : 'en'));

const state = {
  mode: 'detecting',
  catalogs: null,
  parsedBrowserSave: null,
  browserSourceMeta: null,
  files: [],
  currentFile: 'PBZSaveGame.sav',
  currentSlot: null,
  analysis: null,
  compareBase: '__auto__', // '__auto__' or slotName (browser) or fileId (local)
  sessionDiff: null,
  regretsTimeline: null,
  activeTab: 'summary',
  spoilerMode: initialSpoiler,
  lang: initialLang,
  customKeyHex: validateKeyHex(localStorage.getItem(STORAGE_KEY)) || '',
  revealedKeys: new Set(),
  searchHits: [],
  searchSelectedIdx: 0,
  filters: {
    bossesStatus: 'all',
    bossesSort: 'campaign',
    bossesView: 'cards',
    bossesChartMode: 'attempts',
    bossesRegion: 'all',
    bossesSearch: '',
    arsenalCat: 'main-weapon',
    arsenalStatus: 'all',
    arsenalSort: 'equipped',
    arsenalSearch: '',
    questsType: 'all',
    questsStatus: 'all',
    questsSearch: '',
    codexKind: 'enemies',
    codexStatus: 'all',
    codexRegion: 'all',
    codexSearch: '',
    invGroup: 'all',
    invSearch: '',
    achStatus: 'all',
    achCategory: 'all',
    achSearch: '',
    skillsFlowerFilter: 'easy',
    skillsFlowersVisitedOnly: true,
    skillsLockFilter: 'locked',
    mapRegion: null,
    mapPendingOnly: true,
    mapCategory: 'all',
    mapSelectedPinId: null,
    rawSlot: null,
    rawKey: 'PBZGameSystem',
    rawSearch: '',
  },
};

const els = {
  tabs: [...document.querySelectorAll('[role="tab"]')],
  panels: [...document.querySelectorAll('[role="tabpanel"]')],
  landing: document.getElementById('landing-screen'),
  layoutRoot: document.querySelector('.layout-root'),
  panelsContainer: document.getElementById('panels-container'),
  sourceLabel: document.getElementById('save-source-label'),
  localSelectors: document.getElementById('local-selectors'),
  slotSelectorWrap: document.getElementById('slot-selector-wrap'),
  fileSelect: document.getElementById('file-select'),
  slotSelect: document.getElementById('slot-select'),
  reloadBtn: document.getElementById('reload-btn'),
  quickSearchBtn: document.getElementById('quick-search-btn'),
  sharePngBtn: document.getElementById('share-png-btn'),
  settingsBtn: document.getElementById('settings-btn'),
  fileUpload: document.getElementById('file-upload'),
  dropOverlay: document.getElementById('drop-overlay'),
  errorBanner: document.getElementById('error-banner'),
  spoilerBtns: [...document.querySelectorAll('[data-spoiler]')],
  langBtns: [...document.querySelectorAll('[data-lang]')],
  detailDialog: document.getElementById('detail-dialog'),
  detailKicker: document.getElementById('detail-kicker'),
  detailTitle: document.getElementById('detail-title'),
  detailBody: document.getElementById('detail-body'),
  searchDialog: document.getElementById('search-dialog'),
  globalSearchInput: document.getElementById('global-search-input'),
  globalSearchResults: document.getElementById('global-search-results'),
  shareDialog: document.getElementById('share-dialog'),
  shareBody: document.getElementById('share-body'),
  settingsDialog: document.getElementById('settings-dialog'),
  settingsBody: document.getElementById('settings-body'),
  summary: document.getElementById('summary-content'),
  skills: document.getElementById('skills-content'),
  map: document.getElementById('map-content'),
  bosses: document.getElementById('bosses-content'),
  arsenal: document.getElementById('arsenal-content'),
  quests: document.getElementById('quests-content'),
  codex: document.getElementById('codex-content'),
  inventory: document.getElementById('inventory-content'),
  achievements: document.getElementById('achievements-content'),
  raw: document.getElementById('raw-content'),
};

function t() { return UI_TEXT[state.lang] || UI_TEXT.en; }

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style') node.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
  }
  return node;
}

function svgIcon(id) {
  const svgNs = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(svgNs, 'svg');
  s.setAttribute('class', 'ico');
  const u = document.createElementNS(svgNs, 'use');
  u.setAttribute('href', `#${id}`);
  s.append(u);
  return s;
}

// Official S-GAME artwork banner (lazy-loaded, responsive WebP)
function bannerImg(name, position = '70% 40%') {
  return h('img', {
    class: 'banner-art',
    src: `./assets/banner-${name}-1280.webp`,
    srcset: `./assets/banner-${name}-720.webp 720w, ./assets/banner-${name}-1280.webp 1280w`,
    sizes: '(max-width: 760px) 100vw, 1200px',
    alt: '',
    width: 1280,
    height: 720,
    loading: 'lazy',
    decoding: 'async',
    style: `object-position:${position};`,
  });
}

function fillRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function clearAndAppend(container, ...nodes) {
  const active = document.activeElement;
  const editing = active.matches('input[type=search]') && container.contains(active);
  const selection = editing && [active.selectionStart, active.selectionEnd];
  container.replaceChildren(...nodes.flat().filter(Boolean));
  const toolbar = container.classList.contains('panel-inner') && container.querySelector(':scope > .ed-section > .toolbar');
  if (toolbar) {
    const tab = container.closest('[role=tabpanel]').id.slice(6);
    toolbar.append(h('button', {
      class: 'btn btn-ghost reset-filters', type: 'button', onClick: () => openCategory(tab),
    }, svgIcon('ico-refresh'), t().resetFilters));
  }
  if (editing) {
    const input = container.querySelector('input[type=search]');
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(...selection);
  }
}

function searchText(value) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

function formatDuration(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '—';
  const total = Math.floor(sec);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function formatMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—';
  const totalSec = ms < 59950 ? ms / 1000 : Math.round(ms / 100) / 10;
  const mins = Math.floor(totalSec / 60);
  const rem = (totalSec % 60).toFixed(1).padStart(4, '0');
  return mins > 0 ? `${mins}m ${rem}s` : `${totalSec.toFixed(2)}s`;
}

async function copyText(button, value) {
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = t().copied + ' ✓';
  } catch {
    button.textContent = t().copyFailed;
  }
}

function slotLabel(name) {
  const match = /^(Auto|Manual)Save(\d+)$/.exec(name);
  if (!match) return name;
  return (match[1] === 'Auto' ? t().autoSave : t().manualSave) + ' ' + match[2];
}

function formatSaveDate(str) {
  if (!str) return '—';
  const m = String(str).match(/^(\d{4})\.(\d{2})\.(\d{2})-(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) return str;
  if (state.lang === 'en') return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
  return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}:${m[6]}`;
}

function pct(cur, total) { return !total ? 0 : Math.min(100, Math.round((cur / total) * 100)); }

function showError(msg) {
  if (!msg) { els.errorBanner.hidden = true; els.errorBanner.textContent = ''; return; }
  els.errorBanner.textContent = msg;
  els.errorBanner.hidden = false;
}

// Safari light-dismiss fallback for <dialog closedby="any">
function enableDialogLightDismissFallback(dialog) {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside = rect.top <= event.clientY && event.clientY <= rect.top + rect.height && rect.left <= event.clientX && event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    });
  }
}
[els.detailDialog, els.searchDialog, els.shareDialog, els.settingsDialog].forEach(enableDialogLightDismissFallback);

function isEntityVisible(item, revealKey) {
  if (state.revealedKeys.has(revealKey)) return true;
  if (item.discovered || item.owned || item.attempted) return true;
  if (state.spoilerMode === 'all') return true;
  if (state.spoilerMode === 'visited') return Boolean(item.regionVisited);
  return false;
}

function isRegionVisible(region) {
  if (state.spoilerMode === 'all') return true;
  return Boolean(region.visited);
}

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

function buildTable(captionText, headers, rows, cssLabelsVarStyle) {
  const table = h(
    'table',
    { class: 'data-table', style: cssLabelsVarStyle },
    h('caption', { class: 'sr-only' }, captionText),
    h('thead', {}, h('tr', {}, headers.map((text) => h('th', { scope: 'col' }, text)))),
    h('tbody', {}, rows),
  );
  return h('div', { class: 'table-wrapper', tabindex: '0', role: 'region', 'aria-label': captionText }, table);
}

function pillBtn(label, count, pressed, onClick, iconId = null) {
  return h(
    'button',
    { type: 'button', class: 'pill', 'aria-pressed': pressed ? 'true' : 'false', onClick },
    iconId ? svgIcon(iconId) : null,
    count !== null && count !== undefined ? `${label} (${count})` : label,
  );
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

function formatQuestBranchStatus(branchType) {
  const txt = t().quests;
  if (branchType === 'BranchCompleted') return { cls: 'ok', label: txt.branchOk };
  if (branchType === 'BranchActivating') return { cls: 'active', label: txt.branchActive };
  if (branchType === 'BranchLocked') return { cls: 'locked', label: txt.branchLocked };
  if (branchType === 'None') return { cls: '', label: txt.branchNone };
  return { cls: '', label: branchType };
}

// Detail drawer (stat strip, dl specs, wrapping Copy ID)
function openDetailDrawer({ kicker, title, summaryStats = [], specs = [], internalId = null, wikiQuery, extraSection = null }) {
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

function openBossDetail(b) {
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

function openEquipmentDetail(item, catLabel) {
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

function openQuestDetail(q) {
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

function openCodexDetail(entry, kind) {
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
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', style: 'align-self:flex-start', onClick: () => { els.detailDialog.close(); focusMapPin(flowerMeta.worldRegionId, flowerMeta.mapPinId); } }, t().skills.showOnMap),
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

function openAchievementDetail(ach) {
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
function openSettingsDialog() {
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
      h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => { state.revealedKeys.clear(); renderAll(); els.settingsDialog.close(); } }, sTxt.spoilersResetBtn),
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
function openQuickSearch() {
  if (!state.analysis?.slot) return;
  els.globalSearchInput.value = '';
  renderQuickSearchResults('');
  els.searchDialog.showModal();
  els.globalSearchInput.focus();
}

function renderQuickSearchResults(query) {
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
        hits.push({ label: tr.name, meta: `${t().skills.banyanTreesHead} · ${tr.done ? t().skills.doneBadge : t().skills.pendingBadge}`, onPick: () => { els.searchDialog.close(); focusMapPin(tr.worldRegionId, tr.pinId); } });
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

function drawSearchHitRows() {
  clearAndAppend(
    els.globalSearchResults,
    state.searchHits.map((hit, i) =>
      h('button', { type: 'button', class: `search-hit ${i === state.searchSelectedIdx ? 'is-selected' : ''}`, onClick: hit.onPick }, h('span', { style: 'font-weight:600' }, hit.label), h('span', { class: 'entity-sub' }, hit.meta)),
    ),
  );
}

// Share card preview modal + PNG copy/download
async function openShareCardModal() {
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

function buildCompletionRing(percent, label) {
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

async function scanTimeMachineBackups(container) {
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

function renderRegretsTimelineResults(container, data) {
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
    if (newBase.startsWith('slot:')) params.set('base', state.currentFile), params.set('baseSlot', newBase.slice(5));
    else if (newBase !== '__auto__') params.set('base', newBase);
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

function renderSummary() {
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
                  h('button', { type: 'button', class: `loadout-item-btn ${w.isActiveMain ? 'is-active' : ''}`, onClick: () => openEquipmentDetail(w, t().arsenal.mainWeapon) }, h('span', { style: 'font-weight:600' }, w.name), h('span', { class: 'mono', style: 'font-size:14px;color:var(--text-muted)' }, w.isActiveMain ? `${txt.activeBadge} · ${t().levelShort} ${w.level}` : `${t().levelShort} ${w.level}`)),
                )
              : h('span', { class: 'entity-sub' }, txt.emptySlot),
          ),
          h(
            'div',
            { class: 'loadout-col' },
            h('div', { class: 'loadout-col-head' }, svgIcon('ico-spear'), txt.loadoutPhantom),
            lo.phantomWeapons.length
              ? lo.phantomWeapons.map((w) =>
                  h('button', { type: 'button', class: 'loadout-item-btn', onClick: () => openEquipmentDetail(w, t().arsenal.phantomWeapon) }, h('span', { style: 'font-weight:600' }, w.name), h('span', { class: 'mono', style: 'font-size:14px;color:var(--text-muted)' }, `${t().levelShort} ${w.level}`)),
                )
              : h('span', { class: 'entity-sub' }, txt.emptySlot),
          ),
          h(
            'div',
            { class: 'loadout-col' },
            h('div', { class: 'loadout-col-head' }, svgIcon('ico-ring'), `${txt.loadoutAcc} (${lo.accessories.length}/${lo.accessorySlotTotal})`),
            lo.accessories.length
              ? lo.accessories.map((a) =>
                  h('button', { type: 'button', class: 'loadout-item-btn', onClick: () => openEquipmentDetail(a, t().arsenal.accessory) }, h('span', { style: 'font-weight:600' }, a.name), a.level > 0 ? h('span', { class: 'mono', style: 'font-size:14px' }, `+${a.level}`) : null),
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
              h('button', { type: 'button', class: 'regret-chip-btn', onClick: () => openQuestDetail(q) }, `${q.displayName} · ${q.isFailed ? t().quests.failedBadge : t().quests.lockedBadge}`),
              salvage
                ? h(
                    'div',
                    { style: 'display:flex;align-items:center;gap:8px;font-size:14px' },
                    h('span', { style: 'color:#72eab6' }, `${txt.salvageInSlot}: ${slotLabel(salvage.slotName)} (${formatSaveDate(salvage.dateTime)})`),
                    h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => switchToSlot(salvage.slotName) }, txt.jumpToSlot),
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
          h('select', { style: 'min-height:28px;font-size:14px', onChange: (e) => onCompareBaseChange(e.target.value) }, [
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
        onClick: () => { if (visible) { openCategory('codex', { codexRegion: r.id }); } },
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
                c.missingBosses > 0 ? h('button', { type: 'button', class: 'cleanup-btn badge-crimson num', onClick: () => { openCategory('bosses', { bossesStatus: 'pending', bossesRegion: c.regionId }); } }, `${c.missingBosses} ${txt.bossesShort} →`) : null,
                c.missingFlowers > 0 ? h('button', { type: 'button', class: 'cleanup-btn badge-gold num', onClick: () => { openCategory('codex', { codexKind: 'flowers', codexStatus: 'missing', codexRegion: c.regionId }); } }, `${c.missingFlowers} ${txt.flowersShort} →`) : null,
                c.missingBooks > 0 ? h('button', { type: 'button', class: 'cleanup-btn badge-muted num', onClick: () => { openCategory('codex', { codexKind: 'books', codexStatus: 'missing', codexRegion: c.regionId }); } }, `${c.missingBooks} ${txt.booksShort} →`) : null,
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
          openCategory(p.tab, options);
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
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => activateTab('skills', true) }, txt.openSkills),
        slot.worldMap ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => activateTab('map', true) }, txt.openMap) : null,
      ),
    );
  }
  clearAndAppend(els.summary, hero, regretStrip, growthStrip, categories, highlightsSection, loadoutSection, compareSection, cleanupSection, journeySection);
}

// --- Skills & Growth Tab ---
const mapView = { scale: 1, tx: 0, ty: 0, regionId: null };

function focusMapPin(worldRegionId, pinId = null) {
  if (!state.analysis?.slot?.worldMap) return;
  if (worldRegionId) {
    state.filters.mapRegion = String(worldRegionId);
    if (mapView.regionId !== String(worldRegionId)) {
      mapView.regionId = String(worldRegionId);
      mapView.scale = 1;
      mapView.tx = 0;
      mapView.ty = 0;
    }
  }
  state.filters.mapSelectedPinId = pinId || null;
  if (pinId) {
    const pin = state.analysis.slot.worldMap.pins.find((p) => p.id === pinId);
    if (pin && pin.completed) state.filters.mapPendingOnly = false;
    if (pin && state.filters.mapCategory !== 'all' && state.filters.mapCategory !== pin.category) {
      state.filters.mapCategory = 'all';
    }
  }
  renderMap();
  activateTab('map', true);
}

function openSkillNodeDetail(node) {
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

function renderSkills() {
  const txt = t().skills;
  const slot = state.analysis?.slot;
  const growth = slot?.growth;
  if (!growth) return;
  const f = state.filters;
  const { blackstone, amber, banyan, flowers } = growth.resources;

  const banner = h(
    'section',
    { class: 'section-banner' },
    bannerImg('arsenal', '55% 38%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), h('p', {}, txt.bannerDesc)),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, `${growth.unlockedNodesCount} / ${growth.totalNodesCount}`), h('span', { class: 'section-banner-lbl' }, txt.nodesUnlocked)),
  );

  const ponrStrip = growth.pointOfNoReturn?.active
    ? h(
        'section',
        { class: 'action-strip' },
        h('strong', {}, txt.ponrTitle),
        h('span', { style: 'font-size:14px;color:var(--text-muted)' }, txt.ponrDesc),
        h('div', { class: 'ach-chip-list' }, growth.pointOfNoReturn.pendingQuests.map((q) => h('span', { class: 'ach-chip' }, q.displayName))),
      )
    : null;

  // Resource bottleneck cards
  const shardHint = (res) => (res.shardsToNext === 0
    ? txt.allCollected
    : `${txt.nextCompleteIn} ${res.shardsToNext} ${res.shardsToNext === 1 ? txt.shardOne : txt.shardsMany}`);

  const growthCards = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-flame'), txt.bottlenecksTitle)),
    h(
      'div',
      { class: 'growth-grid' },
      h(
        'div',
        { class: `growth-card ${blackstone.shardsToNext === 1 ? 'is-ready' : ''}` },
        h('div', { class: 'growth-card-head' }, h('span', { class: 'growth-card-title' }, txt.blackstoneTitle), h('span', { class: 'badge badge-gold num' }, shardHint(blackstone))),
        h('div', { class: 'growth-card-num num' }, `${blackstone.shardsCollected} / ${blackstone.shardsTotal}`),
        h('div', { class: 'meter' }, h('div', { class: 'meter-fill gold', style: `width:${pct(blackstone.shardsCollected, blackstone.shardsTotal)}%` })),
        h('div', { class: 'growth-card-meta num' }, h('span', {}, `${blackstone.completed} ${txt.completedLabel}`), h('span', {}, `${blackstone.shardsCurrent % 4}/4 ${txt.shardsLabel}`)),
      ),
      h(
        'div',
        { class: `growth-card ${amber.shardsToNext === 1 ? 'is-ready' : ''}` },
        h('div', { class: 'growth-card-head' }, h('span', { class: 'growth-card-title' }, txt.amberTitle), h('span', { class: 'badge badge-gold num' }, shardHint(amber))),
        h('div', { class: 'growth-card-num num' }, `${amber.shardsCollected} / ${amber.shardsTotal}`),
        h('div', { class: 'meter' }, h('div', { class: 'meter-fill gold', style: `width:${pct(amber.shardsCollected, amber.shardsTotal)}%` })),
        h('div', { class: 'growth-card-meta num' }, h('span', {}, `${amber.completed} ${txt.completedLabel}`), h('span', {}, `${amber.shardsCurrent % 4}/4 ${txt.shardsLabel}`)),
      ),
      h(
        'div',
        { class: `growth-card ${banyan.affordableShopHearts > 0 ? 'is-ready' : ''}` },
        h('div', { class: 'growth-card-head' }, h('span', { class: 'growth-card-title' }, txt.banyanTitle), banyan.affordableShopHearts > 0 ? h('span', { class: 'badge badge-jade num' }, `${txt.affordableNow} ${banyan.affordableShopHearts}`) : null),
        h('div', { class: 'growth-card-num num' }, `${banyan.heartsCollected} / ${banyan.heartsTotal}`),
        h('div', { class: 'meter' }, h('div', { class: 'meter-fill jade', style: `width:${pct(banyan.heartsCollected, banyan.heartsTotal)}%` })),
        h('div', { class: 'growth-card-meta num' }, h('span', {}, `${txt.treesLabel}: ${banyan.treesDone}/${banyan.treesTotal}`), h('span', {}, `${txt.shopLabel}: ${banyan.shopBoughtEstimate}/${banyan.shopMax}`)),
      ),
      h(
        'div',
        { class: 'growth-card' },
        h('div', { class: 'growth-card-head' }, h('span', { class: 'growth-card-title' }, txt.flowersTitle), h('span', { class: 'badge flower-badge-blue num' }, `${flowers.petalsDone}/${flowers.petalsTotal} ${txt.petalsLabel}`)),
        h('div', { class: 'growth-card-num num' }, `${flowers.completedTotal} / ${flowers.totalFlowers}`),
        h('div', { class: 'meter' }, h('div', { class: 'meter-fill', style: `width:${pct(flowers.completedTotal, flowers.totalFlowers)}%;background:#69c8ff` })),
        h('div', { class: 'growth-card-meta num' }, h('span', {}, `${txt.blueFlowers}: ${flowers.blueDone}/${flowers.blueTotal}`), h('span', {}, `${txt.whiteFlowers}: ${flowers.whiteDone}/${flowers.whiteTotal}`)),
      ),
    ),
  );

  // 32-node skill tree
  const laneMeta = [
    ['blackstone', txt.rowBlackstone],
    ['amber', txt.rowAmber],
    ['flower', txt.rowFlower],
    ['banyanTop', txt.rowBanyanTop],
    ['banyanBottom', txt.rowBanyanBottom],
  ];
  const treeSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-skills'), txt.treeTitle)),
    h(
      'div',
      { class: 'skill-tree' },
      laneMeta.map(([key, label]) => {
        const nodes = growth.rows[key] || [];
        const done = nodes.filter((n) => n.unlocked).length;
        return h(
          'div',
          { class: 'skill-lane' },
          h('div', { class: 'skill-lane-head' }, h('span', {}, label), h('span', { class: 'badge badge-muted num' }, `${done} / ${nodes.length}`)),
          h(
            'div',
            { class: 'skill-nodes-row' },
            nodes.map((n) => {
              const cls = n.unlocked ? 'is-unlocked' : (n.isNext ? 'is-next' : '');
              const stLabel = n.unlocked ? (n.repeatable ? `${t().levelShort} ${n.level}` : txt.nodeUnlocked) : (n.isNext ? txt.nodeNext : txt.nodeLocked);
              return h(
                'button',
                { type: 'button', class: `skill-node ${cls}`, onClick: () => openSkillNodeDetail(n) },
                h('div', { class: 'skill-node-top num' }, h('span', { class: 'mono' }, `#${n.col}`), n.repeatable ? h('span', { class: 'badge badge-muted', style: 'font-size:11px;padding:0 5px' }, txt.nodeRepeatable) : null),
                h('span', { class: 'skill-node-name' }, n.name),
                h('span', { class: 'skill-node-state' }, stLabel),
              );
            }),
          ),
        );
      }),
    ),
  );

  // Easy Memory Flowers Assistant
  let filteredFlowers = growth.easyFlowers.filter((fl) => {
    if (f.skillsFlowersVisitedOnly && !fl.regionVisited) return false;
    if (f.skillsFlowerFilter === 'easy' && fl.missingPetalsCount > 1) return false;
    if (f.skillsFlowerFilter === 'blue' && fl.isWhiteFlower) return false;
    if (f.skillsFlowerFilter === 'white' && !fl.isWhiteFlower) return false;
    return true;
  });

  const flowerSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-flower'), txt.easyFlowersTitle)),
    h('p', { style: 'margin:0;font-size:14px;color:var(--text-muted)' }, txt.easyFlowersDesc),
    h(
      'div',
      { class: 'toolbar' },
      h(
        'div',
        { class: 'pill-group' },
        pillBtn(txt.filterEasy, growth.easyFlowers.filter((x) => (!f.skillsFlowersVisitedOnly || x.regionVisited) && x.missingPetalsCount <= 1).length, f.skillsFlowerFilter === 'easy', () => { f.skillsFlowerFilter = 'easy'; renderSkills(); }),
        pillBtn(txt.filterAllPending, growth.easyFlowers.filter((x) => !f.skillsFlowersVisitedOnly || x.regionVisited).length, f.skillsFlowerFilter === 'all', () => { f.skillsFlowerFilter = 'all'; renderSkills(); }),
        pillBtn(txt.filterBlue, growth.easyFlowers.filter((x) => (!f.skillsFlowersVisitedOnly || x.regionVisited) && !x.isWhiteFlower).length, f.skillsFlowerFilter === 'blue', () => { f.skillsFlowerFilter = 'blue'; renderSkills(); }),
        pillBtn(txt.filterWhite, growth.easyFlowers.filter((x) => (!f.skillsFlowersVisitedOnly || x.regionVisited) && x.isWhiteFlower).length, f.skillsFlowerFilter === 'white', () => { f.skillsFlowerFilter = 'white'; renderSkills(); }),
      ),
      pillBtn(txt.visitedOnly, null, f.skillsFlowersVisitedOnly, () => { f.skillsFlowersVisitedOnly = !f.skillsFlowersVisitedOnly; renderSkills(); }),
    ),
    filteredFlowers.length
      ? h(
          'div',
          { class: 'lore-grid' },
          filteredFlowers.map((fl) => {
            const vis = isEntityVisible(fl, `codex:flowers:${fl.id}`);
            const key = `codex:flowers:${fl.id}`;
            return h(
              'article',
              { class: `entity-card ${!vis ? 'is-masked' : ''}` },
              h(
                'div',
                { class: 'entity-head' },
                h(
                  'div',
                  {},
                  h('div', { class: `entity-name ${!vis ? 'masked-label' : ''}` }, vis ? fl.name : t().codex.hiddenEntry),
                  h('div', { class: 'entity-sub' }, vis ? fl.mapName : t().summary.hiddenRegionName),
                ),
                h(
                  'div',
                  { style: 'display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end' },
                  h('span', { class: `badge ${fl.isWhiteFlower ? 'flower-badge-white' : 'flower-badge-blue'}` }, fl.isWhiteFlower ? t().codex.whiteBadge : t().codex.blueBadge),
                  h('span', { class: 'badge badge-jade num' }, `+${fl.hpBonusPct}% ${txt.maxHpBonus}`),
                ),
              ),
              vis
                ? [
                    fl.totalPetalsCount > 0
                      ? h(
                          'div',
                          { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;color:var(--text-muted)' },
                          h('div', { class: 'pip-strip', style: 'flex:1' }, fl.childPetals.map((pt) => h('span', { class: `pip-dot ${pt.owned ? 'max' : ''}` }))),
                          h('span', { class: 'mono' }, `${fl.ownedPetalsCount}/${fl.totalPetalsCount}`),
                        )
                      : h('div', { style: 'font-size:13px;color:var(--text-muted)' }, txt.singleFlower),
                    fl.missingPetals?.length
                      ? h('div', { style: 'font-size:13px;color:#efd39c' }, `${txt.missingPetals}: ${fl.missingPetals.map((p) => p.name).join(', ')}`)
                      : null,
                    fl.hint
                      ? h('details', { class: 'hint-drawer' }, h('summary', {}, txt.locationHint), h('p', {}, fl.hint))
                      : null,
                    h(
                      'div',
                      { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:auto' },
                      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => openCodexDetail({ ...fl, extra: t().codex.flowers, region: fl.mapName }, 'flowers') }, t().details),
                      fl.worldRegionId && slot.worldMap
                        ? h('button', { type: 'button', class: 'btn btn-crimson btn-sm', onClick: () => focusMapPin(fl.worldRegionId, fl.mapPinId) }, txt.showOnMap)
                        : null,
                    ),
                  ]
                : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', style: 'align-self:flex-start', onClick: () => { state.revealedKeys.add(key); renderSkills(); } }, t().codex.revealBtn),
            );
          }),
        )
      : h('div', { class: 'empty-state' }, t().noMatches),
  );

  // Banyan Trees (5) & Quick Hand Zhang Hideouts (5)
  const banyanSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-crown'), txt.banyanSectionTitle)),
    h(
      'div',
      { class: 'banyan-split-grid' },
      h(
        'div',
        { class: 'banyan-panel' },
        h('h3', {}, h('span', {}, txt.banyanTreesHead), h('span', { class: 'badge badge-gold num' }, `${banyan.treesDone}/${banyan.treesTotal}`)),
        banyan.trees.map((tr) =>
          h(
            'div',
            { class: `check-item ${tr.done ? 'is-done' : ''}` },
            h(
              'div',
              { class: 'check-item-main' },
              h('strong', {}, tr.name),
              h('span', { class: 'check-item-sub' }, `${tr.bell} · ${tr.hint}`),
            ),
            h(
              'div',
              { class: 'check-item-actions' },
              h('span', { class: `badge ${tr.done ? 'badge-jade' : 'badge-muted'}` }, tr.done ? txt.doneBadge : txt.pendingBadge),
              slot.worldMap ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => focusMapPin(tr.worldRegionId, tr.pinId) }, txt.showOnMap) : null,
            ),
          ),
        ),
      ),
      h(
        'div',
        { class: 'banyan-panel' },
        h('h3', {}, h('span', {}, txt.hideoutsHead), h('span', { class: 'badge badge-jade num' }, `${banyan.hideoutsDone}/${banyan.hideoutsTotal}`)),
        banyan.hideouts.map((hd) =>
          h(
            'div',
            { class: `check-item ${hd.done ? 'is-done' : ''}` },
            h(
              'div',
              { class: 'check-item-main' },
              h('strong', {}, hd.name),
              h('span', { class: 'check-item-sub' }, hd.hint),
            ),
            h(
              'div',
              { class: 'check-item-actions' },
              h('span', { class: `badge ${hd.done ? 'badge-jade' : 'badge-muted'}` }, hd.done ? txt.doneBadge : txt.pendingBadge),
              slot.worldMap ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => focusMapPin(hd.worldRegionId, hd.pinId) }, txt.showOnMap) : null,
            ),
          ),
        ),
        growth.shops?.remainingItems?.length
          ? h(
              'details',
              { class: 'hint-drawer' },
              h('summary', {}, `${txt.shopStockHead} (${growth.shops.remainingItems.length})`),
              h(
                'div',
                { class: 'checklist-list', style: 'margin-top:8px' },
                growth.shops.remainingItems.map((si) => h('div', { class: 'checklist-row' }, h('span', {}, `${si.name} (${si.shopTag})`), h('span', { class: 'badge badge-muted num' }, `×${si.amount}`))),
              ),
            )
          : null,
      ),
    ),
  );

  // World Locks (MapSubsystem)
  const wl = slot.worldLocks;
  let locksSection = null;
  if (wl) {
    const filteredLocks = wl.locks.filter((l) => {
      if (f.skillsLockFilter === 'openable') return l.canOpenNow;
      if (f.skillsLockFilter === 'locked') return !l.unlocked;
      return true;
    });
    locksSection = h(
      'section',
      { class: 'ed-section' },
      h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, svgIcon('ico-lock'), txt.locksTitle), h('span', { class: 'badge badge-muted num' }, `${txt.chestsLabel}: ${slot.exploration?.chestsCount || 0}`)),
      h('p', { style: 'margin:0;font-size:14px;color:var(--text-muted)' }, txt.locksDesc),
      h(
        'div',
        { class: 'pill-group' },
        pillBtn(txt.locksOpenable, wl.canOpenNowCount, f.skillsLockFilter === 'openable', () => { f.skillsLockFilter = 'openable'; renderSkills(); }),
        pillBtn(txt.locksLocked, wl.lockedCount, f.skillsLockFilter === 'locked', () => { f.skillsLockFilter = 'locked'; renderSkills(); }),
        pillBtn(txt.locksAll, wl.total, f.skillsLockFilter === 'all', () => { f.skillsLockFilter = 'all'; renderSkills(); }),
      ),
      filteredLocks.length
        ? h(
            'div',
            { class: 'lock-list' },
            filteredLocks.map((l) => {
              const reqText = l.lockType === 'key'
                ? l.needItems.map((k) => `${k.name} (${k.owned}/${k.needed})`).join(', ')
                : l.needWeapons.map((w) => `${w.name}${w.owned ? ' ✓' : ''}`).join(', ');
              const locStr = l.location ? `${Math.round(l.location.X)}, ${Math.round(l.location.Y)}, ${Math.round(l.location.Z)}` : '';
              return h(
                'div',
                { class: `lock-row ${l.canOpenNow ? 'is-openable' : ''}` },
                h(
                  'div',
                  { class: 'lock-row-main' },
                  h('strong', {}, `${l.regionName} · ${l.blockerLabel}`),
                  h('div', { class: 'lock-row-meta' }, h('span', {}, `${txt.lockRequires}: ${reqText}`), locStr ? h('span', { class: 'mono', style: 'opacity:0.75' }, locStr) : null),
                ),
                h(
                  'div',
                  { class: 'lock-row-actions' },
                  l.canOpenNow
                    ? h('span', { class: 'badge badge-gold' }, txt.lockOpenableBadge)
                    : l.unlocked
                      ? h('span', { class: 'badge badge-jade' }, txt.lockUnlockedBadge)
                      : h('span', { class: 'badge badge-muted' }, txt.lockLockedBadge),
                  l.worldRegionId && slot.worldMap
                    ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => focusMapPin(l.worldRegionId, null) }, txt.showOnMap)
                    : null,
                ),
              );
            }),
          )
        : h('div', { class: 'empty-state' }, f.skillsLockFilter === 'openable' ? txt.lockNoOpenable : txt.lockEmpty),
    );
  }

  clearAndAppend(els.skills, banner, ponrStrip, growthCards, treeSection, flowerSection, banyanSection, locksSection);
}

// --- Interactive SVG World & Region Map Tab ---
const MAP_CAT_COLORS = {
  banyan: '#f6ca78',
  flower: '#69c8ff',
  hideout: '#38b889',
  treasure: '#d9a34a',
  pillar: '#f06d60',
  ribbon: '#ff8fb8',
  gear: '#c9a7ff',
};

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined && v !== false) el.setAttribute(k, String(v));
  }
  return el;
}

function renderMap() {
  const txt = t().map;
  const wm = state.analysis?.slot?.worldMap;
  if (!wm) return;
  const f = state.filters;

  const banner = h(
    'section',
    { class: 'section-banner' },
    bannerImg('overview', '50% 45%'),
    h('div', {}, h('h1', {}, txt.bannerTitle), h('p', {}, txt.bannerDesc)),
    h('div', { class: 'section-banner-meta' }, h('span', { class: 'section-banner-num num' }, `${wm.summary.completedPins} / ${wm.summary.totalPins}`), h('span', { class: 'section-banner-lbl' }, txt.pinsCleared)),
  );

  // World Atlas view
  if (!f.mapRegion) {
    const regionById = new Map(wm.regions.map((r) => [r.id, r]));
    const svg = createSvgEl('svg', { class: 'map-svg', viewBox: '0 0 1000 620', role: 'img', 'aria-label': txt.atlasTitle });
    for (const [a, b] of wm.passages) {
      const ra = regionById.get(a);
      const rb = regionById.get(b);
      if (!ra || !rb) continue;
      svg.append(createSvgEl('line', { x1: ra.sheetPos[0], y1: ra.sheetPos[1], x2: rb.sheetPos[0], y2: rb.sheetPos[1], class: 'atlas-edge' }));
    }
    for (const r of wm.regions) {
      const vis = r.visited || state.spoilerMode === 'all' || state.revealedKeys.has(`mapreg:${r.id}`);
      const g = createSvgEl('g', {
        class: `atlas-node ${r.visited ? 'is-visited' : 'is-locked'}`,
        role: 'button',
        tabindex: '0',
        'aria-label': vis ? r.name : txt.hiddenRegion,
      });
      const openRegion = () => {
        if (!vis) { state.revealedKeys.add(`mapreg:${r.id}`); renderMap(); return; }
        f.mapRegion = r.id;
        mapView.regionId = r.id;
        mapView.scale = 1;
        mapView.tx = 0;
        mapView.ty = 0;
        f.mapSelectedPinId = null;
        renderMap();
      };
      g.addEventListener('click', openRegion);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRegion(); } });

      const [cx, cy] = r.sheetPos;
      g.append(createSvgEl('circle', { cx, cy, r: 34, class: 'atlas-ring' }));
      const numTxt = createSvgEl('text', { x: cx, y: cy + 5, class: 'atlas-label' });
      numTxt.textContent = vis ? `${r.pinsCompleted}/${r.pinsTotal}` : '?';
      g.append(numTxt);
      const nameTxt = createSvgEl('text', { x: cx, y: cy + 53, class: 'atlas-label' });
      nameTxt.textContent = vis ? r.name : txt.hiddenRegion;
      g.append(nameTxt);
      if (vis) {
        const subBits = [];
        if (r.pendingBanyans) subBits.push(`B:${r.pendingBanyans}`);
        if (r.easyFlowersCount) subBits.push(`F:${r.easyFlowersCount}`);
        if (r.openableLocksCount) subBits.push(`L:${r.openableLocksCount}`);
        if (subBits.length) {
          const st = createSvgEl('text', { x: cx, y: cy - 42, class: 'atlas-sublabel', fill: '#f6ca78' });
          st.textContent = subBits.join(' · ');
          g.append(st);
        }
      }
      svg.append(g);
    }

    const regionCards = h(
      'div',
      { class: 'region-grid' },
      wm.regions.map((r) => {
        const vis = r.visited || state.spoilerMode === 'all' || state.revealedKeys.has(`mapreg:${r.id}`);
        return h(
          'button',
          {
            type: 'button',
            class: `region-card ${!r.visited ? 'is-locked' : ''}`,
            onClick: () => {
              if (!vis) { state.revealedKeys.add(`mapreg:${r.id}`); renderMap(); return; }
              f.mapRegion = r.id; mapView.regionId = r.id; mapView.scale = 1; mapView.tx = 0; mapView.ty = 0; f.mapSelectedPinId = null; renderMap();
            },
          },
          h('div', { class: 'region-top' }, h('span', { class: 'mono' }, `#${String(r.order).padStart(2, '0')}`), h('span', { class: 'num' }, vis ? `${r.pinsCompleted}/${r.pinsTotal}` : txt.hiddenRegion)),
          h('div', { class: `region-name ${!vis ? 'masked-label' : ''}` }, vis ? r.name : txt.hiddenRegion),
          h('div', { class: 'meter' }, h('div', { class: `meter-fill ${r.pinsCompleted === r.pinsTotal ? 'jade' : ''}`, style: `width:${vis ? pct(r.pinsCompleted, r.pinsTotal) : 0}%` })),
          vis ? h('div', { class: 'region-foot num' }, h('span', {}, `${txt.bellsLabel} · ${r.bellsCount}`), h('span', {}, `${txt.flowersLabel} · ${r.flowersDone}/${r.flowersTotal}`), h('span', {}, `${txt.bossesLabel} · ${r.bossesDone}/${r.bossesTotal}`)) : null,
        );
      }),
    );

    const atlasStage = h(
      'div',
      { class: 'map-stage' },
      h('div', { class: 'map-toolbar-bar' }, h('strong', {}, txt.atlasTitle), h('span', { style: 'font-size:13px;color:var(--text-dim)' }, txt.atlasHint)),
      h('div', { class: 'map-canvas-wrap', style: 'cursor:default' }, svg),
      h('div', { class: 'map-legend' }, h('span', {}, txt.mapAttribution)),
    );

    clearAndAppend(els.map, banner, atlasStage, regionCards);
    return;
  }

  // Regional Interactive SVG Map
  const region = wm.regions.find((r) => r.id === f.mapRegion) || wm.regions[0];
  if (mapView.regionId !== region.id) {
    mapView.regionId = region.id;
    mapView.scale = 1;
    mapView.tx = 0;
    mapView.ty = 0;
  }

  const allRegionPins = wm.pins.filter((p) => p.regionId === region.id);
  const filteredPins = allRegionPins.filter((p) => {
    if (f.mapPendingOnly && p.completed) return false;
    if (f.mapCategory !== 'all' && p.category !== f.mapCategory) return false;
    return true;
  });

  const selectedPin = f.mapSelectedPinId ? allRegionPins.find((p) => p.id === f.mapSelectedPinId) || null : null;

  const regionChips = h(
    'div',
    { class: 'region-chip-bar' },
    h('button', { type: 'button', class: 'region-chip', onClick: () => { f.mapRegion = null; f.mapSelectedPinId = null; renderMap(); } }, txt.backAtlas),
    wm.regions.map((r) => {
      const vis = r.visited || state.spoilerMode === 'all' || state.revealedKeys.has(`mapreg:${r.id}`);
      return h('button', {
        type: 'button',
        class: `region-chip ${r.id === region.id ? 'is-active' : ''} ${!r.visited ? 'is-locked' : ''}`,
        onClick: () => { if (!vis) state.revealedKeys.add(`mapreg:${r.id}`); f.mapRegion = r.id; mapView.regionId = r.id; mapView.scale = 1; mapView.tx = 0; mapView.ty = 0; f.mapSelectedPinId = null; renderMap(); },
      }, vis ? `${r.name} (${r.pinsCompleted}/${r.pinsTotal})` : `#${r.order} ${txt.hiddenRegion}`);
    }),
  );

  const catKeys = [
    ['all', txt.catAll],
    ['banyan', txt.catBanyan],
    ['flower', txt.catFlower],
    ['hideout', txt.catHideout],
    ['treasure', txt.catTreasure],
    ['pillar', txt.catPillar],
    ['ribbon', txt.catRibbon],
    ['gear', txt.catGear],
  ];

  const filterBar = h(
    'div',
    { class: 'toolbar' },
    h('div', { class: 'pill-group' }, catKeys.map(([ck, cl]) => {
      const cnt = ck === 'all' ? allRegionPins.length : allRegionPins.filter((p) => p.category === ck).length;
      if (ck !== 'all' && cnt === 0) return null;
      return pillBtn(cl, cnt, f.mapCategory === ck, () => { f.mapCategory = ck; renderMap(); });
    })),
    pillBtn(txt.pendingOnly, allRegionPins.filter((p) => !p.completed).length, f.mapPendingOnly, () => { f.mapPendingOnly = !f.mapPendingOnly; renderMap(); }),
  );

  const svg = createSvgEl('svg', { class: 'map-svg', viewBox: '0 0 256 256', role: 'img', 'aria-label': region.name });
  const viewportG = createSvgEl('g', { transform: `translate(${mapView.tx} ${mapView.ty}) scale(${mapView.scale})` });
  for (const d of region.svgPaths || []) {
    viewportG.append(createSvgEl('path', { d, class: 'map-contour' }));
  }

  for (const p of filteredPins) {
    const color = MAP_CAT_COLORS[p.category] || '#efe9df';
    const isSel = selectedPin?.id === p.id;
    const g = createSvgEl('g', {
      class: `map-pin map-cat-${p.category} ${p.completed ? 'is-done' : ''} ${isSel ? 'is-selected' : ''}`,
      transform: `translate(${p.x} ${p.y})`,
      role: 'button',
      tabindex: '0',
      'aria-label': `${p.name} (${p.completed ? txt.pinCompleted : txt.pinPending})`,
    });
    const invScale = 1 / Math.max(0.75, Math.min(2.6, mapView.scale));
    const inner = createSvgEl('g', { transform: `scale(${invScale})` });
    inner.append(createSvgEl('circle', { r: isSel ? 9 : 7, class: 'pin-halo' }));
    inner.append(createSvgEl('circle', { r: isSel ? 5.8 : 4.5, class: 'pin-bg', fill: p.completed ? '#38b889' : color }));
    if (p.completed) {
      const ck = createSvgEl('path', { d: 'M-2.2 0 L-0.6 1.8 L2.4 -1.6', fill: 'none', stroke: '#0b0a0a', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      inner.append(ck);
    }
    g.append(inner);
    g.addEventListener('click', (e) => {
      if (canvasWrap.dataset.dragged === '1') return;
      e.stopPropagation();
      f.mapSelectedPinId = p.id;
      renderMap();
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.mapSelectedPinId = p.id; renderMap(); }
    });
    viewportG.append(g);
  }
  svg.append(viewportG);

  const applyTransform = () => {
    viewportG.setAttribute('transform', `translate(${mapView.tx} ${mapView.ty}) scale(${mapView.scale})`);
    const invScale = 1 / Math.max(0.75, Math.min(2.6, mapView.scale));
    for (const pg of viewportG.querySelectorAll('.map-pin > g')) {
      pg.setAttribute('transform', `scale(${invScale})`);
    }
    zoomLabel.textContent = `${Math.round(mapView.scale * 100)}%`;
  };

  const zoomBy = (factor) => {
    const next = Math.max(0.75, Math.min(4.5, mapView.scale * factor));
    const cx = 128;
    const cy = 128;
    mapView.tx = cx - (cx - mapView.tx) * (next / mapView.scale);
    mapView.ty = cy - (cy - mapView.ty) * (next / mapView.scale);
    mapView.scale = next;
    applyTransform();
  };

  const zoomLabel = h('span', { class: 'mono', style: 'font-size:12.5px;min-width:44px;text-align:center' }, `${Math.round(mapView.scale * 100)}%`);
  const canvasWrap = h('div', { class: 'map-canvas-wrap' }, svg);

  // Cross-browser Pointer Events pan & wheel zoom (no volatile scroll-axis-lock)
  let dragState = null;
  canvasWrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.map-pin')) return;
    canvasWrap.setPointerCapture(e.pointerId);
    canvasWrap.classList.add('is-dragging');
    canvasWrap.dataset.dragged = '0';
    dragState = { id: e.pointerId, startX: e.clientX, startY: e.clientY, origTx: mapView.tx, origTy: mapView.ty };
  });
  canvasWrap.addEventListener('pointermove', (e) => {
    if (!dragState || dragState.id !== e.pointerId) return;
    const rect = canvasWrap.getBoundingClientRect();
    const scaleUnit = 256 / Math.max(1, Math.min(rect.width, rect.height));
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (Math.hypot(dx, dy) > 4) canvasWrap.dataset.dragged = '1';
    mapView.tx = dragState.origTx + dx * scaleUnit;
    mapView.ty = dragState.origTy + dy * scaleUnit;
    applyTransform();
  });
  const endDrag = (e) => {
    if (!dragState || dragState.id !== e.pointerId) return;
    dragState = null;
    canvasWrap.classList.remove('is-dragging');
  };
  canvasWrap.addEventListener('pointerup', endDrag);
  canvasWrap.addEventListener('pointercancel', endDrag);
  canvasWrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.18 : 1 / 1.18);
  }, { passive: false });

  const stage = h(
    'div',
    { class: 'map-stage' },
    h(
      'div',
      { class: 'map-toolbar-bar' },
      h('strong', {}, region.name),
      h(
        'div',
        { style: 'display:flex;align-items:center;gap:6px' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': txt.zoomOut, onClick: () => zoomBy(1 / 1.25) }, '−'),
        zoomLabel,
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': txt.zoomIn, onClick: () => zoomBy(1.25) }, '+'),
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { mapView.scale = 1; mapView.tx = 0; mapView.ty = 0; applyTransform(); } }, txt.resetView),
      ),
    ),
    canvasWrap,
    h(
      'div',
      { class: 'map-legend' },
      catKeys.slice(1).map(([ck, cl]) =>
        h('span', {}, h('span', { class: 'legend-dot', style: `background:${MAP_CAT_COLORS[ck]}` }), cl),
      ),
    ),
  );

  // Sidebar inspector + region summary
  const regionPinList = h(
    'div',
    { class: 'checklist-list', style: 'max-height:240px;overflow-y:auto' },
    filteredPins.slice(0, 40).map((p) =>
      h(
        'button',
        {
          type: 'button',
          class: `loadout-item-btn ${selectedPin?.id === p.id ? 'is-active' : ''}`,
          onClick: () => { f.mapSelectedPinId = p.id; renderMap(); },
        },
        h('span', { style: 'font-weight:600;font-size:13px' }, p.name),
        h('span', { class: `badge ${p.completed ? 'badge-jade' : 'badge-muted'}` }, p.completed ? '✓' : '•'),
      ),
    ),
  );

  const sidebar = h(
    'aside',
    { class: 'map-sidebar' },
    h(
      'div',
      { style: 'display:flex;flex-direction:column;gap:8px' },
      h('h3', {}, txt.regionSummaryTitle),
      h(
        'div',
        { class: 'map-mini-stats' },
        h('div', { class: 'map-mini-stat' }, h('span', {}, txt.bellsLabel), h('strong', { class: 'num' }, String(region.bellsCount))),
        h('div', { class: 'map-mini-stat' }, h('span', {}, txt.chestsLabel), h('strong', { class: 'num' }, String(region.chestsCount))),
        h('div', { class: 'map-mini-stat' }, h('span', {}, txt.bossesLabel), h('strong', { class: 'num' }, `${region.bossesDone}/${region.bossesTotal}`)),
        h('div', { class: 'map-mini-stat' }, h('span', {}, txt.flowersLabel), h('strong', { class: 'num' }, `${region.flowersDone}/${region.flowersTotal}`)),
      ),
    ),
    selectedPin
      ? h(
          'div',
          { class: 'map-pin-card' },
          h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap' }, h('span', { class: 'badge badge-muted' }, selectedPin.categoryLabel), h('span', { class: `badge ${selectedPin.completed ? 'badge-jade' : 'badge-gold'}` }, selectedPin.completed ? txt.pinCompleted : txt.pinPending)),
          h('strong', { style: 'font-size:14.5px;line-height:1.3' }, selectedPin.name),
          h('p', { style: 'margin:0;font-size:13px;color:var(--text-muted);line-height:1.45' }, selectedPin.hint),
          h(
            'div',
            { style: 'display:flex;gap:6px;flex-wrap:wrap' },
            h('a', { href: `https://mapgenie.io/phantom-blade-zero/maps/world?search=${encodeURIComponent(selectedPin.name)}`, target: '_blank', rel: 'noopener noreferrer', class: 'btn btn-ghost btn-sm' }, svgIcon('ico-external'), 'MapGenie'),
            h('a', { href: `https://phantombladezero.wiki.fextralife.com/Search?q=${encodeURIComponent(selectedPin.name)}`, target: '_blank', rel: 'noopener noreferrer', class: 'btn btn-ghost btn-sm' }, svgIcon('ico-external'), 'Wiki'),
          ),
        )
      : h('div', { class: 'empty-state', style: 'font-size:13px;padding:14px' }, txt.selectPinHint),
    filteredPins.length ? regionPinList : h('div', { class: 'empty-state', style: 'font-size:13px' }, t().noMatches),
  );

  clearAndAppend(els.map, banner, regionChips, filterBar, h('div', { class: 'map-shell' }, stage, sidebar));
}

function renderBosses() {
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
      type: 'button', class: 'fight-row', onClick: () => openBossDetail(b),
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

  if (f.bossesSort === 'deaths') filtered = [...filtered].sort((a, b) => b.totalDeaths - a.totalDeaths || a.regionOrder - b.regionOrder);
  else if (f.bossesSort === 'fastest') filtered = [...filtered].sort((a, b) => (a.bestTimeMs ?? 9e9) - (b.bestTimeMs ?? 9e9));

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
        onClick: () => { if (visible) openBossDetail(b); },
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
        onClick: () => { if (visible) openBossDetail(b); },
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

function renderArsenal() {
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

  if (f.arsenalSort === 'level') filtered = [...filtered].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  else if (f.arsenalSort === 'name') filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name));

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
        onClick: () => { if (visible) openEquipmentDetail(item, catData.label); },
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

function renderQuests() {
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
      { class: `quest-row ${q.isRegret ? 'is-regret' : ''}`, onClick: () => openQuestDetail(q) },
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

function renderCodex() {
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
          onClick: () => { if (visible) openCodexDetail(r, f.codexKind); },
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
        onClick: () => { if (visible) openCodexDetail(r, f.codexKind); },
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

function renderInventory() {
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

function renderAchievements() {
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
              onClick: () => { if (vis) openAchievementDetail(a); },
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

function renderHighlightedJson(preEl, jsonString) {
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

async function loadRawJson() {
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
    if (state.compareBase.startsWith('slot:')) params.set('base', state.currentFile), params.set('baseSlot', state.compareBase.slice(5));
    else if (state.compareBase !== '__auto__') params.set('base', state.compareBase);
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
