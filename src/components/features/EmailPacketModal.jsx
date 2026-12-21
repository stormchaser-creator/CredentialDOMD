import { useState, useEffect, useMemo, useRef, memo } from "react";
import { TAP_MIN } from "../shared/actionButton";
import { createPortal } from "react-dom";
import { useApp } from "../../context/AppContext";
import { useInputStyle } from "../shared/useInputStyle";
import Modal from "../shared/Modal";
import Field from "../shared/Field";
import { supabase } from "../../lib/supabase";
import { docAttachedLabel, docBytes, fmtBytes, docPickerSections, docGroupKey, DOC_SORTS } from "../../utils/docLabel";
import { isIdentityLink } from "../../utils/pausedApplicationRecords.js";
import { scrubSsn, withDegree } from "../../utils/outgoingText.js";
import { defaultPacketNote } from "../../utils/shareText";
import { reportFileSpecs } from "../../utils/requestReports.js";

export const PACKET_FROM_ADDRESS = "docs@credentialdomd.com";
// Fired on window after a successful send so the Requests inbox (and the
// More-menu badge) can refresh without being wired to this modal.
export const REQUEST_REPLIED_EVENT = "cdomd:document-request-replied";

// Server caps (send-packet-email): anything past these is skipped and named
// in the response, so the modal warns before Send rather than after.
const MAX_FILES = 10;
const MAX_BYTES = 25 * 1024 * 1024;
const BASE64_FACTOR = 4 / 3;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const snakeToCamel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const rowToCamel = (row) => {
  const out = {};
  for (const [k, v] of Object.entries(row || {})) out[snakeToCamel(k)] = v;
  delete out.userId; delete out.updatedAt;
  return out;
};

/**
 * Sends the chosen documents as real email attachments through the
 * send-packet-email edge function. Mail goes out FROM
 * "<Name>, <Degree> via CredentialDOMD <docs@credentialdomd.com>" with
 * reply_to = the physician's account email, so the credentialer's reply
 * lands in the physician's own inbox.
 *
 * share_log has ONE writer for this path: the edge function. Writing a
 * local row too (addItem) would create a second row with a different id,
 * and the self-healing sync on next load would push it up and keep both.
 * So on success this modal pulls the server's row and merges it into
 * data.shareLog by id, which is what the local send history reads.
 */
function EmailPacketModal({ open, onClose, request, initialDocIds, initialNote, initialSubject, initialTo, onSent, onDownloadPacket, shareItem = null }) {
  const { data, updateSection, userIdRef, theme: T } = useApp();
  const iS = useInputStyle();
  const [to, setTo] = useState("");
  const [ccSelf, setCcSelf] = useState(true);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  // The document list: 80+ files is a wall without these. Groups start
  // closed except the ones holding a pre-checked file; a search opens all.
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("type");
  const [openGroups, setOpenGroups] = useState(() => new Set());

  const physicianName = (data.settings?.name || "").trim();
  const degree = (data.settings?.degreeType || "").trim();
  const accountEmail = (data.settings?.email || "").trim();
  const fromLabel = physicianName
    ? `${withDegree(physicianName, degree)} via CredentialDOMD`
    : "CredentialDOMD";

  // Every open starts from the caller's prefills, never from the last send.
  // Prefills are read through a ref so a caller passing a fresh array
  // literal each render (initialDocIds={docs.map(...)}) cannot wipe what
  // the physician is typing mid-edit: the reset runs on open only.
  const prefillRef = useRef(null);
  // The subject goes to a third party: it names only the profession the
  // member chose ("your physician assistant"), never one they did not.
  const memberNoun = degree === "PA" ? "physician assistant" : degree === "NP" ? "nurse practitioner" : degree === "MD" || degree === "DO" ? "physician" : "clinician";
  prefillRef.current = { request, initialDocIds, initialNote, initialSubject, initialTo, physicianName, memberNoun, settings: data.settings, documents: data.documents };
  useEffect(() => {
    if (!open) return;
    const p = prefillRef.current;
    setTo(p.initialTo || p.request?.from_addr || "");
    setCcSelf(true);
    setSubject(p.initialSubject || (p.request?.subject ? `Re: ${p.request.subject}` : `Credential documents from ${p.physicianName || `your ${p.memberNoun}`}`));
    // The default note greets and signs off (it was one bare sentence).
    setText(p.initialNote || defaultPacketNote(p.settings));
    setSelected(new Set((p.initialDocIds || []).filter(Boolean)));
    setQuery("");
    setSort("type");
    const pre = new Set((p.initialDocIds || []).filter(Boolean));
    setOpenGroups(new Set((p.documents || []).filter((d) => pre.has(d.id)).map(docGroupKey)));
    setResult(null);
    setError(null);
    setSending(false);
  }, [open, request?.id]);

  // Pre-checked docs first, then linked docs, then the rest, newest first.
  // A file linked to Protected Identity is never offered: those records are
  // kept on the device and out of every share.
  const docs = useMemo(() => {
    const pre = new Set(initialDocIds || []);
    const list = (data.documents || []).filter((d) => !isIdentityLink(d?.linkedTo));
    const rank = (d) => (pre.has(d.id) ? 0 : d.linkedTo ? 1 : 2);
    return list.sort((a, b) => rank(a) - rank(b) || String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")));
  }, [data.documents, initialDocIds]);

  const chosen = docs.filter((d) => selected.has(d.id));
  const sections = useMemo(() => docPickerSections(docs, { data, sort, query }), [docs, data, sort, query]);
  const searching = query.trim().length > 0;
  const toggleGroup = (key) => setOpenGroups((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });
  // The reports the app prepared for this request (a case log, a CV:
  // utils/requestReports.js), opened from the request's Review in full with
  // the note that names them. They go with the send as report_files, built
  // at Send from the records, and are not optional here: the note says
  // they are attached. A request that was not prepared names none.
  const reports = useMemo(() => {
    const specs = reportFileSpecs(request?.proposal);
    return Array.isArray(specs) ? specs : [];
  }, [request?.proposal]);
  const fileCount = chosen.length + reports.length;
  const chosenBytes = chosen.reduce((t, d) => t + docBytes(d), 0);
  const encodedBytes = Math.round(chosenBytes * BASE64_FACTOR);
  const overFiles = fileCount > MAX_FILES;
  const overSize = encodedBytes > MAX_BYTES;
  // Not yet in cloud AND not on this device: newly uploaded docs have bytes
  // locally and the server falls back to the standard storage path.
  const notInCloud = chosen.filter((d) => !d.storagePath && !d.data);

  const toggle = (id) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const canSend = !sending && !result?.ok && EMAIL_RE.test(to.trim()) && subject.trim() && fileCount > 0 && !!accountEmail && !!supabase;

  const send = async () => {
    if (!canSend) return;
    setSending(true); setError(null); setResult(null);
    const startedAt = new Date().toISOString();
    try {
      let reportFiles = [];
      if (reports.length) {
        const { buildReportFiles } = await import("../../utils/requestReportFiles.js");
        reportFiles = await buildReportFiles(request?.proposal, data);
        if (reportFiles.length !== reports.length) throw new Error("A prepared report could not be built. Close this and try again.");
      }
      const res = await supabase.functions.invoke("send-packet-email", {
        body: {
          request_id: request?.id || undefined,
          to: to.trim(),
          cc_self: !!ccSelf,
          subject: scrubSsn(subject.trim()),
          text: scrubSsn(text),
          doc_ids: chosen.map((d) => d.id),
          ...(reportFiles.length ? { report_files: reportFiles } : {}),
          // The record this sheet was opened from (ShareModal), so the
          // server's share_log row lands in that record's Send history.
          ...(!request && shareItem ? { item_id: shareItem.id, item_name: shareItem.name || "", item_section: shareItem.section || "" } : {}),
        },
      });
      if (res.error) {
        // Non-2xx: the function's own { error } message is on the response.
        let msg = res.error.message || "Could not send";
        try {
          const j = await res.error.context?.json?.();
          if (j?.error) msg = j.error;
        } catch { /* no JSON body */ }
        throw new Error(msg);
      }
      const out = res.data || {};
      if (out.error) throw new Error(out.error);
      if (!out.ok) throw new Error("Could not send. Try again.");
      setResult(out);

      // Pull the server's share_log row so local history shows it now,
      // under the SAME id (see the note at the top of this file).
      try {
        const uid = userIdRef?.current;
        if (uid) {
          const { data: rows } = await supabase.from("share_log").select("*")
            .eq("user_id", uid).eq("method", "email").gte("sent_at", startedAt)
            .order("sent_at", { ascending: false }).limit(3);
          if (rows?.length) {
            updateSection("shareLog", (items) => {
              const have = new Set((items || []).map((x) => x.id));
              const fresh = rows.map(rowToCamel).filter((r) => !have.has(r.id));
              return fresh.length ? [...(items || []), ...fresh] : (items || []);
            });
          }
        }
      } catch { /* history catches up on next load */ }

      if (request?.id) {
        try { window.dispatchEvent(new CustomEvent(REQUEST_REPLIED_EVENT, { detail: { id: request.id, email_id: out.email_id } })); } catch { /* no window */ }
      }
      // Server result plus what was sent, so callers can label the card.
      onSent?.({ ...out, to: to.trim(), doc_ids: chosen.map((d) => d.id), request_id: request?.id || null });
    } catch (e) {
      setError(e.message || "Could not send");
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  // Portal to <body>: this modal is also opened from INSIDE ShareModal, whose
  // card keeps a transform after its fade-in, which would otherwise trap a
  // fixed-position overlay inside the card.
  return createPortal(
    <Modal open={open} onClose={onClose} title={request ? "Reply by email" : "Email with attachments"}>
      {/* Who it goes out as */}
      <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 12, lineHeight: 1.5 }}>
        From <b style={{ color: T.text }}>{fromLabel}</b> &lt;{PACKET_FROM_ADDRESS}&gt;.
        {accountEmail
          ? <> Replies go to <b style={{ color: T.text }}>{accountEmail}</b>.</>
          : <span style={{ color: T.danger, fontWeight: 600 }}> Add your email in Settings first: replies need somewhere to land.</span>}
      </div>

      <Field label="To">
        <input type="email" value={to} onChange={(e) => setTo(e.target.value)} style={iS} placeholder="credentialing@hospital.org" autoCapitalize="off" />
      </Field>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, color: T.text, marginTop: -6, marginBottom: 14, cursor: "pointer" }}>
        <input type="checkbox" checked={ccSelf} onChange={(e) => setCcSelf(e.target.checked)} disabled={!accountEmail} />
        CC me{accountEmail ? ` (${accountEmail})` : ""}
      </label>
      <Field label="Subject">
        <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} style={iS} />
      </Field>
      <Field label="Message" hint={`A line is added at the end: "Sent from CredentialDOMD on behalf of ${physicianName || "you"}. Reply to this email to reach ${physicianName || "you"} directly."`}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} style={{ ...iS, minHeight: 96, resize: "vertical" }} />
      </Field>

      {/* Documents */}
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 6 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.04em" }}>
          Documents
        </div>
        <div style={{ fontSize: 12, color: overFiles || overSize ? T.danger : T.textDim, fontWeight: overFiles || overSize ? 700 : 400 }}>
          {chosen.length} of {docs.length} selected{chosen.length ? ` · ${fmtBytes(chosenBytes)}` : ""}
        </div>
      </div>
      {reports.length > 0 && (
        <div style={{ border: `1px solid ${T.border}`, borderRadius: 10, marginBottom: 8 }}>
          {reports.map((r) => (
            <div key={`${r.file}|${r.from || ""}`} style={{ padding: "9px 12px", borderBottom: `1px solid ${T.border}`, backgroundColor: T.accentDim }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: T.text, overflowWrap: "anywhere" }}>{r.label}</div>
              <div style={{ fontSize: 12, color: T.textDim }}>Prepared from your records, attached as a PDF</div>
            </div>
          ))}
        </div>
      )}
      {docs.length === 0 ? (
        <div style={{ fontSize: 13.5, color: T.textDim, padding: "10px 0 14px" }}>
          No documents on file yet. Upload them under Files first.
        </div>
      ) : (
        <>
          {chosen.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              {chosen.map((d) => (
                <button key={d.id} onClick={() => toggle(d.id)} aria-label={`Remove ${docAttachedLabel(d, data) || d.name}`} style={{
                  display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%", minHeight: 32, padding: "4px 10px",
                  borderRadius: 999, border: `1px solid ${T.accent}`, backgroundColor: T.accentDim, color: T.text,
                  fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
                }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{docAttachedLabel(d, data) || d.name}</span>
                  <span aria-hidden="true" style={{ color: T.textDim }}>×</span>
                </button>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: DEA, ND, TB, diploma…"
              aria-label="Search documents" style={{ ...iS, flex: 1, minWidth: 0, marginBottom: 0 }} autoCapitalize="off" />
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort documents" style={{ ...iS, width: "auto", flexShrink: 0, marginBottom: 0 }}>
              {DOC_SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div style={{ maxHeight: "min(55vh, 440px)", overflowY: "auto", border: `1px solid ${T.border}`, borderRadius: 10, marginBottom: 8 }}>
            {sections.length === 0 && (
              <div style={{ fontSize: 13.5, color: T.textDim, padding: "12px" }}>No documents match “{query.trim()}”.</div>
            )}
            {sections.map((sec) => {
              const grouped = sec.key !== "all";
              const isOpen = !grouped || searching || openGroups.has(sec.key);
              const picked = sec.docs.filter((d) => selected.has(d.id)).length;
              return (
                <div key={sec.key}>
                  {grouped && (
                    <button onClick={() => toggleGroup(sec.key)} aria-expanded={isOpen} style={{
                      display: "flex", alignItems: "center", gap: 8, width: "100%", minHeight: TAP_MIN, padding: "8px 12px",
                      border: "none", borderBottom: `1px solid ${T.border}`, backgroundColor: T.input, color: T.text,
                      fontSize: 13.5, fontWeight: 700, textAlign: "left", cursor: "pointer", fontFamily: "inherit",
                    }}>
                      <span aria-hidden="true" style={{ width: 10, color: T.textDim }}>{isOpen ? "▾" : "▸"}</span>
                      <span style={{ flex: 1 }}>{sec.label}</span>
                      <span style={{ fontSize: 12, fontWeight: picked ? 700 : 500, color: picked ? T.accent : T.textDim }}>
                        {picked ? `${picked} of ${sec.docs.length} selected` : sec.docs.length}
                      </span>
                    </button>
                  )}
                  {isOpen && sec.docs.map((d) => {
                    const on = selected.has(d.id);
                    // Inside "Licenses & DEA" the "License: " prefix says nothing new.
                    const full = docAttachedLabel(d, data);
                    const attached = full && grouped ? full.replace(/^[^:]+:\s*/, "") : full;
                    return (
                      <label key={d.id} style={{
                        display: "flex", alignItems: "flex-start", gap: 10, padding: grouped ? "9px 12px 9px 30px" : "9px 12px",
                        borderBottom: `1px solid ${T.border}`, cursor: "pointer",
                        backgroundColor: on ? T.accentDim : "transparent",
                      }}>
                        <input type="checkbox" checked={on} onChange={() => toggle(d.id)} style={{ marginTop: 3 }} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {attached || d.name}
                          </div>
                          <div style={{ fontSize: 12, color: T.textDim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {attached ? `${d.name} · ` : ""}{fmtBytes(docBytes(d))}
                            {!d.storagePath && <span style={{ color: T.warning }}> · still uploading to your account</span>}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      )}
      {(overFiles || overSize) && (
        <div style={{ fontSize: 12.5, color: T.danger, fontWeight: 600, marginBottom: 8 }}>
          Email carries up to {MAX_FILES} files and 25 MB per send. Anything past that is left out and named below after sending.
          {/* A full credentialing packet routinely exceeds both caps. When
              the caller has a ZIP to offer, offer it here rather than
              letting the physician trim the selection by hand. */}
          {onDownloadPacket && (
            <button onClick={() => { onClose?.(); onDownloadPacket(); }} style={{
              display: "block", minHeight: TAP_MIN, marginTop: -2, border: "none", background: "transparent", padding: 0,
              color: T.accent, fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
            }}>Download the whole packet as one file instead</button>
          )}
        </div>
      )}
      {notInCloud.length > 0 && !overFiles && !overSize && (
        <div style={{ fontSize: 12.5, color: T.warning, fontWeight: 600, marginBottom: 8 }}>
          {notInCloud.length === 1 ? "One selected file has" : `${notInCloud.length} selected files have`} not finished uploading to your account. It may be skipped; try again in a minute if so.
        </div>
      )}

      {error && <div style={{ fontSize: 13, fontWeight: 600, color: T.danger, marginTop: 6 }}>{error}</div>}
      {result?.ok && (
        <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, backgroundColor: T.successDim, color: T.success, fontSize: 13.5, fontWeight: 600, lineHeight: 1.5 }}>
          Sent to {to.trim()} with {result.attached ?? fileCount} attachment{(result.attached ?? fileCount) === 1 ? "" : "s"}.
          {Array.isArray(result.skipped) && result.skipped.length > 0 && (
            <div style={{ color: T.warning, marginTop: 4 }}>Left out (over the size or file cap): {result.skipped.join(", ")}</div>
          )}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        {result?.ok ? (
          <button onClick={onClose} style={{
            flex: 1, padding: "13px", borderRadius: 12, border: "none",
            background: "linear-gradient(135deg, #10b981, #059669)", color: "#fff", fontSize: 14.5, fontWeight: 800, cursor: "pointer",
          }}>Done</button>
        ) : (
          <>
            <button onClick={send} disabled={!canSend} style={{
              flex: 1, padding: "13px", borderRadius: 12, border: "none",
              background: canSend ? "linear-gradient(135deg, #10b981, #059669)" : T.border,
              color: "#fff", fontSize: 14.5, fontWeight: 800, cursor: canSend ? "pointer" : "default",
            }}>
              {sending ? "Sending…" : fileCount ? `Send ${fileCount} document${fileCount === 1 ? "" : "s"}` : "Send"}
            </button>
            <button onClick={onClose} disabled={sending} style={{
              padding: "13px 16px", borderRadius: 12, border: `1px solid ${T.border}`,
              backgroundColor: "transparent", color: T.text, fontSize: 13.5, fontWeight: 700, cursor: "pointer",
            }}>Cancel</button>
          </>
        )}
      </div>
    </Modal>,
    document.body,
  );
}

export default memo(EmailPacketModal);
