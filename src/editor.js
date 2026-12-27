import { app, icon, characterButton, confirmAction, toast, shareStage, soundButton } from './ui.js';
import { playtestTools, testButtons, jumpControls } from './playtest.js';
import { inspectDialog } from './inspect-dialog.js';
import { stageSettings, partSettings } from './settings.js';
import { PARTS, TILE, resetStageLayout, gridLine } from './stage.js';
import { render, drawPart } from './render.js';
import { rectangle, contains, capture, placementError, editSelection } from './selection.js';
import { STAMPS, stampPreview, placeStamp } from './stamps.js';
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
const categories = { すべて: parts, セット: Object.keys(STAMPS), ...groups };
const tools = {
  pan: ['hand', '移動'],
  select: ['scan', '選択'],
  erase: ['eraser', '消しゴム'],
  configure: ['sliders-horizontal', '調整'],
  practice: ['gamepad-2', '試す'],
};
const descriptions = {
  practice: '試したい空きマスをタップ',
  jump: '足場をタップして予測',
  pan: 'ドラッグで画面を移動',
  select: 'ドラッグで範囲選択',
  erase: 'なぞって消す',
  configure: '敵・大砲・動く足場・ワープ・時間スイッチを選択',
  start: 'スタートを移動',
  goal: 'ゴールを移動',
};
const clamp = (n, max) => Math.max(0, Math.min(n, max));
function control(id, symbol, label, style = '') {
  return `<button id="${id}" aria-label="${label}" title="${label}" class="${style}">${icon(symbol)}<span>${label}</span></button>`;
}
function drawStampIcon(g, stamp) {
  const size = Math.min(160 / stamp.width, 80 / stamp.height);
  const dx = (168 - stamp.width * size) / 2;
  const dy = (84 - stamp.height * size) / 2;
  for (const o of stamp.parts) {
    // Enlarge small triggers into the empty part of the diagram, so they
    // remain distinguishable even on a phone in landscape.
    const larger = { timerSwitch: 2, switch: 2, key: 1.75, spring: 2, crate: 1.65 }[o.type] ?? 1;
    const x = dx + o.x * size;
    const y = dy + (o.y + 1 - larger) * size;
    drawPart(g, o.type, x, y, size * larger);
  }
  if (stamp.parts[0].type === 'warp') {
    g.strokeStyle = '#6888d0';
    g.lineWidth = 5;
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    g.moveTo(55, 42);
    g.lineTo(113, 42);
    for (const d of [-1, 1]) {
      g.moveTo(84 + 18 * d, 31);
      g.lineTo(84 + 29 * d, 42);
      g.lineTo(84 + 18 * d, 53);
    }
    g.stroke();
  }
}
export function showEditor({ editor, view, dirty, changed, save, leave, play, report, review }) {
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
      ${testButtons(report)}
      <button id="inspect" aria-label="コースチェック" title="コースチェック">${icon('clipboard-check')}<span>チェック</span></button>
    </div>
    <div class="dock">
      ${jumpControls()}
      <div class="groups">${Object.keys(categories)
        .map((group) => `<button data-group="${group}">${group}</button>`)
        .join('')}
        ${control('reset', 'rotate-ccw', '初期化', 'danger')}
      </div>
      <div class="selection-actions" role="group" aria-label="選んだ範囲を編集" hidden>
        <span id="selection-size" role="status"></span>
        ${control('move-selection', 'move', '移す') + control('copy-selection', 'copy', '複製')}
        ${control('delete-selection', 'trash-2', '削除', 'danger') + control('clear-selection', 'x', '解除')}
      </div>
      <div class="tools">${Object.entries(tools)
        .map(([key, [symbol, label]]) => `<button data-tool="${key}">${icon(symbol)}${label}</button>`)
        .join('')}</div>
      <nav class="palette" aria-label="パーツパレット">
        ${parts.map((key) => `<button data-tool="${key}" title="${PARTS[key][1]}"><canvas width="84" height="84"></canvas>${key === 'enemy' ? '肉食恐竜' : PARTS[key][1]}</button>`).join('')}
        ${Object.entries(STAMPS)
          .map(
            ([key, stamp]) =>
              `<button class="stamp" data-tool="${key}" title="${stamp.name}（${stamp.width}×${stamp.height}マス）"><canvas width="168" height="84"></canvas>${stamp.name}</button>`,
          )
          .join('')}
      </nav>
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
  let selection = null,
    armed = null,
    preview = null;
  const maxX = () => editor.stage.width * TILE - w / scale;
  const maxY = () => editor.stage.height * TILE - h / scale;
  function scroll(x, y) {
    if (!pointer) preview = null;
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
    const atBottom = view.y === null || (scale && Math.abs(view.y - Math.max(0, maxY())) < 1);
    const r = canvas.parentElement.getBoundingClientRect();
    if (pointer && (w !== r.width || h !== r.height)) cancelGesture();
    w = r.width;
    h = r.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const base = Math.max(0.75, h / (editor.stage.height * TILE));
    // Fit a jump or stamp above the default floor, below the floating tools.
    const rows = view.tool === 'jump' ? 5 : view.category === 'セット' ? 6 : 0;
    const fit = rows ? Math.max(0.375, (h - 44) / (rows * TILE)) : base;
    scale = Math.min(base, fit) * view.zoom;
    scroll(view.x, atBottom ? Infinity : view.y);
    $('#smaller').disabled = view.zoom <= 0.5;
    $('#larger').disabled = view.zoom >= 2.25;
    preview = null;
  }
  function zoom(factor) {
    const x = view.x + w / scale / 2;
    const bottom = view.y + h / scale;
    view.zoom = Math.min(2.25, Math.max(0.5, view.zoom * factor));
    resize();
    scroll(x - w / scale / 2, bottom - h / scale);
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
    refreshSelection();
    scroll(view.x, view.y);
    overview();
  }
  function update(inStroke = false) {
    dirty = changed(inStroke);
    if (!inStroke && document.activeElement !== name) tests.refresh();
    refresh();
  }
  // Fitting a preview may clamp the camera, even to zero on short
  // courses. Restore its original position unless the user panned.
  function fitPreview(entering, key) {
    const x = view.x;
    const right = maxX();
    resize();
    if (entering) view[key] = x;
    else if (x === clamp(view[key], right)) scroll(view[key], view.y);
    else if (x > 0 && right - x < 1) scroll(maxX(), view.y);
  }
  function select(tool) {
    clearSelection();
    const refit = (view.tool === 'jump') !== (tool === 'jump');
    view.tool = tool;
    selected = null;
    if (refit) fitPreview(tool === 'jump', 'beforeJumpX');
    refresh();
  }
  function filter(group) {
    for (const b of app.querySelectorAll('[data-group]'))
      b.setAttribute('aria-pressed', b.dataset.group === group);
    const refit = (view.category === 'セット') !== (group === 'セット');
    view.category = group;
    if (refit) fitPreview(group === 'セット', 'beforeStampsX');
    const items = categories[group];
    for (const b of palette.children) b.hidden = !items.includes(b.dataset.tool);
    if (!items.includes(view.tool) && (!tools[view.tool] || (refit && group === 'セット'))) select(items[0]);
  }
  function reveal(part) {
    if (part) scroll((part.x + 0.5) * TILE - w / scale / 2, (part.y + 0.5) * TILE - (h / scale) * 0.65);
  }
  function paintIcons() {
    for (const b of palette.children) {
      const g = b.querySelector('canvas').getContext('2d');
      g.clearRect(0, 0, g.canvas.width, g.canvas.height);
      const stamp = STAMPS[b.dataset.tool];
      if (stamp) drawStampIcon(g, stamp);
      else drawPart(g, b.dataset.tool, 6, 6, 72);
    }
  }
  // The selection stays in world coordinates, including while panning or zooming.
  function refreshSelection() {
    tests.sync();
    $('.groups').hidden = Boolean(selection) || view.tool === 'jump';
    $('.selection-actions').hidden = !selection;
    const hint = $('#hint');
    if (!selection) {
      hint.textContent = STAMPS[view.tool]
        ? 'ドラッグで位置調整'
        : (descriptions[view.tool] ?? PARTS[view.tool][1] + 'を配置');
      return;
    }
    $('#selection-size').textContent = selection.count + '個';
    $('#move-selection').setAttribute('aria-pressed', armed === 'move');
    const copy = $('#copy-selection');
    copy.setAttribute('aria-pressed', armed === 'copy');
    copy.disabled = selection.start || selection.goal;
    copy.title = copy.disabled ? 'スタートとゴールは複製できません' : '複製';
    $('#delete-selection').disabled = !selection.parts.length;
    hint.textContent =
      armed === 'copy'
        ? '複製先の左上をタップ'
        : armed === 'move'
          ? '移動先の左上をタップ'
          : '枠をドラッグで移動';
  }
  function clearSelection() {
    selection = armed = preview = null;
    canvas.style.cursor = '';
    refreshSelection();
  }
  function arm(action) {
    armed = armed === action ? null : action;
    preview = null;
    canvas.style.cursor = '';
    refreshSelection();
  }
  function applySelection(action, target) {
    const { rect, start } = selection;
    const error = editSelection(editor, rect, action, target);
    preview = null;
    canvas.style.cursor = '';
    if (error) {
      toast(error);
      return;
    }
    if (action === 'delete') {
      if (start) toast('スタートはそのまま残しました');
      selection = null;
    } else {
      selection = capture(editor.stage, { ...rect, ...target });
    }
    armed = null;
    playPlaceSfx();
    update();
  }
  $('#clear-selection').onclick = clearSelection;
  $('#move-selection').onclick = () => arm('move');
  $('#copy-selection').onclick = () => arm('copy');
  $('#delete-selection').onclick = () => {
    if (selection.goal)
      confirmAction(
        '選択範囲を削除',
        'ゴールを含むパーツを削除します。ゴールを置き直すまでプレイできません。',
        () => applySelection('delete'),
        '削除する',
      );
    else applySelection('delete');
  };
  function drawSelection(time) {
    const box = pointer?.box ?? selection?.rect;
    if (!box && !preview) return;
    const step = TILE * scale;
    ctx.save();
    ctx.translate(-view.x * scale, -view.y * scale);
    const outline = ({ x, y, width, height }, color) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x * step, y * step, width * step, height * step);
      ctx.fillStyle = color + '30';
      ctx.fill();
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.setLineDash([7, 4]);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.restore();
    };
    if (box) outline(box, '#005db4');
    if (preview) {
      const { target, error } = preview;
      const source = box ?? target;
      const draw = (o, type) => {
        const x = (target.x + o.x - source.x) * step;
        const y = (target.y + o.y - source.y) * step;
        if (
          x + step < view.x * scale ||
          x > view.x * scale + w ||
          y + step < view.y * scale ||
          y > view.y * scale + h
        )
          return;
        drawPart(ctx, type, x, y, step, time, false, o.props);
      };
      ctx.globalAlpha = error ? 0.42 : 0.85;
      for (const o of preview.parts ?? selection.parts) draw(o, o.type);
      if (selection?.start) draw(editor.stage.playerStart, 'start');
      ctx.globalAlpha = 1;
      outline({ ...source, ...target }, error ? '#cc183a' : '#008766');
      if (error) {
        const x = target.x * step;
        const y = target.y * step;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + step * source.width, y + step * source.height);
        ctx.moveTo(x + step * source.width, y);
        ctx.lineTo(x, y + step * source.height);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#cc183a';
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  const inStage = (p) => p.x >= 0 && p.y >= 0 && p.x < editor.stage.width && p.y < editor.stage.height;
  function showStamp(point) {
    if (preview?.anchor?.x === point.x && preview.anchor.y === point.y) return;
    preview = stampPreview(editor.stage, STAMPS[view.tool], point);
    canvas.style.cursor = preview.error ? 'not-allowed' : 'crosshair';
  }
  function showPlacement(p, offset, action) {
    const target = { x: p.x - offset.x, y: p.y - offset.y };
    if (preview && preview.target.x === target.x && preview.target.y === target.y) return;
    const error = placementError(editor.stage, selection, action, target);
    preview = { target, error };
    canvas.style.cursor = error ? 'not-allowed' : pointer ? 'grabbing' : action;
  }
  function beginSelection(e) {
    const anchor = cell(e);
    if (!inStage(anchor)) return;
    const inside = selection && contains(selection.rect, anchor);
    const action = armed ?? (inside ? 'move' : null);
    const offset =
      inside && !armed ? { x: anchor.x - selection.rect.x, y: anchor.y - selection.rect.y } : { x: 0, y: 0 };
    pointer = { id: e.pointerId, tool: 'select', action, offset, anchor };
    selected = preview = null;
    canvas.setPointerCapture(e.pointerId);
    if (armed) showPlacement(anchor, offset, action);
    else if (action) canvas.style.cursor = 'grabbing';
    else pointer.box = rectangle(anchor, anchor);
  }
  function dragSelection(e) {
    const p = cell(e);
    if (pointer.action) showPlacement(p, pointer.offset, pointer.action);
    else
      pointer.box = rectangle(pointer.anchor, {
        x: clamp(p.x, editor.stage.width - 1),
        y: clamp(p.y, editor.stage.height - 1),
      });
  }
  function finishSelection(e, commit) {
    const { action, anchor } = pointer;
    if (commit) dragSelection(e);
    const { box } = pointer;
    const target = preview?.target;
    pointer = preview = null;
    canvas.style.cursor = '';
    if (!commit) return;
    if (!action) {
      const picked = capture(editor.stage, box);
      selection = picked.count ? picked : null;
      if (!selection) toast('パーツを囲んでください');
      refreshSelection();
      return;
    }
    if (!armed && cell(e).x === anchor.x && cell(e).y === anchor.y) return;
    applySelection(action, target);
  }
  let pin = null;
  const tests = playtestTools({
    $,
    editor,
    view,
    report,
    select,
    play,
    scroll,
    viewport: () => ({ x: view.x, y: view.y, width: w, height: h, scale }),
    focus(point) {
      select('pan');
      reveal(point);
      pin = { ...point, until: performance.now() + 4000 };
    },
  });
  function inspect() {
    inspectDialog(
      editor.stage,
      (part) => {
        const tool =
          {
            'missing-goal': 'goal',
            'missing-warp-target': 'configure',
            'self-warp': 'configure',
            'lone-warp': 'warp',
            'missing-key': 'key',
            'missing-switch': 'switch',
            'missing-plate': 'plate',
            'missing-timer-switch': 'timerSwitch',
            'unsafe-spawn': 'ground',
          }[part.code] ?? 'pan';
        const category = Object.keys(groups).find((group) => groups[group].includes(tool));
        filter(category ?? 'すべて');
        select(tool);
        palette.scrollLeft = 0;
        $('.groups [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        $('.palette [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        reveal(part);
        pin = { ...part, until: performance.now() + 4000 };
      },
      play,
    );
  }
  $('#inspect').onclick = inspect;
  canvas.addEventListener('pointerdown', () => {
    pin = null;
  });
  function drawPin(now) {
    if (!pin || pin.until < now) return;
    const size = TILE * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect((pin.x * TILE - view.x) * scale + 2, (pin.y * TILE - view.y) * scale + 2, size - 4, size - 4);
    ctx.fillStyle = '#ffde233d';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#112e50';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffe136';
    ctx.stroke();
    ctx.restore();
  }
  $('#to-start').onclick = () => reveal(editor.stage.playerStart);
  $('#to-goal').onclick = () => reveal(editor.stage.objects.find((o) => o.type === 'goal'));
  $('#smaller').onclick = () => zoom(0.8);
  $('#larger').onclick = () => zoom(1.25);
  $('#back').onclick = leave;
  $('#share').onclick = () => shareStage(editor.stage);
  $('#world').onclick = () =>
    stageSettings(editor, () => {
      clearSelection();
      update();
    });
  $('#play').onclick = () => ($('#to-goal').disabled ? inspect() : play());
  $('#save').onclick = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const message = await save();
    button.disabled = false;
    if (message) {
      update();
      playSaveSfx();
      toast(message);
    }
  };
  $('#undo').onclick = () => {
    clearSelection();
    editor.undo();
    update();
  };
  $('#redo').onclick = () => {
    clearSelection();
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
  function onCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
  }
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
  const empty = (p) => inStage(p) && !editor.stage.objects.some((o) => o.x === p.x && o.y === p.y);
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerdown = (e) => {
    e.preventDefault();
    if (pointer) return;
    name.blur();
    slider.blur();
    const tool = e.button === 2 ? 'erase' : e.button === 1 || e.shiftKey ? 'pan' : view.tool;
    if (STAMPS[tool]) {
      pointer = { id: e.pointerId, tool };
      canvas.setPointerCapture(e.pointerId);
      showStamp(cell(e));
      return;
    }
    if (preview?.parts) preview = null;
    if (tool === 'select') {
      beginSelection(e);
      return;
    }
    if (tool === 'erase' && selection) clearSelection();
    if (tool === 'jump') {
      pointer = { id: e.pointerId, tool, x: e.clientX, y: e.clientY, camera: view.x, cameraY: view.y };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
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
      if (e.pointerType === 'mouse' && view.tool !== 'pan') {
        const p = cell(e);
        if (STAMPS[view.tool]) showStamp(p);
        else if (selection && armed) showPlacement(p, { x: 0, y: 0 }, armed);
        else if (selection) canvas.style.cursor = contains(selection.rect, p) ? 'grab' : '';
        else selected = p;
      }
      return;
    }
    if (pointer.id !== e.pointerId) return;
    // Pointer capture also delivers moves over the toolbar and palette.
    // Break the stroke so re-entry cannot paint across an unseen area.
    if (pointer.tool === 'jump') {
      const dx = e.clientX - pointer.x,
        dy = e.clientY - pointer.y;
      if (pointer.panning || Math.hypot(dx, dy) > 8) {
        pointer.panning = true;
        selected = null;
        scroll(pointer.camera - dx / scale, pointer.cameraY - dy / scale);
      }
      return;
    }
    if (pointer.tool !== 'pan' && !onCanvas(e)) {
      pointer.last = selected = preview = lastPaint = null;
      return;
    }
    pointer.last = e;
    if (STAMPS[pointer.tool]) {
      showStamp(cell(e));
      return;
    }
    if (pointer.tool === 'select') {
      dragSelection(e);
      return;
    }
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
    if (!pointer) {
      selected = preview = null;
      canvas.style.cursor = '';
    }
  };
  function finish(e) {
    if (!pointer || pointer.id !== e.pointerId) return;
    const commit = e.type === 'pointerup' && onCanvas(e);
    if (pointer.tool === 'jump') {
      const tap = commit && !pointer.panning;
      pointer = selected = null;
      if (tap) tests.choose(cell(e));
      return;
    }
    const stamp = STAMPS[pointer.tool];
    if (stamp) {
      pointer = preview = null;
      canvas.style.cursor = '';
      if (!commit) return;
      const error = placeStamp(editor, stamp, cell(e));
      if (error) return toast(error);
      playPlaceSfx();
      update();
      return;
    }
    if (pointer.tool === 'select') {
      finishSelection(e, commit);
      return;
    }
    if (pointer.tool === 'practice') {
      pointer = null;
      if (commit) {
        const p = cell(e);
        if (empty(p)) {
          play(p);
        } else toast('パーツのないマスを選んでください');
      }
      return;
    }
    if (pointer.tool !== 'pan') {
      if (pointer.single && commit) {
        const p = cell(e);
        if (editor.strokePlace(pointer.tool, p.x, p.y)) playPlaceSfx();
      }
      editor.endStroke();
      update();
    }
    pointer = lastPaint = selected = null;
  }
  function cancelGesture() {
    if (!pointer) return;
    const pointerId = pointer.id;
    finish({ pointerId, type: 'pointercancel' });
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  }
  function suspend() {
    if (document.hidden) cancelGesture();
  }
  $('.editing').addEventListener(
    'pointerdown',
    (e) => {
      if (e.target !== canvas) cancelGesture();
    },
    true,
  );
  window.addEventListener('blur', cancelGesture);
  document.addEventListener('visibilitychange', suspend);
  canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = finish;
  canvas.onwheel = (e) => {
    e.preventDefault();
    if (pointer) return;
    if (e.ctrlKey || e.metaKey) zoom(e.deltaY > 0 ? 0.8 : 1.25);
    else
      scroll(
        view.x + (e.deltaX || (!e.shiftKey ? e.deltaY : 0)) / scale,
        view.y + (e.shiftKey ? e.deltaY : 0) / scale,
      );
  };
  const shortcuts = (e) => {
    if ($('dialog[open]') || e.isComposing) return;
    if (e.target === name) {
      if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyS') return;
      name.blur();
    }
    if (e.code === 'Escape' && (selection || pointer)) {
      e.preventDefault();
      if (pointer) cancelGesture();
      else if (armed) arm(armed);
      else clearSelection();
      return;
    }
    if (pointer) return;
    if (selection && e.code === 'Delete') {
      e.preventDefault();
      $('#delete-selection').click();
      return;
    }
    if (selection && e.target !== slider && !armed) {
      const direction = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[
        e.code
      ];
      if (direction) {
        e.preventDefault();
        const { x, y } = selection.rect;
        applySelection('move', { x: x + direction[0], y: y + direction[1] });
        const box = selection.rect;
        const follow = (start, length, offset, span, dir) => {
          if (dir < 0) return Math.min(offset, start * TILE);
          if (dir > 0) return Math.max(offset, (start + length) * TILE - span / scale);
          return offset;
        };
        scroll(
          follow(box.x, box.width, view.x, w, direction[0]),
          follow(box.y, box.height, view.y, h, direction[1]),
        );
        return;
      }
    }
    if (e.ctrlKey || e.metaKey) {
      const key = { KeyS: 'save', KeyZ: e.shiftKey ? 'redo' : 'undo', KeyY: 'redo' }[e.code];
      if (key) {
        e.preventDefault();
        $('#' + key).click();
      }
    } else if ((e.code === 'KeyJ' && !e.repeat) || (e.code === 'Escape' && view.tool === 'jump')) {
      e.preventDefault();
      tests.toggleGuide();
    } else if (e.code === 'KeyS') select('select');
    else if (e.code === 'KeyE') select('erase');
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
  if (review && report) tests.review();
  const start = performance.now();
  let nextIcons = 0;
  function tick(now) {
    if (now - lastFrame > 30) {
      if (pointer?.last && !['pan', 'practice'].includes(pointer.tool)) {
        const edge = pointer.last.clientX - canvas.getBoundingClientRect().left;
        const direction = edge < 18 ? -1 : edge > w - 18 ? 1 : 0;
        const top = pointer.last.clientY - canvas.getBoundingClientRect().top;
        const canPanY = pointer.tool === 'select' || STAMPS[pointer.tool];
        const vertical = !canPanY ? 0 : top < 14 ? -1 : top > h - 14 ? 1 : 0;
        if (direction || vertical) {
          scroll(view.x + (direction * 8) / scale, view.y + (vertical * 6) / scale);
          if (pointer.tool === 'select') dragSelection(pointer.last);
          else if (STAMPS[pointer.tool]) showStamp(cell(pointer.last));
          else paint(pointer.last);
        }
      }
      lastFrame = now;
      render(ctx, w, h, editor.stage, view.x, scale, true, null, now / 1000, selected, view.y);
      tests.draw(ctx);
      drawSelection(now / 1000);
      drawPin(now);
      if (now > nextIcons) {
        paintIcons();
        nextIcons = now + (now - start < 2000 ? 300 : 3000);
      }
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => {
    cancelGesture();
    window.removeEventListener('blur', cancelGesture);
    document.removeEventListener('visibilitychange', suspend);
    tests.close();
    view.scroll = palette.scrollLeft;
    window.removeEventListener('keydown', shortcuts);
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
