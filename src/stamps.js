import { defaultPropsFor, validateStage } from './stage.js';

const tiles = {
  '*': 'coin',
  '#': 'block',
  '-': 'platform',
  '^': 'spring',
  K: 'key',
  D: 'door',
  W: 'warp',
  S: 'switch',
  B: 'switchBlock',
  C: 'crate',
  _: 'plate',
  P: 'pressureBlock',
  T: 'timerSwitch',
  '+': 'timerBlock',
};

function stamp(name, rows) {
  const parts = [];
  rows.forEach((row, y) => {
    [...row].forEach((tile, x) => {
      if (tile !== '.') parts.push({ type: tiles[tile], x, y });
    });
  });
  return { name, width: rows[0].length, height: rows.length, parts };
}

// These templates are editor tools only. Their contents are ordinary stage
// objects, so existing sharing, selection, adjustment and rendering still work.
export const STAMPS = {
  'stamp-arc': stamp('コインの虹', ['..*..', '.*.*.', '*...*']),
  'stamp-stairs': stamp('3段の階段', ['..#', '.##', '###']),
  'stamp-bridge': stamp('コイン橋', ['*****', '-----']),
  'stamp-spring': stamp('バネジャンプ', ['..*..', '.*.--', '.....', '^....']),
  'stamp-key': stamp('カギの門', ['....#', '....#', 'K...D']),
  'stamp-warp': stamp('ワープのペア', ['W...W']),
  'stamp-switch': stamp('切替ゲート', ['....B', '....B', 'S...B']),
  'stamp-crate': stamp('箱パズル', ['.....P', '.....P', 'C.__#P']),
  'stamp-timer': stamp('時間の門', ['.....+', '.....+', 'T....+']),
};

const key = ({ x, y }) => x + ',' + y;

// Bottom center is the handle, so the player's finger stays below most of
// the preview and a tap above the ground puts a gate directly on the floor.
export function stampPreview(stage, template, anchor) {
  const { width, height } = template;
  const x = anchor.x - Math.floor(width / 2);
  const y = anchor.y - height + 1;
  const target = { x, y, width, height };
  const parts = template.parts.map((part) => {
    const props = defaultPropsFor(part.type);
    const o = { type: part.type, x: x + part.x, y: y + part.y };
    return Object.keys(props).length ? { ...o, props } : o;
  });
  const portals = parts.filter((o) => o.type === 'warp');
  if (portals.length) {
    portals[0].props.target = key(portals[1]);
    portals[1].props.target = key(portals[0]);
  }

  let error = '';
  if (x < 0 || y < 0 || x + width > stage.width || y + height > stage.height) {
    error = 'セットがステージの外に出ています';
  } else {
    const cells = new Set(parts.map(key));
    if (cells.has(key(stage.playerStart))) error = 'スタートと重なっています';
    else if (stage.objects.some((o) => cells.has(key(o)))) error = 'ほかのパーツと重なっています';
  }
  return { anchor, target, parts, error };
}

export function placeStamp(editor, template, anchor) {
  const { parts, error } = stampPreview(editor.stage, template, anchor);
  if (error) return error;
  const objects = [...editor.stage.objects];
  const added = new Set(parts.filter((o) => o.type === 'warp').map(key));
  if (added.size) {
    // A deleted target falls back to the next warp just like an automatic
    // link. Preserve that route if the pair changes the cycle or reuses a cell.
    const portals = objects.filter((o) => o.type === 'warp');
    if (portals.length > 1) {
      const last = portals.at(-1);
      const wrap = !portals.some((o) => key(o) === last.props?.target);
      let next = 0;
      objects.forEach((o, index) => {
        if (o.type !== 'warp') return;
        next = (next + 1) % portals.length;
        if ((o === last && wrap) || added.has(o.props?.target)) {
          objects[index] = { ...o, props: { ...o.props, target: key(portals[next]) } };
        }
      });
    }
  }
  objects.push(...parts);
  validateStage({ ...editor.stage, objects });
  editor.change((stage) => {
    stage.objects = objects;
  });
  return '';
}
