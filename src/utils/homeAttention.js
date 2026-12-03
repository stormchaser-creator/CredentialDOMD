// Home is about what needs to be done (owner, 2026-12-03: "CME should only
// show up on the home page if it needs attention"). A CME state card, a
// board card or a certification card is on Home only while it asks the
// member for something; one that is met, or that only waits on rules the
// app has not verified, lives on the CME page alone.
//
// Extensions spelled out so pure-node test scripts can import this module.
import { boardTasksFor } from "./boardTasks.js";
import { daysUntilDate } from "./dateDays.js";

/**
 * A state (or PA/NP licence) CME card needs attention while it is not fully
 * met: hours, Category 1, a topic or MATE short, or a rule that applies only
 * if the physician confirms it (assessmentStatus "needs-confirmation"); or,
 * met or not, while the CME cycle start typed on the license falls on or
 * after the renewal date and was not used (a record to fix).
 */
export function stateCmeNeedsAttention(comp) {
  return !!comp && (comp.fullyCompliant !== true || !!comp.cycleStartIgnored);
}

/**
 * A board step that asks something of the physician now: its date passed
 * with no mark ("unconfirmed"), or it is due inside the reminder lead window
 * (the steps the bell alerts, plus a first-tracked step that is only asked).
 */
function stepNeedsAttention(t, lead) {
  if (t.status === "unconfirmed") return true;
  return t.status === "due" && t.daysLeft != null && t.daysLeft >= 0 && t.daysLeft <= lead;
}

const within = (days, lead) => days != null && days <= lead;

/**
 * A PA or NP certification card (src/utils/certCompliance.js) asks the
 * member for something when: credits are short ("needs-hours"); a date or
 * answer it needs is missing (its assessment starts "Add ": the expiration
 * date, NCC's CCA date and plan total); a question on the card is open
 * (AANPCB practice hours, ANCC professional development); or an exam it
 * names is due inside the reminder window (AANPCB exam route, NCCPA PANRE),
 * or its year is not on file. A card waiting only on rules the app has not
 * verified (AANPCB's accepted list, PNCB, AACN) asks nothing.
 */
function certNeedsAttention(b, lead, now) {
  if (b.status === "needs-hours") return true;
  if (/^Add /.test(b.assessment || "")) return true;
  if (b.route === "Exam") return within(b.daysLeft, lead);
  if (b.practiceHours && b.practiceHours.answer == null) return true;
  if (b.body === "ANCC" && b.required != null && b.development == null) return true;
  if (b.exam) {
    const year = /by Dec 31, (\d{4})$/.exec(b.exam)?.[1];
    if (!year) return true; // "Add the year your exam is due"
    return within(daysUntilDate(`${year}-12-31`, now), lead);
  }
  return false;
}

/**
 * A Board Certification card needs attention while its credit target is
 * short, a board step needs an answer, or the AOA valid-thru date (the
 * certificate's expiration) is not on file: Home's missing-date banner
 * leaves an app-made board record to this card (lifecycle.awaitsBoardDate).
 * A card with no verified target (required null) asks nothing on that
 * account; its steps still can. A PA or NP certification card (`body`):
 * certNeedsAttention.
 */
export function boardNeedsAttention(data, b, lead, now = new Date()) {
  if (!b || b.followsParent) return false;
  if (b.body) return certNeedsAttention(b, lead, now);
  if (b.required != null && !b.met) return true;
  const info = boardTasksFor(data, b, now);
  if (!info) return false;
  return !!info.validThru?.askDate || info.tasks.some(t => stepNeedsAttention(t, lead));
}
