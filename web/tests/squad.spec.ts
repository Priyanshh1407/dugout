import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("both squads listed in batting order, with captains and keepers, and tappable", async ({ page }) => {
  await page.goto("/?at=1.0.0&paused=1");
  await page.getByText("See the full squads").click();
  const squad = page.getByTestId("squad");
  await expect(squad.locator("ol").nth(0).locator("li")).toHaveCount(11);
  await expect(squad.locator("ol").nth(1).locator("li")).toHaveCount(11);
  await expect(squad).toContainText("Babar Azam (c)");
  await expect(squad).toContainText("Mohammad Rizwan (wk)");
  await squad.getByRole("button", { name: "Virat Kohli" }).click();
  const card = page.getByRole("dialog", { name: /Virat Kohli: profile/ });
  await expect(card).toContainText("Batting");
  await expect(card).toContainText("From 1,151 balls faced");
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact!))).toEqual([]);
});

test("India fans don't get Pakistan's calls; the choice survives a reload", async ({ page }) => {
  await page.goto("/?at=2.19.0");
  await page.getByTestId("side-India").click();
  await expect(page.getByTestId("side-note")).toContainText("India's 9 calls");
  await page.reload();
  await expect(page.getByTestId("side-India")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByTestId("over-counter")).not.toHaveText("19.0", { timeout: 5000 });
  await expect(page.getByRole("dialog", { name: /Who bowls the 20th/ })).toHaveCount(0); // Pakistan's call
});

test("Pakistan fans make Babar's call for the 20th", async ({ page }) => {
  await page.goto("/?at=2.19.0&side=Pakistan");
  await expect(page.getByTestId("side-note")).toContainText("Babar Azam today");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("dialog", { name: /Who bowls the 20th/ })).toBeVisible();
});

test("the result card stays on top of the footer when scrolled to the bottom", async ({ page }) => {
  await page.goto("/?at=2.19.0");
  await page.getByRole("button", { name: "Play" }).click();
  await page.getByRole("dialog", { name: /Who bowls the 20th/ }).getByRole("button", { name: /Iftikhar/ }).click();
  const card = page.getByTestId("captain-choice");
  await expect(card).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const sheet = page.locator(".call-dock.reveal");
  await page.waitForTimeout(800); // the 320 ms slide-up has finished
  const onTop = await sheet.evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (const [x, y] of [[r.left + 40, r.top + r.height * 0.6], [r.left + r.width / 2, r.bottom - 30]]) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !el.contains(hit)) return `covered by ${hit ? hit.outerHTML.slice(0, 80) : "nothing"}`;
    }
    return "ok";
  });
  expect(onTop).toBe("ok");
});
