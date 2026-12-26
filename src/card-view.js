import { makeStageFile } from './card-png.js';
import { drawStageCard } from './stage-card.js';
import { dialog, icon } from './ui.js';

export function showCard(stage, record) {
  const box = dialog(
    'ステージカード',
    `
    <div class="card-view">
      <div class="card-picture" aria-live="polite"></div>
      <div class="card-options">
        ${record ? '<label><input type="checkbox" checked>自己ベストを載せる</label>' : ''}
        <p>保存したPNGをファイルのまま渡そう。画像を圧縮するとステージ情報が消えることがあります。</p>
        <div class="actions">
          <button class="primary" data-download-card>${icon('download')}画像を保存</button>
          <button data-send-card hidden>${icon('share-2')}ファイルで送る</button>
        </div>
      </div>
    </div>`,
  );
  box.classList.add('card-modal');
  const picture = box.querySelector('.card-picture');
  const option = box.querySelector('input');
  const save = box.querySelector('[data-download-card]');
  const send = box.querySelector('[data-send-card]');
  const feedback = box.querySelector('.feedback');
  let url, file;
  box.addEventListener(
    'close',
    () => {
      if (url) URL.revokeObjectURL(url);
    },
    { once: true },
  );

  async function preview() {
    feedback.textContent = '';
    if (option) option.disabled = true;
    save.disabled = send.disabled = true;
    picture.textContent = 'カードを作っています…';
    try {
      const canvas = await drawStageCard(stage, option?.checked ? record : null);
      file = await makeStageFile(canvas, stage);
      if (!box.open) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(file);
      const image = new Image();
      image.src = url;
      image.alt = stage.name + 'のステージカード';
      picture.replaceChildren(image);
      save.disabled = false;
      try {
        send.hidden = !navigator.share || !navigator.canShare?.({ files: [file] });
        send.disabled = false;
      } catch {
        send.hidden = true;
      }
    } catch {
      picture.textContent = 'カードを作れませんでした。共有コードをお試しください。';
    } finally {
      if (option) option.disabled = false;
    }
  }
  save.onclick = () => {
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    box.append(link);
    link.click();
    link.remove();
  };
  send.onclick = async () => {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== 'AbortError')
        feedback.textContent = '送信できませんでした。「画像を保存」をお試しください。';
    }
  };
  if (option) option.onchange = preview;
  preview();
}
