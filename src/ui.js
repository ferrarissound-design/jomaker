import { setupGuide } from './guide.js';
import { RecordStore } from './records.js';
import {
  PLAYER_CHARACTERS,
  PLAYER_CHARACTER_STORAGE_KEY,
  normalizePlayerCharacter,
  JO_SPRITE_SRC,
  TOA_SPRITE_SRC,
  MOMOSE_SPRITE_SRC,
  JO_FRAMES,
  TOA_FRAMES,
  MOMOSE_FRAMES,
} from './player-characters.js';
import { playClickSfx, soundEnabled, toggleSound } from './sound.js';
import { encodeStage, decodeStage, makeLink, readLink } from './share.js';
export const app = document.querySelector('#app');
export const records = new RecordStore();
export const icon = (name) =>
  `<svg class="icon i-${name}" focusable="false" aria-hidden="true"><use href="./src/assets/icons.svg#${name}"/></svg>`;
export const escapeHTML = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function toast(message) {
  const el = document.querySelector('#toast');
  el.textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.textContent = ''), 2500);
}
export function safely(fn) {
  try {
    return fn();
  } catch (error) {
    toast(error.message);
    return null;
  }
}
export function dialog(title, content) {
  const box = document.createElement('dialog');
  box.className = 'modal';
  box.setAttribute('aria-label', title);
  box.innerHTML = `<header><h2>${title}</h2><button class="round" data-close aria-label="閉じる">${icon('x')}</button></header>${content}<div role="status" class="feedback"></div>`;
  app.append(box);
  box.querySelector('[data-close]').onclick = () => box.close();
  box.addEventListener('click', (e) => {
    if (e.target !== box) return;
    const r = box.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) box.close();
  });
  box.addEventListener('close', () => box.remove(), { once: true });
  box.showModal();
  return box;
}
export function confirmAction(title, text, action, label = '続ける') {
  const box = dialog(
    title,
    `<p>${escapeHTML(text)}</p><div class="actions"><button data-cancel>キャンセル</button><button data-ok class="primary">${label}</button></div>`,
  );
  box.querySelector('[data-cancel]').onclick = () => box.close();
  box.querySelector('[data-ok]').onclick = () => {
    box.close();
    action();
  };
}
export const dino = './src/assets/sprites/9914630D-0C2F-469E-B82B-ED918A8EFB35.webp';
const avatars = {
  momose: [MOMOSE_SPRITE_SRC, MOMOSE_FRAMES.idle],
  jo: [JO_SPRITE_SRC, JO_FRAMES.idle],
  toa: [TOA_SPRITE_SRC, TOA_FRAMES.idle],
};
export let character = 'dino';
try {
  character = normalizePlayerCharacter(localStorage.getItem(PLAYER_CHARACTER_STORAGE_KEY));
} catch {}
function avatar(id) {
  if (id === 'dino') return `<img class="avatar" alt="" src="${dino}">`;
  const [src, { x, y, w, h }] = avatars[id];
  return `<svg class="avatar" aria-hidden="true" viewBox="0 0 ${w} ${h}"><svg width="${w}" height="${h}" overflow="hidden"><image href="${src}" x="-${x}" y="-${y}" width="1448" height="1086"/></svg></svg>`;
}
export function characterButton() {
  return `<button id="character" aria-label="主人公を選ぶ（${PLAYER_CHARACTERS[character].label}）"><span>${avatar(character)}</span><b>${PLAYER_CHARACTERS[character].label}</b>${icon('chevron-down')}</button>`;
}
function choosePlayer() {
  const box = dialog(
    '主人公を選ぶ',
    `<div class="characters">${Object.values(PLAYER_CHARACTERS)
      .map(
        ({ id, label }) =>
          `<button data-character="${id}" aria-pressed="${character === id}">${avatar(id)}${label}${id === character ? icon('circle-check') : ''}</button>`,
      )
      .join('')}</div>`,
  );
  for (const button of box.querySelectorAll('[data-character]'))
    button.onclick = () => {
      character = button.dataset.character;
      try {
        localStorage.setItem(PLAYER_CHARACTER_STORAGE_KEY, character);
      } catch {
        toast('この端末に主人公を保存できませんでした');
      }
      box.close();
      app.querySelector('#character').outerHTML = characterButton();
      app.querySelector('#character').focus({ preventScroll: true });
    };
}
export function soundButton() {
  return `<button id="sound" class="round" aria-label="サウンド" aria-pressed="${soundEnabled()}">${icon(soundEnabled() ? 'volume-2' : 'volume-x')}</button>`;
}
export function help(playSample) {
  const box = dialog(
    'あそび方',
    `<section class="guide">
    <h3>${icon('gamepad-2')} ゴールの旗をめざそう</h3>
    <p>左右に移動しながらジャンプ！ 長く押すと高く跳べます。敵は上から踏みつけよう。オレンジ色のジュラコアを拾うと、8秒間は敵やトゲに触れても大丈夫。</p>
    <p>キーボードは A・D または ← → で移動、スペース・W・↑ でジャンプ、Esc で一時停止できます。</p>
    <p>トロフィーを押すと記録帳が開きます。自己ベストの走りと競える「ゴースト」は、一時停止中に表示を切り替えられます。</p>
    <h3>${icon('pencil-ruler')} 自分でつくる</h3>
    <p>パーツを選び、マスをタップ。なぞると続けて置けます。「移動」で画面をドラッグするか、下のマップをタップして移動。旗の位置も変えられます。</p>
    <p>「調整」で敵の向きや足場の速さを設定できます。「試す」を選んで空きマスをタップすると、そこからテストプレイできます。テスト中は記録が残りません。</p>
    <p>「選択」でまとめて囲むと、移動や複製ができます。場所を決めたら、移動先の左上のマスをタップしよう。</p>
    <div id="guide-parts"></div>
    <h3>${icon('share-2')} 保存と共有</h3>
    <p>保存先はこのブラウザの「マイステージ」です。「バックアップ」から作品をファイルに保存しておくと、別の端末でも読み込めます。「共有」でコードかリンクをコピーできます。リンクで遊ぶには、相手もこのサイトを開ける必要があります。</p>
    <h3>${icon('blocks')} しかけを試そう</h3>
    <p>前のバージョンのおためしステージです。遊んだ後は「編集する」でしかけの配置を確認できます。</p>
    <button id="sample">${icon('play')}連鎖実験場 MAX で遊ぶ</button>
  </section>`,
  );
  setupGuide(box.querySelector('#guide-parts'));
  box.querySelector('#sample').onclick = () => playSample(box);
}
app.addEventListener(
  'click',
  (event) => {
    const button = event.target.closest('button');
    if (!button || button.dataset.input) return;
    if (button.id === 'sound') {
      toggleSound();
      button.outerHTML = soundButton();
      return;
    }
    playClickSfx();
    if (button.id === 'character') choosePlayer();
  },
  true,
);
export function shareStage(stage) {
  const code = safely(() => encodeStage(stage));
  if (!code) return;
  const box = dialog(
    'ステージを共有',
    `<p>「${escapeHTML(stage.name)}」を共有できます。コードはホームの「コードで遊ぶ」に貼り付けてください。</p>
    <textarea class="share-code" aria-label="共有コード" readonly></textarea>
    <div class="actions"><button class="primary" data-copy>${icon('copy')}コードをコピー</button>
      <button data-link hidden>${icon('link')}リンクをコピー</button></div>`,
  );
  const area = box.querySelector('textarea');
  area.value = code;
  async function copy(value, label) {
    area.value = value;
    area.setAttribute('aria-label', label);
    let copied = false;
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      area.focus();
      area.select();
      copied = document.execCommand?.('copy') ?? false;
    }
    box.querySelector('.feedback').textContent = copied
      ? label + 'をコピーしました'
      : label + 'を選択してコピーしてください';
  }
  box.querySelector('[data-copy]').onclick = () => copy(code, '共有コード');
  if (window.CompressionStream && window.DecompressionStream) {
    makeLink(code, location.href)
      .then((link) => {
        if (!link) return;
        const button = box.querySelector('[data-link]');
        button.hidden = false;
        button.onclick = () => copy(link, '共有リンク');
      })
      .catch(() => {}); // The standard code works even without compression.
  }
}
export function importStage(onSave, onPlay, shared = null) {
  const instructions = shared
    ? `<p>「${escapeHTML(shared.name)}」が届きました。${shared.width}マスのステージです。</p>`
    : `<p>JO1. から始まる共有コードか、共有リンクを貼り付けてください。</p><textarea class="share-code" aria-label="共有コード" placeholder="JO1. ..." spellcheck="false" autofocus></textarea>`;
  const box = dialog(
    shared ? '共有ステージ' : 'コードで遊ぶ',
    `${instructions}
    <div class="actions"><button data-import>${icon('save')}保存する</button><button class="primary" data-play-code>${icon('play')}遊ぶ</button></div>`,
  );
  async function perform(fn) {
    const text = box.querySelector('textarea')?.value.trim();
    try {
      const fragment = text?.slice(text.indexOf('#'));
      const stage = shared ?? (fragment.startsWith('#stage=') ? await readLink(fragment) : decodeStage(text));
      if (!box.open) return;
      fn(stage);
      box.close();
    } catch (e) {
      box.querySelector('.feedback').textContent = e.message;
    }
  }
  box.querySelector('[data-import]').onclick = () => perform(onSave);
  box.querySelector('[data-play-code]').onclick = () => perform(onPlay);
}
