// Optional Playwright check. Start npm run dev in a separate shell first.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

async function check(width, height, mobile) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const session = mobile && (await context.newCDPSession(page));
  const $ = (selector) => page.locator(selector);
  const click = (selector) => $(selector).click();
  const canvas = $('.viewport canvas');
  const cell = async (x, y) => {
    const box = await canvas.boundingBox();
    const size = Math.max(36, box.height / 14);
    return { x: box.x + (x + 0.5) * size, y: box.y + box.height - (13.5 - y) * size };
  };
  const place = async (column, row) => {
    const { x, y } = await cell(column, row);
    if (mobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  const drag = async (from, to, row, cancel = false) => {
    const a = await cell(from, row);
    const b = await cell(to, row);
    if (mobile) {
      const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
      await touch('touchStart', [a]);
      await touch('touchMove', [b]);
      await touch(cancel ? 'touchCancel' : 'touchEnd', []);
    } else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 4 });
      if (cancel) await page.keyboard.press('Escape');
      await page.mouse.up();
    }
  };
  const save = async () => {
    await click('#save');
    await page.locator('#save:enabled:not(.unsaved)').waitFor();
    return page.evaluate(() => JSON.parse(localStorage.getItem('jomaker.stages.v1'))[0].data);
  };
  const coins = async () => (await save()).objects.filter((o) => o.type === 'coin').map((o) => o.x);

  await page.goto('http://localhost:5173');
  await click('#new');
  await click('[data-tool="coin"]');
  await drag(2, 3, 10);
  assert.deepEqual(await coins(), [2, 3]);
  if (mobile) await click('[data-tool="select"]');
  else await page.keyboard.press('s');
  await drag(3, 2, 10);
  assert.equal(await $('#selection-size').textContent(), '2個');
  assert.ok(await $('.selection-actions').evaluate((bar) => bar.scrollWidth <= bar.clientWidth));
  await click('#copy-selection');
  await place(5, 10);
  assert.deepEqual(await coins(), [2, 3, 5, 6]);

  // Occupied cells reject the move and let the player try again.
  await click('#move-selection');
  await place(2, 10);
  assert.equal(await $('#move-selection').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await coins(), [2, 3, 5, 6]);
  await place(4, 10);
  assert.deepEqual(await coins(), [2, 3, 4, 5]);
  await drag(4, 5, 10, true);
  assert.deepEqual(await coins(), [2, 3, 4, 5]);
  await drag(4, 5, 10);
  assert.deepEqual(await coins(), [2, 3, 5, 6]);
  if (mobile) await click('#delete-selection');
  else {
    await page.keyboard.press('ArrowLeft');
    assert.deepEqual(await coins(), [2, 3, 4, 5]);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Delete');
  }
  assert.deepEqual(await coins(), [2, 3]);
  await click('#undo');
  assert.deepEqual(await coins(), [2, 3, 5, 6]);
  await click('#redo');
  assert.deepEqual(await coins(), [2, 3]);

  await place(2, 11);
  assert.ok(await $('#copy-selection').isDisabled());
  assert.ok(await $('#delete-selection').isDisabled());
  await drag(2, 3, 11);
  assert.deepEqual((await save()).playerStart, { x: 3, y: 11 });
  if (mobile) {
    await page.setViewportSize({ width: height, height: width });
    await page.waitForFunction(() => document.querySelector('.viewport canvas').width === innerWidth);
    await drag(3, 4, 11);
    assert.deepEqual((await save()).playerStart, { x: 4, y: 11 });
    await click('#clear-selection');
    await click('#world');
    assert.ok(
      await $('dialog').evaluate(
        (el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth,
      ),
    );
  } else {
    await page.keyboard.press('Escape');
    await place(24, 11);
    assert.ok(await $('#copy-selection').isDisabled());
    await click('#delete-selection');
    await click('[data-cancel]');
    const hasGoal = async () => (await save()).objects.some((o) => o.type === 'goal');
    assert.ok(await hasGoal());
    await click('#delete-selection');
    await click('[data-ok]');
    assert.ok(!(await hasGoal()));
    await click('#undo');
    assert.ok(await hasGoal());
  }
  assert.ok(await $('.selection-actions').isHidden());
  assert.deepEqual(errors, []);
  await context.close();
  console.log(`Selection passed at ${width} × ${height}`);
}

try {
  await check(1280, 800, false);
  await check(390, 844, true);
  await check(320, 568, true);
} finally {
  await browser.close();
}
