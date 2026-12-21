// Extensions spelled out so pure-node test scripts can import this module.
import { docAttachedLabel } from "./docLabel.js";
import { isInboxDoc } from "./inboxDocs.js";
import { STATE_NAMES } from "../constants/states.js";

/**
 * The document list behind "Reply by email" / "Email with attachments",
 * grouped and searchable.
 *
 * Owner, 2026-12-21: "when i go to attach a document it lists like 82
 * documents, there is no order or way to sort what to attach". The list was
 * every file in one flat column (pre-checked, then linked, then the rest,
 * newest first), so finding the North Dakota DEA meant scrolling past every
 * CME certificate and camera photo.
 *
 * Now:
 *   - "Suggested for this request": what the request's proposal picked, and
 *     every licence or privilege file for a state the request names
 *     (proposal item.states, e.g. a license_numbers ask for ND and MN).
 *   - Then one group per kind of record, in the order a credentialer asks
 *     for them (licences first), each sorted by what the file is, so the
 *     DEA registrations sit together and the states read alphabetically.
 *   - Files not attached to any record, then files still in the email inbox,
 *     last.
 *   - A search box matches what the file is, its file name, its group, and
 *     the full state name ("north dakota" finds "ND").
 *
 * The groups are fixed while the sheet is open: ticking a box never moves a
 * row (it would jump out from under the finger). Pure, so
 * tests/doc-picker.test.mjs runs it under node.
 */

const GROUPS = [
  ["licenses", "Licenses and registrations"],
  ["privileges", "Hospital privileges"],
  ["insurance", "Insurance"],
  ["malpracticeHistory", "Malpractice history"],
  ["education", "Education and training"],
  ["healthRecords", "Health records"],
  ["screenings", "Screenings"],
  ["cme", "CME"],
  ["memberships", "Memberships"],
  ["professionalPhotos", "Photos"],
  ["publications", "Publications"],
  ["workHistory", "Work history"],
  ["peerReferences", "References"],
  ["travelDocs", "Travel and IDs"],
  ["customRecords", "Your categories"],
  ["caseLogs", "Case logs"],
];
const ORDER = new Map(GROUPS.map(([k], i) => [k, i]));
const TITLE = new Map(GROUPS);

/** Collapsed until opened: the files a credentialing reply almost never wants. */
export const COLLAPSED_GROUPS = Object.freeze(["other", "inbox"]);

const clean = (v) => (v === undefined || v === null ? "" : String(v)).trim();

function recordOf(doc, data) {
  const ref = clean(doc?.linkedTo);
  const colon = ref.indexOf(":");
  if (colon <= 0) return { sec: "", item: null };
  const sec = ref.slice(0, colon);
  const id = ref.slice(colon + 1);
  const item = (Array.isArray(data?.[sec]) ? data[sec] : []).find((x) => x && String(x.id) === id) || null;
  return { sec, item };
}

function stateCodeOf(item) {
  const s = clean(item?.state);
  if (!s) return "";
  if (STATE_NAMES[s.toUpperCase()]) return s.toUpperCase();
  const hit = Object.entries(STATE_NAMES).find(([, n]) => n.toLowerCase() === s.toLowerCase());
  return hit ? hit[0] : "";
}

/** The states a request names, from its proposal's asks (license_numbers items carry them). */
export function requestStates(request) {
  const items = Array.isArray(request?.proposal?.items) ? request.proposal.items : [];
  const out = [];
  for (const it of items) for (const s of Array.isArray(it?.states) ? it.states : []) if (STATE_NAMES[s] && !out.includes(s)) out.push(s);
  return out;
}

/**
 * One row per document: { doc, label, sub, group, haystack }. `label` is
 * what the file is ("License: DEA Registration, ND"), `sub` the file name
 * when the label is not the file name.
 */
export function pickerRows(docs, data) {
  return (Array.isArray(docs) ? docs : []).filter((d) => d && d.id != null).map((d) => {
    const { sec, item } = recordOf(d, data);
    const attached = docAttachedLabel(d, data);
    const group = !sec || !item ? (isInboxDoc(d) ? "inbox" : "unlinked") : (ORDER.has(sec) ? sec : "other");
    const code = stateCodeOf(item);
    const label = attached || clean(d.name) || "Document";
    const groupTitle = TITLE.get(group) || "";
    return {
      doc: d,
      label,
      sub: attached ? clean(d.name) : "",
      group,
      state: code,
      section: sec,
      haystack: [label, d.name, groupTitle, sec, code, code ? STATE_NAMES[code] : "", item?.type, item?.name].map(clean).join(" ").toLowerCase(),
    };
  });
}

/**
 * The groups to show: [{ key, title, rows }], empty groups left out.
 * `preselected` (the proposal's doc ids) and `states` (requestStates) fill
 * "Suggested for this request"; a suggested file is not listed again in its
 * own group. `query` filters every group.
 */
export function groupPickerRows(rows, { preselected = [], states = [], query = "" } = {}) {
  const pre = new Set((preselected || []).map(String));
  const want = new Set(states || []);
  const words = clean(query).toLowerCase().split(/\s+/).filter(Boolean);
  const match = (r) => words.every((w) => r.haystack.includes(w));
  const byLabel = (a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true })
    || clean(b.doc.uploadedAt).localeCompare(clean(a.doc.uploadedAt));
  const suggested = [];
  const rest = new Map();
  for (const r of rows || []) {
    if (!match(r)) continue;
    const isSuggested = pre.has(String(r.doc.id)) || (want.size > 0 && r.state && want.has(r.state) && (r.section === "licenses" || r.section === "privileges"));
    if (isSuggested) { suggested.push(r); continue; }
    if (!rest.has(r.group)) rest.set(r.group, []);
    rest.get(r.group).push(r);
  }
  const out = [];
  if (suggested.length) out.push({ key: "suggested", title: "Suggested for this request", rows: suggested.sort(byLabel) });
  for (const [key, title] of GROUPS) if (rest.has(key)) out.push({ key, title, rows: rest.get(key).sort(byLabel) });
  if (rest.has("other")) out.push({ key: "other", title: "Other records", rows: rest.get("other").sort(byLabel) });
  if (rest.has("unlinked")) out.push({ key: "unlinked", title: "Not attached to a record", rows: rest.get("unlinked").sort(byLabel) });
  if (rest.has("inbox")) out.push({ key: "inbox", title: "Still in your email inbox", rows: rest.get("inbox").sort(byLabel) });
  return out;
}
