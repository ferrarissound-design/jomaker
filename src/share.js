import { clone, validateStage } from './stage.js';

const PREFIX = 'JO1.';

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeStage(stage) {
  const valid = clone(validateStage(clone(stage)));
  const json = JSON.stringify(valid);
  const base64 = bytesToBase64(new TextEncoder().encode(json))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/g, '');
  return PREFIX + base64;
}

export function decodeStage(code) {
  if (typeof code !== 'string' || !code.trim().startsWith(PREFIX)) {
    throw new Error('共有コードが正しくありません');
  }
  const body = code.trim().slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/');
  const padded = body + '='.repeat((4 - (body.length % 4)) % 4);
  let json;
  try {
    json = new TextDecoder().decode(base64ToBytes(padded));
  } catch {
    throw new Error('共有コードを読み取れません');
  }
  let stage;
  try {
    stage = JSON.parse(json);
  } catch {
    throw new Error('共有コードを読み取れません');
  }
  return clone(validateStage(stage));
}
// Keep the existing JO1 payload. The browser never sends the fragment to the server.
const LINK_PREFIX = '#stage=';
const LINK_LIMIT = 64 * 1024;
const CODE_LIMIT = 2 * 1024 * 1024;
export async function makeLink(code, page) {
  const bytes = new TextEncoder().encode(code);
  if (bytes.length > CODE_LIMIT) return null;
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  const fragment =
    LINK_PREFIX + bytesToBase64(compressed).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
  if (fragment.length > LINK_LIMIT) return null;
  const url = new URL(page);
  url.search = '';
  url.hash = fragment;
  return url.href;
}
export async function readLink(fragment) {
  if (!fragment.startsWith(LINK_PREFIX)) return null;
  try {
    if (fragment.length > LINK_LIMIT) throw new Error();
    const bytes = base64ToBytes(fragment.slice(LINK_PREFIX.length).replaceAll('-', '+').replaceAll('_', '/'));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder = new TextDecoder();
    let code = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (code.length + value.byteLength > CODE_LIMIT) {
        await reader.cancel();
        throw new Error();
      }
      code += decoder.decode(value, { stream: true });
    }
    return decodeStage(code + decoder.decode());
  } catch {
    throw new Error('リンクを読み込めません。共有コードをお試しください。');
  }
}
