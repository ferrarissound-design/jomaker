import { StageEditor, StageStore } from './stage.js';
import { confirmAction, safely, toast } from './ui.js';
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
    restore: (draft) => start(draft.data, draft.stageId, false, null, true),
  });
}
function start(stage, id = null, immediate = false, course = null, recovered = false) {
  const editor = new StageEditor(stage);
  const view = { x: 0, y: null, zoom: 1, tool: 'block', category: 'すべて', scroll: 0 };
  let dirty = recovered,
    ownsDraft = recovered,
    draftTimer = null,
    saveError = false;
  const baseline = () => JSON.stringify(editor.stage);
  let lastDraft = recovered ? baseline() : null;
  let lastSaved = recovered ? null : baseline();
  function writeDraft() {
    clearTimeout(draftTimer);
    draftTimer = null;
    if (!dirty || lastDraft === baseline()) return;
    try {
      store.saveDraft(editor.stage, id);
      ownsDraft = true;
      lastDraft = baseline();
      saveError = false;
    } catch {
      if (!saveError) toast('下書きを保存できません。共有コードで控えを残してください');
      saveError = true;
    }
  }
  function clearDraft() {
    clearTimeout(draftTimer);
    draftTimer = null;
    if (ownsDraft) safely(() => store.clearDraft(id));
    ownsDraft = false;
    lastDraft = null;
  }
  function leave() {
    if (dirty)
      confirmAction(
        '一覧に戻る',
        '未保存の変更があります。保存せずに戻りますか？',
        () => {
          clearDraft();
          dirty = false;
          home(Boolean(id));
        },
        '変更を破棄',
      );
    else home(Boolean(id));
  }
  function save() {
    const nextId = safely(() => store.save(editor.stage, id));
    if (!nextId) return false;
    clearDraft();
    lastSaved = baseline();
    id = nextId;
    dirty = false;
    return true;
  }
  function changed(inStroke = false) {
    dirty = inStroke || lastSaved !== baseline();
    if (!dirty) clearDraft();
    else draftTimer ??= setTimeout(writeDraft, 700);
    return dirty;
  }
  function edit() {
    const open = () => {
      cleanup();
      cleanup = setCleanup(showEditor({ editor, view, dirty, changed, save, leave, play }));
    };
    if (!ownsDraft && safely(() => store.loadDraft())) {
      confirmAction(
        '下書きがあります',
        '新しく編集すると、以前の下書きが置き換わります。残したい場合は一覧から復元して保存してください。',
        open,
        '編集する',
      );
    } else open();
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
        ? () => start(COURSES[course + 1].stage, null, true, course + 1)
        : null;
    const preview = from ? { ...editor.stage, playerStart: from } : editor.stage;
    cleanup = setCleanup(
      showPlay({
        stage: preview,
        practice: Boolean(from),
        edit: () => {
          immediate = false;
          edit();
        },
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
