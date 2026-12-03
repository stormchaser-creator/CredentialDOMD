import { reportError } from "../lib/errorReport.js";

// The steps between sign-up and payment, sent once per page each to the
// client event table (report-error, kind "info"), so a buyer who stops can be
// told apart from a page that stopped them. Before these, an unticked Continue
// tap, the price panel and the trip to Stripe were invisible: a hidden iPhone
// Continue bug would have looked exactly like a buyer who chose not to pay
// (signup review 2026-10-07).
//
// ID-free: the step, which offer and price phase was on screen, whether the
// account is pay-first, and the seconds since the page opened. Never a quote,
// session, checkout or Stripe id, an email, a name or a URL of our own. (The
// report carries the signed-in account and the page address like every
// client report; the page address never holds a Checkout id.)
export const FUNNEL_STEPS = Object.freeze({
  membership_page_shown: "Funnel: membership page shown",
  price_panel_shown: "Funnel: price shown",
  continue_tapped_unticked: "Funnel: Continue tapped before the box was ticked",
  checkout_redirected: "Funnel: sent to Stripe Checkout",
  billing_return_complete: "Funnel: back from Checkout, completed",
  billing_return_canceled: "Funnel: back from Checkout, canceled",
  // The one-step sign-up page (AuthPage, pay first), 2026-12-03: before
  // these the page reported nothing, so a Sign up that failed to start
  // looked exactly like a visitor who chose not to join.
  signup_page_shown: "Funnel: sign-up page shown",
  signup_terms_ticked: "Funnel: sign-up Terms ticked",
  signup_tapped_unticked: "Funnel: Sign up tapped before the box was ticked",
  signup_start_failed: "Funnel: Sign up did not open Checkout",
  signup_checkout_redirected: "Funnel: sign-up sent to Stripe Checkout",
});
// Why a sign-up start failed, as startSignup says it (never a server message).
const START_CODES = new Set(["terms", "disabled", "full", "unavailable", "busy"]);
const OFFERS = new Set(["core", "core_locum"]);
const PHASES = new Set(["founding", "earlybird", "standard"]);

const sent = new Set();
// The sign-up page's steps are also counted by the same-origin page counter
// (/api/pv, a fixed path per step, no identifiers), which a network that
// blocks supabase.co (where the step reports go) cannot block: the visitors
// the sign-up relay is for are counted too. Production pages only.
let counter = (path) => {
  try {
    const loc = globalThis.location;
    if (!loc || loc.protocol !== "https:" || loc.hostname !== "credentialdomd.com") return;
    globalThis.navigator?.sendBeacon?.("/api/pv", JSON.stringify({ p: path, r: "" }));
  } catch { /* counting never blocks */ }
};
/** Tests only: where the page counter goes. */
export function setFunnelCounter(fn) { counter = typeof fn === "function" ? fn : counter; }
let reporter = (message, extra) => reportError(message, "info", extra);
/** Tests only: where steps go, and a new page. */
export function setFunnelReporter(fn) { reporter = typeof fn === "function" ? fn : (message, extra) => reportError(message, "info", extra); sent.clear(); }

const pageSeconds = () => {
  try {
    const now = globalThis.performance?.now?.();
    return Number.isFinite(now) ? Math.round(now / 100) / 10 : null;
  } catch { return null; }
};

/** Once per page per step. Returns whether it was sent. */
export function reportFunnelStep(step, { offer, phase, payFirst, code } = {}) {
  if (!Object.hasOwn(FUNNEL_STEPS, step) || sent.has(step)) return false;
  sent.add(step);
  const extra = { event: `funnel_${step}`, step, pageSeconds: pageSeconds() };
  if (OFFERS.has(offer)) extra.offer = offer;
  if (PHASES.has(phase)) extra.phase = phase;
  if (typeof payFirst === "boolean") extra.payFirst = payFirst;
  if (START_CODES.has(code)) extra.code = code;
  try { reporter(FUNNEL_STEPS[step], extra); } catch { /* reporting never blocks */ }
  if (step.startsWith("signup_")) {
    const tail = step === "signup_start_failed" && START_CODES.has(code) ? `${step.slice(7)}-${code}` : step.slice(7);
    try { counter(`/app/signup/${tail.replace(/_/g, "-")}`); } catch { /* never blocks */ }
  }
  return true;
}
