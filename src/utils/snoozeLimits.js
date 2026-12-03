// A snooze never runs past a deadline (owner, 2026-12-03). A travel document
// expiring 2026-11-30 was acknowledged on 11-28 with the dialog's default of
// "2 weeks" and stayed quiet until 12-12, twelve days after it expired. The
// same rule holds in the app (Home's acknowledged alerts, the Notification
// Center, the banner's Snooze) and in send-reminders, which reads it from the
// copy in supabase/functions/_shared/app/utils (scripts/sync-shared-app-modules.mjs).
//
// Dates are "YYYY-MM-DD" calendar days. This module has no imports.

const DAY_MS = 86400000;

/** "YYYY-MM-DD" n days after a "YYYY-MM-DD" day (calendar arithmetic, no clock). */
export function addDays(day, n) {
  const t = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  return new Date(t + n * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The last day an alert about a record due on `deadline` may stay quiet: the
 * day before it, or today itself on the day it is due. null when there is no
 * deadline, or it has already passed (an expired record has no deadline left
 * to protect).
 */
export function latestQuietDay(deadline, today) {
  if (!deadline || !today || !/^\d{4}-\d{2}-\d{2}$/.test(String(deadline))) return null;
  if (deadline < today) return null;
  if (deadline === today) return today;
  return addDays(deadline, -1);
}

/** A quiet-until day pulled back to the day before the deadline when it would run past it. */
export function clampQuietDay(until, deadline, today) {
  const latest = latestQuietDay(deadline, today);
  return latest && until && until > latest ? latest : until;
}

/**
 * Whether an acknowledgement ({ until, createdAt | created_at }) still keeps
 * the alert for a record due on `deadline` quiet on `today`. An
 * acknowledgement made before the deadline never holds on the deadline or
 * after it, whatever its date says, so one saved before this rule existed
 * ends too. One made on or after the deadline (an expired record waiting on
 * the board) holds to its own date; one made on the deadline day holds for
 * that day only. `madeDay` is the local day it was made;
 * without it the acknowledgement counts as made before the deadline.
 */
export function ackHolds(ack, deadline, today, madeDay) {
  if (!ack || !ack.until || !today || ack.until < today) return false;
  if (!deadline || ack.until < deadline) return true;
  if (madeDay && madeDay > deadline) return true;
  // Made on the day it is due: quiet for the rest of that day only.
  if (madeDay && madeDay === deadline) return today <= deadline;
  return today < deadline;
}

/**
 * When a banner snooze tapped at `now` ends: the alert's own cadence
 * (freqDays), but never past the start of the nearest deadline day. null when
 * a deadline is today, so there is nothing to snooze to.
 * deadlineDays: whole days to the nearest deadline still ahead (0 = today),
 * or null/Infinity for none.
 */
export function bannerSnoozeEnd(now, freqDays, deadlineDays) {
  const t = now instanceof Date ? now.getTime() : Number(now);
  const end = t + freqDays * DAY_MS;
  if (deadlineDays == null || !Number.isFinite(deadlineDays) || deadlineDays < 0) return new Date(end);
  if (deadlineDays === 0) return null;
  const d = new Date(t);
  const deadlineStart = new Date(d.getFullYear(), d.getMonth(), d.getDate() + deadlineDays).getTime();
  return new Date(Math.min(end, deadlineStart));
}

/**
 * Whether a banner snooze ending at `snoozedUntil` still holds at `now`: it
 * has not ended, and it does not reach past the start of the nearest
 * deadline day (a snooze saved before this rule could run two weeks over one).
 */
export function bannerSnoozeHolds(snoozedUntil, now, deadlineDays) {
  const until = snoozedUntil ? new Date(snoozedUntil).getTime() : NaN;
  const t = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(until) || until <= t) return false;
  if (deadlineDays == null || !Number.isFinite(deadlineDays) || deadlineDays < 0) return true;
  const d = new Date(t);
  const deadlineStart = new Date(d.getFullYear(), d.getMonth(), d.getDate() + deadlineDays).getTime();
  return until <= deadlineStart;
}
