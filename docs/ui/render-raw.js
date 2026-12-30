import { els, state, t } from './state.js';
import { clearAndAppend, copyText, h } from './dom.js';

export function renderHighlightedJson(preEl, jsonString) {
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

export async function loadRawJson() {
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
