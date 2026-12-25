import { clone, validateStage } from './stage.js';

export function rectangle(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}

export function contains(rect, p) {
  return p.x >= rect.x && p.x < rect.x + rect.width && p.y >= rect.y && p.y < rect.y + rect.height;
}

export function capture(stage, rect) {
  const parts = stage.objects.filter((o) => contains(rect, o));
  const start = contains(rect, stage.playerStart);
  const goal = parts.some((o) => o.type === 'goal');
  return { rect, parts, start, goal, count: parts.length + Number(start) };
}

// Check the whole footprint so a hole in a shape cannot silently pick up
// another part when the selection follows the user's move or copy.
export function placementError(stage, selection, action, destination) {
  const { rect, start, goal, count } = selection;
  if (!count) return 'パーツを囲んでください';
  if (action === 'delete') return selection.parts.length ? '' : 'スタートは削除できません';
  if (action === 'copy' && (start || goal)) return 'スタートとゴールを外して選んでください';
  if (!['move', 'copy'].includes(action)) return '操作を選んでください';
  const { x, y } = destination;
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x + rect.width > stage.width ||
    y + rect.height > stage.height
  ) {
    return '範囲がステージの外に出ています';
  }
  const target = { ...rect, x, y };
  const collision = (part) => contains(target, part) && !(action === 'move' && contains(rect, part));
  if (collision(stage.playerStart)) return 'スタートと重なっています';
  if (stage.objects.some(collision)) return 'ほかのパーツと重なっています';
  return '';
}

const key = (p) => p.x + ',' + p.y;
const warp = (o) => o.type === 'warp';
const link = (o, target) => ({ ...o, props: { ...o.props, target } });

function appendCopies(objects, copies, relocated) {
  if (!relocated.size) return objects.concat(copies);
  const warps = objects.filter(warp);
  // A lone automatic portal starts working as soon as its twin is added.
  // Existing automatic routes would otherwise change when the new portals
  // are appended. Make only the changed connections explicit.
  const next = new Map();
  if (warps.length > 1) {
    for (const [i, o] of warps.entries()) next.set(key(o), key(warps[(i + 1) % warps.length]));
  }
  const all = objects.concat(copies);
  const portals = all.filter(warp);
  const original = new Map([...relocated].map(([from, to]) => [to, from]));
  let index = 0;
  return all.map((o) => {
    if (!warp(o)) return o;
    const automatic = key(portals[++index % portals.length]);
    const source = original.get(key(o));
    const before = o.props?.target || next.get(source ?? key(o));
    const target = source ? (relocated.get(before) ?? before) : before;
    if (!target || (o.props?.target || automatic) === target) return o;
    return link(o, target);
  });
}

// Validate before touching either the live stage or its history. Moving keeps
// array order (including the automatic warp cycle) and rewrites inbound links.
export function editSelection(editor, rect, action, destination) {
  const stage = editor.stage;
  const selection = capture(stage, rect);
  const error = placementError(stage, selection, action, destination);
  if (error) return error;
  const translate = (o) => ({
    ...o,
    x: destination.x + o.x - rect.x,
    y: destination.y + o.y - rect.y,
  });
  const relocated = new Map();
  for (const part of selection.parts) {
    if (warp(part)) relocated.set(key(part), action === 'delete' ? '' : key(translate(part)));
  }
  const next = { ...stage };
  if (action === 'copy') {
    next.objects = appendCopies(stage.objects, clone(selection.parts).map(translate), relocated);
  } else {
    if (action === 'delete') {
      next.objects = stage.objects.filter((o) => !contains(rect, o));
    } else {
      next.objects = stage.objects.map((o) => (contains(rect, o) ? translate(o) : o));
      if (selection.start) next.playerStart = translate(stage.playerStart);
    }
    if (relocated.size) {
      next.objects = next.objects.map((o) =>
        warp(o) && relocated.has(o.props?.target) ? link(o, relocated.get(o.props.target)) : o,
      );
    }
  }
  validateStage(next);
  editor.change((current) => Object.assign(current, next));
  return '';
}
