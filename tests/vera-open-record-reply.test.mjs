// Vera keeps her reply when she opens a record (VERA-005). open_record
// navigated before the reply was put in the chat. Navigating leaves Vera, so
// the screen unmounted with the reply unsaved: back in Vera the question
// showed "Not sent" with Try again (which asks the model again) and no
// "Opened Licenses" card. The navigation now waits until the reply is saved.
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

// What is on the device at the moment Vera navigates away: all that survives
// the screen unmounting.
async function askToOpen() {
  const navs = [];
  let v;
  v = await mountVera({
    data: { licenses: [LICENSE] },
    modules: { HomeSearch, supabase },
    // JSON: the component runs in its own realm, and this is what the device keeps.
    app: { navigate: (...args) => navs.push({ args: JSON.parse(JSON.stringify(args)), saved: JSON.parse(JSON.stringify(v.store.chat)) }) },
    // The question is on screen (and saved) while the model answers.
    turn: async () => { v.render(); return { reply: 'Here is your Colorado license.', actions: [{ kind: 'open_record', section: 'licenses', id: 'lic-1', summary: 'Open the Colorado license' }] }; },
  });
  await v.ask('open my Colorado license');
  return navs;
}

// Vera no longer leaves the chat by herself when she answers (owner report
// 2026-12-20: "when she answers, it switches to another screen"). The reply
// stays on screen with an Open button; tapping it navigates.
async function askAndStay() {
  const navs = [];
  const v = await mountVera({
    data: { licenses: [LICENSE] },
    modules: { HomeSearch, supabase },
    app: { navigate: (...args) => navs.push(JSON.parse(JSON.stringify(args))) },
    turn: async () => { v.render(); return { reply: 'Here is your Colorado license.', actions: [{ kind: 'open_record', section: 'licenses', id: 'lic-1', summary: 'Open the Colorado license' }] }; },
  });
  await v.ask('open my Colorado license');
  return { v, navs };
}

test('Vera answers and stays in the chat; the record opens only from the Open button', async () => {
  const { v, navs } = await askAndStay();
  assert.equal(navs.length, 0, 'answering does not leave the chat');
  const saved = v.store.chat;
  const last = saved.at(-1);
  assert.equal(last.role, 'model', 'the reply is saved under the question');
  assert.equal(last.text, 'Here is your Colorado license.');
  assert.deepEqual(last.actions.map(a => [a.kind, a.done, a.summary]), [['open_record', true, 'Licenses']]);
  assert.ok(!saved.some(m => m.failed), 'no message is marked failed');
  const page = v.pageText();
  assert.match(page, /Here is your Colorado license\./);
  assert.match(page, /Open in the app/);
  v.button('Open').props.onClick();
  assert.deepEqual(navs, [['credentials', 'licenses', { sec: 'licenses', id: 'lic-1' }]]);
});

test('back in Vera, the question has its reply and card, not "Not sent"', async () => {
  const { v } = await askAndStay();
  const back = await mountVera({ saved: JSON.parse(JSON.stringify(v.store.chat)), modules: { HomeSearch, supabase } });
  const page = back.pageText();
  assert.match(page, /open my Colorado license/);
  assert.match(page, /Here is your Colorado license\./);
  assert.match(page, /Open in the app/);
  assert.doesNotMatch(page, /Not sent/);
  assert.equal(back.button('Try again'), undefined);
  assert.ok(back.button('Open'), 'the Open button is still there');
});
