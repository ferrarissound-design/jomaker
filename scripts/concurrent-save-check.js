// Two independent renderers share one origin and one saved library.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const root = process.env.PLAY_URL || 'http://localhost:5173/';
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const errors = [];
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
  const [first, second, observer] = await Promise.all([0, 1, 2].map(() => context.newPage()));
  await observer.goto(root);
  await observer.evaluate(async () => {
    const { StageStore, createStage } = await import('./src/stage.js');
    new StageStore().append(['A', 'B'].map((name) => ({ ...createStage(), name })));
  });
  const both = (fn) => Promise.all([first, second].map(fn));
  const edit = async (page, name) => {
    await page.goto(root);
    await page.locator('.saved').filter({ hasText: name }).locator('[data-edit]').click();
  };
  const titles = async () => {
    await observer.reload();
    await observer.waitForSelector('.saved');
    return (await observer.locator('.saved strong').allTextContents()).sort();
  };
  async function saveBoth(n) {
    const names = ['A-' + n, 'B-' + n];
    await both((page, i) => page.fill('#name', names[i]));
    // Submit both writes together, then observe the actual completion of each.
    await both((page) =>
      page.evaluate(() => {
        document.querySelector('#name').blur();
        document.querySelector('#save').click();
      }),
    );
    await both((page) => page.waitForSelector('#save:enabled:not(.unsaved)'));
    return names;
  }

  await both((page, i) => edit(page, 'AB'[i]));
  for (let i = 0; i < 12; i++) {
    const names = await saveBoth(i);
    assert.deepEqual(await titles(), names, 'neither edit may be lost after reload');
  }
  // Two saves against the same revision preserve the conflicting edit as a copy.
  await edit(second, 'A-11');
  await saveBoth(12);
  assert.deepEqual(await titles(), ['A-12', 'B-11', 'B-12']);

  // A later edit made before the asynchronous save finishes must stay dirty.
  await first.fill('#name', '保存時の名前');
  await first.evaluate(() => {
    const input = document.querySelector('#name');
    input.blur();
    document.querySelector('#save').click();
    input.value = '保存待ちの編集';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
  });
  await first.waitForSelector('#save:enabled.unsaved');
  assert.ok((await titles()).includes('保存時の名前'));
  await first.click('#save');
  await first.waitForSelector('#save:enabled:not(.unsaved)');
  assert.ok((await titles()).includes('保存待ちの編集'));
  // A blocked storage API must leave the previous version and the unsaved mark intact.
  await first.evaluate(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await first.fill('#name', '保存できない変更');
  await first.click('#save');
  await first.waitForSelector('#save:enabled.unsaved');
  assert.match(await first.textContent('#toast'), /保存できません/);
  assert.ok((await titles()).includes('保存待ちの編集'));
  assert.deepEqual(errors, []);
  console.log('Concurrent library writes, conflicting revisions and edits during save passed');
} finally {
  await browser.close();
}
