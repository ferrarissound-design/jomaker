// Exercise the same file transfer a player would make to a different browser.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const root = process.env.PLAY_URL || 'http://localhost:5173/';
const errors = [];
async function open(width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(6000);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/vendor/three/**', (route) => route.abort());
  await page.goto(root);
  await page.waitForSelector('.home');
  return page;
}

async function checkLayout(page) {
  const overflow = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll('html, dialog[open], .library-head, .library-tools, .challenges, .backup'),
    )
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.className || el.tagName),
  );
  assert.deepEqual(overflow, []);
}

try {
  const page = await open(390, 844);
  const tap = (selector) => page.tap(selector);
  await tap('#help');
  await tap('.part-guide summary');
  const parts = new Set();
  for (const button of await page.locator('.guide-categories button').all()) {
    await button.tap();
    for (const type of await page
      .locator('.part-guide canvas')
      .evaluateAll((items) => items.map((el) => el.dataset.part)))
      parts.add(type);
  }
  assert.equal(parts.size, 27);
  await tap('[data-close]');
  await tap('.progress');
  assert.equal(await page.locator('.challenges .medal').count(), 18);
  await tap('[data-challenge="5"]');
  assert.equal(await page.textContent('.toolbar strong'), '水晶洞窟のひみつ');
  await tap('#home');
  await tap('#new');
  const title = '夕暮れ <海> & 山';
  await page.fill('#name', title);
  await tap('#back');
  await tap('[data-keep]');
  await page.reload();
  assert.equal(await page.textContent('.recovery strong'), title);
  await tap('#new');
  await tap('[data-ok]');
  await page.fill('#name', '空の旅');
  await tap('#back');
  await tap('[data-save-leave]');
  await page.locator('.saved').nth(1).waitFor();
  assert.deepEqual(await page.locator('.saved strong').allTextContents(), ['空の旅', title]);
  assert.equal(await page.locator('.recovery').count(), 0);
  await page.locator('[data-share]').first().tap();
  await tap('[data-link]');
  const link = await page.inputValue('.share-code');
  await tap('[data-close]');
  await tap('#import');
  await page.fill('.share-code', link);
  await tap('[data-play-code]');
  assert.equal(await page.textContent('.toolbar strong'), '空の旅');
  await tap('#home');
  await tap('#new');
  await page.fill('#name', '制作中');
  await tap('#back');
  await tap('[data-keep]');
  await tap('#backup');
  const [file] = await Promise.all([page.waitForEvent('download'), tap('[data-download]')]);
  assert.match(file.suggestedFilename(), /^jomaker-.*\.json$/);

  const other = await open(320, 568);
  await other.tap('#mine');
  await other.tap('#backup');
  await checkLayout(other);
  const input = other.locator('.backup input');
  await input.setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('invalid'),
  });
  await other.waitForSelector('.feedback:not(:empty)');
  assert.equal(await other.locator('[data-append]').count(), 0);
  await input.setInputFiles(await file.path());
  await other.tap('[data-append]');
  await other.locator('.saved').nth(2).waitFor();
  assert.deepEqual(await other.locator('.saved strong').allTextContents(), ['空の旅', title, '制作中']);
  await other.tap('#backup');
  await input.setInputFiles(await file.path());
  await other.getByText(/重複 3件/).waitFor();
  assert.equal(await other.locator('[data-append]').count(), 0);
  await other.tap('[data-close]');
  await other.locator('[data-copy]').first().tap();
  await other.fill('input[type=search]', '夕暮れ');
  assert.deepEqual(await other.locator('.saved strong').allTextContents(), [title]);
  await other.fill('input[type=search]', '');
  await other.selectOption('.library-tools select', 'name');
  assert.equal(await other.locator('.saved strong').count(), 4);
  await checkLayout(other);

  await other.evaluate(async () => {
    const { RecordStore } = await import('./src/records.js');
    const { COURSES } = await import('./src/courses.js');
    new RecordStore().save(COURSES[0].stage, { time: 63.4, deaths: 0, coins: 0 });
  });
  await other.reload();
  await other.tap('#featured');
  await other.tap('.progress');
  await checkLayout(other);
  assert.match(await other.textContent('.book-banner'), /2 \/ 18/);
  assert.match(await other.textContent('[data-challenge="0"]'), /1:03.40/);
  assert.equal(await other.locator('[data-certificate]').count(), 0);
  await other.setViewportSize({ width: 568, height: 320 });
  await checkLayout(other);
  await other.tap('[data-close]');

  // Unlock a complete medal collection and verify the downloadable PNG.
  await other.evaluate(async () => {
    const { RecordStore } = await import('./src/records.js');
    const { COURSES } = await import('./src/courses.js');
    const store = new RecordStore();
    for (const { stage } of COURSES) {
      store.save(stage, {
        time: 33,
        deaths: 0,
        coins: stage.objects.filter((o) => o.type === 'coin').length,
      });
    }
  });
  await other.reload();
  await other.tap('#featured');
  await other.tap('.progress');
  assert.match(await other.textContent('.book-banner'), /18 \/ 18/);
  await other.tap('[data-certificate]');
  const card = other.locator('.certificate img');
  await card.waitFor();
  const pixels = await card.evaluate(async (img) => {
    await img.decode();
    return img.naturalWidth * img.naturalHeight;
  });
  assert.ok(pixels >= 1000000);
  const [image] = await Promise.all([other.waitForEvent('download'), other.tap('[data-png]')]);
  assert.equal(image.suggestedFilename(), 'jomaker-clear.png');
  assert.equal(await image.failure(), null);
  await other.keyboard.press('Escape');
  await other.keyboard.press('Escape');

  // A concurrent edit must survive both a conflicting draft write and a manual save.
  await other.tap('#mine');
  await other.locator('[data-edit]').first().tap();
  await other.fill('#name', '編集中');
  await other.evaluate(async () => {
    const { StageStore } = await import('./src/stage.js');
    const store = new StageStore();
    const row = store.list()[0];
    store.save({ ...row.data, name: '別タブの保存' }, row.id);
    store.saveDraft({ ...row.data, name: '別タブの下書き' });
  });
  await other.tap('#back');
  await other.tap('[data-keep]');
  await other.waitForSelector('.feedback:not(:empty)');
  await other.tap('[data-save-leave]');
  assert.equal(await other.textContent('.recovery strong'), '別タブの下書き');
  assert.deepEqual((await other.locator('.saved strong').allTextContents()).slice(0, 2), [
    '編集中',
    '別タブの保存',
  ]);
  assert.deepEqual(errors, []);
  console.log(
    'Library transfer, records, certificate PNG, part guide, search, pasted links and concurrent drafts passed',
  );
} finally {
  await browser.close();
}
