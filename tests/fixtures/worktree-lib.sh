#!/usr/bin/env bash
# テストはリポジトリの頂点を cwd にして呼ぶ。
. scripts/worktree/lib.sh || exit 1
case "$1" in
  wt_parse_name) wt_parse_name "$2" ;;
  wt_home) wt_home "$2" ;;
  wt_find) wt_find "$2" "$3" ;;
  wt_owns) wt_owns "$2" "$3" ;;
  read-name)
    IFS='|' read -r kind number slug dir <<<"$(wt_parse_name "$2")"
    printf '%s/%s-%s %s\n' "$kind" "$number" "$slug" "$dir"
    ;;
  *) exit 2 ;;
esac
