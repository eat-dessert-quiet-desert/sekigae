import { Dices, List } from "lucide";
import { expect, it, vi } from "vitest";
import { action, setBusy } from "./action.ts";

it("アイコン操作の名前を保ち、処理中の再操作を止め、完了後は再び押せる", () => {
  const button = action({ label: "別の卓分けを作る", glyph: Dices, variant: "secondary", iconOnly: true });
  const run = vi.fn(() => setBusy(button, true));
  button.addEventListener("click", run);
  expect(button.hasAttribute("aria-pressed")).toBe(false);
  button.click();
  button.click();
  expect(run).toHaveBeenCalledTimes(1);
  expect(button.disabled).toBe(true);
  expect(button.getAttribute("aria-busy")).toBe("true");
  expect(button.getAttribute("aria-label")).toBe("別の卓分けを作る");
  expect([...button.querySelectorAll("svg")].some((glyph) => glyph.classList.contains("group-aria-busy:block"))).toBe(
    true,
  );
  setBusy(button, false);
  expect(button.hasAttribute("aria-busy")).toBe(false);
  button.click();
  expect(run).toHaveBeenCalledTimes(2);
});

it("文字付きの切替は見える操作名と選択状態を持つ", () => {
  const button = action({ label: "人ごと", glyph: List, variant: "segment", pressed: false });
  expect(button.textContent).toBe("人ごと");
  expect(button.hasAttribute("aria-label")).toBe(false);
  expect(button.getAttribute("aria-pressed")).toBe("false");
});
