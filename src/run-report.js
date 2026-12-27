import { dialog, icon } from './ui.js';
import { formatTime } from './records.js';
import { PARTS, TILE } from './stage.js';

const causes = {
  fall: '落下',
  spike: 'トゲ',
  enemy: '肉食恐竜',
  trikeEnemy: 'トリケラ',
  flyingEnemy: 'プテラノドン',
  shot: '大砲の弾',
};

function hotspots(misses) {
  const places = new Map();
  for (const miss of misses) {
    const key = [miss.x, miss.y, miss.cause].join(',');
    places.set(key, { ...miss, count: (places.get(key)?.count ?? 0) + 1 });
  }
  return [...places.values()].sort((a, b) => b.count - a.count || b.t - a.t);
}

const clamp = (value, max) => Math.max(0, Math.min(max, value));
const position = ({ x, y }) => `左から${x + 1}、上から${y + 1}`;

// Points track the center of the player's feet. Select the space above
// the floor when the feet lie exactly on the boundary between two tiles.
function cell(stage, point) {
  return {
    x: clamp(Math.floor(point.x / TILE), stage.width - 1),
    y: clamp(Math.ceil(point.y / TILE) - 1, stage.height - 1),
  };
}

function drawMap(canvas, stage, points, misses) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const sx = w / stage.width,
    sy = h / stage.height;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { type, x, y } of stage.objects) {
    ctx.fillStyle = PARTS[type][2];
    ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
    if (type === 'goal') {
      ctx.fillStyle = '#de3758';
      ctx.fillRect(x * sx, y * sy - 12, 2, 14);
      ctx.fillRect(x * sx, y * sy - 12, 10, 7);
    }
  }
  ctx.beginPath();
  for (const p of points) {
    const x = (p.x / TILE) * sx,
      y = (p.y / TILE) * sy;
    if (p.break) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.lineWidth = 2.75;
  ctx.strokeStyle = '#0877df';
  ctx.stroke();

  function dot(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  for (const p of points) {
    if (p.jump) dot((p.x / TILE) * sx, (p.y / TILE) * sy, 3.4, '#f39212');
  }
  for (const miss of misses) {
    const x = clamp((miss.x + 0.5) * sx - 7, w - 14) + 7;
    const y = clamp((miss.y + 0.5) * sy - 7, h - 14) + 7;
    dot(x, y, 6.5, '#da3652');
    ctx.beginPath();
    for (const d of [-1, 1]) {
      ctx.moveTo(x - 2.3, y - 2.3 * d);
      ctx.lineTo(x + 2.3, y + 2.3 * d);
    }
    ctx.stroke();
  }
}

export function runReport(stage, report, { focus, replay, toggle, visible, stale, canReplay }) {
  const { points, misses, jumps, coins, deaths, clear, from, skipped } = report;
  const course = report.stage ?? stage;
  const places = hotspots(misses);
  const jump = points.findLast((point) => point.jump);
  const box = dialog(
    'テストの足あと',
    `<div class="run-body">
      <section>
        <div class="run-stats">
          <span>${icon('timer')}タイム<b>${formatTime(report.elapsed)}</b></span>
          <span>${icon('arrows-up-from-line')}ジャンプ<b>${jumps}回</b></span>
          <span>${icon('coins')}コイン<b>${coins}枚</b></span>
          <span>${icon('rotate-ccw')}ミス<b>${deaths}回</b></span>
        </div>
        <div class="run-map" aria-hidden="true"><canvas></canvas><i></i></div>
        <div class="run-seek">
          <input data-run-time aria-label="足あとをたどる" type="range" min="0" max="${points.length - 1}" value="${points.length - 1}">
          <output aria-live="off"></output>
        </div>
        ${skipped ? '<small>マップには直近の足あとを表示しています。</small>' : ''}
        ${stale ? '<small>前回のテスト後にコースを変更しました。</small>' : ''}
      </section>
      <section>
        <div class="run-links">
          <button data-run-end>${icon('map-pin')}<span>この位置へ<small></small></span></button>
          ${jump ? `<button data-run-jump>${icon('arrows-up-from-line')}<span>最後のジャンプ<small>${position(cell(course, jump))}</small></span></button>` : ''}
        </div>
        ${
          places.length
            ? `<h3>ミスした場所 · ${places.length}件${deaths > misses.length ? '（直近' + misses.length + '回）' : ''}</h3>
          <div class="run-misses"></div>`
            : ''
        }
        <div class="actions">
          <button data-run-toggle>${icon('map')}足あとを${visible ? '隠す' : '表示'}</button>
          <button class="primary" data-run-replay ${canReplay ? '' : 'disabled'}>${icon('play')}もう一度試す</button>
        </div>
        ${canReplay ? '' : '<small>ゴールと開始位置を確認してから試してください。</small>'}
      </section>
    </div>`,
  );
  box.classList.add('run-report');
  const $ = (selector) => box.querySelector(selector);
  $('h2').insertAdjacentHTML(
    'afterend',
    `<b class="run-status">${from ? '途中から' : 'スタートから'}${clear ? '・クリア' : ''}</b>`,
  );
  const canvas = $('.run-map canvas');
  const observer = new ResizeObserver(() => drawMap(canvas, course, points, places));
  observer.observe(canvas);
  box.addEventListener('close', () => observer.disconnect(), { once: true });
  const action = (fn) => () => {
    box.close();
    fn();
  };
  function link(button, { x, y }) {
    button.disabled = x >= stage.width || y >= stage.height;
    button.onclick = action(() => focus({ x, y }));
  }
  $('[data-run-toggle]').onclick = action(toggle);
  $('[data-run-replay]').onclick = action(replay);
  if (jump) link($('[data-run-jump]'), cell(course, jump));

  const timeline = $('[data-run-time]');
  timeline.disabled = points.length === 1;
  timeline.oninput = () => {
    const p = points[timeline.valueAsNumber];
    const target = cell(course, p);
    const stamp = formatTime(p.t);
    timeline.setAttribute('aria-valuetext', stamp + '、' + position(target));
    $('.run-seek output').textContent = stamp;
    const pin = $('.run-map i');
    pin.style.left = clamp(p.x / (TILE * course.width), 1) * 100 + '%';
    pin.style.top = clamp(p.y / (TILE * course.height), 1) * 100 + '%';
    $('[data-run-end] small').textContent = position(target);
    link($('[data-run-end]'), target);
  };
  timeline.oninput();
  for (const miss of places) {
    const button = document.createElement('button');
    button.dataset.runMiss = miss.cause;
    button.innerHTML = `<b>${miss.count}回</b><span>${causes[miss.cause]}</span><small>${position(miss)}</small>${icon('chevron-right')}`;
    link(button, miss);
    $('.run-misses').append(button);
  }
  return box;
}
