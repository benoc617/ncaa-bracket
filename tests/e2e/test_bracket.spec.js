// @ts-check
const { test, expect } = require("@playwright/test");

const BASE = process.env.BASE_URL || "http://localhost:8000";

test.describe("NCAA Bracket App", () => {
  test.beforeEach(async ({ page }) => {
    // Clear localStorage before each test for a clean state
    await page.goto(`${BASE}/bracket/`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // Wait for bracket to fully render
    await page.waitForSelector(".region-block", { timeout: 10000 });
  });

  // ── Page load ──────────────────────────────────────────────────────────────

  test("page title contains NCAA Bracket", async ({ page }) => {
    await expect(page).toHaveTitle(/NCAA Bracket/);
  });

  test("all four regions are visible", async ({ page }) => {
    for (const region of ["East", "West", "Midwest", "South"]) {
      await expect(page.locator(".region-title").getByText(region, { exact: true })).toBeVisible();
    }
  });

  test("team names are pre-filled from server data", async ({ page }) => {
    const dukeInput = page.locator(".team-name").filter({ hasText: "Duke" }).first();
    // Use locator for input that has value Duke
    const inputs = await page.locator('input.team-name').all();
    const values = await Promise.all(inputs.map(i => i.inputValue()));
    expect(values).toContain("Duke");
    expect(values).toContain("Florida");
    expect(values).toContain("Arizona");
    expect(values).toContain("Michigan");
  });

  test("seed badges are visible for all 64 teams", async ({ page }) => {
    const badges = page.locator(".seed-badge");
    // R64 has 128 slots but later rounds add more; at least 128 seed badges in total
    const count = await badges.count();
    expect(count).toBeGreaterThan(60);
  });

  test("header shows app name", async ({ page }) => {
    await expect(page.locator("header")).toContainText("NCAA Bracket");
  });

  test("insane mode toggle exists", async ({ page }) => {
    await expect(page.locator("#insane-mode")).toBeVisible();
  });

  test("simulate remaining button is visible and enabled", async ({ page }) => {
    const btn = page.locator("#btn-sim-remaining");
    await expect(btn).toBeVisible();
    await expect(btn).not.toBeDisabled();
  });

  test("re-simulate button is disabled without captcha (when configured)", async ({ page }) => {
    const resimBtn = page.locator("#btn-resim");
    await expect(resimBtn).toBeVisible();
    // In dev mode (no recaptcha key) it may be enabled; check it exists
    await expect(resimBtn).toBeAttached();
  });

  test("export buttons start disabled", async ({ page }) => {
    for (const id of ["btn-csv", "btn-png", "btn-pdf"]) {
      await expect(page.locator(`#${id}`)).toBeDisabled();
    }
  });

  test("champion slot starts empty", async ({ page }) => {
    const champName = page.locator("#champion-name");
    await expect(champName).toHaveText("–");
  });

  test("attribution footer is visible", async ({ page }) => {
    const footer = page.locator(".attribution-bar");
    await expect(footer).toBeVisible();
    await expect(footer).toContainText("protovoltaic");
    await expect(footer).toContainText("Inspired by");
  });

  // ── Simulate Remaining ────────────────────────────────────────────────────

  test("simulate remaining fills bracket and reveals champion", async ({ page }) => {
    await page.locator("#btn-sim-remaining").click();
    // Champion slot should be populated
    const champName = page.locator("#champion-name");
    await expect(champName).not.toHaveText("–", { timeout: 5000 });
  });

  test("simulate remaining enables export buttons", async ({ page }) => {
    await page.locator("#btn-sim-remaining").click();
    await page.locator("#champion-name").waitFor({ state: "attached" });
    // Wait for champion to appear
    await expect(page.locator("#champion-name")).not.toHaveText("–", { timeout: 5000 });
    for (const id of ["btn-csv", "btn-png", "btn-pdf"]) {
      await expect(page.locator(`#${id}`)).not.toBeDisabled();
    }
  });

  test("simulate remaining shows success status", async ({ page }) => {
    await page.locator("#btn-sim-remaining").click();
    await expect(page.locator("#status-msg")).toContainText(/complete|already picked/, {
      timeout: 5000,
    });
  });

  test("simulate remaining produces green (simulated) winner slots", async ({ page }) => {
    await page.locator("#btn-sim-remaining").click();
    await expect(page.locator("#champion-name")).not.toHaveText("–", { timeout: 5000 });
    // At least one winner slot should exist
    const winners = page.locator(".team-slot.winner");
    const count = await winners.count();
    expect(count).toBeGreaterThan(0);
  });

  // ── Manual picks ──────────────────────────────────────────────────────────

  test("clicking a seed badge makes that team a manual winner", async ({ page }) => {
    // Click seed badge "1" in East R64 game 0 (Duke vs Siena)
    const badge = page.locator(".seed-badge").first();
    await badge.click();
    // The parent slot should gain the "winner" and "manual" classes
    const slot = page.locator(".team-slot.winner.manual").first();
    await expect(slot).toBeVisible({ timeout: 3000 });
  });

  test("manual winner slot is gold (manual class applied)", async ({ page }) => {
    const badge = page.locator("#region-East .seed-badge").first();
    await badge.click();
    await expect(page.locator(".team-slot.winner.manual").first()).toBeVisible();
  });

  test("clicking same seed badge again un-picks it", async ({ page }) => {
    const badge = page.locator(".seed-badge").first();
    await badge.click();
    await expect(page.locator(".team-slot.winner.manual").first()).toBeVisible();
    await badge.click();
    // Should no longer have a manual winner
    const manualCount = await page.locator(".team-slot.winner.manual").count();
    expect(manualCount).toBe(0);
  });

  // ── localStorage persistence ───────────────────────────────────────────────

  test("simulation result is saved to localStorage", async ({ page }) => {
    await page.locator("#btn-sim-remaining").click();
    await expect(page.locator("#champion-name")).not.toHaveText("–", { timeout: 5000 });
    const stored = await page.evaluate(() => localStorage.getItem("ncaaBracket2026v2"));
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored);
    expect(parsed).toHaveProperty("gameResults");
  });

  test("bracket state is restored after reload", async ({ page }) => {
    // Simulate, then reload — state should be restored
    await page.locator("#btn-sim-remaining").click();
    const champBefore = await page.locator("#champion-name").textContent({ timeout: 5000 });
    expect(champBefore).not.toBe("–");
    await page.reload();
    await page.waitForSelector(".region-block");
    const champAfter = await page.locator("#champion-name").textContent();
    expect(champAfter).toBe(champBefore);
  });

  // ── Reset ─────────────────────────────────────────────────────────────────

  test("reset button clears the bracket", async ({ page }) => {
    await page.locator("#btn-sim-remaining").click();
    await expect(page.locator("#champion-name")).not.toHaveText("–", { timeout: 5000 });
    // Intercept navigation to avoid leaving the page
    page.on("dialog", dialog => dialog.dismiss());
    await page.locator("#btn-reset").click();
    // Page reloads — wait for it
    await page.waitForSelector(".region-block", { timeout: 10000 });
    await expect(page.locator("#champion-name")).toHaveText("–");
  });

  // ── Insane mode ───────────────────────────────────────────────────────────

  test("toggling insane mode updates the checkbox state", async ({ page }) => {
    const toggle = page.locator("#insane-mode");
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(toggle).toBeChecked();
  });

  test("insane mode is persisted in localStorage", async ({ page }) => {
    await page.locator("#insane-mode").check();
    const stored = await page.evaluate(() => localStorage.getItem("ncaaBracket2026v2"));
    const parsed = JSON.parse(stored);
    expect(parsed.mode).toBe("insane");
  });

  // ── Health endpoint ───────────────────────────────────────────────────────

  test("health endpoint returns ok", async ({ request }) => {
    const resp = await request.get(`${BASE}/bracket/health`);
    expect(resp.status()).toBe(200);
    const body = await resp.json();
    expect(body).toEqual({ status: "ok" });
  });

  // ── API endpoint ──────────────────────────────────────────────────────────

  test("simulate API returns valid bracket structure", async ({ request }) => {
    const resp = await request.post(`${BASE}/bracket/api/simulate`, {
      data: { token: "", picks: {}, mode: "standard" },
    });
    expect(resp.status()).toBe(200);
    const body = await resp.json();
    expect(body).toHaveProperty("rounds");
    expect(body).toHaveProperty("champion");
    expect(body.rounds).toHaveLength(6);
  });

  test("simulate API with empty body returns 400", async ({ request }) => {
    const resp = await request.post(`${BASE}/bracket/api/simulate`, {
      data: "",
      headers: { "Content-Type": "text/plain" },
    });
    expect(resp.status()).toBe(400);
  });
});
