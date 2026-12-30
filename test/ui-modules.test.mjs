import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const UI_DIR = path.join(DOCS, 'ui');

test('all UI ES modules pass node --check and avoid innerHTML/outerHTML/eval', () => {
  const uiFiles = fs.readdirSync(UI_DIR).filter((f) => f.endsWith('.js')).sort();
  assert.ok(uiFiles.length >= 7, `Expected >= 7 ui modules, found ${uiFiles.length}`);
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
