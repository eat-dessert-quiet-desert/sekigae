#!/usr/bin/env bash
#
# 同じ名前の処理を**マシン全体で同時に1本だけ**通す（worktree をまたぐ排他）。簡略版。
#
#   . "$(dirname "$0")/../lib/single-run.sh"
#   single_run_lock "<名前>" >&2   # 取れるまで待って返る。抜けるとき自動で外れる
#
# なぜ要るか: 重い処理（push 前の品質ゲート・テスト・ビルド）は1つの作業場所がマシンを専有する前提で並列化してあるので、
# worktree が増えて同時に走ると CPU 要求が実コアの数倍になる。**順番待ちにした方が合計スループットは上がる。**
# 重い工程どうしは**同じ名前**で並ばせる（名前が割れると互いを知らないまま両方走る）。
#
# なぜ mkdir か: macOS に flock(1) が無い。mkdir は POSIX でアトミック（既にあれば失敗する）。
# 置き去り: 持ち主の PID が生きているかで判定して片づける（時間で切ると、正当に長く掛かっている先行を追い越す）。
# 入れ子: 取得済みの名前を SINGLE_RUN_HELD で子へ伝え、同じ名前の2回目は素通りさせる（自分を待って固まらない）。
#
# 元の実装は、待っている側に「先行の CPU 時間が伸びているか」も出していた（並んでいるのか詰まっているのかを
# 見分けるため）。必要になったら足す。
#
# 止められたとき（INT / TERM）: ハンドラでロックを外すだけにしてはならない。bash の trap はハンドラを走らせても
# 抜けないので、「ロックだけ外れて本体と子は走り続ける」になり、次の作業場所と2本同時に走る。ここでは抜けて
# EXIT でロックを外す。**呼ぶ側が子を並列で起こすなら**、`set -m` でプロセスグループごと起こし、INT / TERM で
# まだ走っているジョブ（`jobs -pr`）のグループを止めてから抜けること（止めずに抜けると子が孤児のまま走り続ける）。
# bash は**前面のコマンドが終わるまで trap を後回しにする**ので、重い子は `&` で起こして `wait` で待つ（`wait` は割り込める）。

SINGLE_RUN_LOCK=""
SINGLE_RUN_NAME=""
SINGLE_RUN_WAITED=0
export SINGLE_RUN_HELD="${SINGLE_RUN_HELD:-}"

single_run_release() {
  [ -n "$SINGLE_RUN_LOCK" ] || return 0
  rm -rf "$SINGLE_RUN_LOCK"
  SINGLE_RUN_LOCK=""
}

single_run_lock() {
  local name=$1 lock owner pid started path
  lock="${TMPDIR:-/tmp}/${name}.lock"
  SINGLE_RUN_WAITED=0
  case " $SINGLE_RUN_HELD " in *" $name "*) return 0 ;; esac

  while ! mkdir "$lock" 2>/dev/null; do
    owner=$(cat "$lock/owner" 2>/dev/null || true)
    if [ -z "$owner" ]; then
      # 作られた直後で owner がまだ書かれていない。少し待つ。
      sleep 1
      SINGLE_RUN_WAITED=$((SINGLE_RUN_WAITED + 1))
      continue
    fi
    read -r pid started path <<<"$owner"
    if ! kill -0 "$pid" 2>/dev/null; then
      printf '  先行（PID %s）はもういない。置き去りのロックを片づける: %s\n' "$pid" "$lock"
      rm -rf "$lock"
      continue
    fi
    if [ $((SINGLE_RUN_WAITED % 30)) -eq 0 ]; then
      printf '  順番待ち %d秒 … 先行: %s（PID %s・%d秒経過）\n' \
        "$SINGLE_RUN_WAITED" "$path" "$pid" "$(($(date +%s) - ${started:-0}))"
    fi
    sleep 1
    SINGLE_RUN_WAITED=$((SINGLE_RUN_WAITED + 1))
  done

  SINGLE_RUN_LOCK="$lock"
  SINGLE_RUN_NAME="$name"
  SINGLE_RUN_HELD="$SINGLE_RUN_HELD $name"
  export SINGLE_RUN_HELD
  trap single_run_release EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  printf '%s %s %s\n' "$$" "$(date +%s)" "$PWD" >"$lock/owner"
}
