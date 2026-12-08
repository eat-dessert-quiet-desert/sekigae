/**
 * 画面の入口。状態は「入力」と「結果」の2つで、結果は URL のフラグメント（卓分けの文字列）が持つ。
 * フラグメントが変わるたびに描き直すので、戻る操作・再読み込み・共有リンクのどれでも同じ表になる。
 */
import "./style.css";
import { Check, CircleAlert, Dices, LoaderCircle, Pencil, Share2, Sparkles, type IconNode } from "lucide";
import { loadEngine, type Engine, type Made, type Plan, type Shape } from "./engine.ts";
import { codeFromHash, linkFor, shareLink } from "./share.ts";
import { h, icon } from "./view/dom.ts";
import { createForm } from "./view/form.ts";
import { renderByPerson, renderByTable, renderLayoutSwitch, renderStats, type Layout } from "./view/result.ts";

const DEFAULT_SHAPE: Shape = { people: 12, tables: 3, rounds: 3 };
const TOAST_MS = 2000;

const app = document.querySelector<HTMLElement>("#app");
const bar = document.querySelector<HTMLElement>("#bar");
const toast = document.querySelector<HTMLElement>("#toast");

const primary =
  "flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-stone-900 text-base font-bold text-white transition active:scale-[0.98] disabled:opacity-40";
const secondary =
  "grid size-14 place-items-center rounded-full bg-white text-stone-900 shadow-sm transition active:scale-95 disabled:opacity-40";

let toastTimer: number | undefined;

function say(message: string, glyph: IconNode): void {
  if (!toast) return;
  window.clearTimeout(toastTimer);
  toast.replaceChildren(icon(glyph, "size-4 shrink-0"), message);
  toast.dataset["shown"] = "";
  toastTimer = window.setTimeout(() => delete toast.dataset["shown"], TOAST_MS);
}

function errorNotice(message: string): HTMLElement {
  return h("p", { role: "alert", class: "flex items-center gap-2 rounded-2xl bg-rose-50 p-3 text-sm text-rose-900" }, [
    icon(CircleAlert, "size-5 shrink-0"),
    message,
  ]);
}

/** 同期計算に入る前に、押したボタンの処理中表示を描かせる。 */
function calculate(button: HTMLButtonElement, run: () => void): void {
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  const glyph = button.querySelector("svg");
  const spinner = icon(LoaderCircle, "size-5 motion-safe:animate-spin");
  glyph?.replaceWith(spinner);
  requestAnimationFrame(() =>
    window.setTimeout(() => {
      if (!button.isConnected) return;
      try {
        run();
      } catch {
        button.disabled = false;
        button.removeAttribute("aria-busy");
        if (glyph) spinner.replaceWith(glyph);
        say("卓分けを作れませんでした", CircleAlert);
      }
    }, 0),
  );
}

function start(engine: Engine): void {
  let shape = DEFAULT_SHAPE;
  let made: Made | undefined;
  let layout: Layout = "person";
  let selected: number | undefined;

  const form = createForm(engine, shape, (next) => (shape = next));

  function make(): void {
    made = engine.make(shape);
    selected = undefined;
    history.pushState(null, "", `#${made.plan.code}`);
    route();
  }

  function showInput(broken: boolean): void {
    form.set(shape);
    const button = h("button", { type: "button", class: primary }, [icon(Sparkles), "卓分けを作る"]);
    button.addEventListener("click", () => calculate(button, make));
    app?.replaceChildren(...(broken ? [errorNotice("このリンクの卓分けは開けません")] : []), form.element);
    bar?.replaceChildren(button);
  }

  function showResult(plan: Plan): void {
    shape = { people: plan.people, tables: plan.tables, rounds: plan.rounds };
    const comparison = made?.plan.code === plan.code ? made : undefined;
    const edit = h(
      "button",
      {
        type: "button",
        "aria-label": "人数・卓数・回数を変える",
        class: "ml-auto grid size-11 place-items-center rounded-full bg-white shadow-sm transition active:scale-95",
      },
      [icon(Pencil, "size-4")],
    );
    edit.addEventListener("click", () => {
      history.pushState(null, "", location.pathname);
      route();
    });
    const summary = h("div", { class: "flex items-center gap-2" }, [
      ...[
        [plan.people, "人"],
        [plan.tables, "卓"],
        [plan.rounds, "回"],
      ].map(([value, unit]) =>
        h("span", { class: "rounded-full bg-white px-3 py-1 text-sm shadow-sm" }, [
          h("b", { class: "tabular-nums" }, [String(value)]),
          String(unit),
        ]),
      ),
      edit,
    ]);
    const table = () =>
      layout === "person" ? renderByPerson(plan, selected, (person) => (selected = person)) : renderByTable(plan);
    const panel = h("div", { class: "min-w-0 overflow-x-auto" }, [table()]);
    const switcher = renderLayoutSwitch(layout, (next) => {
      layout = next;
      panel.replaceChildren(table());
    });
    app?.replaceChildren(
      h("div", { class: "flex min-w-0 flex-col gap-4" }, [
        summary,
        h("div", { class: "grid gap-2" }, [switcher, panel]),
        renderStats(plan, comparison),
      ]),
    );

    const again = h("button", { type: "button", "aria-label": "別の卓分けを作る", class: secondary }, [icon(Dices)]);
    again.addEventListener("click", () => {
      calculate(again, () => {
        made = engine.make(shape);
        selected = undefined;
        history.replaceState(null, "", `#${made.plan.code}`);
        route();
      });
    });
    const share = h("button", { type: "button", class: primary }, [icon(Share2), "共有"]);
    share.addEventListener("click", () => {
      void shareLink(linkFor(plan.code, location)).then(
        (how) => {
          if (how === "copied") say("リンクをコピーしました", Check);
        },
        () => say("リンクを共有できませんでした", CircleAlert),
      );
    });
    bar?.replaceChildren(again, share);
  }

  function route(): void {
    const code = codeFromHash(location.hash);
    if (code === undefined) return showInput(false);
    const plan = made?.plan.code === code ? made.plan : engine.open(code);
    if (plan === undefined) return showInput(true);
    showResult(plan);
  }

  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", route);
  route();
}

loadEngine().then(start, () => {
  app?.replaceChildren(errorNotice("このブラウザでは卓分けを計算できません"));
});
