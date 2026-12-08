import { LoaderCircle, type IconNode } from "lucide";
import { h, icon } from "./dom.ts";

const looks = {
  primary: "flex-1 bg-ink text-surface",
  secondary: "bg-surface text-ink shadow-sm",
  quiet: "bg-surface text-ink shadow-sm disabled:bg-transparent disabled:shadow-none",
  segment:
    "flex-1 text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:underline aria-pressed:underline-offset-4",
};

interface ActionProps {
  label: string;
  glyph: IconNode;
  variant: keyof typeof looks;
  size?: "action" | "control";
  iconOnly?: boolean;
  pressed?: boolean;
}

/** ネイティブボタンの名前・寸法・進行表示。操作は呼び出し側が結びつける。 */
export function action({ label, glyph, variant, size = "control", iconOnly, pressed }: ActionProps): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class: [
        "group inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-2 font-bold transition active:scale-[.98] motion-reduce:transform-none disabled:opacity-40 aria-busy:opacity-100",
        size === "action" ? "min-h-action min-w-action text-base" : "min-h-hit min-w-hit text-meta",
        looks[variant],
      ].join(" "),
      "aria-label": iconOnly ? label : undefined,
      "aria-pressed": pressed === undefined ? undefined : String(pressed),
    },
    [
      icon(glyph, "size-5 shrink-0 group-aria-busy:hidden"),
      icon(LoaderCircle, "hidden size-5 shrink-0 group-aria-busy:block motion-safe:animate-spin"),
      !iconOnly && label,
    ],
  );
}

/** 処理中も操作名を残し、ネイティブの disabled で二重実行を防ぐ。 */
export function setBusy(button: HTMLButtonElement, busy: boolean): void {
  button.disabled = busy;
  if (busy) button.setAttribute("aria-busy", "true");
  else button.removeAttribute("aria-busy");
}
