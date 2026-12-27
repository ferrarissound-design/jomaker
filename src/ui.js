import { setupGuide } from './guide.js';
import { BACKGROUNDS } from './backgrounds.js';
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
  // A touch that opened a dialog on the canvas can finish above its backdrop.
  // Only a new gesture that starts and ends on the backdrop should dismiss it.
  const outside = (event) => {
    if (event.target !== box) return false;
    const r = box.getBoundingClientRect();
    return (
      event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom
    );
  };
  let backdrop = false;
  box.addEventListener('pointerdown', (e) => {
    backdrop = outside(e);
  });
  box.addEventListener('click', (e) => {
    if (backdrop && outside(e)) box.close();
    backdrop = false;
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
    <p>「調整」で敵の向きや足場の速さを設定できます。「試す」を選んで空きマスをタップすると、そこからテストプレイできます。途中からのテストはクリア記録に残りません。</p>
    <p>「選択」でまとめて囲むと、移動や複製ができます。場所を決めたら、移動先の左上のマスをタップしよう。</p>
    <p>「セット」なら階段やワープをまとめて置けます。全体マップ右の「チェック」から旗やしかけを確認してみよう。</p>
    <h3>${icon('map')} ジャンプを確かめよう</h3>
    <p>「ジャンプ予測」（J）で足場をタップ。青の点線は短押し、オレンジの線は長押しです。「ここから試す」で実際に跳んでみよう。</p>
    <p>一時停止やクリア画面で「足あとを見る」を押すと、通った道を見返せます。ミスした場所をタップすると、そのマスに戻って直せます。</p>
    <div id="guide-parts"></div>
    <h3>${icon('share-2')} 保存と共有</h3>
    <p>保存先はこのブラウザの「マイステージ」です。「バックアップ」から作品をファイルに保存しておくと、別の端末でも読み込めます。「共有」でコードかリンクをコピーできます。リンクで遊ぶには、相手もこのサイトを開ける必要があります。</p>
    <p>「共有」でステージカードを作ると、PNG画像で作品を渡せます。受け取った人は「コードで遊ぶ」から元のPNGファイルを選んでね。</p>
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
function stageBrief(stage) {
  const coins = stage.objects.filter((o) => o.type === 'coin').length;
  return `<div class="stage-brief">
    <img alt="" src="${BACKGROUNDS[stage.background ?? 'tropicalSea'].src}">
    <div><strong>${escapeHTML(stage.name)}</strong><small>${stage.width}マス · コイン${coins}枚</small></div></div>
    ${stage.objects.some((o) => o.type === 'goal') ? '' : '<p>ゴールがないので、遊ぶ前に編集で旗を置いてください。</p>'}`;
}
export function shareStage(stage) {
  const code = safely(() => encodeStage(stage));
  if (!code) return;
  const box = dialog(
    'ステージを共有',
    `${stageBrief(stage)}
    <button class="card-entry" data-make-card>${icon('image-down')}ステージカードを作る</button>
    <p>コードやリンクで渡すこともできます。</p>
    <textarea class="share-code" aria-label="共有コード" readonly></textarea>
    <div class="actions"><button class="primary" data-copy>${icon('copy')}コードをコピー</button>
      <button data-link hidden>${icon('link')}リンクをコピー</button></div>`,
  );
  const card = box.querySelector('[data-make-card]');
  card.onclick = async () => {
    card.disabled = true;
    try {
      const { showCard } = await import('./card-view.js');
      if (box.open) showCard(stage, records.get(stage));
    } catch {
      box.querySelector('.feedback').textContent = 'カードを作れませんでした。コードをお試しください。';
    } finally {
      card.disabled = false;
    }
  };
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
  const box = dialog(
    shared ? '共有ステージ' : 'コードで遊ぶ',
    `<div class="stage-input" ${shared ? 'hidden' : ''}>
      <button class="card-entry" data-read-card>${icon('image-up')}ステージカードを選ぶ</button>
      <input data-card-file type="file" accept="image/png,.png" hidden>
      <p>または、共有コードかリンクを貼り付けてください。</p>
      <textarea class="share-code" aria-label="共有コード" placeholder="JO1. ..." spellcheck="false"></textarea>
    </div>
    <div class="received" ${shared ? '' : 'hidden'}></div>
    <div class="actions"><button data-import>${icon('save')}保存する</button><button class="primary" data-play-code>${icon('play')}遊ぶ</button></div>
    <button class="bonus-link" data-bonus ${shared ? 'hidden' : ''}>
      <img src="${BACKGROUNDS.balloonIsle.src}" alt="">
      <span><small>おためしカード</small>虹のしかけ大行進</span>${icon('chevron-right')}</button>`,
  );
  const input = box.querySelector('[data-card-file]');
  const read = box.querySelector('[data-read-card]');
  const bonus = box.querySelector('[data-bonus]');
  const feedback = box.querySelector('.feedback');
  const fields = box.querySelector('.stage-input');
  const received = box.querySelector('.received');
  const area = box.querySelector('textarea');
  const actions = [...box.querySelectorAll('.actions button')];
  let ready = shared;
  let pending = null;
  function setPending(request) {
    pending = request;
    const busy = Boolean(request);
    bonus.disabled = read.disabled = area.disabled = busy;
    for (const button of actions) button.disabled = busy;
  }
  function chooseAgain() {
    feedback.textContent = '';
    ready = null;
    received.hidden = true;
    received.replaceChildren();
    bonus.hidden = fields.hidden = false;
    read.focus();
  }
  function present(stage, sample = false) {
    ready = stage;
    bonus.hidden = fields.hidden = true;
    received.hidden = false;
    const info = sample
      ? `<img class="bonus-card" src="./stages/bonus.png" alt="${escapeHTML(stage.name)}のステージカード">
        <a href="./stages/bonus.png" download="jomaker-bonus.png">${icon('download')}このカードを保存</a>`
      : `<p>ステージが届きました！</p>${stageBrief(stage)}`;
    received.innerHTML = `${info}
      ${shared ? '' : '<button data-change-card>別のステージを選ぶ</button>'}`;
    if (!shared) received.querySelector('button').onclick = chooseAgain;
  }
  async function fromFile(file, sample = false) {
    if ((!file && !sample) || pending === 'action') return;
    // A new drop or paste supersedes even an unfinished read. Only the
    // latest request may show its result and enable the save/play buttons.
    const request = Symbol('card');
    if (ready) chooseAgain();
    setPending(request);
    feedback.textContent = 'カードを読み込んでいます…';
    try {
      const { readStageFile } = await import('./card-png.js');
      if (sample) {
        const response = await fetch('./stages/bonus.png');
        if (!response.ok) throw new Error('おためしカードを開けませんでした。');
        file = await response.blob();
      }
      const stage = await readStageFile(file);
      if (!box.open || pending !== request) return;
      feedback.textContent = '';
      present(stage, sample);
    } catch (e) {
      if (pending === request) feedback.textContent = e.message;
    } finally {
      if (pending === request) setPending(null);
    }
  }
  if (shared) present(shared);
  else {
    bonus.onclick = () => fromFile(null, true);
    read.onclick = () => input.click();
    input.onchange = () => {
      fromFile(input.files[0]);
      input.value = '';
    };
    box.addEventListener('dragover', (e) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
    });
    box.addEventListener('drop', (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      fromFile(e.dataTransfer.files[0]);
    });
    box.addEventListener('paste', (e) => {
      const file = e.clipboardData?.files[0];
      if (!file) return;
      e.preventDefault();
      fromFile(file);
    });
  }
  async function perform(fn) {
    if (pending) return;
    const text = area.value.trim();
    setPending('action');
    try {
      const pos = text.indexOf('#stage=');
      const stage = ready ?? (pos >= 0 ? await readLink(text.slice(pos)) : decodeStage(text));
      if (!box.open) return;
      await fn(stage);
      box.close();
    } catch (e) {
      feedback.textContent = e.message;
    } finally {
      setPending(null);
    }
  }
  box.querySelector('[data-import]').onclick = () => perform(onSave);
  box.querySelector('[data-play-code]').onclick = () => perform(onPlay);
}
