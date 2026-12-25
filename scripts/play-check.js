// Exercise a running static build. A browser with software WebGL is sufficient.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--enable-unsafe-swiftshader'],
});
const root = process.env.PLAY_URL || 'http://localhost:5173/';
try {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 880, height: 600 }, reducedMotion: 'reduce' });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (res) => {
    if (!res.ok()) errors.push(res.url());
  });
  await page.goto(root);
  await page.click('#new');
  await page.fill('#name', 'テスト用・島');
  await page.click('#share');
  await page.click('[data-link]');
  const link = await page.inputValue('.share-code');
  assert.ok(link.startsWith(root + '#stage='));
  await page.click('[data-close]');
  await page.click('[data-tool="practice"]');
  await page.click('#to-goal');
  const bounds = await page.locator('.viewport canvas').boundingBox();
  // Column 24 is centered after jumping to the goal. Start one tile to the left.
  const tile = Math.max(36, bounds.height / 14);
  await page.mouse.click(bounds.x + bounds.width / 2 - tile, bounds.y + bounds.height - 2.5 * tile);
  await page.waitForFunction(() => document.getElementById('hud')?.textContent);
  assert.match(await page.textContent('.toolbar strong'), /テスト中/);
  await page.evaluate(() => {
    const gl = document.querySelector('.viewport canvas').getContext('webgl2');
    if (!gl) throw Error('2.5D renderer did not start');
    gl.getExtension('WEBGL_lose_context').loseContext();
  });
  await page.waitForFunction(() => document.querySelector('.viewport canvas')?.getContext('2d'));
  await page.keyboard.down('ArrowRight');
  await page.waitForSelector('.clear-overlay');
  await page.keyboard.up('ArrowRight');
  assert.equal(await page.evaluate(() => localStorage.getItem('jomaker.records.v1')), null);
  assert.equal(await page.evaluate(() => localStorage.getItem('jomaker.ghosts.v1')), null);
  await page.click('#return');
  assert.equal(await page.inputValue('#name'), 'テスト用・島');
  const draft = await page.evaluate(() => localStorage.getItem('jomaker.draft.v1'));
  assert.deepEqual(JSON.parse(draft).data.playerStart, { x: 2, y: 11 });
  await page.reload();
  await page.goto(link);
  await page.click('[data-play-code]');
  await page.waitForSelector('#pause');
  await page.click('#home');
  assert.equal(await page.evaluate(() => localStorage.getItem('jomaker.draft.v1')), draft);
  await page.click('[data-course="0"]');
  await page.click('#edit');
  await page.click('[data-cancel]');
  await page.click('#pause-home');
  await page.click('[data-restore]');
  assert.equal(await page.inputValue('#name'), 'テスト用・島');
  assert.deepEqual(errors, []);
  console.log('WebGL, context loss recovery, practice mode, shared links and separate draft passed');
} finally {
  await browser.close();
}
