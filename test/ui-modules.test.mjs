import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const UI_DIR = path.join(DOCS, 'ui');

function extractExports(src) {
  const names = new Set();
  for (const m of src.matchAll(/\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of src.matchAll(/\bexport\s+(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of src.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const pieces = cleaned.split(/\s+as\s+/);
      names.add((pieces[1] || pieces[0]).trim());
    }
  }
  return names;
}

test('all UI ES modules pass node --check and avoid innerHTML/outerHTML/eval', () => {
  const uiFiles = fs.readdirSync(UI_DIR).filter((f) => f.endsWith('.js')).sort();
  assert.ok(uiFiles.length >= 13, `Expected >= 13 ui modules, found ${uiFiles.length}`);
  const targets = [
    path.join(DOCS, 'app.js'),
    ...uiFiles.map((f) => path.join(UI_DIR, f)),
  ];
  for (const file of targets) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /\.(innerHTML|outerHTML)\b/, `${path.basename(file)} must not use innerHTML/outerHTML`);
    assert.doesNotMatch(src, /\beval\s*\(/, `${path.basename(file)} must not use eval()`);
  }
});

test('all docs/ui/*.js modules are cached in docs/sw.js CORE_ASSETS', () => {
  const sw = fs.readFileSync(path.join(DOCS, 'sw.js'), 'utf8');
  const uiFiles = fs.readdirSync(UI_DIR).filter((f) => f.endsWith('.js')).sort();
  for (const file of uiFiles) {
    const entry = `'./ui/${file}'`;
    assert.ok(sw.includes(entry), `docs/sw.js is missing ${entry} in CORE_ASSETS`);
  }
});

test('every CORE_ASSETS entry in docs/sw.js exists on disk under docs/', () => {
  const sw = fs.readFileSync(path.join(DOCS, 'sw.js'), 'utf8');
  const blockMatch = sw.match(/const\s+CORE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(blockMatch, 'Could not locate CORE_ASSETS in docs/sw.js');
  const entries = [...blockMatch[1].matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);
  assert.ok(entries.length > 0, 'CORE_ASSETS must not be empty');
  for (const rel of entries) {
    if (rel === './') continue;
    const abs = path.join(DOCS, rel.slice(2));
    assert.ok(fs.existsSync(abs), `docs/sw.js CORE_ASSETS entry does not exist on disk: ${rel}`);
  }
});

test('every local named import in docs/app.js and docs/ui/*.js is exported by its target module', () => {
  const uiFiles = fs.readdirSync(UI_DIR).filter((f) => f.endsWith('.js')).sort();
  const sources = [
    path.join(DOCS, 'app.js'),
    ...uiFiles.map((f) => path.join(UI_DIR, f)),
  ];
  for (const file of sources) {
    const src = fs.readFileSync(file, 'utf8');
    const dir = path.dirname(file);
    for (const m of src.matchAll(/\bimport\s*\{([\s\S]*?)\}\s*from\s*'(\.[^']+)'/g)) {
      const target = path.resolve(dir, m[2]);
      assert.ok(fs.existsSync(target), `${path.basename(file)} imports missing module ${m[2]}`);
      const exported = extractExports(fs.readFileSync(target, 'utf8'));
      for (const spec of m[1].split(',')) {
        const cleaned = spec.trim();
        if (!cleaned) continue;
        const importedName = cleaned.split(/\s+as\s+/)[0].trim();
        assert.ok(
          exported.has(importedName),
          `${path.basename(file)} imports '${importedName}' from ${m[2]}, which does not export it`,
        );
      }
    }
  }
});
