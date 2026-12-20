// Vera keeps her reply when she points to a record (VERA-005), and never
// leaves the chat on her own (owner, 2026-12-20). open_record used to navigate
// as soon as the reply was saved, so the member was taken off the answer
// mid-read and the chat looked lost. Now the card carries an Open button and
// nothing navigates until it is tapped.
// Synthetic records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountVera } from './assistant-harness.mjs';

const LICENSE = { id: 'lic-1', type: 'State Medical License', state: 'CO', number: 'QA-0001' };
const LICENSES = { key: 'licenses', label: 'Licenses', tab: 'credentials', sub: 'licenses' };
// The exchange log is a cloud insert that never answers here.
const supabase = { supabase: { from: () => ({ insert: () => new Promise(() => {}) }) } };
const HomeSearch = {
  findSection: key => (key === 'licenses' ? LICENSES : null),
  searchRecords: () => [{ sec: LICENSES, hits: [LICENSE] }],
};

async function askToOpen() {
  const navs = [];
  const v = await mountVera({
    data: { licenses: [LICENSE] },
    modules: { HomeSearch, supabase },
    app: { navigate: (...args) => navs.push(JSON.parse(JSON.stringify(args))) },
    turn: async () => { v.render(); return { reply: 'Your Colorado license number is QA-0001. Tap Open to see it.', actions: [{ kind: 'open_record', section: 'licenses', id: 'lic-1', summary: 'Open the Colorado license' }] }; },
  });
  await v.ask('what is my Colorado license number');
  return { v, navs };
}

test('Vera answers and stays on the chat: nothing navigates until Open is tapped', async () => {
  const { v, navs } = await askToOpen();
  assert.equal(navs.length, 0, 'the reply does not leave Vera');
  const page = v.pageText();
  assert.match(page, /what is my Colorado license number/);
  assert.match(page, /QA-0001/);
  assert.ok(v.button('Open'), 'the card has an Open button');
  const last = v.store.chat.at(-1);
  assert.equal(last.role, 'model', 'the reply is saved under the question');
  assert.deepEqual(JSON.parse(JSON.stringify(last.actions[0].navTo)), ['credentials', 'licenses', { sec: 'licenses', id: 'lic-1' }]);
  assert.ok(!v.store.chat.some(m => m.failed), 'no message is marked failed');
});

test('tapping Open goes to the record; the chat is still saved with its card', async () => {
  const { v, navs } = await askToOpen();
  await v.button('Open').props.onClick();
  assert.deepEqual(navs, [['credentials', 'licenses', { sec: 'licenses', id: 'lic-1' }]]);
  const back = await mountVera({ saved: v.store.chat, modules: { HomeSearch, supabase } });
  const page = back.pageText();
  assert.match(page, /QA-0001/);
  assert.doesNotMatch(page, /Not sent/);
  assert.ok(back.button('Open'), 'Open still works later');
});
