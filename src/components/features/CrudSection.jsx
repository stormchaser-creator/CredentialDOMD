import { useMemo, useState, useRef, useEffect, memo, useCallback } from "react";
import { writeClipboardText } from "../../utils/clipboard.js";
import { snapToOption, canonicalizeSelectValue } from "../../utils/snapOption";
import { useApp } from "../../context/AppContext";
import { billedCodes } from "../../utils/caseBilling.js";
import { useInputStyle } from "../shared/useInputStyle";
import Modal from "../shared/Modal";
import Field from "../shared/Field";
import { TAP_MIN, CARD_ACTION_GAP, cardActionSize, inlineLinkTap } from "../shared/actionButton.js";
import DeskTable from "../shared/DeskTable";
import { formRows } from "../../utils/formLayout";
import { useDeskAddShortcut } from "../../hooks/useDeskKeys";
import { pushModal, popModal } from "../../utils/deskKeys";
import EmptyState from "../shared/EmptyState";
import StatusDot from "../shared/StatusDot";
import FollowUpHistory from "../shared/FollowUpHistory";
import { membershipEnded } from "../../utils/alertItems.js";
import { PlusIcon, SendIcon, EditIcon, TrashIcon, UploadIcon, CameraIcon, CheckIcon, StarIcon } from "../shared/Icons";
import { generateId, getStatusColor, getStatusLabel, describeItem, isNonExpiring, shortFacility, formatDate, namesOnlyThePhysician, clearsPersonName, PERSON_NAME_SECTIONS, isTicked, deleteConfirmText, titleAfterType } from "../../utils/helpers";
import { reminderLeadDays } from "../../utils/reminderPreferences";
import { docMime } from "../../utils/inboxDocs";
import { FIELD_TYPES as COLUMN_TYPES } from "../../utils/sectionFields.js";
import { LIFECYCLE_SECTIONS, isAlertable, isInactive, lifecycleNote, withFormField, awaitsBoardDate, boardFormStart, APP_MARKER_FIELDS } from "../../utils/lifecycle";
import { analyzeDocument, analyzePDF, analyzeDocText } from "../../utils/documentScanner";
import { splitScanned } from "../../utils/docPrefill";
import { useAiAvailable, describeAiStatus } from "../../utils/aiClient";
import { isOfficeFile, extractOfficeText, UPLOAD_ACCEPT } from "../../utils/officeText";
import { isContactPickerSupported, pickContact, parseVCard, parseContactText, CONTACT_EMAIL } from "../../utils/contactImport";
import CPTCodePicker from "./CPTCodePicker";
import { isEncrypted, hasLockCode, getLockCode, switchLockCode, encryptSecret, decryptSecret, countOpens, setSecretUser, spreadSample } from "../../utils/secretBox";
import { SECTION as IDENTITY_SECTION, SECRET_FIELDS as IDENTITY_SECRET_FIELDS, isCiphertext } from "../../utils/protectedIdentity";
import { offlineCopyUnread } from "../../utils/storageScope";
import { checkStorageQuota } from "../../utils/storageQuota";
import { saveFormDraft, clearFormDraft, draftableValues, formDraftTab, pickFormDraft } from "../../utils/formDrafts.js";
import { spreadsheetGuard, withRefusals } from "../../utils/spreadsheetGuard";
import useDocumentBytes, { useDocumentFileStatus } from "../shared/useDocumentBytes";
import { fileWaitLine, fileWaitTag, statusWithoutStore } from "../../utils/documentBytes";

// Every billed code, spelled out — number, what it entails, units, value.
// Structured detail from the import wins; a hand-typed code string still
// resolves through the description catalogs.
// The Documents tab's per-file limit (DocumentsSection checkBeforeRead).
const MAX_FILE_SIZE = 10 * 1024 * 1024;
// APP_MARKER_FIELDS: the app's own settings on a record (a board record it
// made, the physician's answers to the state duty questions), not record data.
const HIDDEN_CUSTOM_KEYS = new Set(["cptDetail", "componentAudit", "sourceRow", "sourceDoc", "patient", ...APP_MARKER_FIELDS]);

// label/placeholder can vary by the record being edited (e.g. Certification
// asks a different question than a license does) — same function-of-form
// pattern already used for `required`.
function resolveFieldProp(f, key, form) {
  const v = f[key];
  return typeof v === "function" ? v(form) : v;
}

// A field may declare `show(form)` to appear only for some record types (the
// licenses form is shared by medical licenses, DEA registrations and
// certifications). Hidden fields are skipped by the form AND by required-field
// validation, so a hidden field can never block a save.
function isShown(f, form) {
  return typeof f.show === "function" ? !!f.show(form) : true;
}

// A field marked `more` (the first licence's optional extras,
// credentialForms.licenseFields) waits behind "More details" on an Add form
// until that is opened. One that already holds a value (a scan, a dictated
// draft, a restored draft) is always shown, so nothing filled in is hidden.
// An edit shows everything. Folded fields are never required.
const hasValue = (v) => v !== undefined && v !== null && v !== "" && v !== false;
function foldedFields(shown, form, { editing, moreOpen }) {
  if (editing || moreOpen) return [];
  return shown.filter(f => f.more === true && !hasValue(form[f.key]));
}

// A "choice" field is a select whose stored value differs from what it
// shows ({ value, label }), e.g. a status stored as "pending_confirmation"
// or a "Replaced by" picker that stores a record id. Options may depend on
// the record being edited.
function choiceOptions(f, form) {
  const opts = typeof f.options === "function" ? f.options(form) : f.options;
  return Array.isArray(opts) ? opts.filter(o => o && o.value != null) : [];
}

function CrudSection({ title, sectionKey, items, fields, onAdd, onEdit, onDelete, onShare, onShareMany, renderExtra, emptyIcon, emptyTitle, emptySub, autoOpen, onAutoOpenDone, autoEditId, onAutoEditDone, onAutoEditClosed, autoFocusField, autoViewId, onAutoViewDone, filterTabs, prefillItem, onPrefillDone, contactImport, deskColumns, deskDefaultSort, favoritable = false, draftKey = null, draftItems = null, addHeader = null }) {
  const { data, setData, addItem, theme: T , user, isDesktop, toggleFavorite, navigate, loadedFrom } = useApp();
  const iS = useInputStyle();
  // Whole numbers only where the database column is an integer.
  const wholeOnly = (f) => f.type === "number" && COLUMN_TYPES?.[sectionKey]?.[f.key] === "integer";
  // One star control, shared by the desktop row, the phone card and the detail
  // view. stopPropagation matters: the whole card is a click target, so without
  // it every star tap would also open the record. On a phone it takes the
  // card actions' 32 px floor (cardActionSize); the desk row keeps its own.
  const starButton = (item, { card = false } = {}) => {
    if (!favoritable) return null;
    const on = item?.favorite === true;
    return (
      <button
        type="button"
        aria-pressed={on}
        title={on ? "Remove from Favorites" : "Add to Favorites"}
        aria-label={on ? "Remove from Favorites" : "Add to Favorites"}
        onClick={(e) => { e.stopPropagation(); toggleFavorite(sectionKey, item.id); }}
        style={{
          padding: "6px 8px", borderRadius: 8, border: "none", cursor: "pointer", display: "flex",
          ...(card || !isDesktop ? cardActionSize : null),
          backgroundColor: on ? T.accentDim : "transparent",
          color: on ? T.accent : T.textDim,
        }}
      >
        <StarIcon filled={on} />
      </button>
    );
  };
  const [showForm, setShowForm] = useState(false);
  const [editItem, setEditItem] = useState(null);
  // This section's open form, kept across iOS discarding the app (formDrafts).
  // draftKey: one slot per screen where one collection has several (each
  // custom category is its own screen over customRecords; one slot for all of
  // them opened a Badges draft as an Add in Vaccines, link audit 2026-10-01).
  const draftSlot = `crud:${draftKey || sectionKey}`;
  // One slot per record (or Add) and per page: `${draftSlot}|${target}|${page}`.
  const draftSlotFor = useCallback((target) => `${draftSlot}|${target || "add"}|${formDraftTab()}`, [draftSlot]);
  const [form, setForm] = useState({});
  const [attachedDocs, setAttachedDocs] = useState([]);
  const [scanningDoc, setScanningDoc] = useState(false);
  // A save that encrypts a password is async (PBKDF2): the ref refuses a
  // second tap meanwhile, which used to add the record twice.
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  // The lock code on this device did not open the account's saved passwords:
  // the form asks for the right one before a new password is saved under it.
  const [lockWrong, setLockWrong] = useState(false);
  const [lockMsg, setLockMsg] = useState("");
  const [scanMsg, setScanMsg] = useState(null);
  const [scanIsError, setScanIsError] = useState(false);
  const [modalCameraOpen, setModalCameraOpen] = useState(false);
  const [contactMsg, setContactMsg] = useState(null);
  const [contactMsgError, setContactMsgError] = useState(false);
  // "More details" opened on an Add form that folds its optional fields (the first licence).
  const [moreOpen, setMoreOpen] = useState(false);
  const uploadRef = useRef(null);
  const modalCameraRef = useRef(null);
  const modalVideoRef = useRef(null);
  const modalCanvasRef = useRef(null);
  const modalStreamRef = useRef(null);
  // True while an edit form that a deep link opened is still on screen.
  const arrivedByLink = useRef(false);

  const openAdd = useCallback(() => { setLockWrong(false); setLockMsg(""); setForm({}); setEditItem(null); setAttachedDocs([]); setScanMsg(null); setScanIsError(false); setModalCameraOpen(false); setContactMsg(null); setMoreOpen(false); setShowForm(true); }, []);
  // A legacy app-made board record opens with "does not expire" unticked
  // (lifecycle.boardFormStart): that flag was the app's, never the physician's.
  const openEdit = useCallback((item) => { setLockWrong(false); setLockMsg(""); setForm({ ...boardFormStart(sectionKey, item) }); setEditItem(item); setAttachedDocs([]); setScanMsg(null); setScanIsError(false); setModalCameraOpen(false); setContactMsg(null); setShowForm(true); }, [sectionKey]);
  // Desk width: `n` opens the same Add form the header button opens.
  useDeskAddShortcut(openAdd);

  // Follow-ups are logged from the Home dashboard's "Action Required" cards,
  // but this is the item's own screen — wherever you land (view or edit),
  // that history needs to be visible or it reads as untracked.
  // The follow-up history block is shared with the sections that have their
  // own screens (Health Records, CME): src/components/shared/FollowUpHistory.
  const renderFollowUps = (item) => <FollowUpHistory item={item} />;

  // Auto-open add form when triggered from outside (e.g., home page "Add Your License" card)
  // Deep-link: open a specific record's edit form (e.g. from the Home
  // missing-expiration card).
  useEffect(() => {
    if (!autoEditId) return;
    const it = items.find(x => x.id === autoEditId);
    if (it) {
      arrivedByLink.current = true;
      openEdit(it);
      onAutoEditDone?.();
      // "Add the expiration date" cards land the user INSIDE a long form —
      // put the cursor on the exact field they came for.
      if (autoFocusField) {
        setTimeout(() => {
          const el = document.querySelector(`[data-fkey="${autoFocusField}"]`);
          try { el?.focus(); el?.scrollIntoView({ block: "center", behavior: "smooth" }); } catch { /* older browser */ }
        }, 400);
      }
    }
  }, [autoEditId, items, openEdit, onAutoEditDone, autoFocusField]);

  useEffect(() => {
    if (prefillItem) {
      // A dictated/AI-built draft: open the add form already filled — the
      // physician reviews and saves; nothing writes without their tap.
      openAdd();
      setForm(prefillItem);
      onPrefillDone?.();
    }
    if (autoOpen) {
      // Same flag the edit deep link sets: a form opened from somewhere else
      // owes the physician a trip back when it closes.
      arrivedByLink.current = true;
      openAdd();
      onAutoOpenDone?.();
    }
  }, [autoOpen, openAdd, onAutoOpenDone, prefillItem, onPrefillDone]);
  const closeForm = useCallback(() => {
    clearFormDraft(draftSlotFor(editItem?.id));
    clearFormDraft(draftSlot); // one kept by an earlier build, under the screen's slot alone
    setRequiredError(null);
    if (modalStreamRef.current) { modalStreamRef.current.getTracks().forEach(t => t.stop()); modalStreamRef.current = null; }
    setShowForm(false); setEditItem(null); setForm({}); setAttachedDocs([]); setScanMsg(null); setScanIsError(false); setModalCameraOpen(false); setContactMsg(null);
    // A deep link that opened this form is finished only now. onAutoEditDone
    // fires the moment the form OPENS (it has to, or the effect reopens it),
    // so anything that wants the physician taken back where they came from
    // has to hang off the close instead.
    if (arrivedByLink.current) { arrivedByLink.current = false; onAutoEditClosed?.(); }
  }, [onAutoEditClosed, draftSlot, draftSlotFor, editItem?.id]);

  // What is typed into the open Add or Edit form is kept for this account
  // (utils/formDrafts.js) as it is typed, and the form opens again with it
  // when this screen next mounts: iOS discarding the installed app while he
  // was in Mail to copy a number lost all of it (IOS-CRED-2, CRED-021).
  // Saved or cancelled, it goes (closeForm). Portal passwords never.
  //
  // Review of 9484782c:
  //  - An edit draft keeps the record the form opened from (`base`), and a
  //    restore lays over the record as it is now only the fields the draft
  //    changed from that base: the whole form put back every field the desk
  //    had changed since, and Save sent them. Save itself sends the record
  //    as it is now with the fields this form changed (handleSave).
  //  - One slot per record and per page (draftSlotFor): an Edit opened from
  //    a record's details no longer writes over another record's draft, and
  //    a second desktop tab never opens the first tab's open form, nor
  //    clears it (formDraftTabsAlive).
  //  - Opened by a link to one record's details (autoViewId), a screen
  //    restores nothing: the draft waits for the next plain visit.
  //  - A draft whose record is not among the records on screen is dropped
  //    only once the records were read for real (the cloud, or a device copy
  //    that could be read): a launch on empty fallback records deleted it.
  const secretKeys = useMemo(() => fields.filter(f => f.type === "secret" || f.type === "password").map(f => f.key), [fields]);
  useEffect(() => {
    if (!showForm) return;
    saveFormDraft(draftSlotFor(editItem?.id), {
      editId: editItem?.id || null,
      base: editItem ? draftableValues(editItem, { secretKeys }) : null,
      form: draftableValues(form, { secretKeys }),
    });
  }, [showForm, form, editItem, draftSlotFor, secretKeys]);
  const recordsRead = loadedFrom === "cloud" || (loadedFrom === "local" && !offlineCopyUnread(user?.id));
  // Only a screen opened plainly restores a draft (not by a link to add,
  // edit or view a record, nor with a prefilled form).
  const plainMount = useRef(null);
  if (plainMount.current === null) plainMount.current = !autoOpen && !autoEditId && !prefillItem && !autoViewId;
  const restoredDraft = useRef(false);
  const restoring = useRef(false);
  const showFormRef = useRef(showForm);
  showFormRef.current = showForm;
  const restoreDraft = useCallback(() => {
    if (restoredDraft.current || restoring.current) return;
    const open = (picked) => {
      // Something else opened meanwhile; or a draft for a record not on
      // screen yet, tried again once records come from a real read (below).
      if (!picked || picked.stopped || picked.waiting || restoredDraft.current || showFormRef.current) return;
      restoredDraft.current = true;
      if (!picked.restore) return;
      const { editing, changed } = picked.restore;
      if (editing) openEdit(editing); else openAdd();
      setForm(f => ({ ...f, ...changed }));
      setScanMsg("Restored what you were typing before the app closed. Save it, or Cancel to discard it.");
    };
    // An edit opens on its record from every record this screen edits
    // (draftItems: Case Logs shows one academic year of them), and a draft
    // whose record is out of view here stays for the screen that shows it.
    // It goes only when the record is gone from the account's collection.
    let picked;
    try {
      picked = pickFormDraft({
        base: draftSlot, slotFor: draftSlotFor, records: draftItems || items,
        held: Array.isArray(data?.[sectionKey]) ? data[sectionKey] : (draftItems || items),
        recordsRead, stillWanted: () => !restoredDraft.current && !showFormRef.current,
      });
    } catch { picked = { none: true }; }
    if (typeof picked?.then !== "function") { open(picked); return; }
    restoring.current = true;
    picked.then(open, () => open({ none: true })).finally(() => { restoring.current = false; });
  }, [draftSlot, draftSlotFor, items, draftItems, data, sectionKey, openAdd, openEdit, recordsRead]);

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      if (modalStreamRef.current) { modalStreamRef.current.getTracks().forEach(t => t.stop()); modalStreamRef.current = null; }
    };
  }, []);

  const openModalCamera = useCallback(async () => {
    if (/iPhone|iPad|Android/i.test(navigator.userAgent)) {
      modalCameraRef.current?.click();
      return;
    }
    setModalCameraOpen(true);
    try {
      if (modalStreamRef.current) {
        modalStreamRef.current.getTracks().forEach(t => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      modalStreamRef.current = stream;
      if (modalVideoRef.current) {
        modalVideoRef.current.srcObject = stream;
        modalVideoRef.current.play();
      }
    } catch {
      setScanMsg("Could not access camera. Check browser permissions.");
      setScanIsError(true);
      setModalCameraOpen(false);
    }
  }, []);

  const closeModalCamera = useCallback(() => {
    if (modalStreamRef.current) { modalStreamRef.current.getTracks().forEach(t => t.stop()); modalStreamRef.current = null; }
    setModalCameraOpen(false);
  }, []);

  // AI is on with the user's own key or the shared key (via ai-proxy).
  const aiOn = useAiAvailable(data.settings);
  const requireApiKey = useCallback(() => {
    if (aiOn) return true;
    setScanIsError(true);
    setScanMsg(`${describeAiStatus(data.settings)} Documents are read and auto-filled by AI.`);
    return false;
  }, [aiOn, data.settings]);

  const handleUpload = useCallback(async (files) => {
    const apiKey = data.settings.apiKey; // own key, or undefined for the shared key
    const deg = data.settings.degreeType;
    // The account's 2 GB line, counting files already staged on this form.
    const quota = checkStorageQuota(data.documents, [...attachedDocs, ...Array.from(files)]);
    if (!quota.ok) { setScanIsError(true); setScanMsg(quota.message); return; }

    // Every refusal in this pick, shown again after the loop so a later
    // file's "fields filled" cannot replace it.
    const refused = [];
    for (const file of Array.from(files)) {
      // The Documents tab's 10 MB line, before the file is read. The
      // documents bucket refuses anything over 15 MB, and a file it refuses
      // was queued whole and reported as this device's storage being full.
      if (file.size > MAX_FILE_SIZE) { refused.push(`"${file.name}" exceeds the 10 MB size limit.`); setScanIsError(true); setScanMsg(refused.join(" ")); continue; }
      // A spreadsheet with a patient-identifier column is never attached.
      const sheetRefusal = await spreadsheetGuard(file);
      if (sheetRefusal) { refused.push(`"${file.name}" was not attached. ${sheetRefusal}`); setScanIsError(true); setScanMsg(refused.join(" ")); continue; }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      setAttachedDocs(prev => [...prev, { name: file.name, type: file.type, size: file.size, data: dataUrl }]);

      // Run AI scan to auto-fill form fields
      if (aiOn && (file.type.startsWith("image/") || file.type === "application/pdf" || isOfficeFile(file))) {
        setScanningDoc(true);
        setScanMsg(null);
        try {
          const result = isOfficeFile(file)
            ? await analyzeDocText(await extractOfficeText({ name: file.name, type: file.type, file }), deg, apiKey)
            : file.type === "application/pdf"
              ? await analyzePDF(dataUrl, deg, apiKey)
              : await analyzeDocument(dataUrl, deg, apiKey);

          const extracted = result?.extracted || result?.fields;
          if (extracted && typeof extracted === "object") {
            // Auto-fill form with extracted fields (don't overwrite existing values)
            // Only this form's own fields become form keys: the form's keys are
            // written as columns, and one the table lacks rejects the whole
            // record. Everything else is kept as a detail on the record.
            const { placed, extras, withheld } = splitScanned(extracted, fields.map(f => f.key));
            setForm(prev => {
              const merged = { ...prev };
              for (const [key, value] of Object.entries(placed)) {
                // A scan often reads the physician's own name as the display
                // name. It is never information, so it never fills the form.
                // The strict test: a scanned "ACLS" or "Neurosurgery" is the
                // credential, whatever the physician's initials are.
                if (key === "name" && PERSON_NAME_SECTIONS.includes(sectionKey) && namesOnlyThePhysician(String(value ?? ""), data.settings.name)) continue;
                if (value != null && value !== "" && !merged[key]) {
                  // Handle arrays (like topics) properly
                  const strValue = Array.isArray(value) ? value : String(value);
                  const fieldDef = fields.find(f => f.key === key);
                  merged[key] = canonicalizeSelectValue(fieldDef, strValue);
                }
              }
              if (Object.keys(extras).length) merged.customFields = { ...extras, ...(merged.customFields || {}) };
              return merged;
            });
            const fieldCount = Object.keys(placed).length;
            const extraCount = Object.keys(extras).length;
            setScanMsg(`${fieldCount} field${fieldCount !== 1 ? "s" : ""} filled${extraCount ? `, ${extraCount} more detail${extraCount !== 1 ? "s" : ""} kept on the record` : ""}.${withheld.length ? " Patient identifiers, SSNs and full birth dates were left out." : ""}`);
            setScanIsError(false);
          } else {
            setScanMsg("Document scanned but no fields could be extracted.");
            setScanIsError(true);
          }
        } catch (err) {
          setScanMsg("Could not extract fields: " + (err.message || "Analysis failed"));
          setScanIsError(true);
        }
        setScanningDoc(false);
      }
    }
    if (refused.length) { setScanMsg(withRefusals(refused)); setScanIsError(true); }
  }, [aiOn, data.settings.apiKey, data.settings.degreeType, data.settings.name, sectionKey, fields, data.documents, attachedDocs]);

  /** Every route in puts the same fields on the form and says where it came from. */
  const applyContact = useCallback((contact, source) => {
    setForm(prev => ({
      ...prev,
      name: contact.name || prev.name,
      email: contact.email || prev.email,
      phone: contact.phone || prev.phone,
      institution: prev.institution || contact.institution || "",
    }));
    setContactMsgError(false);
    setContactMsg(`Read from ${source}. Check it before saving.`);
  }, []);

  const handleImportContact = useCallback(async () => {
    setContactMsg(null);
    setContactMsgError(false);
    try {
      const contact = await pickContact();
      if (!contact) return; // user backed out of the native picker
      applyContact(contact, "your contacts");
    } catch (err) {
      setContactMsg("Could not read contact: " + (err.message || "permission denied"));
      setContactMsgError(true);
    }
  }, [applyContact]);

  // The clipboard route. iOS will not hand a contact to a web app, but it will
  // copy one, and an email signature pasted in is the same three fields.
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");

  const readPasted = useCallback((text) => {
    const contact = parseContactText(text);
    if (!contact) {
      setContactMsg("Nothing to import from that. A contact card, or a signature with an email or a phone number in it.");
      setContactMsgError(true);
      return false;
    }
    applyContact(contact, "what you pasted");
    return true;
  }, [applyContact]);

  const handlePasteContact = useCallback(async () => {
    setContactMsg(null);
    setContactMsgError(false);
    // Safari asks the user to allow the read, and refuses outright in some
    // contexts. The box below is the fallback, and it always works.
    try {
      const text = await navigator.clipboard?.readText?.();
      if (text && readPasted(text)) { setPasteOpen(false); setPasteText(""); return; }
    } catch { /* fall through to the box */ }
    setPasteOpen(true);
  }, [readPasted]);

  // iPhone path — no picker API there, but Contacts shares any card as a
  // .vcf file. Read it, prefill the same fields.
  const vcfRef = useRef(null);
  const handleVcfFile = useCallback(async (file) => {
    setContactMsg(null);
    setContactMsgError(false);
    try {
      const contact = parseVCard(await file.text());
      if (!contact) {
        setContactMsg("That file doesn't look like a contact card (.vcf).");
        setContactMsgError(true);
        return;
      }
      applyContact(contact, "the contact card");
    } catch (err) {
      setContactMsg("Could not read the contact card: " + (err.message || "unreadable file"));
      setContactMsgError(true);
    }
  }, [applyContact]);

  const captureModalPhoto = useCallback(() => {
    const video = modalVideoRef.current;
    const canvas = modalCanvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    closeModalCamera();
    const byteStr = atob(dataUrl.split(",")[1]);
    const arr = new Uint8Array(byteStr.length);
    for (let i = 0; i < byteStr.length; i++) arr[i] = byteStr.charCodeAt(i);
    const blob = new Blob([arr], { type: "image/jpeg" });
    const file = new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" });
    handleUpload([file]);
  }, [closeModalCamera, handleUpload]);

  const [requiredError, setRequiredError] = useState(null);

  // Tap-anywhere detail view + full-screen picture viewer
  const [viewItem, setViewItem] = useState(null);
  // Opening one record from somewhere else (the dashboard list, search, Vera)
  // shows its details, the same thing tapping the card does.
  useEffect(() => {
    if (!autoViewId) return;
    const it = items.find(x => x.id === autoViewId);
    if (it) { setViewItem(it); onAutoViewDone?.(); }
  }, [autoViewId, items, onAutoViewDone]);
  // The draft kept for this screen (restoreDraft above): on a plain mount,
  // and again as the records arrive while one waits for its record.
  useEffect(() => {
    if (!plainMount.current || restoredDraft.current || showForm || viewItem) return;
    void restoreDraft();
  }, [items, draftItems, recordsRead]); // eslint-disable-line react-hooks/exhaustive-deps
  // Secret fields (portal passwords): masked, encrypted on save with a
  // device-held lock code, revealed on demand in the detail view.
  const [showSecret, setShowSecret] = useState({});
  const [lockCodeDraft, setLockCodeDraft] = useState("");
  const [revealed, setRevealed] = useState({});
  useEffect(() => { setSecretUser(user?.id || null); }, [user?.id]);
  const hasSecretFields = fields.some(f => f.type === "secret");
  // Passwords this account already saved, from any device. The account's
  // code is the one that opens most of them. Counted across the whole list
  // (spreadSample), not its oldest few, which can be strays.
  const savedSecrets = hasSecretFields
    ? spreadSample([...new Set(items.flatMap(it => fields.filter(f => f.type === "secret").map(f => it?.[f.key])).filter(isEncrypted))])
    : [];
  // Switching the password code keeps an 8+ character one as Protected
  // Identity's code only when Protected Identity on this device holds an
  // encrypted value under it (or its copy is not read yet).
  const switchCode = (code) => switchLockCode(code, {
    identityHeld: offlineCopyUnread(user?.id) || (data?.[IDENTITY_SECTION] || []).some(r => r && IDENTITY_SECRET_FIELDS.some(k => isCiphertext(r[k]))),
  });
  const needsLockCode = hasSecretFields && (!hasLockCode() || lockWrong) && fields.some(f => f.type === "secret" && form[f.key] && !isEncrypted(form[f.key]));
  const revealSecret = async (f) => {
    const v = viewItem?.[f.key];
    if (!v) return;
    let code = hasLockCode() ? null : window.prompt("Enter the lock code you set for saved passwords (it is remembered on this device):");
    if (!hasLockCode() && !code) return;
    try {
      const plain = await decryptSecret(v, code || undefined);
      if (code) switchCode(code);
      setRevealed(r => ({ ...r, [f.key]: plain }));
    } catch (e) {
      if (e.message !== "wrong-lock-code") { window.alert("Could not read this password on this device."); return; }
      // The code on this device may have been set here before the one this
      // password was saved under was known. Ask for that one; when it opens
      // the password, this device remembers it instead.
      const other = window.prompt("That lock code did not open this password. Enter the lock code you set on the device where you saved it:");
      if (!other) return;
      try {
        const plain = await decryptSecret(v, other);
        // The device keeps the code that opens more of the saved passwords,
        // so a stray password under either code does not decide which one
        // the next new password is saved under. A tie goes to the code just
        // typed: the member says it is the one from the other device.
        const current = getLockCode();
        let keep = false;
        if (current) {
          const sample = [v, ...savedSecrets.filter(x => x !== v)];
          const [byCurrent, byOther] = await Promise.all([countOpens(current, sample), countOpens(other, sample)]);
          keep = byCurrent > byOther;
        }
        if (!keep) switchCode(other);
        setRevealed(r => ({ ...r, [f.key]: plain }));
      } catch (e2) {
        window.alert(e2.message === "wrong-lock-code" ? "That lock code did not open this password." : "Could not read this password on this device.");
      }
    }
  };
  const [lightbox, setLightbox] = useState(null);
  // Optional category tabs (e.g. Licenses: Medical / DEA / Board / Life
  // Support) — mixed record types in one flat list are unreadable.
  const [catFilter, setCatFilter] = useState("all");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const toggleSelected = useCallback((id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const categorize = (item) => {
    if (!filterTabs) return "all";
    const hit = filterTabs.find(t => t.match(item));
    return hit ? hit.key : "other";
  };
  const filteredItems = !filterTabs || catFilter === "all"
    ? items
    : items.filter(i => categorize(i) === catFilter);

  // One status reading per record, shared by the phone cards, the desk table
  // and the sort. Lifecycle (src/utils/lifecycle.js): a historical or
  // superseded record is kept, labelled and sorted last, never flagged; a
  // record whose date is not known yet or that awaits confirmation shows what
  // is open, in grey, and never counts as needing attention.
  const lifecycled = LIFECYCLE_SECTIONS.includes(sectionKey);
  const rowStatus = (item) => {
    const nonExpiring = isNonExpiring(item, sectionKey);
    // An ended membership is not renewed: its old renewal date is grey, not red.
    const alertable = isAlertable(item) && !(sectionKey === "memberships" && membershipEnded(item));
    const inactive = isInactive(item);
    const color = !alertable ? "gray" : nonExpiring ? "green" : getStatusColor(item.expirationDate, reminderLeadDays(data.settings.reminderLeadDays));
    // A field required today (e.g. State on a license/DEA entry) can still be
    // blank on an older record saved before that rule existed: flag it the
    // same way an unreviewed NPI import gets flagged, instead of letting it
    // silently render differently from its siblings forever.
    const missingRequired = inactive ? [] : fields.filter(f => {
      const req = typeof f.required === "function" ? f.required(item) : f.required;
      return req && !item[f.key];
    });
    const needsReview = !inactive && ((alertable && item.npiImported && !item.expirationDate && !nonExpiring) || missingRequired.length > 0);
    return { nonExpiring, alertable, inactive, color, missingRequired, needsReview, note: lifecycled ? lifecycleNote(item) : null };
  };

  // Records that need a look (missing required fields, expired, or expiring
  // soon) float to the top and stay grouped there; burying the one problem
  // record at the bottom of an otherwise-fine list made it easy to miss.
  // Historical and superseded records sink to the bottom under their own label.
  const statusRank = (item) => {
    const st = rowStatus(item);
    if (st.inactive) return 5;
    if (st.needsReview) return 0;
    if (!st.alertable) return 4;
    if (st.color === "red") return 1;
    if (st.color === "orange") return 2;
    if (st.color === "amber") return 3;
    return 4;
  };
  const shownItems = [...filteredItems].sort((a, b) => statusRank(a) - statusRank(b));
  const flaggedCount = shownItems.filter(i => statusRank(i) < 4).length;
  const inactiveCount = shownItems.filter(i => statusRank(i) === 5).length;
  const firstInactive = shownItems.length - inactiveCount;

  // Escape must close the lightbox, not the modal underneath it — capture
  // phase so this runs before Modal's own document-level Escape handler
  // The lightbox is a modal layer too, so it joins the stack while up and
  // the desk keys stay quiet beneath it.
  useEffect(() => {
    if (!lightbox) return;
    const layer = {};
    pushModal(layer);
    const onKey = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); setLightbox(null); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("keydown", onKey, true); popModal(layer); };
  }, [lightbox]);

  const linkedDocs = useCallback(
    (item) => (data.documents || []).filter(d => d.linkedTo === `${sectionKey}:${item.id}`),
    [data.documents, sectionKey]
  );
  // The files of the record open (its view or its form), with their bytes
  // while it is open (no longer all held from load).
  useDocumentBytes([...(viewItem?.id ? linkedDocs(viewItem) : []), ...(editItem?.id ? linkedDocs(editItem) : [])]);
  // Fetching, failed (tried again on its own) or offline, per file.
  const fileStatus = useDocumentFileStatus() || statusWithoutStore;
  // Deleting a record deletes the files linked to it (AppContext
  // deleteItemFn), so the question names them, as an agreement's does.
  const confirmDelete = (item) => {
    const files = linkedDocs(item);
    return window.confirm(deleteConfirmText("item", files.length, { names: files.map(d => d.name || "file") }));
  };

  // Data URLs don't open directly in iOS Safari — convert to a blob URL
  const openPdfDoc = useCallback((doc) => {
    if (!doc.data) return;
    const byteStr = atob(doc.data.split(",")[1]);
    const arr = new Uint8Array(byteStr.length);
    for (let i = 0; i < byteStr.length; i++) arr[i] = byteStr.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([arr], { type: docMime(doc) || "application/pdf" }));
    window.open(url, "_blank");
  }, []);

  const handleSave = useCallback(() => {
    if (savingRef.current) return;
    // The whole point is knowing when things expire — expiring record
    // types can't be saved without their dates.
    const isRequired = (f) => typeof f.required === "function" ? f.required(form) : f.required;
    const missing = fields.filter(f => isShown(f, form) && isRequired(f) && !form[f.key]);
    if (missing.length > 0) {
      // The reason about dates only when a date is what is missing: a blank
      // Type or Category is required because the database refuses the whole
      // record without it, not because of alerts.
      const dateMissing = missing.some(f => f.type === "date");
      setRequiredError(`Required: ${missing.map(f => resolveFieldProp(f, "label", form)).join(", ")}.${dateMissing ? " Expiration dates are how the app warns you before anything lapses." : ""}`);
      return;
    }
    // A "number" field over an integer column is a whole number (the CV
    // order): "1.5" was refused by the database with the whole record. A
    // custom category's number ("Fee", 12.50) is packed text, not a column.
    const notWhole = fields.filter(f => wholeOnly(f) && isShown(f, form) && String(form[f.key] ?? "").trim() !== "" && !Number.isInteger(Number(form[f.key])));
    if (notWhole.length > 0) {
      setRequiredError(`${notWhole.map(f => resolveFieldProp(f, "label", form)).join(", ")} must be a whole number.`);
      return;
    }
    setRequiredError(null);
    const itemId = editItem ? editItem.id : generateId();
    // The record first; its attachments and closing the form only once it
    // saved. A refused save (membership being re-checked) keeps the form open
    // with everything typed and attached, to save again; addItem said why.
    const commit = (values) => {
      // An edit is the record as it is now with what this form changed from
      // the record it opened from (editItem). A form kept open across the
      // app's resume reload, or brought back from a draft, held the values
      // from before, and saving it whole put them back over the desk's
      // changes (review of 9484782c).
      const now = editItem ? ((draftItems || items).find(x => x?.id === editItem.id) || editItem) : null;
      const changed = editItem
        ? Object.fromEntries(Object.entries(values).filter(([k, v]) => JSON.stringify(v ?? null) !== JSON.stringify(editItem[k] ?? null)))
        : null;
      const saved = editItem ? onEdit({ ...now, ...changed, id: editItem.id }) : onAdd({ ...values, id: itemId });
      if (saved === false) return;
      // Save attached documents and link them — addItem syncs each to cloud
      for (const doc of attachedDocs) {
        addItem("documents", {
          id: generateId(),
          name: doc.name, type: doc.type, size: doc.size, data: doc.data,
          uploadedAt: new Date().toISOString(),
          linkedTo: `${sectionKey}:${itemId}`,
        });
      }
      closeForm();
    };
    const secretFields = fields.filter(f => f.type === "secret" && form[f.key] && !isEncrypted(form[f.key]));
    if (secretFields.length) {
      const typed = !hasLockCode() || lockWrong;
      const code = typed ? lockCodeDraft.trim() : getLockCode();
      if (typed && code.length < 4) {
        setLockMsg(savedSecrets.length
          ? "Enter the lock code your saved passwords use. It is remembered on this device."
          : "Set a lock code of at least 4 characters to save a password. It stays on this device only.");
        return;
      }
      // Check the code against the passwords this account already saved, then
      // encrypt and persist; async because WebCrypto is. A code that opens
      // fewer of them than it fails to open is not the account's code (at
      // most a stray one), and a password saved under it would not open on
      // the other devices, so nothing is saved under it.
      savingRef.current = true;
      setSaving(true);
      (async () => {
        try {
          if (savedSecrets.length) {
            const opens = await countOpens(code, savedSecrets);
            if (opens * 2 < savedSecrets.length) {
              setLockWrong(true);
              setLockMsg(typed
                ? "That lock code did not open your saved passwords. Enter the one you set on your other device."
                : "The lock code on this device does not open your saved passwords. Enter the one you set on your other device.");
              return;
            }
          }
          if (typed) { switchCode(code); setLockCodeDraft(""); setLockWrong(false); setLockMsg(""); }
          const enc = { ...form };
          for (const f of secretFields) enc[f.key] = await encryptSecret(form[f.key], code);
          commit(enc);
        } catch {
          setLockMsg("This password could not be encrypted in this browser. Nothing was saved.");
        } finally {
          savingRef.current = false;
          setSaving(false);
        }
      })();
      return;
    }
    commit(form);
  }, [editItem, form, onEdit, onAdd, closeForm, attachedDocs, sectionKey, addItem, fields, lockCodeDraft, lockWrong, savedSecrets, switchCode, items, draftItems]);

  // Typing a date unticks "date not yet known" (lifecycle.withFormField).
  const setField = useCallback((key, value) => {
    setForm(p => withFormField(p, key, value));
  }, []);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: T.text }}>{title}</h2>
        <div style={{ display: "flex", gap: 8 }}>
          {onShareMany && items.length > 0 && (
            <button onClick={() => { setSelectMode(m => !m); setSelectedIds(new Set()); }} style={{
              display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 16px",
              borderRadius: 12, border: `1px solid ${T.border}`, fontSize: 14, fontWeight: 600,
              cursor: "pointer", backgroundColor: "transparent", color: T.textMuted,
            }}>
              {selectMode ? "Cancel" : "Select"}
            </button>
          )}
          <button onClick={openAdd} style={{
            display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 16px",
            borderRadius: 12, border: "none", fontSize: 14, fontWeight: 600,
            cursor: "pointer", backgroundColor: T.accent, color: "#fff",
          }}>
            <PlusIcon /> Add
          </button>
        </div>
      </div>

      {selectMode && (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
          marginBottom: 10, padding: "10px 14px", borderRadius: 12,
          backgroundColor: T.card, border: `1px solid ${T.border}`,
        }}>
          <span style={{ fontSize: 13, color: T.textMuted }}>
            {selectedIds.size} selected
          </span>
          <button
            disabled={selectedIds.size === 0}
            onClick={() => {
              onShareMany(shownItems.filter(i => selectedIds.has(i.id)));
              setSelectMode(false); setSelectedIds(new Set());
            }}
            style={{
              padding: "8px 16px", borderRadius: 10, border: "none", fontSize: 13, fontWeight: 700,
              cursor: selectedIds.size === 0 ? "default" : "pointer",
              backgroundColor: selectedIds.size === 0 ? T.border : T.accent,
              color: selectedIds.size === 0 ? T.textMuted : "#fff",
            }}
          >
            Send {selectedIds.size > 0 ? `(${selectedIds.size})` : ""}
          </button>
        </div>
      )}

      <Modal open={showForm} onClose={closeForm} title={editItem ? "Edit" : "Add"}>
        {!editItem && addHeader}
        {contactImport && (
          <div style={{ marginBottom: 14 }}>
            {!isContactPickerSupported() && (
              <div style={{ fontSize: 11.5, color: T.textDim, marginBottom: 8, lineHeight: 1.45 }}>
                <b style={{ color: T.textMuted }}>On iPhone: save the contact, then import it.</b>
                <ol style={{ margin: "4px 0 8px", paddingLeft: 20 }}>
                  <li>Open the person in Contacts and tap Share Contact.</li>
                  <li>Choose Save to Files and save the contact card.</li>
                  <li>Return here, tap Import a saved contact file (.vcf), and choose that file.</li>
                </ol>
                Review the name, phone, email and relationship before saving. The import button opens Files, not your address book.
                <div style={{ marginTop: 6 }}>
                  <b style={{ color: T.textMuted }}>Other options:</b> Paste a contact or email signature below.
                  You can also share a contact by Mail to <b style={{ color: T.accent }}>{CONTACT_EMAIL}</b>
                  {" "}from your verified forwarding address.
                </div>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {isContactPickerSupported() && (
                <button onClick={handleImportContact} style={{
                  display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 16px",
                  borderRadius: 10, border: "none", fontSize: 13, fontWeight: 600,
                  cursor: "pointer", backgroundColor: T.accentDim, color: T.accent,
                }}>
                  {"📇"} Import from Contacts
                </button>
              )}
              <button onClick={() => vcfRef.current?.click()} style={{
                display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 16px",
                borderRadius: 10, border: `1px solid ${T.accent}`, fontSize: 13, fontWeight: 600,
                cursor: "pointer", backgroundColor: "transparent", color: T.accent,
              }}>
                {"📇"} Import a saved contact file (.vcf)
              </button>
              <button onClick={handlePasteContact} style={{
                display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 16px",
                borderRadius: 10, border: "none", fontSize: 13, fontWeight: 600,
                cursor: "pointer", backgroundColor: T.accentDim, color: T.accent,
              }}>
                {"\u{1F4CB}"} Paste a contact
              </button>
              <input ref={vcfRef} type="file" accept=".vcf,text/vcard,text/x-vcard" style={{ display: "none" }}
                onChange={e => { const f = e.target.files?.[0]; if (f) handleVcfFile(f); e.target.value = ""; }} />
            </div>

            {pasteOpen && (
              <div style={{ marginTop: 8 }}>
                <textarea
                  aria-label="Contact card or email signature"
                  value={pasteText}
                  onChange={e => setPasteText(e.target.value)}
                  placeholder={"Paste the contact card or the signature here.\n\nJane Smith, MD\nMemorial Hospital\njsmith@hospital.org\n(555) 123-4567"}
                  rows={5}
                  style={{
                    width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: 10,
                    border: `1px solid ${T.border}`, backgroundColor: T.input, color: T.text,
                    fontSize: 13, fontFamily: "inherit", lineHeight: 1.5, resize: "vertical",
                  }} />
                <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                  <button onClick={() => { if (readPasted(pasteText)) { setPasteOpen(false); setPasteText(""); } }} style={{
                    padding: "9px 16px", borderRadius: 10, border: "none", fontSize: 13, fontWeight: 700,
                    cursor: "pointer", backgroundColor: T.accent, color: "#fff",
                  }}>Read it</button>
                  <button onClick={() => { setPasteOpen(false); setPasteText(""); setContactMsg(null); }} style={{
                    padding: "9px 16px", borderRadius: 10, border: `1px solid ${T.border}`, fontSize: 13, fontWeight: 600,
                    cursor: "pointer", backgroundColor: "transparent", color: T.textMuted,
                  }}>Cancel</button>
                </div>
              </div>
            )}
            {contactMsg && (
              <div style={{ fontSize: 12, fontWeight: 600, marginTop: 6, color: contactMsgError ? T.danger : T.success }}>
                {contactMsg}
              </div>
            )}
          </div>
        )}
        {editItem && renderFollowUps(editItem)}
        {(() => {
          // One renderer for every field at every width. Phone maps it over
          // the shown fields exactly as before; desk width (below) flows
          // short related fields two across.
          const renderField = (f) => (
          <Field
            key={f.key}
            label={resolveFieldProp(f, "label", form) + ((typeof f.required === "function" ? f.required(form) : f.required) ? " *" : "")}
            hint={f.type === "secret" ? undefined : resolveFieldProp(f, "hint", form)}
          >
            {f.type === "choice" ? (
              <select
                value={form[f.key] ?? f.defaultValue ?? ""}
                onChange={e => setField(f.key, e.target.value)}
                style={{ ...iS, appearance: "auto" }}
              >
                {!f.defaultValue && <option value="">{resolveFieldProp(f, "placeholder", form) || "Select..."}</option>}
                {form[f.key] && !choiceOptions(f, form).some(o => o.value === form[f.key]) && (
                  <option value={form[f.key]}>A record no longer on file</option>
                )}
                {choiceOptions(f, form).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : f.type === "select" ? (
              <select
                value={form[f.key] || ""}
                onChange={e => setField(f.key, e.target.value)}
                style={{ ...iS, appearance: "auto" }}
              >
                <option value="">Select...</option>
                {/* A scanned document can store a value the list doesn't
                    have (e.g. "Provisional Temporary Medical License").
                    It must still SHOW here — a select displaying blank
                    made the record look uneditable and drove help tickets.
                    Listing it lets the user see the truth and switch. */}
                {form[f.key] && !(f.options || []).includes(form[f.key]) && (
                  // A value that differs from an option by punctuation or case
                  // is the same answer written differently: a scan returning
                  // "Driver's License" against a list offering "Driver’s
                  // License" produced two types that read identically. Snap it
                  // rather than offering it as a third choice.
                  snapToOption(form[f.key], f.options) !== form[f.key]
                    ? <option value={form[f.key]}>{snapToOption(form[f.key], f.options)}</option>
                    : <option value={form[f.key]}>{form[f.key]} (from document)</option>
                )}
                {f.groups
                  ? f.groups.map(g => (
                    <optgroup key={g.header} label={g.header}>
                      {g.options.map(o => <option key={o} value={o}>{o}</option>)}
                    </optgroup>
                  ))
                  : (f.options || []).map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.type === "datalist" ? (
              <>
                <input
                  list={`dl-${f.key}`}
                  value={form[f.key] || ""}
                  onChange={e => setField(f.key, e.target.value)}
                  placeholder={resolveFieldProp(f, "placeholder", form)}
                  style={iS}
                />
                <datalist id={`dl-${f.key}`}>
                  {(f.options || []).map(o => <option key={o} value={o} />)}
                </datalist>
              </>
            ) : f.type === "checkbox" ? (
              // A boolean the record carries, e.g. "this certificate does not
              // expire". isNonExpiring has read item.noExpiration since it was
              // written; until now nothing in the app could set it, so a
              // lifetime diplomate had no way to say so anywhere.
              <label style={{
                display: "flex", alignItems: "center", gap: 10, padding: "11px 12px",
                borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: T.input, cursor: "pointer",
              }}>
                <input
                  type="checkbox"
                  checked={isTicked(form[f.key])}
                  onChange={e => setField(f.key, e.target.checked)}
                  style={{ width: 18, height: 18, flexShrink: 0 }}
                />
                <span style={{ fontSize: 14, color: T.text, lineHeight: 1.4 }}>
                  {resolveFieldProp(f, "checkboxLabel", form) || resolveFieldProp(f, "label", form)}
                </span>
              </label>
            ) : f.type === "cptPicker" ? (
              <CPTCodePicker
                value={form[f.key] || ""}
                onChange={val => setField(f.key, val)}
              />
            ) : f.type === "secret" ? (
              <div>
                <div style={{ display: "flex", gap: 6 }}>
                  {/* Named on its own: while the lock code box shows, this row
                      holds two fields and Field makes it a group. */}
                  <input
                    aria-label={resolveFieldProp(f, "label", form)}
                    data-fkey={f.key}
                    type={showSecret[f.key] ? "text" : "password"}
                    autoComplete="off"
                    value={isEncrypted(form[f.key]) ? "" : (form[f.key] || "")}
                    onChange={e => setField(f.key, e.target.value)}
                    placeholder={isEncrypted(form[f.key]) ? "Saved (encrypted). Type to replace." : (resolveFieldProp(f, "placeholder", form) || "")}
                    style={{ ...iS, flex: 1 }}
                  />
                  <button type="button" onClick={() => setShowSecret(v => ({ ...v, [f.key]: !v[f.key] }))} style={{ padding: "0 12px", minHeight: TAP_MIN, borderRadius: 8, border: `1px solid ${T.border}`, backgroundColor: T.input, color: T.textMuted, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{showSecret[f.key] ? "Hide" : "Show"}</button>
                </div>
                {needsLockCode && (
                  <div style={{ marginTop: 8, padding: "10px 12px", borderRadius: 10, backgroundColor: T.accentDim, border: `1px solid ${T.accent}` }}>
                    {savedSecrets.length > 0 ? (
                      <>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.text }}>Enter your lock code for saved passwords</div>
                        <div style={{ fontSize: 12, color: T.textMuted, margin: "2px 0 8px" }}>Your saved passwords are locked with the code you set on another device. Enter that code once here and this device remembers it.</div>
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.text }}>Set a lock code for saved passwords</div>
                        <div style={{ fontSize: 12, color: T.textMuted, margin: "2px 0 8px" }}>Passwords are encrypted with it before they sync. The code stays on this device; enter it once on any other device. Nobody, including us, can read them without it.</div>
                      </>
                    )}
                    <input type="password" aria-label="Lock code" autoComplete={savedSecrets.length > 0 ? "current-password" : "new-password"} value={lockCodeDraft} onChange={e => { setLockCodeDraft(e.target.value); setLockMsg(""); }} placeholder="Lock code (4+ characters)" style={iS} />
                    {lockMsg && <div style={{ fontSize: 12, color: T.danger, marginTop: 4 }}>{lockMsg}</div>}
                  </div>
                )}
                {!needsLockCode && f.hint && <div style={{ fontSize: 11.5, color: T.textDim, marginTop: 4 }}>{f.hint}</div>}
                {!needsLockCode && lockMsg && <div style={{ fontSize: 12, color: T.danger, marginTop: 4 }}>{lockMsg}</div>}
              </div>
            ) : f.type === "textarea" ? (
              <textarea
                data-fkey={f.key}
                value={form[f.key] || ""}
                onChange={e => setField(f.key, e.target.value)}
                placeholder={resolveFieldProp(f, "placeholder", form)}
                style={{ ...iS, minHeight: 60, resize: "vertical" }}
              />
            ) : (
              <input
                data-fkey={f.key}
                type={f.type === "currency" || wholeOnly(f) ? "number" : f.type === "number" ? "text" : f.type || "text"}
                inputMode={f.type === "currency" ? "decimal" : wholeOnly(f) ? "numeric" : f.type === "number" ? "decimal" : undefined}
                step={f.type === "currency" ? "0.01" : wholeOnly(f) ? "1" : undefined}
                min={f.type === "currency" ? "0" : undefined}
                value={form[f.key] ?? ""}
                onChange={e => setField(f.key, e.target.value)}
                placeholder={resolveFieldProp(f, "placeholder", form)}
                maxLength={f.maxLength}
                style={iS}
              />
            )}
          </Field>
          );
          const visible = fields.filter(f => isShown(f, form));
          const folded = foldedFields(visible, form, { editing: !!editItem, moreOpen });
          const shown = folded.length ? visible.filter(f => !folded.includes(f)) : visible;
          const moreButton = folded.length > 0 && (
            <button key="more-details" type="button" data-more-details="" onClick={() => setMoreOpen(true)} style={{
              display: "block", minHeight: TAP_MIN, padding: "8px 0", margin: "2px 0 10px", border: "none", background: "none",
              color: T.accent, fontSize: 14, fontWeight: 700, fontFamily: "inherit", cursor: "pointer", textAlign: "left",
            }}>More details {"›"}</button>
          );
          // Desk width: dates, state, cost, yes/no sit two across when they
          // are neighbors; everything else keeps the full measure. Same
          // Field, same inputs, same validation as the phone column. The
          // pair wrapper is there at both widths (a plain block on phone),
          // so crossing 1024px with the form open restyles it instead of
          // remounting its inputs: focus and a half-typed date stay put.
          return [...formRows(shown).map(row => row.length === 1 ? renderField(row[0]) : (
            <div key={`pair:${row[0].key}`} style={isDesktop ? { display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 14, alignItems: "start" } : undefined}>
              {row.map(renderField)}
            </div>
          )), moreButton];
        })()}
        {/* Upload / Camera document */}
        <div style={{ marginTop: 14, padding: "14px", borderRadius: 12, border: `1px dashed ${T.border}`, backgroundColor: T.input }}>
          <input type="file" ref={uploadRef} multiple accept={UPLOAD_ACCEPT} style={{ display: "none" }} onChange={e => { if (e.target.files.length) handleUpload(e.target.files); e.target.value = ""; }} />
          <input type="file" ref={modalCameraRef} accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => { if (e.target.files.length) handleUpload(e.target.files); e.target.value = ""; }} />
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => uploadRef.current?.click()} style={{
              display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 16px",
              borderRadius: 10, border: "none", fontSize: 14, fontWeight: 600,
              cursor: "pointer", backgroundColor: T.accent, color: "#fff",
            }}>
              <UploadIcon /> Upload
            </button>
            <button onClick={() => openModalCamera()} style={{
              display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 16px",
              borderRadius: 10, border: "none", fontSize: 14, fontWeight: 600,
              cursor: "pointer", backgroundColor: T.accent, color: "#fff",
            }}>
              <CameraIcon /> Camera
            </button>
          </div>
          {/* Webcam viewfinder inside modal */}
          {modalCameraOpen && (
            <div style={{ marginTop: 8, borderRadius: 10, overflow: "hidden", border: `2px solid ${T.accent}`, position: "relative", backgroundColor: "#000" }}>
              <video ref={modalVideoRef} autoPlay playsInline muted style={{ width: "100%", display: "block", borderRadius: 8 }} />
              <canvas ref={modalCanvasRef} style={{ display: "none" }} />
              <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: "10px", display: "flex", justifyContent: "center", gap: 10, background: "linear-gradient(transparent, rgba(0,0,0,0.7))" }}>
                <button onClick={closeModalCamera} style={{ padding: "8px 18px", borderRadius: 20, border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer", backgroundColor: "rgba(255,255,255,0.2)", color: "#fff" }}>Cancel</button>
                <button onClick={captureModalPhoto} style={{ padding: "8px 22px", borderRadius: 20, border: "2px solid #fff", fontSize: 13, fontWeight: 700, cursor: "pointer", backgroundColor: T.accent, color: "#fff" }}>Take Photo</button>
              </div>
            </div>
          )}
          <div style={{ fontSize: 13, color: T.textDim, marginTop: 8 }}>
            {scanningDoc ? "Analyzing document and extracting fields..." : "Upload or photograph it and AI will auto-fill the form"}
          </div>
          {scanningDoc && (
            <div style={{ marginTop: 10, padding: "10px 14px", borderRadius: 10, backgroundColor: T.accentGlow || "rgba(59,130,246,0.1)", border: `1px solid ${T.accent}`, fontSize: 14, color: T.accent, fontWeight: 600, textAlign: "center" }}>
              Scanning document...
            </div>
          )}
          {scanMsg && !scanningDoc && (
            <div style={{ marginTop: 10, padding: "8px 12px", borderRadius: 10, backgroundColor: scanIsError ? T.warningDim : (T.successDim || "rgba(34,197,94,0.1)"), fontSize: 13, fontWeight: 600, color: scanIsError ? T.warning : (T.success || "#22c55e") }}>
              {scanMsg}
            </div>
          )}
          {/* Documents already linked to this record — tap to view */}
          {editItem && linkedDocs(editItem).length > 0 && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
              {linkedDocs(editItem).map(doc => doc.fileMissing && !doc.data ? (
                // Storage has no file behind this row (AppContext
                // reconcileDocumentFiles marked it and stops asking), so it is
                // never "syncing". Said as the record's view says it.
                <div key={doc.id} role="status"
                  style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "6px 10px", borderRadius: 8, backgroundColor: T.card, border: `1px dashed ${T.border}` }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{doc.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: T.danger, marginLeft: "auto" }}>Missing from your account. Upload it again in Documents.</span>
                </div>
              ) : (
                <div key={doc.id}
                  onClick={() => { if (!doc.data) return; if (docMime(doc).startsWith("image/")) setLightbox(doc); else openPdfDoc(doc); }}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 8, backgroundColor: T.card, border: `1px solid ${T.border}`, cursor: doc.data ? "pointer" : "default" }}>
                  {docMime(doc).startsWith("image/") && doc.data
                    ? <img src={doc.data} alt={doc.name} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 6, flexShrink: 0 }} />
                    : <span style={{ fontSize: 20 }}>{doc.data ? "📕" : "⏳"}</span>}
                  <span style={{ fontSize: 12, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.name}</span>
                  <span style={{ fontSize: 11, color: T.textDim, marginLeft: "auto", flexShrink: 0 }}>{doc.data ? "attached" : fileWaitTag(fileStatus(doc))}</span>
                </div>
              ))}
            </div>
          )}
          {attachedDocs.length > 0 && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
              {attachedDocs.map((doc, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderRadius: 8, backgroundColor: T.card, border: `1px solid ${T.border}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                    <span style={{ fontSize: 14 }}>{docMime(doc).includes("pdf") ? "\ud83d\udcd5" : "\ud83d\uddbc"}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.name}</span>
                    <span style={{ fontSize: 10, color: T.textDim, flexShrink: 0 }}>{(doc.size / 1024).toFixed(0)} KB</span>
                  </div>
                  <button aria-label={`Remove ${doc.name}`} onClick={() => setAttachedDocs(prev => prev.filter((_, j) => j !== i))} style={{ padding: "2px 6px", borderRadius: 4, border: "none", backgroundColor: T.dangerDim, color: T.danger, cursor: "pointer", fontSize: 11, fontWeight: 700, ...cardActionSize }}>&times;</button>
                </div>
              ))}
            </div>
          )}
        </div>
        {requiredError && (
          <div style={{ fontSize: 13, fontWeight: 600, color: T.danger, marginTop: 10 }}>{requiredError}</div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={closeForm} style={{
            padding: "12px 18px", borderRadius: 10, border: `1px solid ${T.border}`,
            backgroundColor: "transparent", color: T.textMuted, fontSize: 15, fontWeight: 600, cursor: "pointer",
          }}>Cancel</button>
          <button onClick={handleSave} disabled={scanningDoc || saving} style={{
            padding: "12px 18px", borderRadius: 10, border: "none",
            backgroundColor: scanningDoc || saving ? T.border : T.accent, color: scanningDoc || saving ? T.textDim : "#fff", fontSize: 15, fontWeight: 600, cursor: scanningDoc || saving ? "not-allowed" : "pointer",
          }}>{scanningDoc ? "Scanning..." : saving ? "Saving..." : editItem ? "Save" : "Add"}</button>
        </div>
      </Modal>

      {/* Read-only detail view — opened by tapping anywhere on a card */}
      <Modal open={!!viewItem} onClose={() => { setViewItem(null); setRevealed({}); }} title={viewItem ? describeItem(viewItem, data.settings.name, sectionKey) : "Details"}>
        {viewItem && (
          <>
            {renderFollowUps(viewItem)}
            {fields.filter(f => viewItem[f.key]
              // A checkbox shows only when ticked: a cached "No" is a truthy string.
              && !(f.type === "checkbox" && !isTicked(viewItem[f.key]))
              // A board record awaiting its date has no "does not expire" to claim.
              && !(f.key === "noExpiration" && awaitsBoardDate(viewItem))
              && !(f.key === "name" && clearsPersonName(sectionKey, viewItem, data.settings.name))
              && !(f.type === "choice" && f.defaultValue && viewItem[f.key] === f.defaultValue)).map(f => (
              <div key={f.key} style={{ display: "flex", flexDirection: !isDesktop || f.type === "textarea" ? "column" : "row", justifyContent: "space-between", gap: !isDesktop || f.type === "textarea" ? 6 : 12, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                <span style={{ fontSize: 13, color: T.textMuted, minWidth: 0, overflowWrap: "anywhere" }}>{resolveFieldProp(f, "label", viewItem)}</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: T.text, minWidth: 0, textAlign: !isDesktop || f.type === "textarea" ? "left" : "right", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  {(() => {
                    const v = viewItem[f.key];
                    // Only a ticked box reaches here at all (the filter above
                    // drops falsy values), so it reads as the claim it is.
                    if (f.type === "checkbox") return resolveFieldProp(f, "checkboxLabel", viewItem) || "Yes";
                    if (f.type === "choice") return choiceOptions(f, viewItem).find(o => o.value === v)?.label || "A record no longer on file";
                    if (f.type === "secret") {
                      const open = revealed[f.key];
                      // The value cell breaks anywhere (a long password wraps), so Hide
                      // and Copy keep their words whole or a phone draws "Hid / e".
                      return (
                        <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                          <span style={{ fontFamily: open ? "ui-monospace, monospace" : "inherit", userSelect: "all" }}>{open ? open : "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022"}</span>
                          <button onClick={(e) => { e.stopPropagation(); if (open) setRevealed(r => ({ ...r, [f.key]: null })); else revealSecret(f); }} style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", minHeight: isDesktop ? undefined : TAP_MIN, whiteSpace: "nowrap", borderRadius: 8, border: `1px solid ${T.border}`, backgroundColor: T.input, color: T.accent, cursor: "pointer" }}>{open ? "Hide" : "Show"}</button>
                          {open && <button onClick={async (e) => { e.stopPropagation(); if (!await writeClipboardText(open)) alert("Could not copy. Select the revealed value and copy it manually."); }} style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", minHeight: isDesktop ? undefined : TAP_MIN, whiteSpace: "nowrap", borderRadius: 8, border: `1px solid ${T.border}`, backgroundColor: T.input, color: T.textMuted, cursor: "pointer" }}>Copy</button>}
                        </span>
                      );
                    }
                    if (f.type === "url") {
                      const href = /^https?:\/\//i.test(v) ? v : `https://${v}`;
                      return <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: T.accent, ...inlineLinkTap }}>{String(v).replace(/^https?:\/\//i, "")}</a>;
                    }
                    if (f.type === "currency") {
                      const n = parseFloat(v);
                      return isNaN(n) ? String(v) : `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                    }
                    if (f.type === "month") {
                      // "2018-08" → "Aug 2018 · 8 years" — the derived count
                      // stays current forever, which is the point of the field.
                      const d = new Date(v + "-01T00:00:00");
                      if (isNaN(d.getTime())) return String(v);
                      const label = d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
                      const yrs = Math.floor((Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000));
                      return yrs > 0 ? `${label} · ${yrs} year${yrs === 1 ? "" : "s"}` : label;
                    }
                    if (f.type !== "date") return String(v);
                    const d = new Date(v + "T00:00:00");
                    return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
                  })()}
                </span>
              </div>
            ))}
            {billedCodes(viewItem).length > 0 && (
              <>
                <div style={{ fontSize: 12, fontWeight: 700, color: T.accent, textTransform: "uppercase", letterSpacing: 0.5, margin: "12px 0 2px" }}>
                  What was billed
                </div>
                {billedCodes(viewItem).map((c, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
                    <span style={{ fontSize: 13.5, fontWeight: 800, fontFamily: "monospace", color: T.accent, flexShrink: 0, minWidth: 52 }}>
                      {c.code}{c.mod ? `-${c.mod}` : ""}{c.units > 1 ? ` ×${c.units}` : ""}
                    </span>
                    <span style={{ fontSize: 13, color: T.text, flex: 1, minWidth: 0 }}>
                      {c.desc || "—"}
                      {c.inferred && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 800, color: "#a78bfa", textTransform: "uppercase", letterSpacing: 0.5 }}>implied</span>}
                    </span>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: "#22c55e", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                      {c.wRVU ? (c.wRVU * c.units).toFixed(2) : "—"}
                    </span>
                  </div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", fontSize: 13.5, fontWeight: 800 }}>
                  <span style={{ color: T.textMuted }}>Case total</span>
                  <span style={{ color: "#22c55e", fontVariantNumeric: "tabular-nums" }}>
                    {billedCodes(viewItem).reduce((t, c) => t + (c.wRVU || 0) * c.units, 0).toFixed(2)} wRVU
                  </span>
                </div>
                {viewItem.customFields?.componentAudit?.rationale && (
                  <div style={{ fontSize: 11.5, color: T.textDim, padding: "6px 0" }}>
                    Construct check: {viewItem.customFields.componentAudit.rationale}
                  </div>
                )}
              </>
            )}
            {viewItem.customFields && Object.keys(viewItem.customFields).filter(k => !HIDDEN_CUSTOM_KEYS.has(k)).length > 0 && (
              <>
                <div style={{ fontSize: 12, fontWeight: 700, color: T.accent, textTransform: "uppercase", letterSpacing: 0.5, margin: "12px 0 2px" }}>
                  Additional details
                </div>
                {viewItem.customFields.patient && (
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                    <span style={{ fontSize: 13, color: T.textMuted, flexShrink: 0 }}>Case reference</span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: T.text, textAlign: "right", fontFamily: "monospace" }}>
                      {[viewItem.customFields.patient.caseRef, viewItem.customFields.patient.dob && `DOB ${viewItem.customFields.patient.dob}`].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                )}
                {Object.entries(viewItem.customFields).filter(([k]) => !HIDDEN_CUSTOM_KEYS.has(k)).map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                    <span style={{ fontSize: 13, color: T.textMuted, flexShrink: 0 }}>{k}</span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: T.text, textAlign: "right", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{String(v)}</span>
                  </div>
                ))}
              </>
            )}
            {linkedDocs(viewItem).length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: T.textMuted, marginBottom: 8 }}>Documents</div>
                {linkedDocs(viewItem).map(doc => (
                  doc.fileMissing && !doc.data ? (
                    // Storage has no file behind this row (AppContext reconcileDocumentFiles
                    // marked it and stops asking), so it is never "downloading". Said as the
                    // Documents tab says it, where it can be uploaded again.
                    <div key={doc.id} role="status" style={{
                      display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", width: "100%", padding: "10px 12px",
                      borderRadius: 10, border: `1px dashed ${T.border}`, backgroundColor: T.input,
                      fontSize: 13, fontWeight: 600, marginBottom: 8, boxSizing: "border-box",
                    }}>
                      <span style={{ color: T.danger, flex: "1 1 200px", overflowWrap: "anywhere" }}>{doc.name} is missing from your account. Upload it again in Documents.</span>
                      <button onClick={() => { setViewItem(null); setRevealed({}); navigate("documents"); }} style={{
                        padding: "8px 12px", borderRadius: 8, border: `1px solid ${T.border}`, backgroundColor: T.input,
                        color: T.text, fontSize: 16, fontWeight: 600, cursor: "pointer",
                      }}>Open Documents</button>
                    </div>
                  ) : !doc.data ? (
                    <div key={doc.id} style={{
                      display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "10px 12px",
                      borderRadius: 10, border: `1px dashed ${T.border}`, backgroundColor: T.input,
                      color: T.textMuted, fontSize: 13, fontWeight: 600, marginBottom: 8,
                    }}>
                      <span style={{ fontSize: 16 }}>{"⏳"}</span>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fileWaitLine(doc.name, fileStatus(doc))}</span>
                    </div>
                  ) : docMime(doc).startsWith("image/") ? (
                    <img key={doc.id} src={doc.data} alt={doc.name} onClick={() => setLightbox(doc)}
                      style={{ width: "100%", borderRadius: 12, border: `1px solid ${T.border}`, marginBottom: 8, cursor: "zoom-in", display: "block" }} />
                  ) : (
                    <button key={doc.id} onClick={() => openPdfDoc(doc)} style={{
                      display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "10px 12px",
                      borderRadius: 10, border: `1px solid ${T.border}`, backgroundColor: T.input,
                      color: T.text, fontSize: 13, fontWeight: 600, cursor: "pointer", marginBottom: 8, textAlign: "left",
                    }}>
                      <span style={{ fontSize: 16 }}>📕</span>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.name}</span>
                    </button>
                  )
                ))}
              </div>
            )}
            {/* The desk table has no room for a row's extra block (for
                Licenses, the renewal portal and state guide), so at desk
                width it lives here. Phone cards already show it. */}
            {isDesktop && deskColumns && renderExtra && (
              <div style={{ marginTop: 14 }} onClick={(e) => e.stopPropagation()}>{renderExtra(viewItem)}</div>
            )}
            <div style={{ display: "flex", gap: 8, justifyContent: favoritable ? "space-between" : "flex-end", marginTop: 16, alignItems: "center" }}>
              {favoritable && (() => {
                // Read the live record, not viewItem: viewItem is a snapshot
                // taken when the modal opened and would not reflect the toggle.
                const live = (items || []).find(x => x.id === viewItem.id) || viewItem;
                const on = live.favorite === true;
                return (
                  <button type="button" aria-pressed={on} onClick={() => toggleFavorite(sectionKey, viewItem.id)} style={{
                    padding: "12px 16px", borderRadius: 10, display: "flex", alignItems: "center", gap: 8,
                    border: `1px solid ${on ? T.accent : T.border}`,
                    backgroundColor: on ? T.accentDim : "transparent",
                    color: on ? T.accent : T.textMuted, fontSize: 15, fontWeight: 600, cursor: "pointer",
                    fontFamily: "inherit",
                  }}>
                    <StarIcon filled={on} size={17} />
                    {on ? "Favorited" : "Favorite"}
                  </button>
                );
              })()}
              <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => { const it = viewItem; setViewItem(null); onShare(it, sectionKey); }} style={{
                padding: "12px 18px", borderRadius: 10, border: "none",
                backgroundColor: T.shareGlow, color: T.share, fontSize: 15, fontWeight: 600, cursor: "pointer",
              }}>Send</button>
              <button onClick={() => { const it = viewItem; setViewItem(null); openEdit(it); }} style={{
                padding: "12px 18px", borderRadius: 10, border: "none",
                backgroundColor: T.accent, color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer",
              }}>Edit</button>
              </div>
            </div>
          </>
        )}
      </Modal>

      {/* Full-screen picture viewer */}
      {lightbox && (
        <div role="dialog" aria-modal="true" aria-label={lightbox.name || "Picture"} onClick={() => setLightbox(null)} style={{
          position: "fixed", inset: 0, zIndex: 100000, backgroundColor: "rgba(0,0,0,0.93)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 12,
        }}>
          <img src={lightbox.data} alt={lightbox.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
        </div>
      )}

      {filterTabs && items.length > 0 && (
        <div style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
          {[{ key: "all", label: "All" }, ...filterTabs, { key: "other", label: "Other" }].map(t => {
            const count = t.key === "all" ? items.length : items.filter(i => categorize(i) === t.key).length;
            if (t.key === "other" && count === 0) return null;
            return (
              <button key={t.key} aria-pressed={catFilter === t.key} onClick={() => setCatFilter(t.key)} style={{
                padding: "6px 14px", fontSize: 13, borderRadius: 22, minHeight: TAP_MIN,
                border: `1px solid ${catFilter === t.key ? T.accent : T.border}`,
                backgroundColor: catFilter === t.key ? T.accent : "transparent",
                color: catFilter === t.key ? "#fff" : T.textMuted,
                cursor: "pointer", fontWeight: 600,
              }}>{t.label}{count > 0 ? ` (${count})` : ""}</button>
            );
          })}
        </div>
      )}

      {shownItems.length === 0 ? (
        <EmptyState icon={emptyIcon} title={emptyTitle} subtitle={emptySub} onAction={openAdd} actionLabel="Add" />
      ) : isDesktop && deskColumns ? (
        /* Desk width: the same records as a sortable table. Row click opens
           the existing view modal; the quick actions are the card buttons'
           own handlers. Phone (the branch below) is untouched. */
        <DeskTable
          // Four icon buttons need 155px; 160 keeps them on one line. When the
          // table is narrow (large text on a laptop) the cell may drop to 92
          // and its buttons wrap two by two, sooner when a column that
          // outranks one-line actions would go (DeskTable fitting, SETTINGS-013).
          actionsWidth={favoritable ? 160 : 122}
          compactActionsWidth={92}
          columns={deskColumns}
          items={filteredItems}
          defaultSort={deskDefaultSort}
          onRowClick={(item) => setViewItem(item)}
          status={(item) => {
            const st = rowStatus(item);
            if (st.needsReview) return <StatusDot color="red" />;
            if (item.expirationDate || st.note) return <StatusDot color={st.color} />;
            return null;
          }}
          groupBy={lifecycled && inactiveCount > 0 ? (item => (isInactive(item) ? "1" : "0")) : undefined}
          groupHeader={(key, list) => (key === "1" ? `Historical and superseded (${list.length}) \u{B7} no renewal alerts` : null)}
          actions={(item) => (
            <div style={{ display: "inline-flex", gap: 3, flexWrap: "wrap", justifyContent: "flex-end" }}>
              {starButton(item)}
              <button aria-label="Share" onClick={(e) => { e.stopPropagation(); onShare(item, sectionKey); }} style={{ padding: "6px 8px", borderRadius: 8, border: "none", backgroundColor: T.shareGlow, color: T.share, cursor: "pointer", display: "flex" }}><SendIcon /></button>
              <button aria-label="Edit" onClick={(e) => { e.stopPropagation(); openEdit(item); }} style={{ padding: "6px 8px", borderRadius: 8, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.textMuted, cursor: "pointer", display: "flex" }}><EditIcon /></button>
              <button aria-label="Delete" onClick={(e) => { e.stopPropagation(); if (confirmDelete(item)) onDelete(item.id); }} style={{ padding: "6px 8px", borderRadius: 8, border: "none", backgroundColor: T.dangerDim, color: T.danger, cursor: "pointer", display: "flex" }}><TrashIcon /></button>
            </div>
          )}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {flaggedCount > 0 && (
            <div style={{ fontSize: 11, fontWeight: 700, color: T.danger, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: -2 }}>
              Needs attention ({flaggedCount})
            </div>
          )}
          {shownItems.map((item, idx) => {
            const { nonExpiring, alertable, color, missingRequired, needsReview, note } = rowStatus(item);
            const showAllDivider = idx === flaggedCount && flaggedCount > 0 && flaggedCount < firstInactive;
            const showInactiveDivider = inactiveCount > 0 && idx === firstInactive;
            return (
              <div key={item.id}>
              {showAllDivider && (
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: "uppercase", letterSpacing: 0.6, margin: "8px 0 -2px" }}>
                  All records
                </div>
              )}
              {showInactiveDivider && (
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: "uppercase", letterSpacing: 0.6, margin: "8px 0 -2px" }}>
                  Historical and superseded ({inactiveCount}) {"\u{B7}"} no renewal alerts
                </div>
              )}
              <div onClick={() => selectMode ? toggleSelected(item.id) : setViewItem(item)} style={{
                backgroundColor: T.card, border: `1px solid ${needsReview ? T.danger : T.border}`,
                borderRadius: 14, padding: "14px 16px",
                boxShadow: T.shadow1, cursor: "pointer",
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                  {selectMode && (
                    <div style={{
                      width: 20, height: 20, borderRadius: 6, flexShrink: 0,
                      border: `2px solid ${selectedIds.has(item.id) ? T.accent : T.border}`,
                      backgroundColor: selectedIds.has(item.id) ? T.accent : "transparent",
                      display: "flex", alignItems: "center", justifyContent: "center", color: "#fff",
                    }}>
                      {selectedIds.has(item.id) && <CheckIcon />}
                    </div>
                  )}
                  {needsReview ? <StatusDot color="red" /> : (item.expirationDate || note) ? <StatusDot color={color} /> : null}
                  <div style={{ minWidth: 0 }}>
                    {/* The green TYPE always leads \u2014 it is the card's header.
                        The white line beneath carries only the specifics (the
                        canonical title minus its type prefix), and the dim
                        sub-line only what neither line already said. */}
                    {(() => {
                      const cardTitle = describeItem(item, data.settings.name, sectionKey) || "Untitled";
                      const mainLine = titleAfterType(cardTitle, item.type);
                      const said = (v) => v != null && (
                        cardTitle.toLowerCase().includes(String(v).toLowerCase())
                        || String(item.type || "").toLowerCase() === String(v).toLowerCase()
                      );
                      return (
                        <>
                          {item.type && (
                            <div style={{ fontSize: 12, fontWeight: 700, color: T.accent, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 1 }}>
                              {item.type}
                            </div>
                          )}
                          {mainLine && (
                            <div style={{
                              fontSize: 15, fontWeight: 600, color: T.text,
                              whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                            }}>
                              {mainLine}
                            </div>
                          )}
                          <div style={{ fontSize: 13, color: T.textDim, marginTop: 1 }}>
                            {(() => {
                              const fmtMoney = (n) => `$${parseFloat(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
                              return [
                                ...[item.state, shortFacility(item.facility, data.locumContracts), item.provider, item.institution, item.licenseNumber, item.policyNumber, item.number]
                                  .filter(Boolean).filter(v => !said(v)),
                                parseFloat(item.cost) > 0 && `${fmtMoney(item.cost)}/yr`,
                                parseFloat(item.renewalCost) > 0 && `${fmtMoney(item.renewalCost)} renewal`,
                                item.graduationDate && !item.expirationDate && ("Graduated " + new Date(item.graduationDate + "T00:00:00").toLocaleDateString("en-US", { month: "short", year: "numeric" })),
                                // A record that raises no alert keeps its date, without a countdown.
                                item.expirationDate && (alertable ? getStatusLabel(item.expirationDate) : `Exp ${formatDate(item.expirationDate)}`),
                                nonExpiring && "Does not expire",
                                note,
                              ].filter(Boolean).join(" \u00b7 ");
                            })()}
                          </div>
                        </>
                      );
                    })()}
                    {needsReview && (
                      <div style={{ fontSize: 12, fontWeight: 600, color: T.danger, marginTop: 3 }}>
                        {missingRequired.length > 0
                          ? `Needs review: tap edit to add ${missingRequired.map(f => resolveFieldProp(f, "label", item)).join(", ")}`
                          : "Needs review: tap edit to add the expiration and issued dates, and verify details"}
                      </div>
                    )}
                  </div>
                </div>
                {!selectMode && (
                  <div style={{ display: "flex", gap: CARD_ACTION_GAP, flexShrink: 0 }}>
                    {starButton(item, { card: true })}
                    <button aria-label="Share" onClick={(e) => { e.stopPropagation(); onShare(item, sectionKey); }} style={{ padding: "6px 8px", borderRadius: 8, border: "none", backgroundColor: T.shareGlow, color: T.share, cursor: "pointer", ...cardActionSize }}><SendIcon /></button>
                    <button aria-label="Edit" onClick={(e) => { e.stopPropagation(); openEdit(item); }} style={{ padding: "6px 8px", borderRadius: 8, border: `1px solid ${T.border}`, backgroundColor: "transparent", color: T.textMuted, cursor: "pointer", ...cardActionSize }}><EditIcon /></button>
                    <button aria-label="Delete" onClick={(e) => { e.stopPropagation(); if (confirmDelete(item)) onDelete(item.id); }} style={{ padding: "6px 8px", borderRadius: 8, border: "none", backgroundColor: T.dangerDim, color: T.danger, cursor: "pointer", ...cardActionSize }}><TrashIcon /></button>
                  </div>
                )}
                </div>
                {/* The extra line (How to renew, a reference's notify, Move to
                    another category) runs the card's full width under the
                    header row, as the dose history does on a health record.
                    Inside the text column it shared the width left over by
                    the four actions: about 130 px on a phone, so "How to
                    renew" read "Ho...". */}
                {!selectMode && renderExtra && <div onClick={(e) => e.stopPropagation()}>{renderExtra(item)}</div>}
              </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default memo(CrudSection);
