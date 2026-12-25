// Optional browser test against npm run dev, or PLAY_URL for a static build.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--enable-unsafe-swiftshader'],
});

async function check(mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1024, height: 720 },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (mobile) await page.route('**/vendor/three/**', (route) => route.abort());
  await page.goto(process.env.PLAY_URL || 'http://localhost:5173/');
  await page.evaluate(async (mobile) => {
    const { StageStore, createStage } = await import('./src/stage.js');
    const stage = createStage();
    stage.objects.find((o) => o.type === 'goal').x = 12;
    new StageStore().save(stage);
    if (mobile) localStorage.setItem('jomaker.playerCharacter', 'toa');
  }, mobile);
  await page.reload();

  // Observe an actual translucent draw, not just the presence of a toggle.
  await page.evaluate(async () => {
    const { ThreePlayRenderer } = await import('./src/render3d.js');
    const draw = ThreePlayRenderer.prototype.updateDynamic;
    ThreePlayRenderer.prototype.updateDynamic = function (...args) {
      draw.apply(this, args);
      if (this.ghostNode?.visible && this.ghostNode.material.opacity < 1) window.sawGhostGL = true;
    };
    const paint = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (sprite, ...args) {
      if (
        this.canvas.matches('.viewport canvas') &&
        this.globalAlpha > 0 &&
        this.globalAlpha <= 0.46 &&
        sprite instanceof Image &&
        (sprite.src.includes('sprites/') || sprite.src.includes('TOA'))
      ) {
        window.sawGhost2D = true;
      }
      return paint.call(this, sprite, ...args);
    };
  });
  const click = (s) => (mobile ? page.tap(s) : page.click(s));
  await click('[data-play]');
  await page.waitForFunction(() => document.querySelector('#hud')?.textContent);
  await click('#pause');
  assert.equal(await page.locator('#ghost-toggle').count(), 0);
  await click('#resume');
  await page.keyboard.down('ArrowRight');
  await page.waitForSelector('#again');
  await page.keyboard.up('ArrowRight');
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem('jomaker.ghosts.v1'))[0].time);
  assert.equal(
    best,
    await page.evaluate(() => JSON.parse(localStorage.getItem('jomaker.records.v1'))[0].bestTime),
  );
  await click('#again');
  if (!mobile) {
    await page.waitForFunction(() => window.sawGhostGL);
    await page.evaluate(() => {
      const gl = document.querySelector('.viewport canvas').getContext('webgl2');
      gl.getExtension('WEBGL_lose_context').loseContext();
    });
  }
  await page.waitForFunction(() => window.sawGhost2D);
  await click('#pause');
  assert.equal(await page.getAttribute('#ghost-toggle', 'aria-pressed'), 'true');
  await click('#ghost-toggle');
  if (mobile) await page.setViewportSize({ width: 844, height: 390 });
  await click('#pause-restart');
  assert.ok(await page.locator('#hud .i-ghost').isHidden());
  await page.reload();
  await click('[data-play]');
  await click('#pause');
  assert.equal(await page.getAttribute('#ghost-toggle', 'aria-pressed'), 'false');
  await click('#ghost-toggle');
  await click('#resume');
  await page.waitForSelector('#hud .i-ghost');
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    mobile ? 'Touch ghost, orientation and TOA sprite passed' : 'WebGL ghost and Canvas recovery passed',
  );
}

try {
  await check(true);
  await check(false);
} finally {
  await browser.close();
}
