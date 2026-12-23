import { app, icon, characterButton, confirmAction, toast, shareStage, soundButton } from './ui.js';
import { stageSettings, partSettings } from './settings.js';
import { PARTS, TILE, resetStageLayout, gridLine } from './stage.js';
import { render, drawPart } from './render.js';
import { playPlaceSfx, playSaveSfx } from './sound.js';

const groups = {
  地形: ['ground', 'block', 'platform', 'movingPlatform', 'breakable', 'spring'],
  アイテム: ['coin', 'juracore', 'key', 'door', 'warp'],
  敵とトゲ: ['enemy', 'trikeEnemy', 'flyingEnemy', 'spike', 'cannon', 'enemyDoor'],
  しかけ: ['switch', 'switchBlock', 'crate', 'plate', 'pressureBlock', 'timerSwitch', 'timerBlock'],
  旗: ['start', 'checkpoint', 'goal'],
};
const basic = [
  'ground',
  'block',
  'platform',
  'coin',
  'spring',
  'spike',
  'enemy',
  'goal',
  'start',
  'checkpoint',
  'juracore',
  'movingPlatform',
];
const parts = [...new Set([...basic, ...Object.values(groups).flat(), ...Object.keys(PARTS)])];
const tools = {
  pan: ['hand', '移動'],
  erase: ['eraser', '消しゴム'],
  configure: ['sliders-horizontal', '調整'],
  practice: ['gamepad-2', '試す'],
};
const descriptions = {
  practice: '試したい空きマスをタップ',
  pan: 'ドラッグで画面を移動',
  erase: 'なぞって消す',
  configure: '敵・大砲・動く足場・ワープ・時間スイッチを選択',
  start: 'スタートを移動',
  goal: 'ゴールを移動',
};
const clamp = (n, max) => Math.max(0, Math.min(n, max));
function control(id, symbol, label, style = '') {
  return `<button id="${id}" aria-label="${label}" title="${label}" class="${style}">${icon(symbol)}<span>${label}</span></button>`;
}
export function showEditor({ editor, view, dirty, changed, save, leave, play }) {
  app.innerHTML = `<main class="workspace editing">
    <header class="toolbar">
      ${control('back', 'house', '一覧')}
      <input id="name" aria-label="ステージ名" maxlength="60">
      ${control('world', 'settings', 'ステージ設定')}
      ${control('share', 'share-2', '共有')}
      ${soundButton()}${characterButton()}
      ${control('save', 'save', '保存')}
      ${control('play', 'play', 'プレイ', 'primary')}
    </header>
    <div class="viewport">
      <canvas aria-label="ステージ編集エリア"></canvas>
      <div class="edit-actions">
        ${control('undo', 'undo-2', '元に戻す') + control('redo', 'redo-2', 'やり直す')}
        <div id="hint" class="hint"></div>
        ${control('smaller', 'zoom-out', '縮小') + control('larger', 'zoom-in', '拡大')}
      </div>
    </div>
    <div class="overview">
      <button id="to-start" aria-label="スタートへ">${icon('flag')}</button>
      <div class="track"><canvas aria-hidden="true"></canvas><div class="window"></div><input type="range" id="scroll" min="0" aria-label="ステージの横位置"></div>
      <span id="position"></span>
      <button id="to-goal" aria-label="ゴールへ">${icon('flag')}</button>
    </div>
    <div class="dock">
      <div class="groups">${['すべて', ...Object.keys(groups)].map((group) => `<button data-group="${group}">${group}</button>`).join('')}
        ${control('reset', 'rotate-ccw', '初期化', 'danger')}
      </div>
      <div class="tools">${Object.entries(tools)
        .map(([key, [symbol, label]]) => `<button data-tool="${key}">${icon(symbol)}${label}</button>`)
        .join('')}</div>
      <nav class="palette" aria-label="パーツパレット">${parts.map((key) => `<button data-tool="${key}" title="${PARTS[key][1]}"><canvas width="84" height="84"></canvas>${key === 'enemy' ? '肉食恐竜' : PARTS[key][1]}</button>`).join('')}</nav>
    </div>
  </main>`;
  const $ = (s) => app.querySelector(s);
  const canvas = $('.viewport canvas'),
    ctx = canvas.getContext('2d');
  const name = $('#name'),
    slider = $('#scroll'),
    palette = $('.palette'),
    map = $('.track canvas');
  const buttons = [...app.querySelectorAll('[data-tool]')];
  let w,
    h,
    scale,
    selected = null,
    pointer = null,
    lastPaint = null,
    beforeName,
    frame,
    lastFrame = 0;
  const maxX = () => editor.stage.width * TILE - w / scale;
  const maxY = () => editor.stage.height * TILE - h / scale;
  function scroll(x, y) {
    view.x = clamp(x, maxX());
    // Leave room to pull the top row out from behind the floating controls.
    view.y = Math.max(-58 / scale, Math.min(y ?? Infinity, Math.max(0, maxY())));
    slider.max = Math.max(0, maxX());
    slider.value = view.x;
    const total = editor.stage.width * TILE;
    const rect = $('.window');
    rect.style.width = Math.min(100, (100 * w) / scale / total) + '%';
    rect.style.left = (view.x / total) * 100 + '%';
    $('#position').textContent = `${Math.floor(view.x / TILE) + 1} / ${editor.stage.width}`;
  }
  function resize() {
    const atBottom = view.y === null || Math.abs(view.y - Math.max(0, maxY())) < 1;
    const r = canvas.parentElement.getBoundingClientRect();
    w = r.width;
    h = r.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.max(0.75, h / (editor.stage.height * TILE)) * view.zoom;
    scroll(view.x, atBottom ? Infinity : view.y);
  }
  function zoom(factor) {
    const x = view.x + w / scale / 2;
    const bottom = view.y + h / scale;
    view.zoom = Math.min(2.25, Math.max(0.5, view.zoom * factor));
    resize();
    scroll(x - w / scale / 2, bottom - h / scale);
    $('#smaller').disabled = view.zoom <= 0.5;
    $('#larger').disabled = view.zoom >= 2.25;
  }
  function overview() {
    const { width, height, objects, playerStart } = editor.stage;
    map.width = width * 4;
    map.height = height * 3;
    const g = map.getContext('2d');
    for (const o of objects) {
      g.fillStyle = PARTS[o.type][2];
      g.fillRect(o.x * 4, o.y * 3, 4, 4);
    }
    function flag(o, color) {
      if (!o) return;
      g.fillStyle = color;
      g.fillRect(o.x * 4, 0, 4, height * 3);
    }
    const goal = objects.find((o) => o.type === 'goal');
    flag(playerStart, '#02a681');
    flag(goal, '#fc505a');
    $('#to-goal').disabled = !goal;
  }
  function refresh() {
    if (document.activeElement !== name) name.value = editor.stage.name;
    $('#undo').disabled = !editor.undoStack.length;
    $('#redo').disabled = !editor.redoStack.length;
    $('#save span').textContent = dirty ? '保存 ●' : '保存';
    $('#save').classList.toggle('unsaved', dirty);
    for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.tool === view.tool);
    $('#hint').textContent = descriptions[view.tool] ?? PARTS[view.tool][1] + 'を配置';
    scroll(view.x, view.y);
    overview();
  }
  function update(inStroke = false) {
    dirty = changed(inStroke);
    refresh();
  }
  function select(tool) {
    view.tool = tool;
    selected = null;
    refresh();
  }
  function filter(group) {
    for (const b of app.querySelectorAll('[data-group]'))
      b.setAttribute('aria-pressed', b.dataset.group === group);
    view.category = group;
    for (const b of palette.children)
      b.hidden = Boolean(groups[group] && !groups[group].includes(b.dataset.tool));
    if (groups[group] && !groups[group].includes(view.tool) && !tools[view.tool]) select(groups[group][0]);
  }
  function reveal(part) {
    if (part) scroll((part.x + 0.5) * TILE - w / scale / 2, (part.y + 0.5) * TILE - (h / scale) * 0.65);
  }
  function paintIcons() {
    for (const b of palette.children) {
      const g = b.querySelector('canvas').getContext('2d');
      g.clearRect(0, 0, 84, 84);
      drawPart(g, b.dataset.tool, 6, 6, 72);
    }
  }
  $('#to-start').onclick = () => reveal(editor.stage.playerStart);
  $('#to-goal').onclick = () => reveal(editor.stage.objects.find((o) => o.type === 'goal'));
  $('#smaller').onclick = () => zoom(0.8);
  $('#larger').onclick = () => zoom(1.25);
  $('#back').onclick = leave;
  $('#share').onclick = () => shareStage(editor.stage);
  $('#world').onclick = () => stageSettings(editor, update);
  $('#play').onclick = () => play();
  $('#save').onclick = () => {
    if (save()) {
      dirty = false;
      refresh();
      playSaveSfx();
      toast('マイステージに保存しました');
    }
  };
  $('#undo').onclick = () => {
    editor.undo();
    update();
  };
  $('#redo').onclick = () => {
    editor.redo();
    update();
  };
  $('#reset').onclick = () =>
    confirmAction(
      'ステージを初期化',
      '配置を最初の状態に戻します。後から「元に戻す」で取り消せます。',
      () => {
        editor.change(resetStageLayout);
        scroll(0, Infinity);
        update();
      },
      '初期化する',
    );
  name.onfocus = () => (beforeName = structuredClone(editor.stage));
  name.oninput = () => {
    editor.stage.name = name.value.trim() || '名前のない冒険';
    update();
  };
  name.onblur = () => {
    if (beforeName) editor.remember(beforeName);
    beforeName = null;
    refresh();
  };
  name.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) name.blur();
  };
  for (const b of buttons) b.onclick = () => select(b.dataset.tool);
  for (const b of app.querySelectorAll('[data-group]'))
    b.onclick = () => {
      filter(b.dataset.group);
      palette.scrollLeft = 0;
    };
  slider.oninput = () => scroll(Number(slider.value), view.y);
  const seek = (e) => {
    const r = slider.getBoundingClientRect();
    scroll(((e.clientX - r.left) / r.width) * editor.stage.width * TILE - w / scale / 2, view.y);
  };
  slider.onpointerdown = (e) => {
    e.preventDefault();
    slider.setPointerCapture(e.pointerId);
    seek(e);
  };
  slider.onpointermove = (e) => {
    if (slider.hasPointerCapture(e.pointerId)) seek(e);
  };
  slider.onkeydown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      scroll(view.x + (e.key === 'ArrowRight' ? TILE : -TILE), view.y);
    }
  };
  palette.onwheel = (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      palette.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  };
  const cell = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.floor(((e.clientX - r.left) / scale + view.x) / TILE),
      y: Math.floor(((e.clientY - r.top) / scale + view.y) / TILE),
    };
  };
  function paint(e) {
    selected = cell(e);
    if (pointer.single || (lastPaint && lastPaint.x === selected.x && lastPaint.y === selected.y)) return;
    let placed = false;
    for (const p of gridLine(lastPaint ?? selected, selected))
      placed = editor.strokePlace(pointer.tool, p.x, p.y) || placed;
    lastPaint = selected;
    if (placed) {
      playPlaceSfx();
      update(true);
    }
  }
  const empty = (p) =>
    p.x >= 0 &&
    p.y >= 0 &&
    p.x < editor.stage.width &&
    p.y < editor.stage.height &&
    !editor.stage.objects.some((o) => o.x === p.x && o.y === p.y);
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerdown = (e) => {
    e.preventDefault();
    if (pointer) return;
    name.blur();
    const tool = e.button === 2 ? 'erase' : e.button === 1 || e.shiftKey ? 'pan' : view.tool;
    if (tool === 'practice') {
      const p = cell(e);
      if (!empty(p)) {
        toast('パーツのないマスを選んでください');
        return;
      }
      pointer = { id: e.pointerId, tool };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (tool === 'configure') {
      const p = cell(e);
      partSettings(editor, p.x, p.y, update);
      return;
    }
    pointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      camera: view.x,
      cameraY: view.y,
      tool,
      single: ['goal', 'start'].includes(tool),
    };
    canvas.setPointerCapture(e.pointerId);
    if (tool !== 'pan') {
      editor.beginStroke();
      paint(e);
    }
  };
  canvas.onpointermove = (e) => {
    if (!pointer) {
      if (e.pointerType === 'mouse' && view.tool !== 'pan') selected = cell(e);
      return;
    }
    if (pointer.id !== e.pointerId) return;
    pointer.last = e;
    if (pointer.tool === 'practice') {
      selected = cell(e);
      return;
    }
    if (pointer.tool === 'pan')
      scroll(
        pointer.camera - (e.clientX - pointer.x) / scale,
        pointer.cameraY - (e.clientY - pointer.y) / scale,
      );
    else paint(e);
  };
  canvas.onpointerleave = () => {
    if (!pointer) selected = null;
  };
  function finish(e) {
    if (!pointer || pointer.id !== e.pointerId) return;
    if (pointer.tool === 'practice') {
      pointer = null;
      if (e.type === 'pointerup') {
        const p = cell(e);
        if (empty(p)) {
          play(p);
        } else toast('パーツのないマスを選んでください');
      }
      return;
    }
    if (pointer.tool !== 'pan') {
      if (pointer.single && e.type === 'pointerup') {
        const p = cell(e);
        if (editor.strokePlace(pointer.tool, p.x, p.y)) playPlaceSfx();
      }
      editor.endStroke();
      update();
    }
    pointer = lastPaint = selected = null;
  }
  canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = finish;
  canvas.onwheel = (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoom(e.deltaY > 0 ? 0.8 : 1.25);
    else
      scroll(
        view.x + (e.deltaX || (!e.shiftKey ? e.deltaY : 0)) / scale,
        view.y + (e.shiftKey ? e.deltaY : 0) / scale,
      );
  };
  const shortcuts = (e) => {
    if (e.target === name || $('dialog[open]') || pointer) return;
    if (e.ctrlKey || e.metaKey) {
      const key = { KeyS: 'save', KeyZ: e.shiftKey ? 'redo' : 'undo', KeyY: 'redo' }[e.code];
      if (key) {
        e.preventDefault();
        $('#' + key).click();
      }
    } else if (e.code === 'KeyE') select('erase');
    else if (e.code === 'KeyH') select('pan');
  };
  window.addEventListener('keydown', shortcuts);
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement);
  filter(view.category);
  palette.scrollLeft = view.scroll;
  refresh();
  paintIcons();
  const start = performance.now();
  let nextIcons = 0;
  function tick(now) {
    if (now - lastFrame > 30) {
      if (pointer?.last && !['pan', 'practice'].includes(pointer.tool)) {
        const edge = pointer.last.clientX - canvas.getBoundingClientRect().left;
        const direction = edge < 18 ? -1 : edge > w - 18 ? 1 : 0;
        if (direction) {
          scroll(view.x + (direction * 8) / scale, view.y);
          paint(pointer.last);
        }
      }
      lastFrame = now;
      render(ctx, w, h, editor.stage, view.x, scale, true, null, now / 1000, selected, view.y);
      if (now > nextIcons) {
        paintIcons();
        nextIcons = now + (now - start < 2000 ? 300 : 3000);
      }
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => {
    view.scroll = palette.scrollLeft;
    window.removeEventListener('keydown', shortcuts);
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
