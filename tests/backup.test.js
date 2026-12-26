import test from 'node:test';
import assert from 'node:assert/strict';
import { exportLibrary, missingStages, readBackup, MAX_FILE_BYTES } from '../src/backup.js';
import { createStage, StageStore } from '../src/stage.js';

function library() {
  const data = new Map();
  const storage = {
    writes: 0,
    quota: Infinity,
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      this.writes++;
      if (value.length > this.quota) throw new Error('quota');
      data.set(key, value);
    },
    removeItem: (key) => data.delete(key),
  };
  return { storage, store: new StageStore(storage), other: new StageStore(storage) };
}
const course = (name) => ({ ...createStage(), name });

test('a backup transfers saved courses and a draft as new stages, preserving the destination draft', () => {
  const source = library().store;
  const level = course('海の洞窟 🌊');
  level.background = 'crystalCave';
  level.objects.push({ type: 'cannon', x: 4, y: 11, props: { direction: 'left', interval: 2 } });
  const id = source.save(level);
  const draft = source.saveDraft({ ...level, name: '作りかけ' }, id);
  const file = exportLibrary(source.list(), draft);
  const stages = readBackup(file);
  assert.deepEqual(stages, [level, draft.data]);
  assert.equal(file.includes(id), false, 'local identifiers stay on the source device');

  const { store, storage } = library();
  const existing = store.saveRow(course('保存済み'));
  const localDraft = store.saveDraft(course('地元の下書き'));
  const restore = () => store.append(missingStages(readBackup(file), store.list()));
  const before = storage.writes;
  restore();
  restore();
  assert.equal(storage.writes, before + 1, 're-importing the same backup is a no-op');
  const rows = store.list();
  assert.deepEqual(
    rows.map((r) => r.data),
    [level, draft.data, existing.data],
  );
  assert.deepEqual(rows[2], existing);
  assert.equal(new Set(rows.map((r) => r.id)).size, 3);
  assert.deepEqual(store.loadDraft(), localDraft);
});

test('deduplication ignores field order but respects names, backgrounds, settings and part order', () => {
  const a = course('ワープ');
  a.objects = [
    { type: 'warp', x: 3, y: 9 },
    { type: 'warp', x: 9, y: 7 },
  ];
  const same = Object.fromEntries(Object.entries(a).reverse());
  same.objects = a.objects.map(({ type, x, y }) => ({ y, type, x }));
  const different = [
    { ...a, name: 'コピー' },
    { ...a, background: 'classic' },
    { ...a, objects: [...a.objects].reverse() },
    { ...a, objects: [{ ...a.objects[0], props: { target: '9,7' } }, a.objects[1]] },
  ];
  assert.deepEqual(missingStages([a, same, ...different, ...different], [{ data: same }]), different);
  assert.deepEqual(missingStages([a, same], []), [a]);
});

test('invalid, oversized or partly corrupt files are rejected as a whole', () => {
  const good = createStage();
  const file = exportLibrary([{ data: good }]);
  const payload = JSON.parse(file);
  for (const text of [
    'broken',
    'null',
    '[]',
    '{}',
    ' '.repeat(MAX_FILE_BYTES) + file,
    JSON.stringify({ ...payload, format: 'other' }),
    JSON.stringify({ ...payload, stages: [] }),
    JSON.stringify({ ...payload, stages: [good, { ...good, width: 301 }] }),
    JSON.stringify({ ...payload, stages: [good, { ...good, objects: [{ type: 'start', x: 3, y: 6 }] }] }),
  ])
    assert.throws(() => readBackup(text), /バックアップ/);
  assert.throws(() => exportLibrary([{ data: good }], { data: { ...good, height: 0 } }));
});

test('batch restore validates every stage before attempting one write, even when out of space', () => {
  const { store, storage } = library();
  store.save(course('原作'));
  const before = storage.getItem(store.key);
  const good = course('追加分');
  assert.throws(() => store.append([good, { ...good, playerStart: { x: -1, y: 0 } }]));
  assert.equal(storage.writes, 1);
  storage.quota = before.length * 2 + 50; // Enough for a single addition, not the full batch.
  assert.throws(() => store.append([good, course('続き')]), /quota/);
  assert.equal(storage.writes, 2);
  assert.equal(storage.getItem(store.key), before);
});

test('invalid rows are hidden but survive editing, importing, and deleting a readable neighbor', () => {
  const { store, storage } = library();
  const good = store.saveRow(createStage());
  const bad = [null, { id: 'broken', data: { version: 9 } }, { id: 4, data: createStage() }];
  storage.setItem(store.key, JSON.stringify([...bad, good]));
  assert.deepEqual(store.list(), [good]);
  assert.equal(store.unreadable, bad.length);
  const updated = store.saveRow(course('更新'), good.id, good.updatedAt);
  store.append([course('追加')]);
  store.remove(updated.id, updated.updatedAt);
  const [added] = store.list();
  assert.equal(added.name, '追加');
  assert.deepEqual(JSON.parse(storage.getItem(store.key)), [added, ...bad]);
});

test('an unreadable library cannot be replaced by an import, save or deletion', () => {
  const { store, storage } = library();
  for (const text of ['[broken', '{}']) {
    storage.setItem(store.key, text);
    assert.throws(() => store.append([createStage()]));
    assert.throws(() => store.save(createStage()));
    assert.throws(() => store.remove('stale'));
    assert.equal(storage.getItem(store.key), text);
  }
});

test('an older editor cannot delete or overwrite a newer revision, even within the same millisecond', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T00:00:00Z') });
  const { store, other } = library();
  const old = store.saveRow(course('開始'));
  const fresh = other.saveRow(course('別のタブ'), old.id, old.updatedAt);
  assert.equal(fresh.id, old.id);
  assert.equal(fresh.createdAt, old.createdAt);
  assert.notEqual(fresh.updatedAt, old.updatedAt);
  assert.throws(() => store.remove(old.id, old.updatedAt), /更新/);
  const copy = store.saveRow(course('このタブ'), old.id, old.updatedAt);
  assert.notEqual(copy.id, old.id);
  assert.deepEqual(other.list(), [copy, fresh]);
  other.remove(fresh.id, fresh.updatedAt);
  const recovered = store.saveRow(course('削除後の保存'), fresh.id, fresh.updatedAt);
  assert.notEqual(recovered.id, old.id);
  assert.deepEqual(other.list(), [recovered, copy]);
});

test('a changed, new or removed draft cannot be overwritten or discarded by a stale tab', () => {
  const { store, other } = library();
  const row = store.saveRow(createStage());
  const draft = store.saveDraft(course('作業中'), row.id, null, row.updatedAt);
  assert.equal(other.loadDraft().revision, row.updatedAt);
  assert.throws(() => other.saveDraft(course('別画面'), null, null), /下書き/);
  const newer = other.saveDraft(course('他の変更'), row.id, draft, row.updatedAt);
  assert.throws(() => store.checkDraft(draft), /下書き/);
  assert.throws(() => store.saveDraft(course('古い画面'), row.id, draft), /下書き/);
  assert.throws(() => store.clearDraft(row.id, draft), /下書き/);
  assert.deepEqual(store.loadDraft(), newer);
  assert.ok(other.clearDraft(row.id, newer));
  assert.throws(() => store.saveDraft(course('破棄後'), row.id, newer), /下書き/);
  assert.equal(other.loadDraft(), null);
});
