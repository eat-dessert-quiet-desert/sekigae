/**
 * 名前一致でプロセスをまとめて止める `pkill` / `killall` を、自分の作業場所に絞れていないときに止める。
 *
 * なぜ要るか: 「使い終わったら dev サーバーを止める」を素直に読むと `pkill -f vite` や `pkill node` になる。
 * 名前一致は作業場所を区別しないので、別の worktree や人が画面を確かめている dev サーバーまで落とす。
 * 絞れている＝worktree の中にいて、パターンにその worktree の絶対パスが入っている。
 * 本体のクローンのパスは全 worktree のパスの接頭辞なので、本体からは絞れているとみなさない。
 * `claude` / `codex` を狙うものは絞れていても止める。
 */
import { workTreeOf } from "../lib/repo.ts";
import { verbOf } from "../lib/shell.ts";
import type { Check } from "../lib/types.ts";

const KILLERS = new Set(["pkill", "killall"]);

const reason = (root: string) =>
  "名前一致の pkill / killall は、別の worktree や人が使っている dev サーバー、エディタやエージェントのセッションまで止めてしまう。" +
  `dev サーバーは \`pnpm dev:stop\`（自分の作業場所（${root}）の vite・wrangler だけを止める）で止める。`;

export const localCleanupCheck: Check = ({ commands, cwd }) => {
  const tree = workTreeOf(cwd);
  const root = tree?.root ?? cwd;
  for (const command of commands ?? []) {
    const verb = verbOf(command);
    if (verb === undefined || !KILLERS.has(verb)) continue;
    const patterns = command.argv.slice(1).filter((a) => !a.startsWith("-"));
    // worktree のパス（`.claude/worktrees/…`）自体に claude が入るので、パスを除いた残りで見る。
    const targetsAgent = patterns.some((p) => /claude|codex/i.test(p.split(root).join("")));
    const scoped = tree?.isMainClone === false && patterns.length > 0 && patterns.every((p) => p.includes(root));
    if (targetsAgent || !scoped) return reason(root);
  }
  return undefined;
};
