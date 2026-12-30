import { els, state, t, uiHooks } from './state.js';

export function h(tag, attrs = {}, ...children) {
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

export function svgIcon(id) {
  const svgNs = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(svgNs, 'svg');
  s.setAttribute('class', 'ico');
  const u = document.createElementNS(svgNs, 'use');
  u.setAttribute('href', `#${id}`);
  s.append(u);
  return s;
}

// Official S-GAME artwork banner (lazy-loaded, responsive WebP)
export function bannerImg(name, position = '70% 40%') {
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

export function fillRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function clearAndAppend(container, ...nodes) {
  const active = document.activeElement;
  const editing = active.matches('input[type=search]') && container.contains(active);
  const selection = editing && [active.selectionStart, active.selectionEnd];
  container.replaceChildren(...nodes.flat().filter(Boolean));
  const toolbar = container.classList.contains('panel-inner') && container.querySelector(':scope > .ed-section > .toolbar');
  if (toolbar) {
    const tab = container.closest('[role=tabpanel]').id.slice(6);
    toolbar.append(h('button', {
      class: 'btn btn-ghost reset-filters', type: 'button', onClick: () => uiHooks.openCategory(tab),
    }, svgIcon('ico-refresh'), t().resetFilters));
  }
  if (editing) {
    const input = container.querySelector('input[type=search]');
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(...selection);
  }
}

export function searchText(value) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

export function formatDuration(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '—';
  const total = Math.floor(sec);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export function formatMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—';
  const totalSec = ms < 59950 ? ms / 1000 : Math.round(ms / 100) / 10;
  const mins = Math.floor(totalSec / 60);
  const rem = (totalSec % 60).toFixed(1).padStart(4, '0');
  return mins > 0 ? `${mins}m ${rem}s` : `${totalSec.toFixed(2)}s`;
}

export async function copyText(button, value) {
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = t().copied + ' ✓';
  } catch {
    button.textContent = t().copyFailed;
  }
}

export function slotLabel(name) {
  const match = /^(Auto|Manual)Save(\d+)$/.exec(name);
  if (!match) return name;
  return (match[1] === 'Auto' ? t().autoSave : t().manualSave) + ' ' + match[2];
}

export function formatSaveDate(str) {
  if (!str) return '—';
  const m = String(str).match(/^(\d{4})\.(\d{2})\.(\d{2})-(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) return str;
  if (state.lang === 'en') return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
  return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}:${m[6]}`;
}

export function pct(cur, total) { return !total ? 0 : Math.min(100, Math.round((cur / total) * 100)); }


export function enableDialogLightDismissFallback(dialog) {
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


export function buildTable(captionText, headers, rows, cssLabelsVarStyle) {
  const table = h(
    'table',
    { class: 'data-table', style: cssLabelsVarStyle },
    h('caption', { class: 'sr-only' }, captionText),
    h('thead', {}, h('tr', {}, headers.map((text) => h('th', { scope: 'col' }, text)))),
    h('tbody', {}, rows),
  );
  return h('div', { class: 'table-wrapper', tabindex: '0', role: 'region', 'aria-label': captionText }, table);
}

export function pillBtn(label, count, pressed, onClick, iconId = null) {
  return h(
    'button',
    { type: 'button', class: 'pill', 'aria-pressed': pressed ? 'true' : 'false', onClick },
    iconId ? svgIcon(iconId) : null,
    count !== null && count !== undefined ? `${label} (${count})` : label,
  );
}


export function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined && v !== false) el.setAttribute(k, String(v));
  }
  return el;
}

