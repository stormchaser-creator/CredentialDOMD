import { useState, useMemo, useRef, useCallback, useEffect, memo } from "react";
import { cardActionSize, TAP_MIN } from "../../shared/actionButton";
import { startDictation, dictationHints, clock } from "../../../utils/dictation";
import { useApp } from "../../../context/AppContext";
import { useInputStyle } from "../../shared/useInputStyle";
import EmptyState from "../../shared/EmptyState";
import { TrashIcon } from "../../shared/Icons";
import { generateId, formatDate } from "../../../utils/helpers";
import { contractsForDate, contractIdForDate, termLabel, coversDate, pickableContracts, hiddenEndedCount, SHOW_ENDED, showEndedLabel } from "../../../utils/contractsForDate";
import { codeFromText, parseDictatedDate } from "../../../utils/cptCoder";
import { searchCPT } from "../../../utils/cptSearch";
import { Modal, Field } from "../../shared";
import { CPT_DESCS } from "../../../constants/cptDescs";
import { CASE_CATEGORY_GROUPS } from "../../../constants/credentialTypes";
import { categoryForCase } from "../../../utils/caseCategory";
import { CASE_CATEGORY_HINTS } from "../../../constants/credentialTypes";
import { identifierReason } from "../../../utils/identifierGate";

const localDate = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const rvuOf = (enc) => (enc.codes || []).reduce((s, c) => s + (c.wRVU || 0) * (c.units || 1), 0);
// Surgery-section CPTs (1xxxx-6xxxx): the codes that make a case log.
const surgicalCodes = (codes) => (codes || []).filter(({ code }) => {
  const n = parseInt(code, 10);
  return Number.isFinite(n) && n >= 10000 && n < 70000;
});
// A case log's codes as save() writes them: "61312-80 x2".
const caseCodeText = (codes) => (codes || []).map(c => {
  const base = c.modifier ? `${c.code}-${c.modifier}` : c.code;
  return (c.units || 1) > 1 ? `${base} x${c.units}` : base;
}).join(", ");
const caseRvu = (codes) => Math.round((codes || []).reduce((s2, c) => s2 + (c.wRVU || 0) * (c.units || 1), 0) * 100) / 100;
// The codes and title an RVU entry writes on its case log. `fromAll`: the case
// log came from "Add to case log" (no operative code) and lists every code.
const caseLogCodes = (list, fromAll) => (fromAll ? list.map(c => (c.modifier ? `${c.code}-${c.modifier}` : c.code)).join(", ") : caseCodeText(list));
const caseLogTitle = (list) => (list.length ? list[0].desc || `CPT ${list[0].code}` : "");
// No patient identifiers leave the device: a description that carries one is
// neither sent to the AI coder nor saved (encounters.spoken_text syncs).
const identifierRefusal = (verb, text, again) => {
  const why = identifierReason("", text || "");
  return why ? `${verb}: the description contains ${why}. CredentialDOMD doesn't keep patient identifiers; remove it and ${again}.` : "";
};
// Assistant-at-surgery modifiers — appended by the physician, not the AI coder
// (billing decides which applies; the app just needs to carry it on the code).
const ASSIST_MODIFIERS = [
  { value: "", label: "No modifier" },
  { value: "80", label: "80 · Assistant surgeon" },
  { value: "81", label: "81 · Minimum assistant surgeon" },
  { value: "82", label: "82 · Assistant (no qualified resident available)" },
  // NCCI routes the coder's bundling pass names: 59/XU on 69990 when navigation
  // is on the same claim (NCCI Ch VIII Sec C.8); 59/XS on a cranioplasty that
  // repairs a defect larger than the exposure (NCCI Ch VIII Sec C.4, C.5).
  { value: "59", label: "59 · Distinct procedural service" },
  { value: "XS", label: "XS · Separate structure" },
  { value: "XU", label: "XU · Unusual non-overlapping service" },
  // Pre-selected by the coder's pass: 22 when the physician dictates it on the
  // highest-wRVU primary; 26 on a surgeon-performed diagnostic TEE (93312/93314),
  // because the hospital owns the equipment. Without these two options a
  // pre-selected value rendered as "No modifier" while the saved code carried it.
  { value: "22", label: "22 · Increased procedural services" },
  { value: "26", label: "26 · Professional component" },
];

/**
 * RVU log — describe (or dictate) the day's work in plain language, the
 * AI maps it to CPT codes from the app's CMS-grounded catalog, the
 * physician reviews the chips, saves, and running wRVU totals accumulate.
 */
function RVULog() {
  const { data, addItem, editItem, deleteItem, theme: T, isDesktop } = useApp();
  const iS = useInputStyle();
  const contracts = data.locumContracts || [];
  const encounters = data.encounters || [];

  const [text, setText] = useState("");
  const [mic, setMic] = useState("idle"); // what startDictation() is doing
  const [micTime, setMicTime] = useState(0);
  const listening = mic === "listening";
  const [coding, setCoding] = useState(false);
  const [err, setErr] = useState(null);
  const [review, setReview] = useState(null); // { items, questions, confidence }
  const [date, setDate] = useState(localDate(new Date()));
  // The contract defaults to WHERE THE SURGEON IS — the contract whose
  // coverage period contains the entry date. contracts[0] as a default
  // silently mis-attributed weeks of RVUs to the wrong facility.
  const coveringContract = useCallback((d) => contractIdForDate(contracts, d), [contracts]);
  // What the surgeon explicitly picked, if anything. The contract actually
  // used is derived below, never stored, so it can't go stale against the date.
  const [pickedId, setPickedId] = useState("");
  // Pickers leave out archived and long-ended contracts until asked.
  const [showEnded, setShowEnded] = useState(false);
  // The agreement in force on the entry date wins. A pick only holds while its
  // own term still covers that date: a contract picked once used to stay
  // selected as the date changed, so August work silently landed on an October
  // agreement and the case log froze that wrong facility.
  const contractId = useMemo(() => {
    const cov = coveringContract(date);
    if (pickedId && contracts.some(c => c.id === pickedId && coversDate(c, date))) return pickedId;
    if (cov) return cov;
    return pickedId || pickableContracts(contracts, null)[0]?.id || "";
  }, [pickedId, contracts, date, coveringContract]);
  const setContractId = setPickedId;
  // True when the chosen agreement's term does not include the entry date.
  const selectedOutOfTerm = useMemo(() => {
    const c = contracts.find(x => x.id === contractId);
    return !!(c && !coversDate(c, date));
  }, [contracts, contractId, date]);
  const [saveNote, setSaveNote] = useState(null); // what the last save did
  const [saveErr, setSaveErr] = useState(null);   // why the last save was refused
  const [encErr, setEncErr] = useState(null);     // why an encounter edit was refused
  const [viewEnc, setViewEnc] = useState(null);   // encounter opened for detail/edit
  // The category the surgeon picks for an operative case before it lands in
  // the career case log — left blank ("Other") silently mis-tagged real
  // trauma/tumor cases and required a second trip to Case Logs to fix.
  const [caseCategory, setCaseCategory] = useState("");
  const surgicalPreview = useMemo(() => {
    if (!review?.items) return [];
    return review.items.filter(({ code }) => {
      const n = parseInt(code, 10);
      return Number.isFinite(n) && n >= 10000 && n < 70000;
    });
  }, [review]);
  // What the codes say this case is. Shown in the picker so the surgeon sees
  // it before saving rather than finding "Other" in the log afterwards.
  const suggestedCategory = useMemo(() => categoryForCase(surgicalPreview, text), [surgicalPreview, text]);
  const [encDraft, setEncDraft] = useState(null); // its editable copy
  const [encQ, setEncQ] = useState("");           // code search inside the modal
  const [encResults, setEncResults] = useState([]);
  // Opening or closing an encounter never carries the last one's refusal.
  const openEnc = (e) => { setEncErr(null); setViewEnc(e); setEncDraft({ ...e, codes: (e.codes || []).map(c => ({ ...c })) }); setEncQ(""); setEncResults([]); };
  const closeEnc = () => { setEncErr(null); setViewEnc(null); setEncDraft(null); };
  const [manualQ, setManualQ] = useState("");
  const [manualResults, setManualResults] = useState([]);
  const dictRef = useRef(null);

  // Never leave the microphone hot after leaving the tab
  useEffect(() => () => dictRef.current?.cancel(), []);

  // ── Dictation (utils/dictation.js; the keyboard mic works in the box too) ──
  const toggleMic = useCallback(() => {
    if (mic === "listening" || mic === "starting") { dictRef.current?.stop(); return; }
    if (mic === "writing") return;
    setErr(null);
    if (mic === "held") { dictRef.current?.retry(); return; }
    setMicTime(0);
    dictRef.current = startDictation({
      settings: data.settings, hints: dictationHints(data),
      onState: setMic, onTick: setMicTime, onError: setErr,
      onText: (words) => setText(t => (t ? t.trimEnd() + " " : "") + words),
    });
  }, [mic, data]);
  // A recording that could not be sent waits; this lets it go.
  const dropRecording = useCallback(() => { dictRef.current?.cancel(); setMic("idle"); setErr(null); }, []);

  const runCoder = useCallback(async () => {
    setErr(null);
    const refused = identifierRefusal("Not sent", text, "try again");
    if (refused) { setErr(refused); return; }
    setCoding(true);
    try {
      // The whole settings object, not just the Gemini key: the coder reads
      // coderModel (Gemini or Opus) and anthropicApiKey from it. Passing only
      // apiKey silently pinned every dictation to Gemini.
      const result = await codeFromText(text, data.settings);
      // "for yesterday…" in the dictation sets the entry date
      const spoken = parseDictatedDate(text);
      if (spoken) setDate(spoken);
      setReview(result);
    } catch (e2) {
      setErr(e2.message);
    }
    setCoding(false);
  }, [text, data.settings]);

  const setUnits = (idx, delta) => setReview(r => ({
    ...r,
    items: r.items.map((it, i) => i === idx ? { ...it, units: Math.max(1, (it.units || 1) + delta) } : it),
  }));
  const removeItem = (idx) => setReview(r => ({ ...r, items: r.items.filter((_, i) => i !== idx) }));
  const setModifier = (idx, modifier) => setReview(r => ({
    ...r,
    items: r.items.map((it, i) => i === idx ? { ...it, modifier } : it),
  }));

  const manualSearch = useCallback(async (q) => {
    setManualQ(q);
    if (!q.trim()) { setManualResults([]); return; }
    const res = await searchCPT(q, { limit: 6 });
    setManualResults(res.results || res || []);
  }, []);
  const addManual = (c) => {
    setReview(r => ({
      items: [...(r?.items || []), { code: c.code, desc: c.shortDesc || c.cmsDesc || "", units: 1, wRVU: c.wRVU || 0, why: "added manually" }],
      questions: r?.questions || [], confidence: r?.confidence || "high",
    }));
    setManualQ(""); setManualResults([]);
  };

  const save = useCallback(() => {
    if (!review?.items?.length) return;
    // Checked again here: the text can change after Code it, and codes added
    // by hand never went through the coder.
    const refused = identifierRefusal("Not saved", text, "save again");
    setSaveErr(refused || null);
    if (refused) return;
    const encId = generateId();
    // A refused save (membership being re-checked) keeps the dictation and
    // the reviewed codes on screen to save again; addItem has said why.
    const saved = addItem("encounters", {
      id: encId,
      createdAt: new Date().toISOString(),
      contractId: contractId || null,
      date,
      codes: review.items.map(({ code, desc, units, wRVU, modifier }) => ({ code, desc, units, wRVU, modifier: modifier || "" })),
      note: "",
      spokenText: text,
    });
    if (saved === false) return;
    // Surgery-section CPTs (1xxxx-6xxxx) are cases, not rounding — they land
    // in the career case log automatically, missing role/category, and the
    // home dashboard nags until the surgeon completes them.
    const surgical = surgicalCodes(review.items);
    let caseLogged = false;
    if (surgical.length) {
      const wRvu = surgical.reduce((s2, c) => s2 + (c.wRVU || 0) * (c.units || 1), 0);
      // The codes already say what kind of case this is, so the log stops
      // filing everything as "Other" when the picker was left alone. A picked
      // category always wins; "Other" is only written when the codes genuinely
      // do not decide one.
      caseLogged = addItem("caseLogs", {
        id: generateId(),
        date,
        title: surgical[0].desc || `CPT ${surgical[0].code}`,
        category: caseCategory || categoryForCase(surgical, text) || "Other",
        cptCodes: caseCodeText(surgical),
        wRvu: Math.round(wRvu * 100) / 100,
        facility: contracts.find(c2 => c2.id === contractId)?.facility || "",
        source: "RVU log",
        customFields: { "From RVU entry": encId },
      }) !== false;
    }
    // The note says only what was saved: a case log that was refused leaves
    // the Add to case log button, as for evaluation and management codes.
    setSaveNote(caseLogged
      ? { text: `Saved. ${surgical.length} operative code${surgical.length === 1 ? "" : "s"} also went to your case log.`, encId: null }
      : surgical.length
        ? { text: "Saved to the RVU log. The case log could not be updated just now.", encId, date, codes: review.items, cid: contractId }
        : { text: "Saved to the RVU log. These are evaluation and management codes, so nothing went to the career case log.", encId, date, codes: review.items, cid: contractId });
    setTimeout(() => setSaveNote(n => (n && n.encId === encId ? null : n)), 12000);
    setText(""); setReview(null); setCaseCategory("");
  }, [review, contractId, date, text, addItem, contracts, caseCategory]);

  // Consults and rounding are not operative cases, so they never land in the
  // career case log on their own. When one should (a bedside procedure, a case
  // coded only by its E/M) this puts it there without retyping.
  const addToCaseLog = useCallback((info) => {
    if (!info) return;
    const wRvu = (info.codes || []).reduce((s2, c) => s2 + (c.wRVU || 0) * (c.units || 1), 0);
    const added = addItem("caseLogs", {
      id: generateId(),
      date: info.date,
      title: (info.codes || [])[0]?.desc || "Case from RVU log",
      category: caseCategory || categoryForCase(info.codes, info.spokenText || "") || "Other",
      cptCodes: (info.codes || []).map(c => (c.modifier ? `${c.code}-${c.modifier}` : c.code)).join(", "),
      wRvu: Math.round(wRvu * 100) / 100,
      facility: contracts.find(c2 => c2.id === info.cid)?.facility || "",
      source: "RVU log",
      customFields: { "From RVU entry": info.encId },
    });
    if (added === false) return;
    setSaveNote({ text: "Added to your case log.", encId: null });
    setCaseCategory("");
    setTimeout(() => setSaveNote(null), 8000);
  }, [addItem, contracts, caseCategory]);

  // ── Totals ──
  const totals = useMemo(() => {
    const today = localDate(new Date());
    const month = today.slice(0, 7);
    let t = 0, m = 0, all = 0;
    for (const e of encounters) {
      const r = rvuOf(e);
      all += r;
      if (e.date === today) t += r;
      if ((e.date || "").startsWith(month)) m += r;
    }
    return { today: t, month: m, all };
  }, [encounters]);

  // Tapping "This month" or "All time" opens a scrollable list of every
  // encounter that feeds that total, grouped by day like the main history.
  const [rvuDetail, setRvuDetail] = useState(null); // "month" | "all" | null
  const rvuDetailByDay = useMemo(() => {
    if (!rvuDetail) return [];
    const today = localDate(new Date());
    const month = today.slice(0, 7);
    const list = rvuDetail === "all" ? encounters : encounters.filter(e => (e.date || "").startsWith(month));
    const map = {};
    for (const e of list) (map[e.date] = map[e.date] || []).push(e);
    return Object.entries(map).sort((a, b) => b[0].localeCompare(a[0]));
  }, [encounters, rvuDetail]);

  // History filters — the log is only useful as a list if you can slice it:
  // by assignment, by period, by code. Totals recompute for the slice.
  const [fltContract, setFltContract] = useState("all");
  const [fltPeriod, setFltPeriod] = useState("30d");
  const [fltCode, setFltCode] = useState("");
  const filtered = useMemo(() => {
    const pad = (n) => String(n).padStart(2, "0");
    const now = new Date();
    const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const daysAgo = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return iso(d); };
    const thisMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonth = `${lm.getFullYear()}-${pad(lm.getMonth() + 1)}`;
    const inPeriod = (d) => {
      if (!d) return fltPeriod === "all";
      if (fltPeriod === "all") return true;
      if (fltPeriod === "month") return d.startsWith(thisMonth);
      if (fltPeriod === "lastMonth") return d.startsWith(lastMonth);
      if (fltPeriod === "year") return d.startsWith(String(now.getFullYear()));
      return d >= daysAgo(fltPeriod === "7d" ? 7 : fltPeriod === "90d" ? 90 : 30);
    };
    const q = fltCode.trim().toLowerCase();
    return encounters.filter(e =>
      (fltContract === "all" || e.contractId === fltContract)
      && inPeriod(e.date)
      && (!q
        || (e.codes || []).some(c => String(c.code).toLowerCase().includes(q) || String(c.desc || "").toLowerCase().includes(q))
        || String(e.text || "").toLowerCase().includes(q))
    );
  }, [encounters, fltContract, fltPeriod, fltCode]);
  const fltTotal = useMemo(() => filtered.reduce((s, e) => s + rvuOf(e), 0), [filtered]);
  const fltDays = useMemo(() => new Set(filtered.map(e => e.date).filter(Boolean)).size, [filtered]);

  const byDay = useMemo(() => {
    const map = {};
    for (const e of filtered) (map[e.date] = map[e.date] || []).push(e);
    return Object.entries(map).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 90);
  }, [filtered]);

  const reviewTotal = (review?.items || []).reduce((s, it) => s + (it.wRVU || 0) * (it.units || 1), 0);
  const facilityOf = (cid) => { const c = contracts.find(x => x.id === cid); return c ? (c.shortName || c.facility) : undefined; };

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: T.text }}>RVU Log</h3>
        <div style={{ fontSize: 12, color: T.textMuted }}>Say what you did. The AI codes it, you approve it.</div>
      </div>

      {/* Totals */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 14 }}>
        {[["Today", totals.today, null], ["This month", totals.month, "month"], ["All time", totals.all, "all"]].map(([lbl, v, key]) => (
          <div key={lbl} role={key ? "button" : undefined} tabIndex={key ? 0 : undefined}
            onClick={key ? () => setRvuDetail(key) : undefined}
            onKeyDown={key ? (ev => { if (ev.key === "Enter") setRvuDetail(key); }) : undefined}
            style={{ backgroundColor: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", cursor: key ? "pointer" : "default" }}>
            <div style={{ fontSize: 10, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.5 }}>{lbl}</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{v.toFixed(2)}</div>
            <div style={{ fontSize: 10, color: T.textDim }}>wRVU</div>
          </div>
        ))}
      </div>

      {/* Capture */}
      <div style={{ backgroundColor: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 14, marginBottom: 14, boxShadow: T.shadow1 }}>
        <textarea
          aria-label="Describe the work to code"
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={'e.g. "New ED consult for acute subdural, high complexity, did a twist drill at the bedside. Two progress notes on the floor. Level 2 critical care 45 minutes on the ICU patient."'}
          style={{ ...iS, minHeight: 96, resize: "vertical" }}
        />
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button onClick={toggleMic} disabled={mic === "writing"} style={{
            padding: "12px 16px", borderRadius: 12, border: listening ? "none" : `1px solid ${T.border}`,
            backgroundColor: listening ? "#ef4444" : "transparent", color: listening ? "#fff" : T.text,
            fontSize: 14, fontWeight: 700, cursor: "pointer",
          }}>{listening ? `◼ Stop ${clock(micTime)}` : mic === "writing" ? "Writing it out…" : mic === "starting" ? "Starting…" : mic === "held" ? "↻ Try again" : "🎤 Dictate"}</button>
          {mic === "held" && (
            <button onClick={dropRecording} style={{
              padding: "12px", borderRadius: 12, border: `1px solid ${T.border}`, backgroundColor: "transparent",
              color: T.textMuted, fontSize: 13, fontWeight: 700, cursor: "pointer",
            }}>Discard</button>
          )}
          <button onClick={runCoder} disabled={coding || !text.trim()} style={{
            flex: 1, padding: "12px", borderRadius: 12, border: "none",
            background: coding || !text.trim() ? T.border : "linear-gradient(135deg, #10b981, #059669)",
            color: "#fff", fontSize: 15, fontWeight: 800, cursor: coding ? "wait" : "pointer",
          }}>{coding ? "Coding…" : "Code it"}</button>
        </div>
        {err && <div style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: T.danger }}>{err}</div>}

        {/* Type a code directly — works with or without the AI coder */}
        <input aria-label="Type a CPT code or name to add it" value={manualQ} onChange={e => manualSearch(e.target.value)} inputMode="search"
          placeholder="Type a CPT code (e.g. 61312) or name to add it" style={{ ...iS, marginTop: 10 }} />
        {manualResults.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
            {manualResults.map(c => (
              <button key={c.code} onClick={() => addManual(c)} style={{ textAlign: "left", padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.text, fontSize: 13, cursor: "pointer" }}>
                <b>{c.code}</b> {c.shortDesc || c.cmsDesc} {c.wRVU ? `· ${c.wRVU} wRVU` : ""}
              </button>
            ))}
          </div>
        )}

        {/* Review chips */}
        {review && (
          <div style={{ marginTop: 12 }}>
            {review.questions?.length > 0 && (
              <div style={{ fontSize: 12, color: T.warning, fontWeight: 600, marginBottom: 8 }}>
                {review.questions.map((q, i) => <div key={i}>? {q}</div>)}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {review.items.map((it, i) => (
                // The descriptor and the controls used to share one flex line.
                // The controls need about 200px and never shrink, so on a
                // phone the descriptor got what was left, which is one or two
                // words per line. It gets the full width now and the controls
                // sit under it; above 1024px they still fit side by side.
                <div key={i} style={{
                  display: "flex", alignItems: isDesktop ? "center" : "flex-start",
                  flexWrap: isDesktop ? "nowrap" : "wrap", gap: 8,
                  padding: "8px 10px", borderRadius: 10,
                  backgroundColor: T.input, border: `1px solid ${T.border}`,
                }}>
                  <div style={{ minWidth: 0, flex: isDesktop ? 1 : "1 1 100%" }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: T.text }}>
                      {it.code} <span style={{ fontWeight: 500, color: T.textMuted }}>{it.desc}</span>
                    </div>
                    <div style={{ fontSize: 11, color: T.textDim }}>{(it.wRVU || 0).toFixed(2)} wRVU × {it.units} {it.why && `· ${it.why}`}{it.flag && <span style={{ color: T.warning, fontWeight: 700 }}> · {it.flag}</span>}</div>
                  </div>
                  <div style={{
                    display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
                    ...(isDesktop ? {} : { width: "100%", justifyContent: "flex-end" }),
                  }}>
                  <select aria-label={`Assistant surgeon modifier for ${it.code}`} value={it.modifier || ""} onChange={e => setModifier(i, e.target.value)}
                    style={{ ...iS, appearance: "auto", width: "auto", flexShrink: 0, padding: "4px 6px", fontSize: 11.5 }}
                    title="Assistant surgeon modifier">
                    {ASSIST_MODIFIERS.map(m => <option key={m.value} value={m.value}>{m.value ? `Mod ${m.value}` : "No modifier"}</option>)}
                  </select>
                  <button aria-label={`Fewer units of ${it.code}`} onClick={() => setUnits(i, -1)} style={{ padding: "4px 9px", borderRadius: 7, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.text, cursor: "pointer", fontWeight: 800, ...cardActionSize }}>−</button>
                  <span style={{ fontSize: 13, fontWeight: 800, color: T.text, minWidth: 14, textAlign: "center" }}>{it.units}</span>
                  <button aria-label={`More units of ${it.code}`} onClick={() => setUnits(i, 1)} style={{ padding: "4px 9px", borderRadius: 7, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.text, cursor: "pointer", fontWeight: 800, ...cardActionSize }}>+</button>
                  <button aria-label={`Remove ${it.code}`} onClick={() => removeItem(i)} style={{ padding: "4px 8px", borderRadius: 7, border: "none", backgroundColor: T.dangerDim, color: T.danger, cursor: "pointer", fontWeight: 800, ...cardActionSize }}>×</button>
                  </div>
                </div>
              ))}
            </div>

            {surgicalPreview.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <label htmlFor="rvu-case-category" style={{ fontSize: 11.5, fontWeight: 700, color: T.textMuted, display: "block", marginBottom: 4 }}>
                  Case log category, for the {surgicalPreview.length} operative code{surgicalPreview.length === 1 ? "" : "s"} landing there
                </label>
                <select id="rvu-case-category" value={caseCategory} onChange={e => setCaseCategory(e.target.value)} style={{ ...iS, appearance: "auto" }}>
                  <option value="">{suggestedCategory ? `${suggestedCategory} (read from the codes)` : "Other (the codes do not say; pick one)"}</option>
                  {CASE_CATEGORY_GROUPS.map(g => (
                    <optgroup key={g.header} label={g.header}>
                      {g.options.map(o => <option key={o} value={o}>{o}</option>)}
                    </optgroup>
                  ))}
                </select>
                {/* Some category names do not say what is in them. A surgeon
                    looked for a kyphoplasty and found nothing that looked like
                    one, because it lives under a name that lists four other
                    things. This prints the ACGME's own case types. */}
                {CASE_CATEGORY_HINTS[caseCategory || suggestedCategory] && (
                  <div style={{ fontSize: 11.5, color: T.textDim, marginTop: 5, lineHeight: 1.45 }}>
                    Includes: {CASE_CATEGORY_HINTS[caseCategory || suggestedCategory]}
                  </div>
                )}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
              <input type="date" aria-label="Date of service" value={date} onChange={e => setDate(e.target.value)} style={{ ...iS, minWidth: 0, flex: 1 }} />
              {contracts.length > 1 && (
                <select aria-label="Agreement" value={contractId} onChange={e => (e.target.value === SHOW_ENDED ? setShowEnded(true) : setContractId(e.target.value))} style={{ ...iS, appearance: "auto", minWidth: 0, flex: 1 }}>
                  {(() => {
                    const { covering, rest } = contractsForDate(pickableContracts(contracts, contractId, { showEnded, date }), date);
                    const hidden = hiddenEndedCount(contracts, contractId, { showEnded, date });
                    const lbl = (c) => `${c.shortName || c.facility}${termLabel(c) ? ` · ${termLabel(c)}` : ""}`;
                    return (<>
                      {covering.map(c => <option key={c.id} value={c.id}>{lbl(c)}</option>)}
                      {rest.map(c => <option key={c.id} value={c.id}>{lbl(c)} (not scheduled then)</option>)}
                      {hidden > 0 && <option value={SHOW_ENDED}>{showEndedLabel(hidden)}</option>}
                    </>);
                  })()}
                </select>
              )}
            </div>
            {selectedOutOfTerm && (
              <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 8, backgroundColor: T.dangerDim, color: T.danger, fontSize: 12, fontWeight: 600 }}>
                Heads up: {facilityOf(contractId) || "this agreement"}'s term does not include {formatDate(date)}. Pick the agreement you actually worked under so the case lands at the right facility.
              </div>
            )}
            <button onClick={save} style={{
              width: "100%", marginTop: 10, padding: "14px", borderRadius: 12, border: "none",
              background: "linear-gradient(135deg, #10b981, #059669)", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer",
            }}>Save {reviewTotal.toFixed(2)} wRVU</button>
            {saveErr && <div role="alert" style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: T.danger }}>{saveErr}</div>}
          </div>
        )}
        {saveNote && (
          <div style={{ marginTop: 10, padding: "11px 13px", borderRadius: 12, backgroundColor: T.accentDim, border: `1px solid ${T.accent}` }}>
            <div style={{ fontSize: 13, color: T.text, lineHeight: 1.45 }}>{saveNote.text}</div>
            {saveNote.encId && (
              <select aria-label="Case log category" value={caseCategory} onChange={e => setCaseCategory(e.target.value)}
                style={{ ...iS, appearance: "auto", marginTop: 8 }}>
                <option value="">Other (pick one to skip fixing it later)</option>
                {CASE_CATEGORY_GROUPS.map(g => (
                  <optgroup key={g.header} label={g.header}>
                    {g.options.map(o => <option key={o} value={o}>{o}</option>)}
                  </optgroup>
                ))}
              </select>
            )}
            {saveNote.encId && (
              <button onClick={() => addToCaseLog(saveNote)} style={{
                marginTop: 8, padding: "9px 14px", borderRadius: 10, border: `1px solid ${T.accent}`,
                backgroundColor: "transparent", color: T.accent, fontSize: 13, fontWeight: 700, cursor: "pointer",
              }}>Add it to my case log anyway</button>
            )}
          </div>
        )}
      </div>

      {/* Filters — assignment chips, period, code search, sliced totals */}
      {encounters.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
            {[{ id: "all", label: "All" }, ...contracts.filter(c => encounters.some(e => e.contractId === c.id)).map(c => ({ id: c.id, label: c.shortName || (c.facility || "Contract").split(" ").slice(0, 2).join(" ") }))].map(ch => (
              <button key={ch.id} aria-pressed={fltContract === ch.id} onClick={() => setFltContract(ch.id)} style={{
                padding: "6px 12px", minHeight: isDesktop ? undefined : TAP_MIN, borderRadius: 999, fontSize: 12.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
                border: `1px solid ${fltContract === ch.id ? T.accent : T.border}`,
                backgroundColor: fltContract === ch.id ? T.accentDim || "rgba(16,185,129,0.14)" : "transparent",
                color: fltContract === ch.id ? T.accent : T.textMuted,
              }}>{ch.label}</button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <select aria-label="Period" value={fltPeriod} onChange={e => setFltPeriod(e.target.value)} style={{ ...iS, appearance: "auto", minWidth: 0, flex: "0 0 auto", width: "auto" }}>
              <option value="7d">7 days</option>
              <option value="30d">30 days</option>
              <option value="90d">90 days</option>
              <option value="month">This month</option>
              <option value="lastMonth">Last month</option>
              <option value="year">This year</option>
              <option value="all">All time</option>
            </select>
            <input aria-label="Filter by code or description" value={fltCode} onChange={e => setFltCode(e.target.value)} placeholder="Filter by code or description" style={{ ...iS, minWidth: 0, flex: 1 }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 8, padding: "8px 12px", borderRadius: 10, backgroundColor: T.input }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: T.textMuted }}>
              {filtered.length} encounter{filtered.length === 1 ? "" : "s"} · {fltDays} day{fltDays === 1 ? "" : "s"}
            </span>
            <span style={{ fontSize: 15, fontWeight: 800, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{fltTotal.toFixed(2)} wRVU</span>
          </div>
        </div>
      )}

      {/* History */}
      {byDay.length === 0 ? (
        encounters.length > 0 ? (
          <div style={{ fontSize: 13, color: T.textMuted, textAlign: "center", padding: "24px 0" }}>
            No encounters match these filters.
          </div>
        ) : (
        <EmptyState icon={"🧮"} title="No encounters logged"
          subtitle="Dictate or type what you did and the AI turns it into CPT codes with work RVUs." />
        )
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {byDay.map(([day, list]) => (
            <div key={day}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: T.text }}>{formatDate(day)}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: T.accent }}>{list.reduce((s, e) => s + rvuOf(e), 0).toFixed(2)} wRVU</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {list.map(e => (
                  <div key={e.id} role="button" tabIndex={0}
                    onClick={() => openEnc(e)}
                    onKeyDown={ev => { if (ev.key === "Enter") openEnc(e); }}
                    style={{ backgroundColor: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", boxShadow: T.shadow1, cursor: "pointer", textAlign: "left" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        {(e.codes || []).map((c, i) => (
                          <div key={i} style={{ fontSize: 13, color: T.text }}>
                            <b>{c.code}{c.modifier && `-${c.modifier}`}</b>{c.units > 1 ? ` ×${c.units}` : ""} <span style={{ color: T.textMuted }}>{c.desc}</span>
                            <span style={{ color: T.textDim }}> · {((c.wRVU || 0) * (c.units || 1)).toFixed(2)}</span>
                          </div>
                        ))}
                        {facilityOf(e.contractId) && <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>{facilityOf(e.contractId)}</div>}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, flexShrink: 0 }}>
                        <span style={{ fontSize: 13, fontWeight: 800, color: T.accent }}>{rvuOf(e).toFixed(2)}</span>
                        <button aria-label="Delete encounter" onClick={(ev) => { ev.stopPropagation(); if (window.confirm("Delete this encounter?")) deleteItem("encounters", e.id); }} style={{ padding: "4px 6px", borderRadius: 7, border: "none", backgroundColor: T.dangerDim, color: T.danger, cursor: "pointer", ...cardActionSize }}><TrashIcon /></button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tap "This month" or "All time" → scrollable list of every encounter behind that total */}
      <Modal open={!!rvuDetail} onClose={() => setRvuDetail(null)} title={rvuDetail === "all" ? "All time" : "This month"}>
        {rvuDetailByDay.length === 0 ? (
          <div style={{ fontSize: 13, color: T.textMuted, textAlign: "center", padding: "24px 0" }}>No encounters yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {rvuDetailByDay.map(([day, list]) => (
              <div key={day}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: T.text }}>{formatDate(day)}</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: T.accent }}>{list.reduce((s, e) => s + rvuOf(e), 0).toFixed(2)} wRVU</span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {list.map(e => (
                    <div key={e.id} role="button" tabIndex={0}
                      onClick={() => { setRvuDetail(null); openEnc(e); }}
                      onKeyDown={ev => { if (ev.key === "Enter") { setRvuDetail(null); openEnc(e); } }}
                      style={{ backgroundColor: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", boxShadow: T.shadow1, cursor: "pointer", textAlign: "left" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          {(e.codes || []).map((c, i) => (
                            <div key={i} style={{ fontSize: 13, color: T.text }}>
                              <b>{c.code}{c.modifier && `-${c.modifier}`}</b>{c.units > 1 ? ` ×${c.units}` : ""} <span style={{ color: T.textMuted }}>{c.desc}</span>
                              <span style={{ color: T.textDim }}> · {((c.wRVU || 0) * (c.units || 1)).toFixed(2)}</span>
                            </div>
                          ))}
                          {facilityOf(e.contractId) && <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>{facilityOf(e.contractId)}</div>}
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 800, color: T.accent, flexShrink: 0 }}>{rvuOf(e).toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Tap an encounter → see everything in it and edit it in place */}
      <Modal open={!!viewEnc} onClose={closeEnc} title="Encounter">
        {encDraft && (
          <>
            <Field label="Date"><input type="date" value={encDraft.date || ""} onChange={ev => setEncDraft(d => ({ ...d, date: ev.target.value }))} style={iS} /></Field>
            {contracts.length > 0 && (
              <Field label="Facility / contract">
                <select value={encDraft.contractId || ""} onChange={ev => (ev.target.value === SHOW_ENDED ? setShowEnded(true) : setEncDraft(d => ({ ...d, contractId: ev.target.value || null })))} style={{ ...iS, appearance: "auto" }}>
                  <option value="">None</option>
                  {pickableContracts(contracts, encDraft.contractId, { showEnded, date: encDraft.date }).map(c => <option key={c.id} value={c.id}>{c.shortName || c.facility}</option>)}
                  {hiddenEndedCount(contracts, encDraft.contractId, { showEnded, date: encDraft.date }) > 0 && <option value={SHOW_ENDED}>{showEndedLabel(hiddenEndedCount(contracts, encDraft.contractId, { showEnded, date: encDraft.date }))}</option>}
                </select>
              </Field>
            )}

            <div style={{ fontSize: 12, fontWeight: 700, color: T.accent, textTransform: "uppercase", letterSpacing: 0.5, margin: "12px 0 6px" }}>
              What was billed
            </div>
            {(encDraft.codes || []).map((c, i) => (
              // On a phone the code and its description take the first line and
              // the controls sit under it, right-aligned, as the review list
              // above does: on one line the description was squeezed to 0 px
              // and the × ran past the dialog's edge at 375 px.
              <div key={i} style={{ display: "flex", alignItems: "center", flexWrap: isDesktop ? "nowrap" : "wrap", gap: 8, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
                <span style={{ fontSize: 13.5, fontWeight: 800, fontFamily: "monospace", color: T.accent, minWidth: 52, flexShrink: 0 }}>{c.code}</span>
                <span style={{ fontSize: 12.5, color: T.text, flex: isDesktop ? 1 : "1 1 calc(100% - 60px)", minWidth: 0 }}>{c.desc || CPT_DESCS[c.code]?.d || "—"}</span>
                <select aria-label={`Assistant surgeon modifier for ${c.code}`} value={c.modifier || ""} onChange={ev => setEncDraft(d => ({ ...d, codes: d.codes.map((x, j) => j === i ? { ...x, modifier: ev.target.value } : x) }))}
                  style={{ ...iS, appearance: "auto", width: "auto", flexShrink: 0, padding: "3px 6px", fontSize: 11.5, marginLeft: isDesktop ? 0 : "auto" }}
                  title="Assistant surgeon modifier">
                  {ASSIST_MODIFIERS.map(m => <option key={m.value} value={m.value}>{m.value ? `Mod ${m.value}` : "No modifier"}</option>)}
                </select>
                <button aria-label={`Fewer units of ${c.code}`} onClick={() => setEncDraft(d => ({ ...d, codes: d.codes.map((x, j) => j === i ? { ...x, units: Math.max(1, (x.units || 1) - 1) } : x) }))}
                  style={{ padding: "3px 8px", borderRadius: 7, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.text, cursor: "pointer", fontWeight: 800, ...cardActionSize }}>−</button>
                <span style={{ fontSize: 13, fontWeight: 800, color: T.text, minWidth: 14, textAlign: "center" }}>{c.units || 1}</span>
                <button aria-label={`More units of ${c.code}`} onClick={() => setEncDraft(d => ({ ...d, codes: d.codes.map((x, j) => j === i ? { ...x, units: (x.units || 1) + 1 } : x) }))}
                  style={{ padding: "3px 8px", borderRadius: 7, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.text, cursor: "pointer", fontWeight: 800, ...cardActionSize }}>+</button>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "#22c55e", fontVariantNumeric: "tabular-nums", minWidth: 44, textAlign: "right" }}>
                  {(((c.wRVU || CPT_DESCS[c.code]?.w) || 0) * (c.units || 1)).toFixed(2)}
                </span>
                <button aria-label={`Remove ${c.code}`} onClick={() => setEncDraft(d => ({ ...d, codes: d.codes.filter((_, j) => j !== i) }))}
                  style={{ padding: "3px 7px", borderRadius: 7, border: "none", backgroundColor: T.dangerDim, color: T.danger, cursor: "pointer", fontWeight: 800, ...cardActionSize }}>×</button>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", fontSize: 13.5, fontWeight: 800 }}>
              <span style={{ color: T.textMuted }}>Encounter total</span>
              <span style={{ color: "#22c55e", fontVariantNumeric: "tabular-nums" }}>
                {(encDraft.codes || []).reduce((t, c) => t + ((c.wRVU || CPT_DESCS[c.code]?.w || 0) * (c.units || 1)), 0).toFixed(2)} wRVU
              </span>
            </div>

            <input aria-label="Add a code" value={encQ} inputMode="search" placeholder="Add a code: type a number or a name"
              onChange={async ev => {
                setEncQ(ev.target.value);
                if (!ev.target.value.trim()) { setEncResults([]); return; }
                const r = await searchCPT(ev.target.value, { limit: 6 });
                setEncResults(r.results || r || []);
              }} style={{ ...iS, marginTop: 6 }} />
            {encResults.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
                {encResults.map(c => (
                  <button key={c.code} onClick={() => {
                    setEncDraft(d => ({ ...d, codes: [...(d.codes || []), { code: c.code, desc: c.shortDesc || c.cmsDesc || "", units: 1, wRVU: c.wRVU || 0 }] }));
                    setEncQ(""); setEncResults([]);
                  }} style={{ textAlign: "left", padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.text, fontSize: 12.5, cursor: "pointer" }}>
                    <b>{c.code}</b> {c.shortDesc || c.cmsDesc} {c.wRVU ? `· ${c.wRVU} wRVU` : ""}
                  </button>
                ))}
              </div>
            )}

            <Field label="Note"><textarea value={encDraft.note || ""} onChange={ev => setEncDraft(d => ({ ...d, note: ev.target.value }))} style={{ ...iS, minHeight: 70, resize: "vertical", fontFamily: "inherit" }} /></Field>
            {encDraft.spokenText && (
              <div style={{ marginTop: 6, padding: "9px 11px", borderRadius: 10, backgroundColor: T.input, border: `1px solid ${T.border}` }}>
                <div style={{ fontSize: 10.5, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 3 }}>What you dictated</div>
                <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>{encDraft.spokenText}</div>
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button onClick={() => {
                // The note syncs too: no patient identifier in it.
                const refused = identifierRefusal("Not saved", encDraft.note, "save again").replace("the description", "the note");
                setEncErr(refused || null);
                if (refused) return;
                // The wRVU this editor shows (a stored 0 reads the catalog's
                // figure), so a code logged at 0 is saved at what it showed.
                const codes = (encDraft.codes || []).map(c => ({ code: c.code, desc: c.desc, units: c.units || 1, wRVU: c.wRVU || CPT_DESCS[c.code]?.w || 0, modifier: c.modifier || "" }));
                // Refused: the edit stays open with its changes.
                if (editItem("encounters", { ...encDraft, codes }) === false) return;
                // A case log born from this RVU entry froze its codes, wRVU,
                // date and facility at creation, so editing the entry left the
                // case log saying 61312 after the entry said 61313. Carry every
                // change over, in one write per case log, and none when
                // nothing it shows changed. A description or codes the
                // surgeon has edited in Case Logs are theirs: only a field
                // still reading what this entry wrote follows it.
                let leftAsIs = false;
                const kept = new Set();
                if (viewEnc) {
                  const before = viewEnc.codes || [];
                  const codesChanged = caseCodeText(before) !== caseCodeText(codes) || caseRvu(before) !== caseRvu(codes);
                  const dateChanged = (encDraft.date || "") !== (viewEnc.date || "");
                  const contractChanged = encDraft.contractId !== viewEnc.contractId;
                  const opBefore = surgicalCodes(before);
                  // Save writes a case log from the operative codes; "Add to
                  // case log" from every code, also for an operative entry
                  // whose case log was refused at Save. Decided per case log
                  // from what it still shows: its codes, else its title or wRVU.
                  const builtFromAll = (cl) => {
                    if (!opBefore.length) return true;
                    if (cl.cptCodes === caseLogCodes(opBefore, false)) return false;
                    if (cl.cptCodes === caseLogCodes(before, true)) return true;
                    const allTitle = before[0]?.desc || "Case from RVU log";
                    if (allTitle !== caseLogTitle(opBefore) && cl.title === allTitle) return true;
                    return caseRvu(before) !== caseRvu(opBefore) && cl.wRvu === caseRvu(before);
                  };
                  for (const cl of (data.caseLogs || [])) {
                    if (cl?.customFields?.["From RVU entry"] !== encDraft.id) continue;
                    const fromAll = builtFromAll(cl);
                    const was = fromAll ? before : opBefore;
                    const list = fromAll ? codes : surgicalCodes(codes);
                    // "Add to case log" titles a first code with no description this way.
                    const wroteTitle = (t) => t === caseLogTitle(was) || (fromAll && t === "Case from RVU log");
                    const next = { ...cl };
                    let changed = false;
                    if (codesChanged) {
                      if (list.length) {
                        if (cl.cptCodes === caseLogCodes(was, fromAll)) next.cptCodes = caseLogCodes(list, fromAll);
                        else kept.add("CPT codes");
                        if (wroteTitle(cl.title)) next.title = caseLogTitle(list);
                        else kept.add("description");
                        next.wRvu = caseRvu(list);
                        changed = true;
                      } else leftAsIs = true;
                    }
                    if (dateChanged || contractChanged) { next.date = encDraft.date || cl.date; changed = true; }
                    if (contractChanged) next.facility = contracts.find(c => c.id === encDraft.contractId)?.facility || "";
                    if (changed) editItem("caseLogs", next);
                  }
                }
                if (leftAsIs) {
                  setSaveNote({ text: "Saved. No operative code is left on this entry, so its case log was left as it was: edit or delete it in Case Logs.", encId: null });
                  setTimeout(() => setSaveNote(null), 12000);
                } else if (kept.size) {
                  const what = ["description", "CPT codes"].filter(k => kept.has(k)).join(" and ");
                  setSaveNote({ text: `Saved. The case log keeps the ${what} you edited in Case Logs. Its wRVU and date follow this entry.`, encId: null });
                  setTimeout(() => setSaveNote(null), 12000);
                }
                closeEnc();
              }} style={{ flex: 1, padding: "12px", borderRadius: 12, border: "none", background: "linear-gradient(135deg, #10b981, #059669)", color: "#fff", fontSize: 15, fontWeight: 800, cursor: "pointer" }}>Save changes</button>
              <button onClick={closeEnc} style={{ padding: "12px 18px", borderRadius: 12, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.text, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Cancel</button>
            </div>
            {encErr && <div role="alert" style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: T.danger }}>{encErr}</div>}
          </>
        )}
      </Modal>

      <div style={{ marginTop: 14, fontSize: 11, color: T.textMuted, lineHeight: 1.5 }}>
        wRVU values from the CMS Physician Fee Schedule (CY2026 July release). AI-suggested codes
        are a documentation aid, and you approve every code before it saves. Not billing advice.
      </div>
    </div>
  );
}

export default memo(RVULog);
