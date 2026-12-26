// Run against the dev server, or supply PLAY_URL for a static build.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

async function check(width, height, mobile) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('**/vendor/three/**', (route) => route.abort());
  const $ = (selector) => page.locator(selector);
  const click = (selector) => (mobile ? $(selector).tap() : $(selector).click());
  const at = () => $('#scroll').evaluate((el) => el.valueAsNumber);
  const checkLayout = async () => {
    assert.ok(await $('.check-course[open]').isVisible());
    const overflow = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'html, .overview, #inspect, .check-course[open], .check-course[open] button',
        ),
      ]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.id || el.className || el.tagName),
    );
    assert.deepEqual(overflow, []);
  };
  const checkClean = async () => {
    assert.equal(await $('#save.unsaved').count(), 0);
    assert.ok(await $('#undo').isDisabled());
    assert.equal(await page.evaluate(() => localStorage.getItem('jomaker.draft.v1')), null);
  };

  await page.goto(process.env.PLAY_URL || 'http://localhost:5173/');
  // Enough missing supports to exercise both pages of the checklist.
  await page.evaluate(async () => {
    const { StageStore, createStage, resizeStage } = await import('./src/stage.js');
    const stage = createStage();
    resizeStage(stage, 160);
    stage.objects = stage.objects.filter((o) => o.type !== 'goal' && (o.x < 30 || o.x >= 38));
    for (let x = 30; x < 38; x++) stage.objects.push({ type: 'checkpoint', x, y: 11 });
    stage.objects.push({ type: 'timerBlock', x: 126, y: 11 });
    new StageStore().save(stage);
  });
  await page.reload();
  await click('[data-edit]');
  await click('#inspect');
  await checkLayout();
  assert.ok(await $('[data-prev]').isDisabled());
  assert.equal(await $('[data-test-course]').count(), 0);
  await click('[data-next]');
  assert.ok(await $('[data-next]').isDisabled());
  assert.match(await $('[data-issue="missing-timer-switch"]').textContent(), /左から127、上から12/);
  await click('[data-prev]');
  await click('[data-next]');
  await click('[data-issue="missing-timer-switch"]');
  const timer = $('[data-tool="timerSwitch"]');
  assert.equal(await timer.getAttribute('aria-pressed'), 'true');
  assert.ok(
    await timer.evaluate((button) => {
      const rect = button.getBoundingClientRect(),
        palette = button.parentElement.getBoundingClientRect();
      return rect.left >= palette.left - 1 && rect.right <= palette.right + 1;
    }),
    'the selected fix must be visible inside the palette',
  );
  assert.ok((await at()) > 100 * 48);
  await checkClean();

  // Play with no goal should offer a repair at the far end of this course.
  await click('#play');
  await checkLayout();
  await click('[data-issue="missing-goal"]');
  assert.equal(await $('[data-tool="goal"]').getAttribute('aria-pressed'), 'true');
  assert.ok(Math.abs((await at()) - Number(await $('#scroll').getAttribute('max'))) < 1);
  await checkClean();
  const bounds = await $('.viewport canvas').boundingBox();
  const tile = Math.max(36, bounds.height / 14);
  const x = bounds.x + bounds.width - tile / 2;
  const y = bounds.y + Math.max(bounds.height * 0.65, bounds.height - 2.5 * tile);
  if (mobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  assert.ok(await $('#save.unsaved').isVisible());
  await click('#inspect');
  assert.equal(await $('[data-issue="missing-goal"]').count(), 0);
  assert.ok(await $('.check-state.review').isVisible());
  // Hints do not prevent testing. Undoing the one actual edit clears its draft.
  await click('[data-test-course]');
  await $('#hud').waitFor();
  await click('#edit');
  await click('#undo');
  await checkClean();
  await click('#back');
  await click('#new');
  await click('#inspect');
  await checkLayout();
  assert.equal(await $('[data-issue]').count(), 0);
  assert.ok(await $('[data-test-course]').isVisible());
  await click('[data-return]');
  await checkClean();
  // On touchscreens the tap opening a settings dialog must not immediately dismiss it.
  await page.evaluate(async () => {
    const { StageStore, createStage } = await import('./src/stage.js');
    const stage = createStage();
    stage.objects.push(
      { type: 'warp', x: 30, y: 11, props: { target: '40,11' } },
      { type: 'warp', x: 49, y: 11 },
    );
    new StageStore().save(stage);
  });
  await page.reload();
  await $('[data-edit]').first().click();
  await click('#inspect');
  await click('[data-issue="missing-warp-target"]');
  const map = await $('.viewport canvas').boundingBox();
  const cellSize = Math.max(36, map.height / 14);
  const mid = map.x + map.width / 2;
  const row = map.y + Math.max(map.height * 0.65, map.height - 2.5 * cellSize);
  if (mobile) await page.touchscreen.tap(mid, row);
  else await page.mouse.click(mid, row);
  await $('dialog[open] select[name=target]').waitFor();
  const target = $('dialog[open] select[name=target]');
  assert.equal(await target.evaluate((el) => el.selectedIndex), 0);
  await target.selectOption('49,11');
  await click('[data-apply]');
  await click('#inspect');
  assert.equal(await $('[data-issue]').count(), 0);
  await page.mouse.click(1, 1);
  await $('.check-course[open]').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`Course checks passed at ${width} × ${height}`);
}

try {
  await check(320, 568, true);
  await check(568, 320, true);
  await check(1280, 800, false);
} finally {
  await browser.close();
}
