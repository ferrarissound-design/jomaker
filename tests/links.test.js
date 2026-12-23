import test from 'node:test';
import assert from 'node:assert/strict';
import { createStage } from '../src/stage.js';
import { encodeStage, makeLink, readLink } from '../src/share.js';

const base = 'https://example.org/jomaker/';
test('share link preserves JO1 stages at a subpath and leaves out query parameters', async () => {
  const stage = { ...createStage(), name: '海の向こうへ & 星 🌟' };
  const code = encodeStage(stage);
  const link = await makeLink(code, base + '?test=1#other');
  assert.ok(link.startsWith(base + '#stage='));
  assert.ok(link.length < code.length);
  assert.deepEqual(await readLink(new URL(link).hash), stage);
  assert.equal(await readLink('#other'), null);
});
test('corrupt and oversized links fail cleanly', async () => {
  const link = new URL(await makeLink('JO1.not_a_stage', base));
  for (const hash of ['#stage=', '#stage=###', link.hash, '#stage=' + 'x'.repeat(70000)]) {
    await assert.rejects(readLink(hash), /リンク/);
  }
  assert.equal(await makeLink('a'.repeat(2100000), base), null);
});
test('object keys cannot substitute for actual part names', () => {
  const stage = createStage();
  for (const type of ['toString', '__proto__', ['block']]) {
    stage.objects[0].type = type;
    assert.throws(() => encodeStage(stage), /パーツ/);
  }
});
