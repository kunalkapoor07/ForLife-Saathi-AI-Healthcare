import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { LANG_NAME } from '../shared/i18n.ts';

/** The characters a WOFF2 file has a shape for. The character map is stored as it is, so unpacking the file is enough. */
function covered(file: URL): Set<number> {
  const bytes = readFileSync(file);
  let at = 48;
  const number = () => { let n = 0; for (;;) { const b = bytes[at++]!; n = n * 128 + (b & 127); if (b < 128) return n; } };
  const count = bytes.readUInt16BE(12);
  let start = 0;
  let cmap: [start: number, length: number] | null = null;
  for (let i = 0; i < count; i++) {
    const flags = bytes[at++]!;
    const tag = flags & 63;
    if (tag === 63) at += 4;
    const plain = number();
    // glyf (10) and loca (11) are rebuilt by default; every other table only when it says so.
    const changed = tag === 10 || tag === 11 ? flags >> 6 !== 3 : flags >> 6 !== 0;
    const length = changed ? number() : plain;
    if (tag === 0) cmap = [start, length];
    start += length;
  }
  const all = brotliDecompressSync(bytes.subarray(at, at + bytes.readUInt32BE(20)));
  const map = all.subarray(cmap![0], cmap![0] + cmap![1]);
  const found = new Set<number>();
  for (let i = 0; i < map.readUInt16BE(2); i++) {
    const table = map.subarray(map.readUInt32BE(8 + i * 8));
    if (table.readUInt16BE(0) !== 4) continue; // format 4 holds every character used here
    const segments = table.readUInt16BE(6) / 2;
    for (let s = 0; s < segments; s++) {
      const end = table.readUInt16BE(14 + s * 2);
      const first = table.readUInt16BE(16 + (segments + s) * 2);
      for (let c = first; c <= end && c !== 0xffff; c++) found.add(c);
    }
  }
  return found;
}

test.each(['hi', 'kn'] as const)('the small font for the %s language button has every letter of its name, and only those', (lang) => {
  const letters = [...LANG_NAME[lang]].map((c) => c.codePointAt(0)!);
  expect([...covered(new URL(`../web/src/fonts/name-${lang}.woff2`, import.meta.url))].sort()).toEqual([...new Set(letters)].sort());
});
