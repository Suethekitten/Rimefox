// Extension-origin IndexedDB is not exposed through content-script chrome.storage.
// Only device credentials enter this database; session credentials stay in storage.session.
const DB = 'rimefox-credentials';
const TABLE = 'vault';
const memory = new WeakMap();
const clone = (v) => structuredClone(v);

export function memoryCredentialVault() {
  let state = { active: {} };
  return {
    async read(revision) {
      if (state.pending) state = { active: state.pending.id === revision ? state.pending.keys : state.active };
      return clone(state.active);
    },
    async stage(id, keys) { state = { active: state.active, pending: { id, keys: clone(keys) } }; }
  };
}

export function credentialVault(owner) {
  // Node fixtures explicitly have no browser IndexedDB. Never fall back to chrome.storage.
  if (typeof indexedDB === 'undefined' && typeof process !== 'undefined' && process.versions?.node) {
    if (!memory.has(owner)) memory.set(owner, memoryCredentialVault());
    return memory.get(owner);
  }
  let opening;
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('无法打开安全凭据存储，原设置已保留')); return; }
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(TABLE);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('凭据存储被其他窗口占用，请重试'));
      req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; resolve(req.result); };
    }).catch((err) => { opening = null; throw err; });
    return opening;
  }
  async function update(change) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TABLE, 'readwrite');
      const table = tx.objectStore(TABLE);
      const req = table.get('device');
      let result;
      req.onsuccess = () => {
        try { const next = change(req.result || { active: {} }); result = next.active; table.put(next, 'device'); }
        catch (err) { tx.abort(); reject(err); }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('凭据写入失败，原设置已保留'));
    });
  }
  // 只读快路径：没有待提交的候选时，只用 readonly 事务读一次，绝不写库。
  async function inspect(db) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TABLE, 'readonly');
      let value;
      tx.oncomplete = () => resolve(value || { active: {} });
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('凭据写入失败，原设置已保留'));
      const req = tx.objectStore(TABLE).get('device');
      req.onsuccess = () => { value = req.result; };
    });
  }
  // 读取时发现 pending（无论匹配 revision 要 promote，还是旧 revision 要放弃）才进入写事务，
  // 并在事务内重新读取：期间 pending 被别的读取消费掉就不必再写。
  async function settle(db, revision) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TABLE, 'readwrite');
      const table = tx.objectStore(TABLE);
      const req = table.get('device');
      let result;
      req.onsuccess = () => {
        try {
          const current = req.result || { active: {} };
          if (!current.pending) { result = current.active; return; }
          result = current.pending.id === revision ? current.pending.keys : current.active;
          table.put({ active: result }, 'device');
        } catch (err) { tx.abort(); reject(err); }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('凭据写入失败，原设置已保留'));
    });
  }
  return {
    async read(revision) {
      const db = await open();
      const state = await inspect(db);
      if (!state.pending) return state.active || {};
      return settle(db, revision);
    },
    stage: (id, keys) => update((s) => ({ active: s.active, pending: { id, keys } }))
  };
}
