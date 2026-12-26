// Run against npm run dev, or a static build at PLAY_URL. Both users have separate storage.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readStageFile } from '../src/card-png.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const root = process.env.PLAY_URL || 'http://localhost:5173/';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const errors = [];
async function open(width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(10000);
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('**/vendor/three/**', (r) => r.abort());
  await page.goto(root);
  await page.waitForSelector('.home');
  return page;
}
async function fits(page) {
  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll('html, dialog[open], dialog[open] button')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.className || el.tagName),
  );
  assert.deepEqual(overflow, []);
}
try {
  const author = await open(390, 844);
  const stage = await author.evaluate(async () => {
    const { COURSES } = await import('./src/courses.js');
    const { StageStore } = await import('./src/stage.js');
    const { RecordStore } = await import('./src/records.js');
    const stage = structuredClone(COURSES[3].stage);
    stage.name = '星 <冒険> & 風 🌈';
    new StageStore().save(stage);
    new RecordStore().save(stage, { time: 33.2, deaths: 1, coins: 0 });
    return stage;
  });
  await author.reload();
  await author.tap('[data-share]');
  await author.tap('[data-make-card]');
  const preview = author.locator('.card-picture img');
  await preview.waitFor();
  const before = await preview.getAttribute('src');
  assert.ok(await author.isChecked('.card-options input'));
  await author.uncheck('.card-options input');
  await author.waitForFunction((url) => {
    const img = document.querySelector('.card-picture img');
    return img?.naturalWidth && img.src !== url;
  }, before);
  await fits(author);
  await author.setViewportSize({ width: 568, height: 320 });
  await fits(author);
  const [file] = await Promise.all([author.waitForEvent('download'), author.tap('[data-download-card]')]);
  const path = await file.path();
  const bytes = await readFile(path);
  assert.deepEqual(await readStageFile(new Blob([bytes])), stage);
  assert.match(file.suggestedFilename(), /\.png$/);

  const player = await open(320, 568);
  await player.tap('#import');
  await fits(player);
  const input = player.locator('[data-card-file]');
  await input.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: bytes.subarray(0, 200) });
  await player.waitForSelector('.feedback:not(:empty)');
  assert.equal(await player.evaluate(() => localStorage.getItem('jomaker.stages.v1')), null);
  await input.setInputFiles(path);
  await player.waitForSelector('.received strong');
  assert.equal(await player.textContent('.received strong'), stage.name);
  await fits(player);
  await player.tap('[data-change-card]');
  // A new card can replace a preview without first pressing "change".
  const files = await player.evaluateHandle(async (stage) => {
    const { makeStageFile } = await import('./src/card-png.js');
    const bonus = await (await fetch('./stages/bonus.png')).blob();
    return {
      bonus: new File([bonus], 'bonus.png', { type: 'image/png' }),
      bad: new File(['broken'], 'bad.png', { type: 'image/png' }),
      mine: await makeStageFile(document.createElement('canvas'), stage),
    };
  }, stage);
  const send = (...names) =>
    player.locator('dialog[open]').evaluate(
      (box, { files, names }) => {
        for (const name of names) {
          const transfer = new DataTransfer();
          transfer.items.add(files[name]);
          if (name === 'bad') box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer }));
          else box.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer }));
        }
      },
      { files, names },
    );
  await send('mine');
  await player.waitForSelector('.received strong');
  await send('bonus');
  await player.waitForSelector('.received strong:text-is("虹のしかけ大行進")');
  await send('bad');
  await player.waitForSelector('.feedback:text-is("PNG形式のステージカードを選んでください。")');
  assert.ok(await player.isHidden('.received'));
  assert.equal(await player.evaluate(() => localStorage.getItem('jomaker.stages.v1')), null);
  // Two drops within the same task must save only the most recent stage.
  await send('bonus', 'mine');
  await player.waitForSelector('.received strong');
  assert.equal(await player.textContent('.received strong'), stage.name);
  await player.tap('[data-import]');
  await player.waitForSelector('.saved');
  assert.deepEqual(
    await player.evaluate(() => JSON.parse(localStorage.getItem('jomaker.stages.v1'))[0].data),
    stage,
  );
  assert.equal(await player.evaluate(() => localStorage.getItem('jomaker.records.v1')), null);
  await player.tap('[data-play]');
  assert.equal(await player.textContent('.toolbar strong'), stage.name);
  await player.tap('#home');
  await player.tap('#import');
  await player.tap('[data-bonus]');
  const bonus = player.locator('.bonus-card');
  await bonus.waitFor();
  assert.ok(
    await bonus.evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth > 0;
    }),
  );
  await fits(player);
  await player.tap('[data-play-code]');
  assert.equal(await player.textContent('.toolbar strong'), '虹のしかけ大行進');
  assert.equal(await player.evaluate(() => JSON.parse(localStorage.getItem('jomaker.stages.v1')).length), 1);
  assert.deepEqual(errors, []);
  console.log('Stage card export, file transfer, validation, play and bonus course passed');
} finally {
  await browser.close();
}
