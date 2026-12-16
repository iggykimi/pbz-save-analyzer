import { UI_TEXT } from './lib/i18n.js';
import { parseSaveArrayBuffer } from './lib/pbzs-browser.js';
import { analyzeParsedSave } from './lib/analyzer.js';

const STORAGE_SPOILER = 'pbz_spoiler_mode';
const STORAGE_LANG = 'pbz_lang';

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
  activeTab: 'summary',
  spoilerMode: initialSpoiler, // 'strict' | 'visited' | 'all'
  lang: initialLang,           // 'es' | 'en'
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
  exportBtn: document.getElementById('export-btn'),
  fileUpload: document.getElementById('file-upload'),
  dropOverlay: document.getElementById('drop-overlay'),
  errorBanner: document.getElementById('error-banner'),
  spoilerBtns: [...document.querySelectorAll('[data-spoiler]')],
  langBtns: [...document.querySelectorAll('[data-lang]')],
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

// Spoiler visibility helpers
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

// Apply i18n to static chrome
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
  document.getElementById('ui-export-txt').textContent = txt.exportMd;
  document.getElementById('ui-drop-text').textContent = txt.dropOverlay;

  const spoilerLabels = {
    strict: txt.spoilerStrict,
    visited: txt.spoilerVisited,
    all: txt.spoilerAll,
  };
  for (const btn of els.spoilerBtns) {
    const mode = btn.dataset.spoiler;
    btn.textContent = spoilerLabels[mode];
    btn.setAttribute('aria-pressed', state.spoilerMode === mode ? 'true' : 'false');
  }
  for (const btn of els.langBtns) {
    btn.setAttribute('aria-pressed', state.lang === btn.dataset.lang ? 'true' : 'false');
  }

  for (const el of document.querySelectorAll('[data-i18n]')) {
    const [, key] = el.dataset.i18n.split('.');
    if (txt.tabs[key]) el.textContent = txt.tabs[key];
  }
}

// Accessible Tabs (modern-web-guidance compliant)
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
  if (tabName === 'raw' && state.analysis) {
    loadRawJson();
  }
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
  panel.addEventListener('beforematch', () => {
    activateTab(panel.id.replace('panel-', ''), false);
  });
}

function buildTable(captionText, headers, rows, cssLabelsVarStyle) {
  const table = h(
    'table',
    { class: 'data-table', style: cssLabelsVarStyle },
    h('caption', { style: 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)' }, captionText),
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

function renderLanding() {
  const txt = t().landing;
  els.landing.hidden = false;
  els.panelsContainer.hidden = true;
  els.exportBtn.hidden = true;

  const copyBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      onClick: async (e) => {
        await navigator.clipboard.writeText(txt.wherePath);
        e.currentTarget.textContent = t().copied + ' ✓';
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
        { class: 'dropzone-card' },
        h(
          'div',
          {},
          h('strong', {}, txt.dropPrompt),
          h('div', { class: 'entity-sub', style: 'margin-top:4px' }, txt.spoilerNote),
        ),
        h(
          'div',
          { class: 'dropzone-actions' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-crimson',
              onClick: () => els.fileUpload.click(),
            },
            txt.pickBtn,
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-ghost',
              onClick: loadDemoSave,
            },
            txt.demoBtn,
          ),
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
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, percent)) / 100) * circumference;

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('class', 'ring-svg');
  svg.setAttribute('viewBox', '0 0 112 112');

  const track = document.createElementNS(svgNs, 'circle');
  track.setAttribute('class', 'ring-track');
  track.setAttribute('cx', '56');
  track.setAttribute('cy', '56');
  track.setAttribute('r', String(radius));

  const prog = document.createElementNS(svgNs, 'circle');
  prog.setAttribute('class', 'ring-prog');
  prog.setAttribute('cx', '56');
  prog.setAttribute('cy', '56');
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

function renderSummary() {
  const txt = t().summary;
  const { slot } = state.analysis;
  if (!slot) return;
  const s = slot.summary;

  // Lifespan meter (66 days total in PBZ lore)
  const daysPct = s.remainingDays !== null ? Math.min(100, Math.round((s.remainingDays / 66) * 100)) : 0;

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
        { class: 'hero-meta-row' },
        h('div', { class: 'hero-stat' }, h('span', { class: 'hero-stat-label' }, txt.playtime), h('span', { class: 'hero-stat-val num' }, formatDuration(s.gameTimeSeconds))),
        h('div', { class: 'hero-stat' }, h('span', { class: 'hero-stat-label' }, txt.deaths), h('span', { class: 'hero-stat-val num' }, String(s.diedTimes))),
        h('div', { class: 'hero-stat' }, h('span', { class: 'hero-stat-label' }, txt.dust), h('span', { class: 'hero-stat-val num' }, s.dust.toLocaleString(state.lang === 'es' ? 'es-ES' : 'en-US'))),
      ),
      s.remainingDays !== null
        ? h(
            'div',
            { class: 'lifespan-bar' },
            h('div', { class: 'lifespan-head' }, h('span', {}, txt.daysRemaining), h('span', { class: 'mono' }, `${s.remainingDays} / 66`)),
            h('div', { class: 'meter' }, h('div', { class: 'meter-fill gold', style: `width:${daysPct}%` })),
          )
        : null,
    ),
    buildCompletionRing(s.overallCompletionPct, txt.completionTitle),
  );

  // Highlights 2-column row
  const regrets = slot.quests.quests.filter((q) => q.isRegret);
  const regretCard = regrets.length > 0
    ? h(
        'section',
        { class: 'panel-card alert-panel' },
        h('div', { class: 'card-title-row' }, h('h2', { class: 'card-title' }, `${txt.regretsTitle} (${regrets.length})`)),
        h(
          'ul',
          { class: 'regret-list' },
          regrets.map((q) =>
            h(
              'li',
              {},
              h('strong', {}, q.displayName),
              ` [${q.typeLabel}] — ${q.isFailed ? t().quests.failedBadge : t().quests.lockedBadge}`,
            ),
          ),
        ),
      )
    : h(
        'section',
        { class: 'panel-card alert-panel is-clean' },
        h('div', { class: 'card-title-row' }, h('h2', { class: 'card-title' }, txt.noRegretsTitle)),
        h('p', { style: 'margin:0;color:var(--text-muted)' }, txt.noRegretsDesc),
      );

  const combatCard = h(
    'section',
    { class: 'panel-card' },
    h('div', { class: 'card-title-row' }, h('h2', { class: 'card-title' }, txt.highlightsTitle)),
    h(
      'div',
      { class: 'highlight-rows' },
      h(
        'div',
        { class: 'hl-item' },
        h('div', { class: 'hl-label' }, txt.nemesis),
        h('div', { class: 'hl-val' }, s.nemesis ? s.nemesis.name : '—'),
        h('div', { class: 'hl-sub num' }, s.nemesis ? `${s.nemesis.deaths} ${t().bosses.deaths.toLowerCase()} · ${s.nemesis.mapName}` : '—'),
      ),
      h(
        'div',
        { class: 'hl-item' },
        h('div', { class: 'hl-label' }, txt.fastestKill),
        h('div', { class: 'hl-val num' }, s.fastestKill ? formatMs(s.fastestKill.bestTimeMs) : '—'),
        h('div', { class: 'hl-sub' }, s.fastestKill ? s.fastestKill.name : '—'),
      ),
      h(
        'div',
        { class: 'hl-item' },
        h('div', { class: 'hl-label' }, txt.bossDeaths),
        h('div', { class: 'hl-val num' }, String(s.bossDeaths)),
      ),
      h(
        'div',
        { class: 'hl-item' },
        h('div', { class: 'hl-label' }, txt.worldDeaths),
        h('div', { class: 'hl-val num' }, String(s.worldDeaths)),
      ),
    ),
  );

  // Campaign Journey strip
  const regionCards = slot.regionProgress.map((r) => {
    const visible = isRegionVisible(r);
    const totalDone = r.bosses.done + r.books.done + r.flowers.done;
    const totalAll = r.bosses.total + r.books.total + r.flowers.total;
    const p = pct(totalDone, totalAll);
    return h(
      'button',
      {
        type: 'button',
        class: `region-pill-card ${!r.visited ? 'is-locked' : ''}`,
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
        { class: 'region-pill-top' },
        h('span', { class: 'mono' }, `#${String(r.order).padStart(2, '0')}`),
        h('span', { class: 'num' }, visible ? `${r.bosses.done}/${r.bosses.total} ${t().tabs.bosses}` : txt.unvisited),
      ),
      h('div', { class: `region-pill-name ${!visible ? 'masked-blur' : ''}` }, visible ? r.name : txt.hiddenRegionName),
      h('div', { class: 'meter' }, h('div', { class: `meter-fill ${p === 100 ? 'jade' : ''}`, style: `width:${visible ? p : 0}%` })),
    );
  });

  const journeyCard = h(
    'section',
    { class: 'panel-card' },
    h(
      'div',
      { class: 'card-title-row' },
      h('h2', { class: 'card-title' }, txt.journeyTitle),
      h('span', { class: 'badge badge-muted num' }, `${s.visitedRegionCount} / ${s.totalRegionCount}`),
    ),
    h('div', { class: 'region-strip' }, regionCards),
  );

  // 8-tile Category Bento Grid
  const bentoTiles = s.progressBars.map((p) => {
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
      h(
        'div',
        { class: 'bento-top' },
        h('span', { style: 'font-weight:600;font-size:13px' }, p.label),
        h('span', { class: 'mono', style: 'font-size:12px;color:var(--text-muted)' }, `${p.current}/${p.total}`),
      ),
      h('div', { class: 'meter' }, h('div', { class: `meter-fill ${percent === 100 ? 'jade' : ''}`, style: `width:${percent}%` })),
    );
  });

  const bentoCard = h(
    'section',
    { class: 'panel-card' },
    h('div', { class: 'card-title-row' }, h('h2', { class: 'card-title' }, txt.categoriesTitle)),
    h('div', { class: 'bento-grid' }, bentoTiles),
  );

  clearAndAppend(els.summary, hero, h('div', { class: 'split-grid' }, regretCard, combatCard), journeyCard, bentoCard);
}

function renderBosses() {
  const txt = t().bosses;
  const { bosses } = state.analysis.slot;
  const f = state.filters;
  const q = f.bossesSearch.trim().toLowerCase();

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
      h('input', {
        type: 'search',
        placeholder: txt.searchPlaceholder,
        value: f.bossesSearch,
        onInput: (e) => { f.bossesSearch = e.target.value; renderBosses(); },
      }),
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
      const diffText = b.records.length > 0
        ? b.records.map((r) => `${r.difficultyLabel} (${r.killCount}W/${r.deathCount}D)`).join(', ')
        : '—';

      return h(
        'tr',
        { class: b.defeated ? '' : 'row-dim' },
        h(
          'th',
          { scope: 'row' },
          visible
            ? b.name
            : h('span', {}, h('span', { class: 'masked-blur' }, txt.hiddenTitle), ' ', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { state.revealedKeys.add(key); renderBosses(); } }, txt.revealBtn)),
        ),
        h('td', {}, regionVis ? b.mapName : t().summary.hiddenRegionName),
        h('td', {}, statusBadge),
        h('td', {}, diffText),
        h('td', { class: 'num' }, String(b.totalKills)),
        h('td', { class: 'num' }, String(b.totalDeaths)),
        h('td', { class: 'num' }, formatMs(b.bestTimeMs)),
      );
    });
    bodyEl = buildTable(
      txt.title,
      [txt.boss, txt.region, txt.status, txt.difficulty, txt.kills, txt.deaths, txt.bestTime],
      rows,
      `--label-2:"${txt.region}";--label-3:"${txt.status}";--label-4:"${txt.difficulty}";--label-5:"${txt.kills}";--label-6:"${txt.deaths}";--label-7:"${txt.bestTime}";`,
    );
  } else {
    // Group chronologically by regionOrder
    const byRegion = new Map();
    for (const b of filtered) {
      const regKey = `${String(b.regionOrder).padStart(2, '0')}::${b.ownMapId}`;
      if (!byRegion.has(regKey)) {
        byRegion.set(regKey, { name: b.mapName, order: b.regionOrder, visited: b.regionVisited, items: [] });
      }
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
            { class: `entity-card ${b.defeated ? 'is-done' : ''} ${!visible ? 'is-masked' : ''}` },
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
                : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { state.revealedKeys.add(key); renderBosses(); } }, txt.revealBtn),
            ),
            h(
              'div',
              { class: 'entity-stats num' },
              h('span', {}, `${txt.kills}: ${b.totalKills}`),
              h('span', {}, `${txt.deaths}: ${b.totalDeaths}`),
              h('span', {}, `${txt.bestTime}: ${formatMs(b.bestTimeMs)}`),
            ),
          );
        });

        return h(
          'div',
          { class: 'region-group' },
          h(
            'div',
            { class: 'region-group-head' },
            h('h3', { class: `region-group-title ${!regVis ? 'masked-blur' : ''}` }, regVis ? grp.name : t().summary.hiddenRegionName),
            h('span', { class: 'badge badge-muted num' }, `${doneCount} / ${grp.items.length}`),
          ),
          h('div', { class: 'entity-grid' }, cards),
        );
      }),
    );
  }

  clearAndAppend(els.bosses, h('section', { class: 'panel-card' }, toolbar), bodyEl);
}

function renderArsenal() {
  const txt = t().arsenal;
  const { equipment } = state.analysis.slot;
  const f = state.filters;
  const catData = equipment[f.arsenalCat];
  const q = f.arsenalSearch.trim().toLowerCase();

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
      return pillBtn(label, `${c.ownedCount}/${c.totalCount}`, f.arsenalCat === catKey, () => {
        f.arsenalCat = catKey;
        renderArsenal();
      });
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
    h('input', {
      type: 'search',
      placeholder: txt.searchPlaceholder,
      value: f.arsenalSearch,
      onInput: (e) => { f.arsenalSearch = e.target.value; renderArsenal(); },
    }),
  );

  const cards = filtered.map((item) => {
    const key = `eq:${item.id}`;
    const visible = isEntityVisible(item, key);
    const lvlPct = item.owned && item.maxLevel > 0 ? pct(item.level, item.maxLevel) : 0;

    return h(
      'article',
      { class: `entity-card ${item.owned ? 'is-done' : ''} ${!visible ? 'is-masked' : ''}` },
      h(
        'div',
        { class: 'entity-head' },
        h(
          'div',
          {},
          h('div', { class: `entity-name ${!visible ? 'masked-blur' : ''}` }, visible ? item.name : txt.hiddenName),
          h('div', { class: 'entity-sub mono' }, visible ? item.id : '???'),
        ),
        visible
          ? (item.owned ? h('span', { class: 'badge badge-jade' }, txt.owned) : h('span', { class: 'badge badge-muted' }, txt.missing))
          : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { state.revealedKeys.add(key); renderArsenal(); } }, txt.revealBtn),
      ),
      h('div', { class: 'meter' }, h('div', { class: `meter-fill ${lvlPct === 100 ? 'gold' : 'jade'}`, style: `width:${lvlPct}%` })),
      h(
        'div',
        { class: 'entity-stats num' },
        h('span', {}, `${txt.level}: ${item.owned ? item.level : '—'} / ${item.maxLevel}`),
        item.snapSoul ? h('span', { class: 'badge badge-gold' }, `${txt.soulTemper} ✓`) : h('span', {}, item.acquiredCycle !== null ? `${txt.cycle} ${item.acquiredCycle + 1}` : '—'),
      ),
    );
  });

  clearAndAppend(
    els.arsenal,
    h('section', { class: 'panel-card' }, h('div', { class: 'toolbar' }, catPills, rightControls)),
    cards.length ? h('div', { class: 'entity-grid' }, cards) : h('div', { class: 'empty-state' }, '—'),
  );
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
      {
        'aria-label': txt.allTypes,
        style: 'width:auto',
        onChange: (e) => { f.questsType = e.target.value; renderQuests(); },
      },
      [
        ['all', txt.allTypes],
        ['Main', state.lang === 'es' ? 'Principal' : 'Main Story'],
        ['Branch', state.lang === 'es' ? 'Historia Secundaria' : 'Side Tale'],
        ['Simple', state.lang === 'es' ? 'Secundaria' : 'Side Quest'],
        ['Collect', state.lang === 'es' ? 'Colección' : 'Collection'],
      ].map(([val, label]) => h('option', { value: val, selected: f.questsType === val }, label)),
    ),
    h('input', {
      type: 'search',
      placeholder: txt.searchPlaceholder,
      value: f.questsSearch,
      onInput: (e) => { f.questsSearch = e.target.value; renderQuests(); },
    }),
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
      h(
        'div',
        { class: 'entity-head' },
        h(
          'div',
          {},
          h('div', { class: 'entity-name' }, q.displayName),
          h('div', { class: 'entity-sub' }, `${q.typeLabel} · ${q.lastDirtyTime ? formatSaveDate(q.lastDirtyTime) : '—'}`),
        ),
        badge,
      ),
      branchEls.length ? h('div', { class: 'branch-timeline' }, branchEls) : null,
    );
  };

  const tutorialDrawer = quests.tutorials.length
    ? h(
        'details',
        { class: 'tutorial-drawer' },
        h('summary', {}, `${txt.tutorialsTitle} (${quests.tutorials.length})`),
        h('div', { class: 'quest-grid', style: 'margin-top:12px' }, quests.tutorials.map(renderQuestCard)),
      )
    : null;

  clearAndAppend(
    els.quests,
    h('section', { class: 'panel-card' }, h('div', { class: 'toolbar' }, statusPills, controls)),
    filtered.length ? h('div', { class: 'quest-grid' }, filtered.map(renderQuestCard)) : h('div', { class: 'empty-state' }, '—'),
    tutorialDrawer,
  );
}

function renderCodex() {
  const txt = t().codex;
  const { global, slot } = state.analysis;
  const f = state.filters;
  const q = f.codexSearch.trim().toLowerCase();

  let sourceRows = [];
  if (f.codexKind === 'enemies') {
    sourceRows = global.codex.enemies.map((e) => ({
      id: e.id,
      name: e.name,
      regionId: e.ownMapId,
      region: e.mapName,
      regionOrder: e.regionOrder,
      regionVisited: e.regionVisited,
      extra: e.enemyTypeLabel,
      owned: e.discovered,
    }));
  } else if (f.codexKind === 'books') {
    sourceRows = slot.literature.books.items.map((b) => ({
      id: b.id,
      name: b.name,
      regionId: b.ownMapId,
      region: b.mapName,
      regionOrder: b.regionOrder,
      regionVisited: b.regionVisited,
      extra: txt.books,
      owned: b.owned,
    }));
  } else if (f.codexKind === 'pages') {
    sourceRows = slot.literature.pages.items.map((p) => ({
      id: p.id,
      name: p.name,
      regionId: p.ownMapId,
      region: p.mapName,
      regionOrder: p.regionOrder,
      regionVisited: p.regionVisited,
      extra: p.parentId || txt.pages,
      owned: p.owned,
    }));
  } else if (f.codexKind === 'flowers') {
    sourceRows = slot.literature.flowers.items.map((fl) => ({
      id: fl.id,
      name: fl.name,
      regionId: fl.ownMapId,
      region: fl.mapName,
      regionOrder: fl.regionOrder,
      regionVisited: fl.regionVisited,
      extra: txt.flowers,
      owned: fl.owned,
    }));
  } else {
    sourceRows = slot.literature.petals.items.map((pt) => ({
      id: pt.id,
      name: pt.name,
      regionId: pt.ownMapId,
      region: pt.mapName,
      regionOrder: pt.regionOrder,
      regionVisited: pt.regionVisited,
      extra: pt.parentId || txt.petals,
      owned: pt.owned,
    }));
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
    h('input', {
      type: 'search',
      placeholder: txt.searchPlaceholder,
      value: f.codexSearch,
      onInput: (e) => { f.codexSearch = e.target.value; renderCodex(); },
    }),
  );

  // Interactive Region Strip ordered 1..13
  const regionStrip = h(
    'div',
    { class: 'region-strip' },
    h(
      'button',
      {
        type: 'button',
        class: `region-pill-card ${f.codexRegion === 'all' ? 'is-active' : ''}`,
        onClick: () => { f.codexRegion = 'all'; renderCodex(); },
      },
      h('div', { class: 'region-pill-top' }, h('span', {}, '★'), h('span', { class: 'num' }, String(sourceRows.length))),
      h('div', { class: 'region-pill-name' }, txt.allRegions),
    ),
    slot.regionProgress.map((r) => {
      const regVis = isRegionVisible(r);
      const countInReg = sourceRows.filter((x) => x.regionId === r.id);
      if (countInReg.length === 0) return null;
      const doneInReg = countInReg.filter((x) => x.owned).length;
      return h(
        'button',
        {
          type: 'button',
          class: `region-pill-card ${f.codexRegion === r.id ? 'is-active' : ''} ${!regVis ? 'is-locked' : ''}`,
          onClick: () => {
            if (regVis) {
              f.codexRegion = f.codexRegion === r.id ? 'all' : r.id;
              renderCodex();
            }
          },
        },
        h('div', { class: 'region-pill-top' }, h('span', { class: 'mono' }, `#${String(r.order).padStart(2, '0')}`), h('span', { class: 'num' }, `${doneInReg}/${countInReg.length}`)),
        h('div', { class: `region-pill-name ${!regVis ? 'masked-blur' : ''}` }, regVis ? r.name : t().summary.hiddenRegionName),
      );
    }),
  );

  const cards = filtered.map((r) => {
    const key = `codex:${f.codexKind}:${r.id}`;
    const visible = isEntityVisible(r, key);
    const regVis = state.spoilerMode === 'all' || r.regionVisited;

    return h(
      'article',
      { class: `entity-card ${r.owned ? 'is-done' : ''} ${!visible ? 'is-masked' : ''}` },
      h(
        'div',
        { class: 'entity-head' },
        h(
          'div',
          {},
          h('div', { class: `entity-name ${!visible ? 'masked-blur' : ''}` }, visible ? r.name : txt.hiddenEntry),
          h('div', { class: 'entity-sub' }, `${r.extra} · ${regVis ? r.region : t().summary.hiddenRegionName}`),
        ),
        visible
          ? (r.owned ? h('span', { class: 'badge badge-jade' }, txt.owned) : h('span', { class: 'badge badge-muted' }, txt.missing))
          : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { state.revealedKeys.add(key); renderCodex(); } }, txt.revealBtn),
      ),
    );
  });

  clearAndAppend(
    els.codex,
    h('section', { class: 'panel-card' }, h('div', { class: 'toolbar' }, kindPills, rightControls), h('div', { style: 'margin-top:14px' }, regionStrip)),
    cards.length ? h('div', { class: 'entity-grid' }, cards) : h('div', { class: 'empty-state' }, '—'),
  );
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
        { class: 'panel-card' },
        h('div', { class: 'card-title-row' }, h('h2', { class: 'card-title' }, txt.medicinesTitle)),
        h(
          'div',
          { class: 'bento-grid' },
          medicines.map((m) =>
            h(
              'div',
              { class: 'hl-item' },
              h('div', { class: 'hl-label' }, `${txt.level} ${m.currentLevel}`),
              h('div', { class: 'hl-val' }, m.name),
              h('div', { class: 'hl-sub num' }, `${txt.uses}: ${m.currentTime} / ${m.maxTime}`),
            ),
          ),
        ),
      )
    : null;

  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h(
      'div',
      { class: 'pill-group' },
      groups.map((g) =>
        pillBtn(
          g === 'all' ? txt.all : (groupLabelMap.get(g) || g),
          g === 'all' ? inventory.entries.length : inventory.entries.filter((e) => e.group === g).length,
          f.invGroup === g,
          () => { f.invGroup = g; renderInventory(); },
        ),
      ),
    ),
    h('input', {
      type: 'search',
      placeholder: txt.searchPlaceholder,
      value: f.invSearch,
      onInput: (e) => { f.invSearch = e.target.value; renderInventory(); },
    }),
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

  const tableCard = h(
    'section',
    { class: 'panel-card' },
    toolbar,
    h(
      'div',
      { style: 'margin-top:14px' },
      filtered.length
        ? buildTable(txt.item, [txt.item, txt.category, txt.current, txt.max, txt.firstSeen], rows, `--label-2:"${txt.category}";--label-3:"${txt.current}";--label-4:"${txt.max}";--label-5:"${txt.firstSeen}";`)
        : h('div', { class: 'empty-state' }, '—'),
    ),
  );

  clearAndAppend(els.inventory, medsSection, tableCard);
}

function renderAchievements() {
  const txt = t().achievements;
  const { achievements } = state.analysis.global;

  const unlockedCard = h(
    'section',
    { class: 'panel-card' },
    h('div', { class: 'card-title-row' }, h('h2', { class: 'card-title' }, `${txt.unlockedTitle} (${achievements.unlockedCount})`)),
    achievements.unlockedIds.length
      ? h('div', { class: 'branch-timeline' }, achievements.unlockedIds.map((id) => h('span', { class: 'branch-node ok mono' }, h('span', { class: 'branch-dot' }), id)))
      : h('div', { class: 'empty-state' }, txt.emptyUnlocked),
  );

  const rows = achievements.counters.map((c) =>
    h(
      'tr',
      {},
      h('th', { scope: 'row', class: 'mono' }, c.id),
      h('td', { class: 'num' }, String(c.count)),
      h('td', { style: 'font-size:12px;color:var(--text-muted)' }, c.elements.length ? c.elements.join(', ') : '—'),
    ),
  );

  const countersCard = h(
    'section',
    { class: 'panel-card' },
    h('div', { class: 'card-title-row' }, h('h2', { class: 'card-title' }, txt.countersTitle)),
    rows.length
      ? buildTable(txt.countersTitle, [txt.id, txt.count, txt.elements], rows, `--label-2:"${txt.count}";--label-3:"${txt.elements}";`)
      : h('div', { class: 'empty-state' }, txt.emptyCounters),
  );

  clearAndAppend(els.achievements, unlockedCard, countersCard);
}

function renderHighlightedJson(preEl, jsonString) {
  const fragment = document.createDocumentFragment();
  const tokenRe = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let lastIndex = 0;

  for (const match of jsonString.matchAll(tokenRe)) {
    if (match.index > lastIndex) {
      fragment.append(document.createTextNode(jsonString.slice(lastIndex, match.index)));
    }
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
  if (lastIndex < jsonString.length) {
    fragment.append(document.createTextNode(jsonString.slice(lastIndex)));
  }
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
      dataObj = state.filters.rawKey !== '*' && Object.prototype.hasOwnProperty.call(doc, state.filters.rawKey)
        ? doc[state.filters.rawKey]
        : doc;
    } else {
      dataObj = s?.rawText ?? null;
    }
  } else {
    const params = new URLSearchParams({ slot: targetSlot, file: state.currentFile });
    if (state.filters.rawKey && state.filters.rawKey !== '*') {
      params.set('key', state.filters.rawKey);
    }
    const res = await fetch(`/api/raw?${params.toString()}`);
    const payload = await res.json();
    dataObj = payload.data;
    if (targetSlot === state.analysis.selectedSlotName && state.analysis.slot?.rawKeys) {
      slotKeys = state.analysis.slot.rawKeys;
    }
  }

  let jsonText = JSON.stringify(dataObj, null, 2) || '';
  if (state.filters.rawSearch.trim()) {
    const needle = state.filters.rawSearch.trim().toLowerCase();
    jsonText = jsonText.split('\n').filter((l) => l.toLowerCase().includes(needle)).join('\n');
  }
  if (jsonText.length > 220000) {
    jsonText = jsonText.slice(0, 220000) + '\n\n/* Truncated for display — select a specific section key */';
  }

  const keyOptions = ['*', ...slotKeys];
  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h(
      'div',
      { class: 'search-row' },
      h(
        'select',
        {
          'aria-label': txt.slotLabel,
          style: 'width:auto',
          onChange: (e) => { state.filters.rawSlot = e.target.value; state.filters.rawKey = '*'; loadRawJson(); },
        },
        allSlots.map((s) => h('option', { value: s, selected: s === targetSlot }, s)),
      ),
      h(
        'select',
        {
          'aria-label': txt.keyLabel,
          style: 'width:auto',
          onChange: (e) => { state.filters.rawKey = e.target.value; loadRawJson(); },
        },
        keyOptions.map((k) => h('option', { value: k, selected: state.filters.rawKey === k }, k === '*' ? txt.fullDoc : k)),
      ),
      h('input', {
        type: 'search',
        placeholder: txt.filterPlaceholder,
        value: state.filters.rawSearch,
        onInput: (e) => { state.filters.rawSearch = e.target.value; loadRawJson(); },
      }),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'btn btn-ghost',
        onClick: async (e) => {
          await navigator.clipboard.writeText(jsonText);
          e.currentTarget.textContent = `${t().copied} ✓`;
        },
      },
      txt.copyJson,
    ),
  );

  const pre = h('pre', { class: 'json-viewer', style: 'margin-top:14px' });
  renderHighlightedJson(pre, jsonText);
  clearAndAppend(els.raw, h('section', { class: 'panel-card' }, toolbar, pre));
}

function updateTabBadges() {
  const { slot, global } = state.analysis;
  if (!slot) return;
  document.getElementById('badge-summary').textContent = `${slot.summary.overallCompletionPct}%`;
  document.getElementById('badge-bosses').textContent = `${slot.bosses.defeatedCount}/${slot.bosses.totalCatalogBosses}`;
  const eqOwned =
    slot.equipment['main-weapon'].ownedCount +
    slot.equipment['phantom-weapon'].ownedCount +
    slot.equipment.accessory.ownedCount;
  const eqTotal =
    slot.equipment['main-weapon'].totalCount +
    slot.equipment['phantom-weapon'].totalCount +
    slot.equipment.accessory.totalCount;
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
  els.exportBtn.hidden = false;

  clearAndAppend(
    els.slotSelect,
    state.analysis.slots.map((s) =>
      h('option', { value: s.name, selected: s.name === state.analysis.selectedSlotName }, `${s.name} · ${s.mapDisplay} · ${formatDuration(s.gameTimeSeconds)}`),
    ),
  );

  const src = state.analysis.source;
  const txt = t();
  els.sourceLabel.textContent = src.type === 'upload'
    ? `${txt.uploadSourcePrefix}: ${src.name} (${Math.round(src.size / 1024)} KB)`
    : `${txt.localSourcePrefix}: ${src.file} (${Math.round(src.size / 1024)} KB)`;

  updateTabBadges();
  renderSummary();
  renderBosses();
  renderArsenal();
  renderQuests();
  renderCodex();
  renderInventory();
  renderAchievements();
  if (state.activeTab === 'raw') {
    loadRawJson();
  }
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
    optGroups.push(
      h(
        'optgroup',
        { label: groupName },
        items.map((item) => h('option', { value: item.id, selected: item.id === state.currentFile }, `${item.name} (${Math.round(item.size / 1024)} KB)`)),
      ),
    );
  }
  clearAndAppend(els.fileSelect, optGroups);
}

async function fetchLocalAnalysis({ file, slot } = {}) {
  showError('');
  const params = new URLSearchParams({
    file: file || state.currentFile,
    lang: state.lang,
  });
  if (slot) params.set('slot', slot);
  const res = await fetch(`/api/analyze?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Error');
  state.parsedBrowserSave = null;
  state.analysis = data;
  state.currentSlot = data.selectedSlotName;
  renderAll();
}

async function reanalyzeBrowserSave(slotName = null) {
  const catalogs = await ensureBrowserCatalogs();
  const analysis = analyzeParsedSave(state.parsedBrowserSave, catalogs, {
    slotName,
    lang: state.lang,
  });
  state.analysis = {
    source: state.browserSourceMeta,
    ...analysis,
  };
  state.currentSlot = analysis.selectedSlotName;
  renderAll();
}

async function handleSaveFileUpload(fileObj) {
  showError('');
  const ab = await fileObj.arrayBuffer();
  await ensureBrowserCatalogs();
  const parsed = await parseSaveArrayBuffer(ab);
  state.parsedBrowserSave = parsed;
  state.browserSourceMeta = { type: 'upload', name: fileObj.name, size: ab.byteLength };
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
          RevealedEnemies: [],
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
        MapSubsystem: { UnLockMaskInfos: { ZhuLinGuWu: {}, XiGu: {} } },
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
            {
              QuestClass: '/Game/PBZstory/PBZQuest/Main/MainCh1-ShiXinCun.MainCh1-ShiXinCun_C',
              QuestCompletion: 'EQuestCompletion::QC_Started',
              QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchActivating', DirtyTime: '2026.12.16-19.55.00' }],
            },
            {
              QuestClass: '/Game/PBZstory/PBZQuest/Simple/JianXiYiShi.JianXiYiShi_C',
              QuestCompletion: 'EQuestCompletion::QC_Succeded',
              QuestBranches: [{ BranchID: '1', BranchType: 'EBranchType::BranchCompleted', DirtyTime: '2026.12.16-19.30.00' }],
            },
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

// Event Listeners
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
    if (state.parsedBrowserSave) {
      await reanalyzeBrowserSave(state.currentSlot);
    } else if (state.analysis && state.mode === 'local') {
      await fetchLocalAnalysis({ file: state.currentFile, slot: state.currentSlot });
    } else {
      renderLanding();
    }
  });
}

els.fileSelect.addEventListener('change', async (e) => {
  state.currentFile = e.target.value;
  state.revealedKeys.clear();
  try {
    await fetchLocalAnalysis({ file: state.currentFile });
  } catch (err) {
    showError(err.message);
  }
});

els.slotSelect.addEventListener('change', async (e) => {
  try {
    if (state.parsedBrowserSave) {
      await reanalyzeBrowserSave(e.target.value);
    } else {
      await fetchLocalAnalysis({ file: state.currentFile, slot: e.target.value });
    }
  } catch (err) {
    showError(err.message);
  }
});

els.reloadBtn.addEventListener('click', async () => {
  try {
    await loadLocalFilesList();
    await fetchLocalAnalysis({ file: state.currentFile, slot: state.currentSlot });
  } catch (err) {
    showError(err.message);
  }
});

els.exportBtn.addEventListener('click', async () => {
  if (!state.analysis?.slot) return;
  const s = state.analysis.slot.summary;
  const lines = [
    `# Phantom Blade Zero — ${s.slotName}`,
    `- ${t().summary.completionTitle}: **${s.overallCompletionPct}%**`,
    `- ${t().summary.playtime}: ${formatDuration(s.gameTimeSeconds)}`,
    `- ${t().summary.deaths}: ${s.diedTimes}`,
    ...s.progressBars.map((p) => `- ${p.label}: ${p.current} / ${p.total}`),
  ];
  await navigator.clipboard.writeText(lines.join('\n'));
  const span = document.getElementById('ui-export-txt');
  span.textContent = `${t().copied} ✓`;
  setTimeout(() => { span.textContent = t().exportMd; }, 1600);
});

els.fileUpload.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    await handleSaveFileUpload(file);
  } catch (err) {
    showError(err.message);
  } finally {
    e.target.value = '';
  }
});

window.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropOverlay.hidden = false;
});
window.addEventListener('dragleave', (e) => {
  if (e.relatedTarget === null) els.dropOverlay.hidden = true;
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  els.dropOverlay.hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  try {
    await handleSaveFileUpload(file);
  } catch (err) {
    showError(err.message);
  }
});

// Boot: detect local server vs pure browser mode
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
    // Expected on GitHub Pages / static hosting
  }

  state.mode = 'browser';
  els.sourceLabel.textContent = t().noLocalSource;
  renderLanding();
})();
