import { PARTS, defaultPropsFor, validateStage, resizeStage } from './stage.js';
import { BACKGROUNDS } from './backgrounds.js';
import { dialog, toast } from './ui.js';

function settings(title, markup, apply) {
  const box = dialog(
    title,
    `<form novalidate>
    <div class="fields">${markup}</div>
    <div class="actions"><button type="button" data-cancel>キャンセル</button><button class="primary" data-apply>変更する</button></div></form>`,
  );
  box.querySelector('[data-cancel]').onclick = () => box.close();
  box.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    try {
      apply(box);
      box.close();
    } catch (error) {
      box.querySelector('.feedback').textContent = error.message;
    }
  };
  return box;
}
export function stageSettings(editor, changed) {
  const { stage } = editor;
  settings(
    'ステージ設定',
    `<fieldset id="background"><legend>背景</legend>${Object.values(BACKGROUNDS)
      .map(
        (bg) =>
          `<label><input type="radio" name="background" value="${bg.id}" ${bg.id === (stage.background ?? 'tropicalSea') ? 'checked' : ''}><span><img src="${bg.src}" alt="">${bg.name}</span></label>`,
      )
      .join('')}</fieldset>
    <label>長さ（10〜300マス）<input id="stage-width" type="number" inputmode="numeric" min="10" max="300" value="${stage.width}"></label>
    <p>短くすると、右端からはみ出したパーツは消えます。「元に戻す」で復元できます。</p>`,
    (box) => {
      const width = Number(box.querySelector('#stage-width').value);
      const background = box.querySelector('input:checked').value;
      const candidate = structuredClone(stage);
      resizeStage(candidate, width);
      candidate.background = background;
      validateStage(candidate);
      editor.change((s) => Object.assign(s, candidate));
      changed();
    },
  );
}
const direction =
  '<select name="direction"><option value="right">右</option><option value="left">左</option></select>';
export function partSettings(editor, x, y, changed) {
  const object = editor.stage.objects.find((o) => o.x === x && o.y === y);
  if (!object) {
    toast('調整したいパーツをタップしてください');
    return;
  }
  const fields = {
    enemy: `<label>最初に歩く向き${direction}</label>`,
    trikeEnemy: `<label>最初に歩く向き${direction}</label>`,
    cannon: `<label>向き${direction}</label><label>発射間隔（0.3〜8秒）<input type="number" name="interval" min=".3" max="8" step=".05"></label>`,
    movingPlatform: `<label>移動方向<select name="axis"><option value="x">左右</option><option value="y">上下</option></select></label>
      <label>移動距離（0.5〜12マス）<input name="distance" type="number" min=".5" max="12" step=".5"></label>
      <label>速度（0.2〜4）<input name="speed" type="number" min=".2" max="4" step=".05"></label>`,
    timerSwitch:
      '<label>有効時間（0.5〜15秒）<input name="duration" type="number" min=".5" max="15" step=".1"></label>',
    warp: `<label>接続先<select name="target"><option value="">次に置かれたワープ</option>${editor.stage.objects
      .filter((o) => o.type === 'warp' && o !== object)
      .map((o) => `<option value="${o.x},${o.y}">左から${o.x + 1}、上から${o.y + 1}</option>`)
      .join('')}</select></label>`,
  };
  if (!fields[object.type]) {
    toast('このパーツには個別設定がありません');
    return;
  }
  const current = { ...defaultPropsFor(object.type), ...object.props };
  // Legacy enemies and cannons face right. New parts store an explicit direction.
  if ('direction' in current && object.props?.direction == null) current.direction = 'right';
  const box = settings(PARTS[object.type][1] + 'の調整', fields[object.type], () => {
    const props = { ...current };
    for (const el of box.querySelectorAll('[name]'))
      props[el.name] = el.type === 'number' ? Number(el.value) : el.value;
    if (Object.keys(props).every((key) => props[key] === current[key])) return;
    const copy = structuredClone(editor.stage);
    copy.objects.find((o) => o.x === x && o.y === y).props = props;
    validateStage(copy);
    editor.change(() => {
      object.props = props;
    });
    changed();
  });
  for (const el of box.querySelectorAll('[name]')) {
    el.value = current[el.name];
    if (el.name === 'target' && el.selectedIndex < 0) {
      el.value = '';
      box.querySelector('.feedback').textContent = '前の行き先がないため、次のワープを選んでいます。';
    }
  }
}
