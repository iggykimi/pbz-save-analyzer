import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSaveBuffer } from './lib/pbzs-node.mjs';
import { analyzeParsedSave } from './docs/lib/analyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = path.join(__dirname, 'docs');
const CATALOG_DIR = path.join(DOCS_DIR, 'catalogs');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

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
  };
}

const CATALOGS = loadCatalogs();

function discoverSaveDir() {
  if (process.env.PBZ_SAVE_DIR && fs.existsSync(process.env.PBZ_SAVE_DIR)) {
    return path.resolve(process.env.PBZ_SAVE_DIR);
  }

  // Optional gitignored local override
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

  // Auto-discover Steam library folders on Windows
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
  '.svg': 'image/svg+xml',
};

const uploadCache = new Map();
const localFileCache = new Map();

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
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

    for (const item of savs) {
      delete item.mtimeMs;
      files.push(item);
    }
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

  // Strictly read-only open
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
  localFileCache.set(rel, { mtimeMs: st.mtimeMs, size: st.size, parsed });
  return { rel, parsed, mtime: st.mtime.toISOString(), size: st.size };
}

function readRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error(`El archivo supera el límite de ${Math.round(maxBytes / (1024 * 1024))} MB`));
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
      return sendJson(res, 200, listLocalSaves());
    }

    if (req.method === 'GET' && pathname === '/api/analyze') {
      const uploadId = url.searchParams.get('uploadId');
      const slotName = url.searchParams.get('slot');
      const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'es';

      if (uploadId) {
        const entry = uploadCache.get(uploadId);
        if (!entry) return sendError(res, 404, 'La partida cargada expiró; vuelve a seleccionarla.');
        const analysis = analyzeParsedSave(entry.parsed, CATALOGS, { slotName, lang });
        return sendJson(res, 200, {
          source: { type: 'upload', uploadId, name: entry.name, size: entry.size },
          ...analysis,
        });
      }

      const fileParam = url.searchParams.get('file') || 'PBZSaveGame.sav';
      const { rel, parsed, mtime, size } = getParsedLocalSave(fileParam);
      const analysis = analyzeParsedSave(parsed, CATALOGS, { slotName, lang });
      return sendJson(res, 200, {
        source: { type: 'local', file: rel, mtime, size },
        ...analysis,
      });
    }

    if (req.method === 'POST' && pathname === '/api/analyze-upload') {
      const body = await readRequestBody(req, MAX_UPLOAD_BYTES);
      const filename = url.searchParams.get('name') || 'uploaded.sav';
      const slotName = url.searchParams.get('slot');
      const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'es';
      const parsed = parseSaveBuffer(body);
      const uploadId = crypto.randomUUID();

      if (uploadCache.size >= 5) {
        const firstKey = uploadCache.keys().next().value;
        uploadCache.delete(firstKey);
      }
      uploadCache.set(uploadId, { name: filename, size: body.length, parsed });

      const analysis = analyzeParsedSave(parsed, CATALOGS, { slotName, lang });
      return sendJson(res, 200, {
        source: { type: 'upload', uploadId, name: filename, size: body.length },
        ...analysis,
      });
    }

    if (req.method === 'GET' && pathname === '/api/raw') {
      const uploadId = url.searchParams.get('uploadId');
      const fileParam = url.searchParams.get('file') || 'PBZSaveGame.sav';
      const slotName = url.searchParams.get('slot');
      const key = url.searchParams.get('key');

      let parsed;
      if (uploadId) {
        const entry = uploadCache.get(uploadId);
        if (!entry) return sendError(res, 404, 'Partida no encontrada.');
        parsed = entry.parsed;
      } else {
        parsed = getParsedLocalSave(fileParam).parsed;
      }

      const targetSlot = slotName && parsed.slots.has(slotName) ? slotName : '__Advanced__';
      const slotObj = parsed.slots.get(targetSlot);
      if (!slotObj) return sendError(res, 404, `Slot no encontrado: ${targetSlot}`);

      const doc = slotObj.document;
      if (!doc) {
        return sendJson(res, 200, { slot: targetSlot, key: null, data: slotObj.rawText });
      }
      const data = key && Object.prototype.hasOwnProperty.call(doc, key) ? doc[key] : doc;
      return sendJson(res, 200, { slot: targetSlot, key: key || '*', data });
    }

    if (req.method === 'GET') {
      return serveStatic(pathname, res);
    }

    sendError(res, 405, 'Método no permitido');
  } catch (err) {
    console.error('[PBZ Save Analyzer]', err);
    sendError(res, 400, err instanceof Error ? err.message : String(err));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Phantom Blade Zero Save Analyzer listo en http://${HOST}:${PORT}`);
  console.log(SAVE_DIR ? `Directorio local detectado (solo lectura): ${SAVE_DIR}` : 'Sin directorio local detectado (usa arrastrar y soltar en el navegador)');
});
