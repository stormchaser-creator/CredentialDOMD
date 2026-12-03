import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Member feedback, 2026-12-03: the AOBS Longitudinal Assessment he had paid
// for and passed read "Due Nov 15, 2026" as outstanding, and the OCC hours
// read 0 of 60 before he had logged any CME. He asked the app to show where
// it gets the information so he could correct it. No board sends records to
// the app: the card now says so, says a past step is unmarked rather than
// due, and leads with Mark done.

const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('a past step with no mark reads as not marked, not as due', () => {
  const src = read('src/components/shared/BoardTasks.jsx');
  assert.match(src, /if \(t\.status === "unconfirmed"\) return `Not marked done yet \(was due \$\{dayLabel\(t\.due\)\}\)`/);
  assert.doesNotMatch(src, /Done it\? Mark it done/);
  assert.match(src, /CredentialDOMD cannot see your board&rsquo;s records; this step shows only what you mark here\. If you have done it, tap Mark done\./);
  assert.match(src, /btn\(t\.status === "unconfirmed" \|\| t\.askFirst\)/, 'Mark done leads on an unmarked step');
  assert.doesNotMatch(src, /—/);
});

test('the Board MOC card says where its hours and steps come from', () => {
  const src = read('src/components/features/CMESection.jsx');
  assert.match(src, /data-board-source/);
  assert.match(src, /Your board does not send its records to CredentialDOMD\. Hours count the CME you log here with a date inside the cycle, and each step below shows what you mark\./);
});
