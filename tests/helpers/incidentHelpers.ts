/**
 * Basic navigation into the incident wizard, shared by the workflow scenarios.
 * Section-filling, modals, and role handling live in incidentSections.ts and
 * roleSession.ts.
 */

import { Page } from '@playwright/test';

const BASE_URL = 'https://chas-stage.collegehouses.upenn.edu/chasdatahub-demo/home.cfm';

export async function navigateToIncidents(page: Page): Promise<void> {
  // After submitting, the app runs its own delayed redirect. A goto issued while
  // that is in flight is cancelled with ERR_ABORTED, so retry once it settles.
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      break;
    } catch (err) {
      if (attempt >= 3 || !String(err).includes('ERR_ABORTED')) throw err;
      await page.waitForTimeout(3000);
    }
  }
  if (await page.getByText('Log in with your PennKey').isVisible({ timeout: 3000 }).catch(() => false)) {
    throw new Error('Session expired — run `npm run auth` to log in again, then re-run this.');
  }
  await page.getByRole('link', { name: 'Incidents' }).click({ timeout: 15000 });
  await page.getByText('Create Incident Report').waitFor({ state: 'visible', timeout: 15000 });
}

export async function navigateToCreateIncident(page: Page): Promise<void> {
  await page.getByText('Create Incident Report').click();
  await page.waitForLoadState('networkidle');
}

/**
 * Read the incident number of the draft currently open in the wizard.
 * The wizard URL carries it as ?incID=NNNN, which is more reliable than scraping.
 */
export function getIncidentNumber(page: Page): string {
  const match = page.url().match(/[?&]incID=(\d+)/);
  if (!match) throw new Error(`Could not read incID from wizard URL: ${page.url()}`);
  return match[1];
}
