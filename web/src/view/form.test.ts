import { describe, expect, it, vi } from "vitest";
import { testEngine } from "../test-engine.ts";
import { createForm, normalize } from "./form.ts";

const engine = await testEngine();

const button = (root: HTMLElement, label: string) => {
  const found = root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!found) throw new Error(`${label} のボタンが無い`);
  return found;
};

describe("入力（form.ts）", () => {
  it("範囲の外は端に寄せ、人数を減らしたら卓数を新しい上限に収める", () => {
    expect(normalize(engine, { people: 100, tables: 1, rounds: 0 })).toEqual({ people: 60, tables: 2, rounds: 2 });
    expect(normalize(engine, { people: 6, tables: 10, rounds: 3 })).toEqual({ people: 6, tables: 3, rounds: 3 });
  });

  it("増減のボタンで変わり、端では押せない", () => {
    const onChange = vi.fn();
    const form = createForm(engine, { people: 4, tables: 2, rounds: 10 }, onChange);
    expect(button(form.element, "参加人数を減らす").disabled).toBe(true);
    expect(button(form.element, "回数を増やす").disabled).toBe(true);
    expect(button(form.element, "卓数を増やす").disabled).toBe(true);

    button(form.element, "参加人数を増やす").click();
    expect(form.shape).toEqual({ people: 5, tables: 2, rounds: 10 });
    expect(onChange).toHaveBeenLastCalledWith({ people: 5, tables: 2, rounds: 10 });
    expect(button(form.element, "参加人数を減らす").disabled).toBe(false);
  });

  it("卓の並びを人数ぶんの図で出し、読み上げには人数を渡す", () => {
    const form = createForm(engine, { people: 9, tables: 2, rounds: 3 });
    const preview = form.element.querySelector("[data-preview]");
    expect(preview?.querySelectorAll('[aria-hidden="true"]').length).toBe(2);
    expect(preview?.querySelector(".sr-only")?.textContent).toBe("各卓 5・4 人");
  });
});
