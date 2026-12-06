import { test, expect } from "@playwright/test";

test("installable: manifest with icons (S5)", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const m = await (await request.get(href!)).json();
  expect(m.display).toBe("standalone");
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect((await request.get("/icon-512.png")).headers()["content-type"]).toBe("image/png");
  expect((await request.get("/sw.js")).headers()["cache-control"]).toContain("no-store");
});

test("after one visit the replay works offline, and the captains' choices weren't precached", async ({ page, context }) => {
  await page.goto("/?at=2.12.0&paused=1");
  await expect(page.getByTestId("over-counter")).toHaveText("12.0");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const cached = await page.evaluate(async () => (await (await caches.open("dugout-v1")).keys()).map((r) => new URL(r.url).pathname));
  expect(cached).toEqual(expect.arrayContaining(["/", "/data/match.json", "/data/forks.json"]));
  expect(cached).not.toContain("/data/reveals.json");

  await context.setOffline(true);
  await page.goto("/?at=2.19.0&paused=1");
  await expect(page.getByTestId("over-counter")).toHaveText("19.0");
  await page.getByRole("button", { name: /bowls the 20th/ }).first().click();
  await expect(page.getByTestId("fork-odds")).toContainText("%");
  // typed what-ifs still work offline: the API fails, the in-page rules parser answers
  await page.getByLabel("Ask a what-if").fill("shadab bowls the 20th");
  await page.getByRole("button", { name: "Test it" }).click();
  await expect(page.getByTestId("fork-odds")).toContainText("%");
  await context.setOffline(false);
});
