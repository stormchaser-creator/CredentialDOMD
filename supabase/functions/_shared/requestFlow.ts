/**
 * The decisions and the texts of the automated request flow, away from I/O.
 *
 * A credentialer emails the physician a list of documents; the physician
 * forwards it to docs@ and that is the last thing they type. email-inbound
 * builds the packet proposal (the matcher in requestPacket.ts), writes it on
 * the document_requests row, tells the physician what was found, and
 * acknowledges the REQUESTER from docs@ on the physician's behalf. The app
 * then shows one button, "Approve and send", and send-packet-email turns the
 * stored proposal into the reply.
 *
 * Everything in this file is a rule or a sentence, not a fetch, so
 * scripts/request-flow.test.mjs runs it under plain node (Node 22.18+ strips
 * the type annotations on import). The rules that matter most are the ack
 * refusals: that acknowledgement is mail sent to a third party from our
 * domain with the physician's name on it, and every way it could go to the
 * wrong place is a reason it is not sent.
 *
 * The evidence those refusals read is also decided here. Resend hands the
 * function a header map in which duplicate headers collapse to one value,
 * and which occurrence wins is undocumented; a sender who writes their own
 * Authentication-Results line into a message could be the one that
 * survives. topAuthenticationResults reads the raw RFC 5322 message
 * instead and returns the top-most header, which is the one the receiving
 * MTA prepended above anything the sender wrote. senderPositivelyAuthenticated
 * can additionally insist that the header was written by an authserv-id the
 * operator trusts (INBOUND_AUTHSERV_IDS in email-inbound). authEvidence keeps
 * that raw reading apart from the header map, so the map can refuse a
 * forward and never authorise one. Both readers take their verdicts from
 * authVerdicts, which reads the method=result token that opens each clause
 * and nothing after it: the MTA copies sender-chosen identifiers in beside
 * its verdicts, and a substring test once found "dmarc=pass" inside one.
 *
 * Pure by design: no Deno, no Supabase, and no imports but the pure matcher
 * (requestPacket.ts), whose oneTapReady the approve path's backstop reads,
 * and the app's list of section keys (sectionFields.js).
 */

import { oneTapReady } from "./requestPacket.ts";
import { homeScreenHint } from "./homeScreenHint.ts";

/**
 * Report asks the app prepares from the physician's own records when the
 * request is opened, attached at the one tap (src/utils/requestReports.js
 * PREPARED_KINDS; a test keeps the two lists equal). Ticket c3f23aa8: the
 * summary used to say these "follow separately", the old multi-step flow.
 */
export const PREPARED_REPORT_KINDS: readonly string[] = Object.freeze(["npi", "references", "work_history", "case_logs", "cv", "license_numbers"]);
const isPrepared = (it: { status?: string; kind?: string }) => it.status === "report" && PREPARED_REPORT_KINDS.includes(String(it.kind ?? ""));
/**
 * The prepared kinds the app attaches as a file (requestReports.js: case logs
 * and the CV, how: "file"), which the app's button counts as documents
 * (RequestPacket.js "Approve and send N documents"). The others (NPI,
 * references, work history) are written into the reply's note.
 */
export const FILE_REPORT_KINDS: readonly string[] = Object.freeze(["case_logs", "cv"]);
const isFileReport = (it: { status?: string; kind?: string }) => isPrepared(it) && FILE_REPORT_KINDS.includes(String(it.kind ?? ""));
import { BUILT_IN_SECTIONS } from "./app/utils/sectionFields.js";
import { withDegree } from "./app/utils/outgoingText.js";

export interface ProposalItem {
  ask: string;
  kind: string;
  status: "found" | "missing" | "report" | string;
  docIds: string[];
  labels: string[];
}

export interface Proposal {
  v: number;
  method: string;
  source?: string;
  confidence?: string;
  items: ProposalItem[];
  docIds: string[];
  missing: string[];
  coverNote: string;
  /** The forward was positively authenticated (requestPacket.ts Proposal.verified). */
  verified?: boolean;
}

export interface AckInput {
  requesterAddr: string | null | undefined;   // the parsed From: of the original request
  requesterName?: string | null;              // carried for the caller; no rule reads it yet
  forwarderAddr: string | null | undefined;   // who forwarded the mail to docs@
  physicianEmail: string | null | undefined;  // the address the ack's reply_to points at
  ownAddresses?: Iterable<string> | null;     // every confirmed forwarding address of this physician
  requesterFound: boolean;                    // parseForwarded located a From: line
  ackRequests: boolean | null | undefined;    // profiles.ack_requests; only an explicit false turns it off
  senderAuthenticated: boolean;               // senderPositivelyAuthenticated on the forward; only true is a yes
}

export interface AckDecision {
  ok: boolean;
  why: string;   // "" when ok; otherwise the reason, ready for the ledger detail
}

const EMAIL_SHAPE = /^[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"']{2,}$/;
const OUR_DOMAIN = "credentialdomd.com";
// Local parts that belong to machines. Mail to them bounces or lands in a
// queue nobody reads, and a bounce of an ack is one more email to the
// physician about nothing.
const MACHINE_LOCAL = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce|notifications?)/i;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function norm(addr: string | null | undefined): string {
  return String(addr ?? "").trim().toLowerCase();
}

function localPart(addr: string): string {
  const i = addr.indexOf("@");
  return i > 0 ? addr.slice(0, i) : addr;
}

function domainPart(addr: string): string {
  const i = addr.indexOf("@");
  return i > 0 ? addr.slice(i + 1) : "";
}

// The same two lists the matcher's cover note uses (requestPacket.ts). A
// name that carries one of these words is an office, not a person, and an
// office is greeted "there"; an earlier version here split on spaces only and
// opened the acknowledgement with "Hello Medical," to Medical Staff Services.
const ORG_WORD_RE = /\b(?:office|department|dept|credentialing|credentials|team|services|staff|hospital|health|medical|center|centre|group|clinic|system|university|llc|inc|corp|hr|admin|administration|support|noreply|no-reply|privileging|enrollment|verification|onboarding)\b/i;
const HONORIFIC_RE = /^(?:dr|doctor|mr|mrs|ms|miss|mx|prof|rn|md|do|np|pa|cpcs|cpmsm|mba|phd|jr|sr|ii|iii)\.?,?$/i;

/**
 * "Casey Example" -> "Casey"; "Example, Casey" -> "Casey";
 * "Dr. Jane Smith" -> "Jane"; "Medical Staff Services" -> "there"; "" ->
 * "there". Signature stars and quotes that Outlook leaves around a name are
 * stripped first. The rule is the cover note's rule, word for word, so the
 * two emails a requester reads greet them the same way.
 */
export function firstName(name: string | null | undefined): string {
  let s = String(name ?? "").replace(/["'`*_()<>]/g, " ").replace(/\s+/g, " ").trim();
  if (!s || s.includes("@") || ORG_WORD_RE.test(s)) return "there";
  const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
  if (parts.length >= 2) {
    // "Example, Casey" is surname first; "Tara Example, CPCS" is a
    // name with credentials after it.
    s = parts[0].split(" ").length === 1 && !HONORIFIC_RE.test(parts[1].split(" ")[0]) ? `${parts[1]} ${parts[0]}` : parts[0];
  }
  const words = s.split(" ").filter((w) => !HONORIFIC_RE.test(w));
  const w = words[0] || "";
  if (!/^[A-Za-z][A-Za-z'-]*$/.test(w) || w.length < 2) return "there";
  return w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w;
}

const RE_FWD_PREFIX = /^\s*(?:(?:re|fwd?|fw|tr|wg|vs|aw)\s*:\s*)+/i;
export const MAX_REPLY_SUBJECT = 150;

/**
 * "Re: Requested docs" from "RE: Requested docs", "Fwd: Re: Requested docs"
 * or nothing at all. One "Re:", whatever the stored subject starts with: the
 * requester's own subject was "RE: Requested docs" and both emails they got
 * back were titled "Re: RE: Requested docs".
 */
export function replySubject(subject: string | null | undefined, fallback = "your document request"): string {
  const base = String(subject ?? "").replace(RE_FWD_PREFIX, "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  return `Re: ${(base || fallback).slice(0, MAX_REPLY_SUBJECT)}`;
}

/**
 * The top-most Authentication-Results header of a raw RFC 5322 message, or
 * null when the message carries none (or `raw` is not a non-empty string).
 *
 * The header block is everything before the first blank line, CRLF or LF;
 * continuation lines (starting with a space or a tab) are unfolded onto the
 * line above. Top-most wins because a receiving MTA prepends its own
 * Authentication-Results above whatever arrived, so a line the sender put in
 * the message sits below it. The collapsed header map Resend also returns
 * cannot tell the two apart, which is why email-inbound reads this first.
 * An "Authentication-Results:" that appears in the body (a pasted header, a
 * forwarded message) is past the blank line and never read.
 */
export function topAuthenticationResults(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || !raw) return null;
  const text = raw.replace(/\r\n?/g, "\n").replace(/^\n+/, "");
  const end = text.indexOf("\n\n");
  const block = end >= 0 ? text.slice(0, end) : text;
  const unfolded: string[] = [];
  for (const line of block.split("\n")) {
    if (/^[ \t]/.test(line) && unfolded.length) unfolded[unfolded.length - 1] += ` ${line.trim()}`;
    else unfolded.push(line);
  }
  for (const line of unfolded) {
    const m = line.match(/^authentication-results\s*:\s*(.*)$/i);
    if (m) {
      const v = m[1].replace(/\s+/g, " ").trim();
      return v || null;
    }
  }
  return null;
}

export interface AuthEvidence {
  // The raw message's top-most Authentication-Results: "" when the message
  // carries none, null when the raw message was never read. The ONLY input
  // the acknowledgement may trust.
  positive: string | null;
  // Resend's collapsed header map (Authentication-Results, then
  // ARC-Authentication-Results). Enough to refuse an explicit failure, since
  // a sender gains nothing by forging one; never enough to authorise mail to
  // a third party.
  negative: string;
}

/**
 * The two pieces of authentication evidence email-inbound holds, kept apart.
 *
 * They used to be one string: the raw top-most header when raw could be
 * read, the header map otherwise. That fallback re-opened the hole the raw
 * read exists to close. Resend's header map collapses duplicate headers and
 * does not say which survives, so a sender who typed "Authentication-Results:
 * mx.resend.com; dmarc=pass" into a forged forward could be the one that was
 * read; and raw is unreadable on every transient failure (an expired signed
 * URL, a 4xx, a dropped connection) and simply absent when the API omits the
 * field, which made that path the ordinary one, not the exception. Here the
 * header map never reaches `positive`: when raw was not read, positive is
 * null and the caller acknowledges nobody. `negative` still carries the map,
 * ARC included, so a dmarc=fail recorded there refuses the filing as it did
 * before the raw read existed. `raw` counts as read only when it is a
 * non-empty string.
 */
export function authEvidence(raw: string | null | undefined, headers: Record<string, string> | null | undefined): AuthEvidence {
  const h: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers ?? {})) h[k.toLowerCase()] = String(v ?? "");
  return {
    positive: typeof raw === "string" && raw ? (topAuthenticationResults(raw) ?? "") : null,
    negative: h["authentication-results"] || h["arc-authentication-results"] || "",
  };
}

/**
 * "mx.resend.com 1; dkim=pass ..." -> "mx.resend.com". The authserv-id is the
 * token before the first semicolon (RFC 8601), lowercased, with the optional
 * version that follows it dropped. "" when the value has no such token.
 */
export function authservId(authResults: string | null | undefined): string {
  const head = String(authResults ?? "").split(";")[0].trim().toLowerCase();
  if (!head) return "";
  return head.split(/\s+/)[0].replace(/\/\d+$/, "");
}

export interface AuthVerdict {
  method: string;   // "dmarc", "spf", "dkim", ...
  result: string;   // "pass", "fail", "none", "softfail", ...
  clause: string;   // the whole clause, lowercased, comments dropped, whitespace collapsed
}

/**
 * The clauses of an Authentication-Results value: split on ";" outside
 * quoted strings, with comments (parentheses) dropped. RFC 8601 allows a
 * comment anywhere and a quoted reason="...", and either may carry a
 * semicolon or text shaped like a verdict, so a plain split read what was
 * inside them as clauses of their own.
 */
function resinfoClauses(value: string): string[] {
  const out: string[] = [];
  let cur = "", quoted = false, depth = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quoted) {
      cur += c;
      if (c === "\\" && i + 1 < value.length) { cur += value[++i]; continue; }
      if (c === "\"") quoted = false;
      continue;
    }
    if (depth > 0) {
      if (c === "(") depth++;
      else if (c === ")") depth--;
      continue;
    }
    if (c === "(") { depth++; cur += " "; continue; }
    if (c === "\"") { quoted = true; cur += c; continue; }
    if (c === ";") { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  out.push(cur);
  return out.map((s) => s.replace(/\s+/g, " ").trim());
}

/**
 * The verdicts of an Authentication-Results value, one per clause.
 *
 * RFC 8601 lays the header out as an authserv-id, then clauses separated by
 * semicolons, each opening with method=result and continuing with what the
 * MTA saw: smtp.mailfrom=<envelope sender>, smtp.helo=<EHLO name>,
 * header.i=<DKIM i= tag>. Those are sender-chosen text the MTA copies in
 * beside its verdict, and each accepts "=" in the sender's part, so a
 * genuine header from the trusted MTA can read "spf=pass
 * smtp.mailfrom=dmarc=pass@attacker.example; dmarc=none". A substring test
 * over the whole value found "dmarc=pass" in exactly that and let docs@
 * acknowledge an address the message chose, under the physician's name, on
 * a header whose DMARC verdict was none. Only the token that opens a clause
 * is a verdict here; the rest of the clause travels as `clause` for the one
 * caller that needs a property (the DKIM signing domain), and it reads that
 * from the clause whose verdict it holds, with clauseProps.
 *
 * The first clause is the authserv-id and carries no verdict unless it is
 * itself a method=result token: a value with no authserv-id ("dmarc=pass")
 * is read from its first clause, and authservId() already refuses such a
 * value when the operator pinned the MTA. An ARC header's "i=1" lead-in
 * reads as a verdict for method "i", which nothing asks about.
 */
export function authVerdicts(authResults: string | null | undefined): AuthVerdict[] {
  const out: AuthVerdict[] = [];
  for (const clause of resinfoClauses(String(authResults ?? "").toLowerCase())) {
    const m = clause.match(/^([a-z][a-z0-9_-]*)(?: ?\/ ?\d+)? ?= ?([a-z0-9_-]+)(?= |$)/);
    if (m) out.push({ method: m[1], result: m[2], clause });
  }
  return out;
}

/**
 * The name=value properties of one clause, the verdict included, each value
 * running to the next space (or to the closing quote of a quoted value).
 * "header.i=header.d=hospital.org@attacker.example" is ONE property, header.i,
 * whose value happens to contain "header.d=": a search for header.d= across
 * the clause text would have read the sender's DKIM i= tag as the signing
 * domain.
 */
function clauseProps(clause: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  const re = /(?:^| )([a-z][a-z0-9._-]*) ?= ?("(?:[^"\\]|\\.)*"|[^ "]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clause))) out.push({ name: m[1], value: m[2].replace(/^"|"$/g, "") });
  return out;
}

function domainsAlign(fromDomain: string, signing: string): boolean {
  const d = signing.replace(/\.$/, "");
  if (!d || !/^[a-z0-9.-]+$/.test(d)) return false;
  return fromDomain === d || fromDomain.endsWith(`.${d}`) || d.endsWith(`.${fromDomain}`);
}

/**
 * Positive authentication of the forwarder, for the one send that leaves our
 * domain with a third party's address on the To line. email-inbound's own
 * check (senderAuthFailure, below) refuses an explicit failure and passes a
 * missing header; that is enough to file a certificate into the sender's
 * own account, and not enough to let docs@ write to an address taken from
 * the forwarded text under the physician's name. Here dmarc=pass counts, or
 * spf=pass together with a dkim=pass whose signing domain is the sender's;
 * anything less, including no Authentication-Results header at all, is a no.
 * Verdicts are the clause-opening tokens only (authVerdicts), and the
 * signing domain is the header.d= or header.i=@ property of the dkim=pass
 * clause itself, never text found elsewhere in the value.
 *
 * trustedAuthserv, when non-empty, names the authserv-ids whose verdicts
 * count (the receiving MTA's, from INBOUND_AUTHSERV_IDS). A header written
 * by anyone else, including one with no authserv-id at all, is then a no,
 * whatever it says. When the list is empty the check is unchanged: the
 * caller's top-most-header rule is the protection against a sender-written
 * line, and this list is the second lock for an operator who knows their MTA.
 */
export function senderPositivelyAuthenticated(
  authResults: string | null | undefined,
  fromAddr: string | null | undefined,
  trustedAuthserv?: Iterable<string> | null,
): boolean {
  const auth = String(authResults ?? "").toLowerCase();
  if (!auth) return false;
  const trusted = Array.from(trustedAuthserv ?? [], (s) => String(s ?? "").trim().toLowerCase()).filter(Boolean);
  if (trusted.length > 0 && !trusted.includes(authservId(auth))) return false;
  const verdicts = authVerdicts(auth);
  const has = (method: string, result: string) => verdicts.some((v) => v.method === method && v.result === result);
  if (has("dmarc", "fail")) return false;
  if (has("dmarc", "pass")) return true;
  if (!has("spf", "pass")) return false;
  const fromDomain = domainPart(norm(fromAddr));
  if (!fromDomain) return false;
  for (const v of verdicts) {
    if (v.method !== "dkim" || v.result !== "pass") continue;
    for (const p of clauseProps(v.clause)) {
      if (p.name === "header.d" && domainsAlign(fromDomain, p.value)) return true;
      if (p.name === "header.i" && p.value.startsWith("@") && domainsAlign(fromDomain, p.value.slice(1))) return true;
    }
  }
  return false;
}

/**
 * Sender authentication for FILING: the From header is trusted only when the
 * inbound path's Authentication-Results do not say it failed. A forged From
 * with dmarc=fail (or spf and dkim both failed) is dropped silently by
 * email-inbound: no upload, no reply. A missing header is treated as pass
 * (residual risk noted in docs/EMAIL-INBOUND.md). Takes one header value
 * (Resend's header map, or either side of authEvidence) and returns the
 * offending text, or "" when ok. Lives here rather than in email-inbound so
 * the test can run it: it once read "dkim=pass" out of
 * "spf=softfail smtp.mailfrom=dkim=pass@attacker.example; dkim=none" and let
 * the filing through.
 */
export function senderAuthFailure(authResults: string | null | undefined): string {
  const auth = String(authResults ?? "").toLowerCase();
  if (!auth) return "";
  const verdicts = authVerdicts(auth);
  const has = (method: string, ...results: string[]) => verdicts.some((v) => v.method === method && results.includes(v.result));
  const dmarcFail = has("dmarc", "fail");
  const spfFail = has("spf", "fail", "softfail");
  const dkimFail = has("dkim", "fail") || !has("dkim", "pass");
  return dmarcFail || (spfFail && dkimFail) ? auth : "";
}

/** "2026-09-11T17:03:12.000Z" -> "September 11, 2026" (UTC). Unparseable input -> "". */
export function longDate(iso: string | null | undefined): string {
  const d = new Date(String(iso ?? ""));
  if (Number.isNaN(d.getTime())) return "";
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/**
 * May docs@ acknowledge the requester on the physician's behalf?
 *
 * Each refusal names a way the ack would be wrong mail:
 *   requester not found    the From: was never parsed, so the address on the
 *                          row is the physician's own, and "your request was
 *                          received" would go back to them;
 *   acknowledgements off   profiles.ack_requests is false;
 *   not authenticated      the forward did not carry dmarc=pass or an
 *                          aligned spf+dkim pass: a From header alone is
 *                          not proof the physician sent it, and this send
 *                          goes to an address the message itself chose;
 *   our own domain         a forward of one of our replies, or a loop;
 *   the forwarder          the physician forwarded their own email;
 *   the physician          same, via the profile address;
 *   another own address    same, via any other confirmed forwarding
 *                          address (they mailed themselves the checklist
 *                          from the hospital account);
 *   a machine mailbox      no-reply@, postmaster@, bounce@: nobody reads it
 *                          and the bounce comes back to us.
 */
export function ackAllowed(input: AckInput): AckDecision {
  const requester = norm(input.requesterAddr);
  const forwarder = norm(input.forwarderAddr);
  const physician = norm(input.physicianEmail);
  if (!input.requesterFound) return { ok: false, why: "requester not found in the forwarded text" };
  if (input.ackRequests === false) return { ok: false, why: "acknowledgements are off for this account" };
  if (input.senderAuthenticated !== true) return { ok: false, why: "forward not positively authenticated (no dmarc=pass or aligned spf+dkim)" };
  if (!requester || !EMAIL_SHAPE.test(requester)) return { ok: false, why: "no requester address" };
  const domain = domainPart(requester);
  if (domain === OUR_DOMAIN || domain.endsWith(`.${OUR_DOMAIN}`)) return { ok: false, why: "requester is a credentialdomd.com address" };
  if (forwarder && requester === forwarder) return { ok: false, why: "requester is the forwarding address" };
  if (physician && requester === physician) return { ok: false, why: "requester is the physician's own address" };
  for (const a of input.ownAddresses ?? []) {
    if (norm(a) && requester === norm(a)) return { ok: false, why: "requester is one of the physician's confirmed addresses" };
  }
  if (MACHINE_LOCAL.test(localPart(requester))) return { ok: false, why: "requester is an automated mailbox" };
  return { ok: true, why: "" };
}

export interface AckTextInput {
  requesterName: string | null | undefined;
  physicianName: string | null | undefined;
  degree?: string | null;
  askCount?: number | null;
  receivedAtIso: string | null | undefined;
}

/**
 * The acknowledgement the requester reads. It promises nothing: not which
 * documents, not when, not that any will come at all, because the physician
 * has not approved anything yet and may never. An earlier wording said "the
 * documents will be sent from this address once approved", which a
 * credentialer read as a commitment and chased. It does say where any
 * documents would come from (this address) and that a reply reaches the
 * physician, because reply_to is set to them.
 */
export function ackText(input: AckTextInput): string {
  const physician = String(input.physicianName ?? "").replace(/\s+/g, " ").trim() || "the physician";
  const degree = String(input.degree ?? "").trim();
  const count = Number(input.askCount ?? 0);
  const what = count > 1 ? `your request for ${count} items` : "your request";
  const when = longDate(input.receivedAtIso);
  const received = when ? `was received on ${when}` : "was received";
  const signature = input.physicianName && String(input.physicianName).trim()
    ? withDegree(physician, degree)
    : "CredentialDOMD";
  return `Hello ${firstName(input.requesterName)},\n\n`
    + `This confirms that ${what} to ${physician} ${received}. `
    + `Any documents will come from this address; a reply to this email reaches ${physician} directly.\n\n`
    + `Regards,\n${signature}`;
}

export interface SummaryInput {
  requesterName: string | null | undefined;
  requesterAddr: string | null | undefined;
  requesterFound: boolean;
  proposal: Proposal | null | undefined;
  appUrl: string;
  /**
   * May the reply go on one tap (requestPacket.ts oneTapReady)? Absent reads
   * as no: since 2026-09-28 a proposal read by keywords is never one tap,
   * and the physician is sent to Review instead of to Approve and send.
   */
  oneTap?: boolean;
  /** What to check before it goes (requestPacket.ts reviewReason). */
  review?: string;
  /**
   * The forward was NOT positively authenticated (email-inbound mayFileFrom
   * false). This summary goes to the address the forward claimed to be
   * from, which is the real physician's inbox even when the forward was
   * forged, so it does not open with "Got it." (the physician may have sent
   * nothing) and never offers one tap, whatever oneTap says.
   */
  unverified?: boolean;
  /**
   * Nothing in the email read as an ask, although it was taken for a request
   * (intakeUnderstanding.mjs, reading.unclear): what it was about, and the
   * sentences of it that name a document. The summary then says it is
   * unclear, never "sent a document request" and never "Nothing was asked of
   * you": either could be false.
   */
  unclear?: { about?: string | null; mentions?: string[] | null } | null;
}

// The next step names the control that is on the screen: the request's
// detail view carries a "Requester's email" field above the send button when
// the forward had no From: line. An earlier wording said "tap Review", and
// that screen has no Review; a physician opening the request from this email
// looked for a control that was not there.
const NOT_FOUND_NOTE = "The requester's address was not found in the forwarded text, so the request is addressed to you for now. Open it, enter their address under Requester's email and send.";
const NO_PROPOSAL_NOTE = "The packet could not be prepared automatically; open the request to choose the documents.";
// The opening when nobody could be named as the asker AND there is nothing
// to list. "The forwarded email sent a document request" read as if an
// email were a person; this says what happened and what was missing.
const NOT_FOUND_OPENING = "Got it. A document request came in, but the requester's address was not found in the forwarded text.";
const NOT_FOUND_NEXT_STEP = "Open the request, enter their address under Requester's email and choose the documents.";

// The summary's first line when the forward could not be authenticated.
const UNVERIFIED_SUMMARY_OPENING = "A forward that could not be verified as coming from you arrived at docs@. If you did not forward it, do not send anything from it.";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The email the PHYSICIAN gets: who asked, for what, what was found, and the
 * one thing left to do. A line per ask so a wrong match is visible in the
 * inbox without opening the app. The last line is the app link with the
 * #requests fragment, which opens the requests list directly; "(Home, or
 * More > Requests)" described two routes to it and a physician on a phone
 * followed neither. The caller appends its own footer.
 */
export function physicianSummaryText(input: SummaryInput): string {
  if (input.unverified === true) {
    // Everything below, less the "Got it." that says the physician did this
    // and less any one-tap call to action, under a line that says why.
    const body = physicianSummaryText({ ...input, unverified: false, oneTap: false });
    return `${UNVERIFIED_SUMMARY_OPENING}\n\n${body.replace(/^Got it\. /, "")}`;
  }
  // Read only when the requester was found; with no requester nobody is
  // named as the asker (see the two not-found openings).
  const who = String(input.requesterName ?? "").trim() || String(input.requesterAddr ?? "").trim() || "The requester";
  const p = input.proposal;
  const lines: string[] = [];
  let saidNotFound = false;

  if (input.unclear) {
    // Saved so a deadline is not lost, and said plainly: nobody could tell.
    const about = String(input.unclear.about ?? "").replace(/\s+/g, " ").trim();
    const whose = input.requesterFound ? `${who}'s email` : "the forwarded email";
    lines.push(`Got it. It is not clear whether ${whose}${about ? ` about ${about}` : ""} asks you for anything, so it is saved under Requests for you to read. No acknowledgement was sent, and nothing goes to ${input.requesterFound ? who : "anyone"} unless you send it.`);
    const mentions = (Array.isArray(input.unclear.mentions) ? input.unclear.mentions : [])
      .map((m) => String(m ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 3);
    if (mentions.length) lines.push("", "It mentions:", ...mentions.map((m) => `- "${m}"`));
    lines.push("", `${input.appUrl}#requests (opens your requests)`, homeScreenHint("More > Requests"));
    if (!input.requesterFound) lines.push("", NOT_FOUND_NOTE);
    return lines.join("\n");
  }

  if (!p || !Array.isArray(p.items) || p.items.length === 0) {
    const noList = Boolean(p && Array.isArray(p.items));
    if (!input.requesterFound) {
      // Nobody to name and nothing to list: say both once, then the one
      // control that works (Approve is disabled for this request).
      lines.push(NOT_FOUND_OPENING, "",
        noList ? `No list of documents could be read from it either. ${NOT_FOUND_NEXT_STEP}` : `The packet could not be prepared automatically. ${NOT_FOUND_NEXT_STEP}`);
      saidNotFound = true;
    } else if (noList) {
      lines.push(`Got it. ${who} sent a document request, but no list of documents could be read from it.`, "", NO_PROPOSAL_NOTE);
    } else {
      lines.push(`Got it. ${who} sent a document request.`, "", NO_PROPOSAL_NOTE);
    }
  } else {
    const count = plural(p.items.length, "item", "items");
    if (input.requesterFound) {
      lines.push(`Got it. ${who} asked for ${count}:`);
    } else {
      // Nobody can be named as the asker. "The forwarded email asks for 4
      // items" made an email the asker, the shape the no-items branch was
      // rewritten out of; this says what came in and, once, what was
      // missing from it, so the "Packet ready" line below need not.
      lines.push(`Got it. A document request came in for ${count} (the requester's address was not found in the forwarded text):`);
      saidNotFound = true;
    }
    for (const it of p.items) {
      const ask = String(it.ask ?? "").trim() || "(unnamed)";
      if (it.status === "found") lines.push(`- ${ask}: ${(it.labels ?? []).filter(Boolean).join(", ") || plural((it.docIds ?? []).length, "document", "documents")}`);
      else if (isFileReport(it)) lines.push(`- ${ask}: the app prepares it from your records and attaches it (it says so if it cannot)`);
      else if (isPrepared(it)) lines.push(`- ${ask}: the app writes it into the reply from your records (it says so if it cannot)`);
      else if (it.status === "report") lines.push(`- ${ask}: follows separately (the app exports it)`);
      // Neither of these is in the reply to the requester (requestPacket.ts
      // coverNoteFor): each is a question for the physician, asked here and
      // on the request in the app.
      else if (it.kind === "unknown") lines.push(`- ${ask}: not recognized. What did they mean? Nothing about it is in the reply.`);
      else lines.push(`- ${ask}: not on file. The reply says nothing about it unless you add it.`);
    }
    const n = Array.isArray(p.docIds) ? p.docIds.length : 0;
    // As the app's button counts: stored documents plus the reports it
    // attaches as files.
    const r = p.items.filter(isFileReport).length;
    const ready = plural(n + r, "document", "documents");
    lines.push("");
    if (!input.requesterFound) {
      // The Approve button is disabled in the app for this request, so
      // "tap Approve and send" would be an instruction that cannot be
      // followed; the one that works is the one given. The not-found fact
      // was said in the opening and is not repeated here.
      lines.push(n > 0 || r > 0
        ? `Packet ready: ${ready}. Open the request, enter their address under Requester's email and send.`
        : "Nothing on file to attach yet. Open the request, enter their address under Requester's email and tap Send reply.");
    } else if (!input.oneTap) {
      // Not one tap: the draft waits for the physician. The Approve and send
      // this line used to name was tapped on 2026-09-28 over a draft that
      // answered an informational letter as if it were a request.
      lines.push(`${n > 0 || r > 0 ? `Draft ready: ${ready}.` : "Nothing on file to attach yet."} Open the app and tap Review. Nothing goes to ${who} until you send it.`);
    } else if (n > 0 || r > 0) {
      lines.push(`Packet ready: ${ready}. Open the app and tap Approve and send.`);
    } else {
      // "Send reply" is the first words of the live button on the request's
      // card and on Home ("Send reply (nothing to attach)"). "Reply from the
      // request" sent the physician into the card to find a button that was
      // already on the list.
      lines.push("Nothing on file to attach yet. Open the app and tap Send reply.");
    }
  }

  const review = String(input.review ?? "").replace(/\s+/g, " ").trim();
  if (review && p && Array.isArray(p.items) && p.items.length) lines.push(`To check: ${review}`);
  lines.push(`${input.appUrl}#requests (opens your requests)`, homeScreenHint("More > Requests"));
  if (!input.requesterFound && !saidNotFound) lines.push("", NOT_FOUND_NOTE);
  return lines.join("\n");
}

// The block the packet matcher wrote into cover notes until 2026-09-28, when
// a sentence of an agency's own informational letter was mailed back to the
// agency under it. The matcher no longer writes it, but proposals stored
// before then still carry it, and an installed app can still show one.
const GUESS_BLOCK_RE = /\n*I could not tell from your email what you meant by:\n(?:- [^\n]*\n)*Reply with details and I will send what is needed\.?/g;

/**
 * The note without that block, so no reply ever tells a third party that
 * their own words could not be understood. Anything else in the note is the
 * physician's and is left exactly as it was.
 */
export function withoutGuessBlock(text: string | null | undefined): string {
  const t = String(text ?? "");
  if (!t.includes("I could not tell from your email what you meant by:")) return t;
  return t.replace(GUESS_BLOCK_RE, "").replace(/^\n+/, "");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_APPROVE_SUBJECT = 200;
export const MAX_APPROVE_TEXT = 5000;

export type ApproveBody =
  | { ok: true; requestId: string; ccSelf: boolean; subjectOverride: string | null; textOverride: string | null; docIds: string[] | null; reviewed: boolean }
  | { ok: false; error: string };

/**
 * The body of an "Approve and send" call: { request_id, approve: true,
 * cc_self?, subject?, text?, doc_ids? }. The recipient comes from the row.
 * doc_ids and text are what the screen showed: the app rebuilds a proposal
 * on the client when the file has changed since the server built one, and
 * saves it back without waiting, so the row can lag the screen by a round
 * trip or a failed write. Sending what was shown, not what was stored, is
 * the only way the packet the physician approved is the packet that goes.
 * When they are absent (an older client) the stored proposal supplies them.
 *
 * text is taken as given, an empty string included: a physician who clears
 * the note box means "no note", and treating "" as "not edited" sent the
 * generated note anyway. doc_ids is taken as given too, an empty list
 * included: a proposal whose every ask is "not on file" still deserves the
 * note that says so, and refusing [] here made the app's one button fail
 * with "Choose at least one document" on exactly the requests where there
 * was nothing to choose. send-packet-email decides whether an empty list
 * may go (it may when the stored proposal has at least one item). cc_self
 * defaults ON here (the physician wants a copy of what went out in their
 * own name); the hand-built path keeps its explicit checkbox.
 */
export function approveRequestBody(body: unknown): ApproveBody {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || Array.isArray(b)) return { ok: false, error: "Bad request" };
  if (b.approve !== true) return { ok: false, error: "approve must be true" };
  const requestId = String(b.request_id ?? "").trim();
  if (!UUID_RE.test(requestId)) return { ok: false, error: "request_id is not a valid id" };

  let subjectOverride: string | null = null;
  if (b.subject != null && b.subject !== "") {
    if (typeof b.subject !== "string") return { ok: false, error: "subject must be text" };
    const s = b.subject.trim();
    if (/[\r\n]/.test(s)) return { ok: false, error: "Subject cannot contain line breaks" };
    if (s.length > MAX_APPROVE_SUBJECT) return { ok: false, error: `Subject is limited to ${MAX_APPROVE_SUBJECT} characters` };
    subjectOverride = s || null;
  }

  let textOverride: string | null = null;
  if (b.text != null) {
    if (typeof b.text !== "string") return { ok: false, error: "text must be text" };
    const t = b.text.replace(/\r\n?/g, "\n").trim();
    if (t.length > MAX_APPROVE_TEXT) return { ok: false, error: `Cover note is limited to ${MAX_APPROVE_TEXT} characters` };
    textOverride = t;
  }

  let docIds: string[] | null = null;
  if (b.doc_ids != null) {
    if (!Array.isArray(b.doc_ids)) return { ok: false, error: "doc_ids must be an array" };
    docIds = [];
    for (const d of b.doc_ids) {
      const s = String(d ?? "").trim();
      if (!UUID_RE.test(s)) return { ok: false, error: "doc_ids contains an invalid id" };
      if (!docIds.includes(s)) docIds.push(s);
    }
  }

  // reviewed: the app sent this from the request's own screen, with the
  // draft in view (RequestPacket.js approveBody). Only a literal true counts.
  return { ok: true, requestId, ccSelf: b.cc_self !== false, subjectOverride, textOverride, docIds, reviewed: b.reviewed === true };
}

/**
 * The reports the app prepared for a request and generated at the tap (a
 * case log, a CV: src/utils/requestReports.js and requestReportFiles.js),
 * carried in the send call as report_files: [{ name, base64 }]. Owner ticket
 * c3f23aa8 (2026-10-29): a request arrives ready for one approval, so the
 * case log a credentialer asked for goes with the reply instead of
 * "following separately". The app generates these from the physician's own
 * records the way send-invoice-email's invoice PDF is generated, and the
 * cover note on the same call names them as attached, so the send either
 * carries every one of them or does not go: send-packet-email reserves room
 * for them under its caps before any document, and a malformed one refuses
 * the whole call here.
 *
 * Only PDFs (the bytes must open with "%PDF-"), at most MAX_REPORT_FILES of
 * them, each at most MAX_REPORT_BYTES decoded. The name is one line with the
 * path and control characters taken out and ".pdf" on the end. Absent or
 * null is no reports; anything else malformed is an error.
 */
export const MAX_REPORT_FILES = 3;
export const MAX_REPORT_BYTES = 5 * 1024 * 1024;

export type ReportFiles =
  | { ok: true; files: { filename: string; content: string; bytes: number }[] }
  | { ok: false; error: string };

const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

export function reportFilesFromBody(body: unknown): ReportFiles {
  const b = body as Record<string, unknown> | null;
  const raw = b && typeof b === "object" ? b.report_files : undefined;
  if (raw === undefined || raw === null) return { ok: true, files: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "report_files must be a list" };
  if (raw.length > MAX_REPORT_FILES) return { ok: false, error: `At most ${MAX_REPORT_FILES} prepared reports go with one reply` };
  const files: { filename: string; content: string; bytes: number }[] = [];
  for (const f of raw) {
    const r = f as Record<string, unknown> | null;
    if (!r || typeof r !== "object" || typeof r.name !== "string" || typeof r.base64 !== "string") {
      return { ok: false, error: "A prepared report is missing. Open the request and try again." };
    }
    const content = r.base64.replace(/\s+/g, "");
    if (!content || content.length % 4 !== 0 || !B64_RE.test(content)) return { ok: false, error: "A prepared report could not be read. Open the request and try again." };
    const bytes = content.length / 4 * 3 - (content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0);
    if (bytes > MAX_REPORT_BYTES) return { ok: false, error: "A prepared report is over 5 MB. Send it from its own screen." };
    // "%PDF-" is "JVBERi0" in base64 at the start of the string.
    if (!content.startsWith("JVBERi0")) return { ok: false, error: "A prepared report is not a PDF. Open the request and try again." };
    // deno-lint-ignore no-control-regex
    let filename = r.name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
    if (!/\.pdf$/i.test(filename)) filename = `${filename || "Report"}.pdf`;
    files.push({ filename, content, bytes });
  }
  return { ok: true, files };
}

/**
 * The record a hand-built send (a record's Send sheet) was made from, for
 * the share_log row, so the record's Send history shows the email:
 * { itemId, itemName, section } or null when the call names none. Only a
 * label, never a permission: item_id is kept when it is a uuid, item_name
 * is one trimmed line of at most 200 characters, and a section the app does
 * not know is "documents". Nothing here widens what is sent or to whom.
 */
export function shareLogItem(body: unknown): { itemId: string | null; itemName: string; section: string } | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return null;
  const rawId = String(b.item_id ?? "").trim();
  const itemId = UUID_RE.test(rawId) ? rawId : null;
  const itemName = String(b.item_name ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!itemId && !itemName) return null;
  const s = String(b.item_section ?? "").trim();
  const section = (BUILT_IN_SECTIONS as readonly string[]).includes(s) ? s : "documents";
  return { itemId, itemName, section };
}

export const UNVERIFIED_APPROVE_REFUSAL = "This forward could not be verified as coming from you, so it cannot be sent on one tap. Open the request, check who is asking, and send it from there.";

/**
 * The approve path's backstop for a forward that was not positively
 * authenticated (INTAKE-004). The app no longer offers one tap for one
 * (oneTapReady needs proposal.verified), but an installed copy built before
 * that still would, and a tap there would mail the packet to whoever a
 * forger wrote into the forwarded text. So an approve that was not sent from
 * the request's own screen (reviewed false) is refused when the stored
 * proposal is not verified but would otherwise have been one tap. A proposal
 * that would not have been one tap anyway (keyword, uncertain, missing
 * items) was only ever sent after a review, and goes as before.
 * Returns the refusal text, or null to carry on.
 */
export function unverifiedApproveRefusal(proposal: unknown, reviewed: boolean): string | null {
  if (reviewed === true) return null;
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)) return null;
  const p = proposal as Record<string, unknown>;
  if (p.verified === true) return null;
  return oneTapReady({ ...p, verified: true } as never) ? UNVERIFIED_APPROVE_REFUSAL : null;
}
