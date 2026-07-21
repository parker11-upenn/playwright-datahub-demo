/**
 * Per-role browser sessions for the workflow suite.
 *
 * Why this exists
 * ---------------
 * The demo's only role-switch mechanism is "Log in on behalf", which is a
 * server-side ColdFusion session variable set by:
 *
 *     POST /views/admin/validate.cfm  cfc=/ & method=checkoboSession & intpennID=<PennID>
 *
 * It is strictly ONE-WAY. Once the session is on behalf of a low-privilege user
 * (e.g. an RA), that user cannot reach validate.cfm, so there is no way back.
 * There is no exit control anywhere in the UI.
 *
 * Because the identity lives in the CF session (keyed by CFID/CFTOKEN), two
 * browser contexts sharing one auth.json share ONE identity — separate
 * storageState files alone do not isolate roles.
 *
 * The way out: drop CFID/CFTOKEN and the Shibboleth SP cookie while KEEPING the
 * PennKey IdP cookies. Hitting the app then silently re-SSOs and mints a brand
 * new CF session as the real user — no password, no Duo. Each minted session is
 * switched to its role exactly once and never needs to return.
 *
 * This only requires `npm run auth` when the PennKey IdP session itself expires.
 */

import { Browser, BrowserContext, Page } from '@playwright/test';
import { readFileSync } from 'fs';

const AUTH_PATH = process.env.AUTH_PATH || 'auth.json';
const HOME = 'https://chas-stage.collegehouses.upenn.edu/chasdatahub-demo/home.cfm';
const OBO_ENDPOINT = '/chasdatahub-demo/views/admin/validate.cfm';

/** Users in the demo, mapped to the roles the real-app suite uses. */
export const ROLES = {
  /** RASHID (Report Writer) -> DEMO RA, Harnwell, RA */
  writer: { pennID: '90010007', name: 'DEMO RA', login: 'demo-ra' },
  /**
   * MCDONALD (Reviewer) -> AMBER PALOSANTO, Stouffer, House Director.
   *
   * NOT Alize Roberson: although she is also a House Director, her account
   * returns zero rows in every incident queue, so she cannot review anything.
   * Amber sees cross-house non-sensitive incidents (verified: a Riepe incident
   * appears in her queue), which is what scenarios 2-6 require.
   */
  reviewer: { pennID: '43570363', name: 'AMBER PALOSANTO', login: 'ambernw' },
  /** Fallback reviewer with tier-60 visibility, for SENSITIVE incidents where
   *  house scoping reapplies and a House Director would not see the report. */
  admin: { pennID: '85531135', name: 'DANIEL THOMAS', login: 'dthomas3' },
} as const;

export type RoleName = keyof typeof ROLES;

/** auth.json with the app-session cookies stripped, leaving the PennKey IdP ones. */
function ssoSeed() {
  const base = JSON.parse(readFileSync(AUTH_PATH, 'utf8'));
  const cookies = base.cookies.filter(
    (c: { name: string }) =>
      c.name !== 'CFID' && c.name !== 'CFTOKEN' && !c.name.startsWith('_shibsession_'),
  );
  if (cookies.length === base.cookies.length) {
    throw new Error('auth.json has no CFID/CFTOKEN — it may not be a valid captured session.');
  }
  return { ...base, cookies };
}

/** Mint a brand-new, clean CF session as the real logged-in user. */
async function mintSession(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ storageState: ssoSeed() as never });
  const page = await context.newPage();
  await page.goto(HOME, { waitUntil: 'domcontentloaded' });
  // Allow the Shibboleth redirect chain to settle; the app never goes networkidle.
  await page.getByRole('link', { name: 'Incidents' }).waitFor({ state: 'visible', timeout: 30000 })
    .catch(() => { /* fall through to the explicit checks below */ });

  const state = await page.evaluate(() => ({
    needsLogin: /Log in with your PennKey/i.test(document.body.innerText),
    onBehalf: /on behalf of/i.test(document.body.innerText),
  }));
  if (state.needsLogin) {
    throw new Error(
      'PennKey IdP session has expired — run `npm run auth` to log in again, then re-run this.',
    );
  }
  if (state.onBehalf) {
    throw new Error('Freshly minted session is already on-behalf — auth.json is not clean.');
  }
  return { context, page };
}

/** Switch a session to a role. One-way: never call this twice on one session. */
async function loginOnBehalf(page: Page, pennID: string, expectedName: string): Promise<void> {
  const raw = await page.evaluate(
    async ([endpoint, id]) => {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ cfc: '/', method: 'checkoboSession', intpennID: id }).toString(),
        credentials: 'same-origin',
      });
      return res.text();
    },
    [OBO_ENDPOINT, pennID],
  );

  // A privileged session gets JSON back; an unprivileged one gets an HTML page.
  let result: { status?: string; message?: string };
  try {
    result = JSON.parse(raw);
  } catch {
    throw new Error(
      `on-behalf switch to ${expectedName} returned HTML, not JSON — the session lacks ` +
        `admin rights (already on-behalf?). Response began: ${raw.trim().slice(0, 80)}`,
    );
  }
  if (result.status !== 'success') {
    throw new Error(`on-behalf switch to ${expectedName} failed: ${result.message}`);
  }

  // Verify against the rendered page, not the success message.
  await page.goto(HOME, { waitUntil: 'domcontentloaded' });
  // The banner text appears in more than one element — .first() avoids a
  // strict-mode violation.
  await page.getByText(new RegExp(`on behalf of ${expectedName}`, 'i')).first()
    .waitFor({ state: 'visible', timeout: 15000 });
}

/**
 * Open a page acting as `role`. Each call mints its own isolated session, so
 * multiple roles can be live simultaneously without interfering.
 */
export async function openAs(
  browser: Browser,
  role: RoleName,
): Promise<{ context: BrowserContext; page: Page; user: (typeof ROLES)[RoleName] }> {
  const user = ROLES[role];
  const { context, page } = await mintSession(browser);
  await loginOnBehalf(page, user.pennID, user.name);
  return { context, page, user };
}

/** Open a page as the real authenticated user (System Manager Full), no on-behalf. */
export async function openAsSelf(
  browser: Browser,
): Promise<{ context: BrowserContext; page: Page }> {
  return mintSession(browser);
}
