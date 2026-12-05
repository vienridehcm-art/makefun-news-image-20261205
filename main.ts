// news-image-20261205 — "The World in One Day — Saturday, 5 December 2026"
// Entrypoint: validates entry.png next to this file, then copies it to
// $MAKEFUN_OUTPUT_DIR/entry.png. Node 22+, stdlib only, no network.

import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1024 * 1024;
const MAX_DIM = 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// CRC-32 (IEEE 802.3), computed over chunk type + chunk data.
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function fail(message) {
  console.error(`news-image-20261205: ERROR: ${message}`);
  process.exit(1);
}

function validatePng(buf, label) {
  if (buf.length === 0) fail(`${label} is empty`);
  if (buf.length > MAX_BYTES) {
    fail(`${label} is ${buf.length} bytes, over the 1 MiB limit`);
  }
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    fail(`${label} does not start with the PNG signature`);
  }
  let offset = 8;
  let sawIhdr = false;
  let sawIend = false;
  while (offset < buf.length) {
    if (offset + 8 > buf.length) fail(`${label} is truncated inside a chunk header`);
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('latin1', offset + 4, offset + 8);
    if (offset + 12 + length > buf.length) fail(`${label} is truncated inside chunk ${type}`);
    const stored = buf.readUInt32BE(offset + 8 + length);
    const computed = crc32(
      Buffer.concat([Buffer.from(type, 'latin1'), buf.subarray(offset + 8, offset + 8 + length)]),
    );
    if (stored !== computed) fail(`${label} chunk ${type} has a bad CRC32`);
    if (type === 'IHDR') {
      sawIhdr = true;
      const width = buf.readUInt32BE(offset + 8);
      const height = buf.readUInt32BE(offset + 12);
      if (width > MAX_DIM || height > MAX_DIM) {
        fail(`${label} is ${width}x${height}, over the ${MAX_DIM}x${MAX_DIM} limit`);
      }
      console.log(`news-image-20261205: entry.png is ${width}x${height}, ${buf.length} bytes`);
    }
    offset += 12 + length;
    if (type === 'IEND') {
      sawIend = true;
      break;
    }
  }
  if (!sawIhdr) fail(`${label} has no IHDR chunk`);
  if (!sawIend) fail(`${label} has no IEND chunk`);
  if (offset !== buf.length) fail(`${label} has trailing bytes after IEND`);
}

function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = join(here, 'entry.png');
  let stat;
  try {
    stat = statSync(source);
  } catch {
    fail(`entry.png not found beside main.ts (looked at ${source})`);
  }
  if (!stat.isFile()) fail(`entry.png is not a regular file: ${source}`);
  const bytes = readFileSync(source);
  validatePng(bytes, 'entry.png');

  const outDir = process.env.MAKEFUN_OUTPUT_DIR;
  if (!outDir) fail('MAKEFUN_OUTPUT_DIR is not set');
  const outPath = resolve(join(outDir, 'entry.png'));
  let copied;
  try {
    mkdirSync(dirname(outPath), { recursive: true });
    copyFileSync(source, outPath);
    copied = readFileSync(outPath);
  } catch (err) {
    fail(`could not write ${outPath}: ${err.message}`);
  }
  if (!copied.equals(bytes)) fail('copied file differs from entry.png');
  const sha256 = createHash('sha256').update(copied).digest('hex');
  console.log(`news-image-20261205: copied entry.png to ${outPath}`);
  console.log(`news-image-20261205: sha256 ${sha256}`);
}

main();
