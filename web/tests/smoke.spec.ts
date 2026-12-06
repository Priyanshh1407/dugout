import { test, expect } from "@playwright/test";

test("home page loads", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Dugout/);
  await expect(page.getByRole("heading", { name: "DUGOUT" })).toBeVisible();
});
