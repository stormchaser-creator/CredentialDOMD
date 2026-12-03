// Home is about what needs to be done (owner, 2026-12-03: "CME should only
// show up on the home page if it needs attention"). A DO holds Colorado,
// whose CME is fully met, and Wisconsin, short its opioid prescribing topic,
// and an AOBS board certification with the cycle's hours met, every step
// marked and its valid-thru date on file. Home shows Wisconsin's card only;
// CME Credits still shows all three. Synthetic records only.
import { test } from './support/fixtures.mjs';
import { openCredentials, openMore, sleep } from './support/lab.mjs';
import { bodyText, day, home, memberWithPlace, reloadApp, seed } from './support/home-notify-helpers.mjs';
import { BOARD_TASKS } from '../../src/constants/boardRequirements.js';
import { boardTaskField, taskPeriod } from '../../src/utils/boardTasks.js';

/** Every AOBS step marked done for the period it is in today, as the card stores it. */
function aobsMarks() {
  const out = {};
  for (const task of BOARD_TASKS['AOA:AOBS'].tasks) out[boardTaskField('AOA:AOBS', task, taskPeriod(task, new Date()).label)] = day(-20);
  return out;
}

test('Home lists only the CME that needs attention', { tag: ['@HOME-027'] }, async ({ page, qa }) => {
  test.setTimeout(6 * 60 * 1000);
  const { user, profile } = await memberWithPlace(page, { firstName: 'Avery', lastName: 'Attention' });
  const year = new Date().getUTCFullYear();
  await seed(user, profile.id, 'licenses', [
    { type: 'State Medical License', name: 'QA Colorado', license_number: 'QA-ATT-CO', state: 'CO', expiration_date: day(300) },
    { type: 'State Medical License', name: 'QA Wisconsin', license_number: 'QA-ATT-WI', state: 'WI', expiration_date: day(320) },
    { type: 'Board Certification (AOA)', name: 'AOA Board Certification - Neurological Surgery', license_number: 'QA-ATT-AOA', issued_date: '2015-06-01', expiration_date: `${year + 1}-12-31`, custom_fields: aobsMarks() },
  ]);
  await seed(user, profile.id, 'cme', [
    { title: 'QA osteopathic update', category: 'AOA Category 1-A', hours: 40, date: day(-60) },
    { title: 'QA spine course', category: 'AMA PRA Category 1', hours: 40, date: day(-90) },
  ]);
  await reloadApp(page);
  await openMore(page, 'Profile & settings');
  await page.getByRole('button', { name: /^DO Doctor of Osteopathic Medicine$/ }).click();
  await sleep(1500);

  await qa.feature('HOME-027', 'Home shows the short state only; the met state and the met board stay on the CME page', async () => {
    await home(page);
    const text = await bodyText(page);
    await qa.shot('home with one state short');
    const wiCard = page.locator('div[style*="cursor: pointer"]').filter({ has: page.getByText(/^WI$/) }).filter({ has: page.getByRole('button', { name: /Renewal packet/ }) });
    const coCard = page.locator('div[style*="cursor: pointer"]').filter({ has: page.getByText(/^CO$/) }).filter({ has: page.getByRole('button', { name: /Renewal packet/ }) });
    qa.check('the CME Progress heading is on Home for the short state', /CME Progress/.test(text));
    qa.check('Wisconsin, short its opioid topic, has its card on Home', (await wiCard.count()) > 0);
    qa.check('Colorado, fully met, has no card on Home', (await coCard.count()) === 0);
    qa.check('the met AOBS board is not on Home (no Board Certification heading)', !/Board Certification\b/.test(text.replace(/Board Certification \(AOA\)/g, '')), (text.match(/Board Certification.{0,80}/) || [''])[0]);

    await openCredentials(page, 'CME Credits');
    await sleep(800);
    const cmePage = await bodyText(page);
    await qa.shot('cme page keeps everything');
    qa.check('CME Credits still shows Colorado, Wisconsin and the board', /\bCO\b/.test(cmePage) && /\bWI\b/.test(cmePage) && /Board MOC/.test(cmePage), cmePage.slice(0, 300));
  });
});
