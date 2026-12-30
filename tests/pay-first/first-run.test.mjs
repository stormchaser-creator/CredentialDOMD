// After pay first sign-up (audit 2026-11-29, items 4, 5, 7 and 9): the
// return notice is one line and "Add your first license"; a zero-record Home
// is one card; the first licence form asks four things with the rest behind
// "More details"; and a canceled Checkout says nothing was charged.
// Everything here is synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { mountComponent } from '../component-harness.mjs';
import { COLLECTION_KEYS } from '../../src/lib/supabase.js';
import { hasNoRecords } from '../../src/utils/dataCounts.js';
import { licenseFields, FIRST_LICENSE_KEYS } from '../../src/utils/credentialForms.js';
import { buildSetup } from '../../src/utils/setupTasks.js';
import * as billingReturn from '../../src/utils/billingReturn.js';
import { renderPublicLaunch } from '../../scripts/public-launch-render.mjs';

const read = path => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');
const T = { card: '#fff', border: '#ddd', accent: '#06c', success: '#0a0', text: '#000', textMuted: '#666' };

// ── Item 7: the pay first return notice ──────────────────────────────
const notice = async ({ phase = 'confirming', joined = true, onAddFirstLicense } = {}) => {
  const calls = [];
  const view = await mountComponent('src/components/shared/BillingReturnNotice.jsx', {
    app: { theme: T, isDesktop: false, limitedLaunch: { enabled: true, billingReturn: { kind: 'complete', joined, phase, dismissed: false,
      dismiss: () => calls.push('dismiss'), retry: () => calls.push('retry') } } },
    props: { onAddFirstLicense: onAddFirstLicense && (() => { calls.push('add'); onAddFirstLicense(); }) },
    modules: { billingReturn },
  });
  const buttons = () => view.nodes().filter(n => n.type === 'button');
  return { view, calls, buttons, labels: () => buttons().map(b => view.text(b)) };
};

test('pay first return: one line and one forward button, "Add your first license"', async () => {
  for (const phase of ['confirming', 'confirmed']) {
    const n = await notice({ phase, onAddFirstLicense: () => {} });
    assert.equal(n.view.pageText(), `${billingReturn.BILLING_RETURN_COPY.joined}${billingReturn.BILLING_RETURN_COPY.addFirstLicense}`, phase);
    assert.doesNotMatch(n.view.pageText(), /Confirming your membership|Your membership is confirmed/, phase);
    assert.deepEqual(n.labels(), ['Add your first license'], phase);
    n.buttons()[0].props.onClick();
    assert.deepEqual(n.calls, ['dismiss', 'add'], phase);
  }
  assert.equal(billingReturn.BILLING_RETURN_COPY.joined, 'Payment received. Welcome to CredentialDOMD.');
  // Where there is no first licence to add (one is on file, or the gate screen), Dismiss instead.
  assert.deepEqual((await notice({})).labels(), ['Dismiss']);
  // A confirmation that really stalls keeps its truthful copy and "Check again".
  const stalled = await notice({ phase: 'delayed', onAddFirstLicense: () => {} });
  assert.match(stalled.view.pageText(), /taking longer than usual/);
  assert.deepEqual(stalled.labels(), ['Check again', 'Dismiss']);
  // A Checkout from inside the app (billing=complete) reads exactly as before.
  const inApp = await notice({ joined: false, phase: 'confirmed', onAddFirstLicense: () => {} });
  assert.equal(inApp.view.pageText(), 'Your membership is confirmed.Dismiss');
});

test('the app passes "Add your first license" only while no licence is on file', async () => {
  const app = await read('src/App.jsx');
  assert.match(app, /onAddFirstLicense=\{\(data\.licenses \|\| \[\]\)\.length === 0\s*\? \(\) => \{ if \(data\.settings\?\.degreeType\) openAddIn\("licenses"\); else \{ setTab\("home"\); setSubPage\(null\); \} \}\s*: null\}/);
});

// ── Item 4: zero-record Home ─────────────────────────────────────────
test('a zero-record account is told apart from one with any record', () => {
  assert.equal(hasNoRecords({ settings: { degreeType: 'DO' } }, COLLECTION_KEYS), true);
  assert.equal(hasNoRecords({ licenses: [], cme: [], shareLog: [{ id: 's' }], alertAcks: [{ id: 'a' }] }, COLLECTION_KEYS), true, 'bookkeeping rows are not records');
  assert.equal(hasNoRecords({ licenses: [{ id: 'l1' }] }, COLLECTION_KEYS), false);
  assert.equal(hasNoRecords({ taskNotes: [{ id: 't1' }] }, COLLECTION_KEYS), false);
  assert.equal(hasNoRecords({ documents: [{ id: 'd1' }] }, COLLECTION_KEYS), false);
});

test('zero-record Home: one card, no search and no Setup card, on phone and desk alike', async () => {
  const app = await read('src/App.jsx');
  const start = app.indexOf('if (hasNoRecords(data, COLLECTION_KEYS)) {');
  assert.ok(start > 0, 'the first-run branch exists');
  assert.ok(start < app.indexOf('if (isDesktop) {\n      const leftStack'), 'it comes before both layouts');
  const branch = app.slice(start, app.indexOf('\n    }\n', start));
  assert.match(branch, /\{getStarted\}/);
  assert.doesNotMatch(branch, /\{homeSearch\}|\{checklist\}|\{hero\}|\{actionSection\}|\{todoSection\}|\{profileGapBanner\}/);
  // The full Home (search, Setup) is untouched for accounts with records.
  assert.match(app, /<div className="cmd-fade-in">\n\s*\{homeSearch\}\n\s*\{intakeBanner\}\n\s*\{requestBanner\}\n\s*\{checklist\}/);
});

test('"Upload my CV" is offered after the first licence is saved', () => {
  const settings = { degreeType: 'DO', name: 'Synthetic Member', primaryState: 'CA', email: 'member@example.com', notifyEmail: true };
  const license = { id: 'l1', type: 'State Medical License (DO)', state: 'CA', expirationDate: '2027-06-30' };
  const setup = buildSetup({ settings, licenses: [license] }, { now: new Date('2026-11-29T12:00:00Z') });
  assert.equal(setup.next?.id, 'cv');
  assert.equal(setup.next?.verb, 'Upload my CV');
});

// ── Item 5: the first licence form ───────────────────────────────────
const required = (f, form) => (typeof f.required === 'function' ? f.required(form) : !!f.required);

test('first licence: Type, State, Expires and License # up front; the rest behind "More details"', () => {
  const first = licenseFields({ degreeType: 'DO', firstLicense: true });
  assert.deepEqual(first.filter(f => !f.more).map(f => f.key), ['type', 'licenseNumber', 'state', 'expirationDate']);
  assert.deepEqual([...FIRST_LICENSE_KEYS].sort(), ['expirationDate', 'licenseNumber', 'state', 'type']);
  const folded = first.filter(f => f.more).map(f => f.key);
  for (const key of ['name', 'issuedDate', 'noExpiration', 'dateUnknown', 'cmeCycleStart', 'renewalCost', 'lifecycleStatus', 'notes']) assert.ok(folded.includes(key), key);
  // Required fields stay required, and nothing folded is required.
  const form = { type: 'State Medical License (DO)' };
  assert.deepEqual(first.filter(f => required(f, form)).map(f => f.key), ['type', 'state', 'expirationDate']);
  assert.equal(required(first.find(f => f.key === 'licenseNumber'), form), false);
  for (const f of first.filter(x => x.more)) assert.equal(required(f, form), false, f.key);
  // Later licences keep the full form, field for field.
  const later = licenseFields({ degreeType: 'DO' });
  assert.equal(later.some(f => f.more), false);
  assert.deepEqual(first.map(f => f.key), later.map(f => f.key));
});

const mountForm = async (props) => mountComponent('src/components/features/CrudSection.jsx', {
  app: { data: { settings: {}, documents: [], followUps: [] }, theme: T, user: { id: 'user_synthetic' }, isDesktop: false,
    addItem() {}, editItem() {}, setData() {}, toggleFavorite() {} },
  props: { title: 'Licenses', sectionKey: 'licenses', fields: licenseFields({ degreeType: 'DO', firstLicense: true }), ...props },
  modules: { lifecycle: await import('../../src/utils/lifecycle.js'), formLayout: await import('../../src/utils/formLayout.js'),
    aiClient: { useAiAvailable: () => false, describeAiStatus: () => 'AI is off.' }, officeText: { UPLOAD_ACCEPT: '*' } },
});
const labels = view => view.nodes().filter(n => typeof n.type === 'function' && n.type.name === 'Field').map(n => n.props.label);
const moreButton = view => view.nodes().find(n => n.type === 'button' && 'data-more-details' in n.props);

test('the Add form folds the extras until "More details" is pressed', async () => {
  const view = await mountForm({ items: [], autoOpen: true, onAutoOpenDone() {} });
  // State takes its * once a licence type is chosen (credentialForms).
  assert.deepEqual(labels(view), ['Type *', 'License #', 'State', 'Expires *']);
  const more = moreButton(view);
  assert.ok(more, 'More details is offered');
  assert.equal(view.text(more), 'More details ›');
  more.props.onClick();
  view.render();
  assert.ok(labels(view).includes('Display Name'));
  assert.ok(labels(view).includes('Notes'));
  assert.equal(moreButton(view), undefined, 'gone once opened');
});

test('a filled extra is never hidden, and an edit shows the whole form', async () => {
  const draft = await mountForm({ items: [], prefillItem: { type: 'State Medical License (DO)', notes: 'From a dictated draft' }, onPrefillDone() {} });
  assert.ok(labels(draft).includes('Notes'), 'a prefilled field shows');
  assert.ok(!labels(draft).includes('Display Name'));
  const record = { id: 'l1', type: 'State Medical License (DO)', state: 'CA', expirationDate: '2027-06-30' };
  const edit = await mountForm({ items: [record], autoEditId: 'l1', onAutoEditDone() {} });
  assert.ok(labels(edit).includes('Display Name'));
  assert.equal(moreButton(edit), undefined);
});

// ── Item 9: canceled Checkout ────────────────────────────────────────
const home = async () => renderPublicLaunch(await read('landing/index.html'), 'home');
const runCanceledScript = (html, search, hash = '') => {
  const script = html.match(/<script>(\(function\(\)\{try\{var q=new URLSearchParams\(location\.search\);if\(q\.get\('signup'\)!=='canceled'\)[\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, 'the page reads ?signup=canceled');
  const box = { hidden: true, scrolled: false, scrollIntoView() { this.scrolled = true; } };
  const replaced = [];
  vm.runInNewContext(script, { URLSearchParams, location: { search, hash, pathname: '/' },
    document: { querySelector: sel => (sel === '[data-signup-canceled]' ? box : null) },
    history: { state: null, replaceState: (_s, _t, url) => replaced.push(url) } });
  return { box, replaced };
};

test('canceled Checkout: "Nothing was charged" and one button back to Sign up', async () => {
  const html = await home();
  const at = html.indexOf('<div data-signup-canceled');
  assert.ok(at > html.indexOf('id="pricing"'), 'in the pricing section Stripe returns to');
  const box = html.slice(at, html.indexOf('</div>', at));
  assert.match(box, / hidden /, 'hidden until a canceled Checkout returns');
  assert.match(box, /Nothing was charged\./);
  assert.deepEqual([...box.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(m => [m[1], m[2]]), [['/app/?start=signup', 'Sign up']]);
  assert.doesNotMatch(box, /checkout\.stripe\.com|public-signup-checkout/, 'no recovery Checkout is made');
  assert.doesNotMatch(box.replace(/<!--[\s\S]*?-->/g, ''), /[–—]/);

  const back = runCanceledScript(html, '?signup=canceled', '#pricing');
  assert.equal(back.box.hidden, false);
  assert.deepEqual(back.replaced, ['/#pricing'], 'a reload does not say it again');
  assert.equal(runCanceledScript(html, '?signup=canceled&src=li').replaced[0], '/?src=li');
  for (const search of ['', '?signup=cs_test_1', '?billing=canceled']) {
    const other = runCanceledScript(html, search);
    assert.equal(other.box.hidden, true, search);
    assert.deepEqual(other.replaced, [], search);
  }
});

test('the pay first Checkout still cancels back to the address the page reads', async () => {
  const server = await read('supabase/functions/_shared/payFirstSignup.mjs');
  assert.match(server, /cancel_url: `\$\{origin\}\/\?signup=canceled#pricing`/);
});
