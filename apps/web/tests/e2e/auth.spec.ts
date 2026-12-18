import { expect, test } from "@playwright/test";
import { loginWithOtp } from "./helpers";

test("protected dashboard pages redirect visitors to sign in", async ({
  page,
}) => {
  await page.goto("/dashboard/cards");
  await expect(page).toHaveURL(/\/login/);
  await expect(
    page.getByRole("heading", { name: "Sign in to NFSEE" }),
  ).toBeVisible();
});

test("seeded user signs in with the development OTP and signs out", async ({
  page,
}) => {
  await loginWithOtp(page);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("an expired session redirects client API calls to sign in", async ({
  page,
}) => {
  await loginWithOtp(page);
  await page.context().clearCookies();
  await page
    .getByRole("button", { name: "Notifications", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login/);
});
