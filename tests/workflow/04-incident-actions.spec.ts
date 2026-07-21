/**
 * Scenario 4 — Reviewer confirms the incident, applies actions, deletes some.
 * User: Reviewer (MCDONALD -> AMBER PALOSANTO)
 *
 * Mirrors the stage suite's 04-incident-actions.spec.js, with two deliberate
 * demo-specific departures (see HANDOFF.md):
 *
 *  1. Confirms with category AlliedCatID=6 (Facilities/Residential Services),
 *     the only NON-SENSITIVE category — keeps the reviewer's access afterward.
 *
 *  2. Applies only EMAIL-SAFE actions. The stage suite checks every action-
 *     and action2-checkbox; on the demo that fires student emails and campus-
 *     partner referrals. We whitelist Office Consultation + Other Actions
 *     (minus "Email to Student"). Violations are skipped entirely because they
 *     are gated behind the email-sending Health & Safety action.
 *
 * Standalone: INCIDENT_ID=<n> npx playwright test 04-incident-actions
 * (the incident must be a fresh, queued, non-confirmed one)
 */

import { test, expect } from '@playwright/test';
import { openAs } from '../helpers/roleSession';
import {
  openIncidentDetail,
  isInQueue,
  replyToNote,
  confirmIncidentWithCategory,
  applyActions,
  listAppliedActions,
  deleteActions,
  SAFE_ACTIONS,
} from '../helpers/incidentSections';
import { requireState } from './fixtures/testState';

/** Category 6 = Facilities/Residential Services Related — the non-sensitive one. */
const NON_SENSITIVE_CATEGORY = '6';

/** A small, deliberately email-safe selection to apply then partly delete. */
const ACTIONS_TO_APPLY = [
  SAFE_ACTIONS.otherActions[5], // '1'  Meeting with student
  SAFE_ACTIONS.otherActions[2], // '15' Case Conference
  SAFE_ACTIONS.officeConsultation[0], // '38' Athletics
  SAFE_ACTIONS.otherActions[0], // '62' Alert to Floor
];

test.setTimeout(15 * 60 * 1000);

test.describe('Scenario 4 — Actions', () => {
  test('reviewer confirms incident, applies actions, deletes some', async ({ browser }) => {
    const incidentId = requireState('incidentId');
    const { context, page } = await openAs(browser, 'reviewer');

    try {
      // Precondition: it must be in the reviewer's Queued grid (sent back there by
      // scenario 3's re-submit). Queued is one of the grids that renders reliably.
      expect(
        await isInQueue(page, incidentId, 'Queued'),
        `incident ${incidentId} should be in the reviewer's Queued grid`,
      ).toBe(true);

      // --- Reply to the writer's note, then confirm ---
      // Open the detail view directly by URL. Grid navigation is flaky for the
      // reviewer once the incident leaves Queued (lazy New/Open grids).
      await openIncidentDetail(page, incidentId, 'Queued');
      await replyToNote(page, 'MessageReportWriter', 'Thank you — the revisions look good.');

      // --- Confirm with the non-sensitive category ---
      await confirmIncidentWithCategory(page, NON_SENSITIVE_CATEGORY);
      console.log(`✓ incident #${incidentId} confirmed with category ${NON_SENSITIVE_CATEGORY}`);

      // Reopen (now confirmed) and verify confirmation stuck: the Action tab only
      // exists once an incident has been confirmed with a category, so its
      // presence is the ground-truth signal (a category-text match is unreliable —
      // the same text also lives in a hidden <option> in a dropdown).
      await openIncidentDetail(page, incidentId, 'New');
      await expect(page.locator('#incident-action-tab'))
        .toBeVisible({ timeout: 15000 });

      // --- Apply email-safe actions ---
      const applied = await applyActions(page, ACTIONS_TO_APPLY);
      console.log(`Applied actions: ${applied.join(', ')}`);

      const afterApply = await listAppliedActions(page);
      expect(afterApply.length, 'actions should be listed on the Action tab')
        .toBeGreaterThanOrEqual(applied.length);
      console.log(`Actions on incident: ${afterApply.map((a) => a.id).join(', ')}`);

      // --- Delete some of them ---
      const toDelete = Math.min(2, afterApply.length);
      const deleted = await deleteActions(page, toDelete);
      expect(deleted.length, 'should have deleted the requested actions').toBe(toDelete);
      console.log(`Deleted action ids: ${deleted.join(', ')}`);

      // Verify against re-read state: fewer action rows remain than before. (An
      // action applied to N people yields N rows sharing a data-actionid, so we
      // check the row COUNT dropped, not that a specific id vanished.)
      const remaining = await listAppliedActions(page);
      expect(remaining.length, 'action rows should have decreased by the number deleted')
        .toBe(afterApply.length - deleted.length);
      console.log(`✓ Scenario 4 complete — ${remaining.length} action(s) remain on #${incidentId}`);
    } finally {
      await context.close();
    }
  });
});
