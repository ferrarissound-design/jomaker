import { app, character, escapeHTML, icon, soundButton, records } from './ui.js';
import { TILE } from './stage.js';
import { showReward } from './library.js';
import { formatTime } from './records.js';
import { RunLog } from './run-log.js';
import { GameEngine } from './engine.js';
import { GhostRace } from './ghost.js';
import { render } from './render.js';
import { createPlayRenderer } from './render3d.js';
import { bindControls } from './controls.js';
import * as sound from './sound.js';

const cues = {
  jumpSerial: sound.playJumpSfx,
  coinSerial: sound.playCoinSfx,
  landingSerial: sound.playLandingSfx,
  stompSerial: sound.playStompSfx,
  goalSerial: sound.playGoalSfx,
  deaths: sound.playDeathSfx,
  juracoreSerial: sound.playSaveSfx,
};
const step = 1 / 120;
const clamp = (x, max) => Math.max(0, Math.min(max, x));

function clearResult(stage, game, total, race) {
  if (!race)
    return (
      '<div class="result-title">' +
      icon('flag') +
      'TEST CLEAR!</div><h2>テスト成功！</h2><p>途中から試したため、クリア記録は残りません。</p>'
    );
  const result = { time: game.elapsed, deaths: game.deaths, coins: game.coins.size };
  const outcome = records.save(stage, result);
  const { record, saved, firstClear, newBest, improvement } = outcome;
  const ghostNotice = race.finish(game, outcome);
  const title = firstClear
    ? 'はじめてのクリア！'
    : newBest
      ? `自己ベスト更新！ −${formatTime(improvement)}`
      : 'ゴールに到着！';
  return `<div class="result-title">${icon('trophy')}STAGE CLEAR!</div>
    <h2>${title}</h2>
    <div class="clear-stats">
      <div>クリアタイム<strong>${formatTime(result.time)}</strong></div>
      <div>自己ベスト<strong>${formatTime(record.bestTime)}</strong></div>
      <div>コイン<strong>${result.coins} / ${total}</strong></div>
      <div>ミス<strong>${result.deaths}回</strong></div>
    </div>
    <p class="clear-badges">${result.deaths === 0 ? 'ノーミス達成！' : '次はノーミスに挑戦！'}${total > 0 ? (result.coins === total ? '　コイン全回収！' : '　全回収にも挑戦！') : ''}</p>
    ${saved ? '' : '<p role="status">記録を保存できませんでした。</p>'}
    ${ghostNotice ? `<p role="status">${ghostNotice}</p>` : ''}`;
}

function createHud(stage, game, total, race) {
  const has = (type) => stage.objects.some((o) => o.type === type);
  const stats = [
    ['timer', '⏱', () => formatTime(game.elapsed)],
    ['coins', '●', () => game.coins.size + '/' + total],
    ['rotate-ccw', 'ミス', () => game.deaths],
  ];
  if (race)
    stats.push(['ghost', '自己ベスト', () => (race.enabled && race.best ? formatTime(race.best.time) : '')]);
  if (has('key') || has('door')) stats.push(['key-round', 'カギ', () => game.keys]);
  if (has('switch')) stats.push(['blocks', '切替', () => (game.switchOn ? 'ON' : 'OFF')]);
  if (has('timerSwitch')) stats.push(['clock-3', '残り時間', () => game.timerGate.toFixed(1)]);
  if (has('enemyDoor')) stats.push(['skull', '残りの敵', () => game.enemies.length]);
  if (has('juracore'))
    stats.push(['sparkles', '無敵', () => (game.juracoreTimer > 0 ? game.juracoreTimer.toFixed(1) : '')]);
  const hud = app.querySelector('#hud');
  hud.innerHTML = stats
    .map(([img, name]) => `<span>${icon(img)}<span class="sr-only">${name}</span><b></b></span>`)
    .join('');
  const cells = [...hud.querySelectorAll('b')];
  return () => {
    stats.forEach(([, , get], i) => {
      const value = String(get());
      const el = cells[i];
      el.parentElement.hidden = !value;
      if (el.textContent !== value) el.textContent = value;
    });
  };
}

export function showPlay({ stage, practice, edit, leave, next, immediate, featured }) {
  const game = new GameEngine(stage);
  let log = new RunLog(game);
  const backToEdit = () => edit(log.snapshot(game));
  const review = () => edit(log.snapshot(game), true);
  const reviewButton = () =>
    immediate
      ? ''
      : `<button data-review>${icon('map')}足あとを見る${game.deaths ? ' · ミス' + game.deaths + '回' : ''}</button>`;
  const race = practice ? null : new GhostRace(records.get(stage));
  race?.start(game);
  const coins = stage.objects.filter((o) => o.type === 'coin').length;
  let paused = false,
    closed = false,
    frame,
    renderer,
    ctx,
    w,
    h,
    scale,
    cameraY,
    last = 0,
    time = 0,
    accumulator = 0;
  const editLabel = immediate ? '編集する' : '編集に戻る';
  const coarse = matchMedia('(pointer: coarse)').matches;
  app.innerHTML = `<main class="workspace playing">
    <header class="toolbar">
      <button id="home" aria-label="一覧">${icon('house')}</button>
      <button id="edit" aria-label="${editLabel}">${icon('pencil')}<span>${editLabel}</span></button>
      <strong>${practice ? 'テスト中 · ' : ''}${escapeHTML(stage.name)}</strong>
      ${soundButton()}
      <button id="restart" aria-label="リトライ">${icon('rotate-ccw')}<span>リトライ</span></button>
      <button id="pause" class="primary" aria-label="ゲームを一時停止" aria-pressed="false">${icon('pause')}</button>
    </header>
    <div class="viewport">
      <canvas aria-label="ゲーム画面"></canvas>
      <div class="play-top-ui">
        <div class="hud" id="hud"></div>
        <div class="hint">${coarse ? '左右で移動 · 長押しで高くジャンプ' : 'A・D / ← → で移動　スペースでジャンプ'}</div>
        <div class="portrait">横向きにすると広く見渡せます</div>
      </div>
      <div id="notice" role="status"></div>
      <div class="controls"><div class="move">
        <button data-input="left" aria-label="左へ移動">${icon('arrow-big-left')}</button>
        <button data-input="right" aria-label="右へ移動">${icon('arrow-big-right')}</button>
      </div>
      <button class="jump" data-input="jump" aria-label="ジャンプ">${icon('arrow-big-up')}ジャンプ</button></div>
    </div>
  </main>`;
  const $ = (s) => app.querySelector(s);
  const viewport = $('.viewport');
  let canvas = $('canvas');
  const updateHud = createHud(stage, game, coins, race);
  const controls = bindControls({ pause, isPaused: () => paused || game.clear });
  const pauseButton = $('#pause');
  const touchControls = $('.controls');
  const action = (fn) => () => {
    if (!paused && !game.clear) pause(true);
    fn();
  };
  $('#home').onclick = action(leave);
  $('#edit').onclick = action(backToEdit);
  $('#restart').onclick = restart;
  pauseButton.onclick = () => pause(!paused);

  function overlay(type, title, content) {
    const layer = document.createElement('div');
    layer.className = 'overlay ' + type + '-overlay';
    layer.innerHTML = `<div class="modal" role="dialog" aria-label="${title}">${content}</div>`;
    if (type === 'clear' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (let i = 0; i < 36; i++) {
        const confetti = document.createElement('i');
        confetti.style.left = Math.random() * 105 - 8 + '%';
        confetti.style.background = ['#ffe43c', '#f64c67', '#49e798', '#59deff'][i % 4];
        confetti.style.animationDelay = Math.random() * 0.85 + 's';
        layer.prepend(confetti);
      }
    }
    const reviewLink = layer.querySelector('[data-review]');
    if (reviewLink) reviewLink.onclick = review;
    viewport.append(layer);
    layer.querySelector('.primary').focus({ preventScroll: true });
  }
  function pause(value) {
    if (game.clear || closed) return;
    paused = value;
    touchControls.inert = paused;
    pauseButton.disabled = false;
    last = accumulator = 0;
    controls.clearInput();
    pauseButton.setAttribute('aria-pressed', paused);
    pauseButton.setAttribute('aria-label', paused ? 'ゲームを再開' : 'ゲームを一時停止');
    pauseButton.innerHTML = icon(paused ? 'play' : 'pause');
    $('.pause-overlay')?.remove();
    if (!paused) {
      sound.startBgm();
      return;
    }
    sound.stopBgm();
    overlay(
      'pause',
      '一時停止',
      `<h2>一時停止</h2><p>${escapeHTML(stage.name)}</p>
      ${
        race?.best
          ? `<button id="ghost-toggle" aria-label="自己ベストのゴーストを表示" aria-pressed="${race.enabled}">
        ${icon('ghost')}自己ベストのゴースト <b>${race.enabled ? 'ON' : 'OFF'}</b></button>`
          : ''
      }
      <div class="actions">
        <button class="primary" id="resume">${icon('play')}再開</button>
        <button id="pause-restart">${icon('rotate-ccw')}リトライ</button>
        <button id="pause-edit">${icon('pencil')}${editLabel}</button>
        <button id="pause-home">${icon('house')}一覧へ</button>
        ${reviewButton()}
      </div>`,
    );
    const toggle = $('#ghost-toggle');
    if (toggle)
      toggle.onclick = () => {
        race.toggle();
        toggle.setAttribute('aria-pressed', race.enabled);
        toggle.querySelector('b').textContent = race.enabled ? 'ON' : 'OFF';
        updateHud();
      };
    $('#resume').onclick = () => pause(false);
    $('#pause-restart').onclick = restart;
    $('#pause-edit').onclick = backToEdit;
    $('#pause-home').onclick = leave;
  }
  function clear() {
    controls.clearInput();
    touchControls.inert = true;
    pauseButton.disabled = true;
    sound.stopBgm();
    overlay(
      'clear',
      'クリア結果',
      `${clearResult(stage, game, coins, race)}<div class="reward"></div>
      <div class="actions">
      ${next ? '<button id="next" class="primary">次のステージ' + icon('arrow-right') + '</button>' : ''}
      <button id="again" class="${next ? '' : 'primary'}">もう一度</button>
      <button id="return">${editLabel}</button><button id="list">一覧へ</button>${reviewButton()}</div>`,
    );
    if (featured) showReward($('.clear-overlay .reward'), featured);
    if (next) $('#next').onclick = next;
    $('#again').onclick = restart;
    $('#return').onclick = backToEdit;
    $('#list').onclick = leave;
  }
  function restart() {
    $('.clear-overlay')?.remove();
    game.reset();
    log = new RunLog(game);
    race?.start(game);
    time = 0;
    cameraY = null;
    notice.textContent = '';
    pause(false);
    updateHud();
  }
  function resize() {
    w = viewport.clientWidth;
    h = viewport.clientHeight;
    scale = Math.min(w / (10 * TILE), Math.max(0.61, h / (14 * TILE)));
    if (renderer) renderer.resize(w, h);
    else if (ctx) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    cameraY = null;
  }
  function fallback() {
    if (closed || ctx) return;
    renderer?.dispose();
    renderer = null;
    const fresh = canvas.cloneNode();
    canvas.replaceWith(fresh);
    canvas = fresh;
    ctx = canvas.getContext('2d');
    resize();
  }
  function draw(dt) {
    const x = clamp(game.player.x - (w / scale) * 0.36, stage.width * TILE - w / scale);
    const bottom = h > w ? Math.min(155, h * 0.22) : 15;
    const target = clamp(
      game.player.y - ((h - bottom) / scale) * 0.59,
      stage.height * TILE - (h - bottom) / scale,
    );
    if (cameraY == null || Math.abs(target - cameraY) > 4 * TILE) cameraY = target;
    else cameraY += (target - cameraY) * (1 - Math.exp(-dt * 9));
    const ghost = race?.at(game.elapsed, game.player);
    if (renderer) renderer.render(game, x, cameraY, scale, w, h, time, ghost);
    else render(ctx, w, h, stage, x, scale, false, game, time, null, cameraY, character, ghost);
  }

  const notice = $('#notice');
  let hideAt = 0;
  function announce(message) {
    notice.textContent = message;
    hideAt = time + 1.15;
  }
  const serials = {};
  function advance(dt) {
    time += dt;
    accumulator += dt;
    for (const key in cues) serials[key] = game[key];
    const check = game.checkpoint;
    while (accumulator >= step && !game.clear) {
      game.step(step, controls.input);
      log.capture(game);
      race?.capture(game);
      controls.input.jump = false;
      accumulator -= step;
    }
    for (const key in cues) if (serials[key] < game[key]) cues[key]();
    if (time > hideAt && notice.textContent) notice.textContent = '';
    if (check?.x !== game.checkpoint?.x || check?.y !== game.checkpoint?.y) {
      sound.playCheckpointSfx();
      announce('チェックポイント！');
    }
    if (serials.juracoreSerial !== game.juracoreSerial && game.juracoreTimer > 0) announce('無敵タイム！');
    if (serials.deaths !== game.deaths) announce('もう一度！');
    updateHud();
    if (game.clear) clear();
  }
  function tick(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (!paused && !game.clear) {
      advance(dt);
      draw(dt);
    } else if (cameraY == null) draw(0);
    frame = requestAnimationFrame(tick);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  sound.startBgm();
  async function boot() {
    try {
      const view = await createPlayRenderer(canvas, stage, character);
      if (closed) {
        view.dispose();
        return;
      }
      renderer = view;
      canvas.addEventListener('webglcontextlost', fallback, { once: true });
    } catch (error) {
      if (closed) return;
      console.warn('Canvas 2D でプレイします', error);
      fallback();
    }
    resize();
    updateHud();
    frame = requestAnimationFrame(tick);
  }
  boot();
  return () => {
    closed = true;
    controls.dispose();
    observer.disconnect();
    canvas.removeEventListener('webglcontextlost', fallback);
    renderer?.dispose();
    cancelAnimationFrame(frame);
    sound.stopBgm();
  };
}
