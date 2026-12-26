// Keep the existing localStorage format. IndexedDB serializes writers and
// records only the order and revisions of the rows, never a second library.
function revision(store) {
  return JSON.stringify(store.readRows().map((row) => [row?.id, row?.updatedAt]));
}

function openLock(key) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(key + '.lock', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('lock');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
}

const pending = Symbol('pending');
export class LibraryConflict extends Error {}

function attempt(db, store, write) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lock', 'readwrite');
    const locks = tx.objectStore('lock');
    const read = locks.get('last');
    let result;
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(result);
    read.onsuccess = () => {
      try {
        // A renderer may still have a stale localStorage cache after another
        // tab releases its lock. Wait for its update before reading for edit.
        // A fresh document can also see a library cleared by the user.
        const last = read.result;
        if (last && last.time >= performance.timeOrigin && last.revision !== revision(store)) {
          result = pending;
          return;
        }
        result = write();
        locks.put({ time: performance.timeOrigin + performance.now(), revision: revision(store) }, 'last');
      } catch (error) {
        reject(error);
      }
    };
  });
}

export async function withLibraryLock(store, write) {
  // A Web Lock alone does not guarantee that another renderer has received
  // the last localStorage update. Never acknowledge an uncoordinated write.
  if (!globalThis.indexedDB) throw new Error('ブラウザーの保存設定を確認してください');
  const db = await openLock(store.key);
  try {
    const deadline = performance.now() + 3000;
    while (true) {
      const result = await attempt(db, store, write);
      if (result !== pending) return result;
      if (performance.now() >= deadline) {
        throw new LibraryConflict(
          '別の画面で更新されました。共有コードで控えを残してから再読み込みしてください',
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  } finally {
    db.close();
  }
}
