import { useEffect, useState } from "react";
import { BILLING_RETURN_DELAYS_MS, clearBillingReturn, membershipLanded, readBillingReturn, readJoinedReturn } from "../utils/billingReturn.js";
import { reportFunnelStep } from "../utils/funnelEvents.js";

/**
 * What the app tells a buyer back from Stripe (see utils/billingReturn.js).
 * Read once per page load. Null when there is nothing to say.
 *
 * `limitedLaunch` is useLimitedLaunchAccess's answer: its `access` decides
 * when the purchase has landed and its `refresh` asks for a fresh one.
 */
export function useBillingReturn(limitedLaunch, accountId, { win = globalThis.window, delays = BILLING_RETURN_DELAYS_MS } = {}) {
  const [state, setState] = useState(() => {
    const kind = limitedLaunch?.enabled ? readBillingReturn(win?.location?.search) : null;
    // joined: back from pay first sign-up, already settled (billingReturn.js).
    return kind ? { kind, joined: readJoinedReturn(win?.location?.search), phase: kind === "complete" ? "confirming" : "canceled", round: 0, dismissed: false } : null;
  });
  const access = limitedLaunch?.access ?? null;
  const landed = state?.kind === "complete" && membershipLanded(access);
  const refresh = limitedLaunch?.refresh;
  const ready = !!limitedLaunch?.enabled && !!accountId && typeof refresh === "function";
  // The return itself is a step of the signup funnel (utils/funnelEvents.js).
  useEffect(() => {
    if (state?.kind === "complete" || state?.kind === "canceled") reportFunnelStep(`billing_return_${state.kind}`);
  }, [state?.kind]);
  // Canceled has nothing to wait for; complete waits until the purchase shows.
  useEffect(() => {
    if (state?.kind === "canceled" || landed) clearBillingReturn(win);
  }, [state?.kind, landed, win]);
  // Settlement is terminal for this checkout. A later cancellation or access
  // refresh must not turn the old return into another pending purchase.
  useEffect(() => {
    if (landed) setState(current => current && current.phase !== "confirmed" ? { ...current, phase: "confirmed" } : current);
  }, [landed]);
  // A fresh membership answer on a short backoff until the webhook has landed.
  useEffect(() => {
    if (state?.kind !== "complete" || state.phase !== "confirming" || landed || !ready) return;
    const round = state.round;
    let stopped = false, timer = null, step = 0;
    const next = () => {
      if (stopped) return;
      if (step >= delays.length) {
        setState(current => current && current.round === round && current.phase === "confirming" ? { ...current, phase: "delayed" } : current);
        return;
      }
      timer = setTimeout(async () => {
        step += 1;
        try { await refresh(); } catch { /* The access hook reports its own failures. */ }
        next();
      }, delays[step]);
    };
    next();
    return () => { stopped = true; clearTimeout(timer); };
  }, [state, landed, ready, refresh, delays]);
  if (!state || (state.phase === "confirmed" && !landed)) return null;
  const phase = landed ? "confirmed" : state.phase;
  // Dismissing hides the notice. A completed Checkout still waiting to show
  // stays known (dismissed: true), so the page never asks a member who has
  // just paid to pay again (payFirstMode) and keeps saying it is being
  // confirmed; anything else dismissed has nothing more to say.
  if (state.dismissed && !(state.kind === "complete" && phase !== "confirmed")) return null;
  return {
    kind: state.kind,
    joined: state.joined === true,
    phase,
    dismissed: state.dismissed,
    // A beta holder's opt-in is charged at the beta's end, not at Checkout.
    // Unknown (null) until there is a fresh answer: a page loaded back from
    // Stripe has none yet, and a device's remembered one can be out of date.
    deferred: !access || access.needsRefresh === true ? null : access.freeBeta?.state === "active",
    retry: () => setState(current => current && { ...current, phase: "confirming", round: current.round + 1 }),
    dismiss: () => setState(current => current && { ...current, dismissed: true }),
  };
}
