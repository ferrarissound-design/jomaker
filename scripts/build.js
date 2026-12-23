import { mkdir, copyFile, cp, readFile, rm } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import path from 'node:path';

async function validatePng(file) {
  const bytes = await readFile(file);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!bytes.subarray(0, 8).equals(signature)) throw new Error(`Invalid PNG signature: ${file}`);
  const idat = [];
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (end > bytes.length) throw new Error(`Truncated PNG chunk: ${file}`);
    if (type === 'IDAT') idat.push(bytes.subarray(offset + 8, offset + 8 + length));
    offset = end;
  }
  if (!idat.length) throw new Error(`PNG has no image data: ${file}`);
  inflateSync(Buffer.concat(idat));
}

const target = path.resolve('dist');
if (path.dirname(target) !== process.cwd() || path.basename(target) !== 'dist')
  throw new Error('Unsafe output directory');
await rm(target, { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await copyFile('index.html', 'dist/index.html');
await cp('src', 'dist/src', { recursive: true });
await cp('stages', 'dist/stages', { recursive: true });
await copyFile('sunrise_at_pixel_peak.mp3', 'dist/sunrise_at_pixel_peak.mp3');
await copyFile('ジャンプ.mp3', 'dist/ジャンプ.mp3');
await copyFile('可愛く着地.mp3', 'dist/可愛く着地.mp3');
for (const file of [
  'TOA-alternating-walk.png',
  'CBED4124-3DEC-4943-8F26-61C3163030A8.png',
  '631E092E-B66C-42C9-ACD8-BFDF3E25AFC7.png',
]) {
  await validatePng(file);
  await copyFile(file, `dist/${file}`);
}
console.log('Built dist/');
