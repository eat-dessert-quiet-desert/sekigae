#!/usr/bin/env bash
#
# タスクごとの git worktree を**作って使える状態にする**（docs/worktree.md）。入口はこれ1本。
#
#   Claude Code の WorktreeCreate フック … stdin の JSON（name / cwd）を読む。
#     EnterWorktree・`claude --worktree <名前>`・サブエージェントの isolation: "worktree" で走り、
#     既定の作り方（worktree-<名前> ブランチを切るだけ）を置き換える。
#   手で作る・Codex … `pnpm wt:new <名前>`（引数で名前を渡す）。
#
# 名前の形は lib.sh の wt_parse_name。作ったら setup.sh（依存・git のフック・crate の取得）まで流す。
#
# **stdout には worktree の絶対パスだけを出す**（フックの契約。1文字でも混ぜると Claude Code が読めない）。
# 経過はすべて stderr へ。失敗したら 0 以外で終わる（worktree へは入らない）。
# 途中まで出来た worktree は残るので、同じ名前でもう一度呼べば続きから揃える（冪等）。
#
# **同じ issue を2つの worktree で持たせない。** 同じブランチは git 自身が断るが、slug 違い・種類違いの
# 別ブランチ（feat/12-a と fix/12-b）は通ってしまうので、番号でも見て止める。
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

fail() {
  echo "wt:new: $*" >&2
  exit 2
}

name=""
cwd="$PWD"
if [ $# -gt 0 ]; then
  name="$1"
else
  [ -t 0 ] && fail "名前を渡す（例: pnpm wt:new 12-some-task）"
  input=$(cat)
  command -v jq >/dev/null || fail "jq が無いのでフックの入力を読めない"
  name=$(jq -r '.name // empty' <<<"$input")
  c=$(jq -r '.cwd // empty' <<<"$input")
  [ -n "$c" ] && [ -d "$c" ] && cwd="$c"
fi
[ -n "$name" ] || fail "名前が無い（例: pnpm wt:new 12-some-task）"

main=$(wt_main_root "$cwd") || fail "${cwd} は git の作業ツリーではない"
wt_dir=$(wt_home "$main")

# 分けてから読む。`IFS='|' read … <<<"$(…)"` の形だと IFS がコマンド置換の中にも効く。
parsed=$(wt_parse_name "$name")
IFS='|' read -r kind number slug dir <<<"$parsed"
[ -n "$dir" ] || fail "名前 '${name}' からディレクトリ名を作れない"
path="$wt_dir/$dir"

g() { git -C "$main" "$@"; }

# いま worktree が持っているブランチ（`<パス><TAB><ブランチ>`）。
checked_out() {
  g worktree list --porcelain | awk '
    /^worktree / { path = substr($0, 10) }
    /^branch refs\/heads\// { print path "\t" substr($0, 19) }'
}

# 新しいブランチの向け先。作業ブランチはすべて main から切って main へ PR を出す（GitHub Flow）。
# 中間ブランチ（release/* など）を入れるときは、ここで issue から向け先を決め、決められなければ止める
# （推測で main へ落とさない。向け先を間違えた PR は後から直すのが高い）。
resolve_base() {
  printf '%s' main
}

kinds_re=$(printf '%s' "$WT_KINDS" | tr ' ' '|')

# 同じリポジトリ・同じ番号の開始を、既存 worktree の確認から登録・セットアップまで直列にする。
if [ -n "$number" ]; then
  . "$HERE/../lib/single-run.sh"
  single_run_lock "wt-create-$number" 0 "$main/.git" >&2 || fail "#${number} の作成ロックを取得できない"
fi

# 同じパスを共有する種類違い・detached HEAD は、セットアップの前に断る。
if [ -d "$path" ] && checked_out | cut -f1 | grep -qxF "$path"; then
  actual=$(git -C "$path" symbolic-ref --quiet --short HEAD) || fail "${path} のブランチを確認できない"
  if [ "$kind" = wt ]; then
    [ "$actual" = "wt/$dir" ] || fail "要求したブランチと既存の ${actual} が違う"
  elif [ -n "$slug" ]; then
    [ "$actual" = "$kind/$dir" ] || fail "要求したブランチと既存の ${actual} が違う"
  else
    [[ $actual =~ ^($kinds_re)/$number-.+$ ]] || fail "#${number} と既存の ${actual} が違う"
  fi
  echo "wt:new: ${path} はもうある。用意だけやり直す" >&2
  bash "$HERE/setup.sh" "$path" >&2 || exit 1
  printf '%s\n' "$path"
  exit 0
fi
[ -e "$path" ] && fail "${path} が worktree 以外で使われている。中を確かめて人が片づける"

mkdir -p "$wt_dir" || fail "${wt_dir} を作れない"

if [ "$kind" = "wt" ]; then
  branch="wt/$dir"
  if g show-ref --verify --quiet "refs/heads/$branch"; then
    g worktree add "$path" "$branch" >&2 || fail "git worktree add に失敗した"
  else
    base=$(git -C "$cwd" rev-parse HEAD) || fail "${cwd} の HEAD を読めない"
    g worktree add --no-track -b "$branch" "$path" "$base" >&2 || fail "git worktree add に失敗した"
  fi
else
  # 同じ issue をほかの worktree が持っていたら止める（ブランチ名が違っても）。
  other=$(checked_out | awk -F'\t' -v n="$number" -v k="$kinds_re" '$2 ~ "^(" k ")/" n "(-|$)" { print $1 " (" $2 ")" }' | head -1)
  [ -z "$other" ] || fail "#${number} はもう ${other} で作業中。同じ issue を2か所で持たない（続けるならそちらへ入る）"

  fetched=true
  if ! g fetch --quiet --prune origin >&2; then
    fetched=false
    echo "wt:new: git fetch に失敗した。整理を見送り、手元の参照から作る" >&2
  fi

  if [ -z "$slug" ]; then
    # 番号だけ … 既存のブランチ（手元 → origin の順）へ入る。
    patterns=""
    for k in $WT_KINDS; do patterns="$patterns refs/heads/$k/${number}-*"; done
    # shellcheck disable=SC2086
    branch=$(g for-each-ref --format='%(refname:short)' $patterns | head -2)
    if [ -z "$branch" ]; then
      patterns=""
      for k in $WT_KINDS; do patterns="$patterns refs/remotes/origin/$k/${number}-*"; done
      # shellcheck disable=SC2086
      branch=$(g for-each-ref --format='%(refname:lstrip=3)' $patterns | head -2)
    fi
    [ -n "$branch" ] || fail "#${number} のブランチがまだ無い。新しく始めるなら '${number}-<英小文字の slug>' の形で名前を付ける"
    [ "$(printf '%s\n' "$branch" | wc -l | tr -d ' ')" = "1" ] || fail "#${number} のブランチが複数ある（$(printf '%s' "$branch" | tr '\n' ' ')）。どれかを名前に書く"
  else
    branch="${kind}/${number}-${slug}"
  fi

  if g show-ref --verify --quiet "refs/heads/$branch"; then
    g worktree add "$path" "$branch" >&2 || fail "git worktree add に失敗した"
  elif g show-ref --verify --quiet "refs/remotes/origin/$branch"; then
    g worktree add --track -b "$branch" "$path" "origin/$branch" >&2 || fail "git worktree add に失敗した"
  else
    base=$(resolve_base "$number") || fail "#${number} の向け先ブランチを決められない。人に聞く"
    g show-ref --verify --quiet "refs/remotes/origin/$base" || fail "origin/${base} が無い"
    # 新しいタスクを始める前に、マージ済みの worktree とブランチを片づける（タスクは必ずここから始まるので取りこぼさない）。
    # 片づけに失敗しても作るのは止めない。fetch は上で済ませた。
    if $fetched; then (cd "$main" && bash "$HERE/prune.sh" --no-fetch) >&2 || true; fi
    echo "wt:new: ${branch} を origin/${base} から作る" >&2
    # --no-track: 上流を向け先にしない（素の git push で main へ押し込まないため）。
    g worktree add --no-track -b "$branch" "$path" "origin/$base" >&2 || fail "git worktree add に失敗した"
  fi
fi

bash "$HERE/setup.sh" "$path" >&2 || {
  echo "wt:new: ${path} は作ったが用意が途中で止まった。原因を直して \`pnpm wt:setup ${path}\` か、同じ名前でもう一度入る" >&2
  exit 1
}

printf '%s\n' "$path"
