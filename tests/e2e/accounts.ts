// Real accounts in the browser tests (Phase 10): an invitation read from the email log, joined in
// its own browser, the authenticator app set up with a code worked out here as a phone would.

import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type postgres from "postgres";
import { totp } from "./totp";

export const PASSWORD = "a sentence long enough to pass";

type Sql = ReturnType<typeof postgres>;

/** The token from the newest invitation emailed to this address. */
export async function inviteToken(sql: Sql, email: string): Promise<string> {
  const [mail] = await sql<Array<{ body: string }>>`select body from email_log where purpose = 'invite' and "to" = ${email} order by id desc limit 1`;
  const token = mail?.body.match(/\/invite\/([\w-]+)/)?.[1];
  if (!token) throw new Error(`no invitation for ${email}`);
  return token;
}

/** A code the server has not seen yet: Better Auth takes each code once, so wait for the next one if needed. */
const used = new Map<string, string>();
export async function freshCode(secret: string): Promise<string> {
  for (;;) {
    const code = totp(secret);
    if (used.get(secret) !== code) {
      used.set(secret, code);
      return code;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

export interface Person {
  page: Page;
  context: BrowserContext;
  email: string;
  name: string;
  secret: string | null;
}

/** Accepts the newest invitation to `email` in a new browser, and sets up the app when the role asks for it. */
export async function join(browser: Browser, sql: Sql, email: string, name: string, opts: { twoFactor: boolean; viewport?: { width: number; height: number }; dark?: boolean; qrShot?: string }): Promise<Person> {
  const context = await browser.newContext({ viewport: opts.viewport ?? { width: 1280, height: 800 } });
  if (opts.dark) await context.addInitScript(() => localStorage.setItem("londa-theme", "dark"));
  const page = await context.newPage();
  await page.goto(`/invite/${await inviteToken(sql, email)}`);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByLabel("The same password again").fill(PASSWORD);
  await page.getByTestId("accept-invite").click();
  let secret: string | null = null;
  if (opts.twoFactor) {
    await expect(page).toHaveURL(/\/account\/security$/);
    secret = await setUpApp(page, PASSWORD, opts.qrShot);
  } else {
    await expect(page).not.toHaveURL(/\/invite\//);
  }
  return { page, context, email, name, secret };
}

/** The three steps on the security page. Gives back the key, as an authenticator app would keep it. */
export async function setUpApp(page: Page, password = PASSWORD, qrShot?: string): Promise<string> {
  await page.getByLabel("Your password").fill(password);
  await page.getByTestId("two-factor-begin").click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await expect(page.getByTestId("backup-codes").locator("li")).toHaveCount(10);
  // The square is black on white in either theme: an app's camera reads dark cells on a light ground.
  const qr = page.getByTestId("totp-qr");
  expect(await qr.locator("rect").evaluate((el) => getComputedStyle(el).fill)).toBe("rgb(255, 255, 255)");
  expect(await qr.locator("path").evaluate((el) => getComputedStyle(el).fill)).toBe("rgb(0, 0, 0)");
  if (qrShot) await page.screenshot({ path: qrShot, fullPage: true });
  await page.getByLabel("Six-digit code").fill(await freshCode(secret));
  await page.getByTestId("two-factor-finish").click();
  await expect(page).not.toHaveURL(/\/account\/security$/);
  return secret;
}

/** Signs in from the sign-in page, with the app's code when the account has one. */
export async function signIn(page: Page, email: string, secret: string | null, password = PASSWORD): Promise<void> {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByTestId("sign-in").click();
  if (secret) {
    await expect(page).toHaveURL(/\/sign-in\/code$/);
    await page.getByLabel("Code from your authenticator app").fill(await freshCode(secret));
    await page.getByTestId("verify-code").click();
  }
  await expect(page).not.toHaveURL(/\/sign-in/);
}

export async function railLabels(page: Page): Promise<string[]> {
  await expect(page.getByTestId("rail").getByRole("link").first()).toBeVisible();
  return (await page.getByTestId("rail").getByRole("link").allTextContents()).map((s) => s.trim()).filter(Boolean);
}

/** Not signed in as anyone. The tests run with sample data on, so a signed-out page is the public demo. */
export async function expectSignedOut(page: Page): Promise<void> {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await expect(page.getByText("This demo needs no sign-in", { exact: false })).toBeVisible();
  await expect(page.getByTestId("signed-in-email")).toHaveCount(0);
  await page.keyboard.press("Escape");
}
