// One step, pay first sign-up (owner decision 2026-11-20): Sign up opens
// Stripe Checkout at once, and the account is made from the email paid with
// (supabase/functions/_shared/payFirstSignup.mjs). Off unless this build has
// VITE_PAY_FIRST_SIGNUP_ENABLED and the database has pay_first_signup_enabled.
// Without the build flag the sign-in screen is login first, exactly as before.
// With it, the Clerk form only ever signs in: there is no account-first
// fallback (owner, 2026-11-24: "should be reconciled into one step"), and a
// refused start says sign up is not open.

export const PAY_FIRST_SIGNUP_ENABLED = import.meta.env?.VITE_PAY_FIRST_SIGNUP_ENABLED === "true";

const START_PATH = "/functions/v1/public-signup-checkout";
const STATUS_PATH = "/functions/v1/public-signup-status";
// The same calls through our own domain (cloudflare/credentialdomd-api):
// hospital IT filters and content blockers kill requests to supabase.co, so
// a browser that cannot reach it at all tries these instead. Only then: a
// request that never left the browser cannot have started a Checkout, and
// the direct call keeps the visitor's own address for the per-address limit.
export const RELAY_START_PATH = "/api/signup-checkout";
export const RELAY_STATUS_PATH = "/api/signup-status";
// The secret only this browser holds for a Checkout it started: its sha256
// goes to the server at start, the secret itself only with the status ask.
const NONCE_PREFIX = "credentialdomd.payFirst.";
const LATEST_KEY = "credentialdomd.payFirst.latest";

/** How long the return screen waits before offering Log in (about 60 s). */
export const PAY_FIRST_RETURN_DELAYS_MS = Object.freeze([0, 1000, 2000, 3000, 5000, 8000, 13000, 13000, 15000]);

export const PAY_FIRST_COPY = Object.freeze({
  signUp: "Sign up",
  logIn: "Log in",
  alreadyMember: "Already a member?",
  justPaid: "Just paid? Log in with the email you used at checkout.",
  starting: "Opening secure checkout...",
  settingUp: "Setting up your account...",
  // This page keeps asking while it stays open, so "keep trying" is true here.
  stillSettingUp: "Still setting up. We'll keep trying. You can log in with the email you used at checkout.",
  // needs_owner (state "delayed"): nothing retries it but the owner, so no
  // "keep trying". The account is checked by hand; the email code works once it opens.
  delayed: "Your account needs a check by our team before it opens. Log in later with the email you used at checkout.",
  logInWithCheckoutEmail: "Log in with the email you used at checkout.",
  alreadyHaveMembership: "You already have a membership. Log in.",
  // The existing "temporarily full" status line (public/membership-offer.js), first sentence.
  full: "Founding checkout is temporarily unavailable.",
  unavailable: "Sign up did not open. Try again in a minute.",
  closed: "Sign up is not open right now. Try again soon.",
  // The Terms tick, on this page (not in Stripe): "I agree to the Terms and the renewal terms above."
  termsBefore: "I agree to the ",
  termsLink: "Terms",
  termsAfter: " and the renewal terms above.",
  termsNeeded: "Tick the box to agree to the Terms first.",
});

// The offer box while the live offer (utils/authOffer.js) is loading, slow or
// unreadable: the site's own static founding text (public/membership-offer.js
// FALLBACK), so Sign up is never hidden by a network hiccup.
// public-signup-checkout is the real gate (signup_disabled, founding_full,
// and the price checked against Stripe), and Checkout shows the amount
// before anything is paid, so the renewal line names no amount the server
// might not honor. A live offer replaces it; a paused or full one closes Sign up.
export const STATIC_SIGNUP_OFFER = Object.freeze({
  headline: "Founding Credential: $99/year while Founder spots last, Practice included while you are a member",
  renewal: "Billed once a year while this subscription remains active. Checkout shows the amount before you pay. Cancel before renewal to avoid the next annual charge.",
  status: "Your offer is confirmed before payment. Your account opens when payment completes, with our 100% money back guarantee.",
  fallback: true,
});

/** The Checkout a return names (/app/?signup=cs_...), or null. */
export function readSignupReturn(search) {
  try {
    const value = new URLSearchParams(typeof search === "string" ? search : "").get("signup");
    return typeof value === "string" && /^cs_[A-Za-z0-9_]{1,250}$/.test(value) ? value : null;
  } catch { return null; }
}

/** The one-use token of an emailed sign-in link (/app/?signin=...), or null. Sent only once the owner turns that email on. */
export function readSigninLink(search) {
  try {
    const value = new URLSearchParams(typeof search === "string" ? search : "").get("signin");
    return typeof value === "string" && /^[A-Za-z0-9._-]{20,4096}$/.test(value) ? value : null;
  } catch { return null; }
}

/** The address with a sign-in token taken out (it is single use either way). */
export function withoutSigninLink({ pathname = "/", search = "", hash = "" } = {}) {
  const params = new URLSearchParams(search);
  params.delete("signin");
  const rest = params.toString();
  return `${pathname}${rest ? `?${rest}` : ""}${hash || ""}`;
}

/** /app/?start=signup: every site Sign up opens the sign-up-and-pay page (Terms tick, then Checkout). */
export function readStartSignup(search) {
  try { return new URLSearchParams(typeof search === "string" ? search : "").get("start") === "signup"; } catch { return false; }
}

/**
 * The address after a pay-first return: the signup parameter becomes
 * billing=joined. The account and membership are already settled, so the
 * notice says so in one line and offers the first license (billingReturn.js).
 * Everything else stays.
 */
export function afterSignupReturn({ pathname = "/", search = "", hash = "" } = {}) {
  const params = new URLSearchParams(search);
  params.delete("signup");
  params.delete("start");
  params.set("billing", "joined");
  return `${pathname}?${params.toString()}${hash || ""}`;
}

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function makeNonce(cryptoImpl = globalThis.crypto) {
  return base64url(cryptoImpl.getRandomValues(new Uint8Array(32)));
}
export async function nonceDigest(nonce, cryptoImpl = globalThis.crypto) {
  const buf = await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(nonce));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function keep(storage, signupId, nonce) {
  try {
    storage.setItem(`${NONCE_PREFIX}${signupId}`, nonce);
    storage.setItem(LATEST_KEY, signupId);
  } catch { /* Without it, the payer logs in with the email code instead. */ }
}
/** The nonce for the Checkout this browser started last, or null. */
export function keptNonce(storage = globalThis.localStorage) {
  try {
    const id = storage?.getItem(LATEST_KEY);
    return id ? storage.getItem(`${NONCE_PREFIX}${id}`) : null;
  } catch { return null; }
}
export function forgetNonce(storage = globalThis.localStorage) {
  try {
    const id = storage?.getItem(LATEST_KEY);
    if (id) storage.removeItem(`${NONCE_PREFIX}${id}`);
    storage?.removeItem(LATEST_KEY);
  } catch { /* Nothing kept. */ }
}

/**
 * POST to the function; when the browser cannot reach supabase.co at all (a
 * network error, not an answer and not a timeout), the same body through the
 * same-origin relay. `relayPath` null: no relay (no page origin).
 */
async function postWithRelay(url, relayPath, body, fetchImpl) {
  try {
    return await post(url, body, fetchImpl);
  } catch (e) {
    if (e?.name === "AbortError" || !relayPath) throw e;
    const origin = globalThis.location?.origin;
    if (!origin || !/^https:\/\//.test(origin)) throw e;
    const r = await post(new URL(relayPath, origin).href, body, fetchImpl);
    // No relay on this host (a preview or the QA lab): the original failure.
    if (r.status === 404) throw e;
    return r;
  }
}

async function post(url, body, fetchImpl, timeoutMs = 15000) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller?.signal });
    let data = null;
    try { data = await response.json(); } catch { /* Not JSON. */ }
    return { status: response.status, data };
  } finally { if (timer) clearTimeout(timer); }
}

/**
 * Sign up: hold a place and open Checkout, only once the Terms box on this
 * page is ticked. { url } to go to, or { error }: "terms" (not ticked),
 * "disabled" (sign up is not open), "full", or "unavailable".
 */
export async function startSignup({ supabaseUrl, termsAccepted = false, fetchImpl = globalThis.fetch, storage = globalThis.localStorage, cryptoImpl = globalThis.crypto } = {}) {
  try {
    if (termsAccepted !== true) return { error: "terms" };
    if (!supabaseUrl) return { error: "disabled" };
    const nonce = makeNonce(cryptoImpl);
    const { status, data } = await postWithRelay(new URL(START_PATH, supabaseUrl).href, RELAY_START_PATH, { nonceDigest: await nonceDigest(nonce, cryptoImpl), terms: "accepted" }, fetchImpl);
    if (status === 200 && typeof data?.url === "string" && /^https:\/\/checkout\.stripe\.com\//.test(data.url) && /^[0-9a-f-]{36}$/.test(data.signupId || "")) {
      keep(storage, data.signupId, nonce);
      return { url: data.url };
    }
    if (data?.error === "signup_disabled") return { error: "disabled" };
    if (data?.error === "terms_required") return { error: "terms" };
    if (data?.error === "founding_full") return { error: "full" };
    // A limit or a busy moment, not a fault: the same words, but no ticket.
    if (status === 429) return { error: "busy" };
    return { error: "unavailable" };
  } catch { return { error: "unavailable" }; }
}

/**
 * The paying browser's question after Checkout: { state } of ready (with a
 * one-use ticket), setting_up, login, already_member, delayed, or unknown.
 */
export async function signupStatus({ supabaseUrl, sessionId, nonce, fetchImpl = globalThis.fetch } = {}) {
  try {
    if (!supabaseUrl || !sessionId || !nonce) return { state: "login" };
    const { status, data } = await postWithRelay(new URL(STATUS_PATH, supabaseUrl).href, RELAY_STATUS_PATH, { sessionId, nonce }, fetchImpl);
    if (status === 200 && data?.state === "ready" && typeof data.ticket === "string" && data.ticket) return { state: "ready", ticket: data.ticket };
    if ([200, 202].includes(status) && ["setting_up", "login", "already_member", "delayed"].includes(data?.state)) return { state: data.state };
    // Not this browser's Checkout, or none: the email code is the way in.
    if ([403, 404].includes(status)) return { state: "login" };
    return { state: "setting_up" };
  } catch { return { state: "setting_up" }; }
}

/** Sign in with the one-use ticket (Clerk Core 2: signIn.create, then setActive). True when signed in. */
export async function signInWithTicket({ signIn, setActive, ticket }) {
  try {
    const attempt = await signIn.create({ strategy: "ticket", ticket });
    if (attempt?.status !== "complete" || !attempt.createdSessionId) return false;
    await setActive({ session: attempt.createdSessionId });
    return true;
  } catch { return false; }
}

const PROVED_KEY = "credentialdomd.payFirst.proved.";
/**
 * After any sign-in: lets the server turn docs@ on for an account made from a
 * Checkout email once this is not the instant sign-in (the server decides).
 * Once per session; best effort.
 */
export async function proveEmailOnce({ supabaseUrl, sessionId, getToken, fetchImpl = globalThis.fetch, storage = globalThis.sessionStorage } = {}) {
  try {
    if (!PAY_FIRST_SIGNUP_ENABLED || !supabaseUrl || !sessionId || storage?.getItem(`${PROVED_KEY}${sessionId}`)) return null;
    const token = await getToken();
    if (!token) return null;
    const response = await fetchImpl(new URL(STATUS_PATH, supabaseUrl).href, { method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: "prove" }) });
    const data = await response.json().catch(() => null);
    if (response.ok) storage?.setItem(`${PROVED_KEY}${sessionId}`, "1");
    return data?.state ?? null;
  } catch { return null; }
}
