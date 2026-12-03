import { useApp } from "../../context/AppContext";
import { BILLING_RETURN_COPY, BILLING_SUPPORT_EMAIL } from "../../utils/billingReturn.js";
import { actionButtonStyle, inlineLinkTap } from "./actionButton.js";

/**
 * What a buyer back from Stripe sees: the payment is being confirmed, it is
 * confirmed, it is taking longer than usual, or Checkout was canceled and
 * nothing was charged. Back from pay first sign-up it is one line and
 * "Add your first license" (onAddFirstLicense; Dismiss where that is not
 * offered). The state lives in useBillingReturn (AppContext), so
 * the line carries over when a confirmed purchase opens the app.
 */
export default function BillingReturnNotice({ onReviewOffers, onAddFirstLicense }) {
  const { limitedLaunch, theme: T, isDesktop } = useApp();
  const notice = limitedLaunch?.billingReturn;
  if (!limitedLaunch?.enabled || !notice || notice.dismissed) return null;
  // Pay first sign-up: already settled before sign-in, so one line and one
  // way forward instead of "Confirming..." then "Confirmed. [Dismiss]".
  // Only a confirmation that really stalls keeps its "Check again".
  const joined = notice.joined === true && notice.phase !== "delayed";
  // "Payment received" only when the answer says the buyer was charged now.
  const copy = joined ? BILLING_RETURN_COPY.joined : notice.phase === "confirming"
    ? (notice.deferred === true ? BILLING_RETURN_COPY.confirmingDeferred : notice.deferred === false ? BILLING_RETURN_COPY.confirming : BILLING_RETURN_COPY.confirmingUnknown)
    : BILLING_RETURN_COPY[notice.phase];
  if (!copy) return null;
  const at = copy.indexOf(BILLING_SUPPORT_EMAIL);
  const text = at < 0 ? copy : <>{copy.slice(0, at)}<a href={`mailto:${BILLING_SUPPORT_EMAIL}`} style={{ color: T.accent, ...inlineLinkTap }}>{BILLING_SUPPORT_EMAIL}</a>{copy.slice(at + BILLING_SUPPORT_EMAIL.length)}</>;
  const button = primary => actionButtonStyle(T, { primary, isDesktop });
  return <aside role="status" aria-live="polite" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "12px 16px", marginBottom: 14,
    background: T.card, color: T.text, border: `1px solid ${joined || notice.phase === "confirmed" ? T.success : T.border}`, borderRadius: 12 }}>
    <p style={{ margin: 0, flex: "1 1 220px", fontSize: isDesktop ? 14 : 16, lineHeight: 1.5 }}>{text}</p>
    {joined ? (onAddFirstLicense
      ? <button type="button" data-billing-first-license="" style={button(true)} onClick={() => { notice.dismiss(); onAddFirstLicense(); }}>{BILLING_RETURN_COPY.addFirstLicense}</button>
      : <button type="button" style={button(false)} onClick={notice.dismiss}>Dismiss</button>)
    : <>
    {notice.phase === "delayed" && <button type="button" style={button(true)} onClick={notice.retry}>Check again</button>}
    {notice.phase === "canceled" && onReviewOffers && <button type="button" style={button(true)} onClick={() => { notice.dismiss(); onReviewOffers(); }}>Review membership options</button>}
    {notice.phase !== "confirming" && <button type="button" style={button(false)} onClick={notice.dismiss}>Dismiss</button>}
    </>}
  </aside>;
}
