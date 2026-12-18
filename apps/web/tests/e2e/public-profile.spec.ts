import { expect, test } from "@playwright/test";

test("public profile renders seeded content and removes the traffic source", async ({
  page,
}) => {
  await page.goto("/p/mustafa?s=qr");
  await expect(
    page.getByRole("heading", { name: "Mustafa Aboalazm", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/p\/mustafa$/);
  await expect(
    page.getByRole("link", { name: "Save contact", exact: true }),
  ).toHaveAttribute("href", /\/api\/public\/profiles\/mustafa\/vcf/);
});

test("contact exchange requires explicit consent before submission", async ({
  page,
}) => {
  await page.goto("/p/mustafa");
  await page
    .getByRole("button", { name: "Exchange contact", exact: true })
    .click();
  const dialog = page.getByRole("dialog");

  await dialog.getByLabel("Full name", { exact: true }).fill("Browser Tester");
  await dialog
    .getByLabel("Work email", { exact: true })
    .fill("browser@example.test");
  const submit = dialog.getByRole("button", {
    name: "Share my contact",
    exact: true,
  });
  await expect(submit).toBeDisabled();

  await dialog.locator('input[type="checkbox"]').check();
  await expect(submit).toBeEnabled();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("unknown public profiles return a not-found response", async ({
  page,
}) => {
  const response = await page.goto("/p/does-not-exist");
  expect(response?.status()).toBe(404);
});
