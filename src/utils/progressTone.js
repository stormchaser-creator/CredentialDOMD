/**
 * Progress color, shared by the Home ring and the CME bars. Yellow says
 * caution and red says behind, and 97% is nearly done (owner, 2026-12-16), so
 * color turns green on the way up: red at 50 and below, yellow under 75, lime
 * under 90, a light green from 90, the app's green only when complete.
 *   done     complete, nothing open
 *   open     unanswered CME questions: never past lime, so never an all-clear
 *   overdue  something already expired: never past yellow
 * Returns [start, end] for a gradient; a bar uses the first.
 */
export function progressTone(percent, { done = false, open = false, overdue = false } = {}) {
  if (percent <= 50 && !done) return ["#ef4444", "#f87171"];
  if (overdue || (percent < 75 && !done)) return ["#f59e0b", "#fbbf24"];
  if (open || (percent < 90 && !done)) return ["#84cc16", "#a3e635"];
  return done ? ["#10b981", "#34d399"] : ["#22c55e", "#4ade80"];
}
