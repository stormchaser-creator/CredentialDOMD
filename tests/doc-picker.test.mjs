// The attach list in "Reply by email" (EmailPacketModal) is grouped and
// searchable (owner, 2026-12-21: "it lists like 82 documents, there is no
// order or way to sort what to attach"). Synthetic records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickerRows, groupPickerRows, requestStates } from '../src/utils/docPicker.js';

const data = {
  settings: { name: 'Casey Example' },
  licenses: [
    { id: 'l-mt', type: 'State Medical License (DO)', state: 'MT' },
    { id: 'l-nd', type: 'State Medical License (DO)', state: 'ND' },
    { id: 'd-nd', type: 'DEA Registration', state: 'ND' },
    { id: 'd-ca', type: 'DEA Registration', state: 'CA' },
  ],
  cme: [{ id: 'c1', title: 'Opioid Prescribing' }],
  travelExpenses: [{ id: 'x1', vendor: 'Hotel' }],
};
const docs = [
  { id: 'f-cme', name: 'cert.pdf', linkedTo: 'cme:c1', uploadedAt: '2026-12-01' },
  { id: 'f-mt', name: 'IMG_0152.jpeg', linkedTo: 'licenses:l-mt', uploadedAt: '2026-01-01' },
  { id: 'f-nd', name: 'IMG_9529.jpeg', linkedTo: 'licenses:l-nd', uploadedAt: '2026-02-01' },
  { id: 'f-dea-nd', name: 'DEA.pdf', linkedTo: 'licenses:d-nd', uploadedAt: '2026-03-01' },
  { id: 'f-dea-ca', name: 'IMG_8865.jpeg', linkedTo: 'licenses:d-ca', uploadedAt: '2026-04-01' },
  { id: 'f-loose', name: 'scan.pdf', uploadedAt: '2026-05-01' },
  { id: 'f-inbox', name: 'checklist.pdf', type: 'request-attachment-inbox', uploadedAt: '2026-12-21' },
  { id: 'f-exp', name: 'receipt.pdf', linkedTo: 'travelExpenses:x1', uploadedAt: '2026-06-01' },
];
const rows = pickerRows(docs, data);
const shape = (groups) => groups.map((g) => [g.key, g.rows.map((r) => r.doc.id)]);

test('grouped by kind of record, licences first, sorted by what the file is; loose and inbox files last', () => {
  assert.deepEqual(shape(groupPickerRows(rows)), [
    ['licenses', ['f-dea-ca', 'f-dea-nd', 'f-mt', 'f-nd']],
    ['cme', ['f-cme']],
    ['other', ['f-exp']],
    ['unlinked', ['f-loose']],
    ['inbox', ['f-inbox']],
  ]);
});

test('a request that names ND and MN suggests the ND licence and DEA files, with what its proposal picked', () => {
  const request = { proposal: { items: [{ kind: 'license_numbers', states: ['ND', 'MN'] }], docIds: ['f-cme'] } };
  assert.deepEqual(requestStates(request), ['ND', 'MN']);
  const groups = groupPickerRows(rows, { preselected: request.proposal.docIds, states: requestStates(request) });
  assert.deepEqual(groups[0].key, 'suggested');
  assert.deepEqual(groups[0].rows.map((r) => r.doc.id).sort(), ['f-cme', 'f-dea-nd', 'f-nd']);
  assert.ok(!groups.slice(1).some((g) => g.rows.some((r) => ['f-cme', 'f-dea-nd', 'f-nd'].includes(r.doc.id))), 'not listed twice');
});

test('search matches the label, the file name and the full state name', () => {
  assert.deepEqual(shape(groupPickerRows(rows, { query: 'north dakota' })), [['licenses', ['f-dea-nd', 'f-nd']]]);
  assert.deepEqual(shape(groupPickerRows(rows, { query: 'dea' })), [['licenses', ['f-dea-ca', 'f-dea-nd']]]);
  assert.deepEqual(shape(groupPickerRows(rows, { query: 'IMG_0152' })), [['licenses', ['f-mt']]]);
  assert.deepEqual(groupPickerRows(rows, { query: 'nothing like this' }), []);
});

test('the email sheet shows the groups, a search box past eight files, and sends a request reply with no attachment', async () => {
  const docLabel = await import('../src/utils/docLabel.js');
  const docPicker = await import('../src/utils/docPicker.js');
  const paused = await import('../src/utils/pausedApplicationRecords.js');
  const outgoingText = await import('../src/utils/outgoingText.js');
  const { mountComponent, settle } = await import('./component-harness.mjs');
  const many = [...docs, ...Array.from({ length: 4 }, (_, i) => ({ id: `f-x${i}`, name: `extra-${i}.pdf`, uploadedAt: '2026-07-01' }))];
  const bodies = [];
  const supabase = {
    functions: { invoke: async (_n, { body }) => { bodies.push(body); return { data: { ok: true, email_id: 'e1', attached: 0 } }; } },
    from: () => { const q = { select: () => q, eq: () => q, gte: () => q, order: () => q, limit: async () => ({ data: [] }) }; return q; },
  };
  const request = { id: 'r1', from_addr: 'pat@hospital.example', subject: 'License Numbers', proposal: { items: [{ kind: 'license_numbers', states: ['ND', 'MN'] }], docIds: [] } };
  const ui = await mountComponent('src/components/features/EmailPacketModal.jsx', {
    app: { data: { ...data, settings: { name: 'Casey Example', degreeType: 'DO', email: 'casey@clinic.example' }, documents: many }, updateSection() {}, userIdRef: { current: 'p1' }, theme: {} },
    props: { open: true, onClose() {}, request, initialNote: 'License numbers:\n- ND: QA-1', initialDocIds: [] },
    modules: { supabase: { supabase }, docLabel, docPicker, pausedApplicationRecords: paused, outgoingText, 'react-dom': { createPortal: (el) => el }, useInputStyle: { useInputStyle: () => ({}) } },
  });
  const page = ui.text(ui.nodes()[0]);
  assert.match(page, /Suggested for this request/);
  assert.match(page, /Licenses and registrations/);
  assert.ok(ui.nodes().some((n) => n.type === 'input' && n.props.type === 'search'), 'a search box');
  const send = ui.nodes().find((n) => n.type === 'button' && ui.text(n) === 'Send reply (no attachment)');
  assert.ok(send, 'a reply that carries the numbers in its note can go with no file');
  await send.props.onClick();
  await settle();
  assert.deepEqual(bodies[0].doc_ids, []);
  assert.equal(bodies[0].request_id, 'r1');
});
