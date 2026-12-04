// News image entry for make.fun news-image-20261204 (Node 22, standard library only).
//
// The entry is one picture that sums up Friday 4 December 2026: a one-page
// newspaper front page. The lead is Kim Jong Un heading home after his first
// state visit to China; around it, the Senate grilling Nvidia's chief over
// chips reaching China, the strongest El Nino on record peaking, and the AI
// firms' joint call for quantum-safe encryption, plus eight briefs from the
// day. The picture itself lives in this repository as entry.png, and this
// program's only job is to deliver those exact bytes to /output/entry.png.
//
// Deterministic by construction: it copies bytes, writes no timestamps and
// takes no input, so two runs in the sandbox produce the same file.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(HERE, 'entry.png');
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const TARGET = join(OUT_DIR, 'entry.png');

// The competition gate: a whole PNG, at most 1 MiB and at most 1024 by 1024.
const MAX_BYTES = 1048576;
const MAX_WIDTH = 1024;
const MAX_HEIGHT = 1024;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function die(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

// A CRC-32 table built at runtime, so the check needs no lookup data.
function crcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

const CRC = crcTable();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u32be(bytes: Uint8Array, at: number): number {
  return ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
}

// Walk every PNG chunk, checking its CRC and that the file ends exactly on
// IEND. Returns the IHDR size, or throws on the first problem found.
function inspectPng(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 8 || !PNG_MAGIC.every((v, i) => bytes[i] === v)) {
    die('entry.png is not a PNG (bad signature)');
  }
  let at = 8;
  let seenIhdr = false;
  let seenIend = false;
  let width = 0;
  let height = 0;
  while (at + 12 <= bytes.length) {
    const length = u32be(bytes, at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (at + 12 + length > bytes.length) die(`PNG chunk ${type} runs past the end of the file`);
    const stored = u32be(bytes, at + 8 + length);
    const actual = crc32(bytes.subarray(at + 4, at + 8 + length));
    if (stored !== actual) die(`PNG chunk ${type} has a bad CRC`);
    if (type === 'IHDR') {
      if (seenIhdr) die('PNG has two IHDR chunks');
      seenIhdr = true;
      width = u32be(bytes, at + 8);
      height = u32be(bytes, at + 12);
    }
    if (type === 'IEND') {
      seenIend = true;
      if (length !== 0) die('PNG IEND chunk is not empty');
      if (at + 12 + length !== bytes.length) die('bytes follow the PNG IEND chunk');
      break;
    }
    at += 12 + length;
  }
  if (!seenIhdr) die('PNG has no IHDR chunk');
  if (!seenIend) die('PNG has no IEND chunk');
  return { width, height };
}

const bytes = readFileSync(SOURCE);
if (bytes.length > MAX_BYTES) {
  die(`entry.png is ${bytes.length.toLocaleString('en-US')} bytes (max ${MAX_BYTES.toLocaleString('en-US')})`);
}
const { width, height } = inspectPng(bytes);
if (width > MAX_WIDTH || height > MAX_HEIGHT) {
  die(`entry.png is ${width}x${height} pixels (max ${MAX_WIDTH}x${MAX_HEIGHT})`);
}

mkdirSync(OUT_DIR, { recursive: true });
copyFileSync(SOURCE, TARGET);

const delivered = statSync(TARGET).size;
const sha = createHash('sha256').update(bytes).digest('hex');
const writtenBack = readFileSync(TARGET);
if (!writtenBack.equals(bytes)) die('delivered entry.png differs from the repository copy');
console.log(`delivered entry.png (${delivered} bytes, ${width}x${height}, sha256 ${sha.slice(0, 16)}...)`);
