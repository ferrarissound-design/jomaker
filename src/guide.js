import { drawPart } from './render.js';
import { PARTS, PART_DEFAULTS } from './stage.js';
import { JURACORE_DURATION } from './juracore-runtime.js';

const pages = {
  組み合わせ: [
    [['key', 'door'], 'カギを取って、トビラにタッチ！'],
    [['switch', 'switchBlock'], 'ふれるたびに赤いブロックが消えたり出たり！'],
    [['timerSwitch', 'timerBlock'], '時間切れになる前に通ろう！「調整」で秒数を変えられるよ。'],
    [['plate', 'pressureBlock'], '乗っている間だけ青いブロックが消えるよ。'],
    [['crate'], '横から押して感圧板の上に置こう。はなれても道が開いたまま！'],
    [['warp'], '2つ置くと行ったり来たり。「調整」で行き先を選べるよ。'],
  ],
  足場と旗: [
    [['ground', 'block'], '横にならべて道をつくろう。重ねると階段やかべになるよ。'],
    [['platform', 'movingPlatform'], '下からすりぬけて乗れるよ。動く足場は「調整」で上下にも動かせるよ。'],
    [['spring'], '乗るだけで大ジャンプ！ 高い足場の手前に置いてみよう。'],
    [['breakable'], 'ひびの入ったブロックは、下から頭をぶつけるとこわせるよ。'],
    [['start', 'goal'], '緑の旗から出発。赤い旗にふれたらクリア！'],
    [['checkpoint'], '青い旗にふれると、ミスしてもそこからやり直せるよ。'],
  ],
  敵と道具: [
    [['enemy', 'flyingEnemy'], '歩く敵も飛ぶ敵も、上からふんでたおそう。'],
    [['trikeEnemy'], 'ふんでひっくり返そう。もう一度ふむとたおせるよ。横からけるとすべり出す！'],
    [['enemyDoor'], '敵をぜんぶたおすと開くよ。'],
    [['cannon'], '大砲のたまで敵をたおしたり、遠くのスイッチを押したりできるよ。'],
    [['spike', 'juracore'], `ジュラコアを取ると${JURACORE_DURATION}秒間、トゲも敵も大砲のたまも平気。穴には気をつけて！`],
    [['coin'], 'ジャンプの道すじにならべてみよう。全部集めてクリアすると記録に残るよ。'],
  ],
};

function paintIcon(canvas) {
  const type = canvas.dataset.part;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Center thin pieces that sit near a tile edge in the editor.
  const y = { platform: 35, movingPlatform: 34, plate: -13, spring: 1, switch: 2 }[type] ?? 12;
  drawPart(ctx, type, 12, y, 72, 0, false, PART_DEFAULTS[type]);
}

export function setupGuide(container) {
  container.innerHTML = `<details class="part-guide">
    <summary>
      <svg class="icon" aria-hidden="true"><use href="./src/assets/icons.svg#book-open"/></svg>
      しかけ図鑑 <small>全${Object.keys(PARTS).length}種</small>
      <svg class="icon" aria-hidden="true"><use href="./src/assets/icons.svg#chevron-down"/></svg>
    </summary>
    <div class="guide-categories" role="group" aria-label="パーツの種類">
      ${Object.keys(pages).map((name) => `<button type="button">${name}</button>`).join('')}
    </div>
    <dl></dl>
  </details>`;
  const details = container.querySelector('details');
  const buttons = details.querySelectorAll('button');
  const list = details.querySelector('dl');

  function showPage(button) {
    for (const item of buttons) item.setAttribute('aria-pressed', item === button);
    list.innerHTML = pages[button.textContent].map(([parts, description]) => {
      const labels = parts.map((type) =>
        `<span><canvas data-part="${type}" width="96" height="96" aria-hidden="true"></canvas>${PARTS[type][1]}</span>`
      ).join('');
      return `<dt>${labels}</dt><dd>${description}</dd>`;
    }).join('');
    for (const canvas of list.querySelectorAll('canvas')) paintIcon(canvas);

    // The first draw starts the sprite decoders. Refresh their fallback
    // drawings once, without keeping a render loop running in the dialog.
    const sprites = list.querySelectorAll('[data-part="flyingEnemy"], [data-part="trikeEnemy"], [data-part="spike"]');
    if (sprites.length) {
      setTimeout(() => {
        for (const canvas of sprites) if (canvas.isConnected) paintIcon(canvas);
      }, 500);
    }
  }

  for (const button of buttons) button.onclick = () => showPage(button);
  details.ontoggle = () => {
    if (!details.open) return;
    if (!list.children.length) showPage(buttons[0]);
    details.querySelector('summary').scrollIntoView({ block: 'start' });
  };
}
