import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Owner, 2026-12-16: "i dont see where my cme panels are ... i want them as
// links from the credential pages, home page should be for what is due". Home
// had stopped listing finished CME, and a phone kept the state and board cards
// behind an unlit "Compliance" button on CME Credits.

const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const app = read('src/App.jsx'), cme = read('src/components/features/CMESection.jsx');

test('Credentials lists CME Progress, ahead of CME Credits on both lists', () => {
  assert.match(app, /\{ id: "cmeProgress", label: "CME Progress",[^}]*pin: true \},\s*\{ id: "cme", label: "CME Credits"/);
  assert.match(app, /sort\(\(a, b\) => \(b\.pin \|\|/, 'the phone list does not sink it for having no count');
  assert.match(app, /sub === "cmeProgress" \|\| sub\?\.startsWith\("cmeProgress:"\)\) return <CMESection key="cmeProgress" view="progress"/);
});

test('a license and a board certification link to their own card', () => {
  assert.match(app, /\{cmeProgressLink\(item\)\}/);
  assert.match(app, /setSubPage\(`cmeProgress:\$\{board \? "board" : card\.key \?\? card\.st\}`\)/);
  assert.match(cme, /data-cme-card=\{key \?\? st\}/);
  assert.ok(cme.includes('data-cme-card="board"'));
});

test('the progress page always shows the cards; a phone log links to it', () => {
  assert.match(cme, /const showCompliance = progressView \|\| cardsOpen;/);
  assert.match(cme, /navigate\("credentials", progressView \? "cme" : "cmeProgress"\)/);
  assert.doesNotMatch(cme, />Compliance<\/button>/);
});

test('search hits for board steps and state deadlines open the cards', () => {
  const s = read('src/components/features/HomeSearch.jsx');
  for (const key of ['stateDeadlines', 'boardSteps']) assert.match(s, new RegExp(`key: "${key}"[^}]*sub: "cmeProgress"`));
});

test('the link shows only where its card exists, and the progress page opens no Add form', () => {
  assert.match(app, /if \(!boardComps\.some\(b => !b\.followsParent\)\) return null;/);
  assert.match(app, /if \(!card\) return null;/);
  assert.match(cme, /useDeskAddShortcut\(progressView \? null : openAdd\)/);
  assert.match(cme, /plain: !progressView && /);
});

test('help names the page that exists', () => {
  assert.doesNotMatch(read('public/knowledge/credentialdo-help.json') + read('landing/help.html'), /choose Compliance/);
});
