import { decodeStage, encodeStage } from './share.js';

// A standard PNG tEXt chunk containing the same ASCII JO1 code as the clipboard.
// Nothing from the picture itself needs to be decompressed to recover a course.
const signature = [137, 80, 78, 71, 13, 10, 26, 10];
const encoder = new TextEncoder();
const keyword = encoder.encode('JoMaker Stage\0');
const MAX_PAYLOAD = 2 * 1024 * 1024;
export const MAX_CARD_BYTES = 12 * 1024 * 1024;
const damaged = '画像が壊れています。保存したままのPNGファイルを選んでください。';
const missing = 'ステージ情報が見つかりません。スクリーンショットや圧縮した画像は読み込めません。';

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});

function crc32(bytes) {
  let n = 0xffffffff;
  for (const b of bytes) n = (n >>> 8) ^ table[(n ^ b) & 255];
  return ~n >>> 0;
}

// Called only with the PNG produced by the card canvas. Insert just after IHDR.
export async function makeStageFile(canvas, stage) {
  const code = encoder.encode(encodeStage(stage));
  if (code.length > MAX_PAYLOAD) throw new Error('データが大きすぎます。共有コードを使ってください。');
  const chunk = new Uint8Array(12 + keyword.length + code.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, chunk.length - 12);
  chunk.set(encoder.encode('tEXt'), 4);
  chunk.set(keyword, 8);
  chunk.set(code, 8 + keyword.length);
  view.setUint32(chunk.length - 4, crc32(chunk.subarray(4, -4)));
  const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png || png.size + chunk.length > MAX_CARD_BYTES) throw new Error('ステージカードを作れませんでした。');
  const header = 8 + 12 + 13;
  const name = Array.from(stage.name)
    .slice(0, 32)
    .join('')
    .replace(/[^\p{L}\p{N}ー_-]+/gu, '_');
  return new File([png.slice(0, header), chunk, png.slice(header)], `jomaker-${name || 'stage'}.png`, {
    type: 'image/png',
  });
}

export async function readStageFile(file) {
  if (file.size > MAX_CARD_BYTES) throw new Error('12 MBまでのステージカードを選んでください。');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  if (signature.some((b, i) => bytes[i] !== b)) throw new Error('PNG形式のステージカードを選んでください。');
  let payload;
  let image = false;
  let chunks = 0;
  for (let pos = signature.length; pos + 12 <= bytes.length;) {
    const size = view.getUint32(pos);
    const end = pos + 8 + size;
    if (end + 4 > bytes.length || ++chunks > 16384) throw new Error(damaged);
    const tag = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    if (chunks === 1 && (tag !== 'IHDR' || size !== 13)) throw new Error(damaged);
    if (view.getUint32(end) !== crc32(bytes.subarray(pos + 4, end))) throw new Error(damaged);
    if (tag === 'IDAT' && size) image = true;
    if (tag === 'tEXt' && size >= keyword.length && keyword.every((v, i) => bytes[pos + 8 + i] === v)) {
      if (payload || size > keyword.length + MAX_PAYLOAD) throw new Error(damaged);
      payload = bytes.subarray(pos + 8 + keyword.length, end);
    }
    pos = end + 4;
    if (tag === 'IEND') {
      if (size || pos !== bytes.length || !image) throw new Error(damaged);
      if (!payload) throw new Error(missing);
      try {
        return decodeStage(new TextDecoder().decode(payload));
      } catch {
        throw new Error('ステージ情報が正しくありません。元の画像か共有コードを使ってください。');
      }
    }
  }
  throw new Error(damaged);
}
