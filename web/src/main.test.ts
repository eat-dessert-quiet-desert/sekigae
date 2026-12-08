import { expect, it, vi } from "vitest";
import { testEngine } from "./test-engine.ts";
import { h } from "./view/dom.ts";

it("計算中は二重に押せず、結果では番号や表示を選んでもフォーカスが残る", async () => {
  await testEngine();
  const app = h("main", { id: "app" });
  const bar = h("nav", { id: "bar" });
  document.body.append(app, bar);
  history.replaceState(null, "", "#broken");
  await import("./main.ts");
  await vi.waitFor(() =>
    expect(app.querySelector('[role="alert"]')?.textContent).toBe("このリンクの卓分けは開けません"),
  );

  const make = bar.querySelector("button")!;
  make.click();
  expect(make.disabled).toBe(true);
  expect(make.getAttribute("aria-busy")).toBe("true");
  await vi.waitFor(() => expect(app.querySelector('[data-layout="person"]')).not.toBeNull());
  expect(app.querySelector('[role="alert"]')).toBeNull();

  const number = app.querySelector<HTMLButtonElement>('button[aria-label="2番"]')!;
  number.focus();
  number.click();
  expect(document.activeElement).toBe(number);
  expect(number.getAttribute("aria-pressed")).toBe("true");

  const [byPerson, byTable] = app.querySelectorAll<HTMLButtonElement>('[role="group"] button');
  byTable!.focus();
  byTable!.click();
  expect(document.activeElement).toBe(byTable);
  expect(app.querySelector('[data-layout="table"]')).not.toBeNull();
  byPerson!.click();
  expect(app.querySelector('button[aria-label="2番"]')?.getAttribute("aria-pressed")).toBe("true");
});
