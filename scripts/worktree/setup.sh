#!/usr/bin/env bash
#
# worktree を**使える状態にする**。`pnpm wt:setup [<worktree のパス>]`。冪等。
#
#   1. `pnpm install --frozen-lockfile`（Node は package.json の devEngines.runtime で入る。husky が git のフックを用意する）
#   2. git のフック（コミット前の lint-staged）がこの worktree で動くことを確かめる
#   3. `cargo fetch --locked`（Rust の版は rust-toolchain.toml が決め、無ければ rustup が入れる。crate はマシン共通の置き場から引く）
#
# create.sh から呼ぶ。フックが走らなかった worktree（手で git worktree add した）でも、これを1回流せば同じ状態になる。
# **stdout には何も出さない**（WorktreeCreate フックは stdout を worktree のパスとして読む）。経過はすべて stderr へ。
#
# Rust のビルドの出力（target/）は worktree ごとに持つ。共有するとビルドがロックを取り合い、ブランチを
# 行き来するたびに作り直しになる（docs/worktree.md「仕様から変えたところ」）。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

DIR="$(cd "${1:-$PWD}" && pwd -P)"
DIR="$(git -C "$DIR" rev-parse --show-toplevel)"

say() { echo "wt:setup: $*" >&2; }

if ! wt_is_linked "$DIR"; then
  say "${DIR} は本体のクローン（worktree ではない）。本体は README の手順で用意する。"
  exit 1
fi

say "pnpm install --frozen-lockfile（${DIR}）"
(cd "$DIR" && pnpm install --frozen-lockfile --prefer-offline) >&2

hooks=$(git -C "$DIR" rev-parse --path-format=absolute --git-path hooks 2>/dev/null || true)
hooks_path=$(git -C "$DIR" config --get core.hooksPath || true)
case "$hooks_path" in
  /*) hooks=$hooks_path ;;
  ?*) hooks="$DIR/$hooks_path" ;;
esac
if [ ! -x "$hooks/pre-commit" ]; then
  say "コミット前のフック（${hooks}/pre-commit）が無い。\`pnpm install\` で husky が用意するはず。用意できるまでコミットしない"
  exit 1
fi

if command -v cargo >/dev/null; then
  say "cargo fetch --locked"
  (cd "$DIR" && cargo fetch --locked) >&2
else
  say "cargo が無い（rustup を入れる）。Rust を使わない作業はこのまま進められる"
fi

say "できた: ${DIR}（dev サーバーは中で \`pnpm dev\`、止めるのは \`pnpm dev:stop\`）"
