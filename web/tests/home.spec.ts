import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import match from "../public/data/match.json" with { type: "json" };

test("replay advances balls", async ({ page }) => {
  await page.goto("/?at=2.10.0");
  await expect(page.getByTestId("over-counter")).toHaveText("10.0");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByTestId("over-counter")).not.toHaveText("10.0", { timeout: 5000 });
  await page.getByRole("button", { name: "Pause" }).click();
});

test("no console errors while playing at 4x", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?at=2.15.0");
  await page.getByRole("button", { name: "4×" }).click();
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForTimeout(3000);
  expect(errors).toEqual([]);
});

test("fork chip draws band and odds", async ({ page }) => {
  await page.goto("/?at=2.19.0&paused=1");
  await page.getByRole("button", { name: /bowls the 20th/ }).first().click();
  await expect(page.getByTestId("fork-band")).toBeVisible();
  await expect(page.getByTestId("fork-odds")).toContainText("%");
});

test("free-text what-if finds the precomputed fork", async ({ page }) => {
  await page.goto("/?at=2.13.0&paused=1");
  await page.getByLabel("Ask a what-if").fill("agar Nawaz ki jagah Shadab last over daalta toh?");
  await page.getByRole("button", { name: "Test it" }).click();
  await expect(page.getByRole("heading", { name: /Shadab Khan bowls the 20th/i })).toBeVisible();
});

test("an impossible what-if gets a reason, not a fork", async ({ page }) => {
  await page.goto("/?at=2.19.0&paused=1");
  await page.getByLabel("Ask a what-if").fill("rauf bowls the 20th");
  await page.getByRole("button", { name: "Test it" }).click();
  await expect(page.getByRole("status")).toContainText("4 overs");
});

test("scrubbing to another over clears the fork", async ({ page }) => {
  await page.goto("/?at=2.19.0&paused=1");
  await page.getByRole("button", { name: /bowls the 20th/ }).first().click();
  await expect(page.getByTestId("fork-band")).toBeVisible();
  await page.getByRole("button", { name: "Chase" }).click();
  await expect(page.getByTestId("fork-band")).toHaveCount(0);
});

test("explain opens with keyboard", async ({ page }) => {
  await page.goto("/?at=2.12.0&paused=1");
  await page.getByRole("button", { name: "required rate" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("In this match");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: "required rate" })).toBeFocused();
});

test("explain closes on a click outside", async ({ page }) => {
  await page.goto("/?at=2.12.0&paused=1");
  await page.getByRole("button", { name: "run rate", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("ladder positions match the data within 1 px per run", async ({ page }) => {
  for (const at of ["2.5.0", "2.12.3", "2.19.0"]) {
    await page.goto(`/?at=${at}&paused=1`);
    await expect(page.getByTestId("ladder")).toBeVisible();
    for (const id of ["score", "target", "proj"]) {
      const g = page.getByTestId(`ladder-${id}`);
      const y = Number(await g.getAttribute("data-y"));
      const runs = Number((await g.textContent())!.split(" ")[0]);
      expect(Math.abs(y - runs * 2)).toBeLessThanOrEqual(1);
    }
  }
  expect(match.timeline.innings[1].target).toBe(160);
});

test("no serious accessibility issues", async ({ page }) => {
  await page.goto("/?at=2.12.0&paused=1");
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact!))).toEqual([]);
});

test("no serious accessibility issues with a fork open", async ({ page }) => {
  await page.goto("/?at=2.19.0&paused=1");
  await page.getByRole("button", { name: /bowls the 20th/ }).first().click();
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact!))).toEqual([]);
});

test("usable at 390 px: nothing wider than the screen, at many balls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const at of ["1.0.0", "1.19.4", "2.6.1", "2.19.0"]) {
    await page.goto(`/?at=${at}&paused=1`);
    await expect(page.getByTestId("over-counter")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, at).toBeLessThanOrEqual(0);
  }
});

for (const width of [1440, 390]) {
  test(`visual snapshot ${width}`, async ({ page }) => {
    test.skip(!!process.env.CI, "baselines are per-OS; run locally");
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?at=2.12.0&paused=1&static=1");
    await expect(page.getByTestId("over-counter")).toHaveText("12.0");
    await expect(page).toHaveScreenshot(`home-${width}.png`, { maxDiffPixelRatio: 0.01, fullPage: true });
  });
}

test.describe("key-moment chips (S3)", () => {
  const cases: [string, RegExp | string][] = [
    ["Toss", "0.0"], ["Chase", "0.0"], ["31/4", "6.1"], ["Kohli v Rauf", "18.4"], ["Last over", "19.0"], ["Free hit", "19.3"], ["Last ball", "19.5"],
  ];
  for (const [label, overs] of cases) {
    test(`"${label}" jumps to ${overs} overs`, async ({ page }) => {
      await page.goto("/?at=1.10.0&paused=1");
      await page.getByTestId(`moment-${label}`).click();
      await expect(page.getByTestId("over-counter")).toHaveText(overs);
      if (label === "Free hit") await expect(page.getByText("Free hit next ball.")).toBeVisible();
    });
  }
});

test("player card: tap a batter, see fitted numbers with the sample size (S4)", async ({ page }) => {
  await page.goto("/?at=2.12.0&paused=1");
  await page.getByRole("button", { name: "Virat Kohli" }).click();
  const card = page.getByRole("dialog", { name: /Virat Kohli: batting/ });
  await expect(card).toContainText("Gets out less often than an average batter (0.72×)");
  await expect(card).toContainText("From 1,151 balls faced");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(page.getByRole("button", { name: "Virat Kohli" })).toBeFocused();
});

test("player card: the bowler too, with no accessibility issues", async ({ page }) => {
  await page.goto("/?at=2.19.0&paused=1");
  await page.getByRole("button", { name: "Nawaz", exact: true }).click();
  await expect(page.getByRole("dialog", { name: /Mohammad Nawaz: bowling/ })).toContainText("From 366 balls bowled");
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact!))).toEqual([]);
});
