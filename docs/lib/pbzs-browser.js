import initOozextract, { Extractor } from '../vendor/oozextract/oozextract.js';

export const PBZS_BUILD_KEY_HEX =
  '15a1fe0f55e0eb298e7c9461548351696a2a0700ed2d17ba1f871457e8f93e2d';

const OUTER_HEADER_SIZE = 12;
const BLOCK_HEADER_SIZE = 8;
const NONCE_SIZE = 12;
const TAG_SIZE = 16;
const SEALED_OVERHEAD = BLOCK_HEADER_SIZE + NONCE_SIZE + TAG_SIZE;
const MAX_SLOT_UNCOMPRESSED_SIZE = 16 * 1024 * 1024;

let wasmInitPromise = null;
const cryptoKeyCache = new Map();

export function validateKeyHex(hex) {
  const clean = String(hex || '').trim().replace(/^0x/i, '');
  return /^[0-9a-fA-F]{64}$/.test(clean) ? clean.toLowerCase() : null;
}

function hexToBytes(hex) {
  const clean = validateKeyHex(hex);
  if (!clean) {
    throw new Error('AES-256 key must be 64 hex characters (32 bytes)');
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function getAesKey(keyHex = PBZS_BUILD_KEY_HEX) {
  const clean = validateKeyHex(keyHex) || PBZS_BUILD_KEY_HEX;
  if (!cryptoKeyCache.has(clean)) {
    const raw = hexToBytes(clean);
    const p = globalThis.crypto.subtle.importKey(
      'raw',
      raw,
      'AES-GCM',
      false,
      ['decrypt'],
    );
    cryptoKeyCache.set(clean, p);
  }
  return cryptoKeyCache.get(clean);
}

async function ensureWasmReady() {
  if (!wasmInitPromise) {
    const wasmUrl = new URL('../vendor/oozextract/oozextract_bg.wasm', import.meta.url);
    wasmInitPromise = initOozextract({ module_or_path: wasmUrl });
  }
  return wasmInitPromise;
}

function readU16LE(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32LE(bytes, offset) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function asciiAt(bytes, offset, len) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

export async function unsealPbzsBlock(block, keyHex = PBZS_BUILD_KEY_HEX) {
  if (block.length < BLOCK_HEADER_SIZE) {
    throw new Error('PBZS block truncated (missing 8-byte header)');
  }
  if (asciiAt(block, 0, 4) !== 'PBZS') {
    throw new Error('Invalid PBZS block magic');
  }
  if (block[4] !== 1) {
    throw new Error(`Unsupported PBZS block version: ${block[4]}`);
  }
  const sealed = block[5];
  if (sealed === 0) {
    return block.subarray(BLOCK_HEADER_SIZE);
  }
  if (sealed !== 1) {
    throw new Error(`Invalid PBZS sealed flag: ${sealed}`);
  }
  if (block.length < SEALED_OVERHEAD) {
    throw new Error('PBZS sealed block truncated');
  }

  const nonce = block.subarray(BLOCK_HEADER_SIZE, BLOCK_HEADER_SIZE + NONCE_SIZE);
  const tag = block.subarray(BLOCK_HEADER_SIZE + NONCE_SIZE, SEALED_OVERHEAD);
  const ciphertext = block.subarray(SEALED_OVERHEAD);

  const payload = new Uint8Array(ciphertext.length + TAG_SIZE);
  payload.set(ciphertext, 0);
  payload.set(tag, ciphertext.length);

  const key = await getAesKey(keyHex);
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce, tagLength: TAG_SIZE * 8 },
    key,
    payload,
  );
  return new Uint8Array(plainBuf);
}

async function decompressZlib(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported in this browser');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function decompressOodle(bytes, expectedSize) {
  if (
    !Number.isSafeInteger(expectedSize) ||
    expectedSize < 0 ||
    expectedSize > MAX_SLOT_UNCOMPRESSED_SIZE
  ) {
    throw new RangeError(`Invalid Oodle expectedSize: ${expectedSize}`);
  }
  if (expectedSize === 0) return new Uint8Array(0);

  await ensureWasmReady();
  const extractor = Extractor.new();
  try {
    const out = extractor.extract(bytes, expectedSize);
    if (out.length !== expectedSize) {
      throw new Error(`Oodle size mismatch: expected ${expectedSize}, got ${out.length}`);
    }
    return out;
  } finally {
    extractor.free();
  }
}

export async function parseSaveArrayBuffer(arrayBuffer, keyHex = PBZS_BUILD_KEY_HEX) {
  const buf = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  if (buf.length < OUTER_HEADER_SIZE) {
    throw new Error('Save file too small for PBZS header');
  }
  if (asciiAt(buf, 0, 4) !== 'PBZS') {
    throw new Error('Not a valid PBZS save file (missing PBZS magic)');
  }

  const version = buf[4];
  const flags = buf[5];
  const slotCount = readU16LE(buf, 6);
  const dirSize = readU32LE(buf, 8);

  if (version !== 3) {
    throw new Error(`Unsupported PBZS container version: ${version}`);
  }
  if (OUTER_HEADER_SIZE + dirSize > buf.length) {
    throw new Error('PBZS directory block extends past EOF');
  }

  const dirPlain = await unsealPbzsBlock(
    buf.subarray(OUTER_HEADER_SIZE, OUTER_HEADER_SIZE + dirSize),
    keyHex,
  );
  const dataBase = OUTER_HEADER_SIZE + dirSize;
  const textDecoder = new TextDecoder('utf-8');

  const entries = [];
  let off = OUTER_HEADER_SIZE;
  for (let i = 0; i < slotCount; i++) {
    if (off + 2 > dirPlain.length) {
      throw new Error(`Directory entry ${i} truncated`);
    }
    const nameLen = readU16LE(dirPlain, off);
    off += 2;
    if (nameLen === 0) {
      let allZero = true;
      for (let j = off - 2; j < dirPlain.length; j++) {
        if (dirPlain[j] !== 0) {
          allZero = false;
          break;
        }
      }
      if (allZero) break;
      throw new Error(`Unexpected empty slot name at directory entry ${i}`);
    }
    if (off + nameLen + 14 > dirPlain.length) {
      throw new Error(`Directory entry ${i} metadata truncated`);
    }
    const name = textDecoder.decode(dirPlain.subarray(off, off + nameLen));
    off += nameLen;
    const compression = dirPlain[off];
    const encrypted = dirPlain[off + 1];
    const uncompressedSize = readU32LE(dirPlain, off + 2);
    const relOffset = readU32LE(dirPlain, off + 6);
    const blockLength = readU32LE(dirPlain, off + 10);
    off += 14;

    entries.push({ name, compression, encrypted, uncompressedSize, relOffset, blockLength });
  }

  const slots = new Map();
  for (const entry of entries) {
    const start = dataBase + entry.relOffset;
    const end = start + entry.blockLength;
    if (start < dataBase || end > buf.length) {
      throw new Error(`Slot "${entry.name}" out of bounds`);
    }

    let payload = buf.subarray(start, end);
    const hasMagic = payload.length >= 4 && asciiAt(payload, 0, 4) === 'PBZS';
    if (entry.encrypted === 1 || hasMagic) {
      payload = await unsealPbzsBlock(payload, keyHex);
    }

    let decompressed;
    if (entry.compression === 0) {
      decompressed = payload;
    } else if (entry.compression === 1) {
      decompressed = await decompressZlib(payload);
    } else if (entry.compression === 2) {
      decompressed = await decompressOodle(payload, entry.uncompressedSize);
    } else {
      throw new Error(`Unknown compression algorithm ${entry.compression} in slot "${entry.name}"`);
    }

    const text = textDecoder.decode(decompressed);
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

  return {
    version,
    flags,
    slotCount,
    entries,
    slots,
  };
}
