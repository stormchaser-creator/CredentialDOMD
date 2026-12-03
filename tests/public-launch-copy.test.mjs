import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderHelp } from '../scripts/build-help.mjs';
import { loadVideoCatalog } from '../scripts/help-videos.mjs';
import { fileURLToPath } from 'node:url';
import { renderPublicLaunch, publicLaunchHelp } from '../scripts/public-launch-render.mjs';
import { PUBLIC_LAUNCH_MODE } from '../src/content/publicLaunch.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const off = { enabled: false, signupHref: null };

for (const page of ['index', 'locums']) {
  test(`${page}: explicit OFF template keeps future paid invitation and earlier promises distinct`, async () => {
    const source = await read(`landing/${page}.html`);
    const html = renderPublicLaunch(source, page === 'index' ? 'home' : 'locums', off);
    assert.equal(html, source);
    // The unified home page (2026-11-15) has no launch template: off mode
    // leaves its bytes alone. The waitlist was retired 2026-11-20, so the
    // locums source has no waitlist form or wording left for off mode to show.
    if (page === 'index') return;
    assert.doesNotMatch(html, /waitlist|wl-form|wl-msg|href="#beta"|\/#join/i);
    assert.match(html, /card required at checkout/i);
    assert.match(html, /earlier free-beta wording receive 30 days free with no card/);
    assert.match(html, /there is no automatic charge/i);
    assert.match(html, /keep Credential and Practice free for life/);
    assert.match(html, /Requesting a guide or giving an email address for a resource, or an account that was created but never active before launch, does not qualify/);
    assert.doesNotMatch(html, /Free invite-only beta|Free beta[,.]|Request beta access|No card is required for beta access|invite beta is free/i);
    const meta = [...html.matchAll(/<meta\b[^>]*>/g)].map(match => match[0]).join('\n');
    assert.doesNotMatch(meta, /free beta|no card/i);
  });
  test(`${page}: production copy offers capped $99 founding signup and preserves protected earlier promises`, async () => {
    assert.equal(PUBLIC_LAUNCH_MODE.enabled, true);
    const html = renderPublicLaunch(await read(`landing/${page}.html`), page === 'index' ? 'home' : 'locums');
    assert.match(html, /href="\/app\/"/);
    assert.match(html, /card (?:is )?required at checkout/i);
    if (page === 'index') {
      // Owner decisions 2026-11-13 and 2026-11-15: the home page shows only the
      // $99 Founding Credential while Founder spots remain, and says "Sign up today".
      assert.match(html, />Sign up today<\/a>/);
      assert.doesNotMatch(html, /Create your account/);
      assert.match(html, /Founding Credential membership is \$99 a year while Founder spots last and includes both Credential and Practice/);
    } else {
      // Owner, 2026-11-16: every page says "Sign up" or "Sign up today".
      assert.match(html, />Sign up today<\/a>/);
      assert.match(html, />Sign up<\/a>/);
      assert.match(html, />Log in<\/a>/);
      assert.doesNotMatch(html, /Create your account|>Sign in</);
      assert.match(html, /Founding Credential is \$99\/year while Founder spots last/);
      assert.match(html, /<meta name="description" content="[^"]*\$99\/yr Founding Credential while spots last\. Early release; card required at checkout\.">/);
    }
    assert.match(html, /30 days free with no card, starting when they first activate their account with a verified email address/);
    assert.match(html, /signing in again does not restart those 30 days/);
    assert.match(html, /opt in to \$99\/year Credential during the beta by adding a card and explicitly agreeing to the annual subscription/);
    assert.match(html, /first charge is scheduled for your original beta end date, when your paid year starts/);
    assert.match(html, /same account and saved records/);
    assert.match(html, /If you never opt in, there is no automatic charge and nothing to cancel/);
    assert.match(html, /full refund of your most recent annual membership payment, including a renewal payment, at any time/);
    assert.match(html, /no request deadline or prorating/);
    assert.match(html, /not all payments from past years/);
    // Owner decision 2026-09-28: founding members keep Practice while members; later phases keep the trial.
    assert.match(html, /Founding Credential members have Practice included for as long as their membership stays active\./);
    assert.doesNotMatch(html, /Existing Credential members should contact support/);
    if (page === 'index') {
      // In the card that stays hidden until a validated reply says founding is over.
      assert.match(html, /Early bird and standard Credential members receive a separate 30 day Practice trial/);
      assert.match(html, /continuing Practice requires an explicit purchase/);
      assert.match(html, /Early bird and standard members who want Practice after the trial can contact support@credentialdomd.com to review options/);
      assert.match(html, /no change or charge will occur without their agreement/);
      assert.match(html, /Practice records remain available to read and export/);
    } else {
      assert.doesNotMatch(html, /early bird/i, 'no later plan on /locums while founding lasts');
    }
    assert.match(html, /keep Credential and Practice free for life/);
    assert.match(html, /Requesting a guide or giving an email address for a resource, or an account that was created but never active before launch, does not qualify/);
    assert.doesNotMatch(html, /waitlist/i);
    assert.doesNotMatch(html.replace(/<script type="module"[^>]*><\/script>/, ''), /\$\s?(?:149|199|245)\b/, 'no later price is printed while founding lasts');
    assert.doesNotMatch(html, /Checkout is not open|invitation will confirm eligibility|<form\b[^>]*class="[^"]*wl-form/i);
    assert.doesNotMatch(html, /Founding invitations/i);
  });
}
test('locums visible cost answer and FAQ structured data are identical', async () => {
  const html = await read('landing/locums.html');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));
  const faq = blocks.find(block => block['@type'] === 'FAQPage');
  assert.ok(faq);
  const cost = faq.mainEntity.find(entry => entry.name === 'What does it cost?').acceptedAnswer.text;
  assert.equal(html.split(cost).length - 1, 2, 'Cost answer must appear once in JSON-LD and once visibly');
  assert.match(cost, /earlier free-beta wording/);
  assert.match(cost, /card at checkout/);
  assert.doesNotMatch(cost, /waitlist/i);
});
test('OFF help fixture is unchanged and production help presents verified beta and the Founding Credential\'s Practice', async () => {
  const help = JSON.parse(await read('public/knowledge/credentialdo-help.json'));
  const html = await read('landing/help.html');
  const videos = await loadVideoCatalog(root);
  assert.equal(renderHelp(help, videos), html);
  assert.strictEqual(publicLaunchHelp(help, off), help);
  assert.equal(renderPublicLaunch(html, 'help', off), html);
  const availability = help.articles.find(article => article.id === 'locum-contract').availability;
  assert.match(availability, /existing invited beta users/);
  assert.match(availability, /new paid Credential members/);
  assert.match(availability, /Earlier free-beta signups/);
  assert.doesNotMatch(html, /waitlist|\/#join/i);
  assert.doesNotMatch(html, /Free invite-only beta/);
  const activeHelp = publicLaunchHelp(help);
  const active = renderPublicLaunch(renderHelp(activeHelp, videos), 'help');
  assert.match(activeHelp.articles.find(article => article.id === 'locum-contract').availability, /first activate their account with a verified email address/);
  assert.match(active, /href="\/app\/"/);
  assert.match(active, /Founding Credential members have Practice included for as long as their membership stays active\./);
  assert.doesNotMatch(active, /early bird|\$\s?(?:149|199|245)\b|Create your account/i);
  assert.match(active, /most recent annual membership payment, including a renewal payment, at any time/);
  assert.match(active, /Request through Get help in the app or support@credentialdomd.com/);
  assert.doesNotMatch(active, /An invited, signed-in account|new invited physicians/);
  assert.match(active, /signed-in account with active Credential access/);
  assert.doesNotMatch(active, /Card required at future paid checkout|Their invitation will confirm/);
});

test('app metadata and security label remain factual in either launch mode', async () => {
  const app = await read('index.html');
  const security = await read('landing/security.html');
  assert.match(app, /Organize medical licenses, DEA registrations, CME, and professional documents/);
  assert.match(security, /Updated September 18, 2026 &middot; Physician credential management/);
  for (const html of [app, security]) assert.doesNotMatch(html, /Invite-only beta|billing is off/i);
});
