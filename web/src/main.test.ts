import { expect, it, vi } from "vitest";
import * as engines from "./engine.ts";
import { search } from "./search.ts";
import { testEngine } from "./test-engine.ts";
import { h } from "./view/dom.ts";

vi.mock("./search.ts", () => ({ search: vi.fn() }));

it("共有リンクの選択、切替、作成と履歴移動で同じ卓とフォーカスを保つ", async () => {
  const engine = await testEngine();
  const open = vi.spyOn(engine, "open");
  vi.spyOn(engines, "loadEngine").mockResolvedValue(engine);
  const first = engine.make({ people: 12, tables: 3, rounds: 3 }, 1);
  const second = engine.make(first.plan, 2);
  const app = h("main", { id: "app" });
  const bar = h("nav", { id: "bar" });
  document.body.append(app, bar);
  const button = (label: string) =>
    [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === label)!;
  const changeHistory = (url: string) => {
    history.replaceState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  history.replaceState(null, "", "#" + first.plan.code);
  await import("./main.ts");
  expect(open).toHaveBeenCalledTimes(1);
  expect(button("別の卓分けを作る")).toBeUndefined();

  const number = button("2番");
  number.focus();
  number.click();
  expect(document.activeElement).toBe(number);
  expect(app.querySelector("select")?.value).toBe("1");
  expect(app.querySelector("output")?.textContent).toContain("3回");
  const byTable = button("卓ごと");
  byTable.focus();
  byTable.click();
  expect(document.activeElement).toBe(byTable);
  button("人ごと").click();
  expect(button("2番").getAttribute("aria-pressed")).toBe("true");
  expect(open).toHaveBeenCalledTimes(1);

  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("拒否"));
  button("共有").click();
  await vi.waitFor(() => expect(app.querySelector("input[readonly]")).not.toBeNull());
  expect(app.querySelector<HTMLInputElement>("input[readonly]")?.value).toBe(
    location.origin + location.pathname + location.hash,
  );
  button("閉じる").click();
  expect(document.activeElement).toBe(button("共有"));

  button("この条件で作る").click();
  expect(document.activeElement).toBe(app.querySelector("h2"));
  const make = button("卓分けを作る");
  vi.mocked(search).mockRejectedValueOnce(new Error("起動失敗")).mockResolvedValueOnce(second);
  make.click();
  make.click();
  expect(make.disabled).toBe(true);
  expect(make.getAttribute("aria-busy")).toBe("true");
  await vi.waitFor(() => expect(make.disabled).toBe(false));
  expect(app.querySelector('[role="alert"]')?.textContent).toContain("もう一度");
  expect(search).toHaveBeenCalledTimes(1);
  make.click();
  await vi.waitFor(() => expect(location.hash).toBe("#" + second.plan.code));
  expect(document.activeElement).toBe(app.querySelector("h2"));
  expect(app.querySelector("details")).not.toBeNull();
  expect(app.querySelector('[role="alert"]')).toBeNull();

  let finish: ((made: engines.Made) => void) | undefined;
  vi.mocked(search).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  button("別の卓分けを作る").click();
  changeHistory("#" + first.plan.code);
  expect(open).toHaveBeenCalledTimes(2);
  expect(vi.mocked(search).mock.calls.at(-1)?.[1].aborted).toBe(true);
  finish?.(second);
  await Promise.resolve();
  expect(location.hash).toBe("#" + first.plan.code);
  expect(app.querySelector("select")?.value).toBe("");
  changeHistory("#broken");
  expect(app.querySelector('[role="alert"]')?.textContent).toContain("幹事にリンクを確認");
  expect(app.querySelector('input[type="number"]')).toBeNull();
  button("新しい卓分けを作る").click();
  expect(button("卓分けを作る").disabled).toBe(false);
});
