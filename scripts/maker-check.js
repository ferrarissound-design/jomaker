// Optional Playwright smoke test. Start npm run dev in a separate shell first.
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
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });

  const $ = (selector) => page.locator(selector);
  const click = (selector) => (mobile ? $(selector).tap() : $(selector).click());
  const pressed = (selector) => $(selector).getAttribute('aria-pressed');
  const stages = () => page.evaluate(() => JSON.parse(localStorage.getItem('jomaker.stages.v1') || '[]'));
  const at = () => $('#scroll').evaluate((el) => el.valueAsNumber);
  const mapWidth = () => $('.track .window').evaluate((el) => el.getBoundingClientRect().width);
  const name = '夕焼け & 星 <テスト>';
  await page.goto('http://localhost:5173');
  await $('#featured').waitFor();
  assert.equal(await pressed('#featured'), 'true');
  assert.equal(await $('[data-course]').count(), 6);
  assert.match(await $('[data-course="3"] .info').textContent(), /わくわくジャンプ島.*かんたん/s);
  assert.match(await $('[data-course="4"] .info').textContent(), /星の断崖・ノーミス試練.*むずかしい/s);
  assert.match(await $('[data-course="5"] .info').textContent(), /水晶洞窟のひみつ.*ふつう/s);
  assert.equal(await $('.progress span').textContent(), '0 / 6 クリア');
  await $('.landscape').evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
  await click('#mine');
  assert.equal(await $('.empty button').count(), 1);
  await click('#featured');
  await click('#help');
  await $('dialog .guide').waitFor();
  await page.keyboard.press('Escape');
  await click('#sound');
  assert.equal(await pressed('#sound'), 'false');
  for (const [index, title, coins] of [
    [3, 'わくわくジャンプ島', 25],
    [4, '星の断崖・ノーミス試練', 36],
    [5, '水晶洞窟のひみつ', 41],
  ]) {
    await click(`[data-course="${index}"]`);
    assert.equal(await $('.toolbar strong').textContent(), title);
    await page.waitForFunction((total) => document.querySelector('#hud')?.textContent.includes('0/' + total), coins);
    await click('#home');
    assert.equal(await pressed('#featured'), 'true');
  }
  await click('#character');
  assert.equal(await $('[data-character]').count(), 4);
  await click('[data-character="toa"]');
  await page.reload();
  assert.match(await $('#character').getAttribute('aria-label'), /TOA/);
  assert.equal(await pressed('#sound'), 'false');

  await click('#new');
  await $('#name').fill(name);
  await $('#name').press('Enter');
  await click('#world');
  assert.equal(await $('#background input:enabled').count(), 6);
  await click('#background [value="sunsetCoast"]');
  await $('#stage-width').fill('301');
  await click('[data-apply]');
  assert.match(await $('dialog[open] .feedback').textContent(), /300/);
  await $('#stage-width').fill('96');
  await click('[data-apply]');
  assert.match(await $('#position').textContent(), /96/);
  await click('#world');
  assert.ok(await $('#background [value="sunsetCoast"]').isChecked());
  await click('#background [value="classic"]');
  await click('[data-apply]');

  const initialWidth = await mapWidth();
  await click('#larger');
  assert.ok((await mapWidth()) < initialWidth);
  await click('#smaller');
  assert.ok(Math.abs((await mapWidth()) - initialWidth) < 1);
  await click('#scroll');
  const middle = await at();
  assert.ok(middle > 0);
  await click('#to-goal');
  assert.ok((await at()) > 0 && (await at()) < middle);
  await click('#to-start');
  assert.equal(await at(), 0);
  await click('[data-group="敵とトゲ"]');
  assert.equal(await pressed('[data-group="敵とトゲ"]'), 'true');
  assert.ok(await $('[data-tool="coin"]').isHidden());
  await click('[data-group="アイテム"]');
  await click('[data-tool="juracore"]');
  assert.equal(await pressed('[data-tool="juracore"]'), 'true');
  await click('.viewport canvas');

  // Simulate closing the editor without a manual save. Check the delayed
  // autosave before reloading so a pagehide write cannot mask a regression.
  await page.waitForFunction(() => {
    const draft = JSON.parse(localStorage.getItem('jomaker.draft.v1'));
    return draft?.data.objects.some((o) => o.type === 'juracore');
  });
  await page.reload();
  assert.equal(await $('.recovery strong').textContent(), name);
  await click('[data-restore]');
  assert.equal(await $('#name').inputValue(), name);
  await click('#save');
  await $('#save:enabled:not(.unsaved)').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('jomaker.draft.v1')), null);
  const [original] = await stages();
  assert.equal(original.data.background, 'classic');
  assert.equal(original.data.width, 96);
  assert.ok(original.data.objects.some((o) => o.type === 'juracore'));
  await click('#back');
  assert.equal(await pressed('#mine'), 'true');
  assert.equal(await $('.saved strong').textContent(), name);
  await click('[data-share]');
  const code = await $('.share-code').inputValue();
  assert.match(code, /^JO1\./);
  await click('[data-close]');
  await click('#import');
  await $('.share-code').fill('JO1.!!!');
  await click('[data-import]');
  assert.match(await $('dialog[open] .feedback').textContent(), /共有コード/);
  assert.equal((await stages()).length, 1);
  await $('.share-code').fill(code);
  await click('[data-import]');
  await $('.saved').nth(1).waitFor();
  const saved = await stages();
  assert.equal(saved.length, 2);
  assert.notEqual(saved[0].id, saved[1].id);
  assert.deepEqual(saved[0].data, original.data);
  assert.equal(await $('.saved').count(), 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errors, []);
  await context.close();
  console.log(`Maker UI passed: ${width}×${height}`);
}

async function checkEditorGestures() {
  const page = await browser.newPage({ viewport: { width: 568, height: 320 }, reducedMotion: 'reduce' });
  const $ = (selector) => page.locator(selector);
  await page.goto('http://localhost:5173');
  const original = await page.evaluate(async () => {
    const { createStage, StageStore } = await import('./src/stage.js');
    const stage = createStage();
    stage.objects.push(
      { type: 'enemy', x: 4, y: 11 },
      { type: 'trikeEnemy', x: 5, y: 11 },
      { type: 'cannon', x: 6, y: 11 },
      { type: 'enemy', x: 7, y: 11, props: { direction: 'left' } },
      { type: 'coin', x: 8, y: 8 },
    );
    new StageStore().save(stage);
    return stage;
  });
  await page.reload();
  await $('[data-edit]').click();
  const r = await $('.viewport canvas').boundingBox();
  const size = r.width / 80 / (await $('.track .window').evaluate((w) => parseFloat(w.style.width) / 100));
  const x = (col) => r.x + (col + 0.5) * size;
  const y = (row) => r.y + r.height - (13.5 - row) * size;
  assert.ok(y(8) < r.y && y(8) >= 0, 'the hidden coin must be behind the toolbar');
  for (const tool of ['goal', 'start', 'erase', 'practice']) {
    await $(`[data-tool="${tool}"]`).click();
    const col = tool === 'practice' ? 9 : 8;
    await page.mouse.move(x(col), y(11));
    await page.mouse.down();
    await page.mouse.move(x(col), y(8));
    await page.mouse.up();
    assert.ok(await $('#undo').isDisabled(), tool + ' changed the course outside the canvas');
  }
  await $('[data-tool="configure"]').click();
  for (const col of [4, 5, 6, 7]) {
    await page.mouse.click(x(col), y(11));
    assert.equal(await $('select[name="direction"]').inputValue(), col === 7 ? 'left' : 'right');
    await $('[data-apply]').click();
    assert.ok(await $('#undo').isDisabled(), 'confirming unchanged settings must preserve the original data');
  }
  for (const shortcut of ['Control+s', 'Meta+s']) {
    const name = '編集しながら保存 ' + shortcut;
    await $('#name').fill(name);
    await $('#name').press(shortcut);
    await $('#save:enabled:not(.unsaved)').waitFor();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jomaker.stages.v1'))[0].data);
    assert.deepEqual(saved, { ...original, name });
    assert.ok(await $('#undo').isEnabled());
  }
  await page.context().close();
  console.log('Editor off-canvas gestures, legacy directions and title shortcuts passed');
}

try {
  await checkEditorGestures();
  await check(390, 844, true);
  await check(844, 390, true);
  await check(1280, 800, false);
} finally {
  await browser.close();
}
