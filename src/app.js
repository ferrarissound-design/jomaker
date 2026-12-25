import { StageEditor, StageStore } from './stage.js';
import { confirmAction, safely, toast, dialog, icon, escapeHTML } from './ui.js';
import { showHome } from './home.js';
import { showEditor } from './editor.js';
import { showPlay } from './play.js';
import { COURSES } from './courses.js';

let cleanup = () => {};
let storage;
try {
  storage = window.localStorage;
} catch {
  storage = null;
}
const store = new StageStore(storage);

function home(preferSaved) {
  cleanup();
  cleanup = () => {};
  showHome({
    store,
    start,
    preferSaved,
    restore: (draft) => start(draft.data, { id: draft.stageId, revision: draft.revision, draft }),
  });
}
function start(stage, { id = null, immediate = false, course = null, draft = null, revision = null } = {}) {
  const editor = new StageEditor(stage);
  const view = { x: 0, y: null, zoom: 1, tool: 'block', category: 'すべて', scroll: 0 };
  let dirty = Boolean(draft),
    draftTimer = null,
    saveError = false;
  const baseline = () => JSON.stringify(editor.stage);
  let lastDraft = draft ? baseline() : null;
  let lastSaved = draft ? null : baseline();

  function writeDraft() {
    clearTimeout(draftTimer);
    draftTimer = null;
    if (!dirty) return true;
    try {
      const data = baseline();
      if (lastDraft === data) store.checkDraft(draft);
      else draft = store.saveDraft(editor.stage, id, draft, revision);
      lastDraft = data;
      saveError = false;
      return true;
    } catch {
      if (!saveError) toast('下書きを残せません。保存するか、共有コードで控えを残してください');
      saveError = true;
      return false;
    }
  }
  function clearDraft() {
    clearTimeout(draftTimer);
    draftTimer = null;
    if (draft) safely(() => store.clearDraft(id, draft));
    draft = null;
    lastDraft = null;
  }
  function leave() {
    if (!dirty) return home(Boolean(id));
    const box = dialog(
      '一覧に戻る',
      `<p>「${escapeHTML(editor.stage.name)}」の変更をどうしますか？</p>
       <div class="leave-options">
         <button class="primary" data-save-leave>${icon('save')}保存して戻る</button>
         <button data-keep>${icon('pencil')}下書きで残す</button>
         <button data-cancel>キャンセル</button><button class="danger" data-ok>変更を破棄</button>
       </div>`,
    );
    box.querySelector('[data-cancel]').onclick = () => box.close();
    box.querySelector('[data-save-leave]').onclick = () => {
      box.close();
      const message = save();
      if (!message) return;
      home(true);
      toast(message);
    };
    box.querySelector('[data-keep]').onclick = () => {
      if (!writeDraft()) {
        box.querySelector('.feedback').textContent =
          '下書きを残せません。別の画面の下書きや空き容量を確認してください。';
        return;
      }
      box.close();
      home(true);
    };
    box.querySelector('[data-ok]').onclick = () => {
      box.close();
      clearDraft();
      dirty = false;
      home(Boolean(id));
    };
  }
  function save() {
    let row;
    try {
      row = store.saveRow(editor.stage, id, revision);
    } catch {
      toast('保存できません。空き容量を確認するか、共有コードで控えを残してください');
      return null;
    }
    const copied = id && id !== row.id;
    clearDraft();
    lastSaved = baseline();
    id = row.id;
    revision = row.updatedAt;
    dirty = false;
    return copied ? '元の作品が変わったため、別の作品として保存しました' : 'マイステージに保存しました';
  }
  function changed(inStroke = false) {
    dirty = inStroke || lastSaved !== baseline();
    if (!dirty) clearDraft();
    else draftTimer ??= setTimeout(writeDraft, 700);
    return dirty;
  }
  function edit() {
    const open = () => {
      immediate = false;
      cleanup();
      cleanup = setCleanup(showEditor({ editor, view, dirty, changed, save, leave, play }));
    };
    const previous = !draft && !dirty && safely(() => store.loadDraft());
    if (!previous) return open();
    confirmAction(
      '下書きがあります',
      `「${previous.data.name}」をマイステージに別の作品として保存してから、編集を始めますか？`,
      () => {
        try {
          store.checkDraft(previous);
          store.save(previous.data);
          store.clearDraft(previous.stageId, previous);
        } catch {
          toast('下書きを移せませんでした。下書きと空き容量を確認してください');
          return;
        }
        open();
        toast('前の下書きをマイステージに保存しました');
      },
      '保存して編集',
    );
  }
  function play(from = null) {
    if (!editor.stage.objects.some((o) => o.type === 'goal')) {
      if (immediate) {
        immediate = false;
        edit();
      }
      toast('ゴールを置いてからプレイしましょう');
      return;
    }
    writeDraft();
    cleanup();
    const next =
      immediate && !from && course !== null && course + 1 < COURSES.length
        ? () => start(COURSES[course + 1].stage, { immediate: true, course: course + 1 })
        : null;
    const preview = from ? { ...editor.stage, playerStart: from } : editor.stage;
    cleanup = setCleanup(
      showPlay({
        stage: preview,
        practice: Boolean(from),
        featured: immediate && course !== null ? COURSES : null,
        edit,
        leave,
        next,
        immediate,
      }),
    );
  }
  const beforeUnload = (e) => {
    if (dirty) {
      writeDraft();
      e.preventDefault();
      e.returnValue = '';
    }
  };
  const visibility = () => {
    if (document.hidden) writeDraft();
  };
  const setCleanup = (fn) => {
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('pagehide', writeDraft);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('pagehide', writeDraft);
      document.removeEventListener('visibilitychange', visibility);
      fn();
    };
  };
  // Register the recovery hooks only while this course is open.
  if (immediate) play();
  else edit();
}
home();
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#stage=') && document.querySelector('.home')) home();
});
