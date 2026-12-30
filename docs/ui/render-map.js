import { els, isEntityVisible, isRegionVisible, state, t, uiHooks } from './state.js';
import { bannerImg, clearAndAppend, createSvgEl, h, pct, pillBtn, svgIcon } from './dom.js';

const mapView = { scale: 1, tx: 0, ty: 0, regionId: null };

export function focusMapPin(worldRegionId, pinId = null) {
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
  uiHooks.activateTab('map', true);
}


const MAP_CAT_COLORS = {
  banyan: '#f6ca78',
  flower: '#69c8ff',
  hideout: '#38b889',
  treasure: '#d9a34a',
  pillar: '#f06d60',
  ribbon: '#ff8fb8',
  gear: '#c9a7ff',
};


export function renderMap() {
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

