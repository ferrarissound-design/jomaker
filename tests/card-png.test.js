import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { COURSES } from '../src/courses.js';
import { createStage } from '../src/stage.js';
import { makeStageFile, readStageFile, MAX_CARD_BYTES } from '../src/card-png.js';

const tiny = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);
const canvas = { toBlob: (callback) => callback(new Blob([tiny], { type: 'image/png' })) };

test('a standard PNG text chunk holds only the ordinary stage code and preserves all image bytes', async () => {
  for (const { stage } of COURSES) {
    const file = await makeStageFile(canvas, stage);
    assert.equal(file.type, 'image/png');
    const bytes = Buffer.from(await file.arrayBuffer());
    const length = bytes.readUInt32BE(33);
    assert.ok(bytes.toString('ascii', 37).startsWith('tEXtJoMaker Stage\0JO1.'));
    assert.equal(crc32(bytes.subarray(37, 41 + length)), bytes.readUInt32BE(41 + length));
    assert.deepEqual(Buffer.concat([bytes.subarray(0, 33), bytes.subarray(45 + length)]), tiny);
    assert.deepEqual(await readStageFile(file), stage);
  }
});

test('custom Japanese titles and exact portal links round-trip independently of the filename', async () => {
  const stage = createStage();
  stage.name = '🌊 波と風 / <虹> & 森';
  stage.objects.push(
    { type: 'warp', x: 5, y: 11, props: { target: '15,11' } },
    { type: 'warp', x: 15, y: 11, props: { target: '5,11' } },
  );
  const file = await makeStageFile(canvas, stage);
  assert.doesNotMatch(file.name, /[<>/]/);
  assert.deepEqual(await readStageFile(new Blob([file])), stage);
});

test('reject images without level metadata, partial downloads, corruption and duplicate data', async () => {
  await assert.rejects(readStageFile(new Blob([tiny])), /ステージ情報/);
  await assert.rejects(readStageFile(new Blob(['abc'])), /PNG/);
  const file = await makeStageFile(canvas, createStage());
  const bytes = Buffer.from(await file.arrayBuffer());
  const end = 45 + bytes.readUInt32BE(33);
  await assert.rejects(readStageFile(file.slice(0, -1)), /壊れ/);
  await assert.rejects(readStageFile(new Blob([bytes.subarray(0, end), bytes.subarray(33)])), /壊れ/);
  for (const i of [20, 42, end - 12, end + 10]) {
    const broken = Buffer.from(bytes);
    broken[i] ^= 1;
    await assert.rejects(readStageFile(new Blob([broken])), /壊れ/);
  }
  bytes.writeUInt32BE(0xffffffff, 33);
  await assert.rejects(readStageFile(new Blob([bytes])), /壊れ/);
});

test('a valid PNG checksum does not bypass validation of stage data', async () => {
  const file = await makeStageFile(canvas, createStage());
  const bytes = Buffer.from(await file.arrayBuffer());
  const end = 41 + bytes.readUInt32BE(33);
  bytes.fill(65, bytes.indexOf('JO1.') + 4, end);
  bytes.writeUInt32BE(crc32(bytes.subarray(37, end)), end);
  await assert.rejects(readStageFile(new Blob([bytes])), /ステージ情報/);
});

test('reject oversized or failed exports and imports before reading their contents', async () => {
  await assert.rejects(readStageFile({ size: MAX_CARD_BYTES + 1 }), /12 MB/);
  for (const result of [null, { size: MAX_CARD_BYTES }]) {
    await assert.rejects(makeStageFile({ toBlob: (cb) => cb(result) }, createStage()), /作れません/);
  }
});
test('the downloadable bonus card contains the same stage that was playtested', async () => {
  const { readFile } = await import('node:fs/promises');
  const file = await readFile(new URL('../stages/bonus.png', import.meta.url));
  const stage = await readFile(new URL('../stages/bonus.json', import.meta.url), 'utf8');
  assert.deepEqual(await readStageFile(new Blob([file])), JSON.parse(stage));
});
