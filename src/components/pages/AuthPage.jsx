import { reservedAuthHeights } from "../../utils/authLayout.js";
import { memo, useEffect, useRef, useState } from "react";
import { SignIn, useClerk, useSignIn, useSignUp } from "@clerk/clerk-react";
import { THEMES } from "../../constants/themes";
import { AsclepiusIcon } from "../shared/Icons";
import { SMS_SIGN_IN_ENABLED } from "../../utils/signInMethods";
import { loadAuthOffer } from "../../utils/authOffer";
import { SIGNUP_VALUE_LINE } from "../../content/membershipCopy.js";
import { sendAuthVisit } from "../../utils/visitBeacon";
import { watchChunkFailures, chunkRecoveryStep, CHUNK_RETRY_DELAY_MS } from "../../utils/chunkRecovery.js";
import { resolveChunkFailure } from "../../lib/errorReport.js";
import { PAY_FIRST_SIGNUP_ENABLED, PAY_FIRST_COPY, STATIC_SIGNUP_OFFER, readSigninLink, readSignupReturn, readStartSignup, startSignup } from "../../utils/payFirstSignup.js";
import PayFirstReturn from "./PayFirstReturn.jsx";
import { reportFunnelStep } from "../../utils/funnelEvents.js";
import { reportError } from "../../lib/errorReport.js";
import { inlineLinkTap } from "../shared/actionButton.js";

/**
 * Auth landing page — wraps Clerk's unified <SignIn withSignUp /> component
 * inside the CredentialDOMD shell (logo, brand chrome, footer).
 *
 * Clerk owns email+password, magic links, OAuth, password reset, and account
 * verification. This file provides the brand wrapper and maps old entry links
 * to the same flow without rewriting Clerk verification routes.
 *
 * Routing: the app is served at /app/ on gh-pages and has no React Router,
 * so we use Clerk's `routing="hash"` mode which keeps everything inside the
 * URL hash (#/factor-one, #/verify-email, etc.) instead of mutating paths.
 */
// Social (Google) sign-in only works on a *production* Clerk instance.
// On a dev instance (pk_test_…), OAuth routes through Clerk's shared proxy at
// clerk.shared.lcl.dev, which cannot hand a session back to credentialdomd.com —
// the user authenticates on Google's side but never gets signed in here.
// Gate on the key type so the button hides itself on dev keys and reappears
// automatically once the pk_live_ key ships. Cutover steps: PRODUCTION-CUTOVER.md.
const IS_DEV_CLERK_INSTANCE =
  (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ?? "").startsWith("pk_test_");
// Only these old app-owned markers are aliases. Provider routes such as
// #/verify-email and #/factor-one belong to Clerk and must stay untouched.
const isLegacyEntry = hash => hash === "#sign-in" || hash === "#sign-up";


const HIDE_SOCIAL_ELEMENTS = IS_DEV_CLERK_INSTANCE
  ? {
      socialButtons: { display: "none" },
      socialButtonsRoot: { display: "none" },
      socialButtonsBlockButton: { display: "none" },
      socialButtonsIconButton: { display: "none" },
      dividerRow: { display: "none" },
    }
  : {};

// Clerk's prebuilt sign-in turns "Email me a sign-in code instead" into a
// two-step trip: the link opens a "Sign in another way" list, and the code is
// only sent after a second tap on "Email a code to ...". Physicians expect
// one tap. So: when that link is tapped, arm a short window; when the list
// renders inside it, press the email-code option for them. The list is
// still reachable the normal way (a tap that did not come from that link
// leaves it alone), so nothing is lost if Clerk adds other methods.
const CODE_LINK_TEXT = "Email me a sign-in code instead";
const CODE_OPTION_PREFIX = "Email a code to";
function useOneTapEmailCode(containerRef, enabled) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || !enabled) return undefined;
    let armedUntil = 0;
    const onClick = (e) => {
      const el = e.target instanceof Element ? e.target.closest("button, a") : null;
      if (el && (el.textContent || "").trim() === CODE_LINK_TEXT) armedUntil = Date.now() + 4000;
    };
    const tryAdvance = () => {
      if (Date.now() > armedUntil) return;
      const btn = Array.from(root.querySelectorAll("button")).find(b => (b.textContent || "").trim().startsWith(CODE_OPTION_PREFIX));
      if (btn) { armedUntil = 0; btn.click(); }
    };
    const mo = new MutationObserver(tryAdvance);
    mo.observe(root, { childList: true, subtree: true });
    root.addEventListener("click", onClick, true);
    return () => { mo.disconnect(); root.removeEventListener("click", onClick, true); };
  }, [containerRef, enabled]);
}

// Clerk 5.128.0's <SignIn withSignUp routing="hash"> can leave the client with
// a successful sign-in or sign-up (status === "complete" + createdSessionId)
// that it never activates: the widget keeps spinning. Verified live on
// 2026-10-20: attemptFirstFactor returned complete + sess_... but
// Clerk.session stayed null until something called setActive. This safety-net
// watches both resources and activates the session the widget has already
// created. A no-op when the widget behaves correctly (session already set).
function SessionActivationGuard() {
  const clerk = useClerk();
  const { isLoaded: siLoaded, signIn } = useSignIn();
  const { isLoaded: suLoaded, signUp } = useSignUp();
  const createdSessionId =
    (siLoaded && signIn?.status === "complete" && signIn.createdSessionId) ||
    (suLoaded && signUp?.status === "complete" && signUp.createdSessionId) ||
    null;
  const activeSessionId = clerk?.session?.id || null;
  useEffect(() => {
    if (!clerk || !createdSessionId) return;
    if (activeSessionId === createdSessionId) return;
    clerk.setActive({ session: createdSessionId }).catch((err) => {
      console.warn("Clerk fallback setActive failed:", err?.message || err);
    });
  }, [clerk, createdSessionId, activeSessionId]);
  return null;
}

function AuthPage() {
  // Delay the widget for an old app-owned marker until it is normalized, so
  // Clerk never mounts on an unsupported route. Normal provider steps mount as-is.
  const [entry, setEntry] = useState(() => ({ ready: !isLegacyEntry(window.location.hash), version: 0 }));
  const widgetRef = useRef(null);
  useOneTapEmailCode(widgetRef, entry.ready && !SMS_SIGN_IN_ENABLED);
  const T = THEMES.light;
  // Live public offer, or null. Null renders the screen exactly as it was.
  // Undefined while it loads: its room is kept, empty.
  const [offer, setOffer] = useState(undefined);
  const reserved = reservedAuthHeights(globalThis.window?.innerWidth);
  useEffect(() => { sendAuthVisit(); }, []);
  // A Clerk script chunk lost on the way (2026-10-10, "Loading chunk 1192
  // failed" on an iPhone): the form never mounted and the screen stayed
  // empty. Mounting it again fetches the chunk again; a second failure, or
  // one after the form is up, shows a way out instead (utils/chunkRecovery.js).
  const [chunkNotice, setChunkNotice] = useState(false);
  const chunkFailures = useRef(0);
  // The error reporter holds the failure until this screen says how it ended
  // (lib/errorReport.js): "fixed" once the remounted form shows a field (Clerk
  // mounts it a moment later, so it is watched for), "failed" with the notice.
  useEffect(() => {
    let timer;
    let watching = null;
    const fieldShown = () => !!widgetRef.current?.querySelector?.("input, textarea, select");
    const stopWatching = () => { watching?.disconnect(); watching = null; };
    const showNotice = () => { stopWatching(); setChunkNotice(true); resolveChunkFailure("failed"); };
    const watchForForm = () => {
      const root = widgetRef.current;
      if (!root || typeof MutationObserver !== "function") return;
      stopWatching();
      watching = new MutationObserver(() => { if (fieldShown()) { stopWatching(); resolveChunkFailure("fixed"); } });
      watching.observe(root, { childList: true, subtree: true });
    };
    const stop = watchChunkFailures(() => {
      chunkFailures.current += 1;
      if (chunkRecoveryStep(chunkFailures.current, fieldShown()) === "remount") {
        clearTimeout(timer);
        timer = setTimeout(() => {
          // The provider can finish loading while this delay is pending.
          // Keep a newly visible form and anything the visitor has entered.
          if (fieldShown()) showNotice();
          else { setEntry(previous => ({ ready: true, version: previous.version + 1 })); watchForForm(); }
        }, CHUNK_RETRY_DELAY_MS);
      } else { clearTimeout(timer); showNotice(); }
    });
    return () => { clearTimeout(timer); stopWatching(); stop(); };
  }, []);
  const retryForm = () => { setChunkNotice(false); setEntry(previous => ({ ready: true, version: previous.version + 1 })); };
  useEffect(() => {
    let alive = true;
    loadAuthOffer({ supabaseUrl: import.meta.env?.VITE_SUPABASE_URL }).then(o => { if (alive) setOffer(o); });
    return () => { alive = false; };
  }, []);

  // One step, pay first sign-up (utils/payFirstSignup.js). Build flag off:
  // the screen is exactly as before. On: Sign up is the only way to a new
  // account (Terms tick here, then Checkout for email and card; the account
  // is made after payment), and the Clerk form only ever signs in. There is
  // no account-first fallback: a paused offer or a refused start says sign up
  // is not open, and Log in still works for members.
  const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL;
  // One state object: { closed, starting, error, showLogIn, terms }.
  const [pf, setPf] = useState(() => ({}));
  const payFirst = PAY_FIRST_SIGNUP_ENABLED;
  // Back from a pay-first Checkout, or an emailed sign-in link (sent only
  // once the owner approves it): either way the return screen signs in.
  const signupSession = payFirst ? readSignupReturn(window.location.search) : null;
  const signinLink = payFirst ? readSigninLink(window.location.search) : null;
  const signupReturn = signupSession || signinLink;
  const { starting, error: startError, showLogIn, terms, closed } = pf;
  const setShowLogIn = value => setPf(previous => ({ ...previous, showLogIn: value }));
  // /app/?start=signup (every Sign up on the site): the sign-up-and-pay page,
  // with the Log in form folded away until asked for.
  const signUpPage = payFirst && !signupReturn && readStartSignup(window.location.search);
  // A live offer with its price line, or none yet (loading, slow, failed):
  // the static founding text stands in (payFirstSignup.STATIC_SIGNUP_OFFER) and
  // the server refuses after the press if it must. Only a live offer that is
  // paused or full (no price line), or the server's own "not open", closes it.
  const liveClosed = !!offer && !offer.action;
  const signUpOffered = payFirst && !closed && !liveClosed;
  const shownOffer = offer || (signUpOffered && !signupReturn ? STATIC_SIGNUP_OFFER : null);
  const signInOnly = payFirst;
  // Each step once per page (utils/funnelEvents.js), ID-free.
  // Shown: only once the Sign up button itself is on screen and the offer
  // fetch has settled (live, or failed and the static text stands in), so a
  // page whose live offer comes back paused is not counted while loading.
  const offerSettled = offer !== undefined;
  useEffect(() => { if (signUpPage && signUpOffered && offerSettled) reportFunnelStep("signup_page_shown", { payFirst: true }); }, [signUpPage, signUpOffered, offerSettled]);
  const beginSignup = async () => {
    if (starting) return;
    if (!terms) { reportFunnelStep("signup_tapped_unticked", { payFirst: true }); setPf(previous => ({ ...previous, error: PAY_FIRST_COPY.termsNeeded })); return; }
    setPf(previous => ({ ...previous, starting: true, error: null }));
    const r = await startSignup({ supabaseUrl, termsAccepted: terms === true });
    if (r.url) { reportFunnelStep("signup_checkout_redirected", { payFirst: true }); window.location.assign(r.url); return; }
    reportFunnelStep("signup_start_failed", { payFirst: true, code: r.error });
    // A start the server or network refused is a fault, not a choice: an
    // error report opens a client-error ticket (a paused offer is not one).
    if (r.error === "unavailable") { try { reportError("Sign up did not open Checkout (unavailable)", "error", { event: "signup_start_unavailable" }); } catch { /* never blocks */ } }
    setPf(previous => ({ ...previous, starting: false,
      ...(r.error === "disabled" ? { closed: true, error: null }
        : { error: r.error === "terms" ? PAY_FIRST_COPY.termsNeeded : r.error === "full" ? PAY_FIRST_COPY.full : PAY_FIRST_COPY.unavailable }) }));
  };
  const formHidden = (!!signupReturn || signUpPage) && !showLogIn;

  useEffect(() => {
    const onHashChange = () => {
      if (isLegacyEntry(window.location.hash)) {
        history.replaceState(history.state, "", window.location.pathname + window.location.search);
        // replaceState emits no hashchange. A fresh widget deterministically
        // resets Clerk even if its router observed the old entry marker first.
        setEntry(previous => ({ ready: true, version: previous.version + 1 }));
      } else {
        setEntry(previous => previous.ready ? previous : { ...previous, ready: true });
      }
    };
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return (
    <div style={{
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      backgroundColor: T.bg,
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      padding: "24px 20px",
    }}>
      <div className="cmd-fade-in" style={{ width: "100%", maxWidth: 440 }}>
        {/* Logo + App Name */}
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ margin: "0 auto 16px", width: 64, height: 64 }}>
            <AsclepiusIcon size={64} alt="" />
          </div>
          <h1 style={{
            fontSize: 24, fontWeight: 800, color: T.text,
            margin: "0 0 4px", letterSpacing: "-0.02em",
          }}>
            Credential<span style={{ color: T.accent }}>DOMD</span>
          </h1>
          <p style={{ fontSize: 14, color: T.textMuted, margin: 0, fontWeight: 500 }}>
            Credentials for DOs, MDs, NPs and PAs
          </p>
        </div>

        {offer === undefined && !shownOffer && <div data-auth-offer-reserved="" aria-hidden="true" style={{ margin: "0 0 14px", minHeight: reserved.offer }} />}
        {shownOffer && (
          <div data-auth-offer {...(shownOffer.fallback ? { "data-auth-offer-static": "" } : {})} style={{
            margin: "0 0 14px", padding: "12px 14px", borderRadius: 12, textAlign: "center",
            border: `1px solid ${T.accent}`, backgroundColor: T.card, minHeight: reserved.offer, boxSizing: "border-box",
          }}>
            {shownOffer.action && <p data-auth-offer-action="" style={{ margin: "0 0 4px", fontSize: 17, fontWeight: 800, color: T.text, lineHeight: 1.3 }}>{shownOffer.action}</p>}
            {/* What the membership does for a renewal, under the price (owner, 2026-12-03:
                about 19 reached this page from 11-24 to 12-03 and none started). */}
            {(shownOffer.action || shownOffer.fallback) && <p data-auth-offer-value="" style={{ margin: "0 0 6px", fontSize: 13.5, color: T.text, lineHeight: 1.45 }}>{SIGNUP_VALUE_LINE}</p>}
            <p style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: T.text, lineHeight: 1.4 }}>{shownOffer.headline}</p>
            {/* The annual amount and that it renews, before an account is made (funnel 2026-10-14). */}
            {shownOffer.renewal && <p data-auth-offer-renewal="" style={{ margin: "4px 0 0", fontSize: 12.5, color: T.text, lineHeight: 1.5 }}>{shownOffer.renewal}</p>}
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>{shownOffer.status}</p>
            {signUpOffered && !signupReturn && (
              <>
                <label data-pay-first-terms="" style={{ display: "flex", gap: 10, alignItems: "flex-start", margin: "12px 0 0", textAlign: "left", fontSize: 13.5, color: T.text, lineHeight: 1.5, cursor: "pointer" }}>
                  <input type="checkbox" checked={terms === true} disabled={starting}
                    onChange={e => { const ticked = e.target.checked; if (ticked) reportFunnelStep("signup_terms_ticked", { payFirst: true }); setPf(previous => ({ ...previous, terms: ticked, error: null })); }}
                    style={{ width: 20, height: 20, margin: "1px 0 0", flex: "none", accentColor: T.accent }} />
                  <span>{PAY_FIRST_COPY.termsBefore}<a href="/terms" target="_blank" rel="noopener" style={{ color: T.accent, fontWeight: 700, ...inlineLinkTap }}>{PAY_FIRST_COPY.termsLink}</a>{PAY_FIRST_COPY.termsAfter}</span>
                </label>
                <button type="button" data-pay-first-signup="" onClick={beginSignup} disabled={starting} style={{
                  marginTop: 12, width: "100%", minHeight: 48, padding: "12px 16px", borderRadius: 10, border: "none",
                  background: T.accent, color: "#fff", fontWeight: 800, fontSize: 16, fontFamily: "inherit", cursor: starting ? "default" : "pointer", opacity: starting ? 0.8 : 1,
                }}>{starting ? PAY_FIRST_COPY.starting : PAY_FIRST_COPY.signUp}</button>
                {startError && <p data-pay-first-error="" role="alert" style={{ margin: "8px 0 0", fontSize: 13, color: T.text, lineHeight: 1.5 }}>{startError}</p>}
              </>
            )}
          </div>
        )}
        {payFirst && !signupReturn && !signUpOffered && (offer !== undefined || closed) && (
          <p data-pay-first-closed="" role="status" style={{ margin: "0 0 14px", fontSize: 13.5, color: T.text, lineHeight: 1.5, textAlign: "center" }}>{PAY_FIRST_COPY.closed}</p>
        )}
        {signupReturn && (
          <PayFirstReturn sessionId={signupSession} linkTicket={signinLink} supabaseUrl={supabaseUrl} onLogIn={() => setShowLogIn(true)} T={T} />
        )}
        {payFirst && !signupReturn ? (
          <p data-pay-first-login-heading="" style={{ margin: "0 0 16px", color: T.textMuted, fontSize: 13, lineHeight: 1.6, textAlign: "center" }}>
            {PAY_FIRST_COPY.alreadyMember}{" "}
            {formHidden
              ? <button type="button" data-pay-first-show-login="" onClick={() => setShowLogIn(true)} style={{ border: "none", background: "none", padding: "8px 4px", minHeight: 44, color: T.accent, fontWeight: 700, fontSize: 13, fontFamily: "inherit", cursor: "pointer", textDecoration: "underline" }}>{PAY_FIRST_COPY.logIn}</button>
              : <strong style={{ color: T.text }}>{PAY_FIRST_COPY.logIn}</strong>}
          </p>
        ) : !signupReturn && (
          <p style={{ margin: "0 0 16px", color: T.textMuted, fontSize: 13, lineHeight: 1.6, textAlign: "center" }}>
            Already have an account? Use the same email address.
          </p>
        )}

        {chunkNotice && (
          <div data-auth-chunk-notice="" role="alert" style={{ margin: "0 0 14px", padding: "12px 14px", borderRadius: 12, border: `1px solid ${T.border}`, backgroundColor: T.card, textAlign: "center" }}>
            <p style={{ margin: "0 0 10px", fontSize: 14, color: T.text, lineHeight: 1.5 }}>Part of the sign in form did not load. Check your connection, then try again.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              <button type="button" onClick={retryForm} style={{ minHeight: 44, padding: "10px 16px", borderRadius: 10, border: "none", background: T.accent, color: "#fff", fontWeight: 700, fontSize: 15, fontFamily: "inherit", cursor: "pointer" }}>Try again</button>
              <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 44, padding: "10px 16px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.card, color: T.text, fontWeight: 600, fontSize: 15, fontFamily: "inherit", cursor: "pointer" }}>Reload page</button>
            </div>
          </div>
        )}
        {/* Clerk widget */}
        <div ref={widgetRef} data-auth-widget="" style={{ display: formHidden ? "none" : "flex", justifyContent: "center", minHeight: formHidden ? 0 : reserved.widget }}>
          <SessionActivationGuard />
          {entry.ready && (
            <SignIn
              key={`${entry.version}:${signInOnly ? "in" : "up"}`}
              routing="hash"
              // Pay first: accounts are made only after payment, so the form
              // only signs in, always (the database refuses a new unpaid
              // profile too: 20261124120000). Login first (flag off): as before.
              withSignUp={!signInOnly}
              signUpFallbackRedirectUrl="/app/"
              fallbackRedirectUrl="/app/"
              appearance={{
                elements: {
                  rootBox: { width: "100%", minWidth: 0 },
                  // Match the offer column; Clerk otherwise keeps a 400px card aligned left.
                  cardBox: { width: "100%", maxWidth: "100%", minWidth: 0, marginInline: "auto", boxSizing: "border-box" },
                  ...HIDE_SOCIAL_ELEMENTS,
                  card: {
                    width: "100%", maxWidth: "100%", margin: 0, boxSizing: "border-box",
                    backgroundColor: T.card,
                    border: `1px solid ${T.border}`,
                    boxShadow: T.shadow2,
                    borderRadius: 16,
                  },
                  // Keep the alternate sign-in method easy to find.
                  alternativeMethodsBlockButton: { width: "100%", justifyContent: "center", padding: "10px 12px", borderRadius: 10, border: `1px solid ${T.accent}`, fontWeight: 700 },
                  footerActionLink: { fontWeight: 700 },
                  // Pay first: hide Clerk's "Don't have an account? Sign up";
                  // our own Sign up (offer box, /app/?start=signup) is the way in.
                  ...(signInOnly ? { footerAction: { display: "none" } } : {}),
                },
                variables: {
                  colorPrimary: "#10b981",
                  colorText: T.text,
                  colorBackground: T.card,
                  borderRadius: "12px",
                },
              }}
            />
          )}
        </div>
        {signInOnly && offer !== undefined && !formHidden && (
          <p data-pay-first-just-paid="" style={{ margin: "12px 0 0", color: T.textMuted, fontSize: 13, lineHeight: 1.6, textAlign: "center" }}>
            {PAY_FIRST_COPY.justPaid}
          </p>
        )}

        {/* Footer */}
        <div style={{
          textAlign: "center", marginTop: 24,
          fontSize: 12, color: T.textDim, lineHeight: 1.5,
        }}>
          Your data is encrypted and stored securely.
          <br />
          CredentialDOMD v2.3
        </div>
      </div>
    </div>
  );
}

export default memo(AuthPage);
