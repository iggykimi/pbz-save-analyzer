import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Extractor, initSync } from '../docs/vendor/oozextract/oozextract.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WASM_PATH = path.resolve(__dirname, '../docs/vendor/oozextract/oozextract_bg.wasm');

export const PBZS_BUILD_KEY_HEX =
  '15a1fe0f55e0eb298e7c9461548351696a2a0700ed2d17ba1f871457e8f93e2d';
export const PBZS_BUILD_KEY = Buffer.from(PBZS_BUILD_KEY_HEX, 'hex');

const OUTER_HEADER_SIZE = 12;
const BLOCK_HEADER_SIZE = 8;
const NONCE_SIZE = 12;
const TAG_SIZE = 16;
const SEALED_OVERHEAD = BLOCK_HEADER_SIZE + NONCE_SIZE + TAG_SIZE;
const MAX_SLOT_UNCOMPRESSED_SIZE = 16 * 1024 * 1024;

let wasmInitialized = false;

function ensureOodleInit() {
  if (wasmInitialized) return;
  const wasmBytes = fs.readFileSync(WASM_PATH);
  initSync({ module: wasmBytes });
  wasmInitialized = true;
}

export function unsealBlock(block, key = PBZS_BUILD_KEY) {
  if (!Buffer.isBuffer(block)) block = Buffer.from(block);
  if (block.length < BLOCK_HEADER_SIZE) {
    throw new Error('PBZS block truncated (missing 8-byte header)');
  }
  if (block.subarray(0, 4).toString('ascii') !== 'PBZS') {
    throw new Error('Invalid PBZS block magic');
  }
  if (block[4] !== 1) {
    throw new Error(`Unsupported PBZS block version: ${block[4]}`);
  }
  const sealed = block[5];
  if (sealed === 0) return block.subarray(BLOCK_HEADER_SIZE);
  if (sealed !== 1) throw new Error(`Invalid PBZS sealed flag: ${sealed}`);
  if (block.length < SEALED_OVERHEAD) throw new Error('PBZS sealed block truncated');

  const nonce = block.subarray(BLOCK_HEADER_SIZE, BLOCK_HEADER_SIZE + NONCE_SIZE);
  const tag = block.subarray(BLOCK_HEADER_SIZE + NONCE_SIZE, SEALED_OVERHEAD);
  const ciphertext = block.subarray(SEALED_OVERHEAD);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function decompressOodle(input, expectedSize) {
  if (
    !Number.isSafeInteger(expectedSize) ||
    expectedSize < 0 ||
    expectedSize > MAX_SLOT_UNCOMPRESSED_SIZE
  ) {
    throw new RangeError(`Invalid Oodle expectedSize: ${expectedSize}`);
  }
  if (expectedSize === 0) return Buffer.alloc(0);

  ensureOodleInit();
  const extractor = Extractor.new();
  try {
    const out = extractor.extract(
      input instanceof Uint8Array ? input : new Uint8Array(input),
      expectedSize,
    );
    if (out.length !== expectedSize) {
      throw new Error(`Oodle size mismatch: expected ${expectedSize}, got ${out.length}`);
    }
    return Buffer.from(out.buffer, out.byteOffset, out.byteLength);
  } finally {
    extractor.free();
  }
}

export function parseSaveBuffer(rawBuffer, key = PBZS_BUILD_KEY) {
  const buf = Buffer.isBuffer(rawBuffer) ? rawBuffer : Buffer.from(rawBuffer);
  if (buf.length < OUTER_HEADER_SIZE) throw new Error('Save file too small for PBZS header');
  if (buf.subarray(0, 4).toString('ascii') !== 'PBZS') {
    throw new Error('Not a valid PBZS save file (missing PBZS magic)');
  }

  const version = buf[4];
  const flags = buf[5];
  const slotCount = buf.readUInt16LE(6);
  const dirSize = buf.readUInt32LE(8);

  if (version !== 3) throw new Error(`Unsupported PBZS container version: ${version}`);
  if (OUTER_HEADER_SIZE + dirSize > buf.length) {
    throw new Error('PBZS directory block extends past EOF');
  }

  const dirPlain = unsealBlock(buf.subarray(OUTER_HEADER_SIZE, OUTER_HEADER_SIZE + dirSize), key);
  const dataBase = OUTER_HEADER_SIZE + dirSize;

  const entries = [];
  let off = OUTER_HEADER_SIZE;
  for (let i = 0; i < slotCount; i++) {
    if (off + 2 > dirPlain.length) throw new Error(`Directory entry ${i} truncated`);
    const nameLen = dirPlain.readUInt16LE(off);
    off += 2;
    if (nameLen === 0) {
      if (dirPlain.subarray(off - 2).every((b) => b === 0)) break;
      throw new Error(`Unexpected empty slot name at directory entry ${i}`);
    }
    if (off + nameLen + 14 > dirPlain.length) {
      throw new Error(`Directory entry ${i} metadata truncated`);
    }
    const name = dirPlain.subarray(off, off + nameLen).toString('utf8');
    off += nameLen;
    const compression = dirPlain[off];
    const encrypted = dirPlain[off + 1];
    const uncompressedSize = dirPlain.readUInt32LE(off + 2);
    const relOffset = dirPlain.readUInt32LE(off + 6);
    const blockLength = dirPlain.readUInt32LE(off + 10);
    off += 14;

    entries.push({ name, compression, encrypted, uncompressedSize, relOffset, blockLength });
  }

  const slots = new Map();
  for (const entry of entries) {
    const start = dataBase + entry.relOffset;
    const end = start + entry.blockLength;
    if (start < dataBase || end > buf.length) throw new Error(`Slot "${entry.name}" out of bounds`);

    let payload = buf.subarray(start, end);
    const hasMagic = payload.length >= 4 && payload.subarray(0, 4).toString('ascii') === 'PBZS';
    if (entry.encrypted === 1 || hasMagic) {
      payload = unsealBlock(payload, key);
    }

    let decompressed;
    if (entry.compression === 0) decompressed = payload;
    else if (entry.compression === 1) decompressed = zlib.inflateSync(payload);
    else if (entry.compression === 2) decompressed = decompressOodle(payload, entry.uncompressedSize);
    else throw new Error(`Unknown compression algorithm ${entry.compression} in slot "${entry.name}"`);

    const text = decompressed.toString('utf8');
    let document = null;
    let parseError = null;
    try {
      document = JSON.parse(text);
    } catch (err) {
      parseError = err instanceof Error ? err.message : String(err);
    }

    slots.set(entry.name, {
      name: entry.name,
      compression: entry.compression,
      encrypted: entry.encrypted,
      uncompressedSize: entry.uncompressedSize,
      compressedSize: entry.blockLength,
      document,
      rawText: document === null ? text : null,
      parseError,
    });
  }

  return { version, flags, slotCount, entries, slots };
}
