import { useState, useCallback, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import { veraArrival } from "./utils/veraOpen.js";
import { AppProvider, useApp, useNotifications } from "./context/AppContext";
import {
  HomeIcon, ScanIcon, CredsIcon, MoreIcon,
  SendIcon, BellIcon, SunIcon, MoonIcon,
  BackIcon, SearchIcon, CheckIcon, PlusIcon,
  AsclepiusIcon, DocsIcon,
  StarIcon,
} from "./components/shared/Icons";
import EmptyState from "./components/shared/EmptyState";
import GetStartedCard from "./components/features/GetStartedCard";
import ProfessionPicker, { chooseProfessionThen } from "./components/features/ProfessionPicker";
import { alertWriteRefused } from "./utils/limitedLaunchAccess.js";
import { clearStartupModuleGuard } from "./utils/startupModule.js";
import CustomCategorySection, { NewCategoryPanel } from "./components/features/CustomCategorySection";
import { liveCategories, unsortedRecords, categoryLabelFor } from "./utils/customCategories";
import SideNav from "./components/shared/SideNav";
import { useDeskKeyboard } from "./hooks/useDeskKeys";
import StatusDot from "./components/shared/StatusDot";
import Modal from "./components/shared/Modal";
import StatusBadge from "./components/shared/StatusBadge";
import ComplianceRing from "./components/shared/ComplianceRing";
import { cat1BucketLabel } from "./constants/creditEquivalence";
import { ShareModal } from "./components/features";
import AdministratorAccessPage, { AdministratorAccessEntry } from "./components/features/AdministratorAccess.jsx";
import ApplicationRecordsPaused from "./components/features/ApplicationRecordsPaused.jsx";
import ProtectedIdentitySection from "./components/features/ProtectedIdentitySection.jsx";
import { PAUSED_APPLICATION_SECTIONS } from "./utils/pausedApplicationRecords.js";
import { CrudSection } from "./components/features";
import { CaseLogSummary } from "./components/features";
import { CaseDictate } from "./components/features";
import { FinanceSection } from "./components/features/locum";
import { academicYearOf, caseWRVU, defaultCaseLogYear, filterLastMonths, yearShowing } from "./utils/caseLogReport";
import { CMESection } from "./components/features";
import { CMEResourcesSection } from "./components/features";
import { CVGenerator } from "./components/features";
import ReadOnlyRecords from "./components/features/ReadOnlyRecords.jsx";
import LaunchAccessNotice from "./components/shared/LaunchAccessNotice.jsx";
import BillingReturnNotice from "./components/shared/BillingReturnNotice.jsx";
import UnansweredInvoices from "./components/shared/UnansweredInvoices.jsx";
import BilledTwiceInvoices from "./components/shared/BilledTwiceInvoices.jsx";
import SyncIssuesNotice from "./components/shared/SyncIssuesNotice.jsx";
import IdentityWaitingNotice from "./components/shared/IdentityWaitingNotice.jsx";
import { deskStickyVars, deskRailStyle, DESK_TOP_BAR_H } from "./components/shared/deskSticky.js";
import OfflineBanner from "./components/shared/OfflineBanner.jsx";
import AppRulesNotice from "./components/shared/AppRulesNotice.jsx";
import { APP_RULES_UNAVAILABLE } from "./utils/appRules.js";
import OfflineUnavailable from "./components/shared/OfflineUnavailable.jsx";
import AccountRecordsLoadError from "./components/shared/AccountRecordsLoadError.jsx";
import LimitedLaunchMembership from "./components/pages/LimitedLaunchMembership.jsx";
import { useSlowLoad, SLOW_LOAD_TEXT } from "./hooks/useSlowLoad.js";
import { reportSlowLoad } from "./lib/errorReport.js";
import { DataExport } from "./components/features";
import { DocumentsSection } from "./components/features";
import { HealthRecordsSection } from "./components/features";
import { ScreeningsSection } from "./components/features";
import { AssistantSection } from "./components/features";
import CPTLookup from "./components/features/CPTLookup";
import PeerNotify from "./components/features/PeerNotify";
import ExistingReferences from "./components/features/ExistingReferences";
import HomeSearch, { SECTIONS } from "./components/features/HomeSearch";
import RenewalInfo from "./components/features/RenewalInfo";
import SetupCard from "./components/features/SetupCard";
import SetupPage from "./components/features/SetupPage";
import NpiPanel from "./components/features/setup/NpiPanel";
import RuleProvenance from "./components/shared/RuleProvenance";
import { BOARD_REQS_META } from "./constants/boardRequirements";
import { reminderLeadDays } from "./utils/reminderPreferences";
import { hasSeparateBoards, STATE_REQS_META } from "./constants/stateRequirements";
import { stateTranscriptModel, shareTranscriptPdf, certificateDocsForModels, prefetchCertificates, certificateFetchTracker, certificatesNotIncludedMessage } from "./utils/cmeTranscriptPdf";
import { LocumDashboard, MultiStateMatrix, RequestsInbox } from "./components/features";
import { takeHeldRefusalNotice } from "./utils/limitedLaunchAccess";
import { useOpenRequests } from "./hooks/useNewRequestCount";
import { useIntakeNotes } from "./hooks/useIntakeNotes";
import { IntakeNotesBanner } from "./components/features/IntakeNotes";
import { useRequestProposals } from "./hooks/useRequestProposals";
import { useForwardingAddresses } from "./hooks/useForwardingAddresses";
import { forwardingSenders } from "./utils/forwardingAddresses";
import { isAppDeepLink, supportDeepLink, takeAppDeepLink, stashAppDeepLink, forgetAppDeepLink } from "./utils/supportDeepLink.js";
import { shareAtHandoff, shareNotStartedMessage } from "./utils/shareHandoff.js";
import { RequestPacketSummary, ApproveSendButton, ReviewButton, canSendOnOneTap, unwrapInvoke, HOME_NOT_FOUND_REASON, HOME_NO_MATCH_REASON } from "./components/features/RequestPacket";
import { actionButtonStyle, cardActionSize, TAP_MIN } from "./components/shared/actionButton";
import { REQUEST_REPLIED_EVENT } from "./components/features/EmailPacketModal";
import { useCallSyncAutoRun } from "./hooks/useCallSync";
import { AuthPage, NotificationCenter, NotificationBanner, AdminMessageCard, SettingsSection, FAQSection, LegalSection, PricingModal, CancellationPage, SupportModal, AdminDashboard } from "./components/pages";
import { useIsAdmin } from "./lib/admin";
import AdminPreviewBanner, { ADMIN_PREVIEW_BANNER_CLEARANCE } from "./components/pages/AdminPreview";
import PayFirstEmailProof from "./components/pages/PayFirstEmailProof.jsx";
import { isNonExpiring, mailtoHref, copyToClipboard, avatarInitials } from "./utils/helpers";
import { referenceSharePayload } from "./utils/referenceDraft.js";
import { installPhoneViewportReset, paintPageBackground } from "./utils/phoneViewport.js";
import { referencesShareTitle, referencesShareText, followUpEmail } from "./utils/shareText";
import { buildSetup, setupOwns, dateless, setupSurfaceCounts } from "./utils/setupTasks";
import { historySummary, DEFAULT_LOOKBACK_YEARS, ADDRESS_KIND_OPTIONS, isWorkAddress } from "./utils/addressHistory";
import { claimBetaAccess, touchLastSeen, supabase, downloadDocumentBlob, COLLECTION_KEYS } from "./lib/supabase";
import { hasNoRecords } from "./utils/dataCounts.js";
import UpdatePrompt from "./components/shared/UpdatePrompt";
import { SignedIn, SignedOut, useAuth, useUser } from "@clerk/clerk-react";
import { evaluateOfflineFallback, CLERK_LOAD_TIMEOUT_MS } from "./utils/offlineSession";
import { createHealthRecordDraft } from "./utils/healthRecordDraft.js";
import {
  STATES, CASE_CATEGORIES, CASE_CATEGORY_GROUPS,
  EDUCATION_TYPES, WORK_HISTORY_TYPES, REFERENCE_RELATIONSHIPS, MALPRACTICE_OUTCOMES,
} from "./constants";
import { boardComplianceFor } from "./utils/boardCompliance";
import { boardTaskSet } from "./utils/boardTasks";
import { stateCmeNeedsAttention, boardNeedsAttention } from "./utils/homeAttention";
import BoardTasks from "./components/shared/BoardTasks";
import { StateCsrPrompt, CsrRuleNote } from "./components/shared/StateDuties";
import { certificationCards, certificationRingComps } from "./utils/certCompliance";
import { licenseFields, licenseTypeTab, privilegeFields, insuranceFields } from "./utils/credentialForms";
import { isAlertable, isInactive, lifecycleNote, needsResolution, LIFECYCLE_LABELS, lifecycleOf, awaitsBoardDate } from "./utils/lifecycle";
import { licenseDeskColumns } from "./components/features/licenseDeskColumns";
import {
  generateId, getStatusColor, getStatusLabel, formatDate, MS_PER_DAY, describeItem, daysUntil,
} from "./utils/helpers";
import ConditionalCmeTopics from "./components/shared/ConditionalCmeTopics";
import AppCardDetails from "./components/shared/AppCardDetails";
import RecordQuestions from "./components/shared/RecordQuestions";
import ProfessionReviewCard from "./components/shared/ProfessionReviewCard";
import CmeReviewSummary from "./components/shared/CmeReviewSummary";
import { cmeReviewSummary, cmeAssessmentLabel, totalHoursLabel, topicRecordLabel, needsPriorCompletionReview, PRIOR_COMPLETION_NOTE, rollingWindowLabel, appCardTitle, appRenewalLine, anchoredRenewalLine, certificationMetLine, mateStatusText } from "./utils/cmePresentation";
import { complianceFor, complianceListFor, standingScore, cardWindowNotes, splitByCycle, alertingStates, resolvePendingLicense, undatedLicenseOnFile, cmeTopics } from "./utils/compliance";
import { topicTags, stillCountingTopics } from "./utils/cmeCore.js";
import { licenseKindOf, isPracticeLicense, isAdvancedPractice } from "./constants/professions";
import { getEducationTypes } from "./constants/credentialTypes";
import { professionMismatches } from "./utils/professionReview";
import { generateAlerts, activeAckFor } from "./utils/notifications";
import { credentialRecords, alertRecords, lapsingRecords } from "./utils/alertItems.js";
import { daysUntilDate, localToday } from "./utils/dateDays.js";
import { addDays, clampQuietDay, latestQuietDay } from "./utils/snoozeLimits.js";
import { clearStateBanner, openActionItems } from "./utils/clearState";
import { selectFavorites } from "./utils/favorites";
import { accessGateStatus } from "./utils/accessGateStatus.js";
import { reloadPage } from "./utils/pageLeave.js";

/* ─── Helpers ─────────────────────────────────────────────────── */

function statusFromColor(color) {
  if (color === "red") return "expired";
  if (color === "orange" || color === "amber") return "expiring";
  if (color === "green") return "active";
  return "draft";
}

/* ─── App Shell ───────────────────────────────────────────────── */

// The email link this page opened on, taken once per page (StrictMode calls a
// state initializer twice; the second call must not find it gone).
let pageDeepLink = null;
const openedOnLink = () => (pageDeepLink ??= takeAppDeepLink());
const LINK_SCREENS = { "#backups": "export", "#requests": "requests" };

// The screen on view, kept for this tab: when iOS discards the installed app
// in the background (he takes a call, checks Mail) and he comes back, the
// page loads again and used to open on Home, a running Work timer out of
// sight two taps away (lab, 2026-10-01). It opens where he was instead, for
// half an hour. sessionStorage: a new tab or window starts on Home.
const LAST_SCREEN_KEY = "credentialdomd.last-screen";
const LAST_SCREEN_MAX_AGE_MS = 30 * 60 * 1000;
const SCREEN_TABS = new Set(["home", "credentials", "documents", "locum", "more"]);
function lastScreen() {
  try {
    const v = JSON.parse(globalThis.sessionStorage?.getItem(LAST_SCREEN_KEY) || "null");
    const age = Date.now() - Number(v?.at);
    if (!v || !SCREEN_TABS.has(v.tab) || !(age >= 0 && age <= LAST_SCREEN_MAX_AGE_MS)) return null;
    return { tab: v.tab, subPage: typeof v.subPage === "string" ? v.subPage : null };
  } catch { return null; }
}
// An email link names its own screen; otherwise the last one, else Home.
let pageScreen = null;
const openingScreen = () => (pageScreen ??= LINK_SCREENS[openedOnLink()]
  ? { tab: "more", subPage: LINK_SCREENS[openedOnLink()] }
  : (!openedOnLink() && lastScreen()) || { tab: "home", subPage: null });

// The current Vera visit for this page (see the screen-change block in App).
const veraVisit = { screen: null, id: 0, kind: "open", onVera: false };

export default function App() {
  // Reaching this render means the root app chunk loaded and mounted, so the
  // startup-module reload guard (AuthGate.jsx, via recoverStartupModule) can
  // be lifted: a later, unrelated chunk-load failure in this tab/build/session
  // still gets its own retry instead of going straight to the error screen.
  useEffect(() => {
    const build = typeof __APP_BUILD_ID__ !== "undefined" ? __APP_BUILD_ID__ : "dev";
    clearStartupModuleGuard({ getItem: key => sessionStorage.getItem(key), setItem: (key, value) => sessionStorage.setItem(key, value) }, build);
  }, []);
  const [tab, setTab] = useState(() => openingScreen().tab);
  const [subPage, setSubPage] = useState(() => openingScreen().subPage);
  // Each arrival at Vera is a visit; veraOpen.js decides whether it opens on
  // a new chat (the owner's rule) or keeps the conversation it came back to
  // (her own record card, or iOS reopening the app on her mid-task). Worked
  // out as the screen changes, never per mount, so a re-mount keeps the chat.
  {
    const screen = `${tab}|${subPage || ""}`;
    const v = veraVisit;
    if (v.screen !== screen) {
      const toVera = subPage === "assistant";
      const kind = veraArrival({ toVera, fromVera: v.onVera, first: v.screen === null });
      if (kind) { v.id += 1; v.kind = kind; }
      v.screen = screen; v.onVera = toVera;
    }
  }
  useEffect(() => {
    try { globalThis.sessionStorage?.setItem(LAST_SCREEN_KEY, JSON.stringify({ tab, subPage: typeof subPage === "string" ? subPage : null, at: Date.now() })); }
    catch { /* storage unavailable: the next load opens on Home */ }
  }, [tab, subPage]);
  const [navRecord, setNavRecord] = useState(null); // { sec, id } from Vera / deep links
  const handleNavigate = useCallback((t, sub, record) => { setTab(t); setSubPage(sub); if (record) setNavRecord({ ...record, nonce: Date.now() }); }, []);

  // The email link this tab opened on: reply emails link to /app/#support/<ticket
  // id> (older ones to /app/#support), backup emails to /app/#backups (More >
  // Data & Backup, the one place a link to the archive is minted), and the
  // "we read your forwarded request" email to /app/#requests (More >
  // Requests). main.jsx keeps it in sessionStorage before sign-in can drop it
  // (utils/supportDeepLink.js captureAppDeepLink); it is taken back here, in
  // App, and held until its screen is on view. Taken in AppInner, it was lost
  // when AppInner mounted again (the offline fallback giving way to Clerk as
  // it loaded late) and on a Reload after a failed first load (link audit,
  // 2026-10-01).
  const [deepLink, setDeepLink] = useState(openedOnLink);
  const settleDeepLink = useCallback(() => setDeepLink(""), []);
  // Mail can reuse a tab whose app is already mounted. A fragment change
  // does not reload React, so route it just like a link opened at startup.
  useEffect(() => {
    const openLink = () => {
      if (!isAppDeepLink(window.location.hash)) return;
      const link = takeAppDeepLink();
      const screen = LINK_SCREENS[link];
      if (screen) { setTab("more"); setSubPage(screen); setNavRecord(null); }
      setDeepLink(link);
    };
    window.addEventListener("hashchange", openLink);
    openLink(); // A link may arrive while the app chunk is loading.
    return () => window.removeEventListener("hashchange", openLink);
  }, []);

  // Kept for this tab until its screen is on view, from the first render:
  // App renders the sign-in screen too, and Clerk's email-code sign-in ends
  // in a new page load of /app/ (or Safari discards the tab while he is in
  // Mail for the code). Taken from storage here and nowhere else, the link
  // was gone by then and the page opened on Home (link audit, 2026-10-01).
  useEffect(() => {
    if (deepLink) stashAppDeepLink(deepLink);
    else forgetAppDeepLink();
  }, [deepLink]);
  const inner = <AppInner tab={tab} setTab={setTab} subPage={subPage} setSubPage={setSubPage} navRecord={navRecord} deepLink={deepLink} settleDeepLink={settleDeepLink} />;

  // ─── Offline fallback (src/utils/offlineSession.js) ────────
  // Clerk gates the whole render, and offline it never reaches loaded
  // state. When the network is genuinely down AND this device recorded a
  // last signed-in identity AND that identity's own cache parses, render
  // the real app in offline mode as that identity. A slow Clerk on a
  // working network never activates this: the browser must say offline, or
  // Clerk must time out AND a same-origin probe must fail.
  const { isLoaded: clerkLoaded } = useUser();
  // Match SignedOut's verdict, including a session with unfinished auth tasks.
  const { userId: signedInUserId } = useAuth();
  const [offlineSession, setOfflineSession] = useState(null);
  // The real auth verdict always wins the moment it arrives — including
  // "signed out": the render below ignores offlineSession once clerkLoaded
  // is true, so SignedIn/SignedOut take over without any state juggling.

  useEffect(() => {
    if (clerkLoaded || offlineSession) return;
    let cancelled = false;
    const evaluate = async (clerkTimedOut) => {
      const sess = await evaluateOfflineFallback({ clerkLoaded: false, clerkTimedOut });
      if (!cancelled && sess) setOfflineSession(sess);
    };
    // Browser says there is no network at all: no need to wait out Clerk.
    if (typeof navigator !== "undefined" && navigator.onLine === false) evaluate(false);
    const timer = setTimeout(() => evaluate(true), CLERK_LOAD_TIMEOUT_MS);
    const onOffline = () => evaluate(false);
    window.addEventListener("offline", onOffline);
    // Cleanup runs when Clerk loads: the pending timeout dies with it, so a
    // Clerk that arrives late can never race an activation.
    return () => { cancelled = true; clearTimeout(timer); window.removeEventListener("offline", onOffline); };
  }, [clerkLoaded, offlineSession]);

  return (
    <>
      {offlineSession && !clerkLoaded ? (
        <AppProvider onNavigate={handleNavigate} offlineSession={offlineSession}>
          {inner}
          <OfflineBanner />
          <AppRulesNotice />
          <AdminPreviewBanner aboveOffline />
        </AppProvider>
      ) : (
        <>
          <SignedOut>
            <AuthPage />
          </SignedOut>
          <SignedIn>
            <AppProvider onNavigate={handleNavigate}>
              {inner}
              <AppRulesNotice />
              {/* Outside AppInner so it also shows on the pending and paused screens. */}
              <AdminPreviewBanner />
              {/* Pay-first sign-up: docs@ turns on at the first email-code sign-in. */}
              <PayFirstEmailProof />
            </AppProvider>
          </SignedIn>
        </>
      )}
      {/* Keep manual updates available at sign-in, but never interrupt email
          entry or provider verification with an automatic cache wipe/reload. */}
      <UpdatePrompt allowAutomaticUpdates={clerkLoaded && Boolean(signedInUserId)} />
    </>
  );
}

/* ─── Pro Gate Overlay ────────────────────────────────────────── */
function ProGate({ T, onUpgrade, featureName }) {
  return (
    <div style={{
      position: "absolute", inset: 0, zIndex: 10,
      backgroundColor: T.bg + "e8",
      backdropFilter: "blur(4px)",
      display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center",
      borderRadius: 16, padding: "32px 24px", textAlign: "center",
    }}>
      <div style={{
        width: 56, height: 56, borderRadius: 28,
        background: "linear-gradient(135deg, #10b981, #3b82f6)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 24, marginBottom: 16,
        boxShadow: "0 4px 16px rgba(16,185,129,0.3)",
      }}>🔒</div>
      <div style={{ fontSize: 17, fontWeight: 800, color: T.text, marginBottom: 6 }}>
        {featureName}: Pro Feature
      </div>
      <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 20, maxWidth: 260 }}>
        Upgrade to Pro to unlock this feature and everything else CredentialDOMD has to offer.
      </div>
      <button
        onClick={onUpgrade}
        style={{
          padding: "13px 28px", borderRadius: 14, border: "none",
          background: "linear-gradient(135deg, #10b981, #059669)",
          color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer",
          boxShadow: "0 4px 14px rgba(16,185,129,0.35)",
        }}
      >
        Upgrade to Pro →
      </button>
    </div>
  );
}

function AppInner({ tab, setTab, subPage, setSubPage, navRecord, deepLink = "", settleDeepLink = () => {} }) {
  // null until the physician picks a year: Case Logs then opens on the
  // default from the cases themselves (defaultCaseLogYear), below.
  const [caseLogYearPick, setCaseLogYear] = useState(null);
  const [caseDraft, setCaseDraft] = useState(null);
  // A new licence record opened prefilled from elsewhere (a state card's
  // "Add it" for its controlled substance registration): the physician
  // reviews and saves; nothing is written without their tap.
  const [licenseDraft, setLicenseDraft] = useState(null);
  const { data, loaded, appRulesLaunchFailed, retryAppRules, recordsLoadIssue, identityWaiting, loadedFrom, theme: T, isDark, toggleTheme, isDesktop, allTrackedStates, addItem, editItem, updateSettings, deleteItem, toggleFavorite, user, authChecked, offlineMode, signOut, isPro, plan, hasSubscription, isFreeBeta, isLifetime, limitedLaunch, credentialReadOnly, manage, userIdRef } = useApp();
  const phoneContentRef = useRef(null);
  // Each section opens at its heading. Keep this scroller mounted so saves,
  // background refreshes and modal drafts retain their current position.
  useLayoutEffect(() => {
    if (!isDesktop && phoneContentRef.current) phoneContentRef.current.scrollTop = 0;
  }, [tab, subPage, user?.id, isDesktop]);
  // The bottom menu stuck high after the keyboard closed (ticket 23920b06):
  // the page carries the app's background, and on phones a document the
  // keyboard left scrolled goes back to the top (utils/phoneViewport.js).
  useEffect(() => { paintPageBackground(document, T.bg); }, [T.bg]);
  useEffect(() => (isDesktop ? undefined : installPhoneViewportReset(window, document)), [isDesktop]);
  const draftResumeOwner = useRef(null);
  useEffect(() => {
    if (!loaded || !authChecked || credentialReadOnly || !user?.id || !userIdRef?.current) return;
    if (draftResumeOwner.current === user.id) return;
    // Respect navigation and deep links instead of pulling an active reader
    // back to an unfinished form after the asynchronous page-liveness check.
    if (tab !== "home" || navRecord || window.location.hash) { draftResumeOwner.current = user.id; return; }
    const owner = user.id, profileId = userIdRef.current;
    const store = createHealthRecordDraft({ accountId: owner });
    const legacy = store?.read();
    if (legacy && (!legacy.editId || data.healthRecords?.some(item => item.id === legacy.editId))) {
      draftResumeOwner.current = owner;
      setTab("credentials"); setSubPage("healthRecords");
      return;
    }
    let live = true;
    const wanted = () => live && userIdRef.current === profileId && !window.location.hash;
    const take = result => {
      if (!wanted() || result?.waiting || result?.stopped) return;
      draftResumeOwner.current = owner;
      if (result?.restore) { setTab("credentials"); setSubPage("healthRecords"); }
    };
    // The live form writes the shared, page-aware ledger, not the old
    // session-only slot. Peek without moving its draft: Health Records must
    // still find and claim it after this navigation. Another live tab's form
    // remains in that tab, and an edit waits for its record to be read.
    const picked = store?.pick({ peek: true, records: data.healthRecords || [], recordsRead: false, stillWanted: wanted });
    if (picked?.then) picked.then(take, () => {}); else take(picked);
    return () => { live = false; };
  }, [loaded, authChecked, credentialReadOnly, user?.id, tab, navRecord, data.healthRecords, userIdRef, setTab, setSubPage]);
  const shareOwner = userIdRef?.current ?? user?.id;
  const shareScopeRef = useRef(null);
  if (!shareScopeRef.current || shareScopeRef.current.owner !== shareOwner) shareScopeRef.current = { owner: shareOwner, live: true };
  const shareScope = shareScopeRef.current;
  const currentShare = () => shareScope.live && shareScopeRef.current === shareScope && (userIdRef?.current ?? user?.id) === shareOwner;
  useEffect(() => { shareScope.live = true; return () => { shareScope.live = false; }; }, [shareScope]);
  const defaultCaseYear = useMemo(() => defaultCaseLogYear(data.caseLogs), [data.caseLogs]);
  const caseLogYear = caseLogYearPick ?? defaultCaseYear;
  // Admin, from public.app_admins by way of ai-proxy's status GET. A hook, so
  // the Admin card appears when that answer lands rather than one render too
  // late. It gates a card, not a permission: every admin view and every admin
  // function asks the server again.
  const isAdmin = useIsAdmin();
  // Admin > Preview as: while on, the app renders as the chosen membership
  // sees it, so the Admin card and page are hidden until Exit preview.
  const adminPreview = limitedLaunch.access?.adminPreview || null;
  const [showPricing, setShowPricing] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [supportTab, setSupportTab] = useState("new");
  // A reply email's ticket (/app/#support/<id>): the sheet opens that ticket.
  const [supportTicketId, setSupportTicketId] = useState(null);
  const [veraSeed, setVeraSeed] = useState(null); // first question for Vera, from Home search
  const [veraRequest, setVeraRequest] = useState(null); // {id, from_addr, subject}: the document request Vera is working
  // The open requests themselves, not just a count: the newest one's proposal
  // is what the Home banner sends with one tap. A row that arrived without a
  // proposal, or whose proposal predates the newest upload, is rebuilt on
  // the client by the same hook the inbox mounts, so the banner's button
  // and the inbox's card never disagree about what is ready.
  // A pending account (signed up, not paid) is on the membership page: the
  // request and forwarding panels read nothing for it, on load or on focus
  // (signup review 2026-10-07).
  const pendingMember = limitedLaunch.enabled === true && limitedLaunch.access?.accessStatus === "pending";
  const { rows: openRequests, count: newRequestCount, refresh: refreshRequests } = useOpenRequests(userIdRef, loaded && !pendingMember);
  const openRequestRows = useRequestProposals(openRequests);
  // What informational mail entered or offers (no email goes out for one):
  // the newest on Home, all of them in More > Requests, counted in its badge.
  const { notes: intakeNotes } = useIntakeNotes({ enabled: !pendingMember });
  const requestsBadge = newRequestCount + intakeNotes.length;
  // The request Home's Review link opens. The inbox reports back once it
  // has opened it, and the id is cleared so a later trip to More > Requests
  // starts on the list.
  const [requestsOpenId, setRequestsOpenId] = useState(null);
  const onRequestOpened = useCallback(() => setRequestsOpenId(null), []);
  // Which addresses are MINE (account email plus confirmed forwarding
  // addresses): a request whose from_addr is one of them has no requester, and
  // the banner must say so instead of offering a send that can only fail.
  //
  // This one stays forwardingSenders and must NOT become routableSenders.
  // requesterMissing() in components/features/RequestPacket.js consumes it
  // (through ownAddresses on RequestPacketSummary and ApproveSendButton) to
  // ask "is the requester on this request just me?", and the answer is yes
  // whether or not the account address is confirmed for inbound routing. Swap
  // in the routable list and an unconfirmed account address stops matching:
  // the banner then stops detecting a requester-not-found request and offers a
  // send that mails the packet straight back to the physician. The routable
  // list answers a different question and is used in RequestsInbox.jsx.
  const { rows: forwardingRows } = useForwardingAddresses({ enabled: !pendingMember });
  // settings.verifiedEmail is profiles.verified_email, server-owned and
  // read-only here. It is one of the physician's own addresses and was left
  // out, so a request whose From: was their provider-verified mailbox looked
  // like a real requester and the banner offered a send back to themselves.
  const ownSenders = useMemo(
    () => forwardingSenders(data.settings?.email || user?.email || "", forwardingRows, { verifiedEmail: data.settings?.verifiedEmail || "" }),
    [data.settings?.email, data.settings?.verifiedEmail, user?.email, forwardingRows],
  );
  // The packet that just went out from the banner. Held until the physician
  // clears it, because the next open request would otherwise slide its own
  // green button into the same spot within one round trip of the tap, and a
  // second tap "to make sure" mailed a different credentialer's packet.
  const [lastSent, setLastSent] = useState(null); // { id, to, attached }
  // Every request the banner has sent this session, kept out of the
  // banner's rows until the fetch catches up. The open rows still hold the
  // sent row for one round trip after the tap, so the strip read "Next
  // request (1 waiting)" when nothing was, and a tap inside that window
  // cleared lastSent and put the packet just sent back under a live green
  // button; the second tap got 409 from the claim. Ids, not lastSent, so
  // clearing the strip cannot reopen the window.
  const [bannerSentIds, setBannerSentIds] = useState([]);
  // Desk keys (`/`, `n`, Esc) live in hooks/useDeskKeys.js. When the screen
  // on view has no search field, `/` goes Home, whose box searches everything.
  useDeskKeyboard({ onSearchFallback: () => { setTab("home"); setSubPage(null); } });


  const [locumSeed, setLocumSeed] = useState(null); // {sub, id, contractId} to open in the Locum dashboard from search
  // Home's card of invoices that went out (or may have) and are not recorded
  // (UnansweredInvoices): opens the screen that answers one, Work log on the
  // agreement it went out from, or Expenses.
  const openUnansweredInvoice = (n) => {
    const sub = n?.kind === "EXP" ? "expenses" : "work";
    setLocumSeed({ sub, contractId: sub === "work" ? n?.contractId || null : null });
    setTab("locum"); setSubPage(sub);
  };
  // Home's card of a recorded invoice that bills work another invoice bills
  // (BilledTwiceInvoices): opens the Invoices tab, where it is deleted.
  const openInvoicesTab = () => {
    setLocumSeed({ sub: "invoices" });
    setTab("locum"); setSubPage("invoices");
  };
  // A support link (App holds it, deepLink): the sheet opens on "Your
  // tickets", and on that ticket, on every mount until it is closed. The
  // tab of a #backups or #requests link is App's own; the link is done once
  // the records are on view.
  useEffect(() => {
    const supportLink = supportDeepLink(deepLink);
    if (!supportLink) return;
    setSupportTab("tickets");
    setSupportTicketId(supportLink.ticketId);
    setShowSupport(true);
  }, [deepLink]);
  useEffect(() => {
    if (deepLink && !supportDeepLink(deepLink) && loaded && !recordsLoadIssue) settleDeepLink();
  }, [deepLink, loaded, recordsLoadIssue, settleDeepLink]);
  // Reload, asked for by a screen that stopped the app: the email link this
  // tab opened on, not yet on view, is kept for the page that loads next.
  const reloadKeepingLink = useCallback(() => {
    if (deepLink) stashAppDeepLink(deepLink);
    reloadPage();
  }, [deepLink]);
  // "Loading..." that lasts: Reload is offered, and the wait is reported once
  // (hooks/useSlowLoad.js). Kept above the loading screens: hooks cannot be conditional.
  // A wait reported slow counts as recovered only when the account loaded:
  // AppContext also sets loaded on an error screen and on the read-only
  // device copy it opens when the cloud read fails (ticket ebf25bf0).
  const loadEndedBadly = !!(recordsLoadIssue || limitedLaunch?.initializationError || identityWaiting || (loadedFrom === "local" && !offlineMode));
  const loadSlow = useSlowLoad(!authChecked ? "sign-in" : !loaded ? "account" : null,
    { report: reportSlowLoad, failed: loadEndedBadly });
  const [shareItem, setShareItem] = useState(null);
  const [shareSection, setShareSection] = useState(null);
  const [searchQ, setSearchQ] = useState("");
  const [shareFilter, setShareFilter] = useState("all");
  const [notifCenterOpen, setNotifCenterOpen] = useState(false);
  // "Add one of these" from setup: open that section's add form, and
  // remember where the physician came from so the close comes back.
  const [autoAdd, setAutoAdd] = useState(null); // { sec, returnTo }
  // {sec, id} — opens that record's edit form after navigating (Home → fix-it links)
  const [autoEditTarget, setAutoEditTarget] = useState(null);

  // The return trip has to outlive autoEditTarget, which is cleared the
  // moment the form OPENS. Held separately so the close can still find it.
  const [autoEditReturn, setAutoEditReturn] = useState(null); // {sec, back}

  // Which setup task's drawer to open when the Setup page mounts.
  const [setupTask, setSetupTask] = useState(null);
  const openSetup = useCallback((taskId = null) => {
    setSetupTask(taskId);
    setTab("more"); setSubPage("setup");
  }, [setTab, setSubPage]);

  // A deep link out of setup has to come back, or the page leaks physicians
  // into Credentials the way every fix-it link in the app used to.
  const goBackTo = useCallback((back) => {
    if (!back) return;
    if (back.subPage === "setup") setSetupTask(back.taskId || null);
    setTab(back.tab); setSubPage(back.subPage || null);
  }, [setTab, setSubPage]);

  // Target props for a section: "view" opens the record's details (a tap from
  // the dashboard, search, or Vera), "edit" opens the form on a specific
  // field (the fix-this-expiration cards).
  const crudTarget = useCallback((sec) => {
    // Deep links out of setup come back. The trip is read from autoEditReturn,
    // not autoEditTarget, because the target is already gone by the time the
    // form closes: CrudSection fires onAutoEditDone on the tick it OPENS.
    const onAutoEditClosed = autoEditReturn?.sec === sec
      ? () => { const back = autoEditReturn.back; setAutoEditReturn(null); goBackTo(back); }
      : undefined;
    // An "add one" deep link takes the same return trip as an edit: the add
    // form parks its returnTo on open and CrudSection fires the close.
    const adding = autoAdd?.sec === sec
      ? {
          autoOpen: true,
          onAutoOpenDone: () => {
            setAutoEditReturn(autoAdd.returnTo ? { sec, back: autoAdd.returnTo } : null);
            setAutoAdd(null);
          },
        }
      : null;
    if (autoEditTarget?.sec !== sec) {
      return { ...(onAutoEditClosed ? { onAutoEditClosed } : {}), ...(adding || {}) };
    }
    const edit = autoEditTarget.mode === "edit";
    return {
      autoEditId: edit ? autoEditTarget.id : null,
      autoFocusField: edit ? (autoEditTarget.focus || null) : null,
      // Fired on OPEN. Park the return trip here; always overwrite, so a
      // later deep link with no returnTo cannot inherit a stale one.
      onAutoEditDone: () => {
        setAutoEditReturn(edit && autoEditTarget.returnTo ? { sec, back: autoEditTarget.returnTo } : null);
        setAutoEditTarget(null);
      },
      onAutoEditClosed,
      autoViewId: edit ? null : autoEditTarget.id,
      onAutoViewDone: () => setAutoEditTarget(null),
      ...(adding || {}),
    };
  }, [autoEditTarget, autoEditReturn, autoAdd, goBackTo]);

  /** Setup's "add one of these" links: navigate, open the add form, come back. */
  // No taskId means no return trip: the Home empty-state card sends the
  // physician to Licenses to stay there, the way it always has.
  const openAddIn = useCallback((sec, taskId = null) => {
    setAutoAdd({ sec, returnTo: taskId ? { tab: "more", subPage: "setup", taskId } : null });
    setTab("credentials"); setSubPage(sec);
  }, [setTab, setSubPage]);

  // Beta gate: invite-only. The answer comes from the server and only from
  // the server: claim_beta_access() returns 'active' for an app_admins member
  // (it checks is_admin(pid) first), for an account already marked active,
  // and for an invited address, and 'pending' otherwise. Admins are still
  // always in; they are let in by the same RPC as everyone else.
  //
  // There used to be a client short-circuit here: isAdminUser(user) matched a
  // hardcoded address list against every address on the Clerk account,
  // verified or not, and set access to 'active' without asking anything. With
  // Clerk sign-up open, typing admin@credentialdomd.com into your own Clerk
  // profile as a secondary address was enough to skip the invite screen
  // below. The gate is the product; it does not get a client-side bypass.
  const [legacyAccess, setAccess] = useState(null);
  const launchAccessEnabled = limitedLaunch.enabled, refreshLaunchAccess = limitedLaunch.refresh;
  // The protected membership snapshot is the only online access decision in
  // launch mode. Never run the historical invitation-grant RPC in this mode.
  const access = limitedLaunch.initializationError ? null : limitedLaunch.enabled
    ? (offlineMode ? (data.settings?.accessStatus === "active" ? "active" : "pending") : limitedLaunch.access?.accessStatus ?? (data.settings?.accessStatus === "active" ? "active" : null))
    : legacyAccess;
  const recheckAccess = useCallback(async () => {
    if (!user) return;
    if (launchAccessEnabled) { await refreshLaunchAccess(); return; }
    // Offline session: the server can't be asked, so the cached answer from
    // the last real load decides — same fallback the RPC failure path uses.
    if (offlineMode) { setAccess(data.settings?.accessStatus === "active" ? "active" : "pending"); return; }
    const r = await claimBetaAccess();
    if (r === "unknown") setAccess(data.settings?.accessStatus === "active" ? "active" : "pending");
    else setAccess(r);
  }, [user, offlineMode, data.settings?.accessStatus, launchAccessEnabled, refreshLaunchAccess]);
  useEffect(() => {
    if (!loaded || !user) return;
    // Launch mode: the access hook asks by itself as the profile becomes
    // ready; this joins that check (or asks nothing while the answer is
    // fresh) instead of sending a second one on every load.
    if (launchAccessEnabled && typeof limitedLaunch.ensure === "function") void limitedLaunch.ensure();
    else recheckAccess();
    if (offlineMode) return; // presence pings can only fail offline
    touchLastSeen();
    const t = setInterval(touchLastSeen, 15 * 60 * 1000);
    return () => clearInterval(t);
  }, [loaded, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A "not kept" alert a share's hand-off held for his return, on a page iOS
  // discarded before he came back (limitedLaunchAccess takeHeldRefusalNotice):
  // said once his records are on screen.
  useEffect(() => {
    if (!loaded || !user?.id) return;
    // Asked of the other open tabs first (a hold still open there says its own).
    takeHeldRefusalNotice(user.id).then((notice) => {
      if (notice) { try { window.alert(notice); } catch { /* no window */ } }
    }).catch(() => {});
  }, [loaded, user?.id]);

  // Vera's open_record lands here: the section is already selected by
  // handleNavigate; open the record itself. (Must stay above the loading
  // early-returns: hooks cannot be conditional.)
  useEffect(() => {
    if (navRecord?.sec === "licenses" && navRecord.prefill) { setLicenseDraft(navRecord.prefill); return; }
    if (!navRecord?.id) return;
    const sec = SECTIONS.find(x => x.key === navRecord.sec);
    if (!sec) return;
    if (sec.tab === "credentials") setAutoEditTarget({ sec: sec.key, id: navRecord.id });
    else if (sec.tab === "locum") setLocumSeed({ sub: sec.sub, id: navRecord.id });
  }, [navRecord?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Certificate bytes for Home's Renewal packet, fetched while Home is on
  // screen rather than inside the tap (a download awaited there would cost
  // the share sheet its user gesture). Only the certificates of entries in
  // the current window of a state that shows a Renewal packet button, and
  // only those missing their bytes on this device; held here, never written
  // into documents. One fetched, or failed for good, is not fetched again
  // this session; one that timed out or was fetched offline is fetched again
  // on the next visit to Home or when the connection comes back, so a
  // packet sent later does not leave it out for a reason that has passed.
  const [packetCerts, setPacketCerts] = useState(null);
  const packetFetch = useRef(null);
  if (!packetFetch.current) packetFetch.current = { tracker: certificateFetchTracker(), onHome: false, retry: 0 };
  const [packetRetry, setPacketRetry] = useState(0);
  useEffect(() => {
    const again = () => setPacketRetry(n => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, []);
  useEffect(() => {
    const f = packetFetch.current;
    if (tab !== "home") { f.onHome = false; return; }
    if (!f.onHome || f.retry !== packetRetry) { f.tracker.retryLater(); f.onHome = true; f.retry = packetRetry; }
    if (!loaded) return;
    const docs = f.tracker.toFetch(certificateDocsForModels(allTrackedStates.map(st => stateTranscriptModel(data, st))));
    if (!docs.length) return;
    f.tracker.started(docs);
    // Not cancelled when data changes: the background document download
    // changes data while this runs, and a dropped result would never be
    // fetched again. Results are keyed by document id, so a late one is
    // harmless.
    prefetchCertificates(docs, { download: downloadDocumentBlob, budgetMs: 10000 })
      .then(fetched => {
        f.tracker.finished(docs, fetched);
        setPacketCerts(prev => new Map([...(prev || []), ...fetched]));
      })
      .catch(() => f.tracker.finished(docs, null));
  }, [loaded, tab, data, allTrackedStates, packetRetry]);

  // A link to one case (search, Favorites, Vera, Home's "Cases to complete")
  // lands on a year that lists it: Case Logs shows one academic year at a
  // time, and a case outside it was never found, so nothing opened and the
  // stale link popped the case open later when the year changed. A link to a
  // case that no longer exists is dropped for the same reason.
  useEffect(() => {
    if (autoEditTarget?.sec !== "caseLogs") return;
    const rec = (data.caseLogs || []).find(c => c && c.id === autoEditTarget.id);
    if (!rec) { if (loaded) setAutoEditTarget(null); return; }
    const y = yearShowing(rec, caseLogYear);
    if (y !== caseLogYear) setCaseLogYear(y);
  }, [autoEditTarget, data.caseLogs, caseLogYear, loaded]);

  useNotifications();
  // ANMG on-call shifts from CallSync: checked once a day when the app
  // opens, on the devices where the calendar link is saved (Sched. tab).
  useCallSyncAutoRun();

  const alerts = useMemo(() => generateAlerts(data), [data]);
  const alertCount = alerts?.count || 0;

  // Renewal packet = the board-ready CME transcript PDF (state cycle window,
  // requirement lines, every in-window activity), with each linked
  // certificate image on a following page and each PDF certificate as a
  // separate file in the same share. A certificate that could not be read is
  // named in the PDF's index as not included, and the physician is told.
  // When no PDF can be built for a state (no window, no entries) it says why.
  // `kind` is a PA's or NP's card licence ("aprn", "rn", "pa"); a physician's
  // card passes none and gets the state's medical licence transcript.
  const sendRenewalPacket = useCallback(async (st, kind) => {
    if (!currentShare()) return;
    const model = kind ? stateTranscriptModel(data, st, { certFiles: packetCerts, kind }) : stateTranscriptModel(data, st, { certFiles: packetCerts });
    if (model.error) { window.alert(model.error); return; }
    // Logged as the file goes to the share sheet (a desktop download is not
    // a send, and share_log's method CHECK has no "download"). On the iPhone
    // app the sheet often never answers once Mail takes over, and the packet
    // that went was never recorded, nor was he told a certificate was left
    // out (HOME-017). Which ones is known before the sheet opens; it is said
    // once he is back (an alert before the share would spend the tap).
    let logId = null, missingNote = "", told = false;
    const tell = () => { if (currentShare() && missingNote && !told) { told = true; window.alert(missingNote); } };
    try {
      const sent = await shareTranscriptPdf(model, {
        isCurrent: currentShare,
        onHanded: ({ model: going }) => {
          logId = generateId();
          addItem("shareLog", { id: logId, itemId: null, itemName: `${st} renewal packet`, section: "cme", method: "share", recipient: "", sentAt: new Date().toISOString() });
          missingNote = certificatesNotIncludedMessage(going);
        },
        onUndo: () => { if (logId) deleteItem("shareLog", logId); logId = null; missingNote = ""; },
        onUnanswered: tell,
      });
      if (!currentShare()) return;
      // From what was actually sent (see shareTranscriptPdf), not the model
      // before the build.
      if (sent?.method === "download") missingNote = certificatesNotIncludedMessage(sent.model);
      if (sent) tell();
    } catch (err) {
      if (!currentShare()) return;
      if (err?.name !== "AbortError") window.alert(err?.name === "ShareBusy" ? err.message : `Could not build the transcript PDF: ${err.message}`);
    }
  }, [data, addItem, deleteItem, packetCerts, shareScope]);

  const openShare = useCallback((item, section) => {
    // Sharing sends email through the cloud; offline it cannot go anywhere.
    if (offlineMode) { window.alert("You're offline. Sharing needs a connection. Try again once you're back online."); return; }
    setShareItem(item); setShareSection(section);
  }, [offlineMode]);
  const closeShare = useCallback(() => { setShareItem(null); setShareSection(null); }, []);
  const logShare = useCallback((entry) => addItem("shareLog", { ...entry, id: entry.id || crypto.randomUUID() }), [addItem]);
  // A share the sheet said did not go (cancelled, or another still open): its entry goes.
  const unlogShare = useCallback((id) => deleteItem("shareLog", id), [deleteItem]);

  // Send several peer references at once instead of one share sheet per
  // reference — the same one-share-carries-everything shape as the document
  // packet send, just as a text list since references have no files.
  const shareManyReferences = useCallback(async (refs) => {
    if (!currentShare()) return;
    if (offlineMode) { window.alert("You're offline. Sharing needs a connection. Try again once you're back online."); return; }
    if (!refs.length) return;
    // No file rides along. The share text is written as sentences with a
    // greeting and sign-off, so it reads as an email even when the Gmail app
    // collapses its line breaks (it ran two people together before); Copy
    // keeps the multi-line list.
    const { full } = referenceSharePayload(refs);
    const shareText = referencesShareText(data.settings, refs);
    // share_log_method_check allows email, text, clipboard and share.
    const logRefs = (how) => {
      let method = "share";
      if (how === "clipboard") method = "clipboard";
      const id = generateId();
      addItem("shareLog", {
        id, itemId: null, itemName: `Peer references (${refs.length})`,
        section: "peerReferences", method, recipient: "",
        sentAt: new Date().toISOString(),
      });
      return id;
    };
    if (navigator.share) {
      // Logged as the list goes to the share sheet (utils/shareHandoff.js):
      // on the iPhone app the sheet often never answers once Mail takes over,
      // and a list that went was never recorded (CRED-043).
      let logId = null;
      const outcome = await shareAtHandoff({ title: referencesShareTitle(data.settings, refs.length), text: shareText }, {
        isCurrent: currentShare,
        share: (p) => navigator.share(p),
        onHanded: () => { logId = logRefs("share"); },
        onUndo: () => { if (logId) deleteItem("shareLog", logId); logId = null; },
      });
      if (!currentShare()) return;
      const notStarted = shareNotStartedMessage(outcome, "Sharing did not complete. Try again or use Vera's Copy draft button.");
      if (notStarted) window.alert(notStarted);
      return;
    }
    try {
      if (!await copyToClipboard(full)) throw new Error("Copy failed");
    } catch { window.alert("Copy did not complete. Use Vera's reference draft to select and copy the text."); return; }
    if (!currentShare()) return;
    logRefs("clipboard");
    window.alert("The reference list has been copied. Paste it into an email or text.");
  }, [data.settings, offlineMode, addItem, deleteItem, shareScope]);

  const linkedDocs = useMemo(() => {
    if (!shareItem || !shareSection) return [];
    return data.documents.filter(d => d.linkedTo === shareSection + ":" + shareItem.id);
  }, [shareItem, shareSection, data.documents]);

  const crud = useCallback((key) => ({
    onAdd: (item) => addItem(key, item),
    onEdit: (item) => editItem(key, item),
    onDelete: (id) => deleteItem(key, id),
  }), [addItem, editItem, deleteItem]);

  // The credentials Home tracks (ring, tiles, Quick Share), and the wider
  // list that can alert: the same one the bell and the reminder email use,
  // which adds travel documents and screenings (src/utils/alertItems.js).
  const allCreds = useMemo(() => credentialRecords(data), [data.licenses, data.cme, data.privileges, data.insurance, data.caseLogs, data.healthRecords, data.education, data.workHistory, data.peerReferences, data.malpracticeHistory, data.publications, data.memberships, data.customRecords, data.customCategories]); // eslint-disable-line react-hooks/exhaustive-deps
  const alertCreds = useMemo(() => alertRecords(data, allCreds), [allCreds, data.travelDocs, data.screenings]); // eslint-disable-line react-hooks/exhaustive-deps
  // What the ring and the tiles count: the credentials that can still lapse
  // (a membership the physician ended is not renewed).
  const lapsingCreds = useMemo(() => lapsingRecords(allCreds), [allCreds]);

  const { expired, soon, urgent, snoozed } = useMemo(() => {
    const now = new Date();
    // The same clamp (7..365, blank 90) the Notification Center and
    // send-reminders apply.
    const lead = reminderLeadDays(data.settings.reminderLeadDays);
    // Local calendar days (src/utils/dateDays.js): an expiration turns at
    // local midnight, not at UTC midnight (5 pm the day before in California).
    const daysOf = (i) => daysUntilDate(i.expirationDate, now);
    const inWindow = alertCreds.filter(i => {
      // Historical, superseded, pending and date-unknown records never alert
      // (src/utils/lifecycle.js). Snoozing them was the workaround.
      if (!i.expirationDate || !isAlertable(i)) return false;
      const d = daysOf(i);
      return d != null && d <= lead;
    });
    // Acknowledged alerts step aside until their snooze date passes
    const active = inWindow.filter(i => !activeAckFor(data, i.id, i.expirationDate));
    const snz = inWindow.filter(i => activeAckFor(data, i.id, i.expirationDate));
    const exp = active.filter(i => daysOf(i) < 0);
    const sn = active.filter(i => daysOf(i) >= 0);
    const urg = [...exp, ...sn].sort((a, b) => new Date(a.expirationDate) - new Date(b.expirationDate));
    return { expired: exp, soon: sn, urgent: urg, snoozed: snz };
  }, [alertCreds, data.settings.reminderLeadDays, data]);

  // CME math breakdown — tap a state card to see exactly which entries
  // counted, which didn't, and why. {st, comp}
  const [cmeDetail, setCmeDetail] = useState(null);
  // Same for board certification cards. {b}
  const [boardDetail, setBoardDetail] = useState(null);

  // Acknowledge-an-alert modal: {item} being acknowledged + form state
  const [ackItem, setAckItem] = useState(null);
  const [ackNote, setAckNote] = useState("");
  const [ackUntil, setAckUntil] = useState("");
  const [showSnoozed, setShowSnoozed] = useState(false);
  const openAck = useCallback((item) => {
    setAckItem(item); setAckNote("");
    // A date is picked by default so the modal's Acknowledge button works
    // right away (it's disabled until one is). "2 weeks" when that ends before
    // the item expires, otherwise 1 day: a default once silenced a travel
    // document expiring in 2 days for 2 weeks (src/utils/snoozeLimits.js).
    const today = localToday();
    const latest = latestQuietDay(item.expirationDate, today);
    const twoWeeks = addDays(today, 14);
    setAckUntil(!latest || twoWeeks <= latest ? twoWeeks : (addDays(today, 1) <= latest ? addDays(today, 1) : latest));
  }, []);
  const saveAck = useCallback((picked) => {
    if (!ackItem || !picked) return;
    // A typed date past the expiration is pulled back to the day before it.
    const untilDate = clampQuietDay(picked, ackItem.expirationDate, localToday());
    addItem("alertAcks", {
      id: generateId(), itemId: ackItem.id, until: untilDate,
      note: ackNote.trim(), createdAt: new Date().toISOString(),
    });
    setAckItem(null);
  }, [ackItem, ackNote, addItem]);

  // Follow-up-on-an-alert modal: for "I emailed the credentialing office" style
  // actions that aren't a snooze — a per-item log the user can look back at.
  const [followUpItem, setFollowUpItem] = useState(null);
  const [followUpRecipient, setFollowUpRecipient] = useState("");
  const [followUpNote, setFollowUpNote] = useState("");
  const openFollowUp = useCallback((item) => {
    setFollowUpItem(item); setFollowUpRecipient(""); setFollowUpNote("");
  }, []);
  const saveFollowUp = useCallback((emailed) => {
    if (!followUpItem) return;
    const recipient = followUpRecipient.trim();
    const note = followUpNote.trim();
    if (emailed) {
      // An address in the recipient field goes in To:, never in "Hi <address>,".
      const mail = followUpEmail({
        label: describeItem(followUpItem, data.settings.name),
        expirationDate: followUpItem.expirationDate, recipient, note, settings: data.settings,
      });
      window.open(mailtoHref(mail.to, mail.subject, mail.body));
    }
    addItem("followUps", {
      id: generateId(), itemId: followUpItem.id, itemName: describeItem(followUpItem, data.settings.name),
      recipient, note, emailed, createdAt: new Date().toISOString(),
    });
    setFollowUpItem(null);
  }, [followUpItem, followUpRecipient, followUpNote, addItem, data.settings]);

  // Board continuing-certification standing (cycle-windowed). No AOA
  // "national" card for a DO with no board: AOA CME is a requirement for AOA
  // board-certified physicians only (https://osteopathic.org/cme/cme-faqs/).
  const boardComps = useMemo(() => {
    // Settings picks plus boards implied by Board Certification records, the
    // same list the CME page and the transcript use.
    const list = boardComplianceFor(data);
    // A PA's NCCPA card and an NP's certifier cards, anchored on their own
    // certification records (src/utils/certCompliance.js). A record whose
    // role is not answered yet is left to the record's question.
    for (const c of certificationCards(data)) if (!c.needsRole) list.push(c);
    return list;
  }, [data]);
  const certRoleQuestions = useMemo(() => certificationCards(data).filter(c => c.needsRole), [data]);

  // The setup board, derived from the records themselves. Memoized the way
  // the other Home cards are, because buildSetup walks most collections.
  //
  // setupTier1Done is the stamp in settings.setupState. While it is unset,
  // setup owns the "your file is not watched yet" conversation and the older
  // banners that say the same thing stand down: three surfaces nagging about
  // one license date is exactly the noise being complained about.
  const setupBoard = useMemo(() => buildSetup(data, { isPro, isFreeBeta, hasSubscription }), [data, isPro, isFreeBeta, hasSubscription]);
  const setupTier1Done = !!setupBoard.state.tier1DoneAt;
  // The tile counts what the page is currently about: Tier 1 while it is
  // unfinished, the packet after it. A tile stuck at "5 of 5" would say the
  // board is finished while the packet section is still half empty.
  const setupCounts = setupSurfaceCounts(setupBoard);

  // An incomplete profile silently degrades everything downstream — degree
  // type drives MD-vs-DO CME rules, specialty drives board requirements,
  // NPI/email feed credentialing paperwork. Flag gaps loudly on Home.
  const profileGaps = useMemo(() => {
    const s = data.settings;
    const gaps = [];
    if (!s.name) gaps.push("your name");
    if (!s.degreeType) gaps.push("profession (MD, DO, PA or NP, which decides the rules that apply)");
    if (!s.primaryState) gaps.push("primary state");
    // A PA's or NP's certification is asked in setup, never a board specialty.
    if (!isAdvancedPractice(s.degreeType) && !(s.specialties || []).length) gaps.push("board specialty (drives your board's CME requirements)");
    if (!s.npi) gaps.push("NPI");
    if (!s.email) gaps.push("email");
    return gaps;
  }, [data.settings]);

  // Expiring record types that are MISSING their expiration date — the app
  // can't protect what it can't see. Surfaced on Home until fixed.
  const missingExpiration = useMemo(() => {
    const out = [];
    // Course/device certifications, USMLE, COMLEX and the ECFMG certificate
    // legitimately never expire (NON_EXPIRING_LICENSE_TYPES), and neither does
    // a lifetime board certificate once the physician ticks "does not expire"
    // on it. isNonExpiring reads both, so the banner stops nagging about a
    // record that has been answered rather than only about a record type.
    // A record marked "date not yet known" or awaiting confirmation is an
    // answered question, not a missing date: it goes to the resolve list
    // below instead. Historical and superseded records are never chased.
    // A board record the app made to hold a step's mark asks for its date
    // calmly on the board card instead (lifecycle.awaitsBoardDate).
    for (const l of data.licenses || []) if (!l.expirationDate && !isNonExpiring(l, "licenses") && !awaitsBoardDate(l) && isAlertable(l)) out.push({ item: l, sec: "licenses", label: describeItem(l, data.settings.name, "licenses") });
    for (const pv of data.privileges || []) if (!pv.expirationDate && isAlertable(pv)) out.push({ item: pv, sec: "privileges", label: describeItem(pv, data.settings.name, "privileges") });
    // Personal coverage (health/dental/vision/disability/life) has no
    // credentialing expiration to chase — only professional policies nag.
    for (const ins of data.insurance || []) if (!ins.expirationDate && isAlertable(ins) && !/health insurance|dental|vision|life insurance|disability/i.test(ins.type || "")) out.push({ item: ins, sec: "insurance", label: describeItem(ins, data.settings.name, "insurance") });
    for (const h of data.healthRecords || []) {
      if ((h.category === "TB Test" || h.category === "Fit Test") && !h.expirationDate) {
        out.push({ item: h, sec: "healthRecords", label: describeItem(h, data.settings.name, "healthRecords") });
      }
    }
    return out;
  }, [data.licenses, data.privileges, data.insurance, data.healthRecords, data.settings.name]);

  // Open questions the physician recorded instead of inventing a date: an
  // appointment awaiting confirmation, an expiration not known yet. One task
  // to resolve each, with who reported it. Never an alert, never in the ring.
  const resolveMissing = useMemo(() => {
    const out = [];
    const groups = { licenses: data.licenses, privileges: data.privileges, insurance: data.insurance };
    for (const [sec, list] of Object.entries(groups)) {
      for (const item of list || []) {
        if (needsResolution(item, sec)) out.push({ item, sec, label: describeItem(item, data.settings.name, sec) });
      }
    }
    return out;
  }, [data.licenses, data.privileges, data.insurance, data.settings.name]);

  // Setup owns these two conversations only while it is actually having
  // them: while the bordered card is on screen AND the task that would say
  // the same thing is still open. A skip or a snooze hands the sentence
  // back to the older banner rather than silencing both, so a physician who
  // sets a license aside is still warned it has no date.
  //
  // The standing ring keeps counting every undated record either way, and
  // the banner always keeps privileges, insurance and health records, which
  // setup does not own.
  const setupOwnsDates = setupOwns(setupBoard, "dates");
  const setupOwnsProfile = setupOwns(setupBoard, "identity");
  // Suppress exactly the records the setup drawer lists, by id. Filtering by
  // section instead hid every dateless license from BOTH surfaces: dateless()
  // covers medical, DEA and CSR only, so a fluoroscopy permit or an ECFMG
  // certificate fell through the gap and nothing asked for its date.
  const setupOwnedDateIds = useMemo(
    () => new Set(setupOwnsDates ? dateless(data).map(l => l.id) : []),
    [setupOwnsDates, data]
  );
  const missingExpirationBanner = useMemo(
    () => missingExpiration.filter(m => !setupOwnedDateIds.has(m.item.id)),
    [missingExpiration, setupOwnedDateIds]
  );

  // States where a DEA registration (or other state credential) exists but no
  // medical license record does — CME/renewal tracking can't cover that state
  // until the license itself is in the app.
  const statesMissingLicense = useMemo(() => {
    // A historical or superseded record says nothing about a state today.
    const current = (data.licenses || []).filter(l => !isInactive(l));
    // The profession's practice licence (a medical licence for MD, DO and
    // blank, as before; a PA licence; an APRN or RN licence).
    const licensed = new Set(current.filter(l => l.state && isPracticeLicense(l, data.settings.degreeType)).map(l => l.state));
    const out = new Set();
    for (const l of current) {
      if (l.state && !licensed.has(l.state)) out.add(l.state);
    }
    return [...out];
  }, [data.licenses, data.settings.degreeType]);

  // Per-state CME compliance, anchored to each license's renewal window,
  // sorted soonest-deadline-first. Drives the home cards AND the ring.
  // One card per state for physicians (as before); a PA licence card per
  // state, and an NP's APRN and RN cards (compliance.js complianceListFor).
  const stateComps = useMemo(() =>
    complianceListFor(data).sort((a, b) => (a.comp.daysLeft ?? 9e9) - (b.comp.daysLeft ?? 9e9)),
  [data]);

  // The states whose CME the ring counts: the states of licences that can
  // alert, and the primary and Settings picks where no licence is held. A
  // licence on the Resolve card (pending confirmation, date not known yet)
  // keeps its state card, but never lowers the ring or lists "<ST> CME
  // review records" under it, even when the NPI import saved its state
  // among the picks (HOME-013, compliance.js alertingStates).
  const ringComps = useMemo(() => {
    const counted = new Set(alertingStates(data.settings.primaryState, data.settings.additionalStates, data.licenses, data.settings.degreeType));
    return stateComps.filter(x => counted.has(x.st));
  }, [stateComps, data.settings.primaryState, data.settings.additionalStates, data.licenses, data.settings.degreeType]);

  // Standing score for the ring: an item is good only while it expires beyond
  // the reminder window; inside the window, past it, missing a required date,
  // or a CME state behind all count against. Acknowledging never raises it.
  // standingScore leaves historical, superseded, pending and date-unknown
  // records out of the ring entirely (src/utils/lifecycle.js), and ringComps
  // leaves out the CME of a state only such a record is held in.
  // A PA's NCCPA card and an NP's certifier cards count in the ring like a
  // state card (certCompliance.js certificationRingComps): a credit shortfall
  // on the certification a renewal depends on lowers it inside the lead window.
  const certRingComps = useMemo(() => certificationRingComps(data), [data]);
  const standing = useMemo(() => standingScore({
    items: lapsingCreds, missingRequired: missingExpiration, stateComps: [...ringComps, ...certRingComps],
    leadDays: reminderLeadDays(data.settings.reminderLeadDays),
  }), [lapsingCreds, missingExpiration, ringComps, certRingComps, data.settings.reminderLeadDays]);
  const compliancePercent = standing.percent;

  // Credential counts for ring stats
  // The tiles beside the ring count the things that EXPIRE, on exactly the
  // rule the ring uses, so the two can never disagree.
  //
  // They used to count allCreds, where anything without an expiration date
  // was "Active": every case log, publication and membership. That is how a
  // physician with 1,538 logged cases saw "1617 Active". And "Expiring" read
  // `soon`, which drops an item once its alert is acknowledged, so the same
  // card could say none expiring while the ring listed three. Acknowledging
  // silences a reminder; it does not renew anything.
  const credStats = useMemo(() => {
    const now = new Date();
    const lead = reminderLeadDays(data.settings.reminderLeadDays);
    const needsDate = new Set(missingExpiration.map(m => m.item.id));
    let active = 0, expiring = 0, expired = 0, undated = 0;
    for (const c of lapsingCreds) {
      // Historical, superseded, pending and date-unknown records are not
      // counted: they cannot lapse and the ring leaves them out too.
      if (!isAlertable(c)) continue;
      if (c.expirationDate) {
        const days = daysUntilDate(c.expirationDate, now) ?? NaN;
        if (days < 0) expired += 1;
        else if (days <= lead) expiring += 1;
        else active += 1;
      } else if (needsDate.has(c.id)) {
        // A record that is supposed to carry a date and does not. It cannot
        // be called active: the app cannot see it lapse.
        undated += 1;
      }
      // Anything that never expires (a case, a publication) is not a count.
    }
    return { active, expiring, expired, undated, total: active + expiring + expired + undated };
  }, [lapsingCreds, missingExpiration, data.settings.reminderLeadDays]);

  // Open locum To-do notes, newest capture first — feeds the Home widget.
  const openTasks = useMemo(() =>
    (data.taskNotes || []).filter(t => !t.completedAt)
      .sort((a, b) => String(b.capturedAt || "").localeCompare(String(a.capturedAt || ""))),
  [data.taskNotes]);

  // Still checking auth (Clerk SDK still bootstrapping)
  // Offered once the wait has lasted (useSlowLoad above); nothing else on this screen moves.
  const slowLoadReload = loadSlow && <>
    <div role="status" style={{ marginTop: 12, fontSize: 14, lineHeight: 1.5 }}>{SLOW_LOAD_TEXT}</div>
    <button type="button" onClick={reloadKeepingLink} style={{ marginTop: 12, minHeight: TAP_MIN, padding: "10px 18px", borderRadius: 10, border: "none", backgroundColor: T.accent, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Reload</button>
  </>;

  if (!authChecked) return (
    <div style={{ height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: T.bg, color: T.textMuted }}>
      <div style={{ textAlign: "center", maxWidth: 360, padding: "0 16px" }}>
        <AsclepiusIcon size={40} color={T.accent} />
        <div style={{ marginTop: 12, fontSize: 14, fontWeight: 500 }}>Loading...</div>
        {slowLoadReload}
      </div>
    </div>
  );

  if (!loaded) return (
    <div style={{ height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: T.bg, color: T.textMuted }}>
      <div style={{ textAlign: "center", maxWidth: 360, padding: "0 16px" }}>
        <AsclepiusIcon size={40} color={T.accent} />
        <div style={{ marginTop: 12, fontSize: 14, fontWeight: 500 }}>Loading...</div>
        {/* The PA and NP rules could not be loaded (no connection): said, with a way to try again; it also retries on its own. */}
        {appRulesLaunchFailed && <>
          <div role="status" style={{ marginTop: 12, fontSize: 14, lineHeight: 1.5 }}>{APP_RULES_UNAVAILABLE}</div>
          <button type="button" onClick={retryAppRules} style={{ marginTop: 12, minHeight: TAP_MIN, padding: "10px 18px", borderRadius: 10, border: "none", backgroundColor: T.accent, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Try again</button>
        </>}
        {!appRulesLaunchFailed && slowLoadReload}
      </div>
    </div>
  );

  if (recordsLoadIssue) return <AccountRecordsLoadError theme={T} onRetry={reloadKeepingLink} />;

  // While an admin preview is on, every screen keeps room for its banner at the bottom.
  const previewClearance = adminPreview ? ADMIN_PREVIEW_BANNER_CLEARANCE : 0;
  if (limitedLaunch.enabled && access !== "active" && access !== "revoked" && access !== null) return <div style={{ minHeight: "100vh", padding: `24px 24px ${24 + previewClearance}px`, background: T.bg, display: "grid", placeItems: "center" }}>
    <div style={{ width: "100%", maxWidth: 620, padding: 24, background: T.card, borderRadius: 16 }}>
      <BillingReturnNotice />
      <LimitedLaunchMembership onActivated={recheckAccess} />
      {/* The gate card's own outlined buttons (LimitedLaunchMembership), 44 px:
          these two were bare browser buttons, 20 px tall (QA AUTH-003). */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 20 }}>
        <button style={actionButtonStyle(T, { isDesktop })} onClick={() => { void limitedLaunch.refresh(); void recheckAccess(); }}>Check access again</button>
        <button style={actionButtonStyle(T, { isDesktop })} onClick={signOut}>Sign out</button>
      </div>
    </div>
  </div>;

  // With no access decision: what the gate says, and its button.
  const gate = accessGateStatus(limitedLaunch);
  if (access !== "active") return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: T.bg, color: T.text, padding: `24px 24px ${24 + previewClearance}px` }}>
      <div style={{ maxWidth: 420, textAlign: "center" }}>
        <AsclepiusIcon size={44} color={T.accent} />
        {access === null ? (
          <>
            <div role="status" style={{ marginTop: 12, fontSize: 14, color: T.textMuted, lineHeight: 1.5 }}>
              {gate.lines.map((line, i) => <p key={i} style={{ margin: i ? "10px 0 0" : 0 }}>{line}</p>)}
            </div>
            {gate.action && <button style={{ ...actionButtonStyle(T, { isDesktop }), marginTop: 16 }} onClick={() => gate.action === "refresh" ? limitedLaunch.refresh() : reloadKeepingLink()}>{gate.action === "refresh" ? "Try again" : "Reload"}</button>}
          </>
        ) : access === "revoked" ? (
          <>
            <div style={{ marginTop: 14, fontSize: 18, fontWeight: 800 }}>Access paused</div>
            <div style={{ marginTop: 8, fontSize: 14, color: T.textMuted, lineHeight: 1.5 }}>{limitedLaunch.enabled ? "Your account access has been paused. Contact support if you think this is a mistake." : "Your beta access has been paused. Reply to your invitation email if you think this is a mistake."}</div>
            {limitedLaunch.enabled && <button style={{ ...actionButtonStyle(T, { isDesktop }), marginTop: 16 }} onClick={manage}>Manage an existing subscription</button>}
          </>
        ) : (
          <>
            <div style={{ marginTop: 14, fontSize: 18, fontWeight: 800 }}>CredentialDOMD is invite-only right now</div>
            <div style={{ marginTop: 8, fontSize: 14, color: T.textMuted, lineHeight: 1.5 }}>
              You are signed in as <b style={{ color: T.text }}>{user?.email || "this account"}</b>, but that address has not been invited yet. If you received an invitation, sign in with the exact email it was sent to. Otherwise contact support@credentialdomd.com and we will help.
            </div>
            <button onClick={recheckAccess} style={{ marginTop: 18, padding: "10px 18px", borderRadius: 10, border: "none", backgroundColor: T.accent, color: "#fff", fontWeight: 700, cursor: "pointer" }}>Check again</button>
          </>
        )}
        <div style={{ marginTop: 14 }}>
          <button onClick={signOut} style={{ background: "transparent", border: "none", color: T.textDim, fontSize: 13, textDecoration: "underline", cursor: "pointer", minHeight: 32, padding: "6px 10px" }}>Sign out</button>
        </div>
      </div>
    </div>
  );

  /* ─── HOME PAGE ──────────────────────────────────────────── */
  const openFromSearch = (sec, id, dest) => {
    // A board step is not a record: its board card on the CME page lists it.
    if (sec.key === "boardSteps" || sec.key === "stateDeadlines") { setTab("credentials"); setSubPage("cmeProgress"); return; }
    if (sec.tab === "credentials") { setTab("credentials"); setSubPage(dest || sec.sub); setAutoEditTarget({ sec: sec.key, id }); return; }
    if (sec.tab === "documents") { setTab("documents"); setSubPage(null); return; }
    if (sec.tab === "locum") { setLocumSeed({ sub: sec.sub, id }); setTab("locum"); setSubPage(sec.sub); return; }
    if (sec.tab === "more") { setTab("more"); setSubPage(sec.sub); return; }
  };
  const askVera = (q, request = null) => {
    setVeraSeed(q);
    setVeraRequest(request ? { id: request.id, from_addr: request.from_addr, subject: request.subject } : null);
    setTab("more"); setSubPage("assistant");
  };

  // Home is one set of pieces arranged two ways. The phone stacks them in
  // the order they have always had; the desk (spec 2.1) puts the hero and
  // Action Required side by side, then the CME state cards three across,
  // then the board cards with the Credentials preview beside them. Each
  // piece is built once here and placed by both layouts, so a number on
  // the desk can never differ from the one on the phone.
  const renderHome = () => {
    const hasActionColumn = isDesktop && (urgent.length > 0 || snoozed.length > 0);
    const homeSearch = <HomeSearch onOpen={openFromSearch} onAskVera={askVera} />;
    // A forwarded request is the last thing the physician types. When the
    // newest open request carries a proposal (built on arrival, or rebuilt
    // on the client by useRequestProposals), the banner is the packet itself.
    // A packet a model read with every ask matched has one button, Approve
    // and send, with Review as a link beside it. Anything else leads with
    // Review and says what is unclear: on 2026-09-28 a keyword proposal built
    // from an informational letter sat here as Approve and send, was tapped,
    // and answered the agency as if it had asked for documents. The old "N requests waiting"
    // shape is left only for the beat before the file has loaded, since a
    // proposal cannot be built against an empty document list.
    const bannerRows = bannerSentIds.length ? openRequestRows.filter((r) => !bannerSentIds.includes(r.id)) : openRequestRows;
    const bannerCount = bannerRows.length;
    const newestRequest = bannerRows[0] || null;
    const goRequests = () => { setTab("more"); setSubPage("requests"); };
    const reviewRequest = () => { setRequestsOpenId(newestRequest?.id || null); goRequests(); };
    const sendPacket = async (body) => {
      if (!supabase) throw new Error("Not connected to your account.");
      return unwrapInvoke(await supabase.functions.invoke("send-packet-email", { body }));
    };
    // A prepared request's case log or CV, written at the tap (utils/requestReportFiles.js).
    const buildRequestReportFiles = async (req) => {
      const { buildReportFiles } = await import("./utils/requestReportFiles.js");
      return buildReportFiles(req?.proposal, data);
    };
    const onPacketSent = (result) => {
      const sentId = newestRequest?.id;
      setLastSent({ id: sentId, to: result?.to || newestRequest?.from_addr || "", attached: result?.attached ?? 0 });
      if (sentId) setBannerSentIds((ids) => (ids.includes(sentId) ? ids : [...ids, sentId]));
      try { window.dispatchEvent(new CustomEvent(REQUEST_REPLIED_EVENT, { detail: { id: sentId, email_id: result?.email_id } })); } catch { /* no window */ }
      refreshRequests();
    };
    const linkStyle = {
      padding: "6px 0", minHeight: 32, border: "none", background: "none", color: T.accent,
      fontSize: 13.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline",
    };
    // A tap on the count opens the list; it used to be a line of text that
    // named the other requests and offered no way to them.
    const moreWaiting = bannerCount > 1 && (
      <button onClick={goRequests} style={{ ...linkStyle, display: "block", marginTop: 4, fontSize: 12.5, color: T.textMuted }}>
        and {bannerCount - 1} more waiting
      </button>
    );
    const intakeBanner = <IntakeNotesBanner notes={intakeNotes} T={T} isDesktop={isDesktop} onReview={goRequests} />;
    const requestBanner = lastSent ? (
      <div style={{ backgroundColor: T.card, border: `1px solid ${T.success}`, borderRadius: 12, padding: "12px 14px", marginBottom: 14, boxShadow: T.shadow1 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px", minWidth: 0 }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, color: T.success, overflowWrap: "anywhere", lineHeight: 1.45 }}>
            Sent to {lastSent.to} with {lastSent.attached} attachment{lastSent.attached === 1 ? "" : "s"}.
          </div>
          <button onClick={() => setLastSent(null)} style={linkStyle}>{bannerCount > 0 ? `Next request (${bannerCount} waiting)` : "Done"}</button>
        </div>
      </div>
    ) : bannerCount > 0 && (newestRequest?.proposal ? (
      <div style={{ backgroundColor: T.card, border: `1px solid ${T.accent}`, borderRadius: 12, padding: "12px 14px", marginBottom: 14, boxShadow: T.shadow1 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
          <span style={{ fontSize: 18, flexShrink: 0 }}>{"\ud83d\udce8"}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <RequestPacketSummary request={newestRequest} T={T} compact ownAddresses={ownSenders} />
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px", marginTop: 10, minWidth: 0 }}>
          {/* The reasons under a grey button name the link beside it. This
              banner's only way into the request is Review; the default
              "Open the request" sent a physician on a phone to More >
              Requests instead of the link that lands on it. */}
          {canSendOnOneTap(newestRequest) ? (
            <>
              <ApproveSendButton key={newestRequest.id} request={newestRequest} T={T}
                accountEmail={data.settings?.email || user?.email} ownAddresses={ownSenders} send={sendPacket} onSent={onPacketSent}
                buildReportFiles={buildRequestReportFiles}
                notFoundReason={HOME_NOT_FOUND_REASON} noMatchReason={HOME_NO_MATCH_REASON} />
              <button onClick={reviewRequest} style={linkStyle}>Review</button>
            </>
          ) : (
            <ReviewButton key={newestRequest.id} request={newestRequest} T={T} onReview={reviewRequest} />
          )}
        </div>
        {moreWaiting}
      </div>
    ) : (
      <div onClick={goRequests} style={{ backgroundColor: T.accentDim, border: `1px solid ${T.accent}`, borderRadius: 12, padding: "10px 14px", marginBottom: 14, cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 18 }}>{"\ud83d\udce8"}</span>
          <div style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: T.text }}>{bannerCount} document request{bannerCount === 1 ? "" : "s"} waiting for a reply</div>
          <span style={{ color: T.accent, fontWeight: 800 }}>{"\u203a"}</span>
        </div>
      </div>
    ));
    // Setup lives on its own page now; this card is the way in and the
    // only thing Home says about it. Both layouts place {checklist}.
    const checklist = <SetupCard onOpenSetup={openSetup} />;

    // Hero: Compliance Ring + Stats. The ring's companion numbers are read
    // by the phone's stat rows and the desk's stat tiles alike.
    const cmeSummary = cmeReviewSummary(ringComps);
    // A PA or NP card opens with its own kind (an NP's RN card, not the APRN default).
    const reviewCmeState = (st, kind) => setCmeDetail(kind ? { st, kind, comp: complianceFor(data, st, kind) } : { st });
    const openCmeProfile = () => { setTab("more"); setSubPage("settings"); };
    const openCmeLicenses = () => { setTab("credentials"); setSubPage("licenses"); };
    const allCurrent = credStats.active > 0 && credStats.expiring === 0 && credStats.expired === 0 && credStats.undated === 0;
    // What is holding the ring below 100, listed where the number is, each
    // line a tap to the record that fixes it. One renderer for both heroes.
    const needsActionList = (max) => standing.needsAction.length > 0 && (
      <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 0 }}>
        {standing.needsAction.slice(0, max).map(({ item, days }) => {
          const isCme = item._sec === "cme" && String(item.id).startsWith("cme:");
          const label = isCme ? `${item.title || item.state} ${item.ceNoun || "CME"}${item.needsConfirmation ? ": confirm applicability" : ""}` : describeItem(item, data.settings.name, item._sec);
          const when = item.needsConfirmation ? "review rule" : days == null ? (isCme ? "review records" : "no expiration date")
            : days < 0 ? `expired ${-days} day${-days === 1 ? "" : "s"} ago`
            : days === 0 ? "expires today" : `${days} day${days === 1 ? "" : "s"} left`;
          const color = item.needsConfirmation ? T.textMuted : days != null && days < 0 ? T.danger : T.warning;
          const go = () => {
            if (isCme && item.kind === "cert") { setTab("credentials"); setSubPage("cmeProgress:board"); return; }
            if (isCme) { reviewCmeState(item.state, item.kind); return; }
            setTab("credentials"); setSubPage(item._rail || item._sec);
            setAutoEditTarget({ sec: item._sec, id: item.id, focus: "expirationDate", mode: "edit" });
          };
          return (
            <button key={item.id} onClick={go} style={{
              display: "flex", alignItems: "center", gap: 8, textAlign: "left", width: "100%",
              background: "transparent", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit",
              // A row is a thumb's target on a phone: 32 px, not its 16 px text line (HOME-003).
              minHeight: 32,
            }}>
              <span style={{ fontSize: 13, color: T.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color, whiteSpace: "nowrap" }}>{when}</span>
            </button>
          );
        })}
        {standing.needsAction.length > max && (
          <div style={{ fontSize: 12, color: T.textMuted }}>and {standing.needsAction.length - max} more below</div>
        )}
      </div>
    );
    // Subtle gradient glow behind the ring, shared by both hero cards
    const heroGlow = (
      <div style={{
        position: "absolute", top: -40, left: -40,
        width: 200, height: 200,
        background: "radial-gradient(circle, rgba(16,185,129,0.08) 0%, transparent 70%)",
        pointerEvents: "none",
      }} />
    );
    const phoneHero = (
      <div style={{
        display: "flex", alignItems: "center", flexWrap: "wrap", gap: 20,
        backgroundColor: T.card, borderRadius: 16, padding: "20px 24px",
        marginBottom: 16, boxShadow: T.shadow1,
        position: "relative", overflow: "hidden",
      }}>
        {heroGlow}
        <div className="cmd-ring-animated">
          <ComplianceRing percent={compliancePercent} size={120} stroke={9} label="Tracked standing" pending={cmeSummary.confirmation.length > 0} overdue={standing.needsAction.some(x => x.days != null && x.days < 0)} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {credStats.active > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.success }} />
                <span style={{ fontSize: 14, fontWeight: 500, color: T.text }}>{credStats.active} Active</span>
              </div>
            )}
            {credStats.expiring > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.warning }} />
                <span style={{ fontSize: 14, fontWeight: 500, color: T.text }}>{credStats.expiring} Expiring</span>
              </div>
            )}
            {credStats.expired > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.danger }} />
                <span style={{ fontSize: 14, fontWeight: 500, color: T.text }}>{credStats.expired} Expired</span>
              </div>
            )}
            {credStats.undated > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.warning }} />
                <span style={{ fontSize: 14, fontWeight: 500, color: T.text }}>{credStats.undated} with no expiration date</span>
              </div>
            )}
          </div>
        </div>
        <div style={{ flexBasis: "100%", minWidth: 0 }}>
          <CmeReviewSummary stateComps={ringComps} credentialDatesCurrent={allCurrent} standing={standing} onReviewState={reviewCmeState} onOpenProfile={openCmeProfile} onOpenLicenses={openCmeLicenses} theme={T} />
          {needsActionList(4)}
        </div>
      </div>
    );
    // Desk: four stat tiles beside the ring (two across next to the Action
    // Required column, four across when the hero has the row to itself),
    // the CME note and the all-current line beneath them. The four tiles
    // count only records that can lapse, on the ring's rule: Active,
    // Expiring (acknowledged included), Expired (acknowledged included) and
    // No date. They add up to credStats.total. An acknowledged renewal is
    // counted inside Expiring or Expired and listed under Action Required
    // ("N acknowledged"), not given a tile: a Snoozed tile counted it twice.
    const heroTiles = [
      { key: "active", value: credStats.active, label: "Active", dot: T.success, num: T.success },
      { key: "expiring", value: credStats.expiring, label: "Expiring", dot: T.warning, num: T.warning },
      { key: "expired", value: credStats.expired, label: "Expired", dot: T.danger, num: T.danger },
      { key: "undated", value: credStats.undated, label: "No date", dot: T.warning, num: T.text },
    ];
    const deskHero = (
      <div style={{
        display: "flex", alignItems: "center", gap: 28,
        backgroundColor: T.card, borderRadius: 16, padding: "22px 28px",
        marginBottom: 16, boxShadow: T.shadow1,
        position: "relative", overflow: "hidden",
      }}>
        {heroGlow}
        <div className="cmd-ring-animated" style={{ flexShrink: 0 }}>
          <ComplianceRing percent={compliancePercent} size={136} stroke={10} label="Tracked standing" pending={cmeSummary.confirmation.length > 0} overdue={standing.needsAction.some(x => x.days != null && x.days < 0)} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "grid", gap: 10, gridTemplateColumns: hasActionColumn ? "repeat(auto-fit, minmax(120px, 1fr))" : "repeat(4, 1fr)" }}>
            {heroTiles.map(t => (
              <div key={t.key} style={{ backgroundColor: T.input, borderRadius: 12, padding: "10px 14px", minWidth: 0 }}>
                <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.1, fontVariantNumeric: "tabular-nums", color: t.value > 0 ? t.num : T.textDim }}>{t.value}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 5, fontSize: 12, fontWeight: 600, color: T.textMuted }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.dot, flexShrink: 0 }} />
                  {t.label}
                </div>
              </div>
            ))}
          </div>
          <CmeReviewSummary stateComps={ringComps} credentialDatesCurrent={allCurrent} standing={standing} onReviewState={reviewCmeState} onOpenProfile={openCmeProfile} onOpenLicenses={openCmeLicenses} theme={T} />
          {needsActionList(6)}
        </div>
      </div>
    );
    // A blank profession is asked on this card before any licence is added
    // (GetStartedCard), so a PA never files her licence under physician types.
    // A refused save opens nothing: the form would offer the physician list.
    const getStarted = (
      <GetStartedCard
        degreeType={data.settings.degreeType}
        onAdd={() => openAddIn("licenses")}
        onChooseProfession={(d) => chooseProfessionThen(updateSettings, d, () => openAddIn("licenses"), () => alertWriteRefused({ scope: "credential" }))}
        theme={T}
      />
    );
    const hero = allCreds.length > 0 ? (isDesktop ? deskHero : phoneHero) : getStarted;

    // Incomplete profile — the app can only compute what it knows
    // Setup owns the 'finish your profile' conversation until Tier 1 is
    // done; two surfaces asking for the same degree field is the noise.
    const profileGapBanner = !setupOwnsProfile && profileGaps.length > 0 && (
      <div onClick={() => { setTab("more"); setSubPage("settings"); }} style={{
        backgroundColor: T.warningDim, border: `1px solid ${T.warning}55`,
        borderRadius: 12, padding: "12px 16px", marginBottom: 14, cursor: "pointer",
      }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 4 }}>
          {"⚠️"} Finish your profile: {profileGaps.length} thing{profileGaps.length === 1 ? "" : "s"} missing
        </div>
        <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>
          Missing: {profileGaps.join(" · ")}. The app can only track what it knows. An empty specialty or degree hides CME requirements that apply to you. Tap to complete it in Settings.
        </div>
      </div>
    );

    // Records the app can't protect: no expiration date on file
    const missingExpBanner = missingExpirationBanner.length > 0 && (
      <div style={{
        backgroundColor: T.warningDim, border: `1px solid ${T.warning}55`,
        borderRadius: 12, padding: "12px 16px", marginBottom: 14,
      }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 4 }}>
          ⚠️ {missingExpirationBanner.length} record{missingExpirationBanner.length > 1 ? "s" : ""} missing an expiration date
        </div>
        <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 8 }}>
          Tap a record below, then use its pencil to add the expiration date. Until then the app can't warn you before it lapses.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {missingExpirationBanner.slice(0, 5).map(({ item, sec, label }) => {
            const secLabel = sec === "licenses" ? "License" : sec === "privileges" ? "Privilege" : sec === "insurance" ? "Insurance" : "Health record";
            return (
            <button key={item.id} onClick={() => { setTab("credentials"); setSubPage(sec); setAutoEditTarget({ sec, id: item.id, focus: "expirationDate", mode: "edit" }); }} style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "8px 10px", borderRadius: 8, border: "none",
              backgroundColor: T.card, color: T.text, fontSize: 13, fontWeight: 600,
              cursor: "pointer", textAlign: "left",
            }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <span style={{ color: T.textMuted, fontWeight: 700 }}>{secLabel}: </span>{label}
              </span>
              <span style={{ color: T.warning, flexShrink: 0, fontWeight: 700 }}>Add date →</span>
            </button>
            );
          })}
        </div>
      </div>
    );

    // Open questions the physician recorded instead of a made-up date. A task
    // with its source, never an alert: it does not count in the ring and no
    // reminder email goes out for it.
    const resolveBanner = resolveMissing.length > 0 && (
      <div style={{
        backgroundColor: T.card, border: `1px solid ${T.border}`,
        borderRadius: 12, padding: "12px 16px", marginBottom: 14,
      }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 4 }}>
          Resolve missing information ({resolveMissing.length})
        </div>
        <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 8 }}>
          Saved without a date you do not have yet. Add the date or confirm the status when it arrives. None of these raise alerts until then.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {resolveMissing.slice(0, 5).map(({ item, sec, label }) => {
            const secLabel = sec === "licenses" ? "License" : sec === "privileges" ? "Privilege" : "Insurance";
            const open = lifecycleOf(item) === "pending_confirmation" ? LIFECYCLE_LABELS.pending_confirmation : (sec === "privileges" ? "Reappointment date not yet known" : "Expiration date not yet known");
            return (
              <button key={item.id} onClick={() => { setTab("credentials"); setSubPage(sec); setAutoEditTarget({ sec, id: item.id, focus: "expirationDate", mode: "edit" }); }} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                padding: "8px 10px", borderRadius: 8, border: "none",
                backgroundColor: T.input, color: T.text, fontSize: 13, fontWeight: 600,
                cursor: "pointer", textAlign: "left",
              }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <span style={{ color: T.textMuted, fontWeight: 700 }}>{secLabel}: </span>{label}
                  </span>
                  <span style={{ display: "block", fontSize: 11.5, color: T.textDim, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {open}{item.statusSource ? ` \u{B7} Source: ${item.statusSource}` : ""}
                  </span>
                </span>
                <span style={{ color: T.accent, flexShrink: 0, fontWeight: 700 }}>Resolve {"\u{203A}"}</span>
              </button>
            );
          })}
        </div>
      </div>
    );

    // Action Required. One card renderer serves the phone's horizontal
    // snap-scroll (240px cards; a lone card fills the row) and the desk's
    // vertical list, where every card is visible without scrolling sideways.
    const actionCard = (item, layout) => {
      const sc = getStatusColor(item.expirationDate);
      const isExpired = sc === "red";
      return (
        <div key={item.id} onClick={() => { setTab("credentials"); setSubPage(item._rail || item._sec); setAutoEditTarget({ sec: item._sec, id: item.id, focus: "expirationDate", mode: "edit" }); }} style={{
          ...layout,
          backgroundColor: T.card, borderRadius: 12,
          padding: 16, cursor: "pointer", boxShadow: T.shadow1,
          borderTop: `3px solid ${isExpired ? T.danger : T.warning}`,
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: T.textDim, textTransform: "uppercase", letterSpacing: 0.5 }}>{item._cat}</span>
            <StatusBadge status={isExpired ? "expired" : "expiring"} customLabel={getStatusLabel(item.expirationDate)} />
          </div>
          <div style={{ fontSize: 15, fontWeight: 600, color: T.text, marginBottom: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {describeItem(item, data.settings.name)}
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ fontSize: 12, color: T.textMuted }}>
              {item.expirationDate ? `Exp ${formatDate(item.expirationDate)}` : ""}
            </div>
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              <button onClick={(ev) => { ev.stopPropagation(); openFollowUp(item); }} style={{
                padding: "5px 10px", minHeight: 32, borderRadius: 8, border: `1px solid ${T.border}`,
                backgroundColor: "transparent", color: T.textMuted, fontSize: 11.5, fontWeight: 700, cursor: "pointer",
              }}>Follow up</button>
              <button onClick={(ev) => { ev.stopPropagation(); openAck(item); }} style={{
                padding: "5px 10px", minHeight: 32, borderRadius: 8, border: `1px solid ${T.border}`,
                backgroundColor: "transparent", color: T.textMuted, fontSize: 11.5, fontWeight: 700, cursor: "pointer",
              }}>Acknowledge</button>
            </div>
          </div>
        </div>
      );
    };
    const actionHeader = (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <h3 style={{ fontSize: 15, fontWeight: 700, color: T.text, margin: 0 }}>Action Required</h3>
        {urgent.length > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: T.danger }}>{urgent.length} item{urgent.length !== 1 ? "s" : ""}</span>}
      </div>
    );
    const snoozedBlock = snoozed.length > 0 && (
      <div style={{ marginTop: 8 }}>
        <button onClick={() => setShowSnoozed(v => !v)} style={{
          background: "none", border: "none", padding: "4px 2px", minHeight: 32, cursor: "pointer",
          fontSize: 12.5, fontWeight: 600, color: T.textMuted,
        }}>
          {"🔕"} {snoozed.length} acknowledged {showSnoozed ? "▴" : "▾"}
        </button>
        {showSnoozed && snoozed.map(item => {
          const ack = activeAckFor(data, item.id, item.expirationDate);
          return (
            <div key={item.id} style={{
              display: "flex", alignItems: "center", gap: 10, padding: "9px 12px",
              backgroundColor: T.card, border: `1px dashed ${T.border}`, borderRadius: 10, marginTop: 6,
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {describeItem(item, data.settings.name)}
                </div>
                <div style={{ fontSize: 11.5, color: T.textDim }}>
                  Exp {formatDate(item.expirationDate)} · quiet until {formatDate(ack ? clampQuietDay(ack.until, item.expirationDate, localToday()) : null)}{ack?.note ? ` · ${ack.note}` : ""}
                </div>
              </div>
              <button onClick={() => ack && deleteItem("alertAcks", ack.id)} style={{
                padding: "6px 10px", minHeight: 32, borderRadius: 8, border: `1px solid ${T.border}`,
                backgroundColor: "transparent", color: T.accent, fontSize: 11.5, fontWeight: 700, cursor: "pointer", flexShrink: 0,
              }}>Wake</button>
            </div>
          );
        })}
      </div>
    );
    const actionSection = (urgent.length > 0 || snoozed.length > 0) && (
      <div style={{ marginBottom: 20 }}>
        {actionHeader}
        {isDesktop ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {urgent.map(item => actionCard(item, null))}
          </div>
        ) : (
          <div className="cmd-snap-scroll">
            {urgent.slice(0, 6).map(item => actionCard(item, {
              flex: urgent.length === 1 ? "1 1 auto" : "0 0 auto",
              width: urgent.length === 1 ? "100%" : 240,
            }))}
          </div>
        )}
        {snoozedBlock}
      </div>
    );

    // To do — the locum interrupted-work list, surfaced here so it's
    // visible without switching to the Locum tab
    const todoSection = plan === "locum" && (
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: T.text, margin: 0 }}>To do</h3>
          <button onClick={() => { setTab("locum"); setSubPage("todo"); }} style={{
            background: "none", border: "none", fontSize: 13, fontWeight: 600,
            color: T.accent, cursor: "pointer", position: "relative", padding: "0 0 0 12px", minHeight: 32, margin: "-6px 0",
          }}>View All</button>
        </div>
        {openTasks.length === 0 ? (
          <div onClick={() => { setTab("locum"); setSubPage("todo"); }} style={{
            backgroundColor: T.card, borderRadius: 12, padding: "14px 16px",
            boxShadow: T.shadow1, fontSize: 13, color: T.textMuted, cursor: "pointer",
          }}>
            Nothing waiting. Add a note when a call comes in and you can&rsquo;t deal with it yet.
          </div>
        ) : (
          <div style={{ backgroundColor: T.card, borderRadius: 12, overflow: "hidden", boxShadow: T.shadow1 }}>
            {openTasks.slice(0, 5).map((t, idx) => (
              <div key={t.id} onClick={() => { setTab("locum"); setSubPage("todo"); }} style={{
                display: "flex", alignItems: "center", gap: 12,
                padding: "12px 16px", cursor: "pointer",
                borderBottom: idx < Math.min(openTasks.length, 5) - 1 ? `1px solid ${T.border}` : "none",
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {t.text}
                  </div>
                  {t.startedAt && (
                    <div style={{ fontSize: 12, color: T.accent, fontWeight: 700, marginTop: 1 }}>working</div>
                  )}
                </div>
                <span style={{ color: T.textDim, fontSize: 16 }}>{"›"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );

    // The math and alert modals. Overlays, so their place in the tree is
    // immaterial; they render once in either layout.
    const homeModals = (
      <>
        {/* CME math — which entries counted, which didn't, and why */}
        <Modal open={!!cmeDetail} onClose={() => setCmeDetail(null)} title={cmeDetail ? (cmeDetail.comp?.profession ? `${appCardTitle(cmeDetail.comp)}: the math` : `${cmeDetail.st} CME: the math`) : "CME"}>
          {cmeDetail && (() => {
            const comp = complianceFor(data, cmeDetail.st, cmeDetail.kind);
            const deg = data.settings.degreeType;
            // The credit types the engine actually filtered on. This used to be
            // recomputed here from the degree, which for a CA DO listed AMA PRA
            // Category 1 as counting and green-tagged AMA entries "counts as
            // Cat 1" while the engine excluded them. The modal exists to explain
            // the math, so it has to read the math's own inputs.
            const cat1Keys = comp.cat1Keywords || [];
            // Every tag a mandate counts (PA pain management also takes opioid
            // and addiction courses), so a counted course shows its tag.
            const mandateTopics = comp.topicResults.flatMap(topicTags);
            // The engine's own window test (cycleBucket), so a first-day entry
            // is listed as counted, as the total counts it.
            const { inWin, outWin } = splitByCycle(data.cme, comp.windowStart, comp.windowEnd);
            return (
              <>
                <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.5, marginBottom: 12 }}>
                  <strong style={{ color: T.text }}>{comp.windowLabel}.</strong>
                  {(comp.periodDaysLeft ?? comp.daysLeft) != null && ` ${comp.periodDaysLeft ?? comp.daysLeft} days left.`} Only hours dated inside this window count toward this renewal.
                  {cardWindowNotes(comp).map((n, i) => (
                    <div key={i} style={{ marginTop: 4, color: comp.cycleStartIgnored && i === 1 ? T.warning : T.textDim }}>{n}</div>
                  ))}
                </div>

                <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 8 }}>{cmeAssessmentLabel(comp)}</div>
                <ConditionalCmeTopics comp={comp} />
                {/* Requirement scoreboard */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
                  {!comp.noGeneralReq && comp.totalRequired != null && (
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, backgroundColor: T.input, fontSize: 13.5 }}>
                      <span style={{ color: T.text, fontWeight: 600 }}>Total logged hours</span>
                      <span style={{ fontWeight: 800, color: comp.totalMet ? T.success : T.warning }}>{comp.totalEarned} / {comp.totalRequired}</span>
                    </div>
                  )}
                  {certificationMetLine(comp) && (
                    <div style={{ fontSize: 12.5, color: T.textMuted, padding: "0 10px" }}>{certificationMetLine(comp)}</div>
                  )}
                  {comp.cat1Required > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, backgroundColor: T.input, fontSize: 13.5 }}>
                      <span style={{ color: T.text, fontWeight: 600 }}>{cat1BucketLabel(cat1Keys, deg)}
                        <span style={{ display: "block", fontSize: 11, color: T.textDim, fontWeight: 500 }}>counts: {cat1Keys.join(", ")}</span>
                      </span>
                      <span style={{ fontWeight: 800, color: comp.cat1Met ? T.success : T.warning }}>{comp.cat1Earned} / {comp.cat1Required}</span>
                    </div>
                  )}
                  {comp.topicResults.map(t => (
                    <div key={t.topic} style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, backgroundColor: T.input, fontSize: 13.5 }}>
                      <span style={{ color: T.text, fontWeight: 600 }}>{t.topic}{t.checklist ? " (required topic)" : ""}</span>
                      <span style={{ fontWeight: 800, color: t.met ? T.success : T.warning }}>{t.metByBoardExemption ? "met by board certification exemption" : t.checklist ? (t.met ? "recorded" : "not recorded") : `${t.earned} / ${t.required}h recorded`}</span>
                    </div>
                  ))}
                  {comp.mate && (
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, backgroundColor: T.input, fontSize: 13.5 }}>
                      <span style={{ color: T.text, fontWeight: 600 }}>MATE Act (DEA registration, one time, any date)</span>
                      <span style={{ fontWeight: 800, color: comp.mate.met ? T.success : T.warning }}>{mateStatusText(comp.mate)}</span>
                    </div>
                  )}
                  {needsPriorCompletionReview(comp) && <p style={{ fontSize: 12, color: T.textMuted }}>{PRIOR_COMPLETION_NOTE}</p>}
                </div>

                {/* What counted */}
                <div style={{ fontSize: 12, fontWeight: 800, color: T.accent, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                  Counted this cycle ({inWin.length})
                </div>
                {inWin.length === 0 && <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 10 }}>Nothing yet. Every hour you log dated inside the window lands here.</div>}
                {inWin.map(c => (
                  <div key={c.id} style={{ padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`, marginBottom: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13.5 }}>
                      <span style={{ fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title || c.category}</span>
                      <span style={{ fontWeight: 800, color: T.text, flexShrink: 0 }}>{c.hours}h</span>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 3, alignItems: "center" }}>
                      <span style={{ fontSize: 11, color: T.textDim }}>{c.date}</span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 8, backgroundColor: cat1Keys.includes(c.category) ? T.successDim : T.input, color: cat1Keys.includes(c.category) ? T.success : T.textMuted }}>
                        {c.category || "no category"}{cat1Keys.includes(c.category) ? " · counts as Cat 1" : ""}
                      </span>
                      {cmeTopics(c).filter(t => mandateTopics.includes(t)).map(t => (
                        <span key={t} style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 8, backgroundColor: T.accentDim, color: T.accent }}>{t}</span>
                      ))}
                    </div>
                  </div>
                ))}

                {/* What didn't count */}
                {outWin.length > 0 && (
                  <>
                    <div style={{ fontSize: 12, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.5, margin: "10px 0 6px" }}>
                      Not counting toward this renewal ({outWin.length})
                    </div>
                    {outWin.map(c => {
                      const stillCounts = stillCountingTopics(c, comp.topicResults, comp.windowEnd);
                      return (
                      <div key={c.id} style={{ padding: "8px 10px", borderRadius: 8, border: `1px dashed ${T.border}`, marginBottom: 6, opacity: 0.75 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                          <span style={{ fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title || c.category}</span>
                          <span style={{ fontWeight: 700, color: T.textMuted, flexShrink: 0 }}>{c.hours}h</span>
                        </div>
                        <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>
                          {c._bucket === "before" ? `${c.date}, before this cycle opened`
                            : c._bucket === "after" ? `${c.date}, after this renewal closes`
                            : "No date on the entry. Add one so it can count."}
                        </div>
                        {stillCounts.length > 0 && (
                          <div style={{ fontSize: 11, color: T.accent, fontWeight: 700, marginTop: 3 }}>
                            Not counted in this renewal's hours, but still counts toward {stillCounts.join(", ")}.
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </>
                )}

                {comp.notes && (
                  <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 10, lineHeight: 1.5 }}>{comp.notes}</div>
                )}
                <RuleProvenance
                  reportKey={cmeDetail.st}
                  subject={comp.profession ? appCardTitle(comp) : `${cmeDetail.st}${hasSeparateBoards(cmeDetail.st) ? ` (${deg || "MD"})` : ""}`}
                  citation={comp.source}
                  meta={STATE_REQS_META}
                  verified={comp.verified}
                  sourceUrl={comp.sourceUrl}
                  upcoming={comp.upcoming}
                />
              </>
            );
          })()}
        </Modal>

        {/* Board math — same transparency as the state cards */}
        <Modal open={!!boardDetail} onClose={() => setBoardDetail(null)} title={boardDetail ? `${boardDetail.name}: the math` : "Board"}>
          {boardDetail && (() => {
            const b = boardDetail;
            const counts = (c) => !b.countRule || (c.category || "").includes(b.countRule);
            const inWin = [], excluded = [];
            for (const c of data.cme || []) {
              if (c.date && b.from && c.date >= b.from && c.date <= b.to) {
                if (counts(c)) inWin.push(c);
                else excluded.push({ c, why: `category doesn't count for this board, which needs ${b.countRule}` });
              } else {
                excluded.push({ c, why: c.date ? "outside this cycle window" : "no date on the entry; add one so it can count" });
              }
            }
            const fmtD = (d) => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
            return (
              <>
                <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.5, marginBottom: 12 }}>
                  {b.label}. Cycle window: <strong style={{ color: T.text }}>{b.from ? fmtD(b.from) : "—"} – {b.to ? fmtD(b.to) : "—"}</strong>
                  {b.daysLeft != null && ` · ${b.daysLeft} days left`}. {b.countRule ? `Only ${b.countRule} credit counts for this board.` : "All CME categories count toward the total."}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, backgroundColor: T.input, fontSize: 13.5 }}>
                    <span style={{ color: T.text, fontWeight: 600 }}>Total hours ({b.unit})</span>
                    <span style={{ fontWeight: 800, color: b.met ? T.success : T.warning }}>{b.earned} / {b.required}</span>
                  </div>
                  {b.cat1aRequired > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, backgroundColor: T.input, fontSize: 13.5 }}>
                      <span style={{ color: T.text, fontWeight: 600 }}>AOA Category 1-A minimum</span>
                      <span style={{ fontWeight: 800, color: b.cat1aEarned >= b.cat1aRequired ? T.success : T.warning }}>{b.cat1aEarned} / {b.cat1aRequired}</span>
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 12, fontWeight: 800, color: T.accent, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                  Counted this cycle ({inWin.length})
                </div>
                {inWin.length === 0 && <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 10 }}>Nothing yet. Hours dated inside the window land here.</div>}
                {inWin.map(c => (
                  <div key={c.id} style={{ padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`, marginBottom: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13.5 }}>
                      <span style={{ fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title || c.category}</span>
                      <span style={{ fontWeight: 800, color: T.text, flexShrink: 0 }}>{c.hours}h</span>
                    </div>
                    <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>{c.date} · {c.category || "no category"}</div>
                  </div>
                ))}
                {excluded.length > 0 && (
                  <>
                    <div style={{ fontSize: 12, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.5, margin: "10px 0 6px" }}>
                      Not counting ({excluded.length})
                    </div>
                    {excluded.map(({ c, why }) => (
                      <div key={c.id} style={{ padding: "8px 10px", borderRadius: 8, border: `1px dashed ${T.border}`, marginBottom: 6, opacity: 0.75 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                          <span style={{ fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title || c.category}</span>
                          <span style={{ fontWeight: 700, color: T.textMuted, flexShrink: 0 }}>{c.hours}h</span>
                        </div>
                        <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>{c.date ? `${c.date}: ${why}` : why}</div>
                      </div>
                    ))}
                  </>
                )}
                {b.assessment && (
                  <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 10, lineHeight: 1.5 }}>Also required: {b.assessment}</div>
                )}
                {b.notes && <div style={{ fontSize: 11, color: T.textDim, marginTop: 4 }}>{b.notes}</div>}
                <RuleProvenance
                  reportKey={`board:${b.code}`}
                  subject={b.label}
                  citation={b.citation}
                  meta={BOARD_REQS_META}
                  verified={b.verified}
                  compact
                />
              </>
            );
          })()}
        </Modal>

        {/* Acknowledge an alert — "seen it, nothing to do yet" is a real state */}
        <Modal open={!!ackItem} onClose={() => setAckItem(null)} title="Acknowledge this alert">
          {ackItem && (() => {
            const exp = ackItem.expirationDate;
            // Local calendar days, as activeAckFor compares them.
            const today = localToday();
            const plus = (days) => addDays(today, days);
            // Never quiet past the expiration (snoozeLimits.js): the last
            // allowed day is the day before it; an expired item has no limit.
            const latest = latestQuietDay(exp, today);
            const before30 = exp ? addDays(exp, -30) : null;
            const chips = [
              { l: "1 day", v: plus(1) },
              { l: "3 days", v: plus(3) },
              { l: "1 week", v: plus(7) },
              { l: "2 weeks", v: plus(14) },
              { l: "1 month", v: plus(30) },
              ...(before30 && before30 > today ? [{ l: "Until 30 days before it expires", v: before30 }] : []),
            ].filter(c => !latest || c.v <= latest);
            if (latest && latest >= today && !chips.some(c => c.v === latest)) chips.push({ l: latest === today ? "For the rest of today" : "Until the day before it expires", v: latest });
            return (
              <>
                <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 2 }}>{describeItem(ackItem, data.settings.name)}</div>
                <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 12 }}>
                  Expires {formatDate(exp)}. Nothing to do right now? Silence this alert and the app will raise it again when the date you pick arrives{latest ? ", and no later than the day it expires" : ""}.
                </div>
                <div id="ack-until-label" style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>Quiet until</div>
                <div role="group" aria-labelledby="ack-until-label" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                  {chips.map(c => (
                    <button key={c.l} aria-pressed={ackUntil === c.v} onClick={() => setAckUntil(c.v)} style={{
                      padding: "9px 13px", borderRadius: 16, fontSize: 13, fontWeight: 700, cursor: "pointer",
                      border: `1px solid ${ackUntil === c.v ? T.accent : T.border}`,
                      backgroundColor: ackUntil === c.v ? T.accent : "transparent",
                      color: ackUntil === c.v ? "#fff" : T.textMuted,
                    }}>{c.l}</button>
                  ))}
                  <input type="date" aria-labelledby="ack-until-label" value={ackUntil} min={today} max={latest || undefined} onChange={e => setAckUntil(e.target.value)}
                    style={{ padding: "8px 10px", borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: T.input, color: T.text, fontSize: 13 }} />
                </div>
                <div id="ack-note-label" style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>Why (optional, shown with the acknowledged alert)</div>
                <input aria-labelledby="ack-note-label" value={ackNote} onChange={e => setAckNote(e.target.value)} placeholder="e.g. waiting on the board to extend"
                  style={{ width: "100%", boxSizing: "border-box", padding: "12px 14px", borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: T.input, color: T.text, fontSize: 15 }} />
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
                  <button onClick={() => setAckItem(null)} style={{ padding: "12px 18px", borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.textMuted, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Cancel</button>
                  <button onClick={() => saveAck(ackUntil)} disabled={!ackUntil} style={{
                    padding: "12px 18px", borderRadius: 10, border: "none",
                    backgroundColor: ackUntil ? T.accent : T.border, color: "#fff", fontSize: 15, fontWeight: 600,
                    cursor: ackUntil ? "pointer" : "default",
                  }}>Acknowledge</button>
                </div>
              </>
            );
          })()}
        </Modal>

        {/* Log a follow-up on an expiring alert — for actions taken outside the
            app (an email, a call) that acknowledging alone doesn't capture */}
        <Modal open={!!followUpItem} onClose={() => setFollowUpItem(null)} title="Log a follow-up">
          {followUpItem && (() => {
            const history = (data.followUps || [])
              .filter(f => f.itemId === followUpItem.id)
              .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
            return (
              <>
                <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 2 }}>{describeItem(followUpItem, data.settings.name)}</div>
                <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 12 }}>
                  Expires {formatDate(followUpItem.expirationDate)}. Track what you did about it, such as an email or a call, so it doesn't get lost.
                </div>
                {history.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>History</div>
                    {history.map(f => (
                      <div key={f.id} style={{ padding: "8px 10px", borderRadius: 8, border: `1px dashed ${T.border}`, marginBottom: 6 }}>
                        <div style={{ fontSize: 12.5, color: T.text, fontWeight: 600 }}>
                          {f.emailed ? "Emailed" : "Note"}{f.recipient ? ` · ${f.recipient}` : ""} · {formatDate(f.createdAt)}
                        </div>
                        {f.note && <div style={{ fontSize: 12, color: T.textDim, marginTop: 2 }}>{f.note}</div>}
                      </div>
                    ))}
                  </div>
                )}
                <div id="follow-up-to-label" style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>To (name or email, optional)</div>
                <input aria-labelledby="follow-up-to-label" value={followUpRecipient} onChange={e => setFollowUpRecipient(e.target.value)} placeholder="e.g. Jordan, credentialing office"
                  style={{ width: "100%", boxSizing: "border-box", padding: "12px 14px", borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: T.input, color: T.text, fontSize: 15, marginBottom: 10 }} />
                <div id="follow-up-note-label" style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>What happened (optional)</div>
                <input aria-labelledby="follow-up-note-label" value={followUpNote} onChange={e => setFollowUpNote(e.target.value)} placeholder="e.g. asked them to renew the privileges"
                  style={{ width: "100%", boxSizing: "border-box", padding: "12px 14px", borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: T.input, color: T.text, fontSize: 15 }} />
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
                  <button onClick={() => setFollowUpItem(null)} style={{ padding: "12px 18px", borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.textMuted, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Cancel</button>
                  <button onClick={() => saveFollowUp(false)} style={{ padding: "12px 18px", borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.text, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Log it</button>
                  <button onClick={() => saveFollowUp(true)} style={{ padding: "12px 18px", borderRadius: 10, border: "none", backgroundColor: T.accent, color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Email &amp; log</button>
                </div>
              </>
            );
          })()}
        </Modal>
      </>
    );

    // Surgical cases captured by RVU logging that still need role/category
    const casesSection = (() => {
      const incomplete = (data.caseLogs || []).filter(c => !c.role || !c.category);
      if (!incomplete.length) return null;
      return (
        <div style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: T.text, margin: "0 0 10px" }}>
            Cases to complete ({incomplete.length})
          </h3>
          <div style={{ backgroundColor: T.card, borderRadius: 12, overflow: "hidden", boxShadow: T.shadow1 }}>
            {incomplete.slice(0, 6).map((c, idx) => (
              <div key={c.id} onClick={() => { setTab("credentials"); setSubPage("caseLogs"); setAutoEditTarget({ sec: "caseLogs", id: c.id, mode: "edit" }); }} style={{
                display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", cursor: "pointer",
                borderBottom: idx < Math.min(incomplete.length, 6) - 1 ? `1px solid ${T.border}` : "none",
              }}>
                <span style={{ fontSize: 18 }}>{"🔪"}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title || c.cptCodes}</div>
                  <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 1 }}>
                    {formatDate(c.date)}{c.wRvu ? ` · ${c.wRvu} wRVU` : ""} · missing {[!c.role && "role", !c.category && "category"].filter(Boolean).join(" + ")}
                  </div>
                </div>
                <span style={{ fontSize: 11, fontWeight: 800, color: "#f97316", textTransform: "uppercase" }}>Complete</span>
              </div>
            ))}
          </div>
        </div>
      );
    })();

    // Credentials preview (Settings toggle, off by default): before the CME
    // cards on the phone, beside the board cards at desk width.
    const showCredsPreview = allCreds.length > 0 && data.settings.showDashboardCredentials === true;
    const previewLead = reminderLeadDays(data.settings.reminderLeadDays);
    const credentialsPreviewInner = (
      <>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: T.text, margin: 0 }}>Credentials</h3>
          <button onClick={() => { setTab("credentials"); setSubPage(null); }} style={{
            background: "none", border: "none", fontSize: 13, fontWeight: 600,
            color: T.accent, cursor: "pointer", position: "relative", padding: "0 0 0 12px", minHeight: 32, margin: "-6px 0",
          }}>View All</button>
        </div>
        <div style={{ backgroundColor: T.card, borderRadius: 12, overflow: "hidden", boxShadow: T.shadow1 }}>
          {[...data.licenses].sort((a, b) => Number(isInactive(a)) - Number(isInactive(b))).slice(0, 5).map((item, idx) => {
            // Course and device certifications have no expiration by nature;
            // grading them by date made them read as an unfinished "Draft".
            // A historical, superseded, pending or undated licence is grey,
            // keeps its date, and shows no countdown (src/utils/lifecycle.js).
            const nonExp = isNonExpiring(item, "licenses");
            const alertable = isAlertable(item);
            // Graded on the member's lead time, as the tiles and the ring are.
            const sc = !alertable ? "gray" : nonExp ? "green" : getStatusColor(item.expirationDate, previewLead);
            const d = item.expirationDate && alertable ? daysUntil(item.expirationDate) : null;
            return (
              <div key={item.id} onClick={() => { setTab("credentials"); setSubPage("licenses"); setAutoEditTarget({ sec: "licenses", id: item.id, mode: "view" }); }} style={{
                display: "flex", alignItems: "center", gap: 12,
                padding: "12px 16px", cursor: "pointer",
                borderBottom: idx < Math.min(data.licenses.length, 5) - 1 ? `1px solid ${T.border}` : "none",
                transition: "background 0.15s",
              }}>
                <StatusDot color={sc} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {describeItem(item, data.settings.name)}
                  </div>
                  <div style={{ fontSize: 13, color: T.textMuted, marginTop: 1 }}>
                    {[item.state, item.expirationDate ? `Exp ${formatDate(item.expirationDate)}` : nonExp ? "Does not expire" : null, lifecycleNote(item)].filter(Boolean).join(" \u00b7 ")}
                    {d !== null && Number.isFinite(d) && (
                      <span style={{ fontWeight: 700, color: d <= previewLead ? sc : T.textMuted }}>
                        {" \u00b7 "}
                        {d < 0 ? `expired ${Math.abs(d).toLocaleString()}d ago` : d === 0 ? "expires today" : `${d.toLocaleString()}d`}
                      </span>
                    )}
                  </div>
                </div>
                <StatusBadge status={nonExp ? "active" : statusFromColor(sc)} customLabel={nonExp ? "On file" : undefined} />
                <span style={{ color: T.textDim, fontSize: 16 }}>{"\u203a"}</span>
              </div>
            );
          })}
        </div>
      </>
    );

    // CME Compliance — shown for every tracked state even with zero CME
    // logged; "30 hrs to go" is exactly what an empty cycle needs to say
    const cmeHeader = (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <h3 style={{ fontSize: 15, fontWeight: 700, color: T.text, margin: 0 }}>CME Progress</h3>
        <button onClick={() => { setTab("credentials"); setSubPage("findCme"); }} style={{
          background: "none", border: "none", fontSize: 13, fontWeight: 600,
          color: T.accent, cursor: "pointer", position: "relative", padding: "0 0 0 12px", minHeight: 32, margin: "-6px 0",
        }}>Find CME</button>
      </div>
    );
    const homeDeg = data.settings.degreeType;
    const missingNoun = homeDeg === "PA" ? "physician assistant license" : homeDeg === "NP" ? "APRN or RN license" : "medical license";
    const missingCe = homeDeg === "NP" ? "CE" : "CME";
    const licenseWarnings = statesMissingLicense.map(st => (
      <button key={`ml-${st}`} onClick={() => { setTab("credentials"); setSubPage("licenses"); }} style={{
        textAlign: "left", backgroundColor: T.warningDim, border: `1px solid ${T.warning}`,
        borderRadius: 14, padding: "12px 14px", cursor: "pointer",
      }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: T.warning }}>
          {st}: no {missingNoun} on file
        </div>
        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 3 }}>
          You have a {st} credential (like a DEA registration) but the {st} {missingNoun} itself isn't in the app. Add it and {st} {missingCe} &amp; renewal tracking
          turn on automatically. Tap to add it.
        </div>
      </button>
    ));
    // A PA or NP: records filed under the other profession's types, and
    // certification records whose role is not answered yet (DESIGN 4.2,
    // decision 16). An MD or DO holding a PA or NP typed record sees the
    // review too.
    if (professionMismatches(data).length) licenseWarnings.push(<ProfessionReviewCard key="profession-review" />);
    for (const c of certRoleQuestions) {
      const record = (data.licenses || []).find(l => l && l.id === c.recordId);
      if (!record) continue;
      licenseWarnings.push(
        <div key={c.id} style={{ textAlign: "left", backgroundColor: T.card, border: `1px solid ${T.warning}`, borderRadius: 14, padding: "12px 14px" }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{c.label}</div>
          <div style={{ fontSize: 12, color: T.textMuted, marginTop: 3 }}>This certifier also certifies other roles. Say which this is and its renewal card appears here.</div>
          <RecordQuestions item={record} />
        </div>
      );
    }
    const renderStateCard = ({ st, key, kind, comp, lic }) => {
      const unmetTopics = comp.topicResults.filter(t => !t.met);
      const dl = comp.daysLeft;
      const urgency = dl == null ? null : dl <= 60 ? "danger" : dl <= 180 ? "warning" : "ok";
      // A licence here that is still a Resolve task is on file, just not dated.
      const waiting = comp.windowAnchored ? null : resolvePendingLicense(data.licenses, st, kind || "medical");
      // A PA or NP card: full state name and licence, the board link when a
      // rule is not yet verified, and never a physician number.
      const app = !!comp.profession;
      return (
        <div key={key ?? st} onClick={() => setCmeDetail({ st, kind, comp })} style={{
          backgroundColor: T.card, borderRadius: 12, padding: "14px 16px",
          boxShadow: T.shadow1, cursor: "pointer",
          borderLeft: `3px solid ${comp.fullyCompliant ? T.success : comp.assessmentStatus === "needs-confirmation" ? T.border : T.warning}`,
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: T.text }}>{app ? appCardTitle(comp) : st}</span>
              {st === data.settings.primaryState && (
                <span style={{ fontSize: 10, fontWeight: 700, color: T.accent, backgroundColor: T.accentDim, padding: "2px 6px", borderRadius: 4 }}>PRIMARY</span>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {comp.noGeneralReq
                ? <span style={{ fontSize: 13, color: T.textDim }}>Topic-specific</span>
                : <span style={{ fontSize: 14, fontWeight: 700, color: comp.totalMet ? T.success : T.text }}>
                    {totalHoursLabel(comp)}
                  </span>
              }
              <div style={{
                width: 22, height: 22, borderRadius: 11,
                backgroundColor: comp.fullyCompliant ? T.successDim : comp.assessmentStatus === "needs-confirmation" ? T.input : T.warningDim,
                display: "flex", alignItems: "center", justifyContent: "center",
                color: comp.fullyCompliant ? T.success : comp.assessmentStatus === "needs-confirmation" ? T.textMuted : T.warning, fontSize: 13, fontWeight: 700,
              }}>{comp.fullyCompliant ? "\u2713" : comp.assessmentStatus === "needs-confirmation" ? "?" : "!"}</div>
            </div>
          </div>
          {/* Renewal deadline */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 12, color: T.textDim }}>
              {comp.windowAnchored
                ? anchoredRenewalLine(comp, lic.expirationDate)
                : app ? appRenewalLine(comp, waiting ? lifecycleNote(waiting) : null, undatedLicenseOnFile(data.licenses, st, kind))
                : rollingWindowLabel(st, comp.cycle, waiting ? lifecycleNote(waiting) : null)}
            </span>
            {dl != null && (
              <span style={{
                fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 8,
                backgroundColor: urgency === "danger" ? T.dangerDim : urgency === "warning" ? T.warningDim : T.successDim,
                color: urgency === "danger" ? T.danger : urgency === "warning" ? T.warning : T.success,
              }}>
                {dl <= 0 ? "OVERDUE" : `${dl} days`}
              </span>
            )}
          </div>

          {/* Which dates actually count. Tapping the card opens the
              full explanation; this line means it is never a guess. */}
          <div style={{ fontSize: 11.5, color: T.textDim, lineHeight: 1.4, marginBottom: 8 }}>
            {comp.windowLabel}.
            {comp.windowSource === "custom" && " Start set on this license."}
            {comp.cycleStartIgnored && (
              <span style={{ color: T.warning, fontWeight: 700 }}> CME cycle start on this license is on or after the renewal date, so it was not used.</span>
            )}
          </div>

          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 8 }}>{cmeAssessmentLabel(comp)}</div>
          {app && comp.boardUrl && (!comp.rulesVerified || (comp.unverifiedItems || []).length > 0) && (
            <a href={comp.boardUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={{ display: "inline-block", fontSize: 12, fontWeight: 700, color: T.accent, padding: "9px 0", minHeight: 32, boxSizing: "border-box", marginBottom: 4 }}>
              {comp.board || "Board website"} &rarr;
            </a>
          )}
          {/* Unverified rules (the label says so) and unverified items both say
              when no verified board link exists. */}
          {app && !comp.boardUrl && comp.rulesVerified && (comp.unverifiedItems || []).length > 0 && (
            <div style={{ fontSize: 12, color: T.textDim, marginBottom: 8 }}>Board link not yet verified.</div>
          )}
          <ConditionalCmeTopics comp={comp} />
          <AppCardDetails comp={comp} lic={lic} />
          {/* Progress bar */}
          {!comp.noGeneralReq && comp.totalRequired > 0 && (
            <div style={{ height: 6, backgroundColor: T.input, borderRadius: 3, overflow: "hidden", marginBottom: unmetTopics.length > 0 ? 8 : 0 }}>
              <div style={{
                height: "100%", borderRadius: 3,
                width: Math.min(100, (comp.totalEarned / comp.totalRequired) * 100) + "%",
                backgroundColor: comp.totalMet ? T.success : T.accent,
                transition: "width 0.5s ease",
              }} />
            </div>
          )}
          {unmetTopics.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
              {unmetTopics.map(t => (
                <span key={t.topic} style={{
                  padding: "3px 8px", fontSize: 11, fontWeight: 600, borderRadius: 6,
                  backgroundColor: T.warningDim, color: T.warning,
                }}>{topicRecordLabel(t)}</span>
              ))}
              <button onClick={(e) => { e.stopPropagation(); setTab("credentials"); setSubPage("findCme"); }} style={{
                padding: "3px 10px", minHeight: 32, fontSize: 11, fontWeight: 700, borderRadius: 6,
                border: "none", backgroundColor: T.accentDim, color: T.accent, cursor: "pointer",
              }}>Find CME &rarr;</button>
            </div>
          )}
          {!comp.cat1Met && comp.cat1Required > 0 && (
            <div style={{ marginTop: 6 }}>
              <span style={{ padding: "3px 8px", fontSize: 11, fontWeight: 600, borderRadius: 6, backgroundColor: T.dangerDim, color: T.danger }}>
                {(comp.cat1Keywords || []).every(k => k.startsWith("AOA Category")) ? "AOA Cat 1" : "Cat 1"}: {comp.cat1Earned}/{comp.cat1Required}h recorded
              </span>
            </div>
          )}
          {comp.mate && !comp.mate.met && (
            <div style={{ marginTop: 6 }}>
              <span style={{ padding: "3px 8px", fontSize: 11, fontWeight: 600, borderRadius: 6, backgroundColor: T.dangerDim, color: T.danger }}>
                MATE Act (one-time): {comp.mate.earned}/{comp.mate.required}h recorded
              </span>
            </div>
          )}
          {needsPriorCompletionReview(comp) && <p style={{ fontSize: 11.5, color: T.textMuted, lineHeight: 1.5 }}>{PRIOR_COMPLETION_NOTE}</p>}
          <div style={{ marginTop: 8 }}>
            <button onClick={(e) => { e.stopPropagation(); sendRenewalPacket(st, app ? kind : undefined); }} style={{
              padding: "6px 12px", minHeight: 32, fontSize: 12, fontWeight: 700, borderRadius: 8,
              border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.accent, cursor: "pointer",
            }}>
              {"\ud83d\udce4"} Renewal packet
            </button>
          </div>
        </div>
      );
    };
    // Home lists only the CME that needs attention (owner, 2026-12-03): a
    // state or board that is met lives on the CME page alone
    // (src/utils/homeAttention.js).
    const stateCards = stateComps.filter(x => stateCmeNeedsAttention(x.comp)).map(renderStateCard);
    const homeBoardComps = boardComps.filter(b => boardNeedsAttention(data, b, reminderLeadDays(data.settings.reminderLeadDays)));

    // Board certification standing \u2014 cycle-windowed, from Settings \u2192
    // Board Specialties. Replaces the old lifetime-sum AOA card.
    const boardHeading = (
      <h3 style={{ fontSize: 15, fontWeight: 700, color: T.text, marginBottom: 10 }}>{isAdvancedPractice(data.settings.degreeType) ? "National Certification" : "Board Certification"}</h3>
    );
    const boardCards = homeBoardComps.map(b => (
      <div key={b.id} onClick={() => { if (!b.body) setBoardDetail(b); }} style={{
        backgroundColor: T.card, borderRadius: 12, padding: "14px 16px", boxShadow: T.shadow1, cursor: b.body ? "default" : "pointer",
        borderLeft: `3px solid ${b.met ? T.success : T.warning}`,
      }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: T.text }}>{b.label}</div>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: b.met ? T.success : T.warning, flexShrink: 0 }}>
            {b.required == null ? "Not yet verified" : `${b.earned}/${b.required} ${b.unit === "credits" ? "credits" : "hrs"}`}
          </div>
        </div>
        <div style={{ fontSize: 12, color: T.textDim, marginTop: 2 }}>
          {b.body ? (b.windowLabel || b.assessment) : `${b.unit} \u00b7 ${b.windowLabel}`}{b.daysLeft != null ? ` \u00b7 ${b.daysLeft} days left` : ""}
        </div>
        {b.required > 0 && (
          <div style={{ height: 6, backgroundColor: T.input, borderRadius: 3, overflow: "hidden", marginTop: 8 }}>
            <div style={{
              height: "100%", borderRadius: 3,
              width: Math.min(100, (b.earned / b.required) * 100) + "%",
              backgroundColor: b.met ? T.success : T.accent,
            }} />
          </div>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8, alignItems: "center" }}>
          {b.cat1aRequired > 0 && (
            <span style={{
              padding: "3px 8px", fontSize: 11, fontWeight: 600, borderRadius: 6,
              backgroundColor: b.cat1aEarned >= b.cat1aRequired ? T.successDim : T.warningDim,
              color: b.cat1aEarned >= b.cat1aRequired ? T.success : T.warning,
            }}>AOA Cat 1-A: {b.cat1aEarned}/{b.cat1aRequired}h</span>
          )}
          {!b.met && (
            <button onClick={(e) => { e.stopPropagation(); setTab("credentials"); setSubPage("findCme"); }} style={{
              padding: "3px 10px", minHeight: 32, fontSize: 11, fontWeight: 700, borderRadius: 6,
              border: "none", backgroundColor: T.accentDim, color: T.accent, cursor: "pointer",
            }}>Find CME &rarr;</button>
          )}
        </div>
        {b.assessment && !b.body && !boardTaskSet(b.id) && (
          <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6, lineHeight: 1.4 }}>
            Also required: {b.assessment}
          </div>
        )}
        {!b.body && <BoardTasks board={b} />}
        {b.notes && (
          <div style={{ fontSize: 11, color: T.textDim, marginTop: 3 }}>{b.notes}</div>
        )}
        {b.body && b.windowLabel && b.assessment && (
          <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6, lineHeight: 1.4 }}>{b.assessment}</div>
        )}
        {b.body && b.exam && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 3 }}>{b.exam}</div>}
        {b.body && (b.lines || []).map(line => <div key={line} style={{ fontSize: 11, color: T.textDim, marginTop: 3, lineHeight: 1.4 }}>{line}</div>)}
        {b.body && b.url && (
          <a href={b.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={{ display: "inline-block", fontSize: 12, fontWeight: 700, color: T.accent, padding: "9px 0", minHeight: 32, boxSizing: "border-box" }}>{b.body} renewal rules &rarr;</a>
        )}
      </div>
    ));
    // "<subspecialty>: CME follows the primary board above" is information,
    // not a task: it stays on the CME page.
    const boardFollowNotes = [];

    // All clear.
    //
    // "urgent" excludes anything acknowledged, so this banner can render while
    // real renewals are due and merely snoozed. Saying "All Clear" on the same
    // screen that lists them is a contradiction the physician has to resolve
    // himself, so when something is snoozed the banner names it and the date
    // it comes back instead.
    // Not while the ring lists something open: an undated licence or a CME
    // state that is due never reaches `urgent`, so the old gate said All
    // Clear beside a ring asking for action. Snoozed items do not block it.
    const openAction = openActionItems(standing.needsAction, snoozed);
    // The day each comes back: its own date, or the day before it expires
    // when that is sooner (snoozeLimits.js).
    const quietUntil = (id) => {
      const item = snoozed.find(i => i.id === id);
      const ack = activeAckFor(data, id, item?.expirationDate);
      return ack ? clampQuietDay(ack.until, item?.expirationDate, localToday()) : undefined;
    };
    const clearState = clearStateBanner(snoozed, quietUntil, formatDate, { openAction });
    const allClear = allCreds.length > 0 && urgent.length === 0 && clearState && (
      <div style={{
        textAlign: "center", padding: "24px 16px", backgroundColor: T.successDim,
        borderRadius: 12, marginBottom: 16,
      }}>
        <div style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: T.success, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 10px", color: "#fff" }}>
          <CheckIcon />
        </div>
        <div style={{ fontSize: 16, fontWeight: 700, color: T.text }}>
          {clearState.title}
        </div>
        <div style={{ fontSize: 14, color: T.textMuted, marginTop: 2 }}>
          {clearState.detail}
        </div>
      </div>
    );

    // A brand new account (no record in any collection) gets one card and one
    // start: "Which license do you hold?", then the Add License form. Search
    // and the Setup card (whose first button was "Upload my CV") wait until
    // something is saved; after the first licence Setup offers the CV.
    // A forwarded request or intake note is real mail, so it still shows.
    if (hasNoRecords(data, COLLECTION_KEYS)) {
      return (
        <div className="cmd-fade-in" data-home-first-run="">
          {intakeBanner}
          {requestBanner}
          {getStarted}
          {homeModals}
        </div>
      );
    }

    if (isDesktop) {
      const leftStack = (
        <>
          {hero}
          {profileGapBanner}
          {missingExpBanner}
          {resolveBanner}
          {todoSection}
          {casesSection}
        </>
      );
      return (
        <div className="cmd-fade-in">
          {homeSearch}
          {intakeBanner}
          {requestBanner}
          {checklist}
          {hasActionColumn ? (
            // marginBottom matches every other desk section; without it the
            // CME Progress heading sat flush against this row.
            <div className="cmd-responsive-grid-2" style={{ marginBottom: 20 }}>
              <div style={{ minWidth: 0 }}>{leftStack}</div>
              <div style={{ minWidth: 0 }}>{actionSection}</div>
            </div>
          ) : leftStack}
          {homeModals}
          {(licenseWarnings.length > 0 || stateCards.length > 0) && (
            <div style={{ marginBottom: 20 }}>
              {cmeHeader}
              {licenseWarnings.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>{licenseWarnings}</div>
              )}
              <div className="cmd-responsive-grid-3">{stateCards}</div>
            </div>
          )}
          {(boardCards.length > 0 || showCredsPreview) && (
            <div className={boardCards.length === 1 && showCredsPreview ? "cmd-responsive-grid-2" : "cmd-responsive-grid-3"} style={{ marginBottom: 20 }}>
              {boardCards.length > 0 && (
                <div style={{ minWidth: 0, gridColumn: showCredsPreview && boardCards.length > 1 ? "span 2" : boardCards.length === 1 && showCredsPreview ? undefined : "1 / -1" }}>
                  {boardHeading}
                  <div className={showCredsPreview ? "cmd-responsive-grid-2" : "cmd-responsive-grid-3"} style={boardCards.length === 1 ? { gridTemplateColumns: "1fr" } : undefined}>{boardCards}</div>
                  {boardFollowNotes.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>{boardFollowNotes}</div>
                  )}
                </div>
              )}
              {showCredsPreview && (
                <div style={{ minWidth: 0, gridColumn: boardCards.length > 0 ? undefined : "1 / -1" }}>{credentialsPreviewInner}</div>
              )}
            </div>
          )}
          {allClear}
        </div>
      );
    }

    return (
      <div className="cmd-fade-in">
        {homeSearch}
        {intakeBanner}
        {requestBanner}
        {checklist}
        {hero}
        {profileGapBanner}
        {missingExpBanner}
        {resolveBanner}
        {actionSection}
        {todoSection}
        {homeModals}
        {casesSection}
        {showCredsPreview && (
          <div style={{ marginBottom: 20 }}>
            {credentialsPreviewInner}
          </div>
        )}
        {(licenseWarnings.length > 0 || stateCards.length > 0) && (
          <div style={{ marginBottom: 20 }}>
            {cmeHeader}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {licenseWarnings}
              {stateCards}
            </div>
          </div>
        )}
        {boardCards.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            {boardHeading}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {boardCards}
              {boardFollowNotes}
            </div>
          </div>
        )}
        {allClear}
      </div>
    );
  };

  /* ─── SHARE PAGE ─────────────────────────────────────────── */
  const renderShare = () => {
    const filtered = allCreds.filter(item => {
      const text = [item.name, item.type, item.title, item.category, item.licenseNumber, item.policyNumber, item.facility, item.state, item.provider, item.organization, item.role, item.citation, item.institution].filter(Boolean).join(" ").toLowerCase();
      return (searchQ === "" || text.includes(searchQ.toLowerCase())) && (shareFilter === "all" || item._sec === shareFilter);
    });
    const fTabs = [{ k: "all", l: "All" }, { k: "licenses", l: "Licenses" }, { k: "cme", l: "CME" }, { k: "privileges", l: "Privileges" }, { k: "insurance", l: "Insurance" }, { k: "caseLogs", l: "Cases" }, { k: "healthRecords", l: "Health" }, { k: "education", l: "Education" }];

    return (
      <div>
        <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 700, color: T.text }}>Quick Share</h2>
        <p style={{ margin: "0 0 14px", fontSize: 14, color: T.textMuted }}>Search and send any credential.</p>
        <AdministratorAccessEntry variant="share" onOpen={() => { setTab("more"); setSubPage("adminAccess"); }} />
        <div style={{ position: "relative", marginBottom: 12 }}>
          <div style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: T.textDim }}><SearchIcon /></div>
          <input aria-label="Search credentials" value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search credentials..." data-desk-search="" style={{
            width: "100%", padding: "12px 14px 12px 40px", backgroundColor: T.input,
            border: `1px solid ${T.inputBorder}`, borderRadius: 10, color: T.text,
            fontSize: 15, outline: "none", boxSizing: "border-box",
          }} />
        </div>
        <div className="cmd-h-scroll" style={{ display: "flex", gap: 6, marginBottom: 16 }}>
          {fTabs.map(t => (
            <button key={t.k} aria-pressed={shareFilter === t.k} onClick={() => setShareFilter(t.k)} style={{
              padding: "6px 14px", fontSize: 13, borderRadius: 20, flexShrink: 0, minHeight: isDesktop ? undefined : TAP_MIN,
              border: `1px solid ${shareFilter === t.k ? T.accent : T.border}`,
              backgroundColor: shareFilter === t.k ? T.accent : "transparent",
              color: shareFilter === t.k ? "#fff" : T.textMuted, fontWeight: 600,
            }}>{t.l}</button>
          ))}
        </div>
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: 32, color: T.textDim, fontSize: 14 }}>{allCreds.length === 0 ? "No credentials added yet." : "No matching credentials."}</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {filtered.map(item => (
              <div key={item.id} onClick={() => openShare(item, item._sec)} className="cmd-card-hover" style={{
                backgroundColor: T.card, border: `1px solid ${T.border}`, borderRadius: 12,
                padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between",
                cursor: "pointer", boxShadow: T.shadow1,
              }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>{describeItem(item, data.settings.name)}</div>
                  <div style={{ fontSize: 13, color: T.textDim, marginTop: 2 }}>
                    <span style={{ display: "inline-block", padding: "1px 6px", borderRadius: 4, fontSize: 10, fontWeight: 700, textTransform: "uppercase", backgroundColor: T.shareDim, color: T.share, marginRight: 6 }}>{item._cat}</span>
                    {[item.state, item.facility, item.provider, item.institution].filter(Boolean).join(" \u00b7 ")}
                  </div>
                </div>
                <div style={{
                  padding: "8px 14px", backgroundColor: T.accent, color: "#fff", borderRadius: 8,
                  fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 5, flexShrink: 0,
                }}><SendIcon /> Send</div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  /* ─── CREDENTIALS PAGE ───────────────────────────────────── */
  // Computed once: renderCredSection runs twice per desktop render and
  // credGroups is rebuilt on every render.
  //
  // PRO_GATED used to be declared here and never read anywhere. The gate lives
  // in selectFavorites now, because a cross-section list is the first place
  // that actually needs it: Pro-gated records sit in every user's store
  // regardless of plan, and only the per-section render was withholding them.
  // NOT useMemo. Five early returns sit above this point (!authChecked,
  // !loaded, recordsLoadIssue, the launch gate and access !== "active"), so a
  // hook here runs on some renders and not others, which is React error #310,
  // "rendered more hooks than during the previous render". PRO_GATED used to
  // live here and was a plain const, which is why the position looked safe.
  // selectFavorites walks fifteen arrays and is cheap enough to just call.
  const favorites = selectFavorites(data, { isPro });

  const credGroups = [
    // Its own group and first, so it never sorts into the middle of another
    // group: the phone list pushes any zero-count item to the bottom of its
    // group, which would move Favorites between desktop and phone.
    { title: "Saved", items: [
      { id: "favorites", label: "Favorites", icon: "\u2b50", count: favorites.length },
    ]},
    { title: "Active Credentials", items: [
      { id: "licenses", label: "Licenses", icon: "\ud83e\udea3", count: data.licenses.length },
      { id: "matrix", label: "Multi-State Matrix", icon: "\ud83d\uddfa\ufe0f" },
      { id: "privileges", label: "Privileges", icon: "\ud83c\udfe5", count: data.privileges.length, pro: true },
      { id: "insurance", label: "Insurance", icon: "\ud83d\udee1\ufe0f", count: data.insurance.length, pro: true },
    ]},
    { title: "Continuing Education", items: [
      // First on the phone list too, which otherwise sinks items with no count.
      { id: "cmeProgress", label: "CME Progress", icon: "\ud83d\udcc8", note: "By state license, board and certification", pin: true },
      { id: "cme", label: "CME Credits", icon: "\ud83c\udf93", count: data.cme.length },
      { id: "findCme", label: "Find CME", icon: "\ud83d\udd17", accent: true },
    ]},
    { title: "Professional History", items: [
      { id: "education", label: "Education", icon: "\ud83c\udf93", count: (data.education || []).length },
      { id: "workHistory", label: "Work History", icon: "\ud83c\udfe2", count: (data.workHistory || []).length },
      { id: "addressHistory", label: "Addresses", icon: "\ud83c\udfe0", count: (data.addressHistory || []).length },
      { id: "caseLogs", label: "Case Logs", icon: "\ud83d\udccb", count: (data.caseLogs || []).length, pro: true },
    ]},
    { title: "Supporting Records", items: [
      { id: "healthRecords", label: "Health Records", icon: "\ud83d\udc89", count: (data.healthRecords || []).length },
      { id: "travelDocs", label: "Travel & IDs", icon: "\u2708\ufe0f", count: (data.travelDocs || []).length },
      { id: "screenings", label: "Screenings", icon: "\ud83d\udd0e", count: (data.screenings || []).length },
      { id: "professionalPhotos", label: "Professional Photo", icon: "\ud83d\udcf8", count: (data.professionalPhotos || []).length },
      { id: "publications", label: "Publications", icon: "\ud83d\udcda", count: (data.publications || []).length },
      { id: "memberships", label: "Professional Organizations", icon: "\ud83c\udfdb\ufe0f", count: (data.memberships || []).length },
      { id: "peerReferences", label: "Peer References", icon: "\ud83d\udc65", count: (data.peerReferences || []).length, pro: true },
      { id: "malpracticeHistory", label: "Malpractice History", icon: "\ud83d\udccb", count: (data.malpracticeHistory || []).length, pro: true },
    ]},
    { title: "Applications", items: [
      { id: "answerBank", label: "Answer Bank", icon: "\ud83d\uddc2\ufe0f", count: (data.answerBank || []).length },
      { id: "identityVault", label: "Protected Identity", icon: "\ud83d\udd12", count: (data.identityVault || []).length },
    ]},
    // The physician's own categories: created by them, by Vera or by the
    // uploader for documents no built-in section holds. Plain expressions only:
    // a hook here, below AppInner's early returns, crashes the app (c54cc06e).
    { title: "Your categories", items: [
      ...liveCategories(data).map(c => ({
        id: `custom:${c.id}`, label: c.name, icon: c.icon,
        count: (data.customRecords || []).filter(r => r?.categoryId === c.id).length,
      })),
      ...(unsortedRecords(data).length ? [{ id: "custom:unsorted", label: "Unsorted records", icon: "\ud83d\udce5", count: unsortedRecords(data).length }] : []),
      { id: "newCategory", label: "New category", icon: "\u2795" },
    ]},
  ];

  // A license or board certification's own link to its card on CME Progress,
  // only where that card exists. An NP's RN and APRN cards are told apart.
  const cmeProgressLink = (item) => {
    if (isInactive(item)) return null;
    const board = /board cert/i.test(item.type || "");
    let card = null;
    if (board) {
      if (!boardComps.some(b => !b.followsParent)) return null;
    } else {
      if (!item.state || !licenseTypeTab(data.settings.degreeType).match(item)) return null;
      const cards = stateComps.filter(x => x.st === item.state);
      card = cards.find(x => x.lic?.id === item.id) || cards.find(x => x.kind === licenseKindOf(item.type)) || cards[0];
      if (!card) return null;
    }
    const name = board ? "Board CME" : card.kind === "rn" ? `${card.st} RN CE` : card.kind === "aprn" ? `${card.st} APRN CE` : `${card.st} CME`;
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); setSubPage(`cmeProgress:${board ? "board" : card.key ?? card.st}`); }} style={{
        minHeight: 44, padding: "4px 0", border: "none", background: "none", cursor: "pointer",
        color: T.accent, fontSize: 13, fontWeight: 700, fontFamily: "inherit", textAlign: "left",
      }}>{name} progress {"\u203a"}</button>
    );
  };

  const renderCredSection = (sub) => {
    // Device only (ticket d49088c7): its own screen, not a CrudSection, so no
    // scan, attachment, star or Send path can reach these records.
    if (sub === "identityVault") return <ProtectedIdentitySection />;
    if (Object.hasOwn(PAUSED_APPLICATION_SECTIONS, sub)) {
      return <ApplicationRecordsPaused section={sub} count={(data[sub] || []).length} theme={T} />;
    }
    if (sub === "newCategory") {
      return <NewCategoryPanel onCreated={(id) => setSubPage(`custom:${id}`)} />;
    }
    if (typeof sub === "string" && sub.startsWith("custom:")) {
      const catId = sub.slice("custom:".length);
      return (
        <CustomCategorySection
          key={catId}
          categoryId={catId}
          onShare={openShare}
          onOpenCategory={(id) => setSubPage(`custom:${id}`)}
          crudTargetProps={crudTarget("customRecords")}
        />
      );
    }
    if (sub === "favorites") {
      // Label and icon come from credGroups so a renamed category stays in step
      // here without a second list to maintain.
      const meta = {};
      for (const group of credGroups) for (const entry of group.items) meta[entry.id] = entry;
      if (favorites.length === 0) {
        return (
          <div>
            <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 700, color: T.text }}>Favorites</h2>
            <EmptyState
              icon={"\u2b50"}
              title="Nothing starred yet"
              subtitle="Tap the star on any license, CME entry or other record and it will be listed here, across every category."
            />
          </div>
        );
      }
      return (
        <div>
          <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 700, color: T.text }}>Favorites</h2>
          <div style={{ fontSize: 13, color: T.textDim, marginBottom: 14 }}>
            {favorites.length} starred {favorites.length === 1 ? "record" : "records"} across your categories.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {favorites.map(({ section, record }) => (
              <div
                key={`${section}:${record.id}`}
                className="cmd-card-hover"
                onClick={() => { setSubPage(section === "customRecords" ? `custom:${record.categoryId || "unsorted"}` : section); setAutoEditTarget({ sec: section, id: record.id, mode: "view" }); }}
                style={{
                  display: "flex", alignItems: "center", gap: 12, cursor: "pointer",
                  backgroundColor: T.card, border: `1px solid ${T.border}`,
                  borderRadius: 12, padding: "13px 14px",
                }}
              >
                <span style={{ fontSize: 20, width: 28, textAlign: "center", flexShrink: 0 }}>{(section === "customRecords" ? meta[`custom:${record.categoryId}`]?.icon : meta[section]?.icon) || "\ud83d\udcc4"}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {describeItem(record, data.settings.name, section)}
                  </div>
                  <div style={{ fontSize: 12, color: T.textDim }}>{section === "customRecords" ? (categoryLabelFor(data, record) || "Your categories") : (meta[section]?.label || section)}</div>
                </div>
                {/* 7 by 9 px around a 17 px star measured 35 x 31 on a phone;
                    cardActionSize holds it to the 32 x 32 floor, star centred. */}
                <button
                  type="button"
                  aria-pressed="true"
                  aria-label="Remove from Favorites"
                  title="Remove from Favorites"
                  onClick={(e) => { e.stopPropagation(); toggleFavorite(section, record.id); }}
                  style={{
                    padding: "7px 9px", borderRadius: 8, border: "none", cursor: "pointer",
                    ...cardActionSize,
                    backgroundColor: T.accentDim, color: T.accent, flexShrink: 0,
                  }}
                >
                  <StarIcon filled size={17} />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (sub === "licenses") {
      return (<>
        {/* The registry lookup and import is one component now (NpiPanel);
            this page, the setup board's Your-licenses drawer and the old
            wizard all used to reimplement it. */}
        <div style={{ marginBottom: 12, padding: "14px 16px", borderRadius: 14, backgroundColor: T.accentDim, border: `1px solid ${T.accent}30` }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 2 }}>Import from the NPI registry</div>
          <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 10 }}>Every state license number the federal registry lists, in one lookup.</div>
          <NpiPanel dense />
        </div>
        {/* A member with no profession is asked it here too, as on Home: the
            Add form, the empty card and the multi-state matrix all land on
            this page, and the licence types and rules follow the choice.
            Until she chooses, the form offers every profession's types. */}
        {!data.settings.degreeType && (
          <div style={{ marginBottom: 12, padding: "14px 16px", borderRadius: 14, backgroundColor: T.card, border: `1px solid ${T.border}` }}>
            <ProfessionPicker
              id="licenses-profession"
              why="Your profession sets the license types and the rules the app tracks."
              onChoose={(d) => chooseProfessionThen(updateSettings, d, () => {}, () => alertWriteRefused({ scope: "credential" }))}
              theme={T}
            />
          </div>
        )}
        <CrudSection title="Licenses" sectionKey="licenses" favoritable {...crudTarget("licenses")} deskDefaultSort={{ key: "expirationDate", dir: "asc" }} deskColumns={licenseDeskColumns(T, reminderLeadDays(data.settings.reminderLeadDays))} filterTabs={[
          // MD and DO keep "Medical Licenses"; a PA, an NP and a member with
          // no profession yet get "State Licenses" (credentialForms.js).
          licenseTypeTab(data.settings.degreeType),
          { key: "dea", label: "DEA / CSR", match: i => /dea|controlled substance/i.test(i.type || "") },
          { key: "board", label: "Board Certs", match: i => /board/i.test(i.type || "") },
          { key: "life", label: "Life Support", match: i => /\b(bls|acls|atls|pals|nrp)\b|life support/i.test(i.type || "") },
        ]} items={data.licenses} {...crud("licenses")} onShare={openShare} emptyIcon={"\ud83e\udea3"} emptyTitle="No licenses" emptySub={data.settings.degreeType === "PA" ? "Add your physician assistant license, DEA, and certifications." : data.settings.degreeType === "NP" ? "Add your APRN and RN licenses, DEA, and certifications." : data.settings.degreeType ? "Add your medical licenses, DEA, and certifications." : "Add your licenses, DEA, and certifications."} fields={licenseFields({ degreeType: data.settings.degreeType, records: data.licenses, physicianName: data.settings.name, firstLicense: (data.licenses || []).length === 0 })} prefillItem={licenseDraft} onPrefillDone={() => setLicenseDraft(null)} renderExtra={item => <><RenewalInfo item={item} />{cmeProgressLink(item)}<CsrRuleNote item={item} />{/medical license/i.test(item.type || "") && !isInactive(item) && <StateCsrPrompt state={item.state} />}<RecordQuestions item={item} /></>} />
      </>);
    }
    if (sub === "cme") return <CMESection onShare={openShare} {...crudTarget("cme")} />;
    if (sub === "cmeProgress" || sub?.startsWith("cmeProgress:")) return <CMESection key="cmeProgress" view="progress" focusCard={sub.slice("cmeProgress:".length)} onShare={openShare} />;
    if (sub === "findCme") return <CMEResourcesSection />;
    if (sub === "matrix") return <MultiStateMatrix onAddLicense={() => openAddIn("licenses")} />;
    if (sub?.startsWith("findCme:")) return <CMEResourcesSection initialTopicFilter={sub.split(":")[1]} />;
    if (sub === "privileges") {
      if (!isPro) return <div style={{ position: "relative", minHeight: 320 }}><ProGate T={T} onUpgrade={() => { setSubPage(null); setShowPricing(true); }} featureName="Hospital Privileges" /></div>;
      return <CrudSection title="Privileges" sectionKey="privileges" favoritable {...crudTarget("privileges")} items={data.privileges} {...crud("privileges")} onShare={openShare} emptyIcon={"\ud83c\udfe5"} emptyTitle="No privileges" emptySub="Track hospital admitting and surgical privileges." fields={privilegeFields({ records: data.privileges, physicianName: data.settings.name })} />;
    }
    if (sub === "insurance") {
      if (!isPro) return <div style={{ position: "relative", minHeight: 320 }}><ProGate T={T} onUpgrade={() => { setSubPage(null); setShowPricing(true); }} featureName="Insurance Policies" /></div>;
      return <CrudSection title="Insurance" sectionKey="insurance" favoritable {...crudTarget("insurance")} items={data.insurance} {...crud("insurance")} onShare={openShare} emptyIcon={"\ud83d\udee1\ufe0f"} emptyTitle="No policies" emptySub="Track malpractice and liability insurance." fields={insuranceFields({ records: data.insurance, physicianName: data.settings.name })} />;
    }
    if (sub === "screenings") return <ScreeningsSection onShare={openShare} {...crudTarget("screenings")} />;
    if (sub === "publications") return <CrudSection title="Publications" sectionKey="publications" favoritable {...crudTarget("publications")} items={data.publications || []} {...crud("publications")} onShare={openShare} emptyIcon={"\ud83d\udcda"} emptyTitle="No publications" emptySub="Papers, chapters, and case reports appear on your CV in the order you set." fields={[{ key: "name", label: "Short Label", placeholder: "e.g. Cureus 2026: Outcomes after ACDF" }, { key: "citation", label: "Full Citation (as it should read on the CV)", type: "textarea" }, { key: "year", label: "Year" }, { key: "sortOrder", label: "Order on CV", type: "number", placeholder: "1 = first; blank = after the ordered ones" }, { key: "doi", label: "DOI" }, { key: "pmid", label: "PMID" }, { key: "url", label: "Link" }, { key: "notes", label: "Notes", type: "textarea" }]} />;
    if (sub === "memberships") return <CrudSection title="Professional Organizations" sectionKey="memberships" favoritable {...crudTarget("memberships")} items={data.memberships || []} {...crud("memberships")} onShare={openShare} emptyIcon={"\ud83c\udfdb\ufe0f"} emptyTitle="No memberships" emptySub="Society memberships (AMA, ACS, CNS, AANS, AOA) appear on your CV under Professional Organizations. Track dues and renewal dates here too." fields={[{ key: "organization", label: "Organization", placeholder: "e.g. Congress of Neurological Surgeons" }, { key: "role", label: "Membership Type", placeholder: "e.g. Member, Fellow, Resident member" }, { key: "cost", label: "Annual Dues ($)", type: "currency", placeholder: "e.g. 310" }, { key: "startDate", label: "Member Since", type: "date" }, { key: "expirationDate", label: "Renewal Due", type: "date" }, { key: "endDate", label: "Ended (blank if current)", type: "date" }, { key: "notes", label: "Notes", type: "textarea" }]} />;
    if (sub === "professionalPhotos") return <CrudSection title="Professional Photo" sectionKey="professionalPhotos" favoritable {...crudTarget("professionalPhotos")} items={data.professionalPhotos || []} {...crud("professionalPhotos")} onShare={openShare} emptyIcon={"\ud83d\udcf8"} emptyTitle="No professional photo" emptySub="Agencies ask for a recent color photo. Keep a dated headshot here and it rides along in packets." fields={[{ key: "name", label: "Label", placeholder: "e.g. Professional headshot" }, { key: "dateTaken", label: "Date Taken", type: "date" }, { key: "notes", label: "Notes", type: "textarea" }]} />;
    if (sub === "healthRecords") return <HealthRecordsSection onShare={openShare} {...crudTarget("healthRecords")} />;
    if (sub === "travelDocs") return <CrudSection title="Travel & IDs" sectionKey="travelDocs" favoritable {...crudTarget("travelDocs")} filterTabs={[
      { key: "ids", label: "Personal IDs", match: i => /driver|passport|visa|global entry|known traveler|tsa/i.test(i.type || "") },
      { key: "programs", label: "Travel Programs", match: i => /loyalty|rental|credit/i.test(i.type || "") },
    ]} items={[...(data.travelDocs || [])].sort((a, b) => (a.type || "").localeCompare(b.type || "") || (a.provider || "").localeCompare(b.provider || "") || (a.name || "").localeCompare(b.name || ""))} {...crud("travelDocs")} onShare={openShare} emptyIcon={"✈️"} emptyTitle="No travel records" emptySub="Passports, driver's licenses, Known Traveler Number, loyalty programs, rental memberships, airline credits. The numbers every new assignment asks for." fields={[
      { key: "type", label: "Type", type: "select", options: ["Airline credit", "Airline loyalty", "Driver\u2019s License", "Global Entry", "Hotel loyalty", "Known Traveler (TSA PreCheck)", "Passport", "Rental car membership", "Visa", "Other"] },
      { key: "provider", label: "Airline / Hotel / Company", placeholder: "e.g. Delta, Marriott, Enterprise" },
      { key: "number", label: "Number", placeholder: "membership or document number" },
      { key: "name", label: "Label (optional)", placeholder: "e.g. personal passport" },
      { key: "expirationDate", label: "Expires (if it does)", type: "date" },
      { key: "notes", label: "Notes", type: "textarea" },
    ]} />;
    if (sub === "education") return <CrudSection title="Education" sectionKey="education" favoritable {...crudTarget("education")} items={[...(data.education || [])].sort((a, b) => (b.graduationDate || b.startDate || "").localeCompare(a.graduationDate || a.startDate || ""))} {...crud("education")} onShare={openShare} emptyIcon={"\ud83c\udf93"} emptyTitle="No education records" emptySub="Add your degrees, diplomas, and training certificates." fields={[{ key: "type", label: "Type", type: "select", options: getEducationTypes(data.settings.degreeType), required: true }, { key: "name", label: "Display Name", placeholder: data.settings.degreeType === "PA" ? "e.g. MPAS, Example University" : data.settings.degreeType === "NP" ? "e.g. MSN, Example University" : "e.g. DO Diploma - PCOM" }, { key: "institution", label: "Institution" }, { key: "startDate", label: "Start Date", type: "date" }, { key: "graduationDate", label: "Graduation / End Date", type: "date" }, { key: "fieldOfStudy", label: "Field of Study / Specialty" }, { key: "honors", label: "Honors" }, { key: "notes", label: "Notes", type: "textarea" }]} />;
    if (sub === "caseLogs") {
      if (!isPro) return <div style={{ position: "relative", minHeight: 320 }}><ProGate T={T} onUpgrade={() => { setSubPage(null); setShowPricing(true); }} featureName="Case Logs" /></div>;
      {
        const allCases = data.caseLogs || [];
        const shownCases = caseLogYear === "all" ? allCases : caseLogYear === "last12" ? filterLastMonths(allCases, 12) : allCases.filter(c => academicYearOf(c.date) === caseLogYear);
        return <>
          <CaseLogSummary cases={allCases} year={caseLogYear} onYear={setCaseLogYear} />
          <CaseDictate categories={CASE_CATEGORIES} onDraft={setCaseDraft} />
          <CrudSection title="Case Logs" sectionKey="caseLogs" favoritable {...crudTarget("caseLogs")} items={shownCases} draftItems={allCases} prefillItem={caseDraft} onPrefillDone={() => setCaseDraft(null)} {...crud("caseLogs")} onShare={openShare} emptyIcon={"\ud83d\udccb"} emptyTitle="No cases logged" emptySub="Track surgical cases for credentialing: every case, its codes, and its wRVU value, grouped by academic year." fields={[{ key: "category", label: "Category", type: "select", options: CASE_CATEGORIES, groups: CASE_CATEGORY_GROUPS, required: true }, { key: "title", label: "Description" }, { key: "date", label: "Date", type: "date" }, { key: "facility", label: "Facility", type: "datalist", options: [...new Set([...(data.workHistory || []).map(w => w.employer), ...allCases.map(c => c.facility)].filter(Boolean))] }, { key: "role", label: "Role", type: "select", options: ["Primary Surgeon", "Co-Surgeon", "Teaching/Supervising", "First Assist", "Observer"] }, { key: "attending", label: "Attending / Supervising Surgeon" }, { key: "cptCodes", label: "CPT Code(s)", type: "cptPicker" }, { key: "complication", label: "Complication (if any)" }, { key: "notes", label: "Notes", type: "textarea" }]} renderExtra={item => (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 2 }}>
              {item.role && <span style={{ fontSize: 12, color: "#a78bfa", fontWeight: 600 }}>{item.role}</span>}
              {caseWRVU(item) > 0 && <span style={{ fontSize: 11.5, fontWeight: 800, color: "#22c55e", fontVariantNumeric: "tabular-nums" }}>{caseWRVU(item).toFixed(2)} wRVU</span>}
              {item.complication && <span style={{ fontSize: 11.5, fontWeight: 700, color: "#f59e0b" }}>complication</span>}
            </div>
          )} />
        </>;
      }
    }
    if (sub === "workHistory") return <CrudSection title="Work History" sectionKey="workHistory" favoritable {...crudTarget("workHistory")} items={data.workHistory || []} {...crud("workHistory")} onShare={openShare} emptyIcon={"\ud83c\udfe2"} emptyTitle="No work history" emptySub="Track employment and practice experience for credentialing applications." fields={[{ key: "type", label: "Position Type", type: "select", options: WORK_HISTORY_TYPES, required: true }, { key: "position", label: "Position/Title", placeholder: "e.g. Attending Neurosurgeon" }, { key: "employer", label: "Employer/Organization" }, { key: "city", label: "City" }, { key: "state", label: "State", type: "select", options: STATES }, { key: "startDate", label: "Start Date", type: "date" }, { key: "endDate", label: "End Date", type: "date" }, { key: "current", label: "Current Position", type: "checkbox", checkboxLabel: "Current position" }, { key: "description", label: "Description", type: "textarea" }, { key: "reasonForLeaving", label: "Reason for Leaving" }, { key: "notes", label: "Notes", type: "textarea" }]} />;
    if (sub === "addressHistory") {
      const rows = data.addressHistory || [];
      const summary = historySummary(rows, { years: DEFAULT_LOOKBACK_YEARS });
      // The banner is rendered here rather than passed in: CrudSection takes no
      // header prop, and a prop it does not read would have been dropped in
      // silence, which is the worst way for a warning to fail.
      return (
        <>
          {rows.length > 0 && (
            <div style={{
              padding: "10px 12px", borderRadius: 10, marginBottom: 10,
              backgroundColor: summary.ok ? T.successDim : T.warningDim,
              border: `1px solid ${summary.ok ? T.success : T.warning}`,
            }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: summary.ok ? T.success : T.warning }}>
                {summary.text}
              </div>
              {(summary.problems || []).map((pr, n) => (
                <div key={n} style={{ fontSize: 12, color: T.textDim, marginTop: 4, lineHeight: 1.45 }}>{pr.text}</div>
              ))}
            </div>
          )}
          <CrudSection title="Addresses" sectionKey="addressHistory" favoritable {...crudTarget("addressHistory")} items={rows} {...crud("addressHistory")} onShare={openShare}
            emptyIcon={"\ud83c\udfe0"} emptyTitle="No addresses yet"
            emptySub="Add every place you have lived and every place you have worked, with dates. Applications ask for both, and they check where you lived for gaps over the last five years. Start with where you live now and work backwards."
            fields={[
              // kind is address_history.kind: "home" or "work". Blank reads as
              // home (utils/addressHistory.js addressKind), so it is not required.
              { key: "kind", label: "Type", type: "choice", options: ADDRESS_KIND_OPTIONS, defaultValue: "home" },
              { key: "placeName", label: "Place", placeholder: "e.g. hospital, clinic or practice name", show: f => isWorkAddress(f) },
              { key: "street", label: "Street Address", placeholder: "e.g. 1450 Cherry Creek Dr" },
              { key: "unit", label: "Apt / Unit" },
              { key: "city", label: "City" },
              { key: "state", label: "State", type: "select", options: STATES },
              { key: "postalCode", label: "ZIP" },
              { key: "country", label: "Country", placeholder: "USA" },
              { key: "startDate", label: "From", type: "date" },
              { key: "endDate", label: "To", type: "date" },
              // address_history.is_current (boolean), so the key is isCurrent:
              // every key on a record is sent as a column, and a column the
              // table does not have would refuse the whole row.
              { key: "isCurrent", label: "Current", type: "checkbox", checkboxLabel: f => isWorkAddress(f) ? "Current: I still work here" : "Current: I still live here" },
              { key: "notes", label: "Notes", type: "textarea" },
            ]} />
        </>
      );
    }
    if (sub === "peerReferences") {
      if (!isPro) return <div style={{ position: "relative", minHeight: 320 }}><ProGate T={T} onUpgrade={() => { setSubPage(null); setShowPricing(true); }} featureName="Peer References" /></div>;
      // Import from Contacts lives inside the Add form (CrudSection
      // contactImport): it prefills the form and the required Relationship is
      // then chosen. A banner here used to add the contact directly with no
      // relationship; peer_references.relationship is NOT NULL, so that
      // reference was refused whole and lived on one device.
      return (<>
        <CrudSection title="Peer References" sectionKey="peerReferences" favoritable {...crudTarget("peerReferences")} items={data.peerReferences || []} {...crud("peerReferences")} onShare={openShare} onShareMany={shareManyReferences} addHeader={<ExistingReferences items={data.peerReferences || []} />} emptyIcon={"\ud83d\udc65"} emptyTitle="No references" emptySub="Store peer references needed for credentialing applications." contactImport fields={[{ key: "name", label: "Full Name", placeholder: "e.g. Jane Smith, MD" }, { key: "degree", label: "Degree/Credential", placeholder: "MD, DO, etc." }, { key: "specialty", label: "Specialty" }, { key: "institution", label: "Institution/Hospital" }, { key: "relationship", label: "Relationship", type: "select", options: REFERENCE_RELATIONSHIPS, required: true }, { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: "knownSince", label: "Known Since (month & year)", type: "month" }, { key: "notes", label: "Notes", type: "textarea" }]} renderExtra={item => <PeerNotify peer={item} />} />
      </>);
    }
    if (sub === "malpracticeHistory") {
      if (!isPro) return <div style={{ position: "relative", minHeight: 320 }}><ProGate T={T} onUpgrade={() => { setSubPage(null); setShowPricing(true); }} featureName="Malpractice History" /></div>;
      return <CrudSection title="Malpractice History" sectionKey="malpracticeHistory" favoritable {...crudTarget("malpracticeHistory")} items={data.malpracticeHistory || []} {...crud("malpracticeHistory")} onShare={openShare} emptyIcon={"\ud83d\udccb"} emptyTitle="No malpractice claims" emptySub="Track malpractice claims for consistent disclosure across applications." fields={[{ key: "dateOfIncident", label: "Date of Incident", type: "date" }, { key: "dateFiled", label: "Date Filed", type: "date" }, { key: "state", label: "State", type: "select", options: STATES }, { key: "outcome", label: "Outcome", type: "select", options: MALPRACTICE_OUTCOMES }, { key: "settlementAmount", label: "Settlement Amount" }, { key: "description", label: "Description", type: "textarea" }, { key: "facility", label: "Facility" }, { key: "insuranceCarrier", label: "Insurance Carrier" }, { key: "dateResolved", label: "Date Resolved", type: "date" }, { key: "notes", label: "Notes", type: "textarea" }]} />;
    }

  };

  // The grouped section menu: tap-through page on phone (exactly as before),
  // a persistent 240px rail beside the selected section at desk width.
  // Selecting a section is one click; Licenses is the default selection when
  // the tab itself is the destination. Pro-gated sections keep their lock in
  // the rail and their ProGate overlay in the pane.
  //
  // A selected section sits at the same place in the tree at both widths
  // (wrapper div > second child), so crossing 1024px (an iPad turned, a
  // window narrowed, the browser zoomed) changes the wrapper's style and the
  // rail only. Returning the bare section on phone made a crossing unmount
  // and remount it: an open Add form closed, the NPI panel and a category
  // Rename lost what the member had typed (QA CRED-024, CRED-014).
  const renderCredentials = () => {
    const section = renderCredSection(subPage);
    const deskSub = subPage || "licenses";
    const activeRailId = /^(findCme|cmeProgress):/.test(deskSub) ? deskSub.split(":")[0] : deskSub;
    // Keep the active section under the same parent when the viewport changes.
    // Moving it between desktop and phone trees discards open editors and drafts.
    return (
      <div style={isDesktop ? { display: "flex", gap: 24, alignItems: "flex-start" } : undefined}>
          {isDesktop && <nav style={{ ...deskRailStyle(240), display: "flex", flexDirection: "column", gap: 14 }}>
            <button onClick={() => openSetup(null)} style={{
              display: "flex", alignItems: "center", gap: 8, width: "100%",
              padding: "8px 10px", borderRadius: 10, cursor: "pointer",
              border: `1px solid ${setupTier1Done ? T.border : T.accent}`,
              backgroundColor: setupTier1Done ? "transparent" : T.accentDim,
              color: setupTier1Done ? T.textMuted : T.accent,
              fontSize: 13.5, fontWeight: 700, textAlign: "left", fontFamily: "inherit",
            }}>
              <span style={{ fontSize: 16, width: 22, textAlign: "center", flexShrink: 0 }}>{"\u2705"}</span>
              <span style={{ flex: 1, minWidth: 0 }}>Setup</span>
              <span style={{ fontSize: 11.5, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{setupCounts.done} of {setupCounts.total}</span>
            </button>
            {credGroups.map(group => (
              <div key={group.title}>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 4, paddingLeft: 10 }}>{group.title}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  {group.items.map(p => {
                    // Acknowledging an alert only snoozes the Home nag — the category
                    // badge should keep flagging it until the underlying date changes.
                    const hasUrgent = [...expired, ...soon, ...snoozed].filter(i => (i._rail || i._sec) === p.id).length;
                    const locked = p.pro && !isPro;
                    const selected = activeRailId === p.id;
                    return (
                      <button key={p.id} onClick={() => setSubPage(p.id)} style={{
                        display: "flex", alignItems: "center", gap: 8, width: "100%",
                        padding: "8px 10px", borderRadius: 10, border: "none", cursor: "pointer",
                        backgroundColor: selected ? T.accentDim : "transparent",
                        color: selected ? T.accent : T.textMuted,
                        fontSize: 13.5, fontWeight: selected ? 700 : 500, textAlign: "left",
                        fontFamily: "inherit", opacity: locked ? 0.75 : 1,
                      }}>
                        <span style={{ fontSize: 16, width: 22, textAlign: "center", flexShrink: 0 }}>{locked ? "\ud83d\udd12" : p.icon}</span>
                        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.label}</span>
                        {locked && <span style={{ fontSize: 10, fontWeight: 800, color: T.accent, textTransform: "uppercase", letterSpacing: 0.5, flexShrink: 0 }}>Pro</span>}
                        {!locked && hasUrgent > 0 && <span style={{ backgroundColor: T.danger, color: "#fff", fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 9, flexShrink: 0 }}>{hasUrgent}</span>}
                        {!locked && hasUrgent === 0 && p.count !== undefined && p.count > 0 && <span style={{ fontSize: 11.5, color: selected ? T.accent : T.textDim, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{p.count}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>}
          <div style={isDesktop ? { flex: 1, minWidth: 0 } : undefined}>
          {section || (isDesktop ? renderCredSection(deskSub) : <div>
        <h2 style={{ margin: "0 0 16px", fontSize: 20, fontWeight: 700, color: T.text }}>Credentials</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <button onClick={() => openSetup(null)} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: setupTier1Done ? T.card : T.accentDim,
            border: `1px solid ${setupTier1Done ? T.border : T.accent}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer",
            textAlign: "left", width: "100%", boxShadow: setupTier1Done ? T.shadow1 : "none",
          }}>
            <span style={{ fontSize: 22, width: 32, textAlign: "center" }}>{"\u2705"}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: setupTier1Done ? T.text : T.accent }}>Setup</div>
              <div style={{ fontSize: 13, color: T.textDim }}>Get everything on file</div>
            </div>
            <span style={{ fontSize: 13, fontWeight: 700, color: T.textMuted, fontVariantNumeric: "tabular-nums" }}>{setupCounts.done} of {setupCounts.total}</span>
            <span style={{ color: T.textDim, fontSize: 18 }}>{"\u203a"}</span>
          </button>
          {credGroups.map(group => {
            const sorted = [...group.items].sort((a, b) => (b.pin || (b.count || 0) > 0 ? 1 : 0) - (a.pin || (a.count || 0) > 0 ? 1 : 0));
            return (
              <div key={group.title}>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6, paddingLeft: 2 }}>{group.title}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {sorted.map(p => {
                    // Same as the desktop rail: acknowledging snoozes the Home nag,
                    // not the category badge — an acked item is still outstanding.
                    const hasUrgent = [...expired, ...soon, ...snoozed].filter(i => (i._rail || i._sec) === p.id).length;
                    const locked = p.pro && !isPro;
                    return (
                      <button key={p.id} onClick={() => setSubPage(p.id)} className="cmd-card-hover" style={{
                        display: "flex", alignItems: "center", gap: 12,
                        backgroundColor: p.accent ? T.accentDim : T.card,
                        border: `1px solid ${p.accent ? T.accent : T.border}`,
                        borderRadius: 12, padding: "14px 16px", cursor: "pointer",
                        textAlign: "left", width: "100%", boxShadow: p.accent ? "none" : T.shadow1,
                        opacity: locked ? 0.75 : 1,
                      }}>
                        <span style={{ fontSize: 22, width: 32, textAlign: "center" }}>{locked ? "🔒" : p.icon}</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 15, fontWeight: 600, color: p.accent ? T.accent : T.text }}>{p.label}</div>
                          {locked
                            ? <div style={{ fontSize: 12, color: "#10b981", fontWeight: 600 }}>Pro feature. Upgrade to unlock</div>
                            : p.count !== undefined
                              ? <div style={{ fontSize: 13, color: T.textDim }}>{p.count} item{p.count !== 1 ? "s" : ""}</div>
                              : (p.note || p.accent) && <div style={{ fontSize: 13, color: p.note ? T.textDim : T.textMuted }}>{p.note || "Browse accredited CME providers"}</div>
                          }
                        </div>
                        {!locked && hasUrgent > 0 && <span style={{ backgroundColor: T.danger, color: "#fff", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 10 }}>{hasUrgent}</span>}
                        <span style={{ color: p.accent ? T.accent : T.textDim, fontSize: 18 }}>{"\u203a"}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
          </div>)}
          </div>
      </div>
    );
  };

  /* ─── MORE PAGE ──────────────────────────────────────────── */
  const renderMore = () => {
    if (subPage === "setup") return (
      <SetupPage
        initialTask={setupTask}
        onOpenCredentials={() => { setTab("credentials"); setSubPage(null); }}
        onOpenDocuments={() => { setTab("documents"); setSubPage(null); }}
        onAddLicenseByHand={() => openAddIn("licenses", "licenses")}
        onOpenSection={openAddIn}
        onUpgrade={() => { setSubPage(null); setShowPricing(true); }}
        onOpenRecord={(sec, id, taskId) => {
          setAutoEditTarget({ sec, id, focus: "expirationDate", mode: "edit", returnTo: { tab: "more", subPage: "setup", taskId } });
          setTab("credentials"); setSubPage(sec);
        }}
      />
    );
    if (subPage === "settings") return <SettingsSection onUpgrade={() => setShowPricing(true)} />;
    if (subPage === "cv") return <CVGenerator />;
    // "finance:<view>" opens a view of Finance (the Deductions ledger from a
    // filed receipt or Home search); keyed so a second link resets the tab.
    if (subPage === "finance" || subPage?.startsWith("finance:")) return <FinanceSection key={subPage} initialTab={subPage.split(":")[1]} />;
    if (subPage === "export") return <DataExport />;
    if (subPage === "cptLookup") return <CPTLookup />;
    if (subPage === "requests") return <RequestsInbox onAskVera={askVera} initialOpenId={requestsOpenId} onOpened={onRequestOpened} />;
    if (subPage === "assistant") return offlineMode
      ? <OfflineUnavailable T={T} feature="Vera" detail="Vera answers through the cloud AI service." onBack={() => setSubPage(null)} />
      : <AssistantSection onFileTicket={() => setShowSupport(true)} initialQuestion={veraSeed} onSeedConsumed={() => setVeraSeed(null)} requestContext={veraRequest} onClearRequest={() => setVeraRequest(null)} visitId={veraVisit.id} visitKind={veraVisit.kind} />;
    if (subPage === "faq") return <FAQSection />;
    if (subPage === "privacy") return <LegalSection page="privacy" />;
    if (subPage === "terms") return <LegalSection page="terms" />;
    if (subPage === "data-rights") return <LegalSection page="data-rights" />;
    if (subPage === "cancellation") return <CancellationPage />;
    if (subPage === "adminAccess") return <AdministratorAccessPage />;
    if (subPage === "admin" && !adminPreview) return offlineMode
      ? <OfflineUnavailable T={T} feature="Admin" detail="The admin dashboard reads and writes live server data." onBack={() => setSubPage(null)} />
      : <AdminDashboard />;

    return (
      <div>
        <h2 style={{ margin: "0 0 16px", fontSize: 20, fontWeight: 700, color: T.text }}>More</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>

          {/* Assistant */}
          <button onClick={() => { setVeraRequest(null); setSubPage("assistant"); }} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `2px solid ${T.accent}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 22 }}>{"\u2728"}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: T.text }}>Vera</div>
              <div style={{ fontSize: 12, color: T.textMuted }}>Questions, documents, packets, help and feedback</div>
            </div>
          </button>

          {/* Admin (app_admins membership, resolved server-side). Hidden while
              previewing a member's view: members do not have it. */}
          {isAdmin && !adminPreview && (
            <button onClick={() => setSubPage("admin")} className="cmd-card-hover" style={{
              display: "flex", alignItems: "center", gap: 12,
              backgroundColor: T.card, border: `2px solid ${T.accent}`,
              borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
              boxShadow: T.shadow1,
            }}>
              <span style={{ fontSize: 20 }}>{"\ud83d\udd11"}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: T.accent }}>Admin</div>
                <div style={{ fontSize: 13, color: T.textDim }}>Tickets, feedback, signups</div>
              </div>
              <span style={{ color: T.accent }}>{"\u203a"}</span>
            </button>
          )}

          {/* Settings */}
          <button onClick={() => setSubPage("settings")} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `1px solid ${T.border}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 20 }}>{"\u2699\ufe0f"}</span>
            <span style={{ fontSize: 15, fontWeight: 600, color: T.text, flex: 1 }}>Profile &amp; settings</span>
            <span style={{ color: T.textDim }}>{"\u203a"}</span>
          </button>

          {/* Setup */}
          <button onClick={() => openSetup(null)} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `1px solid ${setupTier1Done ? T.border : T.accent}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 20 }}>{"\u2705"}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>Setup</div>
              <div style={{ fontSize: 13, color: T.textDim }}>Get everything on file</div>
            </div>
            <span style={{ fontSize: 13, fontWeight: 700, color: T.textMuted, fontVariantNumeric: "tabular-nums" }}>{setupCounts.done} of {setupCounts.total}</span>
            <span style={{ color: T.textDim }}>{"\u203a"}</span>
          </button>

          {/* Requests: document requests forwarded to docs@ */}
          <button onClick={() => setSubPage("requests")} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `1px solid ${requestsBadge ? T.accent : T.border}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 20 }}>{"\ud83d\udce8"}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>Requests</div>
            </div>
            {requestsBadge > 0 && (
              <span style={{ minWidth: 22, padding: "2px 8px", borderRadius: 11, backgroundColor: T.accent, color: "#fff", fontSize: 12, fontWeight: 800, textAlign: "center" }}>{requestsBadge}</span>
            )}
            <span style={{ color: T.textDim }}>{"\u203a"}</span>
          </button>

          {/* Generate CV */}
          <button onClick={() => setSubPage("cv")} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.accentDim, border: `1px solid ${T.accent}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
          }}>
            <span style={{ fontSize: 20 }}>{"\ud83d\udcc4"}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: T.accent }}>Generate CV</div>
              <div style={{ fontSize: 13, color: T.textMuted }}>Auto-generate your curriculum vitae</div>
            </div>
            <span style={{ color: T.accent }}>{"\u203a"}</span>
          </button>

          {/* CPT Lookup */}
          <button onClick={() => setSubPage("cptLookup")} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `1px solid ${T.border}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 20 }}>{"\ud83d\udd0d"}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>CPT Lookup</div>
              <div style={{ fontSize: 13, color: T.textDim }}>Search and reference CPT codes</div>
            </div>
            <span style={{ color: T.textDim }}>{"\u203a"}</span>
          </button>

          {/* Finance — 1099 deductions and expense ledger */}
          <button onClick={() => setSubPage("finance")} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `1px solid ${T.border}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 20 }}>{"\ud83d\udcb0"}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>Finance</div>
              <div style={{ fontSize: 13, color: T.textMuted }}>1099 deductions and expense ledger</div>
            </div>
            <span style={{ color: T.textDim }}>{"\u203a"}</span>
          </button>

          {/* Data & Backup */}
          <button onClick={() => setSubPage("export")} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `1px solid ${T.border}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 20 }}>{"\ud83d\udcbe"}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>Data & Backup</div>
              <div style={{ fontSize: 13, color: T.textDim }}>Export, import, or print your data</div>
            </div>
            <span style={{ color: T.textDim }}>{"\u203a"}</span>
          </button>

          {/* Support: file a ticket, read replies */}
          <button onClick={() => { setSupportTab("tickets"); setSupportTicketId(null); setShowSupport(true); }} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `1px solid ${T.border}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 20 }}>{"\ud83d\udcac"}</span>
            {/* "Get help": the name the welcome email, the refund wording and
                the FAQ send members to. */}
            <span style={{ fontSize: 15, fontWeight: 600, color: T.text, flex: 1 }}>Get help</span>
            <span style={{ fontSize: 12, color: T.textMuted }}>support tickets & replies</span>
            <span style={{ color: T.textDim }}>{"\u203a"}</span>
          </button>

          {/* FAQ */}
          <button onClick={() => setSubPage("faq")} className="cmd-card-hover" style={{
            display: "flex", alignItems: "center", gap: 12,
            backgroundColor: T.card, border: `1px solid ${T.border}`,
            borderRadius: 12, padding: "14px 16px", cursor: "pointer", textAlign: "left", width: "100%",
            boxShadow: T.shadow1,
          }}>
            <span style={{ fontSize: 20 }}>{"\u2753"}</span>
            <span style={{ fontSize: 15, fontWeight: 600, color: T.text, flex: 1 }}>Help & FAQ</span>
            <span style={{ color: T.textDim }}>{"\u203a"}</span>
          </button>

          {/* Legal */}
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setSubPage("privacy")} className="cmd-card-hover" style={{
              flex: 1, display: "flex", alignItems: "center", gap: 8,
              backgroundColor: T.card, border: `1px solid ${T.border}`,
              borderRadius: 12, padding: "12px 14px", cursor: "pointer", textAlign: "left",
              boxShadow: T.shadow1,
            }}>
              <span style={{ fontSize: 16 }}>{"\ud83d\udee1\ufe0f"}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: T.textMuted }}>Privacy</span>
            </button>
            <button onClick={() => setSubPage("terms")} className="cmd-card-hover" style={{
              flex: 1, display: "flex", alignItems: "center", gap: 8,
              backgroundColor: T.card, border: `1px solid ${T.border}`,
              borderRadius: 12, padding: "12px 14px", cursor: "pointer", textAlign: "left",
              boxShadow: T.shadow1,
            }}>
              <span style={{ fontSize: 16 }}>{"\ud83d\udcc3"}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: T.textMuted }}>Terms</span>
            </button>
            <button onClick={() => setSubPage("data-rights")} className="cmd-card-hover" style={{
              flex: 1, display: "flex", alignItems: "center", gap: 8,
              backgroundColor: T.card, border: `1px solid ${T.border}`,
              borderRadius: 12, padding: "12px 14px", cursor: "pointer", textAlign: "left",
              boxShadow: T.shadow1,
            }}>
              <span style={{ fontSize: 16 }}>{"\ud83d\uddd1\ufe0f"}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: T.textMuted }}>Data Rights</span>
            </button>
          </div>

          {/* Version */}
          <div style={{
            backgroundColor: T.card, border: `1px solid ${T.border}`, borderRadius: 12,
            padding: "12px 16px", boxShadow: T.shadow1,
          }}>
            <div style={{ fontSize: 13, color: T.textDim }}>
              CredentialDOMD v2.3 &middot; {user ? `Signed in as ${user.email}` : "Data saved locally"}
            </div>
          </div>

          {/* Cancel Subscription (only when authenticated + on a recurring plan).
              Founding Lifetime paid once and renews nothing, so there is
              nothing for that account to cancel. */}
          {user && isPro && hasSubscription && !isLifetime && (
            <button onClick={() => setSubPage("cancellation")} className="cmd-card-hover" style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
              backgroundColor: T.card, border: `1px solid ${T.border}`,
              borderRadius: 12, padding: "14px 16px", cursor: "pointer", width: "100%",
              boxShadow: T.shadow1,
            }}>
              <span style={{ fontSize: 15, fontWeight: 600, color: T.textDim }}>Cancel Subscription</span>
            </button>
          )}

          {/* Sign Out (only when authenticated) */}
          {user && (
            <button onClick={() => signOut()} className="cmd-card-hover" style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
              backgroundColor: T.dangerDim, border: `1px solid ${T.danger}30`,
              borderRadius: 12, padding: "14px 16px", cursor: "pointer", width: "100%",
            }}>
              <span style={{ fontSize: 15, fontWeight: 600, color: T.danger }}>Sign Out</span>
            </button>
          )}

          {/* Availability arrives asynchronously. Append this card so it cannot
              move an existing menu control beneath a pointer or finger. */}
          <AdministratorAccessEntry variant="more" onOpen={() => setSubPage("adminAccess")} />
        </div>
      </div>
    );
  };

  /* ─── RENDER ─────────────────────────────────────────────── */
  const renderContent = () => {
    // Only the server's own answer swaps in the archive. An old snapshot or a
    // failed check keeps this screen; the write guard refuses changes meanwhile.
    if (limitedLaunch.enabled && credentialReadOnly && ["credentials", "documents"].includes(tab)) return <ReadOnlyRecords scope="credential" />;
    if (tab === "home") return renderHome();
    if (tab === "documents") return <DocumentsSection />;
    if (tab === "share") return renderShare();
    if (tab === "credentials") return renderCredentials();
    if (tab === "locum") return <LocumDashboard initialSub={locumSeed?.sub || subPage || undefined} focusId={locumSeed?.id} openContract={locumSeed?.contractId || null} onFocusConsumed={() => setLocumSeed(null)} />;
    if (tab === "more") return renderMore();
  };

  // Rail-reachable Credentials sections need no Back at desk width: the rail
  // itself is the way around. Phone behavior is exactly as before.
  const railIds = new Set(credGroups.flatMap(g => g.items.map(p => p.id)));
  const railReachable = !!subPage && (railIds.has(subPage) || /^(findCme|cmeProgress):/.test(subPage));
  const showBack = (tab === "credentials" && subPage && !(isDesktop && railReachable)) || (tab === "more" && subPage);

  // Bottom-nav slot 4 is always Practice. It used to fall back to a "Team"
  // tab for any other plan, whose screen read and wrote a team_members table
  // that no migration ever created; group management is not offered (see
  // publicLaunch.mjs teamAvailability). Practice shows the planned offer to
  // an account without the Practice package and never starts checkout.
  const slot4 = { id: "locum", label: "Practice", icon: <span style={{ fontSize: 18 }}>🏥</span> };

  const tabItems = [
    { id: "home", label: "Home", icon: <HomeIcon /> },
    { id: "credentials", label: "Credentials", icon: <CredsIcon /> },
    { id: "add", label: "Add", icon: <PlusIcon />, isCenter: true },
    slot4,
    { id: "more", label: "More", icon: <MoreIcon /> },
  ];

  const pageTitle = tab === "home" ? "Dashboard" : tab === "documents" ? "Documents" : tab === "share" ? "Share" : tab === "credentials" ? "Credentials" : tab === "locum" ? "Practice" : "More";

  const FONT_ZOOM = { S: 0.88, M: 1, L: 1.1, XL: 1.2, XXL: 1.35 };
  const fontZoom = FONT_ZOOM[data.settings.fontSize] || 1;
  // The top bar's height and the window's, published to the zoomed content
  // for what sticks in it (DeskTable headers, the Credentials and Setup
  // rails). A length inside a zoomed subtree scales with the zoom, so both
  // are divided by it: 56px of bar is 56 / 1.2 = 46.67 zoomed px at XL
  // (src/components/shared/deskSticky.js).
  const stickyVars = deskStickyVars(fontZoom);

  // Desktop sidebar mirrors the five bottom-bar destinations; the center
  // "Add" FAB becomes the Documents entry it already navigates to. Active
  // state follows the same tab state the bottom bar uses (Share highlights
  // Documents there too).
  const sideItems = [
    { key: "home", label: "Home", icon: <HomeIcon /> },
    { key: "credentials", label: "Credentials", icon: <CredsIcon /> },
    { key: "documents", label: "Documents", icon: <DocsIcon /> },
    { key: slot4.id, label: slot4.label, icon: slot4.icon },
    { key: "more", label: "More", icon: <MoreIcon /> },
  ];

  // Reading pages take the narrower 840px measure at desk width; working
  // screens take the full 1140px. Phone ignores both.
  const READING_PAGES = new Set(["setup", "settings", "faq", "assistant", "cv", "cancellation", "privacy", "terms", "data-rights"]);
  const isReadingPage = tab === "more" && READING_PAGES.has(subPage);

  // The top bar and content render identically at both widths; at desk they
  // sit inside the sidebar-offset content area, on phone directly in the
  // 480px column exactly as before (the fragment adds no DOM node).
  const shellBody = (
    <>
      {/* ─── TOP BAR (56px) ────────────────────────────── */}
      <div style={{
        position: "sticky", top: 0, zIndex: 50,
        backgroundColor: T.card, borderBottom: `1px solid ${T.border}`,
        boxShadow: T.shadow1,
        paddingTop: "env(safe-area-inset-top, 0px)",
      }}>
        <div style={{
          height: DESK_TOP_BAR_H, display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "0 16px",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {showBack ? (
              // Back is the way out of every subpage: 44 px tall in the 56 px
              // bar, not the 20 px line of its text (HOME-004).
              <button onClick={() => setSubPage(null)} style={{
                display: "flex", alignItems: "center", gap: 4, background: "none",
                border: "none", color: T.accent, fontSize: 15, fontWeight: 600,
                cursor: "pointer", padding: "0 12px 0 0", minHeight: 44,
              }}><BackIcon /> Back</button>
            ) : (
              <>
                <div role="button" tabIndex={0} aria-label="Profile and settings"
                  onClick={() => { setTab("more"); setSubPage("settings"); }}
                  onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setTab("more"); setSubPage("settings"); } }}
                  style={{
                  width: 36, height: 36, borderRadius: 18, overflow: "hidden",
                  background: "linear-gradient(135deg, #0D9488, #1A73E8)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer",
                  boxShadow: "0 2px 6px rgba(13,148,136,0.3)",
                }}>
                  {data.settings.profilePhoto
                    ? <img src={data.settings.profilePhoto} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 25%" }} />
                    : avatarInitials(data.settings.name)}
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ fontSize: 17, fontWeight: 700, color: T.text, lineHeight: 1.2 }}>{pageTitle}</div>
                  </div>
                  {tab === "home" && data.settings.name && (
                    <div style={{ fontSize: 12, color: T.textMuted }}>{data.settings.name}{data.settings.degreeType ? `, ${data.settings.degreeType}` : ""}</div>
                  )}
                </div>
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button onClick={() => setNotifCenterOpen(true)} aria-label={alertCount > 0 ? `Notifications, ${alertCount} ${alertCount === 1 ? "alert" : "alerts"}` : "Notifications"} style={{
              width: 36, height: 36, borderRadius: 10,
              backgroundColor: T.input, border: `1px solid ${T.border}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer", color: T.textMuted, position: "relative",
            }}>
              <BellIcon />
              {alertCount > 0 && (
                <div style={{
                  position: "absolute", top: -3, right: -3,
                  width: 18, height: 18, borderRadius: 9,
                  backgroundColor: T.danger, color: "#fff",
                  fontSize: 10, fontWeight: 800,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  border: `2px solid ${T.card}`,
                }}>
                  {alertCount > 9 ? "9+" : alertCount}
                </div>
              )}
            </button>
            <button onClick={toggleTheme} aria-label="Dark theme" aria-pressed={isDark} style={{
              width: 36, height: 36, borderRadius: 10,
              backgroundColor: T.input, border: `1px solid ${T.border}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer", color: T.textMuted,
            }}>
              {isDark ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
        </div>
      </div>

      {/* ─── CONTENT ───────────────────────────────────── */}
      <div style={isDesktop ? { zoom: fontZoom, ...stickyVars } : { paddingBottom: "calc(80px + env(safe-area-inset-bottom, 0px))", zoom: fontZoom }}>
        {tab === "home" && <NotificationBanner onOpenCenter={() => setNotifCenterOpen(true)} onGoSettings={() => { setTab("more"); setSubPage("settings"); }} />}
        {tab === "home" && <AdminMessageCard />}
        <div className={isDesktop ? `cmd-content-inner${isReadingPage ? " cmd-content-inner--reading" : ""}` : undefined} style={isDesktop ? undefined : { padding: "16px 16px 0" }}>
          {/* Routine membership details belong in the profile. A check that
              keeps failing (not one slow resume) gets a small reconnecting
              note; a first answer still pending on a device that remembers
              none says "Checking membership"; a build that cannot read the
              answer asks for a reload. */}
          {/* Back from Stripe: the purchase is being confirmed, or nothing was charged. */}
          {/* Back from pay first sign-up with no licence yet: one way
              forward. With a profession on file it opens Add License; without
              one, Home's only card asks "Which license do you hold?" first. */}
          <BillingReturnNotice onReviewOffers={() => { setTab("more"); setSubPage("settings"); }}
            onAddFirstLicense={(data.licenses || []).length === 0
              ? () => { if (data.settings?.degreeType) openAddIn("licenses"); else { setTab("home"); setSubPage(null); } }
              : null} />
          {/* The app opens here: an invoice that went to the share sheet and
              was never answered (iOS dropped the app in Mail) is said here. */}
          {tab === "home" && <UnansweredInvoices onOpen={openUnansweredInvoice} />}
          {tab === "home" && <BilledTwiceInvoices onOpen={openInvoicesTab} />}
          {/* A save the cloud refused, named by record, on every tab. */}
          <SyncIssuesNotice />
          {/* No answer from the identity check yet: this device's copy, read-only. */}
          <IdentityWaitingNotice />
          {(limitedLaunch.reconnecting || limitedLaunch.checking || limitedLaunch.outdated) && <LaunchAccessNotice />}
          {renderContent()}
          {previewClearance > 0 && <div aria-hidden="true" data-admin-preview-clearance="" style={{ height: previewClearance }} />}
        </div>
      </div>
    </>
  );

  return (
    <div data-phone-shell={isDesktop ? undefined : ""} style={isDesktop ? {
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      backgroundColor: T.bg, minHeight: "100vh", position: "relative",
    } : {
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      // Fixed to the viewport's top and bottom. In the home-screen app the
      // viewport is the whole screen because of the height floor on html
      // (styles/base.css, utils/phoneViewport.js); 100dvh there is the short
      // height, and anything taller than the viewport is clipped.
      backgroundColor: T.bg, maxWidth: 480, margin: "0 auto",
      position: "fixed", top: 0, bottom: 0, left: 0, right: 0,
      // Phone content scrolls in its own div below, not the document. Keeping
      // html/body from ever scrolling removes the rubber-band/momentum-scroll
      // bounce that drags a `position: fixed` bottom bar along with it on iOS
      // Safari — the two earlier fixes here (GPU-layer transform, then
      // overscroll-behavior-y) only reduced that drift; this removes the
      // document-level scroll that causes it.
      overflow: "hidden",
    }}>
      <ShareModal open={!!shareItem} onClose={closeShare} item={shareItem} section={shareSection} linkedDocs={linkedDocs} onLogShare={logShare} onUnlogShare={unlogShare} />
      {/* Billing is cloud-only; in offline mode the context's checkout/manage
          already no-op with a message, and the modal itself stays closed. */}
      <PricingModal open={showPricing && !offlineMode} onClose={() => setShowPricing(false)} />
      <SupportModal open={showSupport} onClose={() => { setShowSupport(false); setSupportTab("new"); setSupportTicketId(null); if (supportDeepLink(deepLink)) settleDeepLink(); }} initialTab={supportTab} initialTicketId={supportTicketId} contextPage={`${tab}${subPage ? "/" + subPage : ""}`} />
      <NotificationCenter open={notifCenterOpen} onClose={() => setNotifCenterOpen(false)} />

      {/* ─── SIDEBAR (desk width only) ─────────────────── */}
      {isDesktop && (
        <SideNav
          items={sideItems}
          active={tab === "share" ? "documents" : tab}
          onChange={(key) => { setTab(key); setSubPage(null); }}
        />
      )}

      {isDesktop
        ? <div className="cmd-content-area">{shellBody}</div>
        : <div ref={phoneContentRef} style={{ height: "100%", overflowY: "auto", WebkitOverflowScrolling: "touch" }}>{shellBody}</div>}

      {/* ─── BOTTOM TAB BAR (phone only) ───────────────── */}
      {!isDesktop && <div style={{
        // At the bottom of the shell, not of the viewport: iOS can leave the
        // viewport short in the home-screen app, and a `position: fixed`
        // bar then floats above a band (owner ticket 23920b06). The shell
        // does not scroll (its content div does), so this never moves.
        // translate3d keeps it on its own compositing layer.
        position: "absolute", bottom: 0, left: 0, right: 0,
        transform: "translate3d(0, 0, 0)",
        WebkitTransform: "translate3d(0, 0, 0)",
        willChange: "transform",
        width: "100%",
        backgroundColor: T.tabBar, borderTop: `1px solid ${T.tabBorder}`,
        display: "flex", justifyContent: "space-around", alignItems: "center",
        // Safe-area padding must ADD to the bar height (border-box would
        // otherwise carve it out of the 64px and squash the buttons on
        // iPhones in standalone/home-screen mode).
        height: "calc(64px + env(safe-area-inset-bottom, 0px))",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
        zIndex: 100, boxShadow: "0 -1px 8px rgba(0,0,0,0.04)", overflow: "hidden",
      }}>
        {tabItems.map(t => {
          if (t.isCenter) {
            return (
              <button key={t.id} aria-label="Add a document" onClick={() => { setTab("documents"); setSubPage(null); }} style={{
                width: 50, height: 50, borderRadius: 25, border: "none",
                background: "linear-gradient(135deg, #10b981, #059669)",
                color: "#fff",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer",
                boxShadow: "0 4px 14px rgba(16,185,129,0.45)",
                transition: "transform 0.15s, box-shadow 0.15s",
              }}
              onMouseDown={e => { e.currentTarget.style.transform = "scale(0.94)"; }}
              onMouseUp={e => { e.currentTarget.style.transform = "scale(1)"; }}
              >
                <PlusIcon />
              </button>
            );
          }
          const active = tab === t.id || (t.id === "documents" && tab === "share");
          return (
            <button key={t.id} aria-current={active ? "page" : undefined} onClick={() => { setTab(t.id); setSubPage(null); }} style={{
              display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
              padding: "6px 12px", background: "none", border: "none", cursor: "pointer",
              color: active ? T.tabActive : T.tabInactive, fontSize: 11,
              fontWeight: active ? 700 : 500, minWidth: 56, minHeight: TAP_MIN, position: "relative",
              transition: "color 0.2s",
            }}>
              <div style={{
                opacity: active ? 1 : 0.55,
                transform: active ? "scale(1.1)" : "scale(1)",
                transition: "opacity 0.2s, transform 0.2s",
              }}>{t.icon}</div>
              {t.label}
              {active && (
                <div style={{
                  position: "absolute", bottom: 0, left: "50%",
                  transform: "translateX(-50%)",
                  width: 4, height: 4, borderRadius: 2,
                  backgroundColor: T.tabActive,
                  animation: "fadeIn 0.2s ease-out both",
                }} />
              )}
            </button>
          );
        })}
      </div>}
    </div>
  );
}
