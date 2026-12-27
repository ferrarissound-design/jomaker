import { LibraryConflict, withLibraryLock } from './library-lock.js';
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
  let saving = false;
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
    if (saving) return;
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
    box.querySelector('[data-save-leave]').onclick = async () => {
      box.close();
      const message = await save();
      if (!message) return;
      if (!dirty) home(true);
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
  async function save() {
    if (saving) return null;
    saving = true;
    let row;
    try {
      // Don't mark edits made while waiting for another tab as saved.
      const snapshot = structuredClone(editor.stage);
      row = await withLibraryLock(store, () => store.saveRow(snapshot, id, revision));
    } catch (error) {
      toast(
        error instanceof LibraryConflict
          ? error.message
          : '保存できません。保存設定と空き容量を確認し、共有コードで控えを残してください',
      );
      return null;
    } finally {
      saving = false;
    }
    const copied = id && id !== row.id;
    clearDraft();
    lastSaved = JSON.stringify(row.data);
    id = row.id;
    revision = row.updatedAt;
    changed();
    if (dirty) return '保存中に加えた変更があります。もう一度保存してください';
    return copied ? '元の作品が変わったため、別の作品として保存しました' : 'マイステージに保存しました';
  }
  function changed(inStroke = false) {
    dirty = inStroke || lastSaved !== baseline();
    if (!dirty) clearDraft();
    else draftTimer ??= setTimeout(writeDraft, 700);
    return dirty;
  }
  function edit(report = null, review = false) {
    const open = () => {
      immediate = false;
      cleanup();
      cleanup = setCleanup(showEditor({ editor, view, dirty, changed, save, leave, play, report, review }));
    };
    const previous = !draft && !dirty && safely(() => store.loadDraft());
    if (!previous) return open();
    confirmAction(
      '下書きがあります',
      `「${previous.data.name}」をマイステージに別の作品として保存してから、編集を始めますか？`,
      async () => {
        try {
          await withLibraryLock(store, () => {
            store.checkDraft(previous);
            store.save(previous.data);
            store.clearDraft(previous.stageId, previous);
          });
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
    if (saving) return;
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
        // Keep the last test in this editor session only. The practice start
        // must never replace the actual start in a save or a shared course.
        edit: (snapshot, review) => edit({ ...snapshot, from, stage: structuredClone(editor.stage) }, review),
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
