// Exercise the full editor → practice → review → edit cycle with real pointer events.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const url = process.env.PLAY_URL || 'http://localhost:5173/';
const errors = [];
async function open(width, height, touch) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: 'reduce',
  });
  page.on('pageerror', (error) => errors.push(error.message));
  // Force the Canvas fallback. The existing play/ghost checks cover WebGL.
  await page.route('**/vendor/three/**', (route) => route.abort());
  await page.goto(url);
  return page;
}
// Bottom-aligned default stage. Use the visible window to account for the
// guide's temporary zoom and automatic horizontal panning.
async function point(page, touch, x, y, focused = false) {
  const r = await page.locator('.viewport canvas').boundingBox();
  const [fraction, left] = await page
    .locator('.track .window')
    .evaluate((el) => [parseFloat(el.style.width) / 100, parseFloat(el.style.left) / 100]);
  const size = r.width / 80 / fraction;
  const px = r.x + (x + 0.5 - left * 80) * size;
  const floorPosition = r.height - (13.5 - y) * size;
  const py = r.y + (focused ? Math.max(floorPosition, r.height * 0.65) : floorPosition);
  if (touch) await page.touchscreen.tap(px, py);
  else await page.mouse.click(px, py);
}

async function check(width, height, touch) {
  const page = await open(width, height, touch);
  const $ = (selector) => page.locator(selector);
  const click = (selector) => (touch ? $(selector).tap() : $(selector).click());
  const layout = async () => {
    for (const selector of ['html', '.overview', '.jump-tools', '.run-body']) {
      if (await $(selector).isVisible()) {
        assert.ok(await $(selector).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), selector);
      }
    }
  };
  await click('#new');
  const before = await $('.track .window').evaluate((el) => el.style.width);
  await page.keyboard.press('j');
  await $('.jump-tools').waitFor();
  assert.match(await $('[data-short]').textContent(), /マス$/);
  assert.ok(
    parseFloat(await $('[data-long]').textContent()) > parseFloat(await $('[data-short]').textContent()),
  );
  await layout();
  await page.keyboard.press('Escape');
  assert.equal(await $('.track .window').evaluate((el) => el.style.width), before);
  assert.equal(await $('[data-tool=block]').getAttribute('aria-pressed'), 'true');

  await click('#jump-guide');
  await click('[data-direction="-1"]');
  await point(page, touch, 4, 10);
  assert.ok(await $('#jump-test').isDisabled());
  await point(page, touch, 4, 12);
  assert.ok(await $('#jump-test').isEnabled());
  assert.ok(await $('#undo').isDisabled());
  await click('#jump-test');
  await $('.playing').waitFor();
  await page.waitForFunction(() => document.querySelector('#hud b')?.textContent);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('Space', { delay: 300 });
  await page.keyboard.up('ArrowRight');
  await click('#pause');
  await click('[data-review]');
  await $('.run-report').waitFor();
  await layout();
  assert.match(await $('.run-status').textContent(), /途中から/);
  assert.ok(await $('[data-run-jump]').isVisible());
  await $('[data-run-time]').press('Home');
  assert.equal(await $('[data-run-end] small').textContent(), '左から5、上から12');
  await click('[data-run-end]');
  assert.equal(await $('[data-tool=pan]').getAttribute('aria-pressed'), 'true');
  await click('#run-report');
  await click('[data-run-toggle]');
  assert.equal(await $('#run-report.show-trail').count(), 0);
  await click('[data-tool=block]');
  await point(page, touch, 4, 11, true);
  await click('#run-report');
  assert.match(await $('.run-body').textContent(), /コースを変更/);
  assert.ok(await $('[data-run-replay]').isDisabled());
  await click('.run-report [data-close]');
  await click('#undo');
  await click('#run-report');
  assert.ok(await $('[data-run-replay]').isEnabled());
  await click('[data-run-replay]');
  await $('.playing').waitFor();
  assert.match(await $('.toolbar strong').textContent(), /テスト中/);
  await click('#edit');
  await click('#save');
  await $('#save:enabled:not(.unsaved)').waitFor();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jomaker.stages.v1'))[0].data);
  assert.deepEqual(saved.playerStart, { x: 2, y: 11 });
  assert.ok(!('points' in saved));
  assert.equal(await page.evaluate(() => localStorage.getItem('jomaker.draft.v1')), null);
  await page.close();
  console.log(`Playtest tools ${width}×${height} passed`);
}

async function checkMissAndClear() {
  const page = await open(390, 844, true);
  await page.evaluate(async () => {
    const { createStage, StageEditor, StageStore } = await import('./src/stage.js');
    const e = new StageEditor(createStage());
    e.place('spike', 6, 11);
    e.place('goal', 9, 11);
    new StageStore().save(e.stage);
  });
  await page.reload();
  await page.tap('[data-edit]');
  await page.tap('#jump-guide');
  await page.tap('#jump-test');
  await page.waitForFunction(() => document.querySelector('#hud b')?.textContent);
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => Number(document.querySelectorAll('#hud b')[2]?.textContent) >= 2);
  await page.keyboard.up('ArrowRight');
  await page.tap('#pause');
  await page.tap('[data-review]');
  const miss = page.locator('[data-run-miss=spike]');
  assert.equal(await miss.count(), 1);
  assert.match(await miss.textContent(), /回トゲ左から7、上から12/);
  assert.ok(parseInt(await miss.locator('b').textContent()) >= 2);
  await miss.tap();
  await page.tap('[data-tool=erase]');
  await point(page, true, 6, 11, true);
  await page.tap('#run-report');
  await page.tap('[data-run-replay]');
  await page.waitForFunction(() => document.querySelector('#hud b')?.textContent);
  await page.keyboard.down('ArrowRight');
  await page.waitForSelector('.clear-overlay');
  await page.keyboard.up('ArrowRight');
  await page.tap('[data-review]');
  assert.match(await page.locator('.run-status').textContent(), /途中から・クリア/);
  assert.equal(await page.locator('[data-run-miss]').count(), 0);
  for (const key of ['jomaker.records.v1', 'jomaker.ghosts.v1']) {
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), null);
  }
  await page.close();
  console.log('Grouped misses, course repair and practice clear passed');
}

try {
  await check(960, 680, false);
  await check(568, 320, true);
  await check(320, 568, true);
  await checkMissAndClear();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
