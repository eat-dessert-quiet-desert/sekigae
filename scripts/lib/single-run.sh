#!/usr/bin/env bash
#
# 同じ名前の処理を**マシン全体で同時に1本だけ**通す（worktree をまたぐ排他）。簡略版。
#
#   . "$(dirname "$0")/../lib/single-run.sh"
#   single_run_lock "<名前>" [最大待ち秒数] [置き場] >&2 || exit 1
#
# なぜ要るか: 重い処理（品質ゲート・テスト・ビルド）は1つの作業場所がマシンを専有する前提で並列化してあるので、
# worktree が増えて同時に走ると CPU 要求が実コアの数倍になる。**順番待ちにした方が合計スループットは上がる。**
# 重い工程どうしは**同じ名前**で並ばせる（名前が割れると互いを知らないまま両方走る）。
#
# なぜ mkdir か: macOS に flock(1) が無い。mkdir は POSIX でアトミック（既にあれば失敗する）。
# 置き去り: 持ち主の PID が生きているかで判定して片づける。待機が上限に達したら取得を見送る。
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
  rm -f "$SINGLE_RUN_LOCK/owner" && rmdir "$SINGLE_RUN_LOCK"
  SINGLE_RUN_LOCK=""
}

single_run_lock() {
  local name=$1 max_wait=${2:-5} dir=${3:-${TMPDIR:-/tmp}} lock owner pid started path reason
  lock="$dir/${name}.lock"
  SINGLE_RUN_WAITED=0
  case " $SINGLE_RUN_HELD " in *" $name "*) return 0 ;; esac

  while ! mkdir "$lock" 2>/dev/null; do
    if [ ! -d "$lock" ]; then
      printf '  %d秒待機: ロックを作成できない: %s\n' "$SINGLE_RUN_WAITED" "$lock"
      return 1
    fi
    reason="持ち主の記録を確認できない"
    owner=""
    if [ ! -L "$lock" ] && [ -f "$lock/owner" ] && [ ! -L "$lock/owner" ]; then
      owner=$(cat "$lock/owner" 2>/dev/null || true)
    fi
    read -r pid started path <<<"$owner"
    if [[ $pid =~ ^[1-9][0-9]*$ && $started =~ ^[1-9][0-9]*$ && -n $path ]]; then
      reason="先行の処理（PID ${pid}）が使用中"
      if ! kill -0 "$pid" 2>/dev/null && [ -O "$lock" ] && mkdir "$lock.reap" 2>/dev/null; then
        # 片づける側も1本ずつ。先に別の待機者が片づけて新しい持ち主に替わっていれば触れない。
        local ps_status=0
        ps -p "$pid" >/dev/null 2>&1 || ps_status=$?
        if [ "$ps_status" -eq 1 ] && [ "$(cat "$lock/owner" 2>/dev/null)" = "$owner" ]; then
          rm -f "$lock/owner" && rmdir "$lock" && printf '  置き去りのロックを片づけた（PID %s）\n' "$pid"
        fi
        rmdir "$lock.reap"
        [ -d "$lock" ] || continue
      fi
    fi
    if [ "$SINGLE_RUN_WAITED" -ge "$max_wait" ]; then
      printf '  %d秒待機: ロックを取得できない（%s）: %s\n' "$SINGLE_RUN_WAITED" "$reason" "$lock"
      return 1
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
