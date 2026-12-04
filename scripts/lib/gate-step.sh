#!/usr/bin/env bash
#
# 品質ゲート（scripts/gate.sh）のレーンが1工程ずつ回す部品。呼ぶ側で source する。
#
#   LOGDIR=$(mktemp -d …)   # 工程ごとのログ（<名前>.log）と終了コード（<名前>.rc）の置き場
#   step <名前> <コマンド…>  # 1工程を回して ✔／✘ を1行出す。戻り値は工程の終了コード
#
# ## step の変数は必ず local にする
#
# レーンは `rc=0; step a … || rc=1; step b … || rc=1; exit $rc` の形で失敗を集める。step の中で同じ名前の
# 変数を local なしで書き換えると（bash の関数の変数は既定でグローバル）、次の工程で前の失敗が消え、
# 最後の工程が通ったレーンが「通過」で終わる。呼ぶ側の変数名を知らなくても壊れないよう、中は全部 local にし、
# 名前も被りにくいもの（step_rc）にする。tests/gate.shell.test.ts が固定する。
step() {
  local name=$1 start sec step_rc=0
  shift
  start=$(date +%s)
  "$@" >"$LOGDIR/$name.log" 2>&1 || step_rc=$?
  sec=$(($(date +%s) - start))
  echo "$step_rc" >"$LOGDIR/$name.rc"
  if [ "$step_rc" -eq 0 ]; then
    printf '  ✔ %-14s %3ds\n' "$name" "$sec"
  else
    printf '  ✘ %-14s %3ds  (終了コード %s)\n' "$name" "$sec" "$step_rc"
  fi
  return "$step_rc"
}
