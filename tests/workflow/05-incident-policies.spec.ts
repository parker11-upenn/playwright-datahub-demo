/**
 * Scenario 5 — Reviewer cites policies + adds a response, then deletes them all.
 * User: Reviewer, run as SELF (parker11, System Manager Full) — see below.
 *
 * Mirrors the stage suite's 05-incident-policies.spec.js, with two demo-forced
 * departures (see HANDOFF.md):
 *
 *  1. Policies can only be cited against a REAL PENN STUDENT — the citation
 *     people list is empty otherwise. Our incident has no student (the on-behalf
 *     appError defect forced us to omit it in scenario 1), so this scenario ADDS
 *     a student first.
 *  2. A real student makes the incident un-openable by on-behalf sessions, so the
 *     reviewer runs as SELF here, not on-behalf. Self can open student incidents
 *     and has full visibility. This is the one scenario whose reviewer identity
 *     differs from scenarios 2-4.
 *
 * The scenario ends with NO policies and NO responses, so scenario 6 can archive
 * (policies without responses block archiving).
 *
 * Standalone: INCIDENT_ID=<n> npx playwright test 05-incident-policies
 * (the incident must already be confirmed — scenario 4 does that)
 */

import { test, expect } from '@playwright/test';
import { openAsSelf } from '../helpers/roleSession';
import {
  openIncidentDetail,
  addStudentByRoom,
  HOUSES,
  addPolicy,
  countPolicies,
  addPolicyResponse,
  deleteAllPolicyResponses,
  deleteAllPolicies,
} from '../helpers/incidentSections';
import { requireState } from './fixtures/testState';

/** Policy checkbox values in the Add Policy modal. */
const POLICIES = { noise: '16', disruptiveBehavior: '15' };
/** A Stouffer room with a resident in the demo dataset. */
const STOUFFER_ROOM = '402';

test.setTimeout(10 * 60 * 1000);

test.describe('Scenario 5 — Policies', () => {
  test('reviewer cites policies, adds a response, then deletes them', async ({ browser }) => {
    const incidentId = requireState('incidentId');

    // Run as self: policy citation needs a student, and a student incident cannot
    // be opened on-behalf.
    const { context, page } = await openAsSelf(browser);

    try {
      await openIncidentDetail(page, incidentId, 'Open');

      // --- Add a real student so policies can be cited against someone ---
      const student = await addStudentByRoom(page, {
        buildingId: HOUSES.stouffer,
        room: STOUFFER_ROOM,
      });
      console.log(`Added student for citation: ${student}`);
      // Reload so the citation people list picks up the new student.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2000);

      // --- Cite two policies ---
      await addPolicy(page, [POLICIES.noise, POLICIES.disruptiveBehavior]);
      const afterAdd = await countPolicies(page);
      expect(afterAdd, 'two policies should be cited').toBeGreaterThanOrEqual(2);
      console.log(`✓ cited ${afterAdd} policies`);

      // --- Add a policy response (sanction) ---
      await addPolicyResponse(page);
      console.log('✓ added a policy response');

      // --- Delete the response, then all policies, leaving the incident clean ---
      const responsesDeleted = await deleteAllPolicyResponses(page);
      expect(responsesDeleted, 'should have deleted the response').toBeGreaterThan(0);
      console.log(`✓ deleted ${responsesDeleted} policy response(s)`);

      const policiesDeleted = await deleteAllPolicies(page);
      expect(policiesDeleted, 'should have deleted the policies').toBeGreaterThanOrEqual(afterAdd);

      // Verify against re-read state: no outstanding policies remain (required so
      // scenario 6 can archive).
      const remaining = await countPolicies(page);
      expect(remaining, 'no policies should remain').toBe(0);
      console.log(`✓ Scenario 5 complete — incident #${incidentId} has no outstanding policies`);
    } finally {
      await context.close();
    }
  });
});
