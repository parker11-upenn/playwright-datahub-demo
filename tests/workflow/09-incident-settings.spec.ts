/**
 * Scenario 9 — Reviewer opens Incident Settings and grants a user access.
 * User: Reviewer, run as SELF (parker11).
 *
 * The stage suite's 09-incident-settings.spec.js is a sprawling 3-part flow
 * across three users (grant/revoke, a second user requesting access, then
 * granting a third) with debug pauses left in. This does the plain goal: open
 * Incident Settings, search a user, grant access, and verify it took.
 *
 * Grants access to Alize Roberson (a House Director, findable in the CHAS staff
 * search and deliberately not our reviewer).
 *
 * Standalone: INCIDENT_ID=<n> npx playwright test 09-incident-settings
 */

import { test, expect } from '@playwright/test';
import { openAsSelf } from '../helpers/roleSession';
import { openIncidentDetail, grantIncidentAccess } from '../helpers/incidentSections';
import { requireState } from './fixtures/testState';

test.setTimeout(10 * 60 * 1000);

test.describe('Scenario 9 — Incident Settings', () => {
  test('reviewer grants a user access via Incident Settings', async ({ browser }) => {
    const incidentId = requireState('incidentId');

    const { context, page } = await openAsSelf(browser);
    try {
      await openIncidentDetail(page, incidentId, 'Open');

      const currentAccess = await grantIncidentAccess(page, {
        firstName: 'alize',
        lastName: 'roberson',
        expectName: /ALIZE ROBERSON/i,
      });

      expect(currentAccess, 'Alize Roberson should now have access').toMatch(/ALIZE ROBERSON/i);
      console.log(`✓ Scenario 9 complete — granted Alize Roberson access to #${incidentId}`);
    } finally {
      await context.close();
    }
  });
});
