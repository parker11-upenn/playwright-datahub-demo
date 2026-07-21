/**
 * Scenario 2 — Reviewer sends the incident back for revision.
 * User: Reviewer (MCDONALD -> AMBER PALOSANTO, House Director, Stouffer)
 *
 * Mirrors the stage suite's 02-incident-review-sendback.spec.js, with stronger
 * verification: stage only asserts that the modal closed. Here we confirm the
 * report actually moved — it must leave the reviewer's Queued grid AND reappear
 * for the writer, which is exactly the precondition scenario 3 depends on.
 *
 * Standalone: INCIDENT_ID=5244 npx playwright test 02-incident-review-sendback
 */

import { test, expect } from '@playwright/test';
import { openAs } from '../helpers/roleSession';
import {
  navigateToIncident,
  isInQueue,
  sendBackToReportWriter,
} from '../helpers/incidentSections';
import { requireState } from './fixtures/testState';

test.setTimeout(10 * 60 * 1000);

test.describe('Scenario 2 — Incident Review & Sendback', () => {
  test('reviewer sends incident back for revision', async ({ browser }) => {
    const incidentId = requireState('incidentId');

    // --- Reviewer sends it back ---
    const reviewer = await openAs(browser, 'reviewer');
    try {
      // Precondition: it must be in the reviewer's queue to begin with. This is
      // the cross-house visibility check the whole role mapping rests on.
      expect(
        await isInQueue(reviewer.page, incidentId, 'Queued'),
        `incident ${incidentId} should be visible in the reviewer's Queued grid`,
      ).toBe(true);

      await navigateToIncident(reviewer.page, incidentId, 'Queued');
      await sendBackToReportWriter(
        reviewer.page,
        'Please add the specific room number and clarify the timeline of events. ' +
          'Also spell out acronyms on first use.',
      );

      // Verify real state, not the modal closing: it should be gone from Queued.
      await expect
        .poll(async () => isInQueue(reviewer.page, incidentId, 'Queued'), { timeout: 45000 })
        .toBe(false);
      console.log(`✓ incident #${incidentId} left the reviewer's Queued grid`);
    } finally {
      await reviewer.context.close();
    }

    // --- Confirm it came back to the writer ---
    const writer = await openAs(browser, 'writer');
    try {
      await expect
        .poll(async () => isInQueue(writer.page, incidentId, 'Unsubmitted'), { timeout: 45000 })
        .toBe(true);
      console.log(`✓ Scenario 2 complete — incident #${incidentId} returned to the writer`);
    } finally {
      await writer.context.close();
    }
  });
});
