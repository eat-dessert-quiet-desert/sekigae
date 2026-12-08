#!/usr/bin/env bash
#
# タスクごとの git worktree で、**名前から決まるもの**を1箇所で決める共通部分（docs/worktree.md）。
#
# 作る側（create.sh / setup.sh）と消す側（remove.sh / prune.sh）、dev サーバーの停止（scripts/dev-stop.sh）が
# 同じ名前から同じ置き場・ブランチを導き、同じ判定で「自分のプロセス」を見分けないと、
# 消し漏れか消しすぎ（他の worktree の dev サーバーを落とす）になる。
#
#   wt_main_root [<作業ツリー>]   … 本体のクローン（.git を持つ方）。worktree の中からでも辿れる
#   wt_home [<作業ツリー>]        … worktree の置き場（本体の .claude/worktrees/）
#   wt_find <名前> [<作業ツリー>] … 登録済みの worktree のうち、ディレクトリ名がそれのもののパス
#   wt_is_linked <作業ツリー>     … それが（本体ではなく）追加の worktree なら 0
#   wt_parse_name <名前>          … `種類|番号|slug|ディレクトリ名`（番号の無い名前は種類 wt）
#   wt_busy_pids <パス> [<除くPID>] … cwd がその中にあるプロセスの PID（1行1つ）
#   wt_check_removable <パス>      … プロセスと手元のファイルを確かめ、残す必要があれば理由を出して非ゼロを返す
#   wt_owns <作業場所> <cwd>      … その cwd がその作業場所のものなら 0（中にある別の worktree は除く）
#   wt_dev_pids <作業場所>        … この作業場所で動いている dev サーバー（vite・wrangler）の PID（1行1つ）
#
# 置き場は Claude Code の既定と同じ `<本体>/.claude/worktrees/`。.gitignore に書き、
# tsc・eslint・prettier・vitest には除外を足してある（漏れは tests/quality-gate-ignores.test.ts が落とす）。
# macOS の /bin/bash（3.2）で動くように書く（空配列の展開・連想配列を使わない）。

# DB も .env も持たないので、worktree ごとに揃えるのはブランチ・依存・git のフックだけ。
# 待受ポートは割り当てない。Vite が空いているポートを自分で選ぶ（docs/worktree.md「仕様から変えたところ」）。

# ブランチの種類（CLAUDE.md「ブランチと PR」・CI の作業ブランチ名の検査と同じ）。
WT_KINDS="feat fix chore docs refactor test"

wt_main_root() {
  local dir="${1:-$PWD}" common
  common=$(git -C "$dir" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  dirname "$common"
}

wt_home() {
  local main
  main=$(wt_main_root "${1:-$PWD}") || return 1
  printf '%s' "${WT_HOME:-$main/.claude/worktrees}"
}

# 置き場ではなく登録（git worktree list）から探す。置き場を変えた後も、前の置き場のものを名前で片づけられる。
wt_find() {
  local name="$1" main
  main=$(wt_main_root "${2:-$PWD}") || return 1
  git -C "$main" worktree list --porcelain | sed -n 's/^worktree //p' |
    awk -v n="/$name" -v m="$main" '$0 != m && substr($0, length($0) - length(n) + 1) == n { print; exit }'
}

wt_is_linked() {
  local dir="${1:-$PWD}" gitdir common
  gitdir=$(git -C "$dir" rev-parse --path-format=absolute --git-dir 2>/dev/null) || return 1
  common=$(git -C "$dir" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  [ "$gitdir" != "$common" ]
}

# 名前の形（EnterWorktree の name / `pnpm wt:new` の引数）:
#   12-slug / feat-12-slug / feat/12-slug → feat/12-slug（種類を書かなければ feat）
#   fix-12-slug / chore/12-slug など      → <種類>/12-slug（種類は WT_KINDS）
#   12                                    → 既存のブランチ（<種類>/12-*）を探す（slug は空）
#   それ以外（サブエージェントの自動名など） → 種類 wt・番号なし（ブランチは wt/<名前>）
# ディレクトリ名は種類を含めない `<番号>-<slug>`（同じ issue を種類違いで2つ作らないため）。
wt_parse_name() {
  # 呼び出し側の IFS に左右されない（`IFS='|' read … <<<"$(wt_parse_name …)"` では IFS がここまで効き、
  # `$WT_KINDS` が空白で分かれなくなって、種類付きの名前がすべて wt/ に落ちた）。
  local IFS=$' \t\n' raw="$1" kind="feat" rest k number slug dir
  raw=${raw#/}
  rest=$raw
  for k in $WT_KINDS; do
    case "$raw" in "$k"/* | "$k"-*)
      kind=$k
      rest=${raw#"$k"?}
      break
      ;;
    esac
  done
  number=${rest%%-*}
  case "$number" in
    '' | *[!0-9]*)
      dir=$(printf '%s' "$raw" | tr -c 'A-Za-z0-9._-' '-')
      printf 'wt|||%s\n' "$dir"
      return 0
      ;;
  esac
  slug=""
  [ "$rest" != "$number" ] && slug=${rest#*-}
  slug=$(printf '%s' "$slug" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9-' '-')
  dir="$number${slug:+-$slug}"
  printf '%s|%s|%s|%s\n' "$kind" "$number" "$slug" "$dir"
}

# cwd がその worktree の中にあるプロセス（テストの実行中・push の品質ゲート・dev サーバー・開いたままの
# セッションやターミナル）。消す側が同じ判定で「使われている」を見る。
wt_busy_pids() (
  set -o pipefail
  local path="$1" me="${2:-$$}"
  lsof -nP -d cwd -Fpn 2>/dev/null | awk -v p="$path" -v me="$me" '
    /^p/ { pid = substr($0, 2) }
    /^n/ { n = substr($0, 2); if ((n == p || index(n, p "/") == 1) && pid != me) print pid }' | sort -u
)

wt_check_removable() {
  local path="$1" busy protected dirty
  if ! busy=$(wt_busy_pids "$path" "$$"); then
    echo "プロセスの使用状況を確認できない"
    return 1
  fi
  if [ -n "$busy" ]; then
    printf '中でプロセスが動いている（PID: %s）\n' "${busy//$'\n'/ }"
    return 1
  fi

  # 除外規則を適用せず、保護する置き場の追跡外ファイルだけを調べる。メモの名前や中身は表示しない。
  if ! protected=$(git -C "$path" ls-files --others -- personal-memos .env '.env.*' .claude/settings.local.json 2>&1); then
    echo "手元のメモと設定を確認できない"
    return 1
  fi
  if [ -n "$protected" ]; then
    echo "手元のメモか設定がある"
    return 1
  fi
  if ! dirty=$(git -C "$path" status --porcelain --untracked-files=normal 2>&1); then
    echo "Git の状態を確認できない"
    return 1
  fi
  if [ -n "$dirty" ]; then
    printf '未コミットの変更か追跡外のファイルがある（%s）\n' "${dirty%%$'\n'*}"
    return 1
  fi
  return 0
}

# cwd がその作業場所のものか（dev サーバーの停止が kill してよい相手か）。
# 置き場が作業場所の中にある＝本体から見たときだけ、その中を他人として除く。
# worktree から見ると自分自身が置き場の中にあるので、置き場の中かどうかだけで判定すると自分まで他人になる。
wt_owns() {
  local root="$1" cwd="$2" home
  case "$cwd" in "$root" | "$root"/*) ;; *) return 1 ;; esac
  home=$(wt_home "$root" 2>/dev/null) || home=""
  case "$home" in
    "$root"/*) case "$cwd" in "$home" | "$home"/*) return 1 ;; esac ;;
  esac
  return 0
}

# この作業場所の dev サーバー。次の3つをすべて満たすものだけを返す。
#   1. TCP で listen している
#   2. コマンドが vite か wrangler（workerd）の起動である
#   3. cwd がこの作業場所のもの（wt_owns）
# 2 を欠くと、同じフォルダで開いたエディタやエージェントのセッション（これも listen している）まで止める。
# 名前一致だけ（`pkill -f vite`）だと別の worktree の dev サーバーまで落とすので、3 と組み合わせる。
# 呼んだ側の祖先（自分を動かしているシェル・エージェント）は、念のため常に除く。
WT_DEV_COMMAND='/(vite|wrangler)/bin/[^ ]*\.(js|mjs)( |$)|/workerd( |$)'

wt_ancestors() {
  local pid="${1:-$$}"
  while [ -n "$pid" ] && [ "$pid" -gt 1 ] 2>/dev/null; do
    printf '%s\n' "$pid"
    pid=$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ')
  done
}

wt_dev_pids() {
  local root="$1" pid pcwd cmd ancestors
  ancestors=" $(wt_ancestors "$$" | tr '\n' ' ') "
  for pid in $(lsof -nP -iTCP -sTCP:LISTEN -t 2>/dev/null | sort -u); do
    case "$ancestors" in *" $pid "*) continue ;; esac
    cmd=$(ps -o command= -p "$pid" 2>/dev/null) || continue
    printf '%s' "$cmd" | grep -Eq "$WT_DEV_COMMAND" || continue
    pcwd=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)
    [ -n "$pcwd" ] || continue
    if wt_owns "$root" "$pcwd"; then printf '%s\n' "$pid"; fi
  done
}
