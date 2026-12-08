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

  it("直接入力を補正した理由と確定値を、対応する欄に残す", () => {
    const onChange = vi.fn();
    const form = createForm(engine, { people: 12, tables: 3, rounds: 3 }, onChange);
    const input = form.element.querySelector("input")!;
    const notice = () => form.element.querySelector(`#${input.getAttribute("aria-describedby")}`);
    const enter = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event("change"));
      expect(onChange).toHaveBeenLastCalledWith(form.shape);
      expect(input.value).toBe(String(form.shape.people));
    };
    enter("100");
    expect(form.shape.people).toBe(60);
    expect(notice()?.getAttribute("role")).toBe("status");
    expect(notice()?.textContent).toMatch(/4〜60人の整数.*60人/);
    enter("");
    expect(form.shape.people).toBe(60);
    expect(notice()?.textContent).toContain("60人");
    enter("12.8");
    expect(form.shape.people).toBe(12);
    expect(notice()?.textContent).toMatch(/整数.*12人/);
    enter("4");
    expect(form.shape.tables).toBe(2);
    expect(notice()?.textContent).toMatch(/3卓.*2卓/);
    enter("9");
    expect(notice()?.textContent).toBe("");
    expect(form.element.querySelector(`label[for="${input.id}"]`)?.textContent).toContain("参加人数");
  });

  it("減らすボタンで卓数も補正したら、その変更を知らせる", () => {
    const form = createForm(engine, { people: 6, tables: 3, rounds: 2 });
    button(form.element, "参加人数を減らす").click();
    expect(form.shape).toEqual({ people: 5, tables: 2, rounds: 2 });
    expect(form.element.querySelector('[role="status"]')?.textContent).toMatch(/3卓.*2卓/);
  });

  it.each([
    [4, 2],
    [9, 2],
    [60, 2],
    [60, 20],
  ])("%i 人・%i 卓のプレビューで各卓の人数が読める", (people, tables) => {
    const form = createForm(engine, { people, tables, rounds: 3 });
    const preview = form.element.querySelector("[data-preview]")!;
    const labels = [...preview.children].map((el) => el.textContent);
    const seats = engine.tableSizes(people, tables);
    expect(labels).toEqual(seats.map((size, i) => `${String.fromCharCode(65 + i)}卓${size}人`));
  });
});
