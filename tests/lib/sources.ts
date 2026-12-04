/**
 * 走査テスト（ソースを読んで規約違反を落とすテスト）の土台。ファイルの集め方とコメントの除去を1箇所で決める。
 *
 * なぜ1箇所か:
 *   集め方がテストごとに違うと「この規約はどこまで見ているか」が読めない（テストファイルを含むか・
 *   worktree の写しに入るか・相対パスか絶対パスか）。走査が壊れて0件になると検査は黙って緑になるので、
 *   起点から1件も拾えなければ例外にする。
 *
 * テスト専用。アプリのコードから import しない。
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { CHILD_TIMEOUT_MS, childEnv } from "./child-env.ts";

/** リポジトリの頂点（末尾 `/` 付き）。このファイルを `tests/lib/` に置く前提の `../../`。 */
export const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** タスクごとの worktree の置き場（頂点からの相対）。中は別ブランチの丸ごとの写しなので走査しない。 */
export const WORKTREES_DIR = ".claude/worktrees";

/** ビルドが出す生成物（gitignore 済み）。手で書いたものではないので走査しない。 */
const GENERATED_DIRS = new Set(["web/src/wasm", "target", "dist"]);

const EXTENSIONS = {
  ts: /\.tsx?$/,
  md: /\.md$/,
  sh: /\.sh$/,
  yml: /\.ya?ml$/,
} as const;

export interface ScanOptions {
  /** 走査の起点（頂点からの相対）。 */
  readonly roots: readonly string[];
  /** 拾う種類。既定は `.ts` と `.tsx`。 */
  readonly ext?: keyof typeof EXTENSIONS;
  /** テストファイル（`*.test.ts(x)`）も拾うか。既定は拾わない（規約はプロダクトのコードに対して見る）。 */
  readonly includeTests?: boolean;
  /** 除外するファイル（頂点からの相対）。見本を持つテスト自身を外すときに使う。 */
  readonly skipFiles?: readonly string[];
}

function walk(dir: string, options: ScanOptions, out: string[]): void {
  for (const entry of readdirSync(REPO_ROOT + dir, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        entry.name.startsWith(".") ||
        rel === WORKTREES_DIR ||
        GENERATED_DIRS.has(rel)
      )
        continue;
      walk(rel, options, out);
      continue;
    }
    if (!EXTENSIONS[options.ext ?? "ts"].test(entry.name)) continue;
    if (!options.includeTests && /\.test\.tsx?$/.test(entry.name)) continue;
    if (options.skipFiles?.includes(rel)) continue;
    out.push(rel);
  }
}

/** 走査対象を頂点からの相対パスで返す（並びは固定）。起点から1件も拾えなければ例外。 */
export function sourceFiles(options: ScanOptions): string[] {
  const found: string[] = [];
  for (const root of options.roots) {
    const before = found.length;
    walk(root, options, found);
    if (found.length === before)
      throw new Error(`走査対象が1件も見つからない: ${root}（走査テストが素通りしていないか確かめる）`);
  }
  return found.sort();
}

/** 頂点からの相対パスで読む。 */
export function readSource(rel: string): string {
  return readFileSync(REPO_ROOT + rel, "utf8");
}

/** 走査対象を「パス＋中身」で返す。 */
export function sourceTexts(options: ScanOptions): { rel: string; text: string }[] {
  return sourceFiles(options).map((rel) => ({ rel, text: readSource(rel) }));
}

/**
 * コミットされうるテキストファイル全部を「パス＋中身」で返す（コード・ドキュメント・設定を区別しない走査用）。
 *
 * 追跡しているものに加え、まだ `git add` していない新しいファイルも拾う（gitignore 済みは除く）。
 * コミットの前に落とせるようにするため。バイナリ（NUL を含むもの）と読めないもの（消したファイル・
 * ディレクトリを指すリンク）は落とす。`exclude` は見本を持つテスト自身を外すために使う。
 */
export function trackedTextFiles(options?: { exclude?: readonly string[] }): { rel: string; text: string }[] {
  const listed = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: childEnv(),
    timeout: CHILD_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter((rel) => rel !== "" && !options?.exclude?.includes(rel));
  const out: { rel: string; text: string }[] = [];
  for (const rel of [...new Set(listed)]) {
    let text: string;
    try {
      text = readFileSync(REPO_ROOT + rel, "utf8");
    } catch {
      continue;
    }
    if (!text.includes("\0")) out.push({ rel, text });
  }
  if (out.length === 0)
    throw new Error("コミットされうるテキストが1件も見つからない（走査テストが素通りしていないか確かめる）");
  return out;
}

/** 文字の位置を1始まりの行番号にする（報告の `相対パス:行` 用）。 */
export function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

const stripped = new Map<string, string>();

/**
 * コメントを空白に潰す（行番号と文字列は保つ）。
 *
 * 自作の正規表現や字句解析で書くと、正規表現リテラルの中の引用符（`/["']/`）を文字列の始まりと取り違え、
 * そこから後ろのコメントが丸ごと「実装」として読まれる。TypeScript で構文解析し、字句と字句のすき間
 * （空白とコメントしか入らない範囲）だけからコメントを拾う。正規表現・テンプレート・JSX のテキストは
 * 構文木の葉なので、中の `//` や引用符に釣られない。結果は中身を鍵に覚えておく。
 */
export function stripComments(src: string, fileName = "source.tsx"): string {
  const key = `${fileName}\0${src}`;
  const cached = stripped.get(key);
  if (cached !== undefined) return cached;
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true, kind);
  // 葉（字句）を順に並べ、字句の前後のすき間からコメントを拾う。行末のコメントは前の字句の「後ろ」に付くので両方を見る。
  // JSX のテキストは葉だが中身は本文なので、その中と、その直前の字句の後ろは見ない。
  const leaves: ts.Node[] = [];
  const collect = (node: ts.Node): void => {
    const children = node.getChildren(sf);
    if (children.length === 0 || node.kind === ts.SyntaxKind.JsxText) leaves.push(node);
    else for (const child of children) collect(child);
  };
  collect(sf);
  const ranges = new Map<number, number>();
  const add = (pos: number, end: number) => {
    ranges.set(pos, end);
  };
  leaves.forEach((leaf, i) => {
    if (leaf.kind === ts.SyntaxKind.JsxText) return;
    ts.forEachLeadingCommentRange(src, leaf.pos, add);
    if (leaves[i + 1]?.kind !== ts.SyntaxKind.JsxText) ts.forEachTrailingCommentRange(src, leaf.end, add);
  });
  // 位置は UTF-16 の添字。`u` の無い正規表現で1単位ずつ潰すので、絵文字があっても長さは変わらない。
  let out = src;
  for (const [pos, end] of [...ranges].sort((a, b) => b[0] - a[0])) {
    out = out.slice(0, pos) + out.slice(pos, end).replace(/[^\n]/g, " ") + out.slice(end);
  }
  stripped.set(key, out);
  return out;
}
