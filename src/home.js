import { readLink } from './share.js';
import {
  app,
  help,
  icon,
  escapeHTML,
  confirmAction,
  records,
  safely,
  toast,
  characterButton,
  soundButton,
  importStage,
  shareStage,
} from './ui.js';
import { COURSES } from './courses.js';
import { createStage, validateStage, TILE } from './stage.js';
import { formatTime } from './records.js';
import { BACKGROUNDS } from './backgrounds.js';

const titleArt = './src/assets/sprites/B1003C9C-4C47-4249-B6A9-1507F723BB9B.webp';

function recordSummary(stage) {
  const r = records.get(stage);
  return r
    ? `<div class="record-summary">${icon('trophy')} ${formatTime(r.bestTime)} · ${r.clears}回クリア${r.noMiss ? ' · ノーミス' : ''}${r.allCoins ? ' · 全回収' : ''}</div>`
    : '';
}
function cover(stage) {
  return `<img class="landscape" alt="" src="${BACKGROUNDS[stage.background ?? 'tropicalSea'].src}">`;
}

function featuredCard({ stage, difficulty }, index, start) {
  const card = document.createElement('article');
  card.className = 'card ' + stage.background;
  const stars = [1, 2, 3]
    .map((n) => `<span class="${n <= difficulty ? 'filled' : ''}">${icon('star')}</span>`)
    .join('');
  card.innerHTML = `<button class="course" data-course="${index}" aria-label="${stage.name}をプレイ">
    <span class="cover">${cover(stage)}<span class="stage-number">STAGE ${String(index + 1).padStart(2, '0')}</span></span>
    <span class="info"><strong>${stage.name}</strong>
      <span class="meta"><span class="stars" aria-label="難易度 ${difficulty}">${stars}</span>
      <span>${['かんたん', 'ふつう', 'むずかしい'][difficulty - 1]}</span></span>
      <span class="play-circle">${icon('play')}</span>
    </span>
  </button>${recordSummary(stage)}`;
  card.querySelector('button').onclick = () => start(stage, null, true, index);
  return card;
}
function savedCard(row, { start, store, refresh }) {
  const card = document.createElement('article');
  card.className = 'card saved';
  const stage = row.data;
  card.innerHTML = `<button class="course" data-play aria-label="${escapeHTML(stage.name)}をプレイ">
      <span class="cover">${cover(stage)}<canvas width="800" height="260"></canvas></span>
      <span class="info"><strong>${escapeHTML(stage.name)}</strong>
        <span class="meta">${stage.width}マス · ${new Date(row.updatedAt).toLocaleDateString('ja-JP')} 更新</span>
        <span class="play-circle">${icon('play')}</span></span>
    </button>${recordSummary(stage)}
    <div class="saved-actions">
      <button data-edit>${icon('pencil')}編集</button><button data-share>${icon('share-2')}共有</button>
      <button data-copy aria-label="複製">${icon('copy')}</button>
      <button class="danger" data-delete aria-label="削除">${icon('trash-2')}</button>
    </div>`;
  card.querySelector('[data-edit]').onclick = () => start(stage, row.id);
  card.querySelector('[data-play]').onclick = () => start(stage, row.id, true);
  card.querySelector('[data-share]').onclick = () => shareStage(stage);
  card.querySelector('[data-copy]').onclick = () => {
    if (safely(() => store.save({ ...stage, name: stage.name.slice(0, 54) + ' のコピー' }))) refresh();
  };
  card.querySelector('[data-delete]').onclick = () =>
    confirmAction(
      'ステージを削除',
      `「${stage.name}」を削除します。元に戻せません。`,
      () =>
        safely(() => {
          store.remove(row.id);
          refresh();
        }),
      '削除する',
    );
  const canvas = card.querySelector('canvas');
  // Render just the visible slice of a saved course, when it approaches the screen.
  const observer = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    const { render } = await import('./render.js');
    const s = canvas.height / (stage.height * TILE);
    const x = Math.max(0, Math.min(stage.width * TILE - canvas.width / s, (stage.playerStart.x - 4) * TILE));
    const draw = () =>
      render(canvas.getContext('2d'), canvas.width, canvas.height, stage, x, s, false, null, 0);
    draw();
    setTimeout(draw, 500);
  });
  observer.observe(canvas);
  return card;
}

export function showHome({ start, store, restore, preferSaved }) {
  const rows = safely(() => store.list());
  let saved = preferSaved ?? Boolean(rows?.length);
  app.innerHTML = `<main class="home">
    <header class="top"><div class="top-inner">
      <div class="brand"><img alt="" src="${titleArt}"><span>JO MAKER</span></div>
      <div class="top-actions">
        <button id="help" aria-label="あそび方">${icon('circle-question-mark')}<span>あそび方</span></button>
        ${soundButton()}${characterButton()}
      </div>
    </div></header>
    <section class="hero">
      <div class="hero-inner">
        <h1><img src="./src/assets/title.svg" alt="ジョーメーカー"></h1>
        <p>つくって、あそんで、シェアしよう！</p>
        <div class="hero-actions">
          <button class="primary" id="new">${icon('pencil-ruler')}ステージをつくる</button>
          <button id="import">${icon('download')}コードで遊ぶ</button>
        </div>
      </div>
    </section>
    <section class="library" aria-label="ステージ一覧">
      <div id="draft-slot"></div>
      <div class="library-head">
        <button id="featured">${icon('gamepad-2')}おすすめステージ</button>
        <button id="mine">${icon('folder')}マイステージ<span class="count">${rows?.length ?? 0}</span></button>
        <div class="progress">${icon('trophy')}<span></span></div>
      </div>
      <div id="cards"></div>
    </section>
  </main>`;
  const create = () => start(createStage());
  const refresh = () => showHome({ start, store, restore, preferSaved: true });
  app.querySelector('#new').onclick = create;
  app.querySelector('#help').onclick = () =>
    help(async (box) => {
      try {
        const response = await fetch('./stages/sample.json');
        const sample = validateStage(await response.json());
        if (!box.open) return;
        box.close();
        start(sample, null, true);
      } catch {
        box.querySelector('.feedback').textContent = 'ステージを読み込めませんでした';
      }
    });
  const openCode = (shared) =>
    importStage(
      (stage) => {
        store.save(stage);
        refresh();
        toast('マイステージに保存しました');
      },
      (stage) => start(stage, null, true),
      shared,
    );
  app.querySelector('#import').onclick = () => openCode();
  if (location.hash.startsWith('#stage=')) {
    const home = app.querySelector('.home');
    readLink(location.hash)
      .then((stage) => {
        if (home.isConnected) openCode(stage);
      })
      .catch((error) => toast(error.message));
    history.replaceState(null, '', location.pathname + location.search);
  }
  const mine = app.querySelector('#mine'),
    featured = app.querySelector('#featured');
  function display(mineSelected) {
    saved = mineSelected;
    mine.setAttribute('aria-pressed', saved);
    featured.setAttribute('aria-pressed', !saved);
    const cards = app.querySelector('#cards');
    cards.replaceChildren();
    const list = saved ? (rows ?? []) : COURSES;
    const cleared = list.filter((row) => records.get(row.stage ?? row.data)).length;
    const progress = app.querySelector('.progress');
    progress.hidden = !list.length;
    progress.querySelector('span').textContent = `${cleared} / ${list.length} クリア`;
    if (!saved) {
      COURSES.forEach((course, i) => cards.append(featuredCard(course, i, start)));
    } else if (!rows) {
      cards.innerHTML =
        '<p class="empty">保存データを読み込めませんでした。ブラウザの保存設定を確認してください。</p>';
    } else if (!rows.length) {
      cards.innerHTML = `<div class="empty">${icon('folder-plus')}<h3>まだステージがありません</h3><p>つくったステージを保存すると、ここに並びます。</p><button class="primary">${icon('plus')}新しくつくる</button></div>`;
      cards.querySelector('button').onclick = create;
    } else {
      rows.forEach((row) => cards.append(savedCard(row, { start, store, refresh })));
    }
  }
  mine.onclick = () => display(true);
  featured.onclick = () => display(false);
  display(saved);
  const draft = safely(() => store.loadDraft());
  if (!draft) return;
  const slot = app.querySelector('#draft-slot');
  slot.innerHTML = `<section class="recovery"><div>下書きがあります<strong>${escapeHTML(draft.data.name)}</strong></div><button class="primary" data-restore>復元する</button><button class="danger" data-discard>破棄</button></section>`;
  slot.querySelector('[data-restore]').onclick = () => restore(draft);
  slot.querySelector('[data-discard]').onclick = () =>
    confirmAction(
      '下書きを破棄',
      '保存していない編集を破棄します。',
      () =>
        safely(() => {
          store.clearDraft();
          slot.replaceChildren();
        }),
      '破棄する',
    );
}
