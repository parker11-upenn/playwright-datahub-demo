/**
 * Scenario 1 — Incident creation, all sections + asset upload, submitted.
 * User: Report Writer (RASHID -> DEMO RA)
 *
 * Mirrors the stage suite's 01-incident-creation.spec.js.
 *
 * Demo-specific choices:
 *  - The incident is filed in STOUFFER, not the writer's own Harnwell. Scenario 4
 *    assigns a category, and every category except Facilities/Residential Services
 *    is SENSITIVE, which re-applies house scoping. Filing in the reviewer's own
 *    house keeps her access no matter what category is chosen later.
 *  - Role switching uses minted sessions rather than logout/login, because the
 *    demo's "log in on behalf" is one-way. See tests/helpers/roleSession.ts.
 */

import { test, expect } from '@playwright/test';
import path from 'path';
import { openAs } from '../helpers/roleSession';
import { navigateToIncidents, navigateToCreateIncident, getIncidentNumber } from '../helpers/incidentHelpers';
import {
  HOUSES,
  fillLocationDateTime,
  addUniversityPersonnel,
  addChasTeamMember,
  addNonPenncardPerson,
  addNoneUnknown,
  fillSummaryWithPNumbers,
  uploadAssetNamed,
  submitIncidentReport,
} from '../helpers/incidentSections';
import { clearTestState, saveState } from './fixtures/testState';

const ASSET = path.join(__dirname, '../fixtures/assets/test-evidence.png');

test.setTimeout(10 * 60 * 1000);

test.describe('Scenario 1 — Incident Creation', () => {
  test.beforeAll(() => {
    // First scenario in the chain owns resetting shared state.
    clearTestState();
  });

  test('create incident with all sections and upload asset', async ({ browser }) => {
    const { context, page } = await openAs(browser, 'writer');

    try {
      await navigateToIncidents(page);
      await navigateToCreateIncident(page);

      // Opening the wizard already created the draft server-side.
      const incidentId = getIncidentNumber(page);
      console.log(`Draft created: incident #${incidentId}`);

      // --- Location, Date & Time ---
      const incidentDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      incidentDate.setHours(22, 15, 0, 0); // a plausible late-evening incident
      const incidentStartDate = await fillLocationDateTime(page, {
        houseId: HOUSES.stouffer,
        date: incidentDate,
      });

      // --- People ---
      //
      // NOTE: the stage suite also adds a real Penn student here via Search
      // Student -> Search By Room. That is deliberately omitted. In the demo, an
      // incident involving a real student (anyone with a PennID) cannot be opened
      // by an on-behalf session — it errors to dsp_appError.cfm. The Report Writer
      // is only reachable via on-behalf, and scenario 3 needs the writer to reopen
      // this incident, so including a student would block scenarios 2-9.
      // See HANDOFF.md, "Demo defect: real Penn students break the detail view".
      await addUniversityPersonnel(page, {
        firstName: 'Debbie',
        lastName: 'Harry',
        type: 'Penn Police',
        phone: '2158985000',
        details: 'Badge 4417. Responded to the initial call.',
      });

      // A House Director as the responding team member. Deliberately NOT the
      // reviewer (Amber Palosanto), to keep scenario 4's actions unambiguous.
      await addChasTeamMember(page, {
        firstName: 'Alize',
        lastName: 'Roberson',
      });

      await addNonPenncardPerson(page, {
        firstName: 'Jane',
        lastName: 'Jones',
        classification: 'Parent/Family',
        email: 'jjones@example.com',
        phone: '2672672678',
        cellPhone: '5551234567',
        address: '123 Washington Avenue, Philadelphia, PA 19104',
        notes: 'Parent of the involved resident; arrived after RA staff.',
      });

      await addNoneUnknown(
        page,
        'An unidentified individual left the floor lounge before RA staff arrived. ' +
          'Described as wearing a dark jacket; not a resident of the floor.',
      );

      // --- Summary, with P-Numbers threaded through the narrative ---
      const narrative =
        'At approximately 10:15 PM the RA on duty responded to a noise complaint on the ' +
        '4th floor of Mayer Hall. On arrival the RA observed a gathering in the floor lounge ' +
        'with music audible from the stairwell. Residents were cooperative and the gathering ' +
        'dispersed. Penn Police responded to assist. Involved parties: ';
      const pNumbers = await fillSummaryWithPNumbers(page, narrative);
      console.log(`Inserted P-Numbers: ${pNumbers.join(', ') || '(none)'}`);
      expect(pNumbers.length, 'P-Numbers should be inserted for involved people')
        .toBeGreaterThan(0);

      // --- Assets ---
      const assetDocId = await uploadAssetNamed(page, ASSET, 'Incident Upload Test');
      console.log(`Uploaded asset docId=${assetDocId}`);

      // --- Submit ---
      await submitIncidentReport(page);

      // Verify against ground truth, not the success dialog. The RA dashboard has
      // only Unsubmitted + Pinned, so a submitted incident leaves the drafts grid
      // entirely; scenario 2 confirms it arrived in the reviewer's queue.
      await navigateToIncidents(page);
      await expect
        .poll(async () => page.locator('#dataTable1 tbody').innerText().catch(() => ''), {
          timeout: 30000,
        })
        .not.toContain(incidentId);

      saveState({ incidentId, incidentStartDate, assetDocId });
      console.log(`✓ Scenario 1 complete — incident #${incidentId} submitted`);
    } finally {
      await context.close();
    }
  });
});
