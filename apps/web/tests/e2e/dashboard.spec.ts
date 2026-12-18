import { expect, test } from "@playwright/test";
import { createCardForBrowserTest, loginWithOtp } from "./helpers";

test("seeded overview and card inventory render", async ({ page }) => {
  await loginWithOtp(page);
  await expect(
    page.getByRole("heading", { name: /Welcome back, Mustafa/ }),
  ).toBeVisible();

  await page
    .getByRole("link", { name: "My Cards", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/dashboard\/cards/);
  await expect(
    page.getByRole("heading", { name: "My Cards", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "NF-000001", exact: true }),
  ).toBeVisible();
});

test("a newly issued card can be activated and opened in the browser", async ({
  page,
  request,
}) => {
  const card = await createCardForBrowserTest(request);
  await loginWithOtp(page);
  await page.goto("/dashboard/cards");

  await page
    .getByRole("button", { name: "Activate a card", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Activate a card" });
  await dialog
    .getByLabel("Activation code", { exact: true })
    .fill(card.activationCode);
  await dialog.getByRole("button", { name: "Activate", exact: true }).click();

  await expect(
    page.getByText("Card activated", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: card.serial, exact: true }),
  ).toBeVisible();

  // The API-issued NFC URL must resolve to the same public identity after claim.
  await page.goto(new URL(card.nfcUrl).pathname);
  await expect(page).toHaveURL(/\/p\/mustafa/);
  await expect(
    page.getByRole("heading", { name: "Mustafa Aboalazm", exact: true }),
  ).toBeVisible();
});
