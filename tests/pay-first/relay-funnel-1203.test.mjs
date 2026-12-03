// 2026-12-03 signup audit: the sign-up start falls back to the same-origin
// relay only when supabase.co cannot be reached; the sign-up page records its
// steps; a Sign up visit is counted apart from a login. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startSignup, RELAY_START_PATH } from '../../src/utils/payFirstSignup.js';
import { reportFunnelStep, setFunnelReporter, setFunnelCounter, FUNNEL_STEPS } from '../../src/utils/funnelEvents.js';
import { sendAuthVisit } from '../../src/utils/visitBeacon.js';

const SUPA = 'https://example.supabase.co';
const storage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
const okBody = { url: 'https://checkout.stripe.com/c/pay/cs_test_synthetic', signupId: '00000000-0000-4000-8000-000000000001' };
const reply = (status, body) => ({ status, json: async () => body });

test('a reachable function: no relay call', async () => {
  const calls = [];
  const r = await startSignup({ supabaseUrl: SUPA, termsAccepted: true, storage: storage(), fetchImpl: async (url) => { calls.push(url); return reply(200, okBody); } });
  assert.equal(r.url, okBody.url);
  assert.deepEqual(calls, [`${SUPA}/functions/v1/public-signup-checkout`]);
});

test('supabase.co blocked (network error): the same body goes through the relay on our own domain', async () => {
  const prev = globalThis.location;
  globalThis.location = { origin: 'https://credentialdomd.com' };
  try {
    const calls = [];
    const r = await startSignup({ supabaseUrl: SUPA, termsAccepted: true, storage: storage(), fetchImpl: async (url, init) => {
      calls.push([url, init.body]);
      if (url.startsWith(SUPA)) throw new TypeError('Failed to fetch');
      return reply(200, okBody);
    } });
    assert.equal(r.url, okBody.url);
    assert.equal(calls[1][0], `https://credentialdomd.com${RELAY_START_PATH}`);
    assert.equal(calls[1][1], calls[0][1], 'the same body');
  } finally { globalThis.location = prev; }
});

test('an answer from the function (even a refusal) never goes to the relay', async () => {
  const prev = globalThis.location;
  globalThis.location = { origin: 'https://credentialdomd.com' };
  try {
    const calls = [];
    const r = await startSignup({ supabaseUrl: SUPA, termsAccepted: true, storage: storage(), fetchImpl: async (url) => { calls.push(url); return reply(503, { error: 'signup_unavailable' }); } });
    assert.equal(r.error, 'unavailable');
    assert.equal(calls.length, 1);
  } finally { globalThis.location = prev; }
});

test('no relay on this host (404): the original failure stands', async () => {
  const prev = globalThis.location;
  globalThis.location = { origin: 'https://preview.example' };
  try {
    const r = await startSignup({ supabaseUrl: SUPA, termsAccepted: true, storage: storage(), fetchImpl: async (url) => { if (url.startsWith(SUPA)) throw new TypeError('Failed to fetch'); return reply(404, null); } });
    assert.equal(r.error, 'unavailable');
  } finally { globalThis.location = prev; }
});

test('sign-up steps are reported once, ID-free, with only a known failure code', () => {
  const seen = [];
  setFunnelReporter((message, extra) => seen.push([message, extra]));
  assert.equal(reportFunnelStep('signup_page_shown', { payFirst: true }), true);
  assert.equal(reportFunnelStep('signup_page_shown', { payFirst: true }), false, 'once per page');
  reportFunnelStep('signup_start_failed', { payFirst: true, code: 'unavailable' });
  reportFunnelStep('signup_checkout_redirected', { payFirst: true, code: 'not-a-code' });
  assert.equal(seen[0][0], FUNNEL_STEPS.signup_page_shown);
  assert.equal(seen[1][1].code, 'unavailable');
  assert.equal(seen[2][1].code, undefined);
  for (const [, extra] of seen) assert.deepEqual(Object.keys(extra).filter(k => !['event', 'step', 'pageSeconds', 'payFirst', 'code'].includes(k)), []);
  setFunnelReporter(null);
});

test('a Sign up visit is counted as /app/signup, a login as /app/auth', () => {
  const sent = [];
  const beacon = (_u, body) => { sent.push(JSON.parse(body).p); return true; };
  sendAuthVisit({ location: { pathname: '/app/', search: '?start=signup', protocol: 'https:', hostname: 'credentialdomd.com' }, referrer: '', beacon });
  sendAuthVisit({ location: { pathname: '/app/', search: '', protocol: 'https:', hostname: 'credentialdomd.com' }, referrer: '', beacon });
  assert.deepEqual(sent, ['/app/signup', '/app/auth']);
});

test('sign-up steps are also counted on the same-origin page counter, by fixed path', () => {
  const paths = [];
  setFunnelCounter((p) => paths.push(p));
  setFunnelReporter(() => {});
  reportFunnelStep('signup_page_shown', { payFirst: true });
  reportFunnelStep('signup_start_failed', { payFirst: true, code: 'busy' });
  reportFunnelStep('membership_page_shown', {});
  assert.deepEqual(paths, ['/app/signup/page-shown', '/app/signup/start-failed-busy']);
  setFunnelReporter(null);
});

test('the funnel_events copy names every step text the app sends', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../../supabase/migrations/20261203150000_funnel_events.sql', import.meta.url), 'utf8');
  for (const text of Object.values(FUNNEL_STEPS)) assert.ok(sql.includes(`'${text.replace(/'/g, "''")}'`), text);
});
