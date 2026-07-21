import { test } from '@playwright/test';

test.use({ storageState: undefined });

// Give yourself time to complete PennKey + Duo by hand.
test.setTimeout(5 * 60 * 1000);

test('login once and save auth', async ({ page }) => {
  await page.goto('https://chas-stage.collegehouses.upenn.edu/chasdatahub-demo/home.cfm');

  // Log in with PennKey + Duo in the browser window that opened. No need to touch
  // the Playwright Inspector — the test waits here until the dashboard finishes
  // loading (the "Incidents" link appears), then saves the session automatically.
  console.log('\n>>> Log in with PennKey + Duo in the browser window. Waiting up to 5 minutes...\n');
  await page.getByRole('link', { name: 'Incidents' })
    .waitFor({ state: 'visible', timeout: 5 * 60 * 1000 });

  await page.context().storageState({ path: 'auth.json' });
  console.log('\n>>> auth.json saved. Login captured — you can close the browser.\n');
});
