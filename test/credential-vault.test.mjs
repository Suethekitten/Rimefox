// 凭据库只读优化：用可计数的假 IndexedDB 验证纯读只用 readonly、promote 才写、语义与内存实现一致。
import assert from 'node:assert/strict';
import test from 'node:test';
import { credentialVault, memoryCredentialVault } from '../lib/credential-vault.js';

const DB_NAME = 'rimefox-credentials';
const STORE_NAME = 'vault';

// 够用即可的 IndexedDB 桩：只实现 credential-vault.js 用到的 open / createObjectStore /
// transaction / objectStore.get / put，以及请求与事务事件；读写仍按微任务异步推进，
// 写事务在 abort 时回滚快照（模拟真实事务的原子性）。
function fakeIndexedDB() {
  const databases = new Map();
  const transactions = [];
  let failPut = null;
  let beforeTransaction = null;
  const openDatabase = (name) => ({
    createObjectStore(storeName) { databases.get(name).set(storeName, new Map()); },
    close() {},
    transaction(storeName, mode) {
      const data = databases.get(name)?.get(storeName);
      if (!data) throw new Error('fake indexedDB: missing object store ' + storeName);
      const snapshot = mode === 'readwrite' ? new Map(data) : null;
      const tx = {
        mode,
        store: storeName,
        gets: [],
        puts: [],
        aborted: false,
        objectStore(which) {
          if (which !== storeName) throw new Error('fake indexedDB: unknown store ' + which);
          return store;
        }
      };
      transactions.push(tx);
      let pending = 0;
      let finished = false;
      let aborted = false;
      const finish = () => {
        if (aborted || finished || pending !== 0) return;
        finished = true;
        if (tx.oncomplete) tx.oncomplete({ target: tx });
      };
      const abortWith = (err) => {
        if (aborted || finished) return;
        aborted = true;
        tx.aborted = true;
        tx.error = err;
        if (snapshot) { data.clear(); snapshot.forEach((value, key) => data.set(key, value)); }
        if (tx.onerror) tx.onerror({ target: tx });
        if (tx.onabort) tx.onabort({ target: tx });
      };
      const schedule = (run) => {
        if (aborted || finished) return;
        pending += 1;
        queueMicrotask(() => {
          if (aborted || finished) { pending = Math.max(0, pending - 1); return; }
          try {
            run();
          } catch (err) {
            pending = Math.max(0, pending - 1);
            abortWith(err);
            return;
          }
          pending -= 1;
          if (pending === 0) queueMicrotask(finish);
        });
      };
      const store = {
        get(key) {
          const request = {};
          tx.gets.push(key);
          schedule(() => {
            const value = data.get(key);
            request.result = value === undefined ? undefined : structuredClone(value);
            if (request.onsuccess) request.onsuccess({ target: request });
          });
          return request;
        },
        put(value, key) {
          const request = {};
          tx.puts.push(key);
          schedule(() => {
            if (failPut) { const err = failPut; failPut = null; throw err; }
            data.set(key, structuredClone(value));
            request.result = key;
            if (request.onsuccess) request.onsuccess({ target: request });
          });
          return request;
        }
      };
      if (beforeTransaction) beforeTransaction(tx);
      return tx;
    }
  });
  const fake = {
    transactions,
    open(name) {
      const request = {};
      queueMicrotask(() => {
        const fresh = !databases.has(name);
        if (fresh) databases.set(name, new Map());
        request.result = openDatabase(name);
        if (fresh && request.onupgradeneeded) request.onupgradeneeded({ target: request });
        if (request.onsuccess) request.onsuccess({ target: request });
      });
      return request;
    },
    raw() {
      const db = databases.get(DB_NAME);
      return db ? db.get(STORE_NAME) : undefined;
    },
    state() {
      const value = fake.raw()?.get('device');
      return value === undefined ? undefined : structuredClone(value);
    },
    failNextPut(error) { failPut = error; },
    beforeTransaction(fn) { beforeTransaction = fn; }
  };
  return fake;
}

async function withFake(fn) {
  const fake = fakeIndexedDB();
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'indexedDB');
  const saved = globalThis.indexedDB;
  globalThis.indexedDB = fake;
  try {
    return await fn(fake);
  } finally {
    if (had) globalThis.indexedDB = saved;
    else delete globalThis.indexedDB;
  }
}

test('no pending read uses only a readonly transaction and never writes', async () => {
  await withFake(async (fake) => {
    const vault = credentialVault({});
    assert.deepEqual(await vault.read('anything'), {});
    assert.equal(fake.transactions.length, 1);
    assert.equal(fake.transactions[0].mode, 'readonly');
    assert.deepEqual(fake.transactions[0].puts, []);
    assert.equal(fake.state(), undefined);

    await vault.stage('r1', { a: { key: 'one' } });
    assert.deepEqual(fake.state(), { active: {}, pending: { id: 'r1', keys: { a: { key: 'one' } } } });
    assert.deepEqual(await vault.read('r1'), { a: { key: 'one' } });
    const mark = fake.transactions.length;
    assert.deepEqual(await vault.read('r2'), { a: { key: 'one' } });
    assert.deepEqual(await vault.read('r1'), { a: { key: 'one' } });
    const reads = fake.transactions.slice(mark);
    assert.ok(reads.length >= 2);
    assert.ok(reads.every((tx) => tx.mode === 'readonly' && tx.puts.length === 0));
    assert.deepEqual(fake.state(), { active: { a: { key: 'one' } } });
  });
});

test('a matching revision promotes pending through a readwrite transaction and clears it', async () => {
  await withFake(async (fake) => {
    const vault = credentialVault({});
    await vault.stage('rev-2', { a: { key: 'two' } });
    assert.deepEqual(fake.state(), { active: {}, pending: { id: 'rev-2', keys: { a: { key: 'two' } } } });
    const result = await vault.read('rev-2');
    assert.deepEqual(result, { a: { key: 'two' } });
    assert.deepEqual(fake.state(), { active: { a: { key: 'two' } } });
    assert.deepEqual(fake.transactions.map((tx) => tx.mode), ['readwrite', 'readonly', 'readwrite']);
    assert.deepEqual(fake.transactions.at(-1).puts, ['device']);
  });
});

test('an old-revision read keeps active and abandons the stale pending candidate', async () => {
  await withFake(async (fake) => {
    const vault = credentialVault({});
    await vault.stage('old', { a: { key: 'old-key' } });
    assert.deepEqual(await vault.read('old'), { a: { key: 'old-key' } });
    await vault.stage('new', { a: { key: 'new-key' } });
    assert.deepEqual(await vault.read('old'), { a: { key: 'old-key' } });
    assert.deepEqual(fake.state(), { active: { a: { key: 'old-key' } } });
    // 被旧 revision 读取放弃的候选不能在之后再被 promote（与原实现一致）。
    assert.deepEqual(await vault.read('new'), { a: { key: 'old-key' } });
    assert.equal(fake.transactions.at(-1).mode, 'readonly');
  });
});

test('the readwrite settle step rechecks pending and keeps the latest active on mismatch', async () => {
  await withFake(async (fake) => {
    const vault = credentialVault({});
    await vault.stage('wanted', { a: { key: 'candidate' } });
    let changed = false;
    fake.beforeTransaction((tx) => {
      if (!changed && tx.mode === 'readwrite') {
        changed = true;
        // 模拟 readonly 检查之后、本次写事务开始前，另一路把 pending 换成了别的候选。
        fake.raw().set('device', structuredClone({
          active: { a: { key: 'other-active' } },
          pending: { id: 'other', keys: { a: { key: 'other-candidate' } } }
        }));
      }
    });
    const value = await vault.read('wanted');
    assert.equal(changed, true);
    assert.deepEqual(value, { a: { key: 'other-active' } });
    assert.deepEqual(fake.state(), { active: { a: { key: 'other-active' } } });
  });
});

test('the readwrite settle step does not put when another read already consumed pending', async () => {
  await withFake(async (fake) => {
    const vault = credentialVault({});
    await vault.stage('wanted', { a: { key: 'candidate' } });
    let changed = false;
    fake.beforeTransaction((tx) => {
      if (!changed && tx.mode === 'readwrite') {
        changed = true;
        fake.raw().set('device', structuredClone({ active: { a: { key: 'winner' } } }));
      }
    });
    const value = await vault.read('wanted');
    assert.equal(changed, true);
    assert.deepEqual(value, { a: { key: 'winner' } });
    const last = fake.transactions.at(-1);
    assert.equal(last.mode, 'readwrite');
    assert.deepEqual(last.puts, []);
  });
});

test('stage failure rejects and rolls the pending record back', async () => {
  await withFake(async (fake) => {
    const vault = credentialVault({});
    await vault.stage('r1', { a: { key: 'one' } });
    await vault.read('r1');
    const before = fake.state();
    fake.failNextPut(new Error('quota exceeded'));
    await assert.rejects(vault.stage('r2', { a: { key: 'two' } }), /quota exceeded/);
    assert.deepEqual(fake.state(), before);
    assert.deepEqual(await vault.read('r2'), { a: { key: 'one' } });
    assert.equal(fake.transactions.at(-1).mode, 'readonly');
  });
});

test('IndexedDB vault matches memoryCredentialVault across stage/promote/abandon sequences', async () => {
  const memory = memoryCredentialVault();
  await withFake(async () => {
    const idb = credentialVault({});
    const script = [
      ['read', 'a'],
      ['stage', 'a', { p: { key: 'a1' } }],
      ['read', 'b'],
      ['read', 'a'],
      ['stage', 'a', { p: { key: 'a2' } }],
      ['read', 'a'],
      ['stage', 'b', { p: { key: 'b1' } }],
      ['stage', 'c', { p: { key: 'c1' } }],
      ['read', 'c'],
      ['read', 'anything']
    ];
    for (const [op, id, keys] of script) {
      if (op === 'stage') {
        await memory.stage(id, keys);
        await idb.stage(id, keys);
      } else {
        const expected = await memory.read(id);
        const actual = await idb.read(id);
        assert.deepEqual(actual, expected, 'differs at read ' + id);
      }
    }
    assert.deepEqual(await idb.read('c'), { p: { key: 'c1' } });
  });
});

test('memoryCredentialVault still clones values and keeps its test interface', async () => {
  const vault = memoryCredentialVault();
  const keys = { p: { key: 'one' } };
  await vault.stage('a', keys);
  keys.p.key = 'mutated-after-stage';
  assert.deepEqual(await vault.read('b'), {});
  assert.deepEqual(await vault.read('a'), {});
  await vault.stage('c', { p: { key: 'two' } });
  const promoted = await vault.read('c');
  assert.deepEqual(promoted, { p: { key: 'two' } });
  promoted.p.key = 'mutated-after-read';
  assert.deepEqual(await vault.read('c'), { p: { key: 'two' } });
});
