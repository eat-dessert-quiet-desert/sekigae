/** 要素を組む小さな道具。画面は1枚で部品も少ないので、UI のライブラリは入れない（docs/architecture.md）。 */
import { createElement, type IconNode } from "lucide";

type Attr = string | number | boolean | undefined;
type Child = Node | string | false | null | undefined;

/** 属性と子を指定して要素を作る。`false`・`undefined` の属性と子は付けない。 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, Attr> = {},
  children: readonly Child[] = [],
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    element.setAttribute(name, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child !== false && child !== null && child !== undefined) element.append(child);
  }
  return element;
}

/** アイコン。読み上げでは飛ばす（意味はボタンの aria-label か隣の文字が持つ）。 */
export function icon(node: IconNode, className = "size-5"): SVGElement {
  return createElement(node, { class: className, "aria-hidden": "true", "stroke-width": 2 });
}
