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

  it("行を押すか Enter でその人を選び、選んだ行は印が付く", () => {
    const onSelect = vi.fn();
    const table = renderByPerson(plan, 3, onSelect);
    const rows = [...table.querySelectorAll<HTMLElement>("tbody tr")];
    expect(
      rows.filter((row) => row.getAttribute("aria-selected") === "true").map((row) => row.dataset["person"]),
    ).toEqual(["3"]);
    rows[1]?.click();
    rows[4]?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onSelect.mock.calls).toEqual([[1], [4]]);
  });

  it("卓ごとの表は、回ごとに全員を1回ずつ載せる", () => {
    const view = renderByTable(plan);
    const rounds = view.querySelectorAll("section");
    expect(rounds.length).toBe(plan.rounds);
    for (const round of rounds) {
      const people = [...round.querySelectorAll("li span:last-child span")].map((s) => Number(s.textContent));
      expect(people.sort((a, b) => a - b)).toEqual(Array.from({ length: plan.people }, (_, i) => i + 1));
    }
  });

  it("くじ引きがあれば並べ、共有リンクから開いたとき（無いとき）は自分だけ出す", () => {
    const both = renderStats(plan, { lottery, planMs: 1, lotteryMs: 0.1 });
    expect(both.children.length).toBe(2);
    expect(both.textContent).toContain(String(lottery.repeatedPairs));
    expect(renderStats(plan).children.length).toBe(1);
  });

  it("切り替えは押している方を aria-pressed で示す", () => {
    const onSwitch = vi.fn();
    const view = renderLayoutSwitch("person", onSwitch);
    const [person, table] = [...view.querySelectorAll("button")];
    expect(person?.getAttribute("aria-pressed")).toBe("true");
    expect(table?.getAttribute("aria-pressed")).toBe("false");
    table?.click();
    expect(onSwitch).toHaveBeenCalledWith("table");
  });
});
