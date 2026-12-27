// Optional Playwright check against npm run dev or the static build at PLAY_URL.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

async function check(width, height, touch) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const $ = (selector) => page.locator(selector);
  const click = (selector) => (touch ? $(selector).tap() : $(selector).click());
  const session = touch && (await page.context().newCDPSession(page));
  const touchEvent = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const canvas = $('.viewport canvas');
  const cell = async (x, y) => {
    const r = await canvas.boundingBox();
    const size = r.width / 80 / (await $('.track .window').evaluate((w) => parseFloat(w.style.width) / 100));
    return { x: r.x + (x + 0.5) * size, y: r.y + r.height - (13.5 - y) * size };
  };
  const press = async (x, y) => {
    const p = await cell(x, y);
    if (touch) await touchEvent('touchStart', [p]);
    else {
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
    }
  };
  const release = async (cancel = false) => {
    if (touch) await touchEvent(cancel ? 'touchCancel' : 'touchEnd', []);
    else {
      if (cancel) await page.keyboard.press('Escape');
      await page.mouse.up();
    }
  };
  const tap = async (x, y) => {
    await press(x, y);
    await release();
  };
  const save = async () => {
    await click('#save');
    await $('#save:enabled:not(.unsaved)').waitFor();
    return page.evaluate(() => JSON.parse(localStorage.getItem('jomaker.stages.v1'))[0].data);
  };
  await page.goto(process.env.PLAY_URL || 'http://localhost:5173/');
  await click('#new');
  const original = await save();
  const initialMap = await $('.track .window').evaluate((w) => w.style.width);
  await click('[data-group="セット"]');
  assert.equal(await $('.palette button:visible').count(), 9);
  assert.equal(await $('[data-tool="stamp-arc"]').getAttribute('aria-pressed'), 'true');
  assert.ok(await $('.groups').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await press(5, 10);
  assert.ok(await $('#undo').isDisabled());
  await release(true);
  assert.deepEqual(await save(), original);
  await tap(1, 11);
  assert.deepEqual(await save(), original);
  const origin = await cell(4, 10);
  const dest = await cell(5, 11);
  await press(4, 10);
  if (touch) {
    // A one-event fling can suppress the next tap in Chromium. Drag across
    // frames like a finger, keeping the save tap immediately after release.
    for (let step = 1; step <= 5; step++) {
      await page.evaluate(() => new Promise(requestAnimationFrame));
      await touchEvent('touchMove', [
        {
          x: origin.x + ((dest.x - origin.x) * step) / 5,
          y: origin.y + ((dest.y - origin.y) * step) / 5,
        },
      ]);
    }
  } else await page.mouse.move(dest.x, dest.y, { steps: 4 });
  assert.ok(await $('#undo').isDisabled());
  // End the simulated drag at rest. A nonzero fling velocity can make
  // Chromium deliver pointerup but suppress the following Save click.
  if (touch) await page.waitForTimeout(80);
  await release();
  // Distinguish a failed drop from a failed save. A touch gesture can still be
  // reaching the page when the input protocol has acknowledged touchEnd.
  await $('#undo:enabled').waitFor();
  await $('#save.unsaved').waitFor();
  const placed = await save();
  assert.equal(placed.objects.length, original.objects.length + 5);
  assert.deepEqual(
    placed.objects.filter((o) => o.type === 'coin').map((o) => [o.x, o.y]),
    [
      [5, 9],
      [4, 10],
      [6, 10],
      [3, 11],
      [7, 11],
    ],
  );
  await tap(5, 11);
  await click('#undo');
  assert.deepEqual(await save(), original);
  await click('#redo');
  assert.deepEqual(await save(), placed);
  await click('[data-tool="stamp-warp"]');
  await tap(5, 8);
  await $('#save.unsaved').waitFor();
  const warps = (await save()).objects.filter((o) => o.type === 'warp');
  assert.deepEqual(
    warps.map((o) => o.props.target),
    ['7,8', '3,8'],
  );
  await click('[data-group="すべて"]');
  assert.equal(await $('.track .window').evaluate((w) => w.style.width), initialMap);
  assert.equal(await $('.palette .stamp:visible').count(), 0);
  await click('[data-tool="erase"]');
  await tap(3, 11);
  assert.equal((await save()).objects.filter((o) => o.type === 'coin').length, 4);
  // Leaving the zoomed-out palette must keep the last column in view.
  await $('#scroll').press('End');
  for (const category of ['セット', 'すべて']) {
    await click(`[data-group="${category}"]`);
    const edge = await $('.track .window').evaluate(
      (w) => parseFloat(w.style.left) + parseFloat(w.style.width),
    );
    assert.ok(Math.abs(edge - 100) < 0.1, category + ' lost the right edge');
  }
  await $('#scroll').press('ArrowLeft');
  const nearEnd = await $('#scroll').inputValue();
  await click('[data-group="セット"]');
  await click('[data-group="すべて"]');
  assert.equal(await $('#scroll').inputValue(), nearEnd);
  await click('[data-group="セット"]');
  await $('#scroll').press('Home');
  await click('[data-group="すべて"]');
  assert.equal(await $('#scroll').inputValue(), '0', 'preserve a pan made while placing sets');
  assert.deepEqual(errors, []);
  await page.context().close();
  console.log('Set palette passed at ' + width + ' × ' + height);
}

try {
  await check(1280, 800, false);
  await check(390, 844, true);
  await check(568, 320, true);
} finally {
  await browser.close();
}
