#!/usr/bin/env bash
#
# タスクの worktree を**片づける**（docs/worktree.md）。
#
#   Claude Code の WorktreeRemove フック … stdin の JSON（worktree_path）を読む。
#     ExitWorktree で消すと決めたとき・セッション終了時の片づけで走る（出力も終了コードも見られない）。
#   手で片づける・Codex … `pnpm wt:rm <パス|名前>`。
#
# 何をするか（**消すものは名前で指定する。一括削除は使わない**）:
#   1. その worktree の dev サーバー（listen していて、cwd がその worktree の中のもの）を止める
#   2. ほかにまだ中で動いているプロセス（cwd がその中）があれば、何も消さずに終わる
#   3. git worktree remove（**--force は付けない**。未コミットの変更か追跡外のファイルがあれば git が断る＝何も消さない）
#
# ブランチは消さない（push 済みの作業や PR の元なので）。node_modules・target・dist はディレクトリごと消える。
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

say() { echo "wt:rm: $*" >&2; }

target=""
hook=""
if [ $# -gt 0 ]; then
  target="$1"
else
  [ -t 0 ] && {
    say "片づける worktree のパスか名前を渡す（例: pnpm wt:rm 12-some-task）"
    exit 2
  }
  hook=1
  input=$(cat)
  command -v jq >/dev/null || exit 0
  target=$(jq -r '.worktree_path // .path // empty' <<<"$input")
fi
[ -n "$target" ] || {
  say "片づける worktree のパスか名前を渡す（例: pnpm wt:rm 12-some-task）"
  exit 2
}

case "$target" in
  /* | ./* | ../*) path="$target" ;;
  *)
    if [ -d "$target" ]; then
      path="$target"
    else
      # 置き場ではなく登録から探す。探すのは呼んだ場所（$PWD）のリポジトリ。スクリプトの置き場で探すと、
      # 別のリポジトリ（テストのフィクスチャなど）から呼んだときに、このリポジトリの同名の worktree を消しに行く。
      path=$(wt_find "$target" "$PWD")
      [ -n "$path" ] || path="$(wt_home "$PWD")/$target"
    fi
    ;;
esac
[ -d "$path" ] && path="$(cd "$path" && pwd -P)"
path="${path%/}"

# 判定は**渡されたパスのリポジトリ**で行う（このスクリプトの置き場ではなく）。置き場で決めると、
# worktree の中から「本体」のつもりで自分の頂点を渡したときに、登録済みの worktree として消してしまう。
main=$(wt_main_root "${path}" 2>/dev/null || wt_main_root "$PWD") || exit 1

registered=$(git -C "$main" worktree list --porcelain | sed -n 's/^worktree //p')
printf '%s\n' "$registered" | grep -qxF "$path" || {
  say "${path} は worktree として登録されていない（\`git worktree list\` で確かめる）"
  exit 1
}
[ "$path" != "$main" ] || {
  say "${path} は本体のクローンなので片づけない"
  exit 1
}

# 中から流すと、呼んだシェル自身が「中で動いているプロセス」になって 2. で止まる。
# フックはどこから呼ばれても本体へ移ってから判定し、手で流したときは理由が分かるよう先に断る。
case "$(pwd -P)/" in
  "$path"/*)
    if [ -n "$hook" ]; then
      cd "$main" || exit 1
    else
      say "${path} の中からは片づけられない。本体のクローン（${main}）へ移ってから流す"
      exit 1
    fi
    ;;
esac

# 1. dev サーバー（cwd がこの worktree の中のものだけ。ポートは持ち主の証明にならない）。
bash "$HERE/../dev-stop.sh" --root "$path" >&2 || true

# 2. まだ中で動いているプロセスがあれば消さない。消すと動いている側はファイルを見失って黙って止まる。
sleep 1
busy=$(wt_busy_pids "$path" "$$")
if [ -n "$busy" ]; then
  say "${path} の中でまだプロセスが動いているので残した（PID: $(printf '%s' "$busy" | tr '\n' ' ')）。終わってからやり直す"
  exit 1
fi

# 3. worktree 本体。変更が残っていれば git が断る＝何も消さない。
if ! git -C "$main" worktree remove "$path" >&2; then
  say "${path} に未コミットの変更か追跡外のファイルがあるので残した。要らないと確かめたら人が消す"
  exit 1
fi
say "${path} を消した（ブランチは残してある）"
