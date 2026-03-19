// @ts-check
const { defineConfig, devices } = require("@playwright/test");

/**
 * Playwright configuration for NCAA Bracket E2E tests.
 * Starts the Flask app automatically unless BASE_URL is set externally.
 */
module.exports = defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",

  use: {
    baseURL: process.env.BASE_URL || "http://localhost:8000",
    headless: true,
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },

  // Start Flask dev server before running tests (unless BASE_URL is set to an external host)
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "python3 app/main.py",
        url: "http://localhost:8000/bracket/health",
        reuseExistingServer: !process.env.CI,
        timeout: 20_000,
      },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
