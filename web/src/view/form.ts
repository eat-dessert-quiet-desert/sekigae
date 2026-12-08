/**
 * 入力の画面。人数・卓数・回数を、数字と増減のボタンで選ぶ。範囲は Rust から受け取る（Engine）。
 * 各卓の人数を卓記号と並べる。
 */
import { Minus, Plus, Repeat, Users, UtensilsCrossed, type IconNode } from "lucide";
import { clamp, type Engine, type Range, type Shape } from "../engine.ts";
import { tableColor, tableName } from "../tables.ts";
import { action } from "./action.ts";
import { h, icon } from "./dom.ts";

type Limits = Pick<Engine, "people" | "rounds" | "tables" | "tableSizes">;

interface Field {
  readonly key: keyof Shape;
  readonly label: string;
  readonly unit: string;
  readonly glyph: IconNode;
}

const FIELDS: readonly Field[] = [
  { key: "people", label: "参加人数", unit: "人", glyph: Users },
  { key: "tables", label: "卓数", unit: "卓", glyph: UtensilsCrossed },
  { key: "rounds", label: "回数", unit: "回", glyph: Repeat },
];

export interface FormView {
  readonly element: HTMLElement;
  readonly shape: Shape;
  set(shape: Shape): void;
}

function rangeOf(limits: Limits, key: keyof Shape, people: number): Range {
  if (key === "people") return limits.people;
  if (key === "rounds") return limits.rounds;
  return limits.tables(people);
}

/** 人数を変えたら、卓数を新しい上限に収める。 */
export function normalize(limits: Limits, shape: Shape): Shape {
  const people = clamp(shape.people, limits.people);
  return {
    people,
    tables: clamp(shape.tables, limits.tables(people)),
    rounds: clamp(shape.rounds, limits.rounds),
  };
}

export function createForm(limits: Limits, initial: Shape, onChange: (shape: Shape) => void = () => {}): FormView {
  let shape = normalize(limits, initial);
  const preview = h("ul", {
    class: "mt-1 flex flex-wrap justify-center gap-2 rounded-2xl bg-canvas p-3",
    "aria-label": "各卓の人数",
    "data-preview": "",
  });

  const fields = FIELDS.map((field) => {
    const id = `shape-${field.key}`;
    const notice = h("p", { id: `${id}-notice`, role: "status", class: "text-meta text-error" });
    const input = h("input", {
      id,
      type: "number",
      inputmode: "numeric",
      "aria-describedby": notice.id,
      class:
        "min-h-hit min-w-hit w-[2.2ch] rounded-lg bg-transparent text-center text-3xl font-bold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none",
    });
    const step = (glyph: IconNode, label: string, delta: number) => {
      const button = action({ label: `${field.label}を${label}`, glyph, variant: "quiet", iconOnly: true });
      button.addEventListener("click", () => commit(shape[field.key] + delta));
      return button;
    };
    const less = step(Minus, "減らす", -1);
    const more = step(Plus, "増やす", 1);
    function commit(raw: number): void {
      const previous = shape;
      const value = Number.isFinite(raw) ? raw : previous[field.key];
      shape = normalize(limits, { ...previous, [field.key]: value });
      const messages: string[] = [];
      if (raw !== shape[field.key]) {
        const { min, max } = rangeOf(limits, field.key, shape.people);
        messages.push(
          `${field.label}は${min}〜${max}${field.unit}の整数です。${shape[field.key]}${field.unit}にしました。`,
        );
      }
      if (field.key === "people" && previous.tables !== shape.tables) {
        messages.push(
          `${shape.people}人で作れる卓数に合わせ、${previous.tables}卓から${shape.tables}卓に変更しました。`,
        );
      }
      // 人数とともに卓数の範囲も変わる。以前の範囲を示す卓数側の説明は取り下げる。
      if (previous.people !== shape.people) {
        for (const item of fields) if (item.field.key === "tables") item.notice.textContent = "";
      }
      notice.textContent = messages.join(" ");
      render();
      onChange(shape);
    }
    input.addEventListener("change", () => commit(input.valueAsNumber));
    const element = h("div", { class: "py-2" }, [
      h("div", { class: "flex flex-wrap items-center justify-between gap-1" }, [
        h("label", { for: id, class: "inline-flex items-center gap-1 font-bold text-ink" }, [
          icon(field.glyph, "size-5 shrink-0 text-muted"),
          field.label,
        ]),
        h(
          "div",
          { class: "ml-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-full bg-canvas p-1" },
          [less, input, h("span", { "aria-hidden": "true", class: "text-meta text-muted" }, [field.unit]), more],
        ),
      ]),
      notice,
    ]);
    return { field, input, less, more, notice, element };
  });

  function render(): void {
    for (const { field, input, less, more } of fields) {
      const range = rangeOf(limits, field.key, shape.people);
      const value = shape[field.key];
      input.value = String(value);
      input.min = String(range.min);
      input.max = String(range.max);
      less.disabled = value <= range.min;
      more.disabled = value >= range.max;
    }
    preview.replaceChildren(
      ...limits
        .tableSizes(shape.people, shape.tables)
        .map((size, table) =>
          h(
            "li",
            { class: `inline-flex items-baseline gap-1 rounded-control px-2 py-1 text-meta ${tableColor(table)}` },
            [h("b", {}, [`${tableName(table)}卓`]), h("span", { class: "tabular-nums" }, [`${size}人`])],
          ),
        ),
    );
  }

  render();
  const [people, tables, rounds] = fields;
  return {
    element: h(
      "section",
      { class: "min-w-0 divide-y divide-track rounded-panel bg-surface px-4 shadow-sm", "aria-label": "会の大きさ" },
      [
        h("div", { class: "pt-2 pb-3" }, [people?.element, tables?.element, preview]),
        h("div", { class: "py-1" }, [rounds?.element]),
      ],
    ),
    get shape() {
      return shape;
    },
    set(next) {
      shape = normalize(limits, next);
      for (const { notice } of fields) notice.textContent = "";
      render();
    },
  };
}
