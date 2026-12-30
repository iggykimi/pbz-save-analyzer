import { UI_TEXT } from '../lib/i18n.js';
import { validateKeyHex } from '../lib/pbzs-browser.js';

/** Shared mutable app callbacks registered by app.js to prevent circular ES module imports. */
export const uiHooks = {
  renderAll: () => {},
  activateTab: () => {},
  openCategory: () => {},
  focusMapPin: () => {},
  openDetailDrawer: () => {},
  openBossDetail: () => {},
  openEquipmentDetail: () => {},
  openQuestDetail: () => {},
  openCodexDetail: () => {},
  openAchievementDetail: () => {},
  openSkillNodeDetail: () => {},
  setLanguage: async () => {},
  onCompareBaseChange: async () => {},
  reanalyzeBrowserSave: async () => {},
  fetchLocalAnalysis: async () => {},
  loadRawJson: async () => {},
  renderSkills: () => {},
  renderMap: () => {},
  renderBosses: () => {},
  renderArsenal: () => {},
  renderQuests: () => {},
  renderCodex: () => {},
  renderInventory: () => {},
  renderAchievements: () => {},
  renderSummary: () => {},
  switchToSlot: async () => {},
};

export const STORAGE_SPOILER = 'pbz_spoiler_mode';
export const STORAGE_LANG = 'pbz_lang';
export const STORAGE_KEY = 'pbz_custom_key';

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

export const state = {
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

export const els = {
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

export function t() { return UI_TEXT[state.lang] || UI_TEXT.en; }

export function showError(msg) {
  if (!msg) { els.errorBanner.hidden = true; els.errorBanner.textContent = ''; return; }
  els.errorBanner.textContent = msg;
  els.errorBanner.hidden = false;
}

// Safari light-dismiss fallback for <dialog closedby="any">

export function isEntityVisible(item, revealKey) {
  if (state.revealedKeys.has(revealKey)) return true;
  if (item.discovered || item.owned || item.attempted) return true;
  if (state.spoilerMode === 'all') return true;
  if (state.spoilerMode === 'visited') return Boolean(item.regionVisited);
  return false;
}

export function isRegionVisible(region) {
  if (state.spoilerMode === 'all') return true;
  return Boolean(region.visited);
}

