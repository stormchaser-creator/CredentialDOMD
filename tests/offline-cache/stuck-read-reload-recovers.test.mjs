import { copyInvoiceHandoff } from "../helpers/copy-invoice-handoff.mjs";
// A record saved to the device copy survives a single wedged read on the
// records file (storageScope.js's late-transaction listener now retries once
// on the fresh connection offlineStore.js's stuck() leaves behind, instead of
// reporting the instant the stuck transaction fails -- see
// stuck-read-recovers.test.mjs for the mechanism in isolation). This test
// saves over a real storage.js/storageScope.js/offlineStore.js module graph
// and reloads (a fresh module graph, same device) to confirm the record
// saved before the wedge is still readable afterward.
// Synthetic data only: no real names, numbers or records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMemoryIndexedDB, QuotaLocalStorage } from '../helpers/memory-indexeddb.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ls = new QuotaLocalStorage(5 * 1024 * 1024);
globalThis.localStorage = ls;
globalThis.window = globalThis.window || {};
const idb = createMemoryIndexedDB();
globalThis.indexedDB = idb;

const cacheDir = resolve(root, `node_modules/.cache/credentialdomd-stuck-read-reload-${process.pid}`);
const srcUrl = rel => JSON.stringify(pathToFileURL(resolve(root, 'src/utils', rel)).href);
let launches = 0;
// One launch of the app: its own storage.js, storageScope.js and
// offlineStore.js, over the same device (idb, localStorage).
async function launch() {
  const dir = join(cacheDir, `launch${launches += 1}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'storageScope.js'), readFileSync(resolve(root, 'src/utils/storageScope.js'), 'utf8')
    .replace('from "../constants/defaults.js"', `from ${srcUrl('../constants/defaults.js')}`)
    .replace('from "./supportTextDrafts.js"', `from ${srcUrl('./supportTextDrafts.js')}`)
    .replace('from "./pausedApplicationRecords.js"', `from ${srcUrl('./pausedApplicationRecords.js')}`)
    .replace('from "./heldChanges.js"', `from ${srcUrl('./heldChanges.js')}`)
    .replace('from "./loadRebase.js"', `from ${srcUrl('./loadRebase.js')}`));
  writeFileSync(join(dir, 'offlineStore.js'), readFileSync(resolve(root, 'src/utils/offlineStore.js'), 'utf8'));
  const scopeUrl = JSON.stringify(pathToFileURL(join(dir, 'storageScope.js')).href);
  writeFileSync(join(dir, 'storage.mjs'), readFileSync(resolve(root, 'src/utils/storage.js'), 'utf8')
    .replace('import.meta.env.VITE_GEMINI_API_KEY || ""', '""')
    .replace('from "../constants/defaults"', `from ${srcUrl('../constants/defaults.js')}`)
    .replace('from "./storageScope"', `from ${scopeUrl}`)
    .replace('from "../lib/supabase"', `from ${srcUrl('../lib/supabase.js')}`));
  copyInvoiceHandoff(dir);
  const scope = await import(pathToFileURL(join(dir, 'storageScope.js')).href);
  const store = await import(pathToFileURL(join(dir, 'offlineStore.js')).href);
  const storage = await import(pathToFileURL(join(dir, 'storage.mjs')).href);
  store.setOfflineStoreFactory(idb);
  return { scope, store, storage };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DATA = 'credentialdomd-data';
const license = (id) => ({ id, state: 'TX', number: `SYN-${id}`, type: 'Medical' });
const file = (licenses) => ({ settings: { name: 'Synthetic Member' }, licenses });
const ids = (list) => (list || []).map((x) => x.id).sort();

// A launch that opens the account on this device's copy, as AppContext's
// loadLocalData does, and leaves it on screen.
async function openOn(app, U) {
  app.scope.setActiveUserId(U);
  app.scope.adoptLocalFence(U);
  const receipt = {};
  const d = await app.storage.loadData(U, receipt);
  app.scope.markOfflineCopyRead(U, receipt);
  app.storage.adoptOfflineCopyRead(U, receipt);
  return d;
}

test('a save survives a single wedged read that recovers by itself, and the next launch reads it back (AC-1)', async () => {
  const U = 'user_syntheticStuckReload';
  const page = await launch();
  page.scope.setActiveUserId(U);
  page.scope.adoptLocalFence(U);
  assert.equal(await page.storage.saveData(file([license('lic-1')]), U), true, 'precondition: the record is stored');

  const reports = [];
  page.scope.resetStorageFullReport();
  page.scope.setStorageFullReporter((message, extra, kind = 'error') => reports.push({ message, extra, kind }));
  page.store.setOfflineTransactionTimeout(30);
  page.store.setOfflineTransactionBound(100);

  // One readonly transaction on the file wedges well past the bound, as in
  // stuck-read-recovers.test.mjs. The wedge itself is a direct offlineRead;
  // the save before it and the load after the reload go through the real
  // storage.js path.
  const key = `${DATA}:${U}`;
  idb.hangKeys = new Set([key]);
  await assert.rejects(() => page.store.offlineRead(key, { tag: 'synthetic' }), { name: 'OfflineStoreBusy' });
  idb.hangKeys = null;
  await sleep(200);
  assert.equal(reports.length, 0, 'the single wedged transaction recovered by itself: nothing should be reported');

  // Reload: a fresh module graph (as a real page reload resets JS state),
  // the same device (idb, localStorage) underneath.
  const next = await launch();
  const d = await openOn(next, U);
  assert.deepEqual(ids(d.licenses), ['lic-1'], 'the record saved before the wedge is read back after reload');
});
