// An iPhone Safari: a single readonly transaction on the records file made no
// progress for the three-minute bound (offlineStore.js TRANSACTION_BOUND_MS)
// and was declared OfflineStoreStuck, with idbError "TransactionTimeout" --
// exactly what the device reported. offlineStore.js drops that connection
// and the very next transaction opens a fresh one, which works fine: only
// the one transaction was ever wedged, the store itself was never broken.
// storageScope.js's late-read listener reports "Offline copy not saved:
// storage_unavailable" (reason "indexeddb_unread,indexeddb_stuck") the
// instant the stuck transaction fails, with no attempt at a read on the
// connection it leaves behind, so a single wedged transaction is reported
// exactly like a genuinely broken store instead of recovering by itself.
// Synthetic data only: no real names, numbers or records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryIndexedDB, QuotaLocalStorage } from '../helpers/memory-indexeddb.mjs';

globalThis.localStorage = new QuotaLocalStorage(5 * 1024 * 1024);
globalThis.window = globalThis.window || {};

const offlineStore = await import('../../src/utils/offlineStore.js');
const scope = await import('../../src/utils/storageScope.js');

const KEY = 'credentialdomd-data:user_syntheticStuckRecovers';
const TEXT = 'synthetic offline file text';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('a single wedged read on the records file recovers by itself once the connection it leaves behind works, so the error stops (AC-1)', async () => {
  const idb = createMemoryIndexedDB();
  globalThis.indexedDB = idb;
  offlineStore.setOfflineStoreFactory(idb);
  offlineStore.setOfflineTransactionTimeout(30);
  offlineStore.setOfflineTransactionBound(100);
  scope.resetStorageFullReport();
  const reports = [];
  scope.setStorageFullReporter((message, extra, kind = 'error') => reports.push({ message, extra, kind }));

  assert.equal(await offlineStore.offlineWrite(KEY, TEXT), true, 'precondition: the record is stored');

  // One readonly transaction on the file wedges: it never answers, but the
  // store otherwise keeps working (WebKit runs read-only transactions side
  // by side). The caller is told "not yet" well before the three-minute bound.
  idb.hangKeys = new Set([KEY]);
  await assert.rejects(() => offlineStore.offlineRead(KEY, { tag: 'synthetic' }), { name: 'OfflineStoreBusy' });

  // The device was never really broken: once the wedge is cleared, a read
  // of the very same key lands fine on whatever connection follows.
  idb.hangKeys = null;

  // Past the three-minute bound, the wedged transaction is declared stuck
  // and the late listener runs.
  await sleep(200);

  assert.equal(offlineStore.offlineStoreState().lastError, 'TransactionTimeout', 'precondition: declared stuck, as the device reported (idbError TransactionTimeout)');
  assert.equal(await offlineStore.offlineRead(KEY, { tag: 'post-recovery' }), TEXT, 'precondition: the device is not actually broken, a plain read lands right after');
  assert.equal(reports.length, 0, 'the single wedged transaction recovered by itself: nothing should be reported');

  offlineStore.setOfflineTransactionTimeout(undefined);
  offlineStore.setOfflineTransactionBound(undefined);
});

test('a store that stays wedged is reported after its one retry, and the retry is not started again every bound period', async () => {
  const idb = createMemoryIndexedDB();
  globalThis.indexedDB = idb;
  offlineStore.setOfflineStoreFactory(idb);
  offlineStore.setOfflineTransactionTimeout(30);
  offlineStore.setOfflineTransactionBound(100);
  scope.resetStorageFullReport();
  const reports = [];
  scope.setStorageFullReporter((message, extra, kind = 'error') => reports.push({ message, extra, kind }));
  const key = 'credentialdomd-data:user_syntheticStaysWedged';

  assert.equal(await offlineStore.offlineWrite(key, TEXT), true, 'precondition: the record is stored');
  idb.hangKeys = new Set([key]);
  await assert.rejects(() => offlineStore.offlineRead(key, { tag: 'synthetic' }), { name: 'OfflineStoreBusy' });

  // First read stuck at 100 ms, its retry stuck 100 ms later: reported then.
  await sleep(350);
  assert.equal(reports.length, 1, 'a store still wedged after the retry is reported');
  assert.match(JSON.stringify(reports[0]), /indexeddb_stuck/);
  // Several bound periods on, no further retry is running on the key.
  await sleep(400);
  assert.equal(offlineStore.offlineRunning(key), false, 'the retry is one-shot: no new read was started on the wedged key');

  idb.hangKeys = null;
  offlineStore.setOfflineTransactionTimeout(undefined);
  offlineStore.setOfflineTransactionBound(undefined);
});

test('a retry that is only slow (past the wait, inside the bound) is not reported', async () => {
  const idb = createMemoryIndexedDB();
  globalThis.indexedDB = idb;
  offlineStore.setOfflineStoreFactory(idb);
  offlineStore.setOfflineTransactionTimeout(30);
  offlineStore.setOfflineTransactionBound(100);
  scope.resetStorageFullReport();
  const reports = [];
  scope.setStorageFullReporter((message, extra, kind = 'error') => reports.push({ message, extra, kind }));
  const key = 'credentialdomd-data:user_syntheticSlowRetry';

  assert.equal(await offlineStore.offlineWrite(key, TEXT), true, 'precondition: the record is stored');
  idb.hangKeys = new Set([key]);
  await assert.rejects(() => offlineStore.offlineRead(key, { tag: 'synthetic' }), { name: 'OfflineStoreBusy' });
  // The wedge clears, but the device is slow: the retry answers after 60 ms,
  // past the 30 ms wait (OfflineStoreBusy) and well inside the 100 ms bound.
  idb.hangKeys = null;
  idb.slowLargeValues = { minChars: 1, ms: 60 };

  await sleep(400);
  assert.equal(reports.length, 0, 'a slow device is not a broken one: the slow retry landed late and nothing is reported');

  idb.slowLargeValues = null;
  offlineStore.setOfflineTransactionTimeout(undefined);
  offlineStore.setOfflineTransactionBound(undefined);
});
