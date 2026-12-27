import { icon, toast } from './ui.js';
import { TILE } from './stage.js';
import { courseKey } from './records.js';
import { drawJumpGuide, predictJump } from './jump-guide.js';
import { runReport } from './run-report.js';

const arcIcon = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M2 19h5m10 0h5M4 15C6 1 16 1 20 15m-5-3 5 3 2-5"/>
</svg>`;

export function testButtons(report) {
  return `<button id="jump-guide" aria-pressed="false" title="ジャンプ予測（J）" aria-label="ジャンプ予測">${arcIcon}<span>ジャンプ予測</span></button>
    ${report ? `<button id="run-report" title="テストの足あと" aria-label="テストの足あと">${icon('map')}<span>足あと</span>${report.deaths ? `<b>${Math.min(report.deaths, 99)}${report.deaths > 99 ? '+' : ''}</b>` : ''}</button>` : ''}`;
}

export function jumpControls() {
  return `<div class="jump-tools" role="group" aria-label="ジャンプ予測" hidden>
    <div class="jump-directions">
      <button data-direction="-1" aria-label="左にジャンプ" aria-pressed="false">${icon('arrow-left')}</button>
      <button data-direction="1" aria-label="右にジャンプ" aria-pressed="true">${icon('arrow-right')}</button>
    </div>
    <div class="jump-key" aria-live="polite">
      <span>短押し<b data-short></b></span><span>長押し<b data-long></b></span>
    </div>
    <button id="jump-test" disabled>${icon('gamepad-2')}<span>ここから</span>試す</button>
    <button id="end-guide" aria-label="ジャンプ予測を閉じる">${icon('x')}</button>
  </div>`;
}

// Retain the path in world coordinates. Scrolling or zooming only updates
// the transform, and neither respawns nor warps produce straight shortcuts.
function makeTrail(report) {
  const path = new Path2D();
  const jumps = new Path2D();
  for (const p of report.points) {
    if (p.break) path.moveTo(p.x, p.y);
    else path.lineTo(p.x, p.y);
    if (p.jump) {
      jumps.moveTo(p.x + 6, p.y);
      jumps.arc(p.x, p.y, 6, 0, Math.PI * 2);
    }
  }
  const crosses = new Path2D();
  for (const m of report.misses) {
    const x = (m.x + 0.5) * TILE,
      y = (m.y + 0.5) * TILE;
    crosses.moveTo(x - 8, y - 8);
    crosses.lineTo(x + 8, y + 8);
    crosses.moveTo(x + 8, y - 8);
    crosses.lineTo(x - 8, y + 8);
  }
  return (ctx, view, stage) => {
    const s = view.scale;
    ctx.save();
    ctx.scale(s, s);
    ctx.translate(-view.x, -view.y);
    ctx.beginPath();
    ctx.rect(0, -stage.height * TILE, stage.width * TILE, stage.height * TILE * 2);
    ctx.clip();
    ctx.lineCap = ctx.lineJoin = 'round';
    const stroke = (shape, width, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width / s;
      ctx.stroke(shape);
    };
    stroke(path, 5, '#ffffffc9');
    ctx.setLineDash([5 / s, 6 / s]);
    stroke(path, 2.7, '#0767d7');
    ctx.setLineDash([]);
    const end = report.points.at(-1);
    ctx.beginPath();
    ctx.arc(end.x, end.y, 5 / s, 0, 2 * Math.PI);
    ctx.fillStyle = '#008461';
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2 / s;
    ctx.stroke();
    stroke(jumps, 3, 'white');
    ctx.fillStyle = '#ff870d';
    ctx.fill(jumps);
    stroke(crosses, 7, 'white');
    stroke(crosses, 3.5, '#e52945');
    ctx.restore();
  };
}

const finish = { miss: 'ミス', clear: 'ゴール', warp: 'ワープ', timeout: '…' };
const distance = (route) => finish[route.outcome] ?? (route.distance / TILE).toFixed(1) + 'マス';

export function playtestTools({ $, editor, view, report, select, focus, play, viewport, scroll }) {
  const guide = $('#jump-guide');
  const panel = $('.jump-tools');
  const test = $('#jump-test');
  let direction = 1,
    spot = null,
    prediction = null,
    previous;
  let visible = Boolean(report) && view.showTrace !== false;
  const trail = report && makeTrail(report);

  function setGuide(p, notify = true) {
    const result = p && predictJump(editor.stage, p, direction);
    if (result?.error && notify) toast(result.error);
    prediction = result?.long ? result : null;
    spot = prediction ? p : null;
    test.disabled = !prediction;
    for (const key of ['short', 'long']) {
      panel.querySelector('[data-' + key + ']').textContent = prediction ? distance(prediction[key]) : '';
    }
    if (!prediction) return;
    // Leave a little room for the landing markers. Keep the chosen cell
    // visible even when the full arc is wider than the editor.
    const { width, height, scale, x, y } = viewport();
    const start = prediction.long.points[0];
    const span = width / scale;
    const reach = Math.min(span - TILE, Math.max(prediction.short.distance, prediction.long.distance) + TILE);
    const left = start.x - (direction < 0 ? reach : TILE);
    const right = start.x + (direction > 0 ? reach : TILE);
    const top = start.y - Math.max(prediction.short.rise, prediction.long.rise) - 44 / scale;
    const bottom = start.y + TILE;
    scroll(Math.max(right - span, Math.min(left, x)), Math.max(bottom - height / scale, Math.min(top, y)));
  }
  function toggleGuide() {
    if (view.tool === 'jump') {
      select(previous ?? 'pan');
      return;
    }
    previous = view.tool;
    select('jump');
    const start = editor.stage.playerStart;
    const { x, y, width, height, scale } = viewport();
    const px = ((start.x + 0.5) * TILE - x) * scale;
    const py = ((start.y + 0.5) * TILE - y) * scale;
    setGuide(px > 0 && px < width && py > 0 && py < height ? start : null, false);
  }
  guide.onclick = $('#end-guide').onclick = toggleGuide;
  for (const b of panel.querySelectorAll('[data-direction]')) {
    b.onclick = () => {
      direction = Number(b.dataset.direction);
      for (const button of panel.querySelectorAll('[data-direction]'))
        button.setAttribute('aria-pressed', button === b);
      if (spot) setGuide(spot);
    };
  }
  test.onclick = () => {
    if (spot) play(spot);
  };

  function sync() {
    panel.hidden = view.tool !== 'jump';
    guide.setAttribute('aria-pressed', !panel.hidden);
    if (report) $('#run-report').classList.toggle('show-trail', visible && panel.hidden);
  }
  function review() {
    const { from } = report;
    const stage = editor.stage;
    const canStart =
      !from ||
      (from.x < stage.width &&
        from.y < stage.height &&
        !stage.objects.some((o) => o.x === from.x && o.y === from.y));
    const canReplay = canStart && stage.objects.some((o) => o.type === 'goal');
    runReport(stage, report, {
      focus(p) {
        visible = view.showTrace = true;
        focus(p);
      },
      replay: () => {
        if (canReplay) play(from);
      },
      visible,
      toggle() {
        if (view.tool === 'jump') toggleGuide();
        visible = view.showTrace = !visible;
        sync();
      },
      stale: courseKey(report.stage) !== courseKey(stage),
      canReplay,
    });
  }
  if (report) $('#run-report').onclick = review;
  return {
    sync,
    review,
    toggleGuide,
    refresh() {
      if (view.tool === 'jump' && spot) setGuide(spot, false);
    },
    choose(cell) {
      const at = editor.stage.objects.find((o) => o.x === cell.x && o.y === cell.y);
      if (at && ['ground', 'block', 'platform', 'breakable', 'movingPlatform'].includes(at.type))
        cell = { x: cell.x, y: cell.y - 1 };
      setGuide(cell);
    },
    draw(ctx) {
      if (view.tool === 'jump') {
        if (prediction) drawJumpGuide(ctx, prediction, viewport());
      } else if (visible) trail(ctx, viewport(), editor.stage);
    },
    close() {
      if (view.tool === 'jump') toggleGuide();
    },
  };
}
