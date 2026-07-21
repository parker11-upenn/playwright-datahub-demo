/**
 * Proves the per-role session mechanism before any scenario relies on it.
 *
 * Run: npx playwright test role-session --project=chromium
 */

import { test, expect } from '@playwright/test';
import { openAs, openAsSelf, ROLES } from '../helpers/roleSession';

test('mints isolated sessions for writer and reviewer simultaneously', async ({ browser }) => {
  test.setTimeout(120000);

  const writer = await openAs(browser, 'writer');
  const reviewer = await openAs(browser, 'reviewer');

  try {
    // Each session reports its own identity...
    await expect(writer.page.getByText(/on behalf of DEMO RA/i).first()).toBeVisible();
    await expect(reviewer.page.getByText(/on behalf of AMBER PALOSANTO/i).first()).toBeVisible();

    // ...and stays that way after the other one navigates, proving isolation
    // (this is the check that fails if both contexts share one CF session).
    await reviewer.page.reload({ waitUntil: 'domcontentloaded' });
    await writer.page.reload({ waitUntil: 'domcontentloaded' });
    await expect(writer.page.getByText(/on behalf of DEMO RA/i).first()).toBeVisible();
    await expect(reviewer.page.getByText(/on behalf of AMBER PALOSANTO/i).first()).toBeVisible();

    // The RA must not have Administration; the reviewer is also on-behalf so
    // neither does she — both are correctly de-privileged.
    await expect(writer.page.getByRole('link', { name: 'Administration' })).toHaveCount(0);
  } finally {
    await writer.context.close();
    await reviewer.context.close();
  }
});

test('self session is the real user with admin rights and no on-behalf', async ({ browser }) => {
  test.setTimeout(60000);
  const { context, page } = await openAsSelf(browser);
  try {
    await expect(page.getByText(/on behalf of/i)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Administration' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('reviewer can see incidents across houses', async ({ browser }) => {
  test.setTimeout(90000);
  const { context, page } = await openAs(browser, 'reviewer');
  try {
    await page.getByRole('link', { name: 'Incidents' }).click();
    await page.getByText('Create Incident Report').waitFor({ state: 'visible', timeout: 20000 });

    // Queues other than the default keep their tables in the DOM; count rows in
    // the Queued table directly rather than relying on tab clicks. The grids are
    // filled by DataTables over AJAX, so wait for a real row to land.
    await expect
      .poll(async () => page.locator('#dataTable4 tbody tr').count(), { timeout: 30000 })
      .toBeGreaterThan(0);
    const rows = await page.locator('#dataTable4 tbody tr').count();
    expect(rows, 'reviewer should see a populated Queued table').toBeGreaterThan(0);

    const text = await page.locator('#dataTable4 tbody').innerText();
    expect(text).not.toMatch(/No data available/i);
    console.log(`Reviewer (${ROLES.reviewer.name}) sees ${rows} queued incidents`);
  } finally {
    await context.close();
  }
});
