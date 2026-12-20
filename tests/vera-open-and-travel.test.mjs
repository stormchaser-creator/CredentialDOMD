// Vera opens on a new chat, and her snapshot carries Travel & IDs (an EIN
// saved as a Business record) without government ID numbers. Synthetic data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = async (entry, stubs = {}) => {
  const out = await build({
    entryPoints: [`${root}${entry}`], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent',
    define: { 'import.meta.env': '{}' }, jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'],
    plugins: [{ name: 'stubs', setup(b) {
      for (const [filter, contents] of Object.entries(stubs)) {
        b.onResolve({ filter: new RegExp(filter) }, () => ({ path: filter, namespace: 'stub' }));
        b.onLoad({ filter: new RegExp(`^${filter.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}$`), namespace: 'stub' }, () => ({ contents, loader: 'js' }));
      }
    } }],
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, mod, mod.exports);
  return mod.exports;
};
const AI_STUB = 'export const geminiCall=()=>{};export const proxyErrorMessage=()=>null;export const anthropicAvailable=()=>false;export const anthropicClientFor=async()=>null;export const anthropicErrorMessage=()=>null;export const anthropicSdk=()=>null;export const AI_MESSAGES={};';
import { veraArrival, markVeraActive, markVeraHandoff, decideVisit, archiveTitle, unfiled, archivedIds, ACTIVE_WINDOW_MS } from '../src/utils/veraOpen.js';

const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('every visit to Vera is a new chat unless the app reopened on her mid-task', () => {
  const s = store();
  const go = (toVera, fromVera, first = false, now = 1000) => veraArrival({ toVera, fromVera, first }, now, s);
  assert.equal(go(true, false), 'open', 'from the menu');
  assert.equal(go(false, true), null, 'leaving Vera');
  assert.equal(go(true, false), 'open', 'back from another screen: a new chat');
  markVeraActive(1000, s);
  assert.equal(go(true, false, false, 1000 + 1), 'open', 'in use a moment ago, but reached from another screen: new chat');
  assert.equal(go(true, false, true, 1000 + 60000), 'reload', 'the page reopened on Vera mid-task');
  assert.equal(go(true, false, true, 1000 + ACTIVE_WINDOW_MS + 1), 'open', 'reopened on her much later');
  assert.equal(go(true, true), null, 'still on Vera is not a new visit');
  assert.equal(veraArrival({ toVera: true, fromVera: false, first: true }, 1, { getItem() { throw new Error('blocked'); } }), 'open', 'no storage: new chat');
});

test('back from a record Vera\'s Open button showed, the same chat; once only', () => {
  const s = store();
  const go = (now) => veraArrival({ toVera: true, fromVera: false, first: false }, now, s);
  markVeraHandoff(1000, s);
  assert.equal(go(1000 + 30000), 'reload', 'back from her record: keeps the chat');
  assert.equal(go(1000 + 60000), 'open', 'the mark is used once');
  markVeraHandoff(1000, s);
  assert.equal(go(1000 + ACTIVE_WINDOW_MS + 1), 'open', 'back much later: new chat');
});

test('a visit is decided once: a re-mount keeps, a handed-in question is always fresh', () => {
  assert.equal(decideVisit('v1', 'open'), true);
  assert.equal(decideVisit('v1', 'open'), false, 're-mount in the same visit keeps the chat');
  assert.equal(decideVisit('v2', 'reload'), false);
  assert.equal(decideVisit('v3', 'reload', { seeded: true }), true, 'a question handed in starts fresh');
});

test('the old conversation is filed once, titled by its first question', () => {
  const old = [{ id: 'a', role: 'user', text: '  Whats my   ein ' }, { id: 'b', role: 'assistant', text: 'x' }];
  assert.equal(archiveTitle(old), ' Whats my ein ');
  assert.equal(archiveTitle([]), 'Conversation');
  const filed = new Set(['a', 'b']);
  assert.deepEqual(unfiled(old, filed), []);
  assert.deepEqual(unfiled([...old, { id: 'c', role: 'user', text: 'from another tab' }], filed).map(m => m.id), ['c']);
  assert.deepEqual(unfiled([{ id: 'c' }], filed), [], 'never twice');
  assert.deepEqual(unfiled([{ id: 'd' }, { id: 'e' }], filed, ['d']).map(m => m.id), ['e'], 'never the chat on screen');
  assert.deepEqual([...archivedIds([{ msgs: [{ id: 'x' }, { id: 'y' }] }, { msgs: null }])], ['x', 'y']);
});

test('snapshot carries every Travel & IDs number: EIN, passport, licence', async () => {
  const { buildSnapshot } = await bundle('src/utils/assistant.js', { 'aiClient$': AI_STUB, 'veraSourcesClient\\.js$': 'export const loadVeraSources=async()=>({});export const sourceCheckReceipt=()=>null;' });
  const data = { settings: { name: 'Synthetic', degreeType: 'MD' }, travelDocs: [
    { id: 't1', type: 'Business', name: 'EIN', number: '00-0000000', notes: 'synthetic note' },
    { id: 't2', type: 'Passport', name: 'US Passport', number: 'X0000000' },
    { id: 't3', type: 'Driver’s License', name: 'CA DL', number: 'D000' },
    { id: 't4', type: 'Hotel loyalty', provider: 'Synthetic Hotels', number: 'H123' },
    { id: 't5', type: 'Other', name: 'Blank' },
  ] };
  const by = Object.fromEntries(buildSnapshot(data, []).travelDocs.map(t => [t.id, t]));
  assert.equal(by.t1.number, '00-0000000'); assert.equal(by.t1.notes, 'synthetic note');
  assert.equal(by.t2.number, 'X0000000');
  assert.equal(by.t3.number, 'D000');
  assert.equal(by.t4.number, 'H123');
  assert.equal(by.t5.number, null);
});

test('snapshot counts every day worked or on call per facility, from the work log and duty days', async () => {
  const { buildSnapshot } = await bundle('src/utils/assistant.js', { 'aiClient$': AI_STUB, 'veraSourcesClient\\.js$': 'export const loadVeraSources=async()=>({});export const sourceCheckReceipt=()=>null;' });
  const workLog = Array.from({ length: 70 }, (_, i) => ({ id: `w${i}`, date: `2026-${String(7 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, type: 'Clinic', contractId: 'c1' }));
  workLog.push({ id: 'dup', date: '2026-07-01', type: 'Clinic', contractId: 'c1' });
  const snap = buildSnapshot({
    settings: {}, licenses: [], cme: [],
    locumContracts: [{ id: 'c1', facility: 'Arrowhead Neurosurgical Medical Group' }, { id: 'c2', facility: 'Mercy' }],
    workLog,
    dutyDays: [{ id: 'd1', date: '2026-10-02', contractId: 'c1', callHospital: 'ARMC' }, { id: 'd2', date: '2026-08-03', contractId: 'c2', workedDay: true }],
  }, []);
  const anmg = snap.workDays.find(w => w.facility === 'Arrowhead Neurosurgical Medical Group');
  assert.equal(anmg.workedDays, 70, 'all 70 days, not only the 50 most recent; a repeated day counts once');
  assert.equal(anmg.callDays, 1);
  assert.equal(anmg.totalDays, 71);
  assert.equal(anmg.first, '2026-07-01');
  assert.deepEqual(anmg.callDates, { '2026-10': [2] });
  assert.equal(snap.workDays.find(w => w.facility === 'Mercy').workedDays, 1);
});
