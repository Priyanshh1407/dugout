// Runs against the deployed site:  BASE_URL=https://<your-app>.vercel.app npx playwright test prod-smoke
// (also runs locally against the built app, and every 6 hours in GitHub Actions: .github/workflows/prod-smoke.yml)
import { test, expect } from "@playwright/test";

test("deployed app serves the demo story", async ({ page }) => {
  await page.goto("/?at=2.19.0&paused=1");
  await expect(page.getByTestId("over-counter")).toBeVisible();
  await page.getByRole("button", { name: /bowls the 20th/ }).first().click();
  await expect(page.getByTestId("fork-odds")).toContainText("%");
});

test("deployed app: the backtest report is public", async ({ page }) => {
  await page.goto("/backtest");
  await expect(page.getByRole("heading", { name: "Backtest", level: 1 })).toBeVisible();
  await expect(page.getByRole("table").first()).toContainText("0.1664");
});

test("deployed app: a typed what-if gets an answer (LLM or the rules fallback)", async ({ page }) => {
  await page.goto("/?at=2.13.0&paused=1");
  await page.getByLabel("Ask a what-if").fill("agar Nawaz ki jagah Shadab last over daalta toh?");
  await page.getByRole("button", { name: "Test it" }).click();
  await expect(page.getByRole("heading", { name: /Shadab Khan bowls the 20th/i })).toBeVisible({ timeout: 15000 });
});

test("how it works: the 3-line explanation and the same numbers as the report", async ({ page }) => {
  await page.goto("/how-it-works");
  await expect(page.getByRole("heading", { name: "How it works", level: 1 })).toBeVisible();
  await expect(page.getByRole("table").first()).toContainText("0.1664");
  await expect(page.getByRole("table").first()).toContainText("0.1824");
  await expect(page.getByRole("img", { name: /Calibration/ })).toBeVisible();
});
