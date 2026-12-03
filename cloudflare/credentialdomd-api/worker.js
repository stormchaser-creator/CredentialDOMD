// credentialdomd-api: same-origin relay for the state guide request (the
// waitlist until it was retired, 2026-11-20). Hospital IT
// filters and content blockers kill third-party requests to supabase.co;
// first-party /api/* cannot be blocked without blocking the site itself.
//
// Route: credentialdomd.com/api/*  (zone 682edbf58b5b13fce0a6276768672152)
// Also carries the /api/pv pageview beacon (2026-08-27), same relay shape.
// Deploy: cloudflare/credentialdomd-api/deploy.sh (API upload, no wrangler).
//
// 2026-08-16: relays to the SECURITY DEFINER RPCs waitlist_signup /
// waitlist_attempt (supabase/migrations/20260816_ratelimit.sql) instead of
// inserting into the tables. Anon INSERT on both tables is revoked, so the
// DB enforces email shape, one row per address, and a global cap on
// signups (20 / 10 min, which is the cap on Resend welcome emails) and
// attempts (60 / 10 min). This Worker adds a per-IP layer in front of that.
//
// 2026-09-03: also carries /api/confirm-forwarding, the link in the
// forwarding-address confirmation email. Two reasons it is here and not on
// the function URL: the Supabase functions gateway rewrites any HTML response
// to text/plain under a sandbox CSP (a page served from *.supabase.co cannot
// render), and a link a physician opens from a hospital mailbox has to
// survive the same content filters the waitlist relay exists for. The Worker
// forwards the token, returns the function's page as first-party HTML, and
// keeps no copy of either.
//
// That path takes BOTH methods, and the difference is the point. GET renders a
// page with one Confirm button and changes nothing; the form POST is what
// confirms. Hospital mailboxes sit behind link rewriters (Microsoft Safe
// Links, Proofpoint URL Defense, Mimecast, Barracuda) that fetch a link to
// judge it, often at delivery and before a human reads the message, and while
// confirming was a GET that fetch WAS the confirmation. Scanners GET and HEAD;
// they do not submit forms. So this relay must forward POST as well, or the
// button on the page it serves has nowhere to go.
//
// 2026-10-14: also carries /api/unsubscribe, the unsubscribe link in reminder
// emails (supabase/functions/email-unsubscribe), for the same HTML reason.
// GET renders a page with one button and records nothing; POST is the button
// (token in the form) or the mail provider's RFC 8058 one click (token in the
// query, List-Unsubscribe=One-Click in the body). The query and the body are
// forwarded as they arrived and nothing is kept.
//
// Per-IP limit is an in-memory Map per isolate: best-effort only. Cloudflare
// runs many isolates across many POPs and recycles them, so a determined
// client can exceed it; the DB caps are the real ceiling. Good enough to
// stop one browser tab from looping.

const SUPA = "https://hkpnnsjcwprrwobmpqyy.supabase.co/rest/v1";
const FUNCTIONS = "https://hkpnnsjcwprrwobmpqyy.supabase.co/functions/v1";
// Supabase anon key: public by design (it ships in the landing page too).
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhrcG5uc2pjd3BycndvYm1wcXl5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIwOTIwODksImV4cCI6MjA4NzY2ODA4OX0._8iVLrhaDshKbxWV4XIs9LuyuS_-25fmABwloazhB-U";

const WINDOW_MS = 10 * 60 * 1000;
// 2026-11-20: the waitlist is retired. The state guide's "Email me this guide"
// form posts /api/guide-request, relayed to guide_request
// (supabase/migrations/20261120220000_retire_waitlist.sql), which takes a
// guide note only and never puts anyone on a list. /api/waitlist stays as an
// alias to the same RPC with the same three arguments, for state pages still
// cached in a browser: their guide requests keep working, and their name and
// waitlist answer are dropped here. /api/waitlist-attempt is gone.
const GUIDE_REQUEST = {
  rpc: "guide_request",
  limit: 5,
  args: { email: "p_email", source: "p_source", note: "p_note" },
};
const ROUTES = {
  // path -> { rpc, per-IP cap per WINDOW_MS, accepted body keys -> rpc args }
  "/api/guide-request": GUIDE_REQUEST,
  "/api/waitlist": GUIDE_REQUEST,
  // Pageview beacon (2026-08-27): landing pages sendBeacon {p, r} here; the
  // RPC whitelists the path, reduces the referrer to its registrable domain,
  // and upserts a (day, path, referrer_domain) counter. Counts only: no
  // cookies, no IP storage, no fingerprinting. See
  // supabase/migrations/20260827_page_views.sql.
  "/api/pv": {
    rpc: "track_pv",
    limit: 60, // one call per pageview; 60 pages / 10 min covers real browsing
    args: { p: "p_path", r: "p_ref" },
  },
};
const CORS = {
  "Access-Control-Allow-Origin": "https://credentialdomd.com",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

// ip -> array of request timestamps inside the window (per route)
const hits = new Map();
function rateLimited(key, limit, now) {
  let arr = hits.get(key);
  if (!arr) { arr = []; hits.set(key, arr); }
  while (arr.length && now - arr[0] > WINDOW_MS) arr.shift();
  if (arr.length >= limit) return true;
  arr.push(now);
  // Keep the map from growing without bound on a long-lived isolate.
  if (hits.size > 5000) {
    for (const [k, v] of hits) { if (!v.length || now - v[v.length - 1] > WINDOW_MS) hits.delete(k); }
  }
  return false;
}

// Accept both the RPC-shaped body ({p_email,...}, current landing) and the
// legacy table-shaped body ({email,...}, cached copies of the old landing).
// Anything else is dropped so PostgREST resolves the function by exact args.
function toRpcArgs(body, argMap) {
  const out = {};
  for (const [plain, rpcName] of Object.entries(argMap)) {
    const v = body[rpcName] !== undefined ? body[rpcName] : body[plain];
    if (v === undefined) continue;
    // Booleans stay booleans (no route takes one now; kept so a future one
    // reaches the RPC as false, not as the string "false").
    out[rpcName] = v === null ? null : typeof v === "boolean" ? v : String(v).slice(0, 300);
  }
  return out;
}

/**
 * The forwarding-address confirmation flow, proxied so it renders as HTML.
 *
 * GET renders the page (no write). POST submits the form the page carries and
 * is the only thing that confirms. The token is forwarded as it arrived, in the
 * query on a GET and in the body on a POST, and nothing about it is kept here.
 */
async function confirmForwarding(request, url) {
  const isPost = request.method === "POST";
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  // One link is opened once, then submitted once. 20 leaves room for a reload
  // and a scanner ahead of the reader; it only stops a loop from guessing.
  if (rateLimited(`/api/confirm-forwarding|${ip}`, 20, Date.now())) {
    return new Response("rate limited", { status: 429, headers: { "Retry-After": "600" } });
  }

  let r;
  if (isPost) {
    const body = await request.text();
    // A token is 43 characters; the whole form is "token=" plus that. Anything
    // materially larger is not this form.
    if (body.length > 512) return new Response("too large", { status: 413 });
    r = await fetch(`${FUNCTIONS}/forwarding-address`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/html" },
      body,
    });
  } else {
    const token = url.searchParams.get("token") || "";
    if (token.length > 100) return new Response("bad request", { status: 400 });
    r = await fetch(`${FUNCTIONS}/forwarding-address?token=${encodeURIComponent(token)}`, {
      headers: { Accept: "text/html" },
    });
  }
  const body = await r.text();
  return new Response(body, {
    status: r.status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * The unsubscribe link, proxied so its page renders as HTML. The function's
 * status and content type come back unchanged (a one click POST is answered in
 * plain text); anything else is served as the page.
 */
async function unsubscribe(request, url) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  // One click POSTs come from the mail provider's servers, many people per IP.
  if (rateLimited(`/api/unsubscribe|${ip}`, 120, Date.now())) {
    return new Response("rate limited", { status: 429, headers: { "Retry-After": "600" } });
  }
  const token = url.searchParams.get("t") || "";
  if (token.length > 120) return new Response("bad request", { status: 400 });
  const target = `${FUNCTIONS}/email-unsubscribe${token ? `?t=${encodeURIComponent(token)}` : ""}`;
  let r;
  if (request.method === "POST") {
    const type = request.headers.get("Content-Type") || "";
    if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(type)) {
      return new Response("unsupported media type", { status: 415 });
    }
    const body = await request.text();
    if (body.length > 2048) return new Response("too large", { status: 413 });
    r = await fetch(target, { method: "POST", headers: { "Content-Type": type, Accept: "text/html" }, body });
  } else {
    r = await fetch(target, { headers: { Accept: "text/html" } });
  }
  const plain = (r.headers.get("Content-Type") || "").toLowerCase().startsWith("text/plain") && request.method === "POST";
  return new Response(await r.text(), {
    status: r.status,
    headers: {
      "Content-Type": plain ? "text/plain; charset=utf-8" : "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
      // The function's own policy (no script, the form posts only to this origin).
      ...(r.headers.get("Content-Security-Policy") ? { "Content-Security-Policy": r.headers.get("Content-Security-Policy") } : {}),
    },
  });
}

/**
 * 2026-12-03: the pay-first sign-up calls (public-signup-checkout and
 * public-signup-status), for a browser that cannot reach supabase.co. The app
 * tries the function directly first and comes here only on a network error
 * (src/utils/payFirstSignup.js postWithRelay). JSON in, the function's status
 * and JSON back; the Origin the function checks is our own. Nothing is kept.
 */
const SIGNUP = {
  "/api/signup-checkout": { fn: "public-signup-checkout", limit: 10 },
  "/api/signup-status": { fn: "public-signup-status", limit: 60 },
};
async function signupRelay(request, route, path, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const json = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (rateLimited(`${path}|${ip}`, route.limit, Date.now())) {
    return new Response(JSON.stringify({ error: "try_again_later" }), { status: 429, headers: { ...json, "Retry-After": "600" } });
  }
  const raw = await request.text();
  if (raw.length > 2048) return new Response(JSON.stringify({ error: "too_large" }), { status: 413, headers: json });
  try { const b = JSON.parse(raw || "{}"); if (!b || typeof b !== "object" || Array.isArray(b)) throw 0; } catch {
    return new Response(JSON.stringify({ error: "bad_json" }), { status: 400, headers: json });
  }
  const r = await fetch(`${FUNCTIONS}/${route.fn}`, {
    method: "POST",
    // As the app calls it: no apikey or Authorization (the function is public).
    // The visitor's own address goes along with the relay key, so the
    // function's per-address limit is per visitor, not one bucket for all.
    headers: {
      "Content-Type": "application/json", Origin: "https://credentialdomd.com",
      ...(env?.RELAY_KEY && ip !== "unknown" ? { "x-relay-key": env.RELAY_KEY, "x-relay-client-ip": ip } : {}),
    },
    body: raw,
  });
  return new Response(await r.text(), { status: r.status, headers: json });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (Object.hasOwn(SIGNUP, url.pathname)) {
      // Same origin only (the app's own page): no CORS headers, POST only.
      if (request.method !== "POST") return new Response("not found", { status: 404 });
      return await signupRelay(request, SIGNUP[url.pathname], url.pathname, env);
    }
    if (url.pathname === "/api/unsubscribe") {
      const m = request.method;
      // Same as confirm-forwarding: a person opening a link, the form on the
      // page it returns, and the mail provider's server. No CORS.
      if (m !== "GET" && m !== "HEAD" && m !== "POST") return new Response("not found", { status: 404 });
      return await unsubscribe(request, url);
    }
    if (url.pathname === "/api/confirm-forwarding") {
      const m = request.method;
      // No CORS headers and no OPTIONS: this path is reached by a person
      // opening a link and by the form on the page it returns, both first
      // party. Nothing else has any business calling it from a browser.
      if (m !== "GET" && m !== "HEAD" && m !== "POST") return new Response("not found", { status: 404 });
      return await confirmForwarding(request, url);
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const route = ROUTES[url.pathname];
    if (!route || request.method !== "POST") return new Response("not found", { status: 404, headers: CORS });

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (rateLimited(`${url.pathname}|${ip}`, route.limit, Date.now())) {
      return new Response("rate limited", { status: 429, headers: { ...CORS, "Retry-After": "600" } });
    }

    const raw = await request.text();
    if (raw.length > 2048) return new Response("too large", { status: 413, headers: CORS });
    let body;
    try { body = JSON.parse(raw || "{}"); } catch { return new Response("bad json", { status: 400, headers: CORS }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return new Response("bad json", { status: 400, headers: CORS });

    const r = await fetch(`${SUPA}/rpc/${route.rpc}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` },
      body: JSON.stringify(toRpcArgs(body, route.args)),
    });
    // Status passthrough only. PostgREST maps the RPC's SQLSTATE for us:
    // PT400 -> 400 (bad email, or not a guide), PT429 -> 429.
    // guide_request also answers through response.status: 403 when an
    // address has asked for three guides in 24 hours, 208 when that state's
    // guide was already sent to it in 24 hours.
    return new Response(null, { status: r.status, headers: CORS });
  },
};
