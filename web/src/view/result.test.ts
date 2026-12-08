import { describe, expect, it, vi } from "vitest";
import { seatOf } from "../engine.ts";
import { tableName } from "../tables.ts";
import { testEngine } from "../test-engine.ts";
import { renderByPerson, renderByTable, renderLayoutSwitch, renderStats } from "./result.ts";

const engine = await testEngine();
const { plan, lottery } = engine.make({ people: 10, tables: 3, rounds: 4 }, 5);

describe("結果（result.ts）", () => {
  it("人ごとの表は行が参加者・列が回で、各マスがその回の卓", () => {
    const table = renderByPerson(plan, undefined, () => {});
    const rows = table.querySelectorAll("tbody tr");
    expect(rows.length).toBe(plan.people);
    expect(table.querySelectorAll("thead th").length).toBe(plan.rounds + 1);
    const third = [...(rows[2]?.querySelectorAll("td") ?? [])].map((td) => td.textContent);
    expect(third).toEqual(Array.from({ length: plan.rounds }, (_, round) => tableName(seatOf(plan, round, 2))));
  });

  it("行または番号ボタンで参加者を選び、同じ番号をもう一度押すと解除する", () => {
    const onSelect = vi.fn();
    const table = renderByPerson(plan, 3, onSelect);
    const rows = [...table.querySelectorAll<HTMLElement>("tbody tr")];
    const pressed = () => [...table.querySelectorAll('button[aria-pressed="true"]')].map((b) => b.textContent);
    expect(pressed()).toEqual(["4"]);
    rows[1]?.querySelector("td")?.click();
    expect(pressed()).toEqual(["2"]);
    const fifth = rows[4]?.querySelector("button");
    expect(fifth?.getAttribute("aria-label")).toBe("5番");
    fifth?.click();
    expect(pressed()).toEqual(["5"]);
    fifth?.click();
    expect(pressed()).toEqual([]);
    expect(onSelect.mock.calls).toEqual([[1], [4], [undefined]]);
  });

  it("卓ごとの表は、回ごとに全員を1回ずつ載せる", () => {
    const view = renderByTable(plan);
    const select = view.querySelector("select")!;
    for (let i = 0; i < plan.rounds; i++) {
      select.value = String(i);
      select.dispatchEvent(new Event("change"));
      expect(view.querySelectorAll("section")).toHaveLength(1);
      const round = view.querySelector("section")!;
      expect(round.getAttribute("aria-label")).toBe(`${i + 1}回目`);
      const people = [...round.querySelectorAll("li span:last-child span")].map((s) => Number(s.textContent));
      expect(people.sort((a, b) => a - b)).toEqual(Array.from({ length: plan.people }, (_, i) => i + 1));
    }
  });

  it("くじ引きがあれば並べ、共有リンクから開いたとき（無いとき）は自分だけ出す", () => {
    const both = renderStats(plan, { lottery, planMs: 1, lotteryMs: 0.1 });
    expect(both.children.length).toBe(2);
    expect(both.children[0]?.textContent).toContain(`卓分けの重複ペア${plan.repeatedPairs}組`);
    expect(both.children[1]?.textContent).toContain(`くじ引きの重複ペア${lottery.repeatedPairs}組`);
    const shared = renderStats(plan);
    expect(shared.children.length).toBe(1);
    expect(shared.textContent).toBe(`重複ペア${plan.repeatedPairs}組`);
  });

  it("切り替えは押している方を aria-pressed で示す", () => {
    const onSwitch = vi.fn();
    const view = renderLayoutSwitch("person", onSwitch);
    const [person, table] = [...view.querySelectorAll("button")];
    expect(person?.getAttribute("aria-pressed")).toBe("true");
    expect(table?.getAttribute("aria-pressed")).toBe("false");
    table?.click();
    expect(onSwitch).toHaveBeenCalledWith("table");
    expect(table?.getAttribute("aria-pressed")).toBe("true");
    expect(person?.getAttribute("aria-pressed")).toBe("false");
  });
});
