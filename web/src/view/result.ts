/**
 * 結果の画面。表は「行が参加者・列が回」（人ごと）と、回ごとの卓のメンバー（卓ごと）の2つ。
 * 人ごとの表は行を押すとその人の行が目立ち、各回どの卓へ行けばよいかを1行で追える。
 */
import { Dices, Sparkles } from "lucide";
import { seatOf, type Plan } from "../engine.ts";
import { tableColor, tableName } from "../tables.ts";
import { h, icon } from "./dom.ts";

export type Layout = "person" | "table";

/** くじ引きと並べるときの値。共有リンクから開いたときは無い。 */
export interface Comparison {
  readonly lottery: Plan;
  readonly planMs: number;
  readonly lotteryMs: number;
}

const chip = (table: number) =>
  h("span", { class: `inline-grid size-7 place-items-center rounded-lg text-sm font-bold ${tableColor(table)}` }, [
    tableName(table),
  ]);

const millis = (ms: number) => `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;

function tile(
  glyph: Parameters<typeof icon>[0],
  pairs: number,
  label: string,
  ms: number | undefined,
  strong: boolean,
) {
  return h(
    "div",
    {
      class: `flex flex-1 flex-col gap-1 rounded-3xl p-4 ${strong ? "bg-stone-900 text-white" : "bg-white text-stone-500"}`,
    },
    [
      h("span", { class: "flex items-center gap-1.5 text-xs" }, [icon(glyph, "size-4"), label]),
      h("span", { class: "text-3xl font-bold tabular-nums" }, [
        String(pairs),
        h("span", { class: "ml-1 text-sm font-normal" }, ["組"]),
      ]),
      ms !== undefined && h("span", { class: "text-xs tabular-nums opacity-70" }, [millis(ms)]),
    ],
  );
}

export function renderStats(plan: Plan, comparison?: Comparison): HTMLElement {
  return h("div", { class: "flex gap-3", "data-stats": "" }, [
    tile(Sparkles, plan.repeatedPairs, "重複ペア", comparison?.planMs, true),
    comparison && tile(Dices, comparison.lottery.repeatedPairs, "くじ引き", comparison.lotteryMs, false),
  ]);
}

export function renderByPerson(
  plan: Plan,
  selected: number | undefined,
  onSelect: (person: number) => void,
): HTMLElement {
  const rounds = Array.from({ length: plan.rounds }, (_, round) => round);
  const head = h("tr", {}, [
    h("th", { scope: "col", class: "sr-only" }, ["番号"]),
    ...rounds.map((round) =>
      h("th", { scope: "col", class: "pb-1 text-xs font-normal text-stone-500" }, [`${round + 1}回`]),
    ),
  ]);
  const body = Array.from({ length: plan.people }, (_, person) => {
    const row = h(
      "tr",
      {
        tabindex: 0,
        "aria-selected": person === selected ? "true" : "false",
        "data-person": person,
        class:
          "cursor-pointer outline-none [&>*]:transition aria-selected:[&>*]:bg-stone-900 aria-selected:[&>th]:text-white focus-visible:[&>*]:ring-2 focus-visible:[&>*]:ring-stone-900",
      },
      [
        h("th", { scope: "row", class: "rounded-l-xl bg-white py-1 pl-2 pr-1 text-left text-sm tabular-nums" }, [
          String(person + 1),
        ]),
        ...rounds.map((round) =>
          h("td", { class: "bg-white py-1 text-center last:rounded-r-xl" }, [chip(seatOf(plan, round, person))]),
        ),
      ],
    );
    const choose = () => onSelect(person);
    row.addEventListener("click", choose);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        choose();
      }
    });
    return row;
  });
  return h("table", { class: "w-full border-separate border-spacing-y-1", "data-layout": "person" }, [
    h("thead", {}, [head]),
    h("tbody", {}, body),
  ]);
}

export function renderByTable(plan: Plan): HTMLElement {
  return h(
    "div",
    { class: "flex flex-col gap-4", "data-layout": "table" },
    Array.from({ length: plan.rounds }, (_, round) => {
      const members = Array.from({ length: plan.tables }, () => [] as number[]);
      for (let person = 0; person < plan.people; person++) members[seatOf(plan, round, person)]?.push(person);
      return h("section", { class: "flex flex-col gap-2", "aria-label": `${round + 1}回目` }, [
        h("h3", { class: "text-xs text-stone-500" }, [`${round + 1}回目`]),
        h(
          "ul",
          { class: "grid grid-cols-2 gap-2" },
          members.map((people, table) =>
            h("li", { class: "flex items-start gap-2 rounded-2xl bg-white p-2" }, [
              chip(table),
              h(
                "span",
                { class: "flex flex-wrap gap-x-2 gap-y-0.5 pt-0.5 text-sm tabular-nums" },
                people.map((person) => h("span", {}, [String(person + 1)])),
              ),
            ]),
          ),
        ),
      ]);
    }),
  );
}

/** 人ごと・卓ごとの切り替え。押している方を見た目で示す。 */
export function renderLayoutSwitch(current: Layout, onSwitch: (layout: Layout) => void): HTMLElement {
  const option = (layout: Layout, label: string) => {
    const button = h(
      "button",
      {
        type: "button",
        "aria-pressed": layout === current ? "true" : "false",
        class:
          "flex-1 rounded-full py-2 text-sm font-bold text-stone-500 transition aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm",
      },
      [label],
    );
    button.addEventListener("click", () => onSwitch(layout));
    return button;
  };
  return h("div", { class: "flex rounded-full bg-stone-200 p-1" }, [
    option("person", "人ごと"),
    option("table", "卓ごと"),
  ]);
}
