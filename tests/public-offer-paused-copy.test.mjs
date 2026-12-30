// PUBLIC-001: while the owner pauses checkout, a new account is held at the
// pay first gate ("Complete your payment to open your account") until checkout
// reopens. The paused hero line said "No payment will be taken; your account
// opens when payment completes", which contradicts itself, beside a "Create
// your account" button with no hint that the account would not open. The line
// then said the account opens when checkout reopens. Since one step, pay
// first sign-up (2026-11-24) no account is made while checkout is closed, so
// the line now says sign up is not open and promises no account for later
// (audit 2026-11-29). Offer, price and guarantee wording are untouched. Since
// 2026-11-16 (owner) the signup link says "Sign up today" in every state, so
// the status line alone carries it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { offerPresentation, homePresentation } from '../public/membership-offer.js';

const offer = (phase, availability) => ({ schemaVersion: 1, phase, annualCents: { founding: 9900, earlybird: 14900, standard: 19900 }[phase],
  checkoutEnabled: availability !== 'paused', availability });

for (const phase of ['founding', 'earlybird', 'standard']) {
  test(`${phase}, paused: the status says sign up is not open and no account is made`, () => {
    const view = offerPresentation(offer(phase, 'paused'));
    assert.equal(view.status, 'Sign up is not open right now. No payment is taken, and creating an account is not offered while it is closed.');
    assert.doesNotMatch(view.status, /opens when checkout reopens|account you create|does not reserve/);
    assert.doesNotMatch(view.status, /No payment will be taken; your account opens when payment completes/);
    assert.equal(view.action, 'Sign up today');
    assert.equal(view.priceLine, null);
    for (const text of [view.status, view.action]) assert.doesNotMatch(text, /[-–—]/, 'public copy has no hyphens or dashes');
  });

  test(`${phase}, open: the app's price line says the live price; the guarantee line is unchanged`, () => {
    const view = offerPresentation(offer(phase, 'available'));
    // Funnel 2026-10-14: the price before the account, from the validated reply.
    assert.equal(view.action, 'Sign up today');
    assert.equal(view.priceLine, `Join for $${offer(phase, 'available').annualCents / 100} a year`);
    assert.doesNotMatch(view.priceLine, /[-–—]/);
    assert.equal(view.status, 'Your offer is confirmed before payment. Your account opens when payment completes, with our 100% money back guarantee.');
  });
}

test('temporarily full, and the home page lines for paused and full, carry no account-first wording', () => {
  const full = offerPresentation(offer('founding', 'temporarily_full'));
  assert.equal(full.status, 'Founding checkout is temporarily unavailable. Sign up is not open right now, and creating an account is not offered while it is closed.');
  const home = [homePresentation(full).status, homePresentation(offerPresentation(offer('founding', 'paused'))).status];
  assert.deepEqual(home, [
    'Founding Credential checkout is temporarily unavailable. Sign up is not open right now, and creating an account is not offered while it is closed.',
    'Sign up is not open right now. No payment is taken, and creating an account is not offered while it is closed.',
  ]);
  for (const text of [full.status, ...home]) {
    assert.doesNotMatch(text, /does not reserve|account opens when checkout reopens|If you sign up today|account you create/i);
    assert.doesNotMatch(text, /[-–—]/, 'public copy has no hyphens or dashes');
  }
});
