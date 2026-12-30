import { PUBLIC_LAUNCH_MODE, publicLaunchPresentation, FOUNDING_AVAILABILITY, FOUNDING_RATE_LOCK } from '../src/content/publicLaunch.mjs';
import { SIGNUP_VALUE_LINE } from '../src/content/membershipCopy.js';

const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
/**
 * The page with every founding offer sentence in its visible text wrapped in
 * the span public/membership-offer.js repaints for the live phase (BILL-004):
 * the availability sentence (plans subtitle, home FAQ, membership cards,
 * footers, help notes), the home FAQ's rate lock (its leading space inside,
 * so a phase with no lock leaves no double space) and the founding rate
 * paragraph. Only text between tags in the body changes, never a tag, an
 * attribute or a script, and text already inside its span is left alone. The
 * static words are unchanged; the markers are all that is added.
 */
export function markLiveOffer(html, view) {
  const marks = [[escapeHtml(FOUNDING_AVAILABILITY), 'data-membership-availability'],
    [escapeHtml(` ${FOUNDING_RATE_LOCK}`), 'data-membership-rate-lock'], [escapeHtml(view.foundingRate), 'data-membership-rate']];
  const body = html.search(/<body\b/);
  if (body < 0) return html;
  const tokens = html.slice(body).split(/(<script\b[\s\S]*?<\/script>|<!--[\s\S]*?-->|<[^>]+>)/);
  for (let i = 0; i < tokens.length; i += 2) {
    const opened = i > 0 ? tokens[i - 1] : '';
    for (const [sentence, attribute] of marks) {
      if (!tokens[i].includes(sentence) || opened === `<span ${attribute}>`) continue;
      tokens[i] = tokens[i].split(sentence).join(`<span ${attribute}>${sentence}</span>`);
    }
  }
  return html.slice(0, body) + tokens.join('');
}
export function publicMembershipEndpoint(supabaseUrl) {
  if (!supabaseUrl) return null;
  const url = new URL(supabaseUrl);
  if (url.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname)
    || url.port || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw Error('Public offer status requires the reviewed Supabase origin');
  }
  return `${url.origin}/functions/v1/public-membership-offer`;
}
// The Founding Credential only (owner, 2026-11-16): no later price, package or trial
// is printed while founding lasts.
export const publicLaunchCostAnswer = view => [view.availability, view.foundingRate, view.promisedBeta,
  view.foundingPractice, view.lifetimeException, view.refundGuarantee].join(' ');

export function publicLaunchHelp(help, mode = PUBLIC_LAUNCH_MODE) {
  if (!mode.enabled) return help;
  const view = publicLaunchPresentation(mode);
  const copy = structuredClone(help);
  const setup = copy.articles.find(article => article.id === 'first-license');
  if (!setup) throw Error('Missing signup availability in public help');
  setup.audience = ['physicians with active Credential access'];
  setup.availability = 'A signed-in account with active Credential access. NPI lookup needs a connection.';
  setup.notes.push(view.availability);
  const practice = copy.articles.find(article => article.id === 'locum-contract');
  if (!practice) throw Error('Missing Practice availability in public help');
  practice.availability = [view.foundingPractice, view.promisedBeta, view.lifetimeException].join(' ');
  const support = copy.articles.find(article => article.id === 'get-help');
  if (!support || !Array.isArray(support.notes)) throw Error('Missing refund request location in public help');
  support.notes.push(view.refundGuarantee);
  return copy;
}

function navigation(fallback, view) {
  const anchor = fallback.match(/^(\s*)<a\b([^>]*)>([\s\S]*?)<\/a>(\s*)$/);
  if (!anchor) throw Error('A launch CTA slot must contain exactly one anchor');
  const attrs = anchor[2].replace(/\s+href="[^"]*"/, '').replace(/\s+aria-label="[^"]*"/, '');
  const icon = anchor[3].match(/<svg\b[\s\S]*?<\/svg>/)?.[0] || '';
  if (/\bdata-public-offer-link\b/.test(attrs)) return `${anchor[1]}<a${attrs} href="#planned-pricing"><span data-membership-review-action>See membership plans</span>${icon ? ` ${icon}` : ''}</a>${anchor[4]}`;
  // Header and footer links say "Sign up"; a button says "Sign up today".
  // Printed as plain text, like the home page's links: the live offer script
  // has nothing to repaint here, so no other label can replace it.
  const button = /\bclass="[^"]*\b(?:btn-primary|cta-button|button)\b/.test(attrs) && !/\bnav-cta\b/.test(attrs);
  return `${anchor[1]}<a${attrs} href="${escapeHtml(view.primaryAction.href)}">${escapeHtml(button ? view.primaryAction.label : view.primaryAction.shortLabel)}${icon ? ` ${icon}` : ''}</a>${anchor[4]}`;
}

// The locums page's signup button (it was a waitlist form until 2026-11-20).
// The slot keeps its wrapper's id and style; the button is the mode's.
function signupButton(fallback, view) {
  const box = fallback.match(/^\s*<div\b([^>]*)>\s*<a\b[^>]*\bclass="btn-primary"[^>]*>[\s\S]*?<\/a>\s*<\/div>\s*$/);
  if (!box) throw Error('A signup button slot must contain one div with one btn-primary link');
  const id = box[1].match(/\bid="([^"]*)"/)?.[1];
  const style = box[1].match(/\bstyle="([^"]*)"/)?.[1];
  if (/\bdata-public-offer-link\b/.test(box[1])) return `<div${id ? ` id="${escapeHtml(id)}"` : ''}${style ? ` style="${escapeHtml(style)}"` : ''}><a class="btn-primary" href="#planned-pricing" style="padding:15px 24px;font-size:16px;text-align:center;"><span data-membership-review-action>See membership plans</span></a></div>`;
  return `<div${id ? ` id="${escapeHtml(id)}"` : ''}${style ? ` style="${escapeHtml(style)}"` : ''}><a class="btn-primary" href="${escapeHtml(view.primaryAction.href)}" style="padding:15px 24px;font-size:16px;text-align:center;">${escapeHtml(view.primaryAction.label)}</a></div>`;
}

const SIGNUP_NOTE = 'Card required at checkout. No-hassle 100% money-back guarantee: a full refund of your most recent annual payment, at any time.';

// The home page's own sign up links (unified home, 2026-11-15): the label is
// the page's ("Sign up today", "Sign up"); only the destination is the mode's.
function signupLink(fallback, view) {
  const anchor = fallback.match(/^(\s*)<a\b([^>]*)>(Sign up(?: today)?)<\/a>(\s*)$/);
  if (!anchor || !/\shref="[^"]*"/.test(anchor[2])) throw Error('A signup link slot must contain exactly one "Sign up" or "Sign up today" anchor');
  return `${anchor[1]}<a${anchor[2].replace(/\shref="[^"]*"/, ` href="${escapeHtml(view.primaryAction.href)}"`)}>${anchor[3]}</a>${anchor[4]}`;
}

/**
 * The unified home page is printed in the Founder state: one $99 plan, every
 * signup link "Sign up today" (header "Sign up" and "Log in"). A later price
 * may only arrive from the live
 * offer (public/membership-offer.js fills the hidden data-after-founders
 * elements); it must never be printed into the page.
 */
export function assertFounderHome(html) {
  const visible = html.replace(/<script\b[\s\S]*?<\/script>/gi, m => /type="application\/ld\+json"/.test(m) ? m : '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<!--[^]*?-->/g, '');
  const banned = visible.match(/create (?:your |an )?account|\$\s?(?:149|199|245)\b|\bMDs,? (?:and )?DOs\b/i)
    // Credential plurals keep a lowercase s ("DOs", never "DOS").
    || visible.match(/\b(?:DOS|MDS|NPS|PAS)\b/) || visible.match(/text-transform:\s*uppercase/i);
  if (banned) throw Error(`Founder home page must not print: ${banned[0]}`);
  if (!visible.includes('DOs, MDs, NPs and PAs')) throw Error('Founder home page must name DOs, MDs, NPs and PAs');
  for (const [, attrs, label] of visible.matchAll(/<a\b([^>]*)>\s*(Sign up today|Sign up|Log in)\s*<\/a>/g)) {
    if (!/\shref="\/(?:app|signup|join)\/(?:\?start=signup)?"/.test(attrs)) throw Error(`Founder home page ${label} link must open the app`);
  }
  if (!/>Sign up today<\/a>/.test(visible) || !/>Sign up<\/a>/.test(visible) || !/>Log in<\/a>/.test(visible)) throw Error('Founder home page needs Sign up today, Sign up and Log in links');
  return html;
}

const minimumSlots = {
  home: { 'signup-link': 6, 'early-release': 1, participation: 1, 'promised-beta': 1, 'lifetime-exception': 1, 'practice-trial': 1, 'refund-guarantee': 1 },
  locums: { cta: 2, 'signup-button': 2, 'early-release': 1, participation: 1, 'faq-cost': 1, 'faq-json': 1, 'signup-heading': 1, 'signup-eyebrow': 2, 'signup-card-heading': 1, 'refund-guarantee': 1 },
  help: { cta: 1, 'early-release': 1, participation: 1 },
  cme: { cta: 1, 'early-release': 1, participation: 1 },
  // Three guide forms since the renewal reminder replaced the hero's (2026-12-03).
  'state-guides': { cta: 4, 'guide-note': 3, 'guide-offer': 1, 'early-release': 1, participation: 1 },
  'state-index': { cta: 4, 'early-release': 1, participation: 1 },
  // The physician assistant and nurse practitioner guides (scripts/build-profession-guides.mjs).
  'profession-guides': { cta: 4, 'guide-offer': 1, 'early-release': 1, participation: 1 },
  'watch-pages': { cta: 1, 'early-release': 1, participation: 1 },
  'legal-navigation': { cta: 1 },
};

/** What one marketing slot prints on `surface` in an enabled mode. */
export function renderLaunchSlot(slot, fallback, surface, view) {
  const homeFaq = [
    { name: 'Can I sign up now?', text: `Yes. Membership is open now. ${view.availability} ${FOUNDING_RATE_LOCK}` },
    { name: 'Can my practice manager use this for our whole group?', text: view.teamAvailability },
  ];
  if (fallback.includes('<!-- public-launch:')) throw Error('Nested public launch slots are not allowed');
  if (slot === 'cta') return navigation(fallback, view);
  if (slot === 'signup-link') return signupLink(fallback, view);
  if (slot === 'signup-button') return signupButton(fallback, view);
  if (slot === 'hero-offer') return `<div style="margin:20px 0;padding:18px 20px;border:1px solid var(--emerald);border-radius:14px;background:var(--emerald-glow);"><p data-membership-hero-headline style="font-size:23px;font-weight:750;line-height:1.3;margin:0 0 8px;">${escapeHtml(view.foundingOffer)}</p>`
    + '<p data-membership-hero-note style="font-size:14px;line-height:1.5;margin:0;">The founding annual rate stays locked for life while membership remains active.</p></div>'
    // The signup button right under the offer (signup review 2026-10-07: a
    // phone's first screen of the home page had no way to sign up; the
    // first signup button was 16,000 px down). The same button and
    // guarantee sentence as every other signup button (33363fee).
    + (surface === 'home' ? `<div data-hero-signup style="margin:0 0 20px;"><a class="btn-primary" href="${escapeHtml(view.primaryAction.href)}" style="display:inline-block;padding:15px 24px;font-size:16px;text-align:center;">${escapeHtml(view.primaryAction.label)}</a>`
      + `<p style="font-size:12.5px;line-height:1.5;margin:10px 0 0;color:var(--text-secondary);">${escapeHtml(SIGNUP_NOTE)}</p></div>` : '');
  // Same approved strings and data attributes as the home hero, so membership-offer.js
  // repaints this block when the live phase changes. No new claims, no new price.
  if (slot === 'guide-offer') return '<div class="guide-offer" style="margin:18px 0 0;padding:18px 20px;border:1px solid var(--emerald);border-radius:14px;background:var(--emerald-glow);max-width:600px;">'
    // What it is comes before what it costs (2026-12-30): a reader from a search
    // engine has never heard of us, and the box opened with a plan name.
    + '<p style="font-size:19px;font-weight:750;line-height:1.3;margin:0 0 6px;">Track your licenses, DEA, boards and CME in one place</p>'
    + `<p style="font-size:14.5px;line-height:1.55;margin:0 0 8px;color:var(--text-secondary);">CredentialDOMD ${escapeHtml(SIGNUP_VALUE_LINE.charAt(0).toLowerCase() + SIGNUP_VALUE_LINE.slice(1))}</p>`
    + `<p data-membership-hero-headline style="font-size:15px;font-weight:700;line-height:1.4;margin:0 0 4px;">${escapeHtml(view.foundingOffer)}</p>`
    + '<p data-membership-hero-note style="font-size:13.5px;line-height:1.5;margin:0 0 14px;color:var(--text-secondary);">The founding annual rate stays locked for life while membership remains active.</p>'
    + `<a href="${escapeHtml(view.primaryAction.href)}" style="display:inline-block;background:var(--emerald);color:#0d0d1a;border-radius:10px;padding:12px 22px;font-weight:700;font-size:15px;text-decoration:none;">${escapeHtml(view.primaryAction.label)}</a>`
    + '<a href="/#app" style="display:inline-block;margin-left:14px;padding:12px 0;font-size:14.5px;font-weight:600;">See the app</a>'
    // Every signup button states the guarantee (33363fee). Same sentence, one source.
    + `<p style="font-size:12.5px;line-height:1.5;margin:10px 0 0;color:var(--text-secondary);">${escapeHtml(SIGNUP_NOTE)}</p>`
    + '</div>';
  if (slot === 'guide-note') return `<p class="guide-choice-sub">${escapeHtml(view.guideCapture.note)} <a href="${escapeHtml(view.primaryAction.href)}">${escapeHtml(view.primaryAction.shortLabel)}</a></p>`;
  if (slot === 'home-faq-json') {
    const schema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: homeFaq.map(answer => ({
      '@type': 'Question', name: answer.name, acceptedAnswer: { '@type': 'Answer', text: answer.text },
    })) };
    return `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`;
  }
  if (slot === 'faq-json') {
    const match = fallback.match(/^(\s*<script type="application\/ld\+json">)([\s\S]*?)(<\/script>\s*)$/);
    if (!match) throw Error('Missing launch FAQ JSON-LD');
    const json = JSON.parse(match[2]);
    const cost = json.mainEntity?.find(q => q.name === 'What does it cost?');
    if (!cost?.acceptedAnswer) throw Error('Missing launch price question');
    cost.acceptedAnswer.text = publicLaunchCostAnswer(view);
    return `${match[1]}\n${JSON.stringify(json, null, 2).replace(/</g, '\\u003c')}\n${match[3]}`;
  }
  if (slot === 'faq-cost') return escapeHtml(publicLaunchCostAnswer(view));
  if (slot === 'meta') return fallback.replace(/Membership opens by invitation\.|Paid membership opens by invitation; card required at checkout\./g, '$99/yr Founding Credential while spots last. Early release; card required at checkout.');
  if (slot === 'founding-price') return `<b data-membership-price>${escapeHtml(view.publicPrice)}</b><span data-membership-price-label>${escapeHtml(view.publicPriceLabel)}</span>`;
  // A later phase replaces this paragraph (membership-offer.js), so a later
  // rate never keeps the founding "Practice included" line.
  if (slot === 'founding-rate') return `<span data-membership-rate>${escapeHtml(view.foundingRate)}</span>`;
  // The guarantee covers every membership, so it stands on its own line
  // instead of inside the Credential + Practice card.
  if (slot === 'refund-guarantee') return surface === 'home'
    ? `<p>${escapeHtml(view.refundGuarantee)}</p>`
    : `<p style="margin-bottom: 16px;">${escapeHtml(view.refundGuarantee)}</p>`;
  if (slot === 'brand') return fallback.replace(/Credential<span>(?:DoMD|DOMD)<\/span>/g, 'Credential<span>DOMD</span>').replace(/\bCredential(?:DOMD|DoMD|DO)\b/g, view.brand);
  const text = {
    'availability': view.availability,
    'faq-availability': homeFaq[0].text,
    'faq-teams': homeFaq[1].text,
    'invitation-copy': view.availability,
    'signup-heading': view.signupHeading,
    'signup-eyebrow': 'Membership',
    'signup-card-heading': 'Membership is open',
    'signup-note': SIGNUP_NOTE,
    'signup-label': view.primaryAction.label,
    'signup-trust': 'Early release · Card required at checkout',
    'founding-headline': view.publicRateHeadline,
    // The home page prints the later members' trial inside its hidden
    // after-founders card; every other page states the Founding Credential's alone.
    'practice-trial': surface === 'home' ? view.practiceTrial : view.foundingPractice,
    'promised-beta': view.promisedBeta,
    'lifetime-exception': view.lifetimeException,
    'early-release': view.earlyRelease,
    'participation': view.founderParticipation,
    'footer-mode': `${view.brand} · Early release. ${view.availability}`,
    'guide-product': 'Use CredentialDOMD to organize your saved licenses, renewal dates and CME alongside your professional documents. Review your records and confirm requirements with the licensing board.',
  }[slot];
  if (text === undefined) throw Error(`Unknown public launch slot: ${slot}`);
  if (slot === 'signup-heading') return `<span data-membership-heading>${escapeHtml(text)}</span>`;
  if (slot === 'founding-headline') return `<span data-membership-headline>${escapeHtml(text)}</span>`;
  // The home page's status line has its own attribute: membership-offer.js
  // gives it the same facts in the site's "sign up" wording.
  return escapeHtml(text) + (slot === 'early-release' ? ` <span data-${surface === 'home' ? 'home' : 'membership'}-status role="status" aria-live="polite">Your offer is confirmed before payment. Your account opens when payment completes, with our 100% money back guarantee.</span>` : '');
}

/** Only explicit marketing slots change. Off mode is byte-for-byte unchanged. */
export function renderPublicLaunch(html, surface, mode = PUBLIC_LAUNCH_MODE, { offerEndpoint = null } = {}) {
  const view = publicLaunchPresentation(mode);
  if (!mode.enabled) return html;
  if (!minimumSlots[surface]) throw Error(`Unknown public launch surface: ${surface}`);
  const counts = {};
  const output = html.replace(/<!-- public-launch:([a-z-]+) -->([\s\S]*?)<!-- \/public-launch:\1 -->/g, (_whole, slot, fallback) => {
    counts[slot] = (counts[slot] || 0) + 1;
    return renderLaunchSlot(slot, fallback, surface, view);
  });
  for (const [slot, count] of Object.entries(minimumSlots[surface])) {
    if ((counts[slot] || 0) < count) throw Error(`Incomplete ${surface} migration: ${slot} needs ${count} slots`);
  }
  if (output.includes('<!-- public-launch:')) throw Error(`Unrendered launch slot in ${surface}`);
  const visible = output.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<!--[^]*?-->/g, '').replace(/<[^>]+>/g, ' ');
  // Inspect structured answers too: stripping scripts alone misses stale FAQ offers.
  const structured = [...output.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => JSON.stringify(JSON.parse(match[1]))).join(' ');
  const stale = `${visible} ${structured}`.match(/join (?:the )?(?:waitlist|list)|request (?:beta|early) access|get early access|free during beta|invite.only beta|checkout is not open|billing is off|field testing right now|early access opens to (?:the )?waitlist|waitlist first,? in order|leave your email above|when your spot is ready|earliest names on the list|join the early.access list and mention your group size|practices get priority onboarding|after individual early access opens|founding invitations|invited, signed.in account|new invited physicians/i);
  if (stale) {
    throw Error(`Unmigrated public launch wording in ${surface}: ${stale[0]}`);
  }
  if (/<form\b[^>]*class="[^"]*\bwl-form\b/.test(output) || /<fieldset\b[^>]*class="[^"]*\bguide-choice\b/.test(output)) {
    throw Error(`Unmigrated waitlist form/consent in ${surface}`);
  }
  if (surface === 'home') assertFounderHome(output);
  // Every surface, not only the home page (owner, 2026-11-16): while founding
  // lasts the site names one plan, and its links say "Sign up", "Sign up
  // today" or "Log in". A state's own licence fee range ("$149-$1,206" on
  // the state index) is not our price.
  const foreign = `${visible} ${structured}`.match(/create your account|\$\s?(?:149|199|245)\b(?!\s*(?:[-\u2013]|&ndash;)\s*\$)/i)
    // The Terms keep their trial paragraph word for word, and the home page
    // keeps it in the card that stays hidden until founding ends; neither names a price.
    || (!['legal-navigation', 'home'].includes(surface) && visible.match(/early[ -]bird/i));
  if (foreign) throw Error(`Founder site must not print in ${surface}: ${foreign[0]}`);
  return markLiveOffer(output, view).replace(/<html\b/, '<html data-public-launch="founding-signup"')
    // A page whose policy already allows its own origin (the CME page, for
    // the visit beacon, scripts/visit-beacon.mjs) keeps it beside the offer endpoint.
    .replace(/connect-src '(none|self)'/, (whole, kept) => offerEndpoint ? `connect-src ${kept === 'self' ? "'self' " : ''}${escapeHtml(offerEndpoint)}` : whole)
    .replace('</body>', `<script type="module" src="/membership-offer.js"${offerEndpoint ? ` data-membership-endpoint="${escapeHtml(offerEndpoint)}"` : ''}></script>\n</body>`);
}
