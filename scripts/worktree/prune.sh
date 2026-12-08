#!/usr/bin/env bash
#
# マージ済みの PR の worktree とローカルのブランチを**片づける**。`pnpm wt:prune [--dry-run]`。
#
#   wt:new（新しいブランチを作る直前）と、メインの作業場所での pull（.husky/post-merge・裏で）からも呼ぶ。
#   git にも GitHub にも「PR がマージされたら手元の worktree を消す」機能は無いので、必ず通る操作に相乗りさせる。
#   定期実行にしないのは、手元のマシンは寝ている時間が長く、動けば他の作業の最中に消しに来るため。
#
# 消すのは次を**全部**満たすブランチだけ（1つでも外れたら残し、理由を出す）:
#   1. そのブランチを head にした PR が MERGED（squash / rebase merge もあるので git branch --merged では判定できない）
#   2. ローカルのブランチの先頭が、その PR の head のコミットと同じ（マージ後に足したコミットがあれば残す）
#   3. origin にブランチが残っているなら、その先頭も同じ
#   4. worktree があるなら、中で動いているプロセスが無い（dev サーバー・開いたままのセッションやターミナル）
#   5. worktree があるなら、未コミットの変更も追跡外のファイルも無い（git worktree remove が断る形。
#      **remove.sh に任せず、ここで先に見る**。任せると dry-run が「消す予定」と出し、実際は消えない）
#      Git が無視する手元のメモ・設定も保護し、状態を確認できないときは残す。
# main とメインの作業場所で開いているブランチには触らない。release/* のような途中の統合ブランチも同じ条件で消す
# （対象外にしていたら、main へ出し終えた release の worktree が溜まり続けた。作業中の release は main 向けの PR が
# マージされていない＝1 を満たさないので残る）。origin のブランチは消さない。
# 消したブランチは SHA を出す。戻すなら `git branch <名前> <SHA>`。
#
# 経過はすべて stderr へ（create.sh は stdout を worktree のパスとして返すため）。
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

say() { echo "wt:prune: $*" >&2; }

dry_run=false
fetch=true
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry_run=true ;;
    --no-fetch) fetch=false ;;
    *)
      say "知らない引数 '${arg}'（使えるのは --dry-run / --no-fetch）"
      exit 2
      ;;
  esac
done
[ -z "${SKIP_WT_PRUNE:-}" ] || exit 0

# post-merge は裏で走らせるので、続けて pull すると2本が同じ worktree を消しに行く。1本ずつ通す。
# shellcheck source=../lib/single-run.sh
. "$HERE/../lib/single-run.sh"
single_run_lock "sekigae-wt-prune" >&2 || {
  say "ロックを取得できないので今回の整理を見送る"
  exit 1
}

main=$(wt_main_root "$PWD") || {
  say "${PWD} は git の作業ツリーではない"
  exit 1
}
g() { git -C "$main" "$@"; }

# テストは偽物に差し替える（本物の GitHub へ問い合わせない）。
gh="${WT_GH:-gh}"
command -v "$gh" >/dev/null || {
  say "gh が無いので片づけない"
  exit 1
}
command -v jq >/dev/null || {
  say "jq が無いので片づけない"
  exit 1
}

if $fetch && ! g fetch --quiet --prune origin; then
  say "origin の先端を確認できないので今回は片づけない"
  exit 1
fi
# ディレクトリを手で消した worktree の登録だけを落とす（残っているとブランチを消せない）。
$dry_run || g worktree prune

protect=$(g branch --show-current) || {
  say "使用中のブランチを確認できないので片づけない"
  exit 1
}
candidates=$(g for-each-ref --format='%(refname:short)' refs/heads/ |
  grep -v -x -F main | grep -v -x -F "${protect:-(detached)}" || true)
[ -n "$candidates" ] || exit 0

# マージ済みの PR（`<ブランチ><TAB><head の SHA><TAB><PR 番号>`）。ブランチごとに gh を呼ぶと
# 100本で数十秒かかる（gh pr list で全件引いても12秒）ので、GraphQL の別名で束ねて引く。
query_merged() {
  local i=0 decl="" body="" b
  local args=()
  for b in "$@"; do
    decl="$decl, \$b$i: String!"
    body="$body b$i: pullRequests(headRefName: \$b$i, states: MERGED, first: 5) { nodes { number headRefName headRefOid } }"
    args+=(-f "b$i=$b")
    i=$((i + 1))
  done
  "$gh" api graphql -F owner='{owner}' -F name='{repo}' \
    -f query="query(\$owner: String!, \$name: String!$decl) { repository(owner: \$owner, name: \$name) {$body } }" \
    "${args[@]}" |
    jq -r '.data.repository[] | .nodes[] | [.headRefName, .headRefOid, (.number | tostring)] | @tsv'
}

merged=""
chunk=()
flush() {
  [ ${#chunk[@]} -gt 0 ] || return 0
  local out
  out=$(query_merged "${chunk[@]}") || return 1
  merged="$merged$out"$'\n'
  chunk=()
}
while IFS= read -r b; do
  chunk+=("$b")
  if [ ${#chunk[@]} -ge 50 ]; then flush || break; fi
done <<<"$candidates"
flush || {
  say "GitHub に PR の状態を問い合わせられない（\`gh auth status\` を確かめる）。何も消さない"
  exit 1
}

# いま worktree が持っているブランチ（`<ブランチ><TAB><パス>`）。
worktrees=$(g worktree list --porcelain | awk '
  /^worktree / { path = substr($0, 10) }
  /^branch refs\/heads\// { print substr($0, 19) "\t" path }') || {
  say "worktree の登録を確認できないので片づけない"
  exit 1
}

# send-pack は参照だけを削除し、branch.<名前>.* の設定は残る。
# 同名で作り直したときに別の行き先や専用設定を引き継ぐ枝は整理しない。
config_names=$(g config --name-only --get-regexp '^branch\.') || {
  [ "$?" -eq 1 ] || { say "ブランチの設定を確認できないので片づけない"; exit 1; }
}
ordinary_tracking() {
  local b=$1 key expected value
  while IFS= read -r key; do
    [ "${key%.*}" = "branch.$b" ] || continue
    case "${key##*.}" in
      remote) expected=origin ;;
      merge) expected="refs/heads/$b" ;;
      *) return 1 ;;
    esac
    value=$(g config --get-all "$key") && [ "$value" = "$expected" ] || return 1
  done <<<"$config_names"
  return 0
}

removed_wt=0
removed_br=0
kept=0
keep() {
  say "残す ${1}: ${2}"
  kept=$((kept + 1))
}

# 候補は標準入力ではなく fd 3 から読む。中で呼ぶもの（remove.sh → lsof・git など）が標準入力を
# 読むと残りの候補まで食べられ、1件消したところでループが終わる。
while IFS= read -r b <&3; do
  prs=$(printf '%s' "$merged" | awk -F'\t' -v b="$b" '$1 == b { print $2 "\t" $3 }')
  # マージ済みの PR が無い＝作業中か PR 前。黙って残す。
  [ -n "$prs" ] || continue

  sha=$(g rev-parse "refs/heads/$b")
  pr=$(printf '%s\n' "$prs" | awk -F'\t' -v s="$sha" '$1 == s { print $2; exit }')
  if [ -z "$pr" ]; then
    keep "$b" "マージ済みの PR の head より後にコミットがある"
    continue
  fi
  if g show-ref --verify --quiet "refs/remotes/origin/$b" && [ "$(g rev-parse "refs/remotes/origin/$b")" != "$sha" ]; then
    keep "$b" "origin の ${b} が PR の head と違う"
    continue
  fi

  if ! ordinary_tracking "$b"; then
    keep "$b" "同名の枝に引き継がれる専用のブランチ設定がある"
    continue
  fi
  wt=$(printf '%s\n' "$worktrees" | awk -F'\t' -v b="$b" '$1 == b { print $2; exit }')
  if [ -n "$wt" ]; then
    [ "$wt" != "$main" ] || continue
    if ! reason=$(wt_check_removable "$wt"); then
      keep "$b" "worktree ${wt}: ${reason}"
      continue
    fi
    if $dry_run; then
      say "消す予定: worktree ${wt}"
    else
      if ! bash "$HERE/remove.sh" "$wt" >&2; then
        keep "$b" "worktree ${wt} を消せなかった（理由は上の wt:rm）"
        continue
      fi
      removed_wt=$((removed_wt + 1))
    fi
  fi

  if $dry_run; then
    say "消す予定: ブランチ ${b}（PR ${pr}・${sha}）"
  # 自分自身の receive-pack に削除を渡す。期待する先端の照合と、別 worktree での
  # チェックアウト保護を Git に任せる。送信先はローカルのみ。
  elif g send-pack --receive-pack='git -c receive.denyCurrentBranch=refuse -c receive.denyDeleteCurrent=refuse receive-pack' \
    "--force-with-lease=refs/heads/$b:$sha" . ":refs/heads/$b" >/dev/null; then
    say "ブランチ ${b} を消した（PR ${pr}。戻すなら \`git branch ${b} ${sha}\`）"
    removed_br=$((removed_br + 1))
  else
    keep "$b" "先端または使用状況が変わったか、Git が削除を断った"
  fi
done 3<<<"$candidates"

if $dry_run; then
  say "dry-run: 何も消していない（残す ${kept} 件）"
elif [ $((removed_wt + removed_br + kept)) -gt 0 ]; then
  say "worktree ${removed_wt} 件・ブランチ ${removed_br} 件を片づけた（残す ${kept} 件）"
fi
exit 0
