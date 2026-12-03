import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stateCmeNeedsAttention, boardNeedsAttention } from '../../src/utils/homeAttention.js';
import { boardComplianceFor } from '../../src/utils/boardCompliance.js';

// Owner, 2026-12-03: "the home page still has all the cme on it even though
// it is filled, CME should only show up on the home page if it needs
// attention, the home page is about what needs to be done". Synthetic
// records only.

const at = d => new Date(`${d}T12:00:00`);
const cme = (hours, date, category = 'AMA PRA Category 1') => ({ id: `c-${date}-${hours}`, title: 'Synthetic', category, hours, date });
const doData = (entries, customFields = {}) => ({
  settings: { degreeType: 'DO' },
  cme: entries,
  licenses: [{ id: 'b1', type: 'Board Certification (AOA)', name: 'AOA Board Certification - Neurological Surgery', issuedDate: '2015-06-01', expirationDate: '', customFields }],
});
const aobs = d => boardComplianceFor(d).find(b => b.id === 'AOA:AOBS');

test('a state card that is fully met stays off Home; anything short or unanswered is on it', () => {
  assert.equal(stateCmeNeedsAttention({ fullyCompliant: true }), false);
  assert.equal(stateCmeNeedsAttention({ fullyCompliant: false, totalMet: false }), true, 'hours short');
  assert.equal(stateCmeNeedsAttention({ fullyCompliant: false, totalMet: true, assessmentStatus: 'needs-confirmation' }), true, 'a rule to confirm');
  assert.equal(stateCmeNeedsAttention(null), false);
  assert.equal(stateCmeNeedsAttention({ fullyCompliant: true, cycleStartIgnored: true }), true, 'met, but the cycle start on the license is wrong');
});

test('a board card with hours met and every step answered stays off Home', () => {
  const field = 'AOBS Longitudinal Assessment done for 2026';
  const d = doData([cme(70, '2026-03-01')], { [field]: '2026-10-01' });
  const b = aobs(d);
  assert.equal(b.met, true);
  assert.equal(boardNeedsAttention(d, b, 60, at('2026-12-03')), false);
});

test('a board card is on Home while hours are short', () => {
  const d = doData([cme(10, '2026-03-01')], { 'AOBS Longitudinal Assessment done for 2026': '2026-10-01' });
  assert.equal(boardNeedsAttention(d, aobs(d), 60, at('2026-12-03')), true);
});

test('hours met but a step past its date with no mark (the member\'s case) is on Home until answered', () => {
  const d = doData([cme(70, '2026-03-01')]);
  const b = aobs(d);
  assert.equal(b.met, true);
  assert.equal(boardNeedsAttention(d, b, 60, at('2026-12-03')), true, 'Longitudinal Assessment unconfirmed');
  const nr = doData([cme(70, '2026-03-01')], { 'AOBS Longitudinal Assessment done for 2026': 'Not required for me (2026-12-03)' });
  assert.equal(boardNeedsAttention(nr, aobs(nr), 60, at('2026-12-03')), false, 'answered "not required"');
});

test('a step due inside the reminder window puts the card on Home; one months off does not', () => {
  const d = doData([cme(70, '2026-03-01')]);
  assert.equal(boardNeedsAttention(d, aobs(d), 90, at('2026-10-01')), true, 'Nov 15 inside 90 days');
  assert.equal(boardNeedsAttention(d, aobs(d), 30, at('2026-08-01')), false, 'Nov 15 beyond 30 days');
});

test('certification cards: an ask stays on Home, a met card or one waiting only on unverified rules does not', () => {
  const now = at('2026-12-03');
  const on = b => boardNeedsAttention({}, b, 60, now);
  assert.equal(on({ body: 'NCCPA', required: 100, status: 'met', exam: 'Pass PANRE or PANRE-LA by Dec 31, 2029' }), false, 'met, exam years off');
  assert.equal(on({ body: 'NCCPA', required: 100, status: 'met', exam: 'Pass PANRE or PANRE-LA by Dec 31, 2026' }), true, 'PANRE due this month');
  assert.equal(on({ body: 'NCCPA', required: 100, status: 'met', exam: 'Add the year your exam is due' }), true, 'exam year not on file');
  assert.equal(on({ body: 'NCCPA', required: 100, status: 'needs-hours', exam: 'Pass PANRE or PANRE-LA by Dec 31, 2029' }), true, 'credits short');
  assert.equal(on({ body: 'NCCPA', required: null, status: 'needs-confirmation', assessment: "Add the certification's expiration date" }), true, 'no expiration date');
  assert.equal(on({ body: 'NCC', required: null, status: 'needs-confirmation', assessment: 'Add your CCA date and your education plan total' }), true, 'NCC CCA question');
  assert.equal(on({ body: 'AANPCB', required: null, status: 'needs-confirmation', route: 'Exam', daysLeft: 30 }), true, 'exam due inside the window');
  assert.equal(on({ body: 'AANPCB', required: null, status: 'needs-confirmation', route: 'Exam', daysLeft: 400 }), false, 'exam far off');
  assert.equal(on({ body: 'AANPCB', required: 100, status: 'needs-confirmation', practiceHours: { required: 1000, answer: 'Yes' } }), false, 'all met; only the accepted list is unverified');
  assert.equal(on({ body: 'AANPCB', required: 100, status: 'needs-confirmation', practiceHours: { required: 1000, answer: null } }), true, 'practice hours unanswered');
  assert.equal(on({ body: 'ANCC', required: 75, status: 'needs-confirmation', development: null }), true, 'development category unanswered');
  assert.equal(on({ body: 'PNCB', required: null, status: 'needs-confirmation', assessment: 'Counting period for the yearly contact hours not yet verified' }), false);
  assert.equal(on({ body: 'AACN', required: null, status: 'needs-confirmation', assessment: 'AACN renewal rules not yet verified' }), false);
  assert.equal(on({ followsParent: true }), false);
});

test('an AOA card met in every way but with no valid-thru date on file stays on Home to ask for it', () => {
  const field = 'AOBS Longitudinal Assessment done for 2026';
  const d = { ...doData([cme(70, '2026-03-01')], { [field]: '2026-10-01' }) };
  d.licenses = [{ ...d.licenses[0], issuedDate: '2025-03-01' }];
  assert.equal(boardNeedsAttention(d, aobs(d), 60, at('2026-12-03')), true, 'asks for the valid-thru date');
  d.licenses = [{ ...d.licenses[0], expirationDate: '2027-12-31' }];
  assert.equal(boardNeedsAttention(d, aobs(d), 60, at('2026-12-03')), false, 'date on file: nothing to do');
});

test('Home renders only the cards that need attention, and no empty section heading', () => {
  const app = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /const stateCards = stateComps\.filter\(x => stateCmeNeedsAttention\(x\.comp\)\)\.map\(renderStateCard\);/);
  assert.match(app, /const homeBoardComps = boardComps\.filter\(b => boardNeedsAttention\(data, b, reminderLeadDays\(data\.settings\.reminderLeadDays\)\)\);/);
  assert.match(app, /const boardCards = homeBoardComps\.map\(b => \(/);
  assert.equal(app.match(/\{\(licenseWarnings\.length > 0 \|\| stateCards\.length > 0\) && \(/g).length, 2, 'desk and phone');
  assert.doesNotMatch(app, /\{allTrackedStates\.length > 0 && \(/);
  assert.doesNotMatch(app, /\{boardComps\.length > 0 && \(/);
  assert.match(app, /const boardFollowNotes = \[\];/, 'follow-parent notes are information, kept to the CME page');
});
