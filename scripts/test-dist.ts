/** 配信用の静的アセットを幹事・参加者の独立したブラウザコンテキストで開く。 */
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright";
import { createTestHarness } from "wrangler";

async function openPage(page: Page, url: string) {
  const [wasm, document] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(".wasm")),
    page.goto(url),
  ]);
  assert.equal(document?.status(), 200, "画面を取得できる");
  const csp = await document.headerValue("content-security-policy");
  assert.match(csp ?? "", /(?:^|;)\s*script-src 'self' 'wasm-unsafe-eval'\s*(?:;|$)/, "配信用の CSP が有効");
  assert.equal(wasm.status(), 200, "Wasm を取得できる");
  assert.equal(await wasm.headerValue("content-type"), "application/wasm");
}

const server = createTestHarness({ workers: [{ configPath: "./wrangler.jsonc" }] });
try {
  const { url } = await server.listen();
  const browser = await chromium.launch();
  try {
    const organizer = await browser.newPage();
    organizer.setDefaultTimeout(10_000);
    await openPage(organizer, url.href);
    await organizer.getByRole("spinbutton", { name: "参加人数" }).fill("8");
    await organizer.getByRole("button", { name: "卓分けを作る", exact: true }).click();
    const rows = 'table[data-layout="person"] tbody tr';
    await organizer.locator(rows).first().waitFor();
    const expected = await organizer.locator(rows).allInnerTexts();
    assert.equal(expected.length, 8);
    assert.equal(await organizer.locator(rows).first().locator("td").count(), 3);
    const link = organizer.url();
    assert.ok(new URL(link).hash.length > 1, "卓分けの共有リンクができる");
    await organizer.close();

    // browser.newPage は新しいコンテキストも作る。幹事の履歴・ストレージ・キャッシュを持ち込まない。
    const participant = await browser.newPage();
    participant.setDefaultTimeout(10_000);
    await openPage(participant, link);
    await participant.locator(rows).first().waitFor();
    assert.deepEqual(await participant.locator(rows).allInnerTexts(), expected, "共有リンクから全員の卓が復元される");
    assert.equal(participant.url(), link);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
