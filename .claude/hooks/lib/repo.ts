/**
 * フックが「いまセッションがいる作業ツリー」を知るための部品。
 *
 * `$CLAUDE_PROJECT_DIR` はセッションを始めた場所のままで、worktree に入っても変わらない。
 * 入力 JSON の `cwd` は worktree に追随するので、そこから上へ `.git` を探す。
 * git を子プロセスで起こさないのは、Bash の呼び出しのたびに走るフックを軽く保つため。
 */
import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface WorkTree {
  /** 作業ツリーの頂点。 */
  readonly root: string;
  /** 本体のクローン（`.git` がディレクトリ）なら true。linked worktree（`.git` がファイル）なら false。 */
  readonly isMainClone: boolean;
}

/** `dir` を含む作業ツリー。git の外なら `undefined`。 */
export function workTreeOf(dir: string): WorkTree | undefined {
  let current = resolve(dir);
  for (;;) {
    const dotGit = join(current, ".git");
    if (existsSync(dotGit)) return { root: current, isMainClone: statSync(dotGit).isDirectory() };
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}
