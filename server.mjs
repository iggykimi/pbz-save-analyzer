import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSaveBuffer } from './lib/pbzs-node.mjs';
import { analyzeParsedSave, diffAnalyses } from './docs/lib/analyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = path.join(__dirname, 'docs');
const CATALOG_DIR = path.join(DOCS_DIR, 'catalogs');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;
const MAX_LOCAL_CACHE = 20;
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function loadCatalogs() {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(CATALOG_DIR, name), 'utf8'));
  return {
    equipment: read('equipment.json'),
    items: read('items.json'),
    bossDifficulties: read('bossDifficulties.json'),
    codexEnemies: read('codexEnemies.json'),
    codexBooks: read('codexBooks.json'),
    codexMemories: read('codexMemories.json'),
    codexMaps: read('codexMaps.json'),
    translations: read('translations.json'),
    achievements: read('achievements.json'),
    skills: read('skills.json'),
    worldMap: read('worldMap.json'),
  };
}

const CATALOGS = loadCatalogs();

function discoverSaveDir() {
  if (process.env.PBZ_SAVE_DIR && fs.existsSync(process.env.PBZ_SAVE_DIR)) {
    return path.resolve(process.env.PBZ_SAVE_DIR);
  }

  const localCfgPath = path.join(__dirname, '.pbz-local.json');
  if (fs.existsSync(localCfgPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(localCfgPath, 'utf8'));
      if (cfg.saveDir && fs.existsSync(cfg.saveDir)) {
        return path.resolve(cfg.saveDir);
      }
    } catch {
      // Ignore malformed local override
    }
  }

  const candidateLibraries = [];
  const vdfCandidates = [
    'C:\\Program Files (x86)\\Steam\\steamapps\\libraryfolders.vdf',
    'C:\\Program Files\\Steam\\steamapps\\libraryfolders.vdf',
  ];

  for (const vdfPath of vdfCandidates) {
    if (!fs.existsSync(vdfPath)) continue;
    try {
      const raw = fs.readFileSync(vdfPath, 'utf8');
      for (const m of raw.matchAll(/"path"\s+"([^"]+)"/g)) {
        candidateLibraries.push(m[1].replace(/\\\\/g, '\\'));
      }
    } catch {
      // Ignore read failures
    }
  }

  for (const lib of candidateLibraries) {
    const steamSaveRoot = path.join(lib, 'steamapps', 'common', 'PBZ', 'ProjectPBZ', 'Saved', 'SaveGames', 'Steam');
    if (fs.existsSync(steamSaveRoot)) {
      const subdirs = fs
        .readdirSync(steamSaveRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => path.join(steamSaveRoot, d.name))
        .filter((dir) => fs.existsSync(path.join(dir, 'PBZSaveGame.sav')));
      if (subdirs.length > 0) return subdirs[0];
    }

    const directRoot = path.join(lib, 'steamapps', 'common', 'PBZ', 'ProjectPBZ', 'Saved', 'SaveGames');
    if (fs.existsSync(path.join(directRoot, 'PBZSaveGame.sav'))) {
      return directRoot;
    }
  }

  return null;
}

const SAVE_DIR = discoverSaveDir();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

const uploadCache = new Map();
const localFileCache = new Map();

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function resolveSavePath(relPath) {
  if (!SAVE_DIR) {
    throw new Error('No se detectó un directorio local de partidas de Phantom Blade Zero');
  }
  const cleanRel = (relPath || 'PBZSaveGame.sav').replace(/^[/\\]+/, '');
  const full = path.resolve(SAVE_DIR, cleanRel);
  const relCheck = path.relative(SAVE_DIR, full);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
    throw new Error('Ruta fuera del directorio de guardados permitido');
  }
  if (!full.toLowerCase().endsWith('.sav')) {
    throw new Error('Solo se permiten archivos .sav');
  }
  return { full, rel: relCheck.replace(/\\/g, '/') };
}

function listLocalSaves() {
  if (!SAVE_DIR || !fs.existsSync(SAVE_DIR)) {
    return { exists: false, files: [] };
  }

  const files = [];
  const mainFile = path.join(SAVE_DIR, 'PBZSaveGame.sav');
  if (fs.existsSync(mainFile)) {
    const st = fs.statSync(mainFile);
    files.push({
      id: 'PBZSaveGame.sav',
      group: 'Principal',
      name: 'PBZSaveGame.sav',
      size: st.size,
      mtime: st.mtime.toISOString(),
      mtimeMs: st.mtimeMs,
    });
  }

  const backupGroups = [
    { dir: '1RealTime', label: '1RealTime' },
    { dir: '2Hourly', label: '2Hourly' },
    { dir: '3Daily', label: '3Daily' },
  ];

  for (const bg of backupGroups) {
    const dirPath = path.join(SAVE_DIR, bg.dir);
    if (!fs.existsSync(dirPath)) continue;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const savs = entries
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.sav'))
      .map((e) => {
        const full = path.join(dirPath, e.name);
        const st = fs.statSync(full);
        return {
          id: `${bg.dir}/${e.name}`,
          group: bg.label,
          name: e.name,
          size: st.size,
          mtime: st.mtime.toISOString(),
          mtimeMs: st.mtimeMs,
        };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    files.push(...savs);
  }

  return { exists: files.length > 0, files };
}

function getParsedLocalSave(relPath) {
  const { full, rel } = resolveSavePath(relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`No se encontró el archivo: ${rel}`);
  }
  const st = fs.statSync(full);
  const cached = localFileCache.get(rel);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return { rel, parsed: cached.parsed, mtime: st.mtime.toISOString(), size: st.size };
  }

  const fd = fs.openSync(full, 'r');
  let buf;
  try {
    buf = Buffer.allocUnsafe(st.size);
    let bytesRead = 0;
    while (bytesRead < st.size) {
      const n = fs.readSync(fd, buf, bytesRead, st.size - bytesRead, bytesRead);
      if (n === 0) break;
      bytesRead += n;
    }
  } finally {
    fs.closeSync(fd);
  }

  const parsed = parseSaveBuffer(buf);
  if (localFileCache.size >= MAX_LOCAL_CACHE) {
    localFileCache.delete(localFileCache.keys().next().value);
  }
  localFileCache.set(rel, { mtimeMs: st.mtimeMs, size: st.size, parsed });
  return { rel, parsed, mtime: st.mtime.toISOString(), size: st.size };
}

/**
 * Scans EVERY playable slot across PBZSaveGame.sav + all rolling backups
 * chronologically so ManualSave2 (or any older slot inside any .sav) is found.
 */
function buildRegretsTimeline(lang) {
  const { files } = listLocalSaves();
  if (files.length === 0) return { available: false, regrets: [] };

  const currentFile = files.find((f) => f.id === 'PBZSaveGame.sav') || files[0];
  const currentAnalysis = analyzeParsedSave(getParsedLocalSave(currentFile.id).parsed, CATALOGS, { lang });
  const regretQuests = currentAnalysis.slot?.quests.quests.filter((q) => q.isRegret) || [];
  if (regretQuests.length === 0) return { available: true, scannedFiles: 1, scannedSlots: 1, regrets: [] };

  const allSlotSnapshots = [];
  for (const f of files) {
    try {
      const { parsed } = getParsedLocalSave(f.id);
      for (const [slotName, slotObj] of parsed.slots.entries()) {
        if (!slotObj.document || slotName === '__Advanced__' || slotName === '__Achievements__') continue;
        if (!slotObj.document.Narrative?.NarrativeSavedQuests) continue;
        const dt = String(slotObj.document.PBZGameSystem?.DateTimeString || '');
        const qMap = new Map();
        for (const q of slotObj.document.Narrative.NarrativeSavedQuests) {
          const shortName = String(q.QuestClass || '').split('/').pop().split('.')[0];
          const comp = String(q.QuestCompletion || '').split('::').pop();
          const hasLocked = (q.QuestBranches || []).some((b) => String(b.BranchType || '').endsWith('BranchLocked'));
          qMap.set(shortName, { completion: comp, isRegret: comp === 'QC_Failed' || hasLocked });
        }
        allSlotSnapshots.push({ file: f.id, group: f.group, slot: slotName, dateTime: dt, qMap });
      }
    } catch {
      // Skip unreadable backup
    }
  }

  // Chronological oldest -> newest across all slots & files; prefer PBZSaveGame.sav on exact timestamp tie
  allSlotSnapshots.sort((a, b) => {
    const cmp = a.dateTime.localeCompare(b.dateTime);
    if (cmp !== 0) return cmp;
    if (a.file === 'PBZSaveGame.sav' && b.file !== 'PBZSaveGame.sav') return 1;
    if (b.file === 'PBZSaveGame.sav' && a.file !== 'PBZSaveGame.sav') return -1;
    return 0;
  });

  const regrets = regretQuests.map((rq) => {
    let lastSalvageBackup = null;
    let firstFailedBackup = null;

    for (const snap of allSlotSnapshots) {
      const q = snap.qMap.get(rq.shortName);
      if (!q) continue;
      if (!q.isRegret) {
        lastSalvageBackup = {
          file: snap.file,
          group: snap.group,
          slot: snap.slot,
          dateTime: snap.dateTime,
          completion: q.completion,
        };
      } else if (!firstFailedBackup) {
        firstFailedBackup = {
          file: snap.file,
          group: snap.group,
          slot: snap.slot,
          dateTime: snap.dateTime,
        };
      }
    }

    return {
      shortName: rq.shortName,
      displayName: rq.displayName,
      typeLabel: rq.typeLabel,
      isFailed: rq.isFailed,
      lastSalvageBackup,
      firstFailedBackup,
    };
  });

  return {
    available: true,
    scannedFiles: files.length,
    scannedSlots: allSlotSnapshots.length,
    regrets,
  };
}

function buildSessionDiff(baseParam, targetParam, baseSlotParam, targetSlotParam, lang) {
  const { files } = listLocalSaves();
  if (files.length === 0) return { available: false };

  const targetId = targetParam || 'PBZSaveGame.sav';
  let baseId = baseParam;
  if (!baseId) {
    const daily = files.filter((f) => f.group === '3Daily').sort((a, b) => b.mtimeMs - a.mtimeMs);
    const hourly = files.filter((f) => f.group === '2Hourly').sort((a, b) => b.mtimeMs - a.mtimeMs);
    baseId = daily[0]?.id || hourly[1]?.id || files[files.length - 1]?.id || targetId;
  }

  const baseParsed = getParsedLocalSave(baseId);
  const targetParsed = getParsedLocalSave(targetId);
  const baseA = analyzeParsedSave(baseParsed.parsed, CATALOGS, { lang, slotName: baseSlotParam || null });
  const targetA = analyzeParsedSave(targetParsed.parsed, CATALOGS, { lang, slotName: targetSlotParam || null });

  return {
    available: true,
    baseFile: baseParsed.rel,
    targetFile: targetParsed.rel,
    baseSlot: baseA.selectedSlotName,
    targetSlot: targetA.selectedSlotName,
    baseDate: baseA.slot?.summary.dateTime || '',
    targetDate: targetA.slot?.summary.dateTime || '',
    diff: diffAnalyses(baseA, targetA),
  };
}

function readRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error(`File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  const clean = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const full = path.resolve(DOCS_DIR, clean);
  const rel = path.relative(DOCS_DIR, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    ...SECURITY_HEADERS,
  });
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, localSavesAvailable: Boolean(SAVE_DIR) });
    }

    if (req.method === 'GET' && pathname === '/api/saves') {
      const data = listLocalSaves();
      data.files.forEach((f) => delete f.mtimeMs);
      return sendJson(res, 200, data);
    }

    if (req.method === 'GET' && pathname === '/api/analyze') {
      const uploadId = url.searchParams.get('uploadId');
      const slotName = url.searchParams.get('slot');
      const lang = url.searchParams.get('lang') === 'es' ? 'es' : 'en';

      if (uploadId) {
        const entry = uploadCache.get(uploadId);
        if (!entry) return sendError(res, 404, 'Uploaded save expired.');
        const analysis = analyzeParsedSave(entry.parsed, CATALOGS, { slotName, lang });
        return sendJson(res, 200, { source: { type: 'upload', uploadId, name: entry.name, size: entry.size }, ...analysis });
      }

      const fileParam = url.searchParams.get('file') || 'PBZSaveGame.sav';
      const { rel, parsed, mtime, size } = getParsedLocalSave(fileParam);
      const analysis = analyzeParsedSave(parsed, CATALOGS, { slotName, lang });
      return sendJson(res, 200, { source: { type: 'local', file: rel, mtime, size }, ...analysis });
    }

    if (req.method === 'GET' && pathname === '/api/regrets-timeline') {
      const lang = url.searchParams.get('lang') === 'es' ? 'es' : 'en';
      return sendJson(res, 200, buildRegretsTimeline(lang));
    }

    if (req.method === 'GET' && pathname === '/api/session-diff') {
      const lang = url.searchParams.get('lang') === 'es' ? 'es' : 'en';
      const base = url.searchParams.get('base');
      const target = url.searchParams.get('target');
      const baseSlot = url.searchParams.get('baseSlot');
      const targetSlot = url.searchParams.get('targetSlot');
      return sendJson(res, 200, buildSessionDiff(base, target, baseSlot, targetSlot, lang));
    }

    if (req.method === 'POST' && pathname === '/api/analyze-upload') {
      const body = await readRequestBody(req, MAX_UPLOAD_BYTES);
      const filename = url.searchParams.get('name') || 'uploaded.sav';
      const slotName = url.searchParams.get('slot');
      const lang = url.searchParams.get('lang') === 'es' ? 'es' : 'en';
      const parsed = parseSaveBuffer(body);
      const uploadId = crypto.randomUUID();
      if (uploadCache.size >= 5) uploadCache.delete(uploadCache.keys().next().value);
      uploadCache.set(uploadId, { name: filename, size: body.length, parsed });

      const analysis = analyzeParsedSave(parsed, CATALOGS, { slotName, lang });
      return sendJson(res, 200, { source: { type: 'upload', uploadId, name: filename, size: body.length }, ...analysis });
    }

    if (req.method === 'GET' && pathname === '/api/raw') {
      const uploadId = url.searchParams.get('uploadId');
      const fileParam = url.searchParams.get('file') || 'PBZSaveGame.sav';
      const slotName = url.searchParams.get('slot');
      const key = url.searchParams.get('key');

      let parsed;
      if (uploadId) {
        const entry = uploadCache.get(uploadId);
        if (!entry) return sendError(res, 404, 'Save not found.');
        parsed = entry.parsed;
      } else {
        parsed = getParsedLocalSave(fileParam).parsed;
      }

      const targetSlot = slotName && parsed.slots.has(slotName) ? slotName : '__Advanced__';
      const slotObj = parsed.slots.get(targetSlot);
      if (!slotObj) return sendError(res, 404, `Slot not found: ${targetSlot}`);

      const doc = slotObj.document;
      if (!doc) return sendJson(res, 200, { slot: targetSlot, key: null, data: slotObj.rawText });
      const data = key && Object.prototype.hasOwnProperty.call(doc, key) ? doc[key] : doc;
      return sendJson(res, 200, { slot: targetSlot, key: key || '*', data });
    }

    if (req.method === 'GET') {
      return serveStatic(pathname, res);
    }

    sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('[PBZ Save Analyzer]', err);
    sendError(res, 400, err instanceof Error ? err.message : String(err));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Phantom Blade Zero Save Analyzer listo en http://${HOST}:${PORT}`);
  console.log(SAVE_DIR ? `Directorio local detectado (solo lectura): ${SAVE_DIR}` : 'Sin directorio local detectado (usa arrastrar y soltar en el navegador)');
});
