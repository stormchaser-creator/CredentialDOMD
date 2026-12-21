// "Could you share your license numbers with me please? DEA / ND / MN if you
// have" (2026-12-21) is an ask for NUMBERS in the reply, for the states it
// lists on the lines below it. It was read as a plain state licence ask with
// no state, and the draft attached the Montana licence image. Synthetic
// records and numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../src/utils/requestPacket.js';
import * as server from '../supabase/functions/_shared/requestPacket.ts';
import { buildClientProposals, withProposals, staleRequests } from '../src/utils/requestProposals.js';
import { withPreparedReports } from '../src/utils/requestReports.js';
import { PREPARED_REPORT_KINDS } from '../supabase/functions/_shared/requestFlow.ts';

const BODY = 'Hi Dr. Example,\n\n\n\nCould you share your license numbers with me please?\n\n\n\nDEA\n\nND\n\nMN if you have\n\n\n\nThanks!\n\n*Pat Placeholder | Administrative Assistant*\n\n100 Main Street S. Fargo, ND 58103';
const QUOTE = 'Could you share your license numbers with me please? DEA ND MN if you have';
const REQ = { subject: 'License Numbers', body: BODY, fromName: 'Placeholder,Pat', fromAddr: 'pat@hospital.example' };
const L = (id, type, state, exp) => ({ id, type, state, expirationDate: exp, licenseNumber: `QA-${id}` });
const DATA = {
  settings: { name: 'Casey Example', degreeType: 'DO', npi: '1234567893' },
  licenses: [
    L('dea-ca', 'DEA Registration', 'CA', '2029-05-31'), L('ca', 'State Medical License (DO)', 'CA', '2027-09-30'),
    L('mt', 'State Medical License (DO)', 'MT', '2028-03-31'), L('dea-nd', 'DEA Registration', 'ND', '2029-05-31'),
    L('nd', 'State Medical License (DO)', 'ND', '2027-09-06'), L('aoa', 'Board Certification (AOA)', null, '2027-12-31'),
  ],
  documents: [{ id: 'img-mt', name: 'IMG_0152.jpeg', linkedTo: 'licenses:mt', uploadedAt: '2026-01-01T00:00:00Z' }],
};
const PHYS = { name: 'Casey Example', degree: 'DO' };
const NOW = '2026-12-21';

for (const [name, m] of [['app', client], ['server', server]]) {
  const cat = m.catalogueFromRows([{ id: 'img-mt', name: 'IMG_0152.jpeg', linked_to: 'licenses:mt' }], { licenses: DATA.licenses });
  for (const [how, reading] of [['rules', null], ['model', { asks: [{ quote: QUOTE, kind: 'state_license' }], confidence: 'high' }]]) {
    test(`${name}, ${how}: a numbers ask is a report for ND and MN with the DEA, and attaches no licence image`, () => {
      const p = m.buildProposal(REQ, cat, PHYS, NOW, reading);
      assert.equal(p.items.length, 1);
      const [it] = p.items;
      assert.equal(it.kind, 'license_numbers');
      assert.equal(it.status, 'report');
      assert.deepEqual(it.docIds, []);
      assert.deepEqual(p.docIds, []);
      assert.deepEqual(it.states, ['ND', 'MN'], 'the address in the signature is not read');
      assert.equal(it.dea, true);
      assert.equal(it.licenses, true);
      assert.doesNotMatch(p.coverNote, /Montana|, MT/);
      if (reading) assert.equal(m.oneTapReady({ ...p, verified: true }), false, 'the model and the words disagree: Review');
    });
  }
  test(`${name}: copies of a licence are still a document ask`, () => {
    assert.equal(m.classifyAsk('a copy of your ND license').kind, 'state_license');
    assert.equal(m.classifyAsk('your DEA number').kind, 'license_numbers');
    assert.equal(m.classifyAsk('your NPI number').kind, 'npi');
  });
}

test('the stored Montana proposal is rebuilt and the reply gives the numbers, and says Minnesota is not held', () => {
  const row = {
    id: 'r1', status: 'new', subject: REQ.subject, from_name: REQ.fromName, body_text: BODY, proposal_at: '2026-12-21T17:28:57Z',
    proposal: { v: 2, method: 'rules', source: 'model', confidence: 'high', verified: true, docIds: ['img-mt'], missing: [], coverNote: 'x',
      items: [{ ask: 'license numbers with me', quote: QUOTE, kind: 'state_license', ruleKind: 'state_license', confidence: 'high', status: 'found', docIds: ['img-mt'], labels: ['State Medical License (DO), MT'] }] },
  };
  assert.deepEqual(staleRequests([row], DATA.documents, { degreeType: 'DO' }).map((r) => r.id), ['r1']);
  const rows = withPreparedReports(withProposals([row], buildClientProposals([row], DATA, { now: NOW })), DATA, { now: NOW });
  const p = rows[0].proposal;
  assert.deepEqual(p.docIds, []);
  assert.equal(p.coverNote, [
    'Hello Pat,', '',
    'License numbers:',
    '- State Medical License (DO), North Dakota: QA-nd, expires Sep 6, 2027',
    '- Minnesota: I do not hold a Minnesota license.',
    '- DEA registration, North Dakota: QA-dea-nd, expires May 31, 2029',
    '', 'Regards,', 'Casey Example, DO',
  ].join('\n'));
});

test('a DEA number ask alone gives the DEA numbers, not the medical licences', () => {
  const p = client.buildProposal({ subject: 'DEA', body: 'Could you send me your DEA number please?', fromName: 'Pat' }, [], PHYS, NOW, null);
  const rows = withPreparedReports([{ id: 'r', status: 'new', from_name: 'Pat', proposal: p }], DATA, { now: NOW });
  const text = rows[0].proposal.items[0].prepared.text;
  assert.match(text, /DEA registration, California: QA-dea-ca/);
  assert.match(text, /DEA registration, North Dakota: QA-dea-nd/);
  assert.doesNotMatch(text, /Medical License/);
});

test('a licence with no number saved is not prepared, and says which', () => {
  const data = { ...DATA, licenses: DATA.licenses.map((r) => (r.id === 'nd' ? { ...r, licenseNumber: '' } : r)) };
  const p = client.buildProposal(REQ, [], PHYS, NOW, null);
  const it = withPreparedReports([{ id: 'r', status: 'new', proposal: p }], data, { now: NOW })[0].proposal.items[0];
  assert.equal(it.prepared, undefined);
  assert.match(it.notPrepared, /North Dakota/);
});

test('the summary email counts license numbers as prepared', () => {
  assert.ok(PREPARED_REPORT_KINDS.includes('license_numbers'));
});
