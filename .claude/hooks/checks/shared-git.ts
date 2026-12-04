/**
 * すべての worktree で共有している git の状態を書き換える操作を止める。
 *
 * - `git stash` … `refs/stash` は1本の積み上げで、別の worktree が pop すると他人の退避を自分に当てる。
 *   読むだけの `list`・`show` は通す。退避したい変更はコミットする。
 * - `git config` の書き込み … `.git/config` は共有、`--global` はマシン全体。読むだけの形と、
 *   1コマンドの間だけの `git -c <キー>=<値>` は通す。
 * - 本体のクローンでのブランチの切り替え … 本体は全員の足場で、切り替えると別のセッションが編集中の
 *   ファイルが既定ブランチの中身に戻る。作業は `.claude/worktrees/` の worktree で行う。
 *   worktree の中での切り替えと、`main` へ戻ること・`git checkout -- <パス>`（ファイルを戻す）は通す。
 *   判定する場所は、前にある `cd` と `git -C` を辿って決める。
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { workTreeOf } from "../lib/repo.ts";
import { gitSubcommand, verbOf } from "../lib/shell.ts";
import type { Check } from "../lib/types.ts";

const DEFAULT_BRANCH = "main";

const STASH_REASON =
  "`git stash` は全 worktree で共有している（`refs/stash` は1本の積み上げ）。別の worktree が pop すると他人の退避を当ててしまう。" +
  "退避したい変更はコミットする。読むだけの `git stash list` / `git stash show` は使える。";
const CONFIG_REASON =
  "`git config` の書き込みは全 worktree に効く（`.git/config` は共有・`--global` はマシン全体）。" +
  "1コマンドの間だけなら `git -c <キー>=<値> <コマンド>`、設定そのものを足すなら人に頼む。読むだけの `git config --get <キー>` は使える。";
const SWITCH_REASON =
  "本体のクローンでブランチを切り替えると、ここを足場にしている別のセッションの作業ツリーまで入れ替わる。" +
  "作業は worktree で行う（skill `start`）。本体では `main` のまま `git pull` だけを使う。";

const CONFIG_READ = new Set([
  "--get",
  "--get-all",
  "--get-regexp",
  "--get-urlmatch",
  "--list",
  "-l",
  "--show-origin",
  "--show-scope",
  "--name-only",
]);
const CONFIG_WRITE = new Set([
  "--unset",
  "--unset-all",
  "--add",
  "--replace-all",
  "--rename-section",
  "--remove-section",
  "-e",
  "--edit",
]);
const SWITCH_CREATE = new Set(["-c", "-C", "--create", "--force-create", "--orphan", "--detach", "-d"]);
const CHECKOUT_CREATE = new Set(["-b", "-B", "--orphan", "--detach"]);

export const sharedGitCheck: Check = ({ commands, cwd }) => {
  let dir = cwd;
  for (const command of commands ?? []) {
    if (verbOf(command) === "cd") {
      const target = command.argv[1];
      dir = target === undefined || target === "~" ? homedir() : resolve(dir, target.replace(/^~(?=\/)/, homedir()));
      continue;
    }
    const git = gitSubcommand(command);
    if (!git) continue;
    const where = git.dir === undefined ? dir : resolve(dir, git.dir);
    if (git.sub === "stash" && !["list", "show"].includes(git.args[0] ?? "")) return STASH_REASON;
    if (git.sub === "config" && writesConfig(git.args)) return CONFIG_REASON;
    if ((git.sub === "switch" || git.sub === "checkout") && workTreeOf(where)?.isMainClone === true) {
      if (switchesBranch(git.sub, git.args, where)) return SWITCH_REASON;
    }
  }
  return undefined;
};

function writesConfig(args: readonly string[]): boolean {
  if (["set", "unset", "rename-section", "remove-section", "edit"].includes(args[0] ?? "")) return true;
  if (["get", "list"].includes(args[0] ?? "")) return false;
  if (args.some((a) => CONFIG_WRITE.has(a))) return true;
  if (args.some((a) => CONFIG_READ.has(a))) return false;
  // `git config <キー> <値>` の書き込み。オプション（`--global` など）は数えない。
  return args.filter((a) => !a.startsWith("-")).length >= 2;
}

function switchesBranch(sub: string, args: readonly string[], where: string): boolean {
  const creates = sub === "switch" ? SWITCH_CREATE : CHECKOUT_CREATE;
  if (args.some((a) => creates.has(a))) return true;
  if (sub === "checkout" && args.includes("--")) return false;
  const target = args.find((a) => !a.startsWith("-"));
  if (target === undefined || target === DEFAULT_BRANCH) return false;
  // `git checkout <ファイル>` はファイルを戻すだけ。
  return !(sub === "checkout" && existsSync(resolve(where, target)));
}
