#!/usr/bin/env bash
#
# この作業場所の dev サーバーだけを止める。`pnpm dev:stop [--root <作業場所>]`。
#
# 名前一致（`pkill -f vite`）は使わない。別の worktree や人が画面を確かめている dev サーバーまで落とす。
# 止めるのは「listen している vite・wrangler で、cwd がこの作業場所のもの」だけ（scripts/worktree/lib.sh の wt_dev_pids）。
# 本体から呼んだときは worktree の置き場の中を他人として除く。エディタ・エージェントのセッションは対象にしない。
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=worktree/lib.sh
. "$HERE/worktree/lib.sh"

root=""
if [ "${1:-}" = "--root" ]; then root="${2:-}"; fi
[ -n "$root" ] || root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 1
root=$(cd "$root" && pwd -P) || exit 1

stopped=0
for pid in $(wt_dev_pids "$root"); do
  kill "$pid" 2>/dev/null && echo "dev:stop: PID ${pid} を止めた" && stopped=$((stopped + 1))
done
[ "$stopped" -gt 0 ] || echo "dev:stop: この作業場所（${root}）の dev サーバーは動いていない"
