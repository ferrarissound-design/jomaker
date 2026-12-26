import { withLibraryLock } from './library-lock.js';
import { dialog, escapeHTML, icon, toast, records } from './ui.js';
import { courseKey, formatTime } from './records.js';
import { BACKGROUNDS } from './backgrounds.js';
import { exportLibrary, missingStages, readBackup, MAX_FILE_BYTES } from './backup.js';

const awards = [
  ['flag', 'クリア'],
  ['star', 'ノーミス'],
  ['coins', 'コイン全回収'],
];

function medal(index, earned) {
  const [image, label] = awards[index];
  return `<span class="medal ${earned ? 'earned' : ''}" role="img"
    aria-label="${label}${earned ? '達成' : '未達成'}">${icon(image)}</span>`;
}

// Records can be attached to a course from either the library or the clear screen.
export function withRecords(entries) {
  const lookup = new Map(records.read().map((record) => [record.key, record]));
  return entries.map((entry) => ({
    ...entry,
    record: lookup.size ? lookup.get(courseKey(entry.stage)) : null,
  }));
}

function offerCertificate(container, entries) {
  const missing = entries.filter((e) => !e.record).length;
  if (missing) {
    container.innerHTML = `${icon('award')}あと${missing}ステージのクリアで認定証！`;
    return;
  }
  container.innerHTML = `<button class="primary" data-certificate>${icon('award')}全クリア認定証を見る</button>`;
  container.querySelector('button').onclick = async () => {
    const box = dialog(
      '全クリア認定証',
      `<div class="certificate"><p role="status">認定証を作っています…</p></div>`,
    );
    const panel = box.querySelector('.certificate');
    try {
      const { drawCertificate } = await import('./certificate.js');
      const canvas = await drawCertificate(entries);
      const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!box.open) return;
      const url = URL.createObjectURL(png);
      box.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
      panel.innerHTML = `<img alt="おすすめステージの全クリア認定証"><button class="primary" data-png>${icon('download')}画像を保存</button>`;
      panel.querySelector('img').src = url;
      panel.querySelector('button').onclick = () => {
        const link = document.createElement('a');
        link.download = 'jomaker-clear.png';
        link.href = url;
        panel.append(link);
        link.click();
        link.remove();
      };
    } catch {
      panel.textContent = '認定証を作れませんでした。記録帳からもう一度お試しください。';
    }
  };
}

export function showReward(container, courses) {
  const entries = withRecords(courses);
  if (entries.every((entry) => entry.record)) offerCertificate(container, entries);
}

export function recordBook(entries, featured) {
  let total = 0,
    earned = 0;
  const courses = entries.map(({ stage, record }, i) => {
    const badges = [Boolean(record), record?.noMiss];
    if (stage.objects.some((o) => o.type === 'coin')) badges.push(record?.allCoins);
    total += badges.length;
    earned += badges.filter(Boolean).length;
    const time = record ? `${formatTime(record.bestTime)} · ${record.clears}回クリア` : '未クリア';
    return `<button data-challenge="${i}">
      <img alt="" src="${BACKGROUNDS[stage.background ?? 'tropicalSea'].src}">
      <span class="book-info"><strong>${escapeHTML(stage.name)}</strong><small>${time}</small></span>
      <span class="badges">${badges.map((won, j) => medal(j, won)).join('')}</span>
      ${icon('play')}</button>`;
  });
  const box = dialog(
    '記録帳',
    `<div class="book-banner">
    <strong>${icon('trophy')}${earned === total ? '全メダル達成！' : '獲得メダル'}</strong>
    <b>${earned} / ${total}</b></div>
    <div class="book-key">${awards.map(([, label], i) => `<span>${medal(i, true)}${label}</span>`).join('')}</div>
    <div class="reward"></div><div class="challenges">${courses.join('')}</div>`,
  );
  box.classList.add('book');
  if (featured) offerCertificate(box.querySelector('.reward'), entries);
  for (const button of box.querySelectorAll('[data-challenge]')) {
    button.onclick = () => {
      box.close();
      entries[Number(button.dataset.challenge)].launch();
    };
  }
}

function download(text) {
  const file = new Blob([text], { type: 'application/json' });
  if (file.size > MAX_FILE_BYTES)
    throw new Error('ファイルが大きすぎます。共有コードで個別に保存してください。');
  const link = document.createElement('a');
  link.download = `jomaker-${new Date().toISOString().slice(0, 10)}.json`;
  link.href = URL.createObjectURL(file);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function backupDialog(store, refresh) {
  const rows = store.list();
  let draft;
  let draftError = false;
  try {
    draft = store.loadDraft();
  } catch {
    draftError = true;
  }
  const box = dialog(
    '作品のバックアップ',
    `
    <div class="backup">
      <h3>ファイルに保存</h3>
      <p>マイステージ ${rows.length}件${draft ? 'と下書き1件' : ''}をまとめて保存します。プレイ記録や設定は含まれません。</p>
      ${draftError ? '<p>読み込めない下書きは含まれません。</p>' : ''}
      ${store.unreadable ? `<p>読み込めない作品${store.unreadable}件は含まれません。</p>` : ''}
      <button class="primary" data-download ${rows.length || draft ? '' : 'disabled'}>${icon('file-down')}バックアップを保存</button>
      <h3>ファイルから復元</h3>
      <p>作品は上書きせず、同じ名前・内容の作品は飛ばします。下書きもマイステージに入ります。</p>
      <button data-pick>${icon('file-up')}ファイルを選ぶ</button>
      <input hidden type="file" accept=".json,application/json">
      <div class="import-preview" aria-live="polite"></div>
    </div>`,
  );
  const feedback = box.querySelector('.feedback');
  const preview = box.querySelector('.import-preview');
  const input = box.querySelector('input');
  box.querySelector('[data-download]').onclick = () => {
    feedback.textContent = '';
    try {
      download(exportLibrary(rows, draft));
    } catch {
      feedback.textContent = 'ファイルを保存できませんでした。共有コードで個別に保存してください。';
    }
  };
  box.querySelector('[data-pick]').onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    preview.replaceChildren();
    feedback.textContent = '';
    const pick = box.querySelector('[data-pick]');
    pick.disabled = true;
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('16 MB までのファイルを選んでください。');
      const stages = readBackup(await file.text());
      if (!box.open) return;
      const ready = missingStages(stages, store.list());
      const skip = stages.length - ready.length;
      preview.innerHTML = `<p>${escapeHTML(file.name)}<br>追加 ${ready.length}件 ・ 重複 ${skip}件</p>`;
      if (!ready.length) return;
      preview.innerHTML += `<ul>${ready
        .slice(0, 3)
        .map((s) => `<li>${escapeHTML(s.name)}</li>`)
        .join('')}
        ${ready.length > 3 ? `<li>ほか${ready.length - 3}件</li>` : ''}</ul>
        <button class="primary" data-append>${icon('archive-restore')}${ready.length}件を追加</button>`;
      const append = preview.querySelector('button');
      append.onclick = async () => {
        append.disabled = pick.disabled = true;
        try {
          const added = await withLibraryLock(store, () => {
            const add = missingStages(ready, store.list());
            store.append(add);
            return add.length;
          });
          box.close();
          refresh();
          toast(`マイステージに${added}件追加しました`);
        } catch {
          append.disabled = pick.disabled = false;
          feedback.textContent = '追加できませんでした。ブラウザの空き容量と保存設定を確認してください。';
        }
      };
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      pick.disabled = false;
      (feedback.textContent ? feedback : preview).scrollIntoView({ block: 'nearest' });
    }
  };
}
