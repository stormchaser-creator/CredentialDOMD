// The "Reply by email" / "Email with attachments" document list (2026-12-21):
// with 82 files it was one 220 px box in no visible order, with no way to
// find a file. It now groups by the record a file is attached to (licenses
// first, expenses last), sorts, searches, and shows what is ticked as chips.
// Synthetic records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as docLabel from '../src/utils/docLabel.js';
import * as paused from '../src/utils/pausedApplicationRecords.js';
import * as outgoingText from '../src/utils/outgoingText.js';
import { mountComponent } from './component-harness.mjs';

const { docPickerSections } = docLabel;

const data = {
  settings: { name: 'Rowan Testa', degreeType: 'DO', email: 'rowan.testa@clinic.example' },
  licenses: [
    { id: 'L1', type: 'DEA Registration', state: 'ND', number: 'X1' },
    { id: 'L2', type: 'State Medical License (DO)', state: 'ND', number: 'X2' },
  ],
  travelExpenses: [{ id: 'E1', description: 'Hotel', amount: 120 }],
  healthRecords: [{ id: 'H1', type: 'TB Test' }],
};
const doc = (id, name, linkedTo, uploadedAt) => ({ id, name, linkedTo, uploadedAt, size: 100, storagePath: `u/${id}`, type: 'image/jpeg' });
const DOCS = [
  doc('d-exp', 'receipt.jpg', 'travelExpenses:E1', '2026-12-20'),
  doc('d-free', 'IMG_9.jpeg', null, '2026-12-19'),
  doc('d-tb', 'tb.pdf', 'healthRecords:H1', '2026-11-01'),
  doc('d-lic', 'IMG_0152.jpeg', 'licenses:L2', '2026-10-01'),
  doc('d-dea', 'dea.pdf', 'licenses:L1', '2026-09-01'),
];

test('grouped by type: licenses first, expenses and unattached files last', () => {
  const secs = docPickerSections(DOCS, { data, sort: 'type' });
  assert.deepEqual(secs.map(s => s.key), ['licenses', 'healthRecords', 'travelExpenses', 'unfiled']);
  assert.equal(secs[0].label, 'Licenses & DEA');
  assert.equal(secs[0].docs.length, 2);
});

test('search matches the record a file is attached to, not only its file name', () => {
  const secs = docPickerSections(DOCS, { data, sort: 'type', query: 'dea' });
  assert.deepEqual(secs.flatMap(s => s.docs.map(d => d.id)), ['d-dea']);
  const nd = docPickerSections(DOCS, { data, sort: 'type', query: 'license nd' }).flatMap(s => s.docs.map(d => d.id));
  assert.ok(nd.includes('d-lic') && nd.includes('d-dea'));
  assert.deepEqual(docPickerSections(DOCS, { data, query: 'zzz' }), []);
});

test('newest first and name A-Z are single lists', () => {
  const newest = docPickerSections(DOCS, { data, sort: 'newest' });
  assert.equal(newest.length, 1);
  assert.deepEqual(newest[0].docs.map(d => d.id), ['d-exp', 'd-free', 'd-tb', 'd-lic', 'd-dea']);
  const byName = docPickerSections(DOCS, { data, sort: 'name' })[0].docs.map(d => d.id);
  assert.equal(byName.length, 5);
});

async function mount(initialDocIds = []) {
  return mountComponent('src/components/features/EmailPacketModal.jsx', {
    app: { data: { ...data, documents: DOCS }, updateSection() {}, userIdRef: { current: 'p1' }, theme: {} },
    props: { open: true, onClose() {}, request: null, initialTo: 'casey@osterly-health.example', initialDocIds },
    modules: { docLabel, pausedApplicationRecords: paused, outgoingText, 'react-dom': { createPortal: el => el }, useInputStyle: { useInputStyle: () => ({ fontSize: 16 }) } },
  });
}
const checkboxes = ui => ui.nodes().filter(n => n.type === 'input' && n.props.type === 'checkbox' && n.props.onChange && n.props.style?.marginTop === 3);

test('the modal opens with groups closed except the one holding a pre-checked file', async () => {
  const ui = await mount(['d-lic']);
  const page = ui.pageText();
  assert.match(page, /Licenses & DEA/);
  assert.match(page, /1 of 2 selected/);
  assert.equal(checkboxes(ui).length, 2, 'only the two license rows are shown');
  assert.match(page, /State Medical License/);
});

test('typing a search opens every group and shows only the matches', async () => {
  const ui = await mount([]);
  assert.equal(checkboxes(ui).length, 0);
  const search = ui.nodes().find(n => n.type === 'input' && n.props['aria-label'] === 'Search documents');
  search.props.onChange({ target: { value: 'tb' } });
  ui.render();
  assert.equal(checkboxes(ui).length, 1);
});

test('a ticked file shows as a chip that unticks it', async () => {
  const ui = await mount(['d-dea']);
  const chip = ui.nodes().find(n => n.type === 'button' && /^Remove /.test(n.props['aria-label'] || ''));
  assert.ok(chip, 'chip shown');
  chip.props.onClick();
  ui.render();
  assert.ok(!ui.nodes().some(n => n.type === 'button' && /^Remove /.test(n.props['aria-label'] || '')));
});
