import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const DEMO_EMAIL = "demo@nfsee.test";
export const API_URL = process.env.E2E_API_URL ?? "http://127.0.0.1:4000";

/** Use the same development OTP flow as the API smoke test. */
export async function loginWithOtp(page: Page, email = DEMO_EMAIL) {
  await page.goto("/login");
  await page.getByLabel("Work email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send code", exact: true }).click();

  const devHint = page
    .locator("p")
    .filter({ hasText: "Dev mode: your code is" });
  await expect(devHint).toBeVisible();
  const code = (await devHint.locator("strong").innerText()).trim();
  expect(code).toMatch(/^\d{6}$/);

  await page.getByLabel("6-digit code", { exact: true }).fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(
    page.getByRole("heading", { name: /Welcome back/ }),
  ).toBeVisible();
}

/** Arrange test data through the real API without consuming seed-cards.csv. */
export async function apiLogin(request: APIRequestContext, email: string) {
  const requested = await request.post(`${API_URL}/auth/request-otp`, {
    data: { email },
  });
  expect(requested.ok()).toBeTruthy();
  const body = (await requested.json()) as { devCode?: string };
  expect(body.devCode).toMatch(/^\d{6}$/);

  const verified = await request.post(`${API_URL}/auth/verify-otp`, {
    data: { email, code: body.devCode },
  });
  expect(verified.ok()).toBeTruthy();
}

export async function createCardForBrowserTest(request: APIRequestContext) {
  await apiLogin(request, "admin@nfsee.test");
  const response = await request.post(`${API_URL}/admin/card-batches`, {
    data: { name: `Browser E2E ${Date.now()}`, quantity: 1 },
  });
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as {
    cards: { serial: string; activationCode: string; nfcUrl: string }[];
  };
  expect(body.cards).toHaveLength(1);
  return body.cards[0];
}
