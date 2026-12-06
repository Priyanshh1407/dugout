import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const revealsRequested = (page: Page) => {
  const seen: string[] = [];
  page.on("request", (r) => { if (r.url().includes("reveals.json")) seen.push(r.url()); });
  return seen;
};

test("death overs mode, call locks, captain's choice revealed later", async ({ page }) => {
  const reveals = revealsRequested(page);
  await page.goto("/?at=2.15.5");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("heading", { name: /DEATH OVERS/ })).toBeVisible({ timeout: 10000 });
  await page.getByTestId("call-option").first().click();
  await expect(page.getByTestId("call-status")).toContainText("Locked");
  await expect(page.getByTestId("captain-choice")).toHaveCount(0);
  expect(reveals).toEqual([]); // the captain's choice hasn't even been downloaded yet
  await expect(page.getByTestId("captain-choice")).toBeVisible({ timeout: 15000 });
  expect(reveals.length).toBe(1);
});

test("the 20th: hide the bowler while the call is open, reveal Nawaz after the ball, score it", async ({ page }) => {
  const reveals = revealsRequested(page);
  await page.goto("/?at=2.19.0");
  await expect(page.getByTestId("need-hero")).toContainText("16");
  await expect(page.getByText("Nawaz to bowl")).toBeVisible();
  await page.getByRole("button", { name: "Play" }).click();
  const dialog = page.getByRole("dialog", { name: /Who bowls the 20th/ });
  await expect(dialog).toBeVisible();
  await expect(page.getByText("Nawaz to bowl")).toHaveCount(0); // no spoiler while deciding
  await expect(page.getByTestId("death-table")).toHaveCount(0);
  expect(reveals).toEqual([]);
  await dialog.getByRole("button", { name: /Iftikhar Ahmed/ }).click();
  const choice = page.getByTestId("captain-choice");
  await expect(choice).toContainText("Mohammad Nawaz", { timeout: 15000 });
  await expect(choice).toContainText("85.9%");
  await expect(page.getByText("You beat the captain.")).toBeVisible();     // 89.6% vs 85.9%: hand-checked
  await expect(page.getByTestId("vs-score")).toContainText("1–0");
});

test("a countdown that runs out is no call, and scores nothing", async ({ page }) => {
  await page.goto("/?at=2.19.0");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("dialog", { name: /Who bowls the 20th/ })).toBeVisible();
  await expect(page.getByTestId("call-status")).toContainText("No call", { timeout: 12000 }); // 8 s in death overs
  await expect(page.getByTestId("captain-choice")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("No call. Nothing scored.")).toBeVisible();
  await expect(page.getByTestId("vs-score")).toContainText("0–0");
});

test("each decision opens once; the score survives a refresh", async ({ page }) => {
  await page.goto("/?at=2.19.0");
  await page.getByRole("button", { name: "Play" }).click();
  await page.getByRole("dialog", { name: /Who bowls the 20th/ }).getByRole("button", { name: /Iftikhar/ }).click();
  await expect(page.getByTestId("captain-choice")).toBeVisible({ timeout: 15000 });
  await page.reload();
  await expect(page.getByTestId("vs-score")).toContainText("1–0");
  await page.getByRole("button", { name: "Play" }).click(); // back at 2.19.0: already called
  await expect(page.getByTestId("over-counter")).not.toHaveText("19.0", { timeout: 5000 });
  await expect(page.getByRole("dialog", { name: /Who bowls the 20th/ })).toHaveCount(0);
});

test("who walks in: Karthik is hidden until the call, then revealed", async ({ page }) => {
  await page.goto("/?at=2.19.0");
  await page.evaluate(() => localStorage.setItem("dugout.calls.v1", JSON.stringify({
    fan: 0, captain: 0, done: { "2-o20-bowler": { call: null, actual: "Mohammad Nawaz", win: {}, fan: 0, captain: 0 } } })));
  await page.reload();
  await page.getByRole("button", { name: "Play" }).click();
  const dialog = page.getByRole("dialog", { name: /Hardik Pandya is out/ });
  await expect(dialog).toBeVisible({ timeout: 5000 });
  await expect(dialog.getByTestId("call-option").first()).toContainText("Dinesh Karthik");
  await expect(page.locator(".crease")).not.toContainText("Dinesh Karthik"); // hidden while deciding
  await dialog.getByRole("button", { name: /Ravichandran Ashwin/ }).click();
  await expect(page.getByTestId("captain-choice")).toContainText("Dinesh Karthik", { timeout: 15000 });
});

test("death overs switch on and off at the right balls in both innings", async ({ page }) => {
  const phase = () => page.locator(".dugout").getAttribute("data-phase");
  for (const [at, want] of [["1.14.5", "normal"], ["1.15.0", "death"], ["1.19.5", "death"], ["2.0.0", "normal"],
    ["2.14.5", "normal"], ["2.15.0", "death"]] as const) {
    await page.goto(`/?at=${at}&paused=1`);
    await expect(page.getByTestId("over-counter")).toBeVisible();
    expect(await phase(), at).toBe(want);
  }
  await page.goto("/?at=2.19.0&paused=1");
  await page.getByRole("slider", { name: "Replay position" }).press("End");
  expect(await phase()).toBe("normal");
  await expect(page.getByTestId("innings-summary")).toContainText("left with Mohammad Nawaz for the 20th");
});

test("death table matches the precomputed numbers and opens a fork", async ({ page }) => {
  await page.goto("/?at=2.19.0&paused=1");
  const rows = page.getByTestId("death-table");
  await expect(rows).toContainText("Iftikhar Ahmed");
  await expect(rows).toContainText("89.6%");
  await expect(rows).toContainText("85.9%");
  await rows.getByRole("button", { name: /Iftikhar Ahmed/ }).click();
  await expect(page.getByTestId("fork-odds")).toContainText("%");
});

test("wicket banner on a wicket ball", async ({ page }) => {
  await page.goto("/?at=2.6.1&paused=1"); // Axar run out
  await expect(page.getByTestId("wicket-banner")).toContainText("Axar Patel");
});

test("captain's call card has no serious accessibility issues", async ({ page }) => {
  await page.goto("/?at=2.19.0");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("dialog", { name: /Who bowls the 20th/ })).toBeVisible();
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact!))).toEqual([]);
});

test("phone: call buttons are thumb-sized and nothing overflows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?at=2.19.0");
  await page.getByRole("button", { name: "Play" }).click();
  const btn = page.getByTestId("call-option").first();
  await expect(btn).toBeVisible();
  const box = (await btn.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("no flashing and an instant theme switch", async ({ page }) => {
    await page.goto("/?at=2.19.0&paused=1");
    const anim = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).animationName);
    expect(await anim(".heat")).toBe("none");
    await page.goto("/?at=2.6.1&paused=1");
    await expect(page.getByTestId("wicket-banner")).toBeVisible(); // still shown, just not flashed
    expect(await anim("[data-testid=wicket-banner]")).toBe("none");
  });
});
