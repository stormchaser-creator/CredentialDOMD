import { computeBilling, callDayOf, startedCoverageDays } from "./billing.js";
import { isArchived } from "./contractsForDate.js";

/**
 * Billing forecast: schedule future days per contract with an expected
 * dollar amount (defaulted from what each contract has actually paid per
 * day historically), project income forward, then reconcile each month
 * against what was really billed — over- or under-estimated, by how much.
 */

const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * date → billed dollars, from invoice line items and ANMG duty days, PLUS —
 * for time/stipend contracts — whatever the invoice engine would currently
 * bill for logged-but-not-yet-invoiced work. A day-rate contract's actual
 * still waits on its duty day / invoice (that engine is a separate one, see
 * DutyLog); a stipend/hourly day is real the moment it's logged, so once it
 * has passed it should read as billed even before an invoice goes out.
 */
export function actualByDate(data) {
  const map = {};
  for (const inv of data.invoices || []) {
    if (inv.kind === "expenses") continue;
    for (const l of inv.lines || []) {
      if (l.amount == null || !l.date) continue;
      map[l.date] = (map[l.date] || 0) + (parseFloat(l.amount) || 0);
    }
    if (!(inv.lines || []).length && inv.periodStart) {
      // legacy invoice without lines: lump on its period start
      map[inv.periodStart] = (map[inv.periodStart] || 0) + (parseFloat(inv.totalAmount) || 0);
    }
  }
  for (const d of data.dutyDays || []) {
    // Invoiced duty days already arrived via their invoice's per-day lines —
    // counting them again doubled ANMG's July.
    if (d.invoiceId) continue;
    if (d.date && parseFloat(d.amount) > 0) map[d.date] = (map[d.date] || 0) + parseFloat(d.amount);
  }
  const workLog = data.workLog || [];
  // Per facility, the call days a live (not archived) stipend contract's
  // coverage has started: the replacement of an archived agreement there.
  const liveCovered = new Map();
  for (const c of data.locumContracts || []) {
    if (isArchived(c) || c.payModel === "daily" || !((c.callStipend || 0) > 0)) continue;
    const key = c.facility || "";
    if (!liveCovered.has(key)) liveCovered.set(key, new Set());
    for (const d of startedCoverageDays(c)) liveCovered.get(key).add(d);
  }
  for (const c of data.locumContracts || []) {
    if (c.payModel === "daily") continue; // day-rate money lives in duty days, not here
    const all = workLog.filter(e => e.contractId === c.id);
    const unbilled = all.filter(e => !e.invoiceId);
    // Same call the invoice button makes (list = what's still unbilled,
    // allList = full history for the allowance math) — so this can never
    // show a number the real invoice wouldn't also produce.
    // An archived agreement (replaced by a new one) counts only work logged
    // under it: its coverage blocks must not sweep in a stipend day that its
    // replacement now covers (ticket de954247: an archived Sanford contract
    // added a phantom $3,000 to Nov 5).
    const dayFilter = isArchived(c) ? new Set(unbilled.map(callDayOf)) : null;
    if (dayFilter && dayFilter.size === 0) continue;
    const { lines } = computeBilling(c, unbilled, true, all, data.invoices || [], dayFilter);
    // Nor a second stipend for a day its replacement at the same facility
    // already covers: the work billed past the allowance still counts.
    const replaced = isArchived(c) ? liveCovered.get(c.facility || "") : null;
    for (const l of lines) {
      if (l.amount == null || !l.date) continue;
      const amount = replaced?.has(l.date) && l.kind === "stipendDay" && (l.stipend || 0) > 0 ? Math.max(0, l.amount - l.stipend) : l.amount;
      map[l.date] = (map[l.date] || 0) + amount;
    }
  }
  return map;
}

/** Per-contract average billed per worked day, from actuals; contract rates as fallback. */
export function contractDayAverage(data, contractId) {
  let sum = 0;
  const days = new Set();
  for (const inv of data.invoices || []) {
    if (inv.contractId !== contractId || inv.kind === "expenses") continue;
    for (const l of inv.lines || []) {
      if (l.amount == null || !l.date) continue;
      sum += parseFloat(l.amount) || 0;
      days.add(l.date);
    }
  }
  for (const d of data.dutyDays || []) {
    if (d.invoiceId) continue; // same dedupe as actualByDate
    if (d.contractId === contractId && parseFloat(d.amount) > 0 && d.date) {
      sum += parseFloat(d.amount);
      days.add(d.date);
    }
  }
  if (days.size > 0) return Math.round(sum / days.size);
  const c = (data.locumContracts || []).find(x => x.id === contractId);
  return parseFloat(c?.callStipend) || parseFloat(c?.dayRate) || 0;
}

/**
 * Month-by-month projection + reconciliation for a year.
 * Past months: scheduled estimate vs actual billed (delta = actual − est).
 * Future months: scheduled estimate only.
 * Projected year = actuals for past + estimates for today-forward.
 */
export function yearOutlook(scheduleDays, actuals, year, todayIso) {
  const months = [];
  let projectedYear = 0;
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${pad(m)}`;
    const sched = scheduleDays.filter(s => String(s.date || "").startsWith(key));
    const est = sched.reduce((t, s) => t + (parseFloat(s.expected) || 0), 0);
    // Distinct dates, not entries — one date can carry multiple contracts/entries.
    const days = new Set(sched.filter(s => s.kind !== "vacation").map(s => s.date)).size;
    const actual = Object.entries(actuals)
      .filter(([d]) => d.startsWith(key))
      .reduce((t, [, v]) => t + v, 0);
    const past = key < todayIso.slice(0, 7);
    const current = key === todayIso.slice(0, 7);
    // The year projection trusts reality where it exists: actuals through
    // today, estimates for days still ahead.
    if (past) projectedYear += actual;
    else if (current) {
      projectedYear += actual + sched
        .filter(s => s.date > todayIso)
        .reduce((t, s) => t + (parseFloat(s.expected) || 0), 0);
    } else projectedYear += est;
    months.push({
      key, est, actual, days, past: past || current,
      delta: est > 0 || actual > 0 ? actual - est : 0,
      hasData: est > 0 || actual > 0,
    });
  }
  return { months, projectedYear };
}

/**
 * Per-contract averages split by day type: call days (the "On-call" daily
 * totals) vs non-call days (orientation, sign-out, hourly work). A stipend
 * contract's call day is stipend + overage money; blending it with a $300 sign-out
 * produced estimates that matched nothing real.
 */
export function contractDayKindAverages(data, contractId) {
  const call = {}, other = {};
  for (const inv of data.invoices || []) {
    if (inv.contractId !== contractId || inv.kind === "expenses") continue;
    for (const l of inv.lines || []) {
      if (l.amount == null || !l.date) continue;
      const bucket = /on-call/i.test(l.label || "") ? call : other;
      bucket[l.date] = (bucket[l.date] || 0) + (parseFloat(l.amount) || 0);
    }
  }
  const avg = (m) => {
    const v = Object.values(m);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0;
  };
  return { callAvg: avg(call), dayAvg: avg(other) };
}
