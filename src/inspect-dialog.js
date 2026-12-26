import { dialog, icon, records } from './ui.js';
import { inspectCourse } from './inspect.js';
import { formatTime } from './records.js';
import { drawPart } from './render.js';
import { PARTS } from './stage.js';

const pageSize = 8;

// Show even distant items on the same map, with a minimum width for single-cell objects.
function drawMap(canvas, stage, issues) {
  const ctx = canvas.getContext('2d');
  const sx = canvas.width / stage.width,
    sy = canvas.height / stage.height;
  for (const { type, x, y } of stage.objects) {
    ctx.fillStyle = PARTS[type][2];
    ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
  }
  for (const part of [stage.playerStart, ...stage.objects.filter((o) => o.type === 'goal')]) {
    ctx.fillStyle = part.type === 'goal' ? '#da3652' : '#00825a';
    ctx.fillRect((part.x + 0.5) * sx - 3, 0, 6, (part.y + 1) * sy);
  }
  for (const item of issues) {
    ctx.beginPath();
    ctx.arc((item.x + 0.5) * sx, (item.y + 0.5) * sy, 10, 0, 2 * Math.PI);
    ctx.fillStyle = item.severity === 'error' ? '#e22d48' : '#e57900';
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

export function inspectDialog(stage, focus, play) {
  const issues = inspectCourse(stage);
  const blocked = issues.some((issue) => issue.severity === 'error');
  const record = records.get(stage);
  const coins = stage.objects.filter((o) => o.type === 'coin').length;
  const checkpoints = stage.objects.filter((o) => o.type === 'checkpoint').length;
  const box = dialog(
    'コースチェック',
    `
    <div class="check-state ${blocked ? 'blocked' : issues.length ? 'review' : ''}">
      ${icon(issues.length ? 'triangle-alert' : 'circle-check')}
      <div><strong>${issues.length ? `確認したいところが${issues.length}件` : '配置のチェックはOK！'}</strong>
      <small>${blocked ? 'まずゴールの旗を置こう。' : record ? `クリア済み · ベスト ${formatTime(record.bestTime)}` : 'ゴールまで進めるか、プレイで確かめよう。'}</small></div>
    </div>
    <div class="check-stats"><span>${icon('ruler')}${stage.width}マス</span>
      <span>${icon('coins')}${coins}枚</span><span>${icon('flag')}中間 ${checkpoints}</span></div>
    <canvas class="check-map" width="960" height="144" aria-hidden="true"></canvas>
    <p>${issues.length ? '選ぶと、その場所に移動します。' : '旗や足場、しかけの組み合わせを確認しました。'}</p>
    <div class="issue-list"></div>
    <div class="check-pages" hidden><button data-prev aria-label="前へ">${icon('chevron-left')}</button>
      <span role="status"></span><button data-next aria-label="次へ">${icon('chevron-right')}</button></div>
    <div class="actions"><button data-return>編集に戻る</button>
      ${blocked ? '' : `<button class="primary" data-test-course>${icon('play')}プレイする</button>`}</div>`,
  );
  box.classList.add('check-course');
  drawMap(box.querySelector('.check-map'), stage, issues);
  box.querySelector('[data-return]').onclick = () => box.close();
  if (!blocked)
    box.querySelector('[data-test-course]').onclick = () => {
      box.close();
      play();
    };

  const list = box.querySelector('.issue-list');
  const pages = box.querySelector('.check-pages');
  function showPage(page) {
    const start = page * pageSize;
    list.replaceChildren();
    for (const item of issues.slice(start, start + pageSize)) {
      const button = document.createElement('button');
      button.dataset.issue = item.code;
      button.innerHTML = `<canvas width="96" height="96" aria-hidden="true"></canvas>
        <span><strong>${item.title}</strong><small>${item.detail}</small>
          <b>${icon('map-pin')}${item.code === 'missing-goal' ? '候補 · ' : ''}左から${item.x + 1}、上から${item.y + 1}</b></span>${icon('chevron-right')}`;
      drawPart(button.querySelector('canvas').getContext('2d'), item.type, 10, 10, 76);
      button.onclick = () => {
        box.close();
        focus(item);
      };
      list.append(button);
    }
    pages.hidden = issues.length <= pageSize;
    pages.querySelector('span').textContent = `${page + 1} / ${Math.ceil(issues.length / pageSize)}`;
    for (const step of [-1, 1]) {
      const button = pages.querySelector(step < 0 ? '[data-prev]' : '[data-next]');
      button.disabled = step < 0 ? page === 0 : start + pageSize >= issues.length;
      button.onclick = () => {
        showPage(page + step);
        list.firstElementChild.focus({ preventScroll: true });
        list.scrollIntoView({ block: 'start' });
      };
    }
  }
  if (issues.length) showPage(0);
}
