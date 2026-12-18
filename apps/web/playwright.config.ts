import { defineConfig } from "@playwright/test";

const webUrl = process.env.PLAYWRIGHT_WEB_URL ?? "http://127.0.0.1:3000";
const apiUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:4000";
const ci = process.env.CI === "true";

/**
 * Browser tests run against the real Next.js app and NestJS API.
 * Build both apps and provide DATABASE_URL before running them; see
 * tests/e2e/README.md. Existing local servers are reused when present.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  // The suite shares seeded data and development OTP rate limits.
  workers: 1,
  retries: ci ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "list",
  outputDir: "./test-results",
  use: {
    baseURL: webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "npm run start:prod -w api",
      url: `${apiUrl}/health`,
      reuseExistingServer: !ci,
      timeout: 120_000,
      env: {
        PORT: new URL(apiUrl).port || "4000",
        PUBLIC_WEB_URL: webUrl,
        OTP_DEV_LOG: "true",
      },
    },
    {
      command: "npm run start -w web -- --hostname 0.0.0.0",
      url: webUrl,
      reuseExistingServer: !ci,
      timeout: 120_000,
      env: { API_URL: apiUrl },
    },
  ],
});
