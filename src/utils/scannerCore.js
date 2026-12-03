// The document scanner's pure half: the prompt, the request it rides in, and
// the checks every reply passes before anything is filed.
//
// Two callers read documents with it. The app (src/utils/documentScanner.js)
// sends a physician's upload through geminiCall, and the email-inbound edge
// function sends an attachment that arrived at docs@ or cme@ through the
// shared key. One prompt and one validator for both, so a certificate is read
// the same way however it arrived. The edge function cannot import from src/,
// so scripts/sync-shared-app-modules.mjs copies this file (and everything it
// imports) under supabase/functions/_shared/app/, and
// scripts/shared-app-modules.test.mjs fails when a copy drifts from here.
//
// Pure: no network, no DOM, no clock. Every import is a relative path with its
// extension, which is what Deno needs.

import { geminiJsonConfig, geminiResponseText } from "./geminiModel.js";
import { normalizeScanDates } from "./scanDates.js";
import { RECEIPT_DOC_TYPE, RECEIPT_CATEGORIES, normalizeReceipt } from "./receiptScan.js";
import { normalizeCmeScan } from "./topicSuggest.js";
import {
  ALL_LICENSE_TYPES, LICENSE_TYPES_PA, LICENSE_TYPES_NP, CME_CATEGORIES_PA, CME_CATEGORIES_NP, CME_CATEGORIES_MD,
  EDUCATION_TYPES, EDUCATION_TYPES_PA, EDUCATION_TYPES_NP,
} from "../constants/credentialTypes.js";

// MD and DO prompts keep their exact text. A PA or NP is given their own
// lists and hints; a member with no profession yet is given every
// profession's lists, so a PA's licence is typed as one before the
// profession review asks them to choose (DESIGN 1.3, 4.12).
const q = (list) => list.map((v) => `"${v}"`).join(", ");
const uniq = (xs) => [...new Set(xs)];
const physicianDegree = (d) => d === "MD" || d === "DO";
const APP_CME = { PA: CME_CATEGORIES_PA.filter((c) => c !== "Other"), NP: CME_CATEGORIES_NP.filter((c) => c !== "Other") };
const BLANK_CME = uniq([...CME_CATEGORIES_MD.filter((c) => /AMA PRA/.test(c)), "AOA Category 1-A", "AOA Category 1-B", "AOA Category 2-A", "AOA Category 2-B", ...APP_CME.PA, ...APP_CME.NP]);
const licenseTypesLine = (d) => `    ${q(d === "PA" ? LICENSE_TYPES_PA : d === "NP" ? LICENSE_TYPES_NP : ALL_LICENSE_TYPES)}`;
const cmeCategoriesLine = (d) => q(d === "PA" ? APP_CME.PA : d === "NP" ? APP_CME.NP : BLANK_CME);
const educationLine = (d) => q(d === "PA" ? EDUCATION_TYPES_PA : d === "NP" ? EDUCATION_TYPES_NP : uniq([...EDUCATION_TYPES, ...EDUCATION_TYPES_PA, ...EDUCATION_TYPES_NP]));
const clinicianSentence = (d) => (d === "PA"
  ? "The clinician is a physician assistant (PA). Type an NCCPA certificate as \"Board Certification (NCCPA)\"; a state physician assistant, physician associate or physician's assistant license as \"State Physician Assistant License\"; a supervision, collaboration, delegation or practice agreement as \"Practice Agreement\". A PANRE-LA quarter is category \"NCCPA PANRE-LA (Category 1 Self-Assessment)\" at the credits stated (2 a quarter). A self-assessment or PI-CME certificate keeps its sponsor's category. Nursing-only contact hours are \"Category 2 CME\". For a certificate stating \"N credits including M pharmacology\", put N in hours and M in pharmacologyHours."
  : d === "NP"
    ? "The clinician is a nurse practitioner (NP). Type an AANPCB (also NPCB), ANCC, PNCB, NCC or AACN certificate as \"Board Certification (AANPCB)\" and so on by certifier; a multistate (compact) RN license as \"RN License (Multistate)\"; an APRN, CRNP, ARNP or nurse practitioner license or certificate as \"APRN License (NP)\"; a collaborative or supervisory agreement, protocol or standardized procedures as \"Practice Agreement\". For a CE certificate stating \"N contact hours including M pharmacology\", put N in hours and M in pharmacologyHours."
    : "The clinician has not chosen a profession yet (MD, DO, PA or NP); classify from the document itself.");

// "cv" is a CLASSIFICATION only. A CV holds many records across many
// sections and this pipeline returns one record for one section, so a cv
// result is never filed here: it is handed to the CV import
// (src/utils/cvScan.js) instead. Deliberately absent from SECTION_META and
// FIELD_DEFS for the same reason.
export const VALID_DOC_TYPES = ["license", "cme", "privilege", "insurance", "healthRecord", "education", "agreement", "travel", RECEIPT_DOC_TYPE, "cv", "other", "unknown"];

// A physician's own document that fits no built-in type. It is filed into one
// of their own categories (custom_records) rather than dropped. See
// src/utils/customCategories.js.
export const OTHER_DOC_TYPE = "other";

export const CV_DOC_TYPE = "cv";


// Category names are the physician's own text and go into a prompt, so they
// are capped and stripped of anything that could read as markup or quotes.
export function categoryHints(categories) {
  return (Array.isArray(categories) ? categories : [])
    .map(c => String(typeof c === "string" ? c : c?.name || "").replace(/["`{}<>\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60))
    .filter(Boolean).slice(0, 30);
}

export function normalizeOther(extracted) {
  const e = extracted && typeof extracted === "object" && !Array.isArray(extracted) ? { ...extracted } : {};
  const facts = Array.isArray(e.facts) ? e.facts : [];
  e.facts = facts
    .filter(f => f && typeof f === "object" && f.label != null && f.value != null && String(f.value).trim() !== "")
    .slice(0, 200)
    .map(f => ({ label: String(f.label).slice(0, 80), value: typeof f.value === "string" ? f.value : JSON.stringify(f.value) }));
  const sc = e.suggestedCategory && typeof e.suggestedCategory === "object" ? e.suggestedCategory : {};
  e.suggestedCategory = {
    name: String(sc.name || "").slice(0, 80),
    icon: String(sc.icon || "").slice(0, 8),
    fields: (Array.isArray(sc.fields) ? sc.fields : []).map(x => String(typeof x === "string" ? x : x?.label || "")).filter(Boolean).slice(0, 12),
  };
  return e;
}

export function validateResponse(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  // A type string the model invented used to throw "could not identify", and
  // everything it had read was lost. Keep what it read, as an "other" document
  // the physician files into one of their own categories.
  if (!VALID_DOC_TYPES.includes(parsed.documentType)) {
    if (typeof parsed.documentType !== "string" || !parsed.extracted || typeof parsed.extracted !== "object") return null;
    const invented = parsed.documentType;
    parsed.documentType = OTHER_DOC_TYPE;
    const ex = parsed.extracted;
    const KEEP = ["name", "issuer", "number", "issuedDate", "expirationDate"];
    const human = (k) => String(k).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, c => c.toUpperCase());
    // MOVE every other field into facts (never copy it): each value appears
    // once, under a readable label the identifier gate can recognise.
    const kept = Object.fromEntries(KEEP.filter(k => ex[k] != null && ex[k] !== "").map(k => [k, ex[k]]));
    parsed.extracted = { ...kept, facts: [...(Array.isArray(ex.facts) ? ex.facts : []),
      ...Object.entries(ex).filter(([k, v]) => !["facts", "suggestedCategory", ...KEEP].includes(k) && v != null && v !== "" && typeof v !== "object")
        .map(([k, v]) => ({ label: human(k), value: String(v) }))],
      suggestedCategory: ex.suggestedCategory || { name: invented } };
  }
  if (parsed.extracted && typeof parsed.extracted !== "object") return null;
  if (parsed.confidence && !["high", "medium", "low"].includes(parsed.confidence)) {
    parsed.confidence = "low";
  }
  // A receipt's fields feed money rows, so they are cleaned here once
  // (amount, ISO date, currency code, card last-4, a category from our list)
  // rather than trusting the model's formatting.
  if (parsed.documentType === RECEIPT_DOC_TYPE) parsed.extracted = normalizeReceipt(parsed.extracted);
  if (parsed.documentType === OTHER_DOC_TYPE) parsed.extracted = normalizeOther(parsed.extracted);
  // A transcript's sessions: each topic checked against the fixed list and
  // the title's own words, and none applied to the whole record from one
  // session (topicSuggest.js normalizeCmeScan).
  // Only a CME reading keeps sessions; any other type drops them. The list is
  // capped here as well as in the prompt, and a capped list says so in notes.
  if (parsed.extracted && typeof parsed.extracted === "object") {
    const { sessions, sessionsTruncated, ...rest } = parsed.extracted;
    if (parsed.documentType === "cme" && sessions !== undefined) {
      const list = Array.isArray(sessions) ? sessions : [];
      const capped = list.length > MAX_SCAN_SESSIONS;
      parsed.extracted = { ...rest, sessions: list.slice(0, MAX_SCAN_SESSIONS).map(capSessionTitle) };
      if (capped || sessionsTruncated === true) {
        parsed.sessionsTruncated = true;
        parsed.notes = appendNote(parsed.notes, SESSIONS_TRUNCATED_NOTE);
      }
    } else if (sessions !== undefined || sessionsTruncated !== undefined) {
      parsed.extracted = rest;
    }
  }
  if (parsed.documentType === "cme") parsed.extracted = normalizeCmeScan(parsed.extracted);
  parsed.extracted = normalizeScanDates(parsed.extracted);
  return parsed;
}

export function parseModelJson(data) {
  const text = geminiResponseText(data);
  const clean = text.replace(/```json|```/g, "").trim();
  return JSON.parse(clean);
}

export const SYSTEM_PROMPT = (degreeType, categories = []) => `You are a medical credential document analyzer. Given an image of a document a physician uploaded (a credential, or an expense receipt from their work travel), you must:
1. Classify the document type
2. Extract all relevant fields
3. Return ONLY valid JSON (no markdown, no backticks, no explanation)

Document types and their fields:
- "license": Any license, registration, certification, or permit. This includes state medical licenses, DEA, board certifications, BLS/ACLS/ATLS, and vendor/device or procedure training certificates (e.g. Globus, Medtronic, Stryker course-completion or product-training certificates) that do NOT carry CME credit hours. A certificate of attendance or participation from a medical or scientific conference, congress, meeting, symposium, lecture or grand rounds is NEVER "license", with or without credit: it is "cme".
  Fields: type (MUST be one of the exact values listed below), name (display name), licenseNumber, state (2-letter), issuedDate (YYYY-MM-DD), expirationDate (YYYY-MM-DD)
  REQUIRED "type" values — use EXACTLY one of these strings:
${degreeType === "DO" ? `    "State Medical License (DO)", "State Medical License (MD-equiv)", "DEA Registration", "State Controlled Substance", "Board Certification (AOA)", "Board Certification (ABMS)", "COMLEX", "USMLE", "BLS Certification", "ACLS Certification", "ATLS Certification", "Fluoroscopy Permit", "Laser Safety Certificate", "Certification", "Other"` : degreeType === "MD" ? `    "State Medical License", "DEA Registration", "State Controlled Substance", "Board Certification (ABMS)", "ECFMG Certificate", "USMLE", "BLS Certification", "ACLS Certification", "ATLS Certification", "Fluoroscopy Permit", "Laser Safety Certificate", "Certification", "Other"` : licenseTypesLine(degreeType)}
- "cme": CME certificate, continuing education credit, or a certificate of attendance or participation at a medical or scientific conference, congress, meeting, symposium, lecture or grand rounds. When the document has an EXPLICIT credit-designation statement (e.g. "designates this activity for a maximum of X AMA PRA Category 1 Credit(s)", an AOA Category 1-A/1-B/2-A/2-B statement, or an equivalent accredited CME/CE credit-hour statement), read the category and hours from it. A conference attendance or participation certificate with NO credit statement is still "cme": category "Other" and hours 0. Never invent credit the document does not state. A vendor/device/procedure product-training or course-completion certificate (e.g. Globus, Medtronic, Stryker) with NO credit statement is "license" with type "Certification", NOT "cme"; an award or honor is "other".
  Fields: title, category (MUST be EXACTLY one of: ${degreeType === "DO" ? '"AOA Category 1-A", "AOA Category 1-B", "AOA Category 2-A", "AOA Category 2-B", "AMA PRA Category 1", "Other"' : degreeType === "MD" ? '"AMA PRA Category 1", "AMA PRA Category 2", "Other"' : cmeCategoriesLine(degreeType)}; "Other" only for an attendance or participation certificate with no credit statement — read the certificate's credit designation statement; AMA PRA Category 1 Credit(s) is the most common), hours (number), date (YYYY-MM-DD), provider, certificateNumber, topics (array — ONLY values from this list that the activity content clearly covers: "Pain Management", "Opioid Prescribing", "Controlled Substances", "Ethics", "Infection Control", "Patient Safety", "Medical Errors Prevention", "Risk Management", "Suicide Prevention", "Cultural Competency", "Implicit Bias", "End-of-Life Care", "Geriatric Medicine", "Domestic Violence", "Child Abuse Recognition", "Human Trafficking", "Pharmacology", "Telemedicine", "Sexual Harassment Prevention", "HIV/AIDS", "Palliative Care", "Mental Health", "Substance Use Disorders", "Prescriptive Practice", "Trauma-Informed Care"; use [] if none apply — these tags satisfy state CME mandates, so only tag what the certificate actually covers)
  READING A FILL-IN CERTIFICATE. The standard ACCME template prints a sentence with ruled blanks and puts the answers ON the blanks, so the words and the values interleave. Read the ANSWER, not the label:
    * "has participated in the ____ titled ____" gives the ACTIVITY FORMAT on the first blank (Live activity, Enduring material, Journal-based CME) and the TITLE on the second. The title is the second blank. Never return "Live activity" or "Enduring material" as the title; that is the format, and it belongs in notes if anywhere.
    * "and is awarded ____ AMA PRA Category 1 Credit(s)" gives HOURS on the blank. The number sits to the LEFT of the credit wording and belongs to it.
    * "Date of Completion: ____" is the date field. Use it even when the title itself names other dates.
  A title often contains the meeting's own dates and city ("CICT 2026 held on June 24-25 in Newport Beach, CA"). Keep them in the title verbatim and do NOT use them as the completion date.
  TWO-DIGIT YEARS. A date written 07/25/26 is MM/DD/YY: return 2026-07-25. Read 00 to 79 as 2000 to 2079 and 80 to 99 as 1980 to 1999. Never emit a year like 0026.
  PROVIDER is the organisation that issued and is accredited for the activity, usually in the letterhead or logo and repeated in the accreditation sentence ("CMEsolutions, LLC" from "CMEsolutions is accredited by the ACCME"). It is never "ACCME" or "AMA": those accredit the provider, they do not run the activity.
- "privilege": Hospital privilege letter, appointment letter, credentialing approval
  Fields: type, name, facility, state (2-letter), appointmentDate (YYYY-MM-DD), expirationDate (YYYY-MM-DD)
- "insurance": Malpractice/liability insurance certificate, policy declaration, coverage summary, or a wallet-style proof-of-insurance/ID card issued by the carrier
  Fields: type, name, provider, policyNumber, coveragePerClaim, coverageAggregate, effectiveDate (YYYY-MM-DD), expirationDate (YYYY-MM-DD)
- "healthRecord": Vaccination card/record, TB test result, fit test certificate, immunization record, titer result
  Fields: category (MUST be exactly "Vaccination", "TB Test", or "Fit Test"), type (specific vaccine/test name), name (display name), dateAdministered (YYYY-MM-DD — use MOST RECENT dose date for multi-dose vaccines), expirationDate (YYYY-MM-DD — ONLY for TB tests and fit tests that have a true expiration; do NOT set for vaccinations), result (for TB tests: "Negative"/"Positive"/"Indeterminate"), lotNumber (from most recent dose), facility (from most recent dose)
  IMPORTANT for vaccinations: Do NOT put vaccine vial expiration dates ("Exp" printed on vial labels) into expirationDate. Vial expiration is NOT the vaccination record's expiration. Most vaccinations do not expire — omit expirationDate for vaccinations entirely.
  For multi-dose vaccines (COVID-19, Hepatitis B, etc.): ALSO include a "doses" array with ALL doses visible on the card. Each dose object: { doseNumber: 1, date: "YYYY-MM-DD", manufacturer: "...", lotNumber: "...", facility: "..." }. Extract EVERY dose shown — read all handwritten entries carefully. The main dateAdministered/lotNumber/facility fields should reflect the MOST RECENT dose.
  Vaccination types: "Hepatitis B", "MMR (Measles, Mumps, Rubella)", "Varicella (Chickenpox)", "Influenza (Flu)", "COVID-19", "Tdap (Tetanus, Diphtheria, Pertussis)", "Meningococcal", "Polio (IPV)", "Hepatitis A", "HPV", "Other"
  TB Test types: "PPD/TST (Skin Test)", "QuantiFERON-TB Gold", "T-SPOT.TB", "Chest X-Ray", "Other"
  Fit Test types: "N95 Respirator", "PAPR (Powered Air-Purifying)", "Half-Face Respirator", "Full-Face Respirator", "Other"
- "education": Diploma, degree certificate, graduation certificate, fellowship completion, residency completion, training certificate
  Fields: type (MUST be one of: ${physicianDegree(degreeType) ? '"Doctor of Osteopathic Medicine (DO)", "Doctor of Medicine (MD)", "Bachelor of Science (BS)", "Bachelor of Arts (BA)", "Master of Science (MS)", "Master of Public Health (MPH)", "Fellowship Certificate", "Residency Certificate", "Internship Certificate", "Other"' : educationLine(degreeType)}), name (display name, e.g. "DO Diploma - PCOM"), institution (school/program name), graduationDate (YYYY-MM-DD), fieldOfStudy (specialty or major), honors (e.g. "Cum Laude")
  IMPORTANT: Diplomas and degrees do NOT expire. Do NOT put the graduation date in expirationDate. Use the graduationDate field instead.
- "agreement": Locum tenens agreement, physician services agreement, independent contractor agreement, employment/coverage contract with a hospital or staffing agency
  Fields: facility (hospital/practice the physician works AT), location (facility city and state, e.g. "Loveland, CO"), agency (staffing agency if any), billTo (billing/AP email if listed), startDate (YYYY-MM-DD, earliest coverage start), endDate (YYYY-MM-DD, latest coverage end), coveragePeriods (array — one {"start":"YYYY-MM-DD","end":"YYYY-MM-DD"} object for EVERY separate scheduled coverage block or date range in the agreement, e.g. [{"start":"2026-10-05","end":"2026-10-18"},{"start":"2026-11-09","end":"2026-11-16"}]; a single continuous assignment is one entry. When the agreement states the TIME a block starts or ends, add "startTime" and "endTime" as 24-hour "HH:MM" and keep "end" as the date written: "October 16, 2026 (4pm) to October 19, 2026 (7am)" is {"start":"2026-10-16","startTime":"16:00","end":"2026-10-19","endTime":"07:00"}. Omit them when no time is stated), hourlyRate (number, $/hr for regular non-call work), callStipend (number — flat amount per on-call day, e.g. "$1500 for the first 4 hours" -> 1500), stipendHours (number of hours the stipend covers, e.g. 4), overageHourlyRate (number, $/hr for call time BEYOND the stipend hours), callHourlyRate (number, only if flat hourly call pay with no stipend), orientationFee (number, one-time orientation payment — CHECK CAREFULLY: orientation/onboarding/EMR-training compensation is often buried in a rate schedule, fee table, exhibit, or addendum near the END of the agreement; phrases include "orientation", "onboarding", "EMR training", "credentialing day". If orientation is a flat amount, put it here. If orientation is paid HOURLY, put the hourly dollar rate in orientationHourlyRate instead), orientationHourlyRate (number, $/hr for orientation/onboarding time when paid hourly), incrementMinutes (billing increment if stated, e.g. 15), minCallMinutes (minimum billable minutes per call if stated), notes (1-2 sentence summary of other key terms, INCLUDING any orientation pay arrangement not captured above). Numbers must be plain numbers without $ or commas. Read ALL pages including exhibits and rate schedules before answering.
- "travel": Government ID or travel document — driver's license (INCLUDING a notarized copy of one), passport, Global Entry or Known Traveler card, TSA PreCheck, REAL ID, visa, or an airline/hotel/rental membership card. Credentialing packets often include notarized ID copies — a notary stamp on a driver's license or passport copy still means "travel", never "unknown".
  Fields: type (MUST be one of: "Driver\u2019s License", "Passport", "Known Traveler (TSA PreCheck)", "Global Entry", "Visa", "Airline loyalty", "Hotel loyalty", "Rental car membership", "Other"), name (display label, e.g. "CA Driver's License — notarized copy"), provider (issuing state, country, or company), number (document or membership number), expirationDate (YYYY-MM-DD), notes (e.g. "notarized copy, notarized 2026-07-30")
- "receipt": An expense receipt, invoice, folio, or charge slip for money the physician paid: tolls (INCLUDING toll, PlatePass, TollPass or e-Toll charges billed by a rental car company such as Alamo, Hertz, Avis, Enterprise, National or Budget), rental car, fuel, rideshare or taxi, airfare or baggage fees, hotel or lodging, parking, meals; also licensing or registration fees, CME or conference registration, society dues, supplies, or software the physician paid for. A printed or emailed receipt, a phone screenshot of one, and a rental "toll administration" statement are all "receipt". A receipt is NEVER "license", "agreement", or "cme" even when it names the physician or a course.
  Fields: merchant (the business paid, cleaned: "Alamo Rent A Car", not a card-processor prefix), date (YYYY-MM-DD transaction date; for a multi-day rental or hotel stay use the return / checkout date), total (number, the grand total actually paid including tax, fees and tip; plain number, no $ or commas), currency (ISO 4217 code such as "USD"; assume USD when only a $ sign is shown), category (MUST be exactly one of: ${RECEIPT_CATEGORIES.map(c => `"${c}"`).join(", ")}; toll charges on a rental car invoice are "Tolls", not "Rental car"), last4 (the last four digits of the card if printed, e.g. "4321"), paymentMethod (card brand or method if printed: "Visa", "Mastercard", "Amex", "Discover", "Debit", "Cash"), description (short: what was bought, e.g. "Toll charges, Denver rental Aug 12-15"), notes
- "other": a physician's OWN document that is none of the types above: e.g. a hospital ID badge, an award or honor, a parking or facility access permit, a vendor or badge-access credentialing registration, a radiation dosimetry report. NEVER use "other" when the document is any type listed above: a board certification, DEA or BLS is still "license"; a vendor, device, procedure or course-completion certificate without CME credit is still "license" with type "Certification"; a conference attendance or participation certificate is still "cme", even with no credit; a fellowship, residency or internship certificate is still "education"; a titer or drug screen is still "healthRecord".
  Fields: name (display label of the item, never a person's name), issuer, number, issuedDate (YYYY-MM-DD), expirationDate (YYYY-MM-DD),
  suggestedCategory: { name (a PLURAL, reusable kind of document, e.g. "Hospital ID Badges"; if one of the physician's existing categories listed below fits, return ITS EXACT NAME), icon (one emoji), fields (array of 2 to 8 labels for facts that recur on this kind of document) },
  facts: array of { label, value } for EVERY other data point printed on it, so nothing is lost. Repeat a label when the document repeats it.
  NEVER include a patient's name, MRN, medical record number, diagnosis or date of birth, and never the physician's Social Security number, full date of birth, or any account number. Leave those out entirely.
- "unknown": Cannot determine document type

${physicianDegree(degreeType) ? `The physician is ${degreeType === "DO" ? "a DO (Doctor of Osteopathic Medicine)" : "an MD"}.` : clinicianSentence(degreeType)}
Return JSON: { "documentType": "...", "confidence": "high"|"medium"|"low", "extracted": { ...fields }, "notes": "..." }
Use YYYY-MM-DD dates. Omit fields that are not visible. Use 2-letter state abbreviations.
If the document is a curriculum vitae or resume (a multi-section document listing this physician's own education, training, positions, licenses, publications and memberships), classify it as "cv", extract NOTHING, and return { "documentType": "cv", "confidence": "high", "extracted": {}, "notes": "" }. It is read elsewhere.
${categories.length ? `The physician's existing categories (reuse one for an "other" document when it fits): ${categories.map(c => `"${c}"`).join(", ")}.\n` : ""}IMPORTANT: the "name" field is a DISPLAY LABEL describing the credential itself (e.g. "CO Medical License", "DEA Registration", "MMR Vaccination", "DO Diploma - PCOM") — NEVER the physician's own name. Do not put a person's name in "name".`;

// A conference transcript lists many sessions under one certificate. Sent as
// its own system part so SYSTEM_PROMPT keeps its exact text (the MD and DO
// goldens hash it). validateResponse checks every session it returns.
export const MAX_SCAN_SESSIONS = 60;
export const MAX_SCAN_SESSION_TITLE = 120;
export const CME_SESSIONS_PROMPT = `CME SESSIONS. When a "cme" document lists individual sessions, lectures or activities with their own titles (a conference transcript, a meeting agenda with credit per session), ALSO return extracted.sessions: an array with one object per listed session, in the order printed: { "title": the session title as printed, cut to its first ${MAX_SCAN_SESSION_TITLE} characters, "hours": the credit printed for that session as a number (omit when none is printed), "topics": an array of values from the topics list above that the session title itself clearly names, or [] }. Do not skip, merge or summarise sessions, but list at most ${MAX_SCAN_SESSIONS}: when the document lists more than ${MAX_SCAN_SESSIONS}, stop after the first ${MAX_SCAN_SESSIONS} and also return "sessionsTruncated": true inside extracted. A session's topics belong on that session only: leave them out of the top-level "topics" unless the activity as a whole is about that topic. When the document lists no separate sessions, omit "sessions".`;

export const SESSIONS_TRUNCATED_NOTE = `Only the first ${MAX_SCAN_SESSIONS} sessions were read for topic suggestions.`;
export const SESSIONS_SKIPPED_NOTE = "This document was too long to list its sessions, so no per-session topic suggestions were made.";

const capSessionTitle = (s) => (s && typeof s === "object" && typeof s.title === "string" && s.title.length > MAX_SCAN_SESSION_TITLE
  ? { ...s, title: s.title.slice(0, MAX_SCAN_SESSION_TITLE) }
  : s);
const appendNote = (notes, line) => {
  const base = typeof notes === "string" ? notes.trim() : "";
  if (base.includes(line)) return base;
  return base ? `${base} ${line}` : line;
};

/**
 * Whether a scan asks for the CME sessions list. A caller that already knows
 * the document is not CME (a receipt, a licence) leaves it out; a CME scan or
 * one whose type is not known yet (the model classifies it) keeps it.
 * @param {string | null | undefined} expectedType
 */
export const wantsSessions = (expectedType) => expectedType == null || expectedType === "" || expectedType === "cme";

/** True when Gemini stopped at the output cap (geminiResponseText throws on it). */
export const isCutOffReply = (data) => data?.candidates?.[0]?.finishReason === "MAX_TOKENS";

// What the model is told alongside the file. Kept word for word from the
// analyzers that used to spell them out inline.
export const SCAN_IMAGE_TEXT = "Analyze this document (a medical credential or an expense receipt). Return only JSON.";
export const scanPdfText = (degreeType) => `Analyze this document (a medical credential or an expense receipt)${degreeType ? ` for a ${degreeType}` : ""}. Return ONLY JSON.`;

/**
 * The generateContent body for one credential scan. `parts` is the file (an
 * inlineData part, or the extracted text) followed by the instruction text.
 * @param {{ degreeType?: string, categories?: Array<string | { name?: string }>, parts: object[], expectedType?: string | null, sessions?: boolean }} input
 */
export function scanRequestBody({ degreeType, categories = [], parts, expectedType, sessions = wantsSessions(expectedType) }) {
  const system = [{ text: SYSTEM_PROMPT(degreeType, categoryHints(categories)) }];
  if (sessions) system.push({ text: CME_SESSIONS_PROMPT });
  return {
    systemInstruction: { parts: system },
    contents: [{ parts }],
    generationConfig: geminiJsonConfig(8192),
  };
}

/**
 * One scan with the cut-off fallback. `send(body)` posts the request and
 * resolves to the parsed Gemini reply (the caller handles HTTP errors). When
 * the reply was cut off while the sessions list was asked for, the scan is
 * sent once more without it, so a long transcript still files as it did
 * before sessions existed; that result carries sessionsSkipped and a note.
 * Resolves to validateResponse's result (null when no type was read).
 * @param {(body: object) => Promise<object>} send
 * @param {{ degreeType?: string, categories?: Array<string | { name?: string }>, parts: object[], expectedType?: string | null }} input
 */
export async function scanWithSessionsFallback(send, { degreeType, categories = [], parts, expectedType } = {}) {
  const sessions = wantsSessions(expectedType);
  const first = await send(scanRequestBody({ degreeType, categories, parts, sessions }));
  if (!(sessions && isCutOffReply(first))) return validateResponse(parseModelJson(first));
  const second = await send(scanRequestBody({ degreeType, categories, parts, sessions: false }));
  const result = validateResponse(parseModelJson(second));
  if (result && result.documentType === "cme") {
    result.sessionsSkipped = true;
    result.notes = appendNote(result.notes, SESSIONS_SKIPPED_NOTE);
  }
  return result;
}
