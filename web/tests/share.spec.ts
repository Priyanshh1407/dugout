import { test, expect } from "@playwright/test";

test("share page shows the score and links back into the match (S1)", async ({ page }) => {
  await page.goto("/share/3-1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("I out-captained the captains 3–1.");
  await page.getByRole("link", { name: /Make your own calls/ }).click();
  await expect(page.getByTestId("over-counter")).toHaveText("14.0");
});

test("the link preview is a real 1200×630 PNG, wired into the page's meta tags", async ({ page, request }) => {
  await page.goto("/share/3-1");
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(og).toContain("/share/3-1/opengraph-image");
  const r = await request.get(new URL(og!).pathname + new URL(og!).search);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toBe("image/png");
  const png = await r.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]); // IHDR width/height
});

test("an impossible score shows the not-found page and is never indexed", async ({ page }) => {
  // With Cache Components the response streams with 200 and Next adds noindex (documented
  // in next/dist/docs .../loading.md "Status codes"), so check what the visitor and crawlers get.
  await page.goto("/share/20-5");
  await expect(page.getByText(/could not be found|404/i).first()).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(1);
});

test("share button hands the right link to the phone's share sheet", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { shared: unknown[] }).shared = [];
    navigator.share = async (d) => { (window as unknown as { shared: unknown[] }).shared.push(d); };
  });
  await page.goto("/?at=2.19.0");
  await page.evaluate(() => localStorage.setItem("dugout.calls.v1", JSON.stringify({ fan: 3, captain: 1, done: { x: {} } })));
  await page.reload();
  await page.getByTestId("share").click();
  const shared = await page.evaluate(() => (window as unknown as { shared: { url: string; text: string }[] }).shared);
  expect(shared[0].url).toMatch(/\/share\/3-1$/);
  expect(shared[0].text).toContain("I out-captained the captains 3–1");
});
