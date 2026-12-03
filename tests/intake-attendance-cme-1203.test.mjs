import test from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEM_PROMPT } from '../src/utils/scannerCore.js';
import { getCMECategories } from '../src/constants/credentialTypes.js';

// Owner, 2026-12-03: a congress "Certificate of Participation" emailed to
// docs@ was filed under Licenses as a "Certification". The reader's own rule
// sent every certificate without a credit statement to "license", a rule
// written for vendor and device training. Conference attendance is CME, at
// 0 credits when none is designated.

for (const deg of ['DO', 'MD', 'PA', 'NP']) {
  test(`${deg}: a conference participation certificate is CME, "Other" at 0 hours when no credit is stated`, () => {
    const p = SYSTEM_PROMPT(deg);
    assert.match(p, /certificate of attendance or participation from a medical or scientific conference[^.]*is NEVER "license"/);
    assert.match(p, /attendance or participation certificate with NO credit statement is still "cme": category "Other" and hours 0/);
    assert.match(p, /Never invent credit/);
    assert.match(p, /vendor\/device\/procedure product-training or course-completion certificate \(e\.g\. Globus, Medtronic, Stryker\) with NO credit statement is "license" with type "Certification"/, 'device training still goes to Licenses');
    assert.ok(getCMECategories(deg).includes('Other'), '"Other" is a category this profession can log');
  });
}

test('DO and MD prompts list "Other" among the allowed CME categories', () => {
  assert.match(SYSTEM_PROMPT('DO'), /"AMA PRA Category 1", "Other"; "Other" only for an attendance/);
  assert.match(SYSTEM_PROMPT('MD'), /"AMA PRA Category 2", "Other"; "Other" only for an attendance/);
});
