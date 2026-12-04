/** 卓の呼び名と色。卓は A から順に呼び、色は8色を繰り返す（文字が主で、色は見分けの補助）。 */

const COLORS = [
  "bg-sky-100 text-sky-900 ring-sky-300",
  "bg-amber-100 text-amber-900 ring-amber-300",
  "bg-emerald-100 text-emerald-900 ring-emerald-300",
  "bg-rose-100 text-rose-900 ring-rose-300",
  "bg-violet-100 text-violet-900 ring-violet-300",
  "bg-lime-100 text-lime-900 ring-lime-300",
  "bg-orange-100 text-orange-900 ring-orange-300",
  "bg-teal-100 text-teal-900 ring-teal-300",
] as const;

export function tableName(table: number): string {
  return String.fromCharCode("A".charCodeAt(0) + table);
}

export function tableColor(table: number): string {
  return COLORS[table % COLORS.length] ?? COLORS[0];
}
