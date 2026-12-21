import { useState, useRef, useEffect, memo } from "react";
import { startDictation, dictationHints, clock } from "../../utils/dictation";
import { useApp } from "../../context/AppContext";
import { parseCaseDictation } from "../../utils/caseDictation";
import { localISODate as localDate } from "../../utils/helpers";

/**
 * One mic for the case log: dictate the whole case ("right crani for SDH
 * evacuation at Osterly today, no complications"), the AI builds the
 * entry, and the add form opens prefilled for review. Nothing saves until
 * the surgeon taps Save.
 */
function CaseDictate({ categories, onDraft }) {
  const { data, theme: T } = useApp();
  const [mic, setMic] = useState("idle"); // what startDictation() is doing
  const [micTime, setMicTime] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const dictRef = useRef(null);
  useEffect(() => () => dictRef.current?.cancel(), []);

  const begin = () => {
    setErr(null); setTranscript(""); setMicTime(0);
    dictRef.current = startDictation({
      settings: data.settings, hints: dictationHints(data),
      onState: setMic, onTick: setMicTime, onLive: setTranscript, onError: setErr,
    });
  };

  const finish = async () => {
    setErr(null);
    const words = await dictRef.current?.finish();
    if (words === null) return; // cancelled while it was being written out
    // Nothing to build from: the session has said why, or heard nothing.
    if (!words) { setErr(e => e || "Didn't catch anything. Try again."); return; }
    setBusy(true); setErr(null);
    try {
      const draft = await parseCaseDictation(words, data.settings, categories);
      setTranscript("");
      onDraft(draft);
    } catch (e2) {
      // The words survive a parse failure: they become the title as-is
      setErr(e2.message);
      onDraft({ title: words, date: localDate(new Date()), role: "Primary Surgeon" });
      setTranscript("");
    }
    setBusy(false);
  };

  return (
    <div style={{ marginBottom: 10 }}>
      {mic === "idle" && !busy && !transcript && (
        <button onClick={begin} style={{
          width: "100%", padding: "12px", borderRadius: 12,
          border: `1px dashed ${T.accent}`, backgroundColor: "transparent",
          color: T.accent, fontSize: 14, fontWeight: 700, cursor: "pointer",
        }}>🎤 Dictate a case</button>
      )}
      {/* The mic can end on its own (a phone call, five minutes): what was
          said stays, with Done still there to build it. */}
      {(mic !== "idle" || (!!transcript && !busy)) && (
        <div style={{ backgroundColor: T.card, border: `1px solid #ef4444`, borderRadius: 12, padding: "12px 14px" }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#ef4444", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>{{ starting: "Starting…", listening: `Listening… ${clock(micTime)}`, writing: "Writing it out…", held: "Not sent yet" }[mic] || "Stopped listening"}</div>
          <div style={{ fontSize: 14, color: T.text, minHeight: 20, lineHeight: 1.5 }}>{transcript || "Say the case: procedure, side, date, hospital, who with, any complication."}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button onClick={finish} disabled={mic === "writing" || mic === "starting"} style={{
              flex: 1, padding: "11px", borderRadius: 10, border: "none",
              background: "linear-gradient(135deg, #10b981, #059669)", color: "#fff", fontSize: 14, fontWeight: 800, cursor: "pointer",
            }}>{mic === "held" ? "Try again" : "Done, build the case"}</button>
            <button onClick={() => { dictRef.current?.cancel(); setMic("idle"); setTranscript(""); setErr(null); }} style={{
              padding: "11px 14px", borderRadius: 10, border: `1px solid ${T.border}`,
              backgroundColor: "transparent", color: T.textMuted, fontSize: 13, fontWeight: 700, cursor: "pointer",
            }}>Cancel</button>
          </div>
        </div>
      )}
      {busy && (
        <div style={{ padding: "12px", borderRadius: 12, backgroundColor: T.card, border: `1px solid ${T.border}`, fontSize: 13, fontWeight: 700, color: T.textMuted, textAlign: "center" }}>
          Building the case…
        </div>
      )}
      {err && <div style={{ marginTop: 6, fontSize: 12.5, fontWeight: 600, color: T.danger }}>{err}</div>}
    </div>
  );
}

export default memo(CaseDictate);
