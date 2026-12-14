// 配置读取缓存：同 revision 连续 get 只做轻量本地探针；任何写入口/外部改写后不读陈旧。
import assert from 'node:assert/strict';
import test from 'node:test';
import { makeArea } from './_fake-storage.mjs';
import { createConfigStore, LOCAL_SECRETS, SESSION_SECRETS } from '../lib/config-storage.js';
import { memoryCredentialVault } from '../lib/credential-vault.js';
import { activeConfig } from '../lib/config.js';

const key = 'mock-secret-for-cache-test';
const slot = { engine: 'openai', baseUrl: 'https://mock.invalid/v1', model: 'fake', apiKey: key };

function instrument(area) {
  const counts = { get: 0, set: 0 };
  const calls = { getKeys: [], setKeys: [] };
  const get = area.get.bind(area);
  const set = area.set.bind(area);
  area.get = async (keys) => { counts.get += 1; calls.getKeys.push(keys); return get(keys); };
  area.set = async (change) => { counts.set += 1; calls.setKeys.push(Object.keys(change || {})); return set(change); };
  return { counts, calls };
}

function env() {
  const local = makeArea({ clone: true });
  const session = makeArea({ clone: true });
  const localLog = instrument(local);
  const sessionLog = instrument(session);
  const base = memoryCredentialVault();
  const vaultCounts = { read: 0, stage: 0 };
  const vault = {
    async read(revision) { vaultCounts.read += 1; return base.read(revision); },
    async stage(id, keys) { vaultCounts.stage += 1; return base.stage(id, keys); }
  };
  const store = createConfigStore({ local, session, vault });
  return { local, session, vault, store, localLog, sessionLog, vaultCounts };
}

function withChrome(local, session, fn) {
  const saved = globalThis.chrome;
  const listeners = [];
  globalThis.chrome = { storage: { local, session, onChanged: { addListener(listener) { listeners.push(listener); } } } };
  const chrome = { emit(changes, areaName) { listeners.forEach((listener) => listener(changes, areaName)); } };
  return Promise.resolve().then(() => fn(chrome)).finally(() => {
    if (saved === undefined) delete globalThis.chrome;
    else globalThis.chrome = saved;
  });
}

test('cache hit skips session/vault reads and migration work; only probes local config/secrets', async () => {
  const e = env();
  await e.store.save({ currentProvider: 'deepseek', providerConfig: { deepseek: slot }, targetLang: 'en' });
  const first = await e.store.get();
  assert.equal(first.targetLang, 'en');
  const mark = {
    localGet: e.localLog.counts.get,
    sessionGet: e.sessionLog.counts.get,
    sessionSet: e.sessionLog.counts.set,
    vaultRead: e.vaultCounts.read,
    vaultStage: e.vaultCounts.stage
  };
  const second = await e.store.get();
  assert.deepEqual(second, first);
  assert.equal(e.localLog.counts.get - mark.localGet, 1);
  assert.deepEqual(e.localLog.calls.getKeys.at(-1), ['config', LOCAL_SECRETS]);
  assert.equal(e.sessionLog.counts.get - mark.sessionGet, 0);
  assert.equal(e.sessionLog.counts.set - mark.sessionSet, 0);
  assert.equal(e.vaultCounts.read - mark.vaultRead, 0);
  assert.equal(e.vaultCounts.stage - mark.vaultStage, 0);
  // 返回的是副本：调用方改坏返回值不能污染缓存。
  second.targetLang = 'poisoned';
  second.providerConfig.deepseek.apiKey = 'poisoned';
  const third = await e.store.get();
  assert.equal(third.targetLang, 'en');
  assert.equal(activeConfig(third).apiKey, key);
  assert.equal(e.sessionLog.counts.get - mark.sessionGet, 0);
  assert.equal(e.vaultCounts.read - mark.vaultRead, 0);
});

test('save invalidates the cache in the writing store and in other store instances', async () => {
  const e = env();
  await e.store.save({ currentProvider: 'deepseek', providerConfig: { deepseek: slot } });
  const second = createConfigStore({ local: e.local, session: e.session, vault: e.vault });
  assert.equal((await e.store.get()).targetLang !== 'fr', true);
  assert.equal((await second.get()).targetLang !== 'fr', true);
  await e.store.save({ targetLang: 'fr' });
  assert.equal((await e.store.get()).targetLang, 'fr');
  assert.equal((await second.get()).targetLang, 'fr');
  await second.save({ uiTheme: 'dark' });
  assert.equal((await e.store.get()).uiTheme, 'dark');
  await e.store.get();
  await second.get();
  await e.store.save({ targetLang: 'ja' });
  assert.equal((await second.get()).targetLang, 'ja');
});

test('auth pause/resume through one store invalidates warmed caches of every instance', async () => {
  const e = env();
  const saved = await e.store.save({ currentProvider: 'deepseek', providerConfig: { deepseek: slot } });
  const second = createConfigStore({ local: e.local, session: e.session, vault: e.vault });
  assert.equal((await e.store.get()).authPaused, false);
  assert.equal((await second.get()).authPaused, false);
  assert.equal(await second.pause(saved.credentialRevision), true);
  assert.equal((await e.store.get()).authPaused, true);
  assert.equal((await second.get()).authPaused, true);
  await e.store.get();
  await second.get();
  assert.equal(await e.store.resume(saved.credentialRevision), true);
  assert.equal((await second.get()).authPaused, false);
  assert.equal((await e.store.get()).authPaused, false);
  assert.equal(await e.store.pause('not-this-revision'), false);
  assert.equal((await second.get()).authPaused, false);
});

test('raw local config rewrite with the same storage revision is not served stale', async () => {
  const e = env();
  await e.store.save({ currentProvider: 'deepseek', providerConfig: { deepseek: slot }, targetLang: 'en', glossary: [] });
  const warmed = await e.store.get();
  const disk = (await e.local.get('config')).config;
  assert.equal(disk._storageRevision, warmed._storageRevision);
  disk.targetLang = 'fr';
  disk.glossary = [{ source: 'Rimefox', target: '凛狐' }];
  await e.local.set({ config: disk });
  const after = await e.store.get();
  assert.equal(after.targetLang, 'fr');
  assert.deepEqual(after.glossary.map((one) => [one.source, one.target]), [['Rimefox', '凛狐']]);
  const mark = e.localLog.counts.get;
  const again = await e.store.get();
  assert.equal(again.targetLang, 'fr');
  assert.equal(e.localLog.counts.get - mark, 1);
});

test('raw old-version local secret map is picked up while cached and then scrubbed', async () => {
  const e = env();
  await e.store.save({ currentProvider: 'deepseek', providerConfig: { deepseek: { ...slot, keyStorage: 'local' } } });
  assert.equal(activeConfig(await e.store.get()).apiKey, key);
  await e.local.set({ [LOCAL_SECRETS]: { deepseek: { key: 'edited-on-old-version', version: 'old-version-edit' } } });
  const updated = await e.store.get();
  assert.equal(activeConfig(updated).apiKey, 'edited-on-old-version');
  assert.deepEqual((await e.local.get(LOCAL_SECRETS))[LOCAL_SECRETS], {});
  assert.ok(!JSON.stringify(await e.local.get(null)).includes('edited-on-old-version'));
  assert.equal(activeConfig(await e.store.get()).apiKey, 'edited-on-old-version');
});

test('restoreMigration invalidates cached reads in every store instance', async () => {
  const e = env();
  await e.local.set({
    config: {
      _v: 9,
      currentProvider: 'deepseek',
      providerConfig: { deepseek: { engine: 'openai', baseUrl: slot.baseUrl, model: 'fake', keyStorage: 'local' } },
      targetLang: 'fr'
    }
  });
  const migrated = await e.store.get();
  assert.equal(migrated.targetLang, 'fr');
  const second = createConfigStore({ local: e.local, session: e.session, vault: e.vault });
  await e.store.get();
  await second.get();
  await e.store.save({ targetLang: 'ja' });
  await second.get();
  assert.equal((await second.get()).targetLang, 'ja');
  const restored = await e.store.restoreMigration();
  assert.equal(restored.targetLang, 'fr');
  assert.equal((await second.get()).targetLang, 'fr');
  assert.equal((await e.store.get()).targetLang, 'fr');
});

test('a failed save leaves no stale cache and the next get resolves the pending journal', async () => {
  const e = env();
  await e.local.set({ config: { _v: 8, currentProvider: 'deepseek', providerConfig: { deepseek: slot } } });
  await e.store.get();
  assert.equal(activeConfig(await e.store.get()).apiKey, key);
  const original = e.local.set;
  e.local.set = async () => { throw new Error('simulated write failure'); };
  await assert.rejects(e.store.save({ keyMigration: 'session' }), /simulated write failure/);
  e.local.set = original;
  const recovered = await e.store.get();
  assert.equal(activeConfig(recovered).apiKey, key);
  assert.equal(activeConfig(recovered).keyStorage, 'local');
});

test('store instances with a different session area do not share cached session keys', async () => {
  const e = env();
  await e.store.save({ currentProvider: 'deepseek', providerConfig: { deepseek: slot } });
  assert.equal(activeConfig(await e.store.get()).apiKey, key);
  const restarted = createConfigStore({ local: e.local, session: makeArea({ clone: true }), vault: e.vault });
  assert.equal(activeConfig(await restarted.get()).apiKey, '');
  assert.equal(activeConfig(await e.store.get()).apiKey, key);
});

test('external raw session rewrite is observed through invalidate() and the storage.onChanged hook', async () => {
  const e = env();
  const saved = await e.store.save({ currentProvider: 'deepseek', providerConfig: { deepseek: slot } });
  assert.equal((await e.store.get()).authPaused, false);
  const secrets = (await e.session.get(SESSION_SECRETS))[SESSION_SECRETS];
  await e.session.set({ [SESSION_SECRETS]: { ...secrets, paused: { revision: saved.credentialRevision, reason: 'authentication' } } });
  e.store.invalidate();
  assert.equal((await e.store.get()).authPaused, true);

  const local = makeArea({ clone: true });
  const session = makeArea({ clone: true });
  const vault = memoryCredentialVault();
  await withChrome(local, session, async (chrome) => {
    const store = createConfigStore({ local, session, vault });
    const initial = await store.save({ currentProvider: 'deepseek', providerConfig: { deepseek: slot } });
    assert.equal((await store.get()).authPaused, false);
    const current = (await session.get(SESSION_SECRETS))[SESSION_SECRETS];
    const paused = { ...current, paused: { revision: initial.credentialRevision, reason: 'authentication' } };
    await session.set({ [SESSION_SECRETS]: paused });
    // 纯 Node 夹具不会自己派发 storage 事件；这里模拟浏览器在 session 写入后的事件。
    chrome.emit({ [SESSION_SECRETS]: { newValue: paused } }, 'session');
    assert.equal((await store.get()).authPaused, true);
  });
});
