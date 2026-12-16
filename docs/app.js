import { UI_TEXT } from './lib/i18n.js';
import { parseSaveArrayBuffer, PBZS_BUILD_KEY_HEX, validateKeyHex } from './lib/pbzs-browser.js';
import { analyzeParsedSave } from './lib/analyzer.js';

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

const browserLang = (navigator.language || 'es').toLowerCase().startsWith('es') ? 'es' : 'en';
const initialLang = ['es', 'en'].includes(localStorage.getItem(STORAGE_LANG))
  ? localStorage.getItem(STORAGE_LANG)
  : browserLang;

const state = {
  mode: 'detecting', // 'local' | 'browser'
  catalogs: null,
  parsedBrowserSave: null,
  browserSourceMeta: null,
  files: [],
  currentFile: 'PBZSaveGame.sav',
  currentSlot: null,
  analysis: null,
  sessionDiff: null,
  regretsTimeline: null,
  activeTab: 'summary',
  spoilerMode: initialSpoiler,
  lang: initialLang,
  customKeyHex: validateKeyHex(localStorage.getItem(STORAGE_KEY)) || '',
  revealedKeys: new Set(),
  filters: {
    bossesStatus: 'all',
    bossesView: 'cards',
    bossesSearch: '',
    arsenalCat: 'main-weapon',
    arsenalStatus: 'all',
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
    rawSlot: null,
    rawKey: 'PBZGameSystem',
    rawSearch: '',
  },
};

const els = {
  tabs: [...document.querySelectorAll('[role="tab"]')],
  panels: [...document.querySelectorAll('[role="tabpanel"]')],
  landing: document.getElementById('landing-screen'),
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
  settingsDialog: document.getElementById('settings-dialog'),
  settingsBody: document.getElementById('settings-body'),
  summary: document.getElementById('summary-content'),
  bosses: document.getElementById('bosses-content'),
  arsenal: document.getElementById('arsenal-content'),
  quests: document.getElementById('quests-content'),
  codex: document.getElementById('codex-content'),
  inventory: document.getElementById('inventory-content'),
  achievements: document.getElementById('achievements-content'),
  raw: document.getElementById('raw-content'),
};

function t() {
  return UI_TEXT[state.lang] || UI_TEXT.es;
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style') node.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else {
      node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(
      typeof child === 'string' || typeof child === 'number'
        ? document.createTextNode(String(child))
        : child,
    );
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

function clearAndAppend(container, ...nodes) {
  container.replaceChildren(...nodes.flat().filter(Boolean));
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
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const rem = (totalSec % 60).toFixed(1).padStart(4, '0');
  return mins > 0 ? `${mins}m ${rem}s` : `${totalSec.toFixed(2)}s`;
}

function formatSaveDate(str) {
  if (!str) return '—';
  const m = String(str).match(/^(\d{4})\.(\d{2})\.(\d{2})-(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) return str;
  return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}:${m[6]}`;
}

function pct(cur, total) {
  if (!total) return 0;
  return Math.min(100, Math.round((cur / total) * 100));
}

function showError(msg) {
  if (!msg) {
    els.errorBanner.hidden = true;
    els.errorBanner.textContent = '';
    return;
  }
  els.errorBanner.textContent = msg;
  els.errorBanner.hidden = false;
}

// Safari fallback for <dialog closedby="any">
function enableDialogLightDismissFallback(dialog) {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    });
  }
}
[els.detailDialog, els.searchDialog, els.settingsDialog].forEach(enableDialogLightDismissFallback);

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
  document.getElementById('settings-close-btn').textContent = txt.close;
  document.getElementById('search-title').textContent = txt.searchModal.title;
  document.getElementById('settings-title').textContent = txt.settingsModal.title;
  els.globalSearchInput.placeholder = txt.searchModal.placeholder;

  const spoilerLabels = { strict: txt.spoilerStrict, visited: txt.spoilerVisited, all: txt.spoilerAll };
  for (const btn of els.spoilerBtns) {
    btn.textContent = spoilerLabels[btn.dataset.spoiler];
    btn.setAttribute('aria-pressed', state.spoilerMode === btn.dataset.spoiler ? 'true' : 'false');
  }
  for (const btn of els.langBtns) {
    btn.setAttribute('aria-pressed', state.lang === btn.dataset.lang ? 'true' : 'false');
  }
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const [, key] = el.dataset.i18n.split('.');
    if (txt.tabs[key]) el.textContent = txt.tabs[key];
  }
}

// Accessible Tabs
function activateTab(tabName, moveFocus = false) {
  state.activeTab = tabName;
  const targetId = `tab-${tabName}`;
  for (const tab of els.tabs) {
    const selected = tab.id === targetId;
    tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    tab.tabIndex = selected ? 0 : -1;
    if (selected && moveFocus) {
      tab.focus();
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  for (const panel of els.panels) {
    const isTarget = panel.id === `panel-${tabName}`;
    if (isTarget) {
      panel.removeAttribute('hidden');
      panel.tabIndex = 0;
    } else {
      panel.setAttribute('hidden', 'until-found');
      panel.removeAttribute('tabindex');
    }
  }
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
    if (nextIdx !== null) {
      e.preventDefault();
      activateTab(els.tabs[nextIdx].id.replace('tab-', ''), true);
    }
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

function pillBtn(label, count, pressed, onClick) {
  return h(
    'button',
    { type: 'button', class: 'pill', 'aria-pressed': pressed ? 'true' : 'false', onClick },
    count !== null && count !== undefined ? `${label} (${count})` : label,
  );
}

// Detail Drawer
function openDetailDrawer({ kicker, title, rows, wikiQuery }) {
  const dTxt = t().drawer;
  els.detailKicker.textContent = kicker;
  els.detailTitle.textContent = title;

  const kvGrid = h(
    'div',
    { class: 'highlights-grid' },
    rows.map(([k, v]) =>
      h('div', { class: 'hl-metric' }, h('div', { class: 'hl-label' }, k), h('div', { class: 'hl-val' }, v)),
    ),
  );

  const wikiUrl = `https://phantombladezero.wiki.fextralife.com/Search?q=${encodeURIComponent(wikiQuery)}`;
  const mapUrl = `https://mapgenie.io/phantom-blade-zero/maps/world?search=${encodeURIComponent(wikiQuery)}`;

  const extRow = h(
    'div',
    { style: 'display:flex;flex-wrap:wrap;gap:8px;padding-top:8px;border-top:1px solid var(--border)' },
    h('a', { href: wikiUrl, target: '_blank', rel: 'noopener noreferrer', class: 'btn btn-ghost' }, svgIcon('ico-external'), dTxt.wikiBtn),
    h('a', { href: mapUrl, target: '_blank', rel: 'noopener noreferrer', class: 'btn btn-ghost' }, svgIcon('ico-external'), dTxt.mapBtn),
  );

  clearAndAppend(els.detailBody, kvGrid, extRow);
  els.detailDialog.showModal();
}

// Settings Dialog
function openSettingsDialog() {
  const sTxt = t().settingsModal;
  const input = h('input', {
    type: 'text',
    value: state.customKeyHex,
    placeholder: sTxt.aesPlaceholder,
    class: 'mono',
    style: 'width:100%',
  });
  const msgEl = h('div', { class: 'entity-sub' });

  const body = h(
    'div',
    { style: 'display:flex;flex-direction:column;gap:14px' },
    h(
      'div',
      { style: 'display:flex;flex-direction:column;gap:6px' },
      h('strong', {}, sTxt.aesTitle),
      h('p', { style: 'margin:0;color:var(--text-muted);font-size:12.5px' }, sTxt.aesDesc),
      input,
      h(
        'div',
        { style: 'display:flex;flex-wrap:wrap;gap:8px;margin-top:4px' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-crimson',
            onClick: () => {
              const raw = input.value.trim();
              if (!raw) {
                state.customKeyHex = '';
                localStorage.removeItem(STORAGE_KEY);
                msgEl.textContent = sTxt.keySaved;
                return;
              }
              const valid = validateKeyHex(raw);
              if (!valid) {
                msgEl.textContent = sTxt.keyInvalid;
                return;
              }
              state.customKeyHex = valid;
              localStorage.setItem(STORAGE_KEY, valid);
              msgEl.textContent = sTxt.keySaved;
            },
          },
          sTxt.saveKeyBtn,
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-ghost',
            onClick: () => {
              input.value = '';
              state.customKeyHex = '';
              localStorage.removeItem(STORAGE_KEY);
              msgEl.textContent = sTxt.keySaved;
            },
          },
          sTxt.resetKeyBtn,
        ),
      ),
      msgEl,
    ),
    h(
      'div',
      { style: 'display:flex;flex-wrap:wrap;gap:8px;padding-top:12px;border-top:1px solid var(--border)' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-ghost',
          onClick: () => {
            state.revealedKeys.clear();
            renderAll();
            els.settingsDialog.close();
          },
        },
        sTxt.spoilersResetBtn,
      ),
      state.analysis?.slot
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn-ghost',
              onClick: async (e) => {
                const s = state.analysis.slot.summary;
                const lines = [
                  `# Phantom Blade Zero — ${s.slotName}`,
                  `- ${t().summary.completionTitle}: **${s.overallCompletionPct}%**`,
                  `- ${t().summary.playtime}: ${formatDuration(s.gameTimeSeconds)}`,
                  `- ${t().summary.deaths}: ${s.diedTimes}`,
                  ...s.progressBars.map((p) => `- ${p.label}: ${p.current} / ${p.total}`),
                ];
                await navigator.clipboard.writeText(lines.join('\n'));
                e.currentTarget.textContent = `${t().copied} ✓`;
              },
            },
            sTxt.exportMdBtn,
          )
        : null,
    ),
  );

  clearAndAppend(els.settingsBody, body);
  els.settingsDialog.showModal();
}

// Ctrl+K Global Quick Search
function openQuickSearch() {
  if (!state.analysis?.slot) return;
  els.globalSearchInput.value = '';
  renderQuickSearchResults('');
  els.searchDialog.showModal();
  els.globalSearchInput.focus();
}

function renderQuickSearchResults(query) {
  const q = query.trim().toLowerCase();
  if (!q) {
    clearAndAppend(els.globalSearchResults, h('div', { class: 'empty-state' }, t().searchModal.empty));
    return;
  }

  const { slot, global } = state.analysis;
  const hits = [];

  for (const b of slot.bosses.rows) {
    if (!isEntityVisible(b, `boss:${b.bossId}`)) continue;
    if (`${b.name} ${b.mapName}`.toLowerCase().includes(q)) {
      hits.push({
        label: b.name,
        meta: `${t().tabs.bosses} · ${b.mapName}`,
        onPick: () => {
          state.filters.bossesSearch = b.name;
          renderBosses();
          activateTab('bosses', false);
          els.searchDialog.close();
        },
      });
    }
  }

  for (const catKey of ['main-weapon', 'phantom-weapon', 'accessory']) {
    const cat = slot.equipment[catKey];
    for (const item of cat.items) {
      if (!isEntityVisible(item, `eq:${item.id}`)) continue;
      if (`${item.name} ${item.id}`.toLowerCase().includes(q)) {
        hits.push({
          label: item.name,
          meta: `${cat.label} · ${item.owned ? t().arsenal.owned : t().arsenal.missing}`,
          onPick: () => {
            state.filters.arsenalCat = catKey;
            state.filters.arsenalSearch = item.name;
            renderArsenal();
            activateTab('arsenal', false);
            els.searchDialog.close();
          },
        });
      }
    }
  }

  for (const quest of slot.quests.quests) {
    if (`${quest.displayName} ${quest.typeLabel}`.toLowerCase().includes(q)) {
      hits.push({
        label: quest.displayName,
        meta: `${t().tabs.quests} · ${quest.typeLabel}`,
        onPick: () => {
          state.filters.questsSearch = quest.displayName;
          renderQuests();
          activateTab('quests', false);
          els.searchDialog.close();
        },
      });
    }
  }

  for (const e of global.codex.enemies) {
    if (!isEntityVisible(e, `codex:enemies:${e.id}`)) continue;
    if (`${e.name} ${e.mapName}`.toLowerCase().includes(q)) {
      hits.push({
        label: e.name,
        meta: `${t().tabs.codex} · ${e.mapName}`,
        onPick: () => {
          state.filters.codexKind = 'enemies';
          state.filters.codexSearch = e.name;
          renderCodex();
          activateTab('codex', false);
          els.searchDialog.close();
        },
      });
    }
  }

  const top = hits.slice(0, 20);
  if (top.length === 0) {
    clearAndAppend(els.globalSearchResults, h('div', { class: 'empty-state' }, '—'));
    return;
  }

  clearAndAppend(
    els.globalSearchResults,
    top.map((hit) =>
      h(
        'button',
        { type: 'button', class: 'search-hit', onClick: hit.onPick },
        h('span', { style: 'font-weight:600' }, hit.label),
        h('span', { class: 'entity-sub' }, hit.meta),
      ),
    ),
  );
}

// Shareable PNG Card Generator (1200x630, spoiler-free)
async function generateShareCardPng() {
  if (!state.analysis?.slot) return;
  const s = state.analysis.slot.summary;
  const txt = t().summary;

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#07080b';
  ctx.fillRect(0, 0, 1200, 630);

  const loadImg = (src) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  const [heroImg, favImg] = await Promise.all([loadImg('./assets/hero-wuxia.png'), loadImg('./assets/favicon.png')]);
  if (heroImg) {
    ctx.drawImage(heroImg, 0, 0, 1200, 630);
    const grad = ctx.createLinearGradient(0, 0, 1050, 0);
    grad.addColorStop(0, 'rgba(7,8,11,0.97)');
    grad.addColorStop(0.58, 'rgba(7,8,11,0.88)');
    grad.addColorStop(1, 'rgba(7,8,11,0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 630);
  }

  // Crimson frame accents
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 1152, 582);
  ctx.strokeStyle = '#e03e3e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(24, 68);
  ctx.lineTo(24, 24);
  ctx.lineTo(68, 24);
  ctx.stroke();

  if (favImg) ctx.drawImage(favImg, 56, 54, 48, 48);

  ctx.fillStyle = '#98a3b6';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('PHANTOM BLADE ZERO · SAVE PROGRESS CARD', 120, 84);

  ctx.fillStyle = '#eef1f7';
  ctx.font = '700 46px "Cinzel", Georgia, serif';
  ctx.fillText(s.currentMapName.toUpperCase(), 56, 175);

  ctx.fillStyle = '#e5a94c';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText(`${txt.cycle} ${s.cycleDisplay} · ${s.difficultyLabel}`, 56, 214);

  // Stats row
  const stats = [
    [txt.playtime, formatDuration(s.gameTimeSeconds)],
    [txt.deaths, String(s.diedTimes)],
    [t().bosses.defeated, `${state.analysis.slot.bosses.defeatedCount} / ${state.analysis.slot.bosses.totalCatalogBosses}`],
    [txt.daysRemaining, s.remainingDays !== null ? `${s.remainingDays} / 66` : '—'],
  ];
  stats.forEach(([lbl, val], i) => {
    const x = 56 + i * 235;
    ctx.fillStyle = '#667085';
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(lbl.toUpperCase(), x, 315);
    ctx.fillStyle = '#eef1f7';
    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.fillText(val, x, 355);
  });

  if (s.nemesis) {
    ctx.fillStyle = '#98a3b6';
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${txt.nemesis}: ${s.nemesis.name} (${s.nemesis.deaths} ${t().bosses.deaths.toLowerCase()})`, 56, 445);
  }
  if (s.fastestKill) {
    ctx.fillText(`${txt.fastestKill}: ${s.fastestKill.name} (${formatMs(s.fastestKill.bestTimeMs)})`, 56, 480);
  }

  // Completion Ring on bottom-right
  const cx = 1045;
  const cy = 460;
  const r = 74;
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#e03e3e';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * s.overallCompletionPct) / 100);
  ctx.stroke();

  ctx.fillStyle = '#eef1f7';
  ctx.textAlign = 'center';
  ctx.font = '700 36px "Cinzel", Georgia, serif';
  ctx.fillText(`${s.overallCompletionPct}%`, cx, cy + 12);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#667085';
  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillText('iggykimi.github.io/pbz-save-analyzer', 56, 572);

  const link = document.createElement('a');
  link.download = `pbz-progress-${s.slotName}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function renderLanding() {
  const txt = t().landing;
  els.landing.hidden = false;
  els.panelsContainer.hidden = true;
  els.quickSearchBtn.hidden = true;
  els.sharePngBtn.hidden = true;

  const copyBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      onClick: async (e) => {
        await navigator.clipboard.writeText(txt.wherePath);
        e.currentTarget.textContent = `${t().copied} ✓`;
      },
    },
    txt.copyPath,
  );

  clearAndAppend(
    els.landing,
    h(
      'div',
      { class: 'landing-hero' },
      h('div', { class: 'landing-eyebrow' }, txt.eyebrow),
      h('h1', { class: 'landing-title' }, txt.title),
      h('p', { class: 'landing-desc' }, txt.desc),
      h(
        'div',
        { class: 'dropzone-row' },
        h('div', {}, h('strong', {}, txt.dropPrompt), h('div', { class: 'entity-sub', style: 'margin-top:4px' }, txt.spoilerNote)),
        h(
          'div',
          { style: 'display:flex;flex-wrap:wrap;gap:10px' },
          h('button', { type: 'button', class: 'btn btn-crimson', onClick: () => els.fileUpload.click() }, txt.pickBtn),
          h('button', { type: 'button', class: 'btn btn-ghost', onClick: loadDemoSave }, txt.demoBtn),
        ),
      ),
    ),
    h(
      'div',
      { class: 'path-helper' },
      h('strong', {}, txt.whereTitle),
      h('div', { class: 'path-code-row' }, h('code', {}, txt.wherePath), copyBtn),
    ),
  );
}

function buildCompletionRing(percent, label) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, percent)) / 100) * circumference;

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('class', 'ring-svg');
  svg.setAttribute('viewBox', '0 0 108 108');

  const track = document.createElementNS(svgNs, 'circle');
  track.setAttribute('class', 'ring-track');
  track.setAttribute('cx', '54');
  track.setAttribute('cy', '54');
  track.setAttribute('r', String(radius));

  const prog = document.createElementNS(svgNs, 'circle');
  prog.setAttribute('class', 'ring-prog');
  prog.setAttribute('cx', '54');
  prog.setAttribute('cy', '54');
  prog.setAttribute('r', String(radius));
  prog.setAttribute('stroke-dasharray', String(circumference));
  prog.setAttribute('stroke-dashoffset', String(offset));

  svg.append(track, prog);

  return h(
    'div',
    { class: 'ring-card' },
    h('div', { class: 'ring-wrap' }, svg, h('span', { class: 'ring-num num' }, `${percent}%`)),
    h('span', { class: 'ring-caption' }, label),
  );
}

async function scanTimeMachineBackups(container) {
  const txt = t().summary;
  clearAndAppend(container, h('div', { class: 'entity-sub' }, txt.timeMachineLoading));
  try {
    const res = await fetch(`/api/regrets-timeline?lang=${state.lang}`);
    const data = await res.json();
    if (!data.available || !data.regrets?.length) {
      clearAndAppend(container, h('div', { class: 'entity-sub' }, '—'));
      return;
    }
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
          ? h('span', { style: 'color:#72eab6' }, `${txt.timeMachineFound} ${r.lastSalvageBackup.file} (${formatSaveDate(r.lastSalvageBackup.dateTime)})`)
          : h('span', { style: 'color:var(--text-muted)' }, txt.timeMachineNone),
      ),
    ),
  );
}

function renderSummary() {
  const txt = t().summary;
  const { slot } = state.analysis;
  if (!slot) return;
  const s = slot.summary;

  // Segmented 22-pip (3 days per pip = 66 days) Lifespan Seal
  const litPips = s.remainingDays !== null ? Math.ceil((s.remainingDays / 66) * 22) : 0;
  const lifespanSeal = s.remainingDays !== null
    ? h(
        'div',
        { class: 'lifespan-seal' },
        h('div', { class: 'lifespan-head' }, h('span', {}, txt.daysRemaining), h('span', { class: 'mono' }, `${s.remainingDays} / 66 ${txt.daysLeftUnit}`)),
        h(
          'div',
          { class: 'lifespan-segments' },
          Array.from({ length: 22 }, (_, i) =>
            h('span', { class: `life-pip ${i < litPips ? (s.remainingDays <= 15 ? 'danger' : 'alive') : ''}` }),
          ),
        ),
      )
    : null;

  const hero = h(
    'section',
    { class: 'hero-banner' },
    h(
      'div',
      {},
      h(
        'div',
        { class: 'hero-kicker' },
        h('span', { class: 'badge badge-crimson' }, `${txt.cycle} ${s.cycleDisplay} · ${s.difficultyLabel}`),
        s.lastSaveActorId ? h('span', { class: 'mono' }, `${txt.checkpoint}: ${s.lastSaveActorId}`) : null,
        h('span', {}, formatSaveDate(s.dateTime)),
      ),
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

  // Compact Regrets Strip + Time Machine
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
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-ghost btn-sm',
                  onClick: () => {
                    tmBox.hidden = false;
                    scanTimeMachineBackups(tmBox);
                  },
                },
                svgIcon('ico-clock'),
                txt.timeMachineBtn,
              )
            : null,
        ),
        h(
          'div',
          { class: 'regret-chips' },
          regrets.map((q) =>
            h(
              'button',
              {
                type: 'button',
                class: 'regret-chip-btn',
                onClick: () => {
                  state.filters.questsStatus = 'regret';
                  renderQuests();
                  activateTab('quests', false);
                },
              },
              `${q.displayName} · ${q.isFailed ? t().quests.failedBadge : t().quests.lockedBadge}`,
            ),
          ),
        ),
        tmBox,
      )
    : h(
        'section',
        { class: 'action-strip is-clean' },
        h('strong', {}, txt.noRegretsTitle),
        h('span', { style: 'color:var(--text-muted);font-size:12.5px' }, txt.noRegretsDesc),
      );

  // Optional Session Diff Strip (when local backups available)
  let sessionStrip = null;
  if (state.sessionDiff?.available && state.sessionDiff.diff) {
    const d = state.sessionDiff.diff;
    if (d.playtimeDeltaSec > 0 || d.newBosses.length > 0 || d.newEquipment.length > 0 || d.newQuestsCompleted.length > 0) {
      sessionStrip = h(
        'section',
        { class: 'session-strip' },
        h('strong', {}, `${txt.sessionDiffTitle} (${state.sessionDiff.baseFile})`),
        h(
          'div',
          { style: 'display:flex;flex-wrap:wrap;gap:12px;color:var(--text-muted)' },
          h('span', { class: 'mono' }, `+${formatDuration(d.playtimeDeltaSec)}`),
          d.newBosses.length ? h('span', { class: 'badge badge-jade' }, `+${d.newBosses.length} ${txt.sessionNewBosses}`) : null,
          d.newEquipment.length ? h('span', { class: 'badge badge-gold' }, `+${d.newEquipment.length} ${txt.sessionNewGear}`) : null,
          d.newQuestsCompleted.length ? h('span', { class: 'badge badge-muted' }, `+${d.newQuestsCompleted.length} ${txt.sessionNewQuests}`) : null,
        ),
      );
    }
  }

  // Combat Highlights (open editorial metrics, no nested containers)
  const highlightsSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.highlightsTitle)),
    h(
      'div',
      { class: 'highlights-grid' },
      h(
        'div',
        { class: 'hl-metric is-accent' },
        h('div', { class: 'hl-label' }, txt.nemesis),
        h('div', { class: 'hl-val' }, s.nemesis ? s.nemesis.name : '—'),
        h('div', { class: 'hl-sub num' }, s.nemesis ? `${s.nemesis.deaths} ${t().bosses.deaths.toLowerCase()} · ${s.nemesis.mapName}` : '—'),
      ),
      h(
        'div',
        { class: 'hl-metric is-jade' },
        h('div', { class: 'hl-label' }, txt.fastestKill),
        h('div', { class: 'hl-val num' }, s.fastestKill ? formatMs(s.fastestKill.bestTimeMs) : '—'),
        h('div', { class: 'hl-sub' }, s.fastestKill ? s.fastestKill.name : '—'),
      ),
      h('div', { class: 'hl-metric' }, h('div', { class: 'hl-label' }, txt.bossDeaths), h('div', { class: 'hl-val num' }, String(s.bossDeaths))),
      h('div', { class: 'hl-metric' }, h('div', { class: 'hl-label' }, txt.worldDeaths), h('div', { class: 'hl-val num' }, String(s.worldDeaths))),
    ),
  );

  // Campaign Regions (progress bar strictly matches Bosses done/total!)
  const regionCards = slot.regionProgress.map((r) => {
    const visible = isRegionVisible(r);
    const bossPct = pct(r.bosses.done, r.bosses.total);
    return h(
      'button',
      {
        type: 'button',
        class: `region-card ${!r.visited ? 'is-locked' : ''}`,
        onClick: () => {
          if (visible) {
            state.filters.codexRegion = r.id;
            renderCodex();
            activateTab('codex', false);
          }
        },
      },
      h(
        'div',
        { class: 'region-top' },
        h('span', { class: 'mono' }, `#${String(r.order).padStart(2, '0')}`),
        h('span', { class: 'num' }, visible ? `${r.bosses.done}/${r.bosses.total} ${txt.bossesShort}` : txt.unvisited),
      ),
      h('div', { class: `region-name ${!visible ? 'masked-blur' : ''}` }, visible ? r.name : txt.hiddenRegionName),
      h('div', { class: 'meter' }, h('div', { class: `meter-fill ${bossPct === 100 ? 'jade' : ''}`, style: `width:${visible ? bossPct : 0}%` })),
      visible
        ? h(
            'div',
            { class: 'region-foot num' },
            h('span', {}, `${r.flowers.done}/${r.flowers.total} ${txt.flowersShort}`),
            h('span', {}, `${r.fogZones} ${txt.fogShort}`),
          )
        : null,
    );
  });

  const journeySection = h(
    'section',
    { class: 'ed-section' },
    h(
      'div',
      { class: 'ed-head' },
      h('h2', { class: 'ed-title' }, txt.journeyTitle),
      h('span', { class: 'badge badge-muted num' }, `${s.visitedRegionCount} / ${s.totalRegionCount}`),
    ),
    h('div', { class: 'region-grid' }, regionCards),
  );

  // Actionable Cleanup Checklist (Visited regions only -> 100% spoiler-free!)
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
              h('strong', { style: 'font-size:13px' }, `#${String(c.order).padStart(2, '0')} · ${c.regionName}`),
              h(
                'div',
                { class: 'cleanup-tags' },
                c.missingBosses > 0 ? h('span', { class: 'badge badge-crimson num' }, `${c.missingBosses} ${txt.bossesShort}`) : null,
                c.missingFlowers > 0 ? h('span', { class: 'badge badge-gold num' }, `${c.missingFlowers} ${txt.flowersShort}`) : null,
                c.missingBooks > 0 ? h('span', { class: 'badge badge-muted num' }, `${c.missingBooks} ${txt.booksShort}`) : null,
              ),
            ),
          ),
        )
      : h('div', { class: 'empty-state' }, txt.cleanupAllClear),
  );

  // Category Progress Bento
  const bentoSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.categoriesTitle)),
    h(
      'div',
      { class: 'bento-grid' },
      s.progressBars.map((p) => {
        const percent = pct(p.current, p.total);
        return h(
          'button',
          {
            type: 'button',
            class: 'bento-tile',
            onClick: () => {
              if (p.id === 'main-weapons') state.filters.arsenalCat = 'main-weapon';
              if (p.id === 'phantom-edges') state.filters.arsenalCat = 'phantom-weapon';
              if (p.id === 'accessories') state.filters.arsenalCat = 'accessory';
              if (p.id === 'codex-enemies') state.filters.codexKind = 'enemies';
              if (p.id === 'books') state.filters.codexKind = 'books';
              if (p.id === 'flowers') state.filters.codexKind = 'flowers';
              renderAll();
              activateTab(p.tab, false);
            },
          },
          h('div', { class: 'bento-top' }, h('span', { style: 'font-weight:600;font-size:13px' }, p.label), h('span', { class: 'mono', style: 'font-size:12px;color:var(--text-muted)' }, `${p.current}/${p.total}`)),
          h('div', { class: 'meter' }, h('div', { class: `meter-fill ${percent === 100 ? 'jade' : ''}`, style: `width:${percent}%` })),
        );
      }),
    ),
  );

  clearAndAppend(els.summary, hero, regretStrip, sessionStrip, highlightsSection, journeySection, cleanupSection, bentoSection);
}

function openBossDetail(b) {
  const txt = t().bosses;
  const rows = [
    [txt.region, b.mapName],
    [txt.status, b.defeated ? txt.defeated : (b.attempted ? txt.attempted : txt.pending)],
    [txt.kills, String(b.totalKills)],
    [txt.deaths, String(b.totalDeaths)],
    [txt.bestTime, formatMs(b.bestTimeMs)],
    [t().drawer.idLabel, b.bossId],
  ];
  for (const rec of b.records) {
    rows.push([rec.difficultyLabel, `${rec.killCount}W / ${rec.deathCount}D (${formatMs(rec.bestTimeMs)})`]);
  }
  openDetailDrawer({ kicker: txt.title, title: b.name, rows, wikiQuery: b.name });
}

function renderBosses() {
  const txt = t().bosses;
  const { bosses } = state.analysis.slot;
  const f = state.filters;
  const q = f.bossesSearch.trim().toLowerCase();

  const banner = h(
    'section',
    { class: 'section-banner bosses-bg' },
    h('h1', {}, txt.title),
    h('p', {}, txt.bannerDesc),
  );

  const maxDeaths = Math.max(1, ...(bosses.topHardestBosses || []).map((x) => x.deaths));
  const chartSection = bosses.topHardestBosses?.length
    ? h(
        'section',
        { class: 'ed-section' },
        h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.topChartTitle)),
        h(
          'div',
          { class: 'boss-chart' },
          bosses.topHardestBosses.map((b) =>
            h(
              'div',
              { class: 'chart-row' },
              h('span', { style: 'font-weight:600' }, b.name),
              h('div', { class: 'chart-track' }, h('div', { class: 'chart-fill', style: `width:${pct(b.deaths, maxDeaths)}%` })),
              h('span', { class: 'mono', style: 'font-size:12px;color:var(--text-muted)' }, `${b.deaths} ${txt.deaths.toLowerCase()} · ${formatMs(b.bestTimeMs)}`),
            ),
          ),
        ),
      )
    : null;

  const filtered = bosses.rows.filter((b) => {
    const visible = isEntityVisible(b, `boss:${b.bossId}`);
    if (f.bossesStatus === 'defeated' && !b.defeated) return false;
    if (f.bossesStatus === 'pending' && b.defeated) return false;
    if (q) {
      if (!visible) return false;
      if (!`${b.name} ${b.bossId} ${b.mapName}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h(
      'div',
      { class: 'pill-group' },
      pillBtn(txt.all, bosses.rows.length, f.bossesStatus === 'all', () => { f.bossesStatus = 'all'; renderBosses(); }),
      pillBtn(txt.onlyDefeated, bosses.defeatedCount, f.bossesStatus === 'defeated', () => { f.bossesStatus = 'defeated'; renderBosses(); }),
      pillBtn(txt.onlyMissing, bosses.rows.length - bosses.defeatedCount, f.bossesStatus === 'pending', () => { f.bossesStatus = 'pending'; renderBosses(); }),
    ),
    h(
      'div',
      { class: 'search-row' },
      h(
        'div',
        { class: 'segmented' },
        h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': f.bossesView === 'cards' ? 'true' : 'false', onClick: () => { f.bossesView = 'cards'; renderBosses(); } }, txt.viewCards),
        h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': f.bossesView === 'table' ? 'true' : 'false', onClick: () => { f.bossesView = 'table'; renderBosses(); } }, txt.viewTable),
      ),
      h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.bossesSearch, onInput: (e) => { f.bossesSearch = e.target.value; renderBosses(); } }),
    ),
  );

  let bodyEl;
  if (filtered.length === 0) {
    bodyEl = h('div', { class: 'empty-state' }, '—');
  } else if (f.bossesView === 'table') {
    const rows = filtered.map((b) => {
      const key = `boss:${b.bossId}`;
      const visible = isEntityVisible(b, key);
      const regionVis = state.spoilerMode === 'all' || b.regionVisited;
      const statusBadge = b.defeated
        ? h('span', { class: 'badge badge-jade' }, txt.defeated)
        : b.attempted
          ? h('span', { class: 'badge badge-gold' }, txt.attempted)
          : h('span', { class: 'badge badge-muted' }, txt.pending);
      const diffText = b.records.length > 0 ? b.records.map((r) => `${r.difficultyLabel} (${r.killCount}W/${r.deathCount}D)`).join(', ') : '—';

      return h(
        'tr',
        { class: b.defeated ? '' : 'row-dim' },
        h('th', { scope: 'row' }, visible ? b.name : h('span', {}, h('span', { class: 'masked-blur' }, txt.hiddenTitle), ' ', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { state.revealedKeys.add(key); renderBosses(); } }, txt.revealBtn))),
        h('td', {}, regionVis ? b.mapName : t().summary.hiddenRegionName),
        h('td', {}, statusBadge),
        h('td', {}, diffText),
        h('td', { class: 'num' }, String(b.totalKills)),
        h('td', { class: 'num' }, String(b.totalDeaths)),
        h('td', { class: 'num' }, formatMs(b.bestTimeMs)),
      );
    });
    bodyEl = buildTable(txt.title, [txt.boss, txt.region, txt.status, txt.difficulty, txt.kills, txt.deaths, txt.bestTime], rows, `--label-2:"${txt.region}";--label-3:"${txt.status}";--label-4:"${txt.difficulty}";--label-5:"${txt.kills}";--label-6:"${txt.deaths}";--label-7:"${txt.bestTime}";`);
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
      { style: 'display:flex;flex-direction:column;gap:22px' },
      groups.map((grp) => {
        const regVis = state.spoilerMode === 'all' || grp.visited;
        const doneCount = grp.items.filter((x) => x.defeated).length;
        const cards = grp.items.map((b) => {
          const key = `boss:${b.bossId}`;
          const visible = isEntityVisible(b, key);
          const statusBadge = b.defeated
            ? h('span', { class: 'badge badge-jade' }, txt.defeated)
            : b.attempted
              ? h('span', { class: 'badge badge-gold' }, txt.attempted)
              : h('span', { class: 'badge badge-muted' }, txt.pending);

          return h(
            'article',
            {
              class: `entity-card ${b.defeated ? 'is-done' : ''} ${!visible ? 'is-masked' : 'is-clickable'}`,
              onClick: () => { if (visible) openBossDetail(b); },
            },
            h(
              'div',
              { class: 'entity-head' },
              h(
                'div',
                {},
                h('div', { class: `entity-name ${!visible ? 'masked-blur' : ''}` }, visible ? b.name : txt.hiddenTitle),
                h('div', { class: 'entity-sub' }, visible ? (b.records[0]?.difficultyLabel || grp.name) : txt.hiddenSub),
              ),
              visible
                ? statusBadge
                : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(key); renderBosses(); } }, txt.revealBtn),
            ),
            h('div', { class: 'entity-stats num' }, h('span', {}, `${txt.kills}: ${b.totalKills}`), h('span', {}, `${txt.deaths}: ${b.totalDeaths}`), h('span', {}, `${txt.bestTime}: ${formatMs(b.bestTimeMs)}`)),
          );
        });

        return h(
          'div',
          { class: 'region-group' },
          h('div', { class: 'region-group-head' }, h('h3', { class: `region-group-title ${!regVis ? 'masked-blur' : ''}` }, regVis ? grp.name : t().summary.hiddenRegionName), h('span', { class: 'badge badge-muted num' }, `${doneCount} / ${grp.items.length}`)),
          h('div', { class: 'entity-grid' }, cards),
        );
      }),
    );
  }

  clearAndAppend(els.bosses, banner, chartSection, h('section', { class: 'ed-section' }, toolbar, bodyEl));
}

function openEquipmentDetail(item, catLabel) {
  const txt = t().arsenal;
  openDetailDrawer({
    kicker: catLabel,
    title: item.name,
    wikiQuery: item.name,
    rows: [
      [t().drawer.idLabel, item.id],
      [txt.level, `${item.owned ? item.level : 0} / ${item.maxLevel}`],
      [txt.soulTemper, item.snapSoul ? '✓' : '—'],
      [txt.cycle, item.acquiredCycle !== null ? `${txt.cycle} ${item.acquiredCycle + 1}` : '—'],
      [t().drawer.acquiredLabel, item.acquiredAt ? formatSaveDate(item.acquiredAt) : '—'],
    ],
  });
}

function renderArsenal() {
  const txt = t().arsenal;
  const { equipment } = state.analysis.slot;
  const f = state.filters;
  const catData = equipment[f.arsenalCat];
  const q = f.arsenalSearch.trim().toLowerCase();

  const banner = h('section', { class: 'section-banner arsenal-bg' }, h('h1', {}, txt.bannerTitle), h('p', {}, txt.bannerDesc));

  const filtered = catData.items.filter((item) => {
    const key = `eq:${item.id}`;
    const visible = isEntityVisible(item, key);
    if (f.arsenalStatus === 'owned' && !item.owned) return false;
    if (f.arsenalStatus === 'missing' && item.owned) return false;
    if (q) {
      if (!visible) return false;
      if (!`${item.name} ${item.id}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const catPills = h(
    'div',
    { class: 'pill-group' },
    [
      ['main-weapon', txt.mainWeapon],
      ['phantom-weapon', txt.phantomWeapon],
      ['accessory', txt.accessory],
    ].map(([catKey, label]) => {
      const c = equipment[catKey];
      return pillBtn(label, `${c.ownedCount}/${c.totalCount}`, f.arsenalCat === catKey, () => { f.arsenalCat = catKey; renderArsenal(); });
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
    h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.arsenalSearch, onInput: (e) => { f.arsenalSearch = e.target.value; renderArsenal(); } }),
  );

  const cards = filtered.map((item) => {
    const key = `eq:${item.id}`;
    const visible = isEntityVisible(item, key);
    const lvlPct = item.owned && item.maxLevel > 0 ? pct(item.level, item.maxLevel) : 0;

    return h(
      'article',
      {
        class: `entity-card ${item.owned ? 'is-done' : ''} ${!visible ? 'is-masked' : 'is-clickable'}`,
        onClick: () => { if (visible) openEquipmentDetail(item, catData.label); },
      },
      h(
        'div',
        { class: 'entity-head' },
        h('div', {}, h('div', { class: `entity-name ${!visible ? 'masked-blur' : ''}` }, visible ? item.name : txt.hiddenName), h('div', { class: 'entity-sub mono' }, visible ? item.id : '???')),
        visible
          ? (item.owned ? h('span', { class: 'badge badge-jade' }, txt.owned) : h('span', { class: 'badge badge-muted' }, txt.missing))
          : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(key); renderArsenal(); } }, txt.revealBtn),
      ),
      h('div', { class: 'meter' }, h('div', { class: `meter-fill ${lvlPct === 100 ? 'gold' : 'jade'}`, style: `width:${lvlPct}%` })),
      h('div', { class: 'entity-stats num' }, h('span', {}, `${txt.level}: ${item.owned ? item.level : '—'} / ${item.maxLevel}`), item.snapSoul ? h('span', { class: 'badge badge-gold' }, `${txt.soulTemper} ✓`) : h('span', {}, item.acquiredCycle !== null ? `${txt.cycle} ${item.acquiredCycle + 1}` : '—')),
    );
  });

  clearAndAppend(els.arsenal, banner, h('section', { class: 'ed-section' }, h('div', { class: 'toolbar' }, catPills, rightControls), cards.length ? h('div', { class: 'entity-grid' }, cards) : h('div', { class: 'empty-state' }, '—')));
}

function renderQuests() {
  const txt = t().quests;
  const { quests } = state.analysis.slot;
  const f = state.filters;
  const qSearch = f.questsSearch.trim().toLowerCase();

  const filtered = quests.quests.filter((q) => {
    if (f.questsType !== 'all' && q.type !== f.questsType) return false;
    if (f.questsStatus === 'regret' && !q.isRegret) return false;
    if (f.questsStatus === 'started' && q.completion !== 'QC_Started') return false;
    if (f.questsStatus === 'succeeded' && q.completion !== 'QC_Succeded') return false;
    if (qSearch && !`${q.displayName} ${q.shortName} ${q.typeLabel}`.toLowerCase().includes(qSearch)) return false;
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
    h(
      'select',
      { 'aria-label': txt.allTypes, onChange: (e) => { f.questsType = e.target.value; renderQuests(); } },
      [
        ['all', txt.allTypes],
        ['Main', state.lang === 'es' ? 'Principal' : 'Main Story'],
        ['Branch', state.lang === 'es' ? 'Historia Secundaria' : 'Side Tale'],
        ['Simple', state.lang === 'es' ? 'Secundaria' : 'Side Quest'],
        ['Collect', state.lang === 'es' ? 'Colección' : 'Collection'],
      ].map(([val, label]) => h('option', { value: val, selected: f.questsType === val }, label)),
    ),
    h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.questsSearch, onInput: (e) => { f.questsSearch = e.target.value; renderQuests(); } }),
  );

  const renderQuestCard = (q) => {
    let badge;
    if (q.isFailed) badge = h('span', { class: 'badge badge-crimson' }, txt.failedBadge);
    else if (q.hasLockedBranch) badge = h('span', { class: 'badge badge-crimson' }, txt.lockedBadge);
    else if (q.completion === 'QC_Started') badge = h('span', { class: 'badge badge-gold' }, txt.activeBadge);
    else badge = h('span', { class: 'badge badge-jade' }, txt.okBadge);

    const branchEls = q.branches.map((b) => {
      let cls = '';
      let st = b.branchType;
      if (b.branchType === 'BranchCompleted') { cls = 'ok'; st = txt.branchOk; }
      else if (b.branchType === 'BranchActivating') { cls = 'active'; st = txt.branchActive; }
      else if (b.branchType === 'BranchLocked') { cls = 'locked'; st = txt.branchLocked; }
      else if (b.branchType === 'None') { st = txt.branchNone; }
      return h('span', { class: `branch-node ${cls}` }, h('span', { class: 'branch-dot' }), `${txt.branchPrefix} ${b.branchId}: ${st}`);
    });

    return h(
      'article',
      { class: `quest-card ${q.isRegret ? 'is-regret' : ''}` },
      h('div', { class: 'entity-head' }, h('div', {}, h('div', { class: 'entity-name' }, q.displayName), h('div', { class: 'entity-sub' }, `${q.typeLabel} · ${q.lastDirtyTime ? formatSaveDate(q.lastDirtyTime) : '—'}`)), badge),
      branchEls.length ? h('div', { class: 'branch-timeline' }, branchEls) : null,
    );
  };

  const tutorialDrawer = quests.tutorials.length
    ? h('details', { class: 'tutorial-drawer' }, h('summary', {}, `${txt.tutorialsTitle} (${quests.tutorials.length})`), h('div', { class: 'quest-grid', style: 'margin-top:12px' }, quests.tutorials.map(renderQuestCard)))
    : null;

  clearAndAppend(els.quests, h('div', { class: 'toolbar' }, statusPills, controls), filtered.length ? h('div', { class: 'quest-grid' }, filtered.map(renderQuestCard)) : h('div', { class: 'empty-state' }, '—'), tutorialDrawer);
}

function renderCodex() {
  const txt = t().codex;
  const { global, slot } = state.analysis;
  const f = state.filters;
  const q = f.codexSearch.trim().toLowerCase();

  let sourceRows = [];
  if (f.codexKind === 'enemies') {
    sourceRows = global.codex.enemies.map((e) => ({ id: e.id, name: e.name, regionId: e.ownMapId, region: e.mapName, regionOrder: e.regionOrder, regionVisited: e.regionVisited, extra: e.enemyTypeLabel, owned: e.discovered }));
  } else if (f.codexKind === 'books') {
    sourceRows = slot.literature.books.items.map((b) => ({ id: b.id, name: b.name, regionId: b.ownMapId, region: b.mapName, regionOrder: b.regionOrder, regionVisited: b.regionVisited, extra: txt.books, owned: b.owned }));
  } else if (f.codexKind === 'pages') {
    sourceRows = slot.literature.pages.items.map((p) => ({ id: p.id, name: p.name, regionId: p.ownMapId, region: p.mapName, regionOrder: p.regionOrder, regionVisited: p.regionVisited, extra: p.parentId || txt.pages, owned: p.owned }));
  } else if (f.codexKind === 'flowers') {
    sourceRows = slot.literature.flowers.items.map((fl) => ({ id: fl.id, name: fl.name, regionId: fl.ownMapId, region: fl.mapName, regionOrder: fl.regionOrder, regionVisited: fl.regionVisited, extra: txt.flowers, owned: fl.owned }));
  } else {
    sourceRows = slot.literature.petals.items.map((pt) => ({ id: pt.id, name: pt.name, regionId: pt.ownMapId, region: pt.mapName, regionOrder: pt.regionOrder, regionVisited: pt.regionVisited, extra: pt.parentId || txt.petals, owned: pt.owned }));
  }

  const filtered = sourceRows.filter((r) => {
    const key = `codex:${f.codexKind}:${r.id}`;
    const visible = isEntityVisible(r, key);
    if (f.codexStatus === 'owned' && !r.owned) return false;
    if (f.codexStatus === 'missing' && r.owned) return false;
    if (f.codexRegion !== 'all' && r.regionId !== f.codexRegion) return false;
    if (q) {
      if (!visible) return false;
      if (!`${r.name} ${r.id} ${r.region} ${r.extra}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const kindPills = h(
    'div',
    { class: 'pill-group' },
    pillBtn(txt.enemies, `${global.codex.discoveredCount}/${global.codex.total}`, f.codexKind === 'enemies', () => { f.codexKind = 'enemies'; renderCodex(); }),
    pillBtn(txt.books, `${slot.literature.books.ownedCount}/${slot.literature.books.total}`, f.codexKind === 'books', () => { f.codexKind = 'books'; renderCodex(); }),
    pillBtn(txt.pages, `${slot.literature.pages.ownedCount}/${slot.literature.pages.total}`, f.codexKind === 'pages', () => { f.codexKind = 'pages'; renderCodex(); }),
    pillBtn(txt.flowers, `${slot.literature.flowers.ownedCount}/${slot.literature.flowers.total}`, f.codexKind === 'flowers', () => { f.codexKind = 'flowers'; renderCodex(); }),
    pillBtn(txt.petals, `${slot.literature.petals.ownedCount}/${slot.literature.petals.total}`, f.codexKind === 'petals', () => { f.codexKind = 'petals'; renderCodex(); }),
  );

  const rightControls = h(
    'div',
    { class: 'search-row' },
    h(
      'div',
      { class: 'pill-group' },
      pillBtn(txt.all, sourceRows.length, f.codexStatus === 'all', () => { f.codexStatus = 'all'; renderCodex(); }),
      pillBtn(txt.owned, sourceRows.filter((x) => x.owned).length, f.codexStatus === 'owned', () => { f.codexStatus = 'owned'; renderCodex(); }),
      pillBtn(txt.missing, sourceRows.filter((x) => !x.owned).length, f.codexStatus === 'missing', () => { f.codexStatus = 'missing'; renderCodex(); }),
    ),
    h('input', { type: 'search', placeholder: txt.searchPlaceholder, value: f.codexSearch, onInput: (e) => { f.codexSearch = e.target.value; renderCodex(); } }),
  );

  const regionStrip = h(
    'div',
    { class: 'region-grid' },
    h('button', { type: 'button', class: `region-card ${f.codexRegion === 'all' ? 'is-active' : ''}`, onClick: () => { f.codexRegion = 'all'; renderCodex(); } }, h('div', { class: 'region-top' }, h('span', {}, '★'), h('span', { class: 'num' }, String(sourceRows.length))), h('div', { class: 'region-name' }, txt.allRegions)),
    slot.regionProgress.map((r) => {
      const regVis = isRegionVisible(r);
      const countInReg = sourceRows.filter((x) => x.regionId === r.id);
      if (countInReg.length === 0) return null;
      const doneInReg = countInReg.filter((x) => x.owned).length;
      return h(
        'button',
        {
          type: 'button',
          class: `region-card ${f.codexRegion === r.id ? 'is-active' : ''} ${!regVis ? 'is-locked' : ''}`,
          onClick: () => { if (regVis) { f.codexRegion = f.codexRegion === r.id ? 'all' : r.id; renderCodex(); } },
        },
        h('div', { class: 'region-top' }, h('span', { class: 'mono' }, `#${String(r.order).padStart(2, '0')}`), h('span', { class: 'num' }, `${doneInReg}/${countInReg.length}`)),
        h('div', { class: `region-name ${!regVis ? 'masked-blur' : ''}` }, regVis ? r.name : t().summary.hiddenRegionName),
      );
    }),
  );

  const cards = filtered.map((r) => {
    const key = `codex:${f.codexKind}:${r.id}`;
    const visible = isEntityVisible(r, key);
    const regVis = state.spoilerMode === 'all' || r.regionVisited;

    return h(
      'article',
      {
        class: `entity-card ${r.owned ? 'is-done' : ''} ${!visible ? 'is-masked' : 'is-clickable'}`,
        onClick: () => {
          if (visible) {
            openDetailDrawer({
              kicker: r.extra,
              title: r.name,
              wikiQuery: r.name,
              rows: [[t().drawer.idLabel, r.id], [t().drawer.regionLabel, r.region], [t().bosses.status, r.owned ? txt.owned : txt.missing]],
            });
          }
        },
      },
      h(
        'div',
        { class: 'entity-head' },
        h('div', {}, h('div', { class: `entity-name ${!visible ? 'masked-blur' : ''}` }, visible ? r.name : txt.hiddenEntry), h('div', { class: 'entity-sub' }, `${r.extra} · ${regVis ? r.region : t().summary.hiddenRegionName}`)),
        visible
          ? (r.owned ? h('span', { class: 'badge badge-jade' }, txt.owned) : h('span', { class: 'badge badge-muted' }, txt.missing))
          : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: (e) => { e.stopPropagation(); state.revealedKeys.add(key); renderCodex(); } }, txt.revealBtn),
      ),
    );
  });

  clearAndAppend(els.codex, h('div', { class: 'toolbar' }, kindPills, rightControls), regionStrip, cards.length ? h('div', { class: 'entity-grid' }, cards) : h('div', { class: 'empty-state' }, '—'));
}

function renderInventory() {
  const txt = t().inventory;
  const { inventory, medicines } = state.analysis.slot;
  const f = state.filters;
  const q = f.invSearch.trim().toLowerCase();

  const groups = ['all', ...new Set(inventory.entries.map((e) => e.group))];
  const groupLabelMap = new Map(inventory.entries.map((e) => [e.group, e.groupLabel]));

  const filtered = inventory.entries.filter((e) => {
    if (f.invGroup !== 'all' && e.group !== f.invGroup) return false;
    if (q && !`${e.name} ${e.id} ${e.groupLabel}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const medsSection = medicines.length
    ? h(
        'section',
        { class: 'ed-section', style: 'border-top:0;padding-top:0' },
        h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.medicinesTitle)),
        h(
          'div',
          { class: 'highlights-grid' },
          medicines.map((m) => h('div', { class: 'hl-metric is-jade' }, h('div', { class: 'hl-label' }, `${txt.level} ${m.currentLevel}`), h('div', { class: 'hl-val' }, m.name), h('div', { class: 'hl-sub num' }, `${txt.uses}: ${m.currentTime} / ${m.maxTime}`))),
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
      h('th', { scope: 'row' }, e.name, h('span', { class: 'entity-sub mono', style: 'display:block' }, e.id)),
      h('td', {}, e.groupLabel),
      h('td', { class: 'num' }, String(e.currentAmount)),
      h('td', { class: 'num' }, String(e.maxAmount)),
      h('td', {}, e.firstAddTime ? formatSaveDate(e.firstAddTime) : '—'),
    ),
  );

  clearAndAppend(
    els.inventory,
    medsSection,
    h('section', { class: 'ed-section' }, toolbar, filtered.length ? buildTable(txt.item, [txt.item, txt.category, txt.current, txt.max, txt.firstSeen], rows, `--label-2:"${txt.category}";--label-3:"${txt.current}";--label-4:"${txt.max}";--label-5:"${txt.firstSeen}";`) : h('div', { class: 'empty-state' }, '—')),
  );
}

function renderAchievements() {
  const txt = t().achievements;
  const { achievements } = state.analysis.global;

  const unlockedSection = h(
    'section',
    { class: 'ed-section', style: 'border-top:0;padding-top:0' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, `${txt.unlockedTitle} (${achievements.unlockedCount})`)),
    achievements.unlockedIds.length
      ? h('div', { class: 'branch-timeline' }, achievements.unlockedIds.map((id) => h('span', { class: 'branch-node ok mono' }, h('span', { class: 'branch-dot' }), id)))
      : h('div', { class: 'empty-state' }, txt.emptyUnlocked),
  );

  const rows = achievements.counters.map((c) =>
    h('tr', {}, h('th', { scope: 'row', class: 'mono' }, c.id), h('td', { class: 'num' }, String(c.count)), h('td', { style: 'font-size:12px;color:var(--text-muted)' }, c.elements.length ? c.elements.join(', ') : '—')),
  );

  const countersSection = h(
    'section',
    { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('h2', { class: 'ed-title' }, txt.countersTitle)),
    rows.length ? buildTable(txt.countersTitle, [txt.id, txt.count, txt.elements], rows, `--label-2:"${txt.count}";--label-3:"${txt.elements}";`) : h('div', { class: 'empty-state' }, txt.emptyCounters),
  );

  clearAndAppend(els.achievements, unlockedSection, countersSection);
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
      span.className = 'j-key';
      span.textContent = match[1];
      fragment.append(span, document.createTextNode(match[2]));
    } else if (match[1] !== undefined) {
      span.className = 'j-str';
      span.textContent = full;
      fragment.append(span);
    } else if (match[3] !== undefined) {
      span.className = 'j-bool';
      span.textContent = full;
      fragment.append(span);
    } else {
      span.className = 'j-num';
      span.textContent = full;
      fragment.append(span);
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
  const targetSlot = state.filters.rawSlot && allSlots.includes(state.filters.rawSlot)
    ? state.filters.rawSlot
    : state.analysis.selectedSlotName || allSlots[0];
  state.filters.rawSlot = targetSlot;

  let dataObj = null;
  let slotKeys = [];

  if (state.parsedBrowserSave) {
    const s = state.parsedBrowserSave.slots.get(targetSlot);
    const doc = s?.document;
    if (doc && typeof doc === 'object') {
      slotKeys = Object.keys(doc);
      dataObj = state.filters.rawKey !== '*' && Object.prototype.hasOwnProperty.call(doc, state.filters.rawKey) ? doc[state.filters.rawKey] : doc;
    } else {
      dataObj = s?.rawText ?? null;
    }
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
    h('button', { type: 'button', class: 'btn btn-ghost', onClick: async (e) => { await navigator.clipboard.writeText(jsonText); e.currentTarget.textContent = `${t().copied} ✓`; } }, txt.copyJson),
  );

  const pre = h('pre', { class: 'json-viewer' });
  renderHighlightedJson(pre, jsonText);
  clearAndAppend(els.raw, toolbar, pre);
}

function updateTabBadges() {
  const { slot, global } = state.analysis;
  if (!slot) return;
  document.getElementById('badge-summary').textContent = `${slot.summary.overallCompletionPct}%`;
  document.getElementById('badge-bosses').textContent = `${slot.bosses.defeatedCount}/${slot.bosses.totalCatalogBosses}`;
  const eqOwned = slot.equipment['main-weapon'].ownedCount + slot.equipment['phantom-weapon'].ownedCount + slot.equipment.accessory.ownedCount;
  const eqTotal = slot.equipment['main-weapon'].totalCount + slot.equipment['phantom-weapon'].totalCount + slot.equipment.accessory.totalCount;
  document.getElementById('badge-arsenal').textContent = `${eqOwned}/${eqTotal}`;

  const qBadge = document.getElementById('badge-quests');
  if (slot.quests.regretCount > 0) {
    qBadge.textContent = `! ${slot.quests.regretCount}`;
    qBadge.classList.add('is-alert');
  } else {
    qBadge.textContent = `${slot.quests.succeededCount}/${slot.quests.total}`;
    qBadge.classList.remove('is-alert');
  }

  document.getElementById('badge-codex').textContent = `${global.codex.discoveredCount}/${global.codex.total}`;
  document.getElementById('badge-inventory').textContent = String(slot.inventory.activeCount);
  document.getElementById('badge-achievements').textContent = String(global.achievements.unlockedCount);
}

function renderAll() {
  updateStaticChrome();
  if (!state.analysis) {
    renderLanding();
    return;
  }

  els.landing.hidden = true;
  els.panelsContainer.hidden = false;
  els.slotSelectorWrap.hidden = false;
  els.quickSearchBtn.hidden = false;
  els.sharePngBtn.hidden = false;

  clearAndAppend(
    els.slotSelect,
    state.analysis.slots.map((s) => h('option', { value: s.name, selected: s.name === state.analysis.selectedSlotName }, `${s.name} · ${s.mapDisplay} · ${formatDuration(s.gameTimeSeconds)}`)),
  );

  const src = state.analysis.source;
  const txt = t();
  els.sourceLabel.textContent = src.type === 'upload'
    ? `· ${txt.uploadSourcePrefix}: ${src.name} (${Math.round(src.size / 1024)} KB)`
    : `· ${txt.localSourcePrefix}: ${src.file} (${Math.round(src.size / 1024)} KB)`;

  updateTabBadges();
  renderSummary();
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
    ['equipment', 'equipment.json'],
    ['items', 'items.json'],
    ['bossDifficulties', 'bossDifficulties.json'],
    ['codexEnemies', 'codexEnemies.json'],
    ['codexBooks', 'codexBooks.json'],
    ['codexMemories', 'codexMemories.json'],
    ['codexMaps', 'codexMaps.json'],
    ['translations', 'translations.json'],
  ];
  const entries = await Promise.all(
    files.map(async ([key, file]) => {
      const res = await fetch(`./catalogs/${file}`);
      if (!res.ok) throw new Error(`Failed loading catalog ${file}`);
      return [key, await res.json()];
    }),
  );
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
    const res = await fetch(`/api/session-diff?target=${encodeURIComponent(state.currentFile)}&lang=${state.lang}`);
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
  renderAll();
}

async function handleSaveFileUpload(fileObj) {
  showError('');
  const ab = await fileObj.arrayBuffer();
  await ensureBrowserCatalogs();
  const parsed = await parseSaveArrayBuffer(ab, state.customKeyHex || PBZS_BUILD_KEY_HEX);
  state.parsedBrowserSave = parsed;
  state.browserSourceMeta = { type: 'upload', name: fileObj.name, size: ab.byteLength };
  state.sessionDiff = null;
  state.regretsTimeline = null;
  state.revealedKeys.clear();
  await reanalyzeBrowserSave(null);
}

function loadDemoSave() {
  showError('');
  ensureBrowserCatalogs().then(() => {
    const demoSlots = new Map();
    demoSlots.set('__Advanced__', {
      name: '__Advanced__',
      uncompressedSize: 1000,
      compressedSize: 500,
      document: {
        Codex: {
          DiscoveredEnemies: [
            '/PBZCombatAsset/ActorData/Mobs/055_ZuoShang_Young/BP_Monster_ZuoShang_Young_Tutorial.BP_Monster_ZuoShang_Young_Tutorial_C',
            '/PBZCombatAsset/ActorData/Mobs/054_ZuoShang/BP_Monster_ZuoShang.BP_Monster_ZuoShang_C',
          ],
        },
      },
    });
    demoSlots.set('__Achievements__', {
      name: '__Achievements__',
      uncompressedSize: 400,
      compressedSize: 200,
      document: {
        UnlockedIds: ['ACH_001', 'ACH_002'],
        Counters: { __ACH_046_Accessory: 2 },
        CompletedElements: { __ACH_046_Accessory: ['AC_ActHit', 'AC_Attack'] },
      },
    });
    demoSlots.set('AutoSave0', {
      name: 'AutoSave0',
      uncompressedSize: 12000,
      compressedSize: 4000,
      document: {
        PBZGameSystem: {
          DateTimeString: '2026.12.16-20.00.00',
          CurrentCycleGameTime: 11420,
          CycleCount: 0,
          DifficultModeByte: 2,
          CurrentLevelName: 'PBZ_XiGu_WP',
          LastSaveActorID: 'Bell_XG_002',
        },
        PBZDeathMeta: { DiedTimes: 14 },
        Player: { Dust: 18400, RemainingDays: 61 },
        BellManager: { ActivateBellIDs: ['Bell_XG_001', 'Bell_XG_002'], UnLockBigMapMaskWidgetNames: ['XiGu'] },
        MapSubsystem: { UnLockMaskInfos: { XiGu: { 0: ['Fog_1', 'Fog_2', 'Fog_3'] } } },
        BossRecord: {
          BP_Monster_ZuoShang: { Records: { '0_2': { AttemptCount: 1, KillCount: 1, BestTimeMs: 145200 } } },
          BP_Monster_PengMeng_Axe: { Records: { '0_2': { AttemptCount: 5, KillCount: 1, BestTimeMs: 118400 } } },
        },
        Inventory: {
          MainWeaponInfos: { Tang: { AcquiredCycle: 0 } },
          ShaChiWeaponInfo: { BrutalAxe: { ShaChiWeaponLevel: 3, AcquiredCycle: 0 } },
          AccessoryInfos: { AC_ActHit: { CurrentLevel: 0 }, AC_Attack: { CurrentLevel: 0 } },
          MedicineInfos: { Hulu: { CurrentLevel: 1, CurrentTime: 3, MaxTime: 3 } },
          InventoryInfos: { Item_001: { CurrentAmount: 2, MaxAmount: 2 }, F_02001: { CurrentAmount: 1, MaxAmount: 1 } },
        },
        Narrative: {
          NarrativeSavedQuests: [
            { QuestClass: '/Game/PBZstory/PBZQuest/Main/MainCh1-ShiXinCun.MainCh1-ShiXinCun_C', QuestCompletion: 'EQuestCompletion::QC_Started', QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchActivating', DirtyTime: '2026.12.16-19.55.00' }] },
            { QuestClass: '/Game/PBZstory/PBZQuest/Simple/JianXiYiShi.JianXiYiShi_C', QuestCompletion: 'EQuestCompletion::QC_Succeded', QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchCompleted', DirtyTime: '2026.12.16-19.30.00' }] },
          ],
        },
      },
    });
    state.parsedBrowserSave = { version: 3, slotCount: 3, slots: demoSlots };
    state.browserSourceMeta = { type: 'upload', name: 'Demo_Save.sav', size: 12400 };
    state.revealedKeys.clear();
    reanalyzeBrowserSave('AutoSave0');
  });
}

// Listeners
for (const btn of els.spoilerBtns) {
  btn.addEventListener('click', () => {
    state.spoilerMode = btn.dataset.spoiler;
    localStorage.setItem(STORAGE_SPOILER, state.spoilerMode);
    renderAll();
  });
}

for (const btn of els.langBtns) {
  btn.addEventListener('click', async () => {
    state.lang = btn.dataset.lang;
    localStorage.setItem(STORAGE_LANG, state.lang);
    updateStaticChrome();
    if (state.parsedBrowserSave) await reanalyzeBrowserSave(state.currentSlot);
    else if (state.analysis && state.mode === 'local') await fetchLocalAnalysis({ file: state.currentFile, slot: state.currentSlot });
    else renderLanding();
  });
}

els.fileSelect.addEventListener('change', async (e) => {
  state.currentFile = e.target.value;
  state.regretsTimeline = null;
  state.revealedKeys.clear();
  try { await fetchLocalAnalysis({ file: state.currentFile }); } catch (err) { showError(err.message); }
});

els.slotSelect.addEventListener('change', async (e) => {
  try {
    if (state.parsedBrowserSave) await reanalyzeBrowserSave(e.target.value);
    else await fetchLocalAnalysis({ file: state.currentFile, slot: e.target.value });
  } catch (err) { showError(err.message); }
});

els.reloadBtn.addEventListener('click', async () => {
  try {
    await loadLocalFilesList();
    await fetchLocalAnalysis({ file: state.currentFile, slot: state.currentSlot });
  } catch (err) { showError(err.message); }
});

els.quickSearchBtn.addEventListener('click', openQuickSearch);
els.sharePngBtn.addEventListener('click', generateShareCardPng);
els.settingsBtn.addEventListener('click', openSettingsDialog);
els.globalSearchInput.addEventListener('input', (e) => renderQuickSearchResults(e.target.value));

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openQuickSearch();
  }
});

els.fileUpload.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try { await handleSaveFileUpload(file); } catch (err) { showError(err.message); } finally { e.target.value = ''; }
});

window.addEventListener('dragover', (e) => { e.preventDefault(); els.dropOverlay.hidden = false; });
window.addEventListener('dragleave', (e) => { if (e.relatedTarget === null) els.dropOverlay.hidden = true; });
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  els.dropOverlay.hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  try { await handleSaveFileUpload(file); } catch (err) { showError(err.message); }
});

// Register PWA Service Worker
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Boot
(async () => {
  updateStaticChrome();
  try {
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
  } catch {
    // Pure browser / GitHub Pages mode
  }

  state.mode = 'browser';
  els.sourceLabel.textContent = `· ${t().noLocalSource}`;
  renderLanding();
})();
