/**
 * 走査テスト（ソースを読んで規約違反を落とすテスト）の土台。ファイルの集め方を1箇所で決める。
 *
 * なぜ1箇所か:
 *   集め方がテストごとに違うと「この規約はどこまで見ているか」が読めない（テストファイルを含むか・
 *   worktree の写しに入るか・相対パスか絶対パスか）。走査が壊れて0件になると検査は黙って緑になるので、
 *   起点から1件も拾えなければ例外にする。
 *
 * テスト専用。アプリのコードから import しない。
 */
import { execFileSync } from "node:child_process";
import { constants, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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
    if (!entry.isFile() || !EXTENSIONS[options.ext ?? "ts"].test(entry.name)) continue;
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

/** 親がリンクや通常ファイルに置き換わった場合、Git の索引に残っている子は作業ツリーには無い。 */
function readTrackedEntry(root: string, rel: string): string | undefined {
  try {
    let parent = root;
    for (const part of rel.split("/").slice(0, -1)) {
      parent = join(parent, part);
      if (!lstatSync(parent).isDirectory()) return undefined;
    }
    const file = join(root, rel);
    const entry = lstatSync(file);
    if (entry.isSymbolicLink()) return readlinkSync(file, "utf8");
    if (entry.isFile())
      return readFileSync(file, { encoding: "utf8", flag: constants.O_RDONLY | constants.O_NOFOLLOW });
    return undefined;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return undefined;
    // eslint-disable-next-line preserve-caught-error -- 元の例外には手元の絶対パスが入るため、公開ログには相対パスとエラーコードだけを出す。
    throw new Error(`${rel} を読めない（${code ?? "原因不明"}）`);
  }
}

/**
 * コミットされうるテキストファイル全部を「パス＋中身」で返す（コード・ドキュメント・設定を区別しない走査用）。
 *
 * 追跡しているものに加え、まだ `git add` していない新しいファイルも拾う（gitignore 済みは除く）。
 * コミットの前に落とせるようにするため。バイナリ（NUL を含むもの）と削除済みのファイルは除く。
 * シンボリックリンクでは Git が記録するリンク先の文字列を検査する。`exclude` は見本を持つテスト自身を外すために使う。
 */
export function trackedTextFiles(options?: {
  exclude?: readonly string[];
  root?: string;
}): { rel: string; text: string }[] {
  const root = options?.root ?? REPO_ROOT;
  const listed = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    cwd: root,
    encoding: "utf8",
    env: childEnv(),
    timeout: CHILD_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter((rel) => rel !== "" && !options?.exclude?.includes(rel));
  const out: { rel: string; text: string }[] = [];
  for (const rel of [...new Set(listed)]) {
    const text = readTrackedEntry(root, rel);
    if (text !== undefined && !text.includes("\0")) out.push({ rel, text });
  }
  if (out.length === 0)
    throw new Error("コミットされうるテキストが1件も見つからない（走査テストが素通りしていないか確かめる）");
  return out;
}

/** 文字の位置を1始まりの行番号にする（報告の `相対パス:行` 用）。 */
export function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}
