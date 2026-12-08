/**
 * 結果の画面。表は「行が参加者・列が回」（人ごと）と、回ごとの卓のメンバー（卓ごと）の2つ。
 * 人ごとの表は行を押すとその人の行が目立ち、各回どの卓へ行けばよいかを1行で追える。
 */
import { Check, Dices, LayoutGrid, List, Sparkles } from "lucide";
import { seatOf, type Plan } from "../engine.ts";
import { tableColor, tableName } from "../tables.ts";
import { action } from "./action.ts";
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

function tile({
  kind,
  pairs,
  label,
  ms,
}: {
  kind: "plan" | "lottery";
  pairs: number;
  label: string;
  ms: number | undefined;
}) {
  const isPlan = kind === "plan";
  return h(
    "div",
    {
      class: `min-w-0 flex-1 rounded-panel p-3 ${isPlan ? "bg-ink text-surface" : "bg-surface text-ink"}`,
    },
    [
      h("dl", {}, [
        h("dt", { class: "flex items-center gap-1.5 text-meta" }, [
          icon(isPlan ? Sparkles : Dices, "size-4 shrink-0"),
          label,
        ]),
        h("dd", { class: "text-3xl font-bold tabular-nums" }, [
          String(pairs),
          h("span", { class: "ml-1 text-sm font-normal" }, ["組"]),
        ]),
      ]),
      ms !== undefined && h("span", { class: `text-meta tabular-nums ${isPlan ? "" : "text-muted"}` }, [millis(ms)]),
    ],
  );
}

export function renderStats(plan: Plan, comparison?: Comparison): HTMLElement {
  return h("div", { class: "flex gap-3", "data-stats": "" }, [
    tile({
      kind: "plan",
      label: comparison ? "卓分けの重複ペア" : "重複ペア",
      pairs: plan.repeatedPairs,
      ms: comparison?.planMs,
    }),
    comparison &&
      tile({
        kind: "lottery",
        label: "くじ引きの重複ペア",
        pairs: comparison.lottery.repeatedPairs,
        ms: comparison.lotteryMs,
      }),
  ]);
}

export function renderByPerson(
  plan: Plan,
  selected: number | undefined,
  onSelect: (person: number | undefined) => void,
): HTMLElement {
  const rounds = Array.from({ length: plan.rounds }, (_, round) => round);
  const head = h("tr", {}, [
    h(
      "th",
      { scope: "col", class: "sticky left-0 z-10 bg-canvas pb-1 pl-2 text-left text-meta font-normal text-muted" },
      ["番号"],
    ),
    ...rounds.map((round) =>
      h("th", { scope: "col", class: "whitespace-nowrap px-1 pb-1 text-meta font-normal text-muted" }, [
        `${round + 1}回`,
      ]),
    ),
  ]);
  const table = h("table", { class: "w-full border-separate border-spacing-y-1", "data-layout": "person" }, [
    h("thead", {}, [head]),
  ]);
  const select = h("select", { class: "min-h-hit min-w-hit rounded-control bg-surface px-2" }, [
    h("option", { value: "" }, ["全員"]),
    ...Array.from({ length: plan.people }, (_, i) => h("option", { value: i }, [`${i + 1}番`])),
  ]);
  const output = h("output", { class: "flex flex-wrap gap-2" });
  const buttons: HTMLButtonElement[] = [];
  function mark(person: number | undefined) {
    if (selected !== undefined) buttons[selected]?.setAttribute("aria-pressed", "false");
    selected = person;
    select.value = person === undefined ? "" : String(person);
    if (person !== undefined) buttons[person]?.setAttribute("aria-pressed", "true");
    output.replaceChildren(
      ...(person === undefined
        ? []
        : rounds.map((round) =>
            h("span", { class: "inline-flex items-center gap-1 text-meta" }, [
              `${round + 1}回`,
              chip(seatOf(plan, round, person)),
            ]),
          )),
    );
  }
  function choose(person: number | undefined) {
    mark(person);
    onSelect(person);
  }
  select.addEventListener("change", () => choose(select.value === "" ? undefined : Number(select.value)));
  const body = Array.from({ length: plan.people }, (_, person) => {
    const button = h(
      "button",
      {
        type: "button",
        "aria-label": `${person + 1}番`,
        "aria-pressed": String(person === selected),
        class: "group flex min-h-hit min-w-hit items-center justify-center gap-1 rounded-l-xl px-1 tabular-nums",
      },
      [
        h(
          "span",
          {
            class:
              "grid size-4 place-items-center rounded-full border border-muted group-aria-pressed:border-surface group-aria-pressed:bg-surface",
          },
          [icon(Check, "invisible size-3 text-ink group-aria-pressed:visible")],
        ),
        String(person + 1),
      ],
    );
    const row = h(
      "tr",
      {
        class:
          "cursor-pointer [&>*]:bg-surface [&>*]:transition has-aria-pressed:[&>*]:bg-ink has-aria-pressed:[&>th]:text-surface",
      },
      [
        h("th", { scope: "row", class: "sticky left-0 z-10 w-12 rounded-l-xl text-sm" }, [button]),
        ...rounds.map((round) =>
          h("td", { class: "py-1 text-center last:rounded-r-xl" }, [chip(seatOf(plan, round, person))]),
        ),
      ],
    );
    buttons.push(button);
    row.addEventListener("click", () => choose(selected === person ? undefined : person));
    return row;
  });
  table.append(h("tbody", {}, body));
  mark(selected);
  return h("div", { class: "grid min-w-0 gap-2" }, [
    h("label", { class: "flex items-center gap-2 font-bold" }, ["参加番号", select]),
    output,
    h(
      "div",
      { class: "min-w-0 max-w-full overflow-x-auto", role: "region", "aria-label": "参加者ごとの卓分け", tabindex: 0 },
      [table],
    ),
  ]);
}

export function renderByTable(plan: Plan, current = 0, onSelect: (round: number) => void = () => {}): HTMLElement {
  const select = h(
    "select",
    { class: "min-h-hit min-w-hit rounded-control bg-surface px-2" },
    Array.from({ length: plan.rounds }, (_, i) => h("option", { value: i }, [`${i + 1}回目`])),
  );
  select.value = String(current);
  function cards(round: number) {
    const members = Array.from({ length: plan.tables }, () => [] as number[]);
    for (let person = 0; person < plan.people; person++) members[seatOf(plan, round, person)]?.push(person);
    return h("section", { class: "flex flex-col gap-2", "aria-label": `${round + 1}回目` }, [
      h("h3", { class: "text-meta text-muted" }, [`${round + 1}回目`]),
      h(
        "ul",
        { class: "grid grid-cols-2 gap-2" },
        members.map((people, table) =>
          h("li", { class: "flex items-start gap-2 rounded-2xl bg-surface p-2" }, [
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
  }
  const panel = h("div", {}, [cards(current)]);
  select.addEventListener("change", () => {
    const round = Number(select.value);
    panel.replaceChildren(cards(round));
    onSelect(round);
  });
  return h("div", { class: "grid min-w-0 gap-2", "data-layout": "table" }, [
    h("label", { class: "flex items-center gap-2 font-bold" }, ["回", select]),
    panel,
  ]);
}

/** 人ごと・卓ごとの切り替え。押している方を見た目で示す。 */
export function renderLayoutSwitch(current: Layout, onSwitch: (layout: Layout) => void): HTMLElement {
  const group = h("div", { role: "group", "aria-label": "卓分けの表示", class: "flex rounded-full bg-track p-1" });
  const option = (layout: Layout, label: string, glyph: Parameters<typeof icon>[0]) => {
    const button = action({ label, glyph, variant: "segment", pressed: current === layout });
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-pressed") === "true") return;
      group.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      onSwitch(layout);
    });
    return button;
  };
  group.append(option("person", "人ごと", List), option("table", "卓ごと", LayoutGrid));
  return group;
}
