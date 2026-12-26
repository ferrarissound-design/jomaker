import { withLibraryLock } from './library-lock.js';
import { readLink } from './share.js';
import {
  app,
  help,
  icon,
  escapeHTML,
  confirmAction,
  safely,
  toast,
  characterButton,
  soundButton,
  importStage,
  shareStage,
} from './ui.js';
import { COURSES } from './courses.js';
import { createStage, validateStage, TILE } from './stage.js';
import { recordBook, backupDialog, withRecords } from './library.js';
import { formatTime } from './records.js';
import { BACKGROUNDS } from './backgrounds.js';

const titleArt = './src/assets/sprites/B1003C9C-4C47-4249-B6A9-1507F723BB9B.webp';

function recordSummary(r) {
  return r
    ? `<div class="record-summary">${icon('trophy')} ${formatTime(r.bestTime)} · ${r.clears}回クリア${r.noMiss ? ' · ノーミス' : ''}${r.allCoins ? ' · 全回収' : ''}</div>`
    : '';
}
function cover(stage) {
  return `<img class="landscape" alt="" src="${BACKGROUNDS[stage.background ?? 'tropicalSea'].src}">`;
}

function featuredCard({ stage, difficulty }, index, launch, record) {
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
  </button>${recordSummary(record)}`;
  card.querySelector('button').onclick = launch;
  return card;
}
function savedCard(row, { start, store, refresh, record, launch }) {
  const card = document.createElement('article');
  card.className = 'card saved';
  const stage = row.data;
  card.innerHTML = `<button class="course" data-play aria-label="${escapeHTML(stage.name)}をプレイ">
      <span class="cover">${cover(stage)}<canvas width="800" height="260"></canvas></span>
      <span class="info"><strong>${escapeHTML(stage.name)}</strong>
        <span class="meta">${stage.width}マス · ${new Date(row.updatedAt).toLocaleDateString('ja-JP')} 更新</span>
        <span class="play-circle">${icon('play')}</span></span>
    </button>${recordSummary(record)}
    <div class="saved-actions">
      <button data-edit>${icon('pencil')}編集</button><button data-share>${icon('share-2')}共有</button>
      <button data-copy aria-label="複製">${icon('copy')}</button>
      <button class="danger" data-delete aria-label="削除">${icon('trash-2')}</button>
    </div>`;
  card.querySelector('[data-edit]').onclick = () => start(stage, { id: row.id, revision: row.updatedAt });
  card.querySelector('[data-play]').onclick = launch;
  card.querySelector('[data-share]').onclick = () => shareStage(stage);
  async function changeSaved(write) {
    try {
      await withLibraryLock(store, write);
      if (card.isConnected) refresh();
    } catch (error) {
      toast(error.message);
    }
  }
  card.querySelector('[data-copy]').onclick = () =>
    changeSaved(() => store.save({ ...stage, name: stage.name.slice(0, 54) + ' のコピー' }));
  card.querySelector('[data-delete]').onclick = () =>
    confirmAction(
      'ステージを削除',
      `「${stage.name}」を削除します。元に戻せません。`,
      () => changeSaved(() => store.remove(row.id, row.updatedAt)),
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
        <button class="progress" title="記録帳を開く">${icon('trophy')}<span></span>${icon('chevron-right')}</button>
      </div>
      <p class="library-error" role="status"></p>
      <div class="library-tools" hidden>
        <p>このブラウザに保存</p>
        <input type="search" placeholder="名前で検索" aria-label="ステージを検索">
        <select aria-label="並び順">
          <option value="updated">更新順</option><option value="name">名前順</option>
          <option value="length">長い順</option><option value="uncleared">未クリア順</option>
        </select>
        <button id="backup" aria-label="バックアップ">${icon('hard-drive-download')}<span>バックアップ</span></button>
      </div>
      <div id="cards"></div>
    </section>
  </main>`;
  const create = () => start(createStage());
  const home = app.querySelector('.home');
  const refresh = () => {
    if (home.isConnected) showHome({ start, store, restore, preferSaved: true });
  };
  app.querySelector('#new').onclick = create;
  app.querySelector('#help').onclick = () =>
    help(async (box) => {
      try {
        const response = await fetch('./stages/sample.json');
        const sample = validateStage(await response.json());
        if (!box.open) return;
        box.close();
        start(sample, { immediate: true });
      } catch {
        box.querySelector('.feedback').textContent = 'ステージを読み込めませんでした';
      }
    });
  const openCode = (shared) =>
    importStage(
      async (stage) => {
        await withLibraryLock(store, () => store.save(stage));
        refresh();
        toast('マイステージに保存しました');
      },
      (stage) => start(stage, { immediate: true }),
      shared,
    );
  app.querySelector('#import').onclick = () => openCode();
  if (location.hash.startsWith('#stage=')) {
    readLink(location.hash)
      .then((stage) => {
        if (home.isConnected) openCode(stage);
      })
      .catch((error) => toast(error.message));
    history.replaceState(null, '', location.pathname + location.search);
  }
  const mine = app.querySelector('#mine'),
    featured = app.querySelector('#featured');
  const tools = app.querySelector('.library-tools');
  const search = tools.querySelector('input');
  const order = tools.querySelector('select');
  const notice = tools.querySelector('p');
  tools.querySelector('#backup').onclick = () => safely(() => backupDialog(store, refresh));
  if (store.unreadable) {
    app.querySelector('.library-error').textContent =
      `読み込めない作品が${store.unreadable}件あります。ほかの作品はそのまま使えます。`;
  }
  const normalize = (name) => name.normalize('NFKC').toLowerCase().trim();
  function display(mineSelected) {
    saved = mineSelected;
    mine.setAttribute('aria-pressed', saved);
    featured.setAttribute('aria-pressed', !saved);
    const cards = app.querySelector('#cards');
    cards.replaceChildren();
    tools.hidden = !saved || !rows;
    search.hidden = order.hidden = (rows?.length ?? 0) < 4;
    notice.hidden = !search.hidden;
    const list = saved ? (rows ?? []) : COURSES;
    const entries = withRecords(
      list.map((row, i) => {
        const stage = row.stage ?? row.data;
        const launch = saved
          ? () => start(stage, { id: row.id, revision: row.updatedAt, immediate: true })
          : () => start(stage, { immediate: true, course: i });
        return { stage, launch, row };
      }),
    );
    const count = entries.filter((e) => e.record).length;
    const progress = app.querySelector('.progress');
    progress.hidden = !entries.length;
    const label = `${count} / ${entries.length} クリア`;
    progress.querySelector('span').textContent = label;
    progress.setAttribute('aria-label', `記録帳を開く（${label}）`);
    progress.onclick = () => recordBook(entries, !saved);
    if (!saved) {
      entries.forEach(({ row, launch, record }, i) => cards.append(featuredCard(row, i, launch, record)));
    } else if (!rows) {
      cards.innerHTML =
        '<p class="empty">保存データを読み込めませんでした。ブラウザの保存設定を確認してください。</p>';
    } else if (!rows.length) {
      cards.innerHTML = `<div class="empty">${icon('folder-plus')}<h3>まだステージがありません</h3><p>つくったステージを保存すると、ここに並びます。</p><button class="primary">${icon('plus')}新しくつくる</button></div>`;
      cards.querySelector('button').onclick = create;
    } else {
      const collator = new Intl.Collator('ja', { numeric: true });
      const renderRows = () => {
        const keyword = normalize(search.value);
        const shown = entries.filter(({ stage }) => normalize(stage.name).includes(keyword));
        if (order.value === 'name') shown.sort((a, b) => collator.compare(a.stage.name, b.stage.name));
        if (order.value === 'length') shown.sort((a, b) => b.stage.width - a.stage.width);
        if (order.value === 'uncleared') shown.sort((a, b) => Boolean(a.record) - Boolean(b.record));
        if (!shown.length) {
          cards.innerHTML = '<p class="empty" role="status">一致するステージがありません。</p>';
          return;
        }
        cards.replaceChildren(
          ...shown.map(
            (entry) =>
              (entry.card ??= savedCard(entry.row, {
                start,
                store,
                refresh,
                record: entry.record,
                launch: entry.launch,
              })),
          ),
        );
      };
      search.oninput = order.onchange = renderRows;
      renderRows();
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
          store.clearDraft(draft.stageId, draft);
          slot.replaceChildren();
        }),
      '破棄する',
    );
}
