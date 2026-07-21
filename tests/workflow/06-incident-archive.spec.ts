/**
 * Scenario 6 — Reviewer re-toggles Facilities/Residential Services, mass-archives
 * the incident, then un-archives it.
 * User: Reviewer, run as SELF (parker11) — the incident carries a real student
 * from scenario 5, so it cannot be opened on-behalf. See HANDOFF.md.
 *
 * Mirrors the stage suite's 06-incident-archive.spec.js.
 *
 * Flow:
 *   send back to queue → re-toggle category 6 + confirm ("toggle facilities/
 *   residential services") → mass-archive from the Open grid → verify Archived →
 *   un-archive → verify back in Open.
 *
 * Archiving requires NO outstanding sanctions — scenario 5 must have deleted all
 * policies first.
 *
 * Standalone: INCIDENT_ID=<n> npx playwright test 06-incident-archive
 */

import { test, expect } from '@playwright/test';
import { openAsSelf } from '../helpers/roleSession';
import {
  openIncidentDetail,
  isInQueue,
  sendBackToQueue,
  toggleFacilitiesAndConfirm,
  massArchiveFromOpen,
  unArchive,
} from '../helpers/incidentSections';
import { requireState } from './fixtures/testState';

test.setTimeout(10 * 60 * 1000);

test.describe('Scenario 6 — Archive', () => {
  test('reviewer toggles facilities/residential, mass-archives, then un-archives', async ({
    browser,
  }) => {
    const incidentId = requireState('incidentId');

    // Self, because the incident has a student (scenario 5) → not on-behalf-openable.
    const { context, page } = await openAsSelf(browser);

    try {
      // --- Toggle Facilities/Residential Services: send back to queue, then
      //     re-confirm with category 6 ---
      await openIncidentDetail(page, incidentId, 'Open');
      await sendBackToQueue(page);
      await expect
        .poll(() => isInQueue(page, incidentId, 'Queued'), { timeout: 45000 })
        .toBe(true);
      console.log(`✓ incident #${incidentId} sent back to queue`);

      await openIncidentDetail(page, incidentId, 'Queued');
      await toggleFacilitiesAndConfirm(page, 'Facilities/Residential Services review — cleared for archive.');
      console.log('✓ re-confirmed with Facilities/Residential Services');

      // Open it once so it settles into the Open grid (where mass-archive lives).
      await openIncidentDetail(page, incidentId, 'Open');

      // --- Mass archive ---
      await massArchiveFromOpen(page, incidentId);
      await expect
        .poll(() => isInQueue(page, incidentId, 'Archived'), { timeout: 45000 })
        .toBe(true);
      console.log(`✓ incident #${incidentId} archived`);

      // --- Un-archive ---
      await unArchive(page, incidentId);
      await expect
        .poll(() => isInQueue(page, incidentId, 'Archived'), { timeout: 45000 })
        .toBe(false);
      console.log(`✓ Scenario 6 complete — incident #${incidentId} un-archived`);
    } finally {
      await context.close();
    }
  });
});
