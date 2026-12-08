import "./style.css";
import { Check, CircleAlert, Dices, Pencil, RotateCw, Share2, Sparkles, X } from "lucide";
import { loadEngine, type Engine, type Made, type Plan, type Shape } from "./engine.ts";
import { search } from "./search.ts";
import { codeFromHash, linkFor, shareLink } from "./share.ts";
import { action, setBusy } from "./view/action.ts";
import { h, icon } from "./view/dom.ts";
import { createForm } from "./view/form.ts";
import { renderByPerson, renderByTable, renderLayoutSwitch, renderStats, type Layout } from "./view/result.ts";

const app = document.querySelector<HTMLElement>("#app")!;
const bar = document.querySelector<HTMLElement>("#bar")!;
const toast = document.querySelector<HTMLElement>("#toast");
let toastTimer: number | undefined;

function copied(): void {
  if (!toast) return;
  window.clearTimeout(toastTimer);
  toast.replaceChildren(icon(Check, "size-4"), "リンクをコピーしました");
  toast.dataset["shown"] = "";
  toastTimer = window.setTimeout(() => {
    delete toast.dataset["shown"];
    toast.replaceChildren();
  }, 2000);
}

function errorNotice(message: string): HTMLElement {
  return h("p", { role: "alert", class: "flex items-center gap-2 rounded-panel bg-error-surface p-3 text-error" }, [
    icon(CircleAlert, "size-5 shrink-0"),
    message,
  ]);
}

async function sharePlan(url: string, button: HTMLButtonElement, outlet: HTMLElement) {
  if (button.disabled) return;
  setBusy(button, true);
  outlet.replaceChildren();
  try {
    const how = await shareLink(url);
    if (!button.isConnected || location.hash !== new URL(url).hash) return;
    if (how === "copied") copied();
    if (how !== "manual") return;
    const input = h("input", {
      type: "text",
      readonly: true,
      value: url,
      class: "min-w-0 w-full min-h-hit rounded-control border px-2",
    });
    const close = action({ label: "閉じる", glyph: X, variant: "secondary" });
    close.addEventListener("click", () => {
      outlet.replaceChildren();
      button.focus();
    });
    outlet.replaceChildren(
      h("div", { class: "grid gap-2 rounded-panel bg-surface p-3" }, [
        h("label", { class: "grid gap-1 font-bold" }, ["共有リンクを選択してコピー", input]),
        close,
      ]),
    );
    input.focus();
    input.select();
  } finally {
    setBusy(button, false);
  }
}

function start(engine: Engine): void {
  let shape: Shape = { people: 12, tables: 3, rounds: 3 };
  let made: Made | undefined;
  let currentURL: string | undefined;
  let pending: AbortController | undefined;
  const form = createForm(engine, shape, (next) => {
    shape = next;
    pending?.abort();
  });

  function go(url: string) {
    history.pushState(null, "", url);
    route(true);
  }

  function calculate(button: HTMLButtonElement, feedback: HTMLElement) {
    button.addEventListener("click", () => {
      if (button.disabled) return;
      feedback.replaceChildren();
      setBusy(button, true);
      const controller = new AbortController();
      pending = controller;
      const from = location.href;
      void search({ shape }, controller.signal)
        .then(
          (result) => {
            if (controller.signal.aborted || from !== location.href) return;
            made = result;
            go(`#${result.plan.code}`);
          },
          () => {
            if (!controller.signal.aborted && from === location.href) {
              feedback.replaceChildren(errorNotice("卓分けを作れませんでした。もう一度お試しください。"));
              feedback.scrollIntoView({ block: "nearest" });
            }
          },
        )
        .finally(() => {
          if (pending === controller) pending = undefined;
          setBusy(button, false);
        });
    });
  }

  function showInput() {
    form.set(shape);
    const feedback = h("div", { class: "empty:hidden" });
    const button = action({ label: "卓分けを作る", glyph: Sparkles, variant: "primary", size: "action" });
    calculate(button, feedback);
    app.append(form.element, feedback);
    bar.replaceChildren(button);
  }

  function showResult(plan: Plan, comparison?: Made) {
    shape = { people: plan.people, tables: plan.tables, rounds: plan.rounds };
    let layout: Layout = "person";
    let selected: number | undefined;
    let round = 0;
    const feedback = h("div", { class: "empty:hidden" });
    const panel = h("div", { class: "min-w-0" });
    const render = () =>
      panel.replaceChildren(
        layout === "person"
          ? renderByPerson(plan, selected, (person) => {
              selected = person;
            })
          : renderByTable(plan, round, (value) => {
              round = value;
            }),
      );
    render();
    const switcher = renderLayoutSwitch(layout, (next) => {
      layout = next;
      render();
    });
    const edit = action({
      label: comparison ? "人数・卓数・回数を変える" : "この条件で作る",
      glyph: Pencil,
      variant: "secondary",
      iconOnly: !!comparison,
    });
    edit.addEventListener("click", () => go(location.pathname));
    const summary = h("div", { class: "flex flex-wrap items-center justify-between gap-2 text-meta" }, [
      `${plan.people}人・${plan.tables}卓・${plan.rounds}回`,
      edit,
    ]);
    const share = action({ label: "共有", glyph: Share2, variant: "primary", size: "action" });
    const outlet = h("div", { class: "empty:hidden" });
    share.addEventListener("click", () => {
      void sharePlan(linkFor(plan.code, location), share, outlet);
    });
    app.append(outlet, feedback, switcher, panel, summary);
    bar.replaceChildren(share);
    if (comparison) {
      const again = action({
        label: "別の卓分けを作る",
        glyph: Dices,
        variant: "secondary",
        size: "action",
        iconOnly: true,
      });
      calculate(again, feedback);
      bar.prepend(again);
      app.append(
        h("details", { class: "rounded-panel bg-surface p-3" }, [
          h("summary", { class: "min-h-hit cursor-pointer content-center font-bold" }, ["くじ引きと比較"]),
          renderStats(plan, comparison),
        ]),
      );
    }
  }

  function route(force = false) {
    if (!force && currentURL === location.href) return;
    const moved = currentURL !== undefined;
    currentURL = location.href;
    pending?.abort();
    const code = codeFromHash(location.hash);
    const comparison = made?.plan.code === code ? made : undefined;
    const plan = code === undefined ? undefined : (comparison?.plan ?? engine.open(code));
    const title = code === undefined ? "卓分けを作る" : plan ? "卓分け" : "リンクを確認";
    document.title = title + " — sekigae";
    const heading = h("h2", { tabindex: -1, class: "text-xl font-bold" }, [title]);
    app.replaceChildren(heading);
    if (plan) showResult(plan, comparison);
    else if (code === undefined) showInput();
    else {
      const create = action({ label: "新しい卓分けを作る", glyph: Sparkles, variant: "secondary", size: "action" });
      create.addEventListener("click", () => go(location.pathname));
      app.append(errorNotice("このリンクの卓分けは開けません。幹事にリンクを確認してください。"));
      bar.replaceChildren(create);
    }
    if (moved) heading.focus();
  }
  window.addEventListener("pagehide", () => pending?.abort());
  window.addEventListener("hashchange", () => route());
  window.addEventListener("popstate", () => route());
  route();
}

void loadEngine().then(start, () => {
  document.title = "読み込みエラー — sekigae";
  const retry = action({ label: "再読み込み", glyph: RotateCw, variant: "primary", size: "action" });
  retry.addEventListener("click", () => location.reload());
  app.replaceChildren(errorNotice("卓分けを読み込めませんでした。"));
  bar.replaceChildren(retry);
});
