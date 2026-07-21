/**
 * Scenario 7 — Create a second incident, confirm it, link it to the first.
 * Users: Report Writer (RASHID -> DEMO RA, on-behalf) creates the second incident;
 *        Reviewer confirms + links, run as SELF (parker11) because the FIRST
 *        incident carries a student from scenario 5 and is self-only.
 *
 * Mirrors the stage suite's 07-incident-linking.spec.js.
 *
 * Demo notes:
 *  - The second incident is created student-less so the on-behalf writer can
 *    create/submit it (a student would trip the on-behalf appError defect).
 *  - Linking is done from the FIRST incident's Link Details (self), entering the
 *    second incident's id. Links are mutual.
 *
 * Standalone: needs both incidents. INCIDENT_ID=<first> and a fresh 2nd is
 * created here; the linked id is saved to .test-state.json.
 */

import { test, expect } from '@playwright/test';
import { openAs, openAsSelf } from '../helpers/roleSession';
import {
  navigateToIncidents,
  navigateToCreateIncident,
  getIncidentNumber,
} from '../helpers/incidentHelpers';
import {
  HOUSES,
  fillLocationDateTime,
  addNonPenncardPerson,
  fillSummaryWithPNumbers,
  submitIncidentReport,
  openIncidentDetail,
  confirmIncidentWithCategory,
  addIncidentLink,
  deleteAllIncidentLinks,
} from '../helpers/incidentSections';
import { requireState, saveState } from './fixtures/testState';

const NON_SENSITIVE_CATEGORY = '6';

test.setTimeout(12 * 60 * 1000);

test.describe('Scenario 7 — Linking', () => {
  test('writer creates a second incident, reviewer confirms and links it to the first', async ({
    browser,
  }) => {
    const firstIncidentId = requireState('incidentId');

    // --- PART 1: writer (on-behalf) creates a simplified second incident ---
    let secondIncidentId: string;
    {
      const writer = await openAs(browser, 'writer');
      try {
        await navigateToIncidents(writer.page);
        await navigateToCreateIncident(writer.page);
        secondIncidentId = getIncidentNumber(writer.page);
        console.log(`Second incident draft: #${secondIncidentId}`);

        const date = new Date(Date.now() - 24 * 60 * 60 * 1000);
        date.setHours(18, 30, 0, 0);
        await fillLocationDateTime(writer.page, { houseId: HOUSES.stouffer, date });
        await addNonPenncardPerson(writer.page, {
          firstName: 'Sam',
          lastName: 'Rivera',
          classification: 'Visitor/Guest',
          notes: 'Second incident for the linking scenario.',
        });
        await fillSummaryWithPNumbers(
          writer.page,
          'A related noise complaint on the same floor of Mayer Hall, reported separately. ' +
            'Filed to be linked with the earlier report. Involved: ',
        );
        await submitIncidentReport(writer.page);

        // It left the writer's drafts.
        await expect
          .poll(async () => writer.page.locator('#dataTable1 tbody').innerText().catch(() => ''), {
            timeout: 30000,
          })
          .not.toContain(secondIncidentId);
        saveState({ linkedIncidentId: secondIncidentId });
        console.log(`✓ second incident #${secondIncidentId} submitted`);
      } finally {
        await writer.context.close();
      }
    }

    // --- PART 2: reviewer (self) confirms the second, then links it to the first ---
    {
      const reviewer = await openAsSelf(browser);
      try {
        // Confirm the (student-less) second incident. Self opens it fine.
        await openIncidentDetail(reviewer.page, secondIncidentId, 'Queued');
        await confirmIncidentWithCategory(reviewer.page, NON_SENSITIVE_CATEGORY);
        console.log(`✓ second incident #${secondIncidentId} confirmed`);

        // Link the second incident to the first, from the first's Link Details.
        await openIncidentDetail(reviewer.page, firstIncidentId, 'Open');
        await addIncidentLink(reviewer.page, secondIncidentId);
        console.log(`✓ linked #${firstIncidentId} → #${secondIncidentId}`);

        // Clean up the link (cleanup step, mirrors the stage suite).
        const removed = await deleteAllIncidentLinks(reviewer.page, firstIncidentId);
        expect(removed, 'at least the new link should be removed').toBeGreaterThan(0);
        console.log(`✓ Scenario 7 complete — link created and ${removed} link(s) removed`);
      } finally {
        await reviewer.context.close();
      }
    }
  });
});
