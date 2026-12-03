import { publicLaunchPresentation } from "./publicLaunch.mjs";
const view = publicLaunchPresentation();

// Public policy describes the launch offer. Account labels still depend on
// trusted entitlements; this copy never grants access or starts a trial.
export const MEMBERSHIP_COPY = Object.freeze({
  foundingHeadline: view.publicRateHeadline,
  // Shown while the offer is founding, so it states the $99 founding rate only
  // (owner, 2026-11-16: no later price appears during founding).
  credentialPrices: view.foundingRate,
  rateLock: "The founding and early bird annual rates stay the same while membership remains continuously active.",
  fullPackage: view.fullPackage,
  // The $245 offer on the membership screen, which shows it only once this
  // account's own offer is no longer founding: no founding sentence here.
  bundleOffer: view.bundleOffer,
  practiceTrial: view.practiceTrial,
  foundingOffer: view.foundingOffer,
  // Shown in place of the $245 offer while this account's offer is founding.
  bundleDuringFounding: "Founding Credential already includes Practice for as long as your membership stays active, so Credential + Practice is not offered separately while founding places remain.",
  // A paid founding member's own membership, on Profile & settings.
  foundingPracticeIncluded: "Practice is included for as long as this membership stays active.",
  lifetimePolicy: view.lifetimeException,
  promisedBeta: view.promisedBeta,
  availability: "Open More > Profile & settings and review your membership offer under Your membership. Founding Credential is $99/year while Founder spots last. Availability is confirmed before payment; viewing an offer does not reserve a place. Paid membership requires a card at checkout and your explicit agreement. You keep the same account and saved records.",
  refundGuarantee: view.refundGuarantee,
  // The terms the offer and the welcome email state (WELCOME_MONEY_BACK),
  // beside Cancel and get a refund. A test holds the three equal.
  refundTerms: "100% no-hassle money-back guarantee on your most recent annual membership payment, including renewals.",
  billingOff: "Billing is off; no payment is collected.",
  // After "Contact support about adding Practice", wherever it is offered
  // (Profile & settings, the app-wide notice, the Practice archive).
  practiceSupportReview: "We will review the options and charges with you before any billing change.",
  // Lifetime access, on the membership card and More > Cancel Subscription.
  lifetimeProtected: "Your lifetime access is protected. No payment is required for those features.",
  // A paid membership whose renewal card was declined (past_due, unpaid).
  renewalPaymentFailed: "Your renewal payment did not go through. Update your card to restore editing. Your saved records stay available to read and export.",
});

// The line under the price on the sign-up page: what membership does for a
// renewal. Every clause is a shipped feature: the record sections, CME checked
// against the member's state rules (51 states, MD/DO, PA and NP), and the
// reminder email before a dated record expires (send-reminders). A CME
// shortfall is shown in the app, not emailed, so the line does not claim it.
export const SIGNUP_VALUE_LINE = "Keeps your licenses, DEA, board certification and CME in one place, checks your CME against your state's rules, and emails you before a license, registration or certification expires.";
