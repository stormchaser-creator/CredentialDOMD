import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  addDays, latestQuietDay, clampQuietDay, ackHolds, bannerSnoozeEnd, bannerSnoozeHolds,
} from '../src/utils/snoozeLimits.js';
import { reminderEmailDecision, reminderFingerprint } from '../supabase/functions/_shared/reminderCadence.mjs';

// Owner, 2026-12-03: a notice about something expiring in a few days was
// snoozed for two weeks. Notices are never snoozed past the deadline.
// Production case: a travel document expiring 2026-11-30, acknowledged on
// 11-28 with the dialog's default "2 weeks", stayed quiet until 12-12.

test('the 11-28 acknowledgement of a document expiring 11-30 stops holding on 11-30', () => {
  const ack = { until: '2026-12-12', createdAt: '2026-11-28T15:11:17Z' };
  assert.equal(ackHolds(ack, '2026-11-30', '2026-11-29', '2026-11-28'), true, 'quiet the day before it expires');
  assert.equal(ackHolds(ack, '2026-11-30', '2026-11-30', '2026-11-28'), false, 'back on the day it expires');
  assert.equal(ackHolds(ack, '2026-11-30', '2026-12-03', '2026-11-28'), false, 'and after it');
  assert.equal(ackHolds(ack, '2026-11-30', '2026-12-03', null), false, 'an acknowledgement without its day counts as made before');
});

test('an acknowledgement made on the day it is due holds that day only', () => {
  const ack = { until: '2026-12-03' };
  assert.equal(ackHolds(ack, '2026-12-03', '2026-12-03', '2026-12-03'), true);
  assert.equal(ackHolds({ until: '2026-12-17' }, '2026-12-03', '2026-12-04', '2026-12-03'), false, 'an old 2 week one from that day ends with it');
});

test('an acknowledgement made after the expiration (waiting on the board) holds to its own date', () => {
  const ack = { until: '2026-12-20' };
  assert.equal(ackHolds(ack, '2026-11-30', '2026-12-10', '2026-12-01'), true);
  assert.equal(ackHolds(ack, '2026-11-30', '2026-12-21', '2026-12-01'), false, 'not past its own date');
});

test('an acknowledgement ending before the expiration is unchanged', () => {
  assert.equal(ackHolds({ until: '2026-12-10' }, '2027-03-01', '2026-12-05', '2026-12-01'), true);
  assert.equal(ackHolds({ until: '2026-12-10' }, '2027-03-01', '2026-12-11', '2026-12-01'), false);
  assert.equal(ackHolds({ until: '2026-12-10' }, null, '2026-12-05', null), true, 'no date, no limit');
});

test('the dialog never offers or saves a day on or after the expiration', () => {
  assert.equal(latestQuietDay('2026-12-08', '2026-12-03'), '2026-12-07');
  assert.equal(latestQuietDay('2026-12-03', '2026-12-03'), '2026-12-03', 'due today: quiet for the rest of today at most');
  assert.equal(clampQuietDay('2026-12-17', '2026-12-03', '2026-12-03'), '2026-12-03', 'a 2 week pick on the due day is cut to today');
  assert.equal(latestQuietDay('2026-11-30', '2026-12-03'), null, 'expired: no limit');
  assert.equal(clampQuietDay('2026-12-17', '2026-12-08', '2026-12-03'), '2026-12-07', 'a typed date is pulled back');
  assert.equal(clampQuietDay('2026-12-05', '2026-12-08', '2026-12-03'), '2026-12-05');
  assert.equal(clampQuietDay('2026-12-17', '2026-11-30', '2026-12-03'), '2026-12-17', 'expired: as picked');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
});

test('the acknowledge dialog filters its choices and defaults by the expiration', () => {
  const src = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(src, /\]\.filter\(c => !latest \|\| c\.v <= latest\)/, 'choices past the day before expiry are dropped');
  assert.match(src, /max=\{latest \|\| undefined\}/, 'the date box stops at the day before expiry');
  assert.match(src, /clampQuietDay\(picked, ackItem\.expirationDate, localToday\(\)\)/, 'a save is clamped');
  assert.doesNotMatch(src, /setAckUntil\(localToday\(new Date\(Date\.now\(\) \+ 14 \* MS_PER_DAY\)\)\)/, 'no unconditional 2 week default');
});

test('a banner snooze ends at the start of the nearest deadline day', () => {
  const now = new Date(2026, 11, 3, 9, 0); // local 2026-12-03 09:00
  const end = bannerSnoozeEnd(now, 14, 5);
  assert.equal(end.getTime(), new Date(2026, 11, 8).getTime(), 'five days out: back the morning it is due');
  assert.equal(bannerSnoozeEnd(now, 2, 5).getTime(), now.getTime() + 2 * 86400000, 'a shorter cadence stands');
  assert.equal(bannerSnoozeEnd(now, 14, 0), null, 'due today: nothing to snooze');
  assert.equal(bannerSnoozeEnd(now, 7, null).getTime(), now.getTime() + 7 * 86400000, 'no deadline ahead');
  // A snooze saved before the cap that runs past the deadline no longer holds.
  assert.equal(bannerSnoozeHolds(new Date(2026, 11, 17).toISOString(), now, 5), false);
  assert.equal(bannerSnoozeHolds(new Date(2026, 11, 8).toISOString(), now, 5), true);
  assert.equal(bannerSnoozeHolds(new Date(2026, 11, 17).toISOString(), now, null), true);
});

test('the banner and the notification check both use the capped snooze', () => {
  const banner = fs.readFileSync(new URL('../src/components/pages/NotificationBanner.jsx', import.meta.url), 'utf8');
  const ctx = fs.readFileSync(new URL('../src/context/AppContext.jsx', import.meta.url), 'utf8');
  assert.match(banner, /bannerSnoozeHolds\(s\.snoozedUntil, now, alerts\.deadlineDays\)/);
  assert.match(banner, /bannerSnoozeEnd\(now, alerts\.effectiveFreqDays, alerts\.deadlineDays\)/);
  assert.match(ctx, /bannerSnoozeHolds\(s\.snoozedUntil, now, alerts\.deadlineDays\)/);
});

test('send-reminders: a snooze reaching past an item due before it ends does not hold', async () => {
  const fp = await reminderFingerprint([{ id: 'dea', exp: '2026-12-08', table: 'licenses' }]);
  const base = { reminder_email_fingerprint: fp, reminder_emailed_at: '2026-12-01T12:00:00Z', alerts_fingerprint: 'soon:licenses:2026-12-08' };
  const now = Date.parse('2026-12-03T12:00:00Z');
  const long = reminderEmailDecision({ ...base, snoozed_until: '2026-12-17T12:00:00Z' }, { fingerprint: fp, freqDays: 2, now, today: '2026-12-03' });
  assert.equal(long.reason === 'snoozed', false, 'a two week snooze over a deadline five days out does not hold');
  assert.deepEqual(long, { send: true, reason: 'due' });
  const capped = reminderEmailDecision({ ...base, snoozed_until: '2026-12-08T08:00:00Z' }, { fingerprint: fp, freqDays: 2, now, today: '2026-12-03' });
  assert.deepEqual(capped, { send: false, reason: 'snoozed' }, 'one ending the morning it is due holds');
});

test('send-reminders reads when each acknowledgement was made and asks ackHolds', () => {
  const reads = fs.readFileSync(new URL('../supabase/functions/_shared/reminderReads.mjs', import.meta.url), 'utf8');
  const fn = fs.readFileSync(new URL('../supabase/functions/send-reminders/index.ts', import.meta.url), 'utf8');
  assert.match(reads, /select\('id, user_id, item_id, until, created_at'\)/);
  assert.match(fn, /ackHolds\(a, r\.expiration_date, today,/);
  assert.match(fn, /if \(!r\.expiration_date \|\| quiet\(r\)\) continue;/);
  // The server copy is the generated one (scripts/shared-app-modules.test.mjs holds it to the source).
  assert.ok(fs.existsSync(new URL('../supabase/functions/_shared/app/utils/snoozeLimits.js', import.meta.url)));
});
