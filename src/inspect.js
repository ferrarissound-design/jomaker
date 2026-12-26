import { PART_DEFAULTS } from './stage.js';

const floors = new Set(['ground', 'block', 'platform', 'breakable']);
const gates = [
  ['switchBlock', 'switch', 'missing-switch', '切替ブロック', 'スイッチ'],
  ['timerBlock', 'timerSwitch', 'missing-timer-switch', '時間ブロック', '時間スイッチ'],
  ['pressureBlock', 'plate', 'missing-plate', '圧力ブロック', '感圧板'],
];

// Suggest a free square above a floor near the right edge. A missing goal
// has no cell of its own, and an empty course may not even have a floor.
function goalLocation(stage, columns) {
  const floorLevel = stage.height - 3;
  let empty;
  for (let x = stage.width - 1; x >= 0; x--) {
    for (let y = stage.height - 1; y >= 0; y--) {
      if (columns[x][y] || (x === stage.playerStart.x && y === stage.playerStart.y)) continue;
      const below = columns[x][y + 1];
      if (floors.has(below)) return { type: 'goal', x, y };
      if (!empty || Math.abs(y - floorLevel) < Math.abs(empty.y - floorLevel)) empty = { type: 'goal', x, y };
    }
  }
  // With no empty cells, choose a tile the user can replace, never the start.
  const x = stage.playerStart.x === stage.width - 1 ? stage.width - 2 : stage.width - 1;
  return empty ?? { type: 'goal', x, y: floorLevel };
}

// Check possible landings, leaving the exact timing to a test play. At
// respawn the same solids that support the player also stop moving platforms.
function possibleLandings(stage, columns, warps, hasEnemies) {
  const solid = new Set([...floors, 'door', 'switchBlock', 'timerBlock', 'pressureBlock']);
  if (hasEnemies) solid.add('enemyDoor');
  const support = new Set([...solid, 'spring', 'cannon', 'goal', 'movingPlatform']);
  if (warps.length > 1) support.add('warp');
  const landing = Array.from({ length: stage.width }, () => []);
  for (const { type, x, y, props } of stage.objects) {
    if (support.has(type)) landing[x][y] = true;
    if (type !== 'movingPlatform') continue;
    const distance = Math.ceil(props?.distance ?? PART_DEFAULTS.movingPlatform.distance);
    const horizontal = props?.axis !== 'y';
    for (const direction of [-1, 1]) {
      for (let step = 1; step <= distance; step++) {
        const col = horizontal ? x + step * direction : x;
        const row = horizontal ? y : y + step * direction;
        if (!columns[col] || row < 0 || row >= stage.height || solid.has(columns[col][row])) break;
        landing[col][row] = true;
      }
    }
  }
  return landing;
}

function spawnHazard({ x, y }, columns, landing, height) {
  let protectedByCore = false;
  for (let row = y + 1; row < height; row++) {
    const type = columns[x][row];
    if (type === 'juracore') protectedByCore = true;
    if (type === 'spike' && !protectedByCore) return 'spawn-spike';
    if (landing[x][row]) return null;
  }
  return 'unsafe-spawn';
}

export function inspectCourse(stage) {
  const issues = [];
  const add = ({ type, x, y }, code, title, detail, severity = 'warning') => {
    issues.push({ code, severity, title, detail, x, y, type });
  };
  const columns = Array.from({ length: stage.width }, () => []);
  const byType = Object.create(null);
  for (const part of stage.objects) {
    (byType[part.type] ??= []).push(part);
    columns[part.x][part.y] = part.type;
  }

  if (!byType.goal) {
    add(
      goalLocation(stage, columns),
      'missing-goal',
      'ゴールがありません',
      '「旗」からゴールを選んで、たどり着ける場所に置こう。',
      'error',
    );
  }

  const warps = byType.warp ?? [];
  const hasEnemies = Boolean(byType.enemy || byType.flyingEnemy || byType.trikeEnemy);
  const landing = possibleLandings(stage, columns, warps, hasEnemies);
  for (const spawn of [{ ...stage.playerStart, type: 'start' }, ...(byType.checkpoint ?? [])]) {
    const name = spawn.type === 'start' ? 'スタート' : 'チェックの旗';
    const hazard = spawnHazard(spawn, columns, landing, stage.height);
    if (hazard === 'spawn-spike') {
      add(spawn, hazard, name + 'の下にトゲ', '落ちるとトゲに当たりそう。旗かトゲを移してみよう。');
    } else if (hazard) {
      add(spawn, hazard, name + 'の下に穴', 'そのままだと落ちそう。下に足場を置いてみよう。');
    }
  }

  if (warps.length === 1) {
    add(warps[0], 'lone-warp', 'ワープが1つだけ', '行き先にもう1つワープを置こう。');
  } else if (warps.length > 1) {
    const destinations = new Set(warps.map((o) => o.x + ',' + o.y));
    for (const warp of warps) {
      const target = warp.props?.target;
      if (!target) continue;
      if (target === warp.x + ',' + warp.y) {
        add(warp, 'self-warp', '同じ場所にワープ', '「調整」で別のワープを行き先に選ぼう。');
      } else if (!destinations.has(target)) {
        // GameEngine.useWarp falls back to the next portal in placement order.
        add(
          warp,
          'missing-warp-target',
          'ワープの行き先が消えています',
          '今は置いた順につながります。「調整」で行き先を選び直そう。',
        );
      }
    }
  }

  const keys = byType.key?.length ?? 0;
  const doors = byType.door ?? [];
  if (doors.length > keys) {
    add(
      doors[keys],
      'missing-key',
      'トビラよりカギが少ないよ',
      'トビラは' + doors.length + '個、カギは' + keys + '個。全部開けるならカギを増やそう。',
    );
  }

  // A wall may be many tiles high. Report each missing control only once.
  for (const [block, control, code, label, button] of gates) {
    if (byType[block] && !byType[control]) {
      add(
        byType[block][0],
        code,
        button + 'がないよ',
        label + 'を消すには「しかけ」から' + button + 'を置こう。',
      );
    }
  }
  if (byType.enemyDoor && !hasEnemies) {
    add(
      byType.enemyDoor[0],
      'empty-enemy-door',
      '全滅ドアが開いたまま',
      '敵がいません。ドアを閉じておくには敵を置こう。',
    );
  }
  return issues;
}
