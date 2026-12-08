/**
 * 入力の画面。人数・卓数・回数を、数字と増減のボタンで選ぶ。範囲は Rust から受け取る（Engine）。
 * 下に卓の並びを図で出し、「何人の卓がいくつ」を文字で説明しない。
 */
import { Minus, Plus, Repeat, Users, UtensilsCrossed, type IconNode } from "lucide";
import { clamp, type Engine, type Range, type Shape } from "../engine.ts";
import { tableColor, tableName } from "../tables.ts";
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
  const inputs = new Map<keyof Shape, HTMLInputElement>();
  const minus = new Map<keyof Shape, HTMLButtonElement>();
  const plus = new Map<keyof Shape, HTMLButtonElement>();
  const preview = h("div", {
    class: "mt-1 flex flex-wrap justify-center gap-2 rounded-2xl bg-stone-50 p-3",
    "data-preview": "",
  });

  const [people, tables, rounds] = FIELDS.map((field) => {
    const input = h("input", {
      type: "number",
      inputmode: "numeric",
      "aria-label": field.label,
      class:
        "h-11 w-11 rounded-lg bg-transparent text-center text-3xl font-bold tabular-nums focus-visible:outline-2 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none",
    });
    const step = (glyph: IconNode, label: string, delta: number) => {
      const button = h(
        "button",
        {
          type: "button",
          "aria-label": `${field.label}を${label}`,
          class:
            "grid size-11 place-items-center rounded-full bg-white text-stone-800 shadow-sm transition active:scale-95 disabled:bg-transparent disabled:opacity-30 disabled:shadow-none",
        },
        [icon(glyph)],
      );
      button.addEventListener("click", () => update({ ...shape, [field.key]: shape[field.key] + delta }));
      return button;
    };
    const less = step(Minus, "減らす", -1);
    const more = step(Plus, "増やす", 1);
    input.addEventListener("change", () => update({ ...shape, [field.key]: Number(input.value) || 0 }));
    inputs.set(field.key, input);
    minus.set(field.key, less);
    plus.set(field.key, more);
    return h("div", { class: "flex items-center justify-between gap-2 py-2" }, [
      icon(field.glyph, "ml-2 size-6 shrink-0 text-stone-600"),
      h("div", { class: "flex items-center gap-1 rounded-full bg-stone-100 p-1" }, [
        less,
        h("label", { class: "flex items-baseline gap-1" }, [
          input,
          h("span", { class: "w-5 text-sm text-stone-500" }, [field.unit]),
        ]),
        more,
      ]),
    ]);
  });

  function render(): void {
    for (const field of FIELDS) {
      const range = rangeOf(limits, field.key, shape.people);
      const value = shape[field.key];
      const input = inputs.get(field.key);
      if (input) {
        input.value = String(value);
        input.min = String(range.min);
        input.max = String(range.max);
      }
      const less = minus.get(field.key);
      const more = plus.get(field.key);
      if (less) less.disabled = value <= range.min;
      if (more) more.disabled = value >= range.max;
    }
    const sizes = limits.tableSizes(shape.people, shape.tables);
    preview.replaceChildren(
      h("span", { class: "sr-only" }, [`各卓 ${sizes.join("・")} 人`]),
      ...sizes.map((size, table) =>
        h(
          "div",
          {
            class: `flex flex-col items-center gap-1 rounded-2xl px-2 py-1.5 ${tableColor(table)}`,
            "aria-hidden": "true",
          },
          [
            h("span", { class: "text-xs font-bold" }, [tableName(table)]),
            h(
              "span",
              { class: "grid grid-cols-4 gap-0.5" },
              Array.from({ length: size }, () => h("span", { class: "size-1.5 rounded-full bg-current opacity-60" })),
            ),
          ],
        ),
      ),
    );
  }

  function update(next: Shape): void {
    shape = normalize(limits, next);
    render();
    onChange(shape);
  }

  render();
  return {
    element: h(
      "section",
      { class: "divide-y divide-stone-200 rounded-3xl bg-white px-4 shadow-sm", "aria-label": "会の大きさ" },
      [h("div", { class: "pt-2 pb-3" }, [people, tables, preview]), h("div", { class: "py-1" }, [rounds])],
    ),
    get shape() {
      return shape;
    },
    set(next) {
      shape = normalize(limits, next);
      render();
    },
  };
}
