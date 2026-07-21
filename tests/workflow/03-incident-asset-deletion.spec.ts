/**
 * Scenario 3 — Report writer deletes the asset, replies to the reviewer's
 * feedback, and re-submits.
 * User: Report Writer (RASHID -> DEMO RA)
 *
 * Mirrors the stage suite's 03-incident-asset-deletion.spec.js.
 *
 * Verification beyond stage: stage waits 2s after deleting and asserts only the
 * URL after re-submitting. Here the asset is confirmed gone by re-reading after
 * a reload, the reply is confirmed present in the notes grid, and the re-submit
 * is confirmed by the incident reappearing in the REVIEWER's Queued grid.
 *
 * Standalone: INCIDENT_ID=5244 npx playwright test 03-incident-asset-deletion
 */

import { test, expect } from '@playwright/test';
import { openAs } from '../helpers/roleSession';
import {
  navigateToIncident,
  isInQueue,
  deleteAsset,
  listAssetDocIds,
  replyToNote,
  readNotesTable,
} from '../helpers/incidentSections';
import { readState, requireState } from './fixtures/testState';

const REPLY_TEXT =
  'Room number added (Mayer Hall 402) and the timeline clarified. ' +
  'Acronyms spelled out on first use. The attached image was removed as requested.';

test.setTimeout(10 * 60 * 1000);

test.describe('Scenario 3 — Asset Deletion & Reply', () => {
  test('report writer deletes asset and replies to reviewer feedback', async ({ browser }) => {
    const incidentId = requireState('incidentId');
    const assetDocId = readState().assetDocId;

    const writer = await openAs(browser, 'writer');
    try {
      // The incident is back in the writer's drafts after scenario 2's send-back.
      await navigateToIncident(writer.page, incidentId, 'Unsubmitted');

      // --- Delete the asset ---
      const before = await listAssetDocIds(writer.page);
      expect(before.length, 'incident should have an asset to delete').toBeGreaterThan(0);
      console.log(`Assets before deletion: ${before.join(', ')}`);

      // deleteAsset re-reads after reload and asserts the asset is really gone.
      await deleteAsset(writer.page, assetDocId);

      const after = await listAssetDocIds(writer.page);
      expect(after, 'the deleted asset should no longer be attached')
        .not.toContain(assetDocId ?? before[0]);
      console.log(`Assets after deletion: ${after.join(', ') || '(none)'}`);

      // --- Reply to the reviewer's send-back note ---
      await replyToNote(writer.page, 'MessageReportWriter', REPLY_TEXT);

      // Confirm the reply persisted, not just that a success banner flashed.
      await writer.page.reload({ waitUntil: 'domcontentloaded' });
      const notes = await readNotesTable(writer.page);
      expect(notes, 'reply should appear in the notes grid').toContain('Room number added');
      console.log('✓ reply persisted in the notes grid');

      // --- Re-submit ---
      await writer.page.locator('#submit_unsubmitted_incd').click();
      await writer.page.locator('#confirmActionBtn').click();
      await expect(
        writer.page.getByText(/incident submited successfully|incident submitted successfully/i).first(),
      ).toBeVisible({ timeout: 20000 });

      // It should leave the writer's drafts again.
      await expect
        .poll(async () => isInQueue(writer.page, incidentId, 'Unsubmitted'), { timeout: 45000 })
        .toBe(false);
      console.log(`✓ incident #${incidentId} left the writer's drafts`);
    } finally {
      await writer.context.close();
    }

    // --- Confirm it is back with the reviewer ---
    const reviewer = await openAs(browser, 'reviewer');
    try {
      await expect
        .poll(async () => isInQueue(reviewer.page, incidentId, 'Queued'), { timeout: 45000 })
        .toBe(true);
      console.log(`✓ Scenario 3 complete — incident #${incidentId} re-submitted to the queue`);
    } finally {
      await reviewer.context.close();
    }
  });
});
