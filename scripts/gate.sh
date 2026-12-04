#!/usr/bin/env bash
# 品質ゲート。push の前（.husky/pre-push）・手で叩くとき（pnpm gate）・CI（.github/workflows/ci.yml）が同じこれを回す。
# 入口を1本にしているのは、CI と手元で工程がずれないようにするため。工程を足すときはここに足す。
#
# ## レーン（並列）
#
#   A 計算（crates/）: rust:fmt → rust:clippy → rust:test（target/ を使う）
#   B 画面（web/）   : web:wasm → web:typecheck → lint → web:test → web:build
#                      最初に計算を WebAssembly に組む（target/wasm を使うので A とロックを取り合わない）。
#                      画面の型・lint・テスト・ビルドはその出力（web/src/wasm/）を読むので、この順で回す
#   C 道具           : typecheck → test → test:shell（フック・worktree・ゲートのスクリプトと走査テスト）
#   D                : lockfile → format:check（誰とも競合しない）
#
# ## 落ちたときの出し方
#
# 各工程の出力は一旦ログへ溜め、落ちた工程の分だけまとめて出す（並列だと混ざって読めない）。
# レーンの中でも先に落ちた工程で打ち切らない。1回で全部の失敗を見せる方が、やり直しの回数が減る。
#
# ## 手元では絞る（GATE_JOBS）
#
# 手元では、同時に走らせるレーンの数と、各道具が使うスレッドの数を GATE_JOBS（既定 2）に絞り、優先度も下げる（nice）。
# 全部を並列で回すと数十秒 CPU を使い切り、ファンが回って手元の作業が重くなるため。代わりに時間は延びる。
# 絞らずに回すなら `GATE_JOBS=0 pnpm gate`。CI（CI=true）は絞らない。実測は docs/testing.md「重さ」。
#
# ## 手元と CI の違い
#
# 手元だけ lint と format:check に --cache を付ける。eslint のキャッシュはそのファイル自身の変更でしか
# 無効にならず、依存先の型が変わったときに型情報つきのルールの検知が漏れうるので、CI（CI=true）は全ファイルを見る。
set -uo pipefail
cd "$(dirname "$0")/.."

# git のフックとして呼ばれると、git が GIT_DIR などを env に入れる（worktree では必ず入る）。残したまま
# テストを回すと、テストが一時ディレクトリで叩く git がこのリポジトリに当たる。
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

# devEngines.runtime で入れた Node（.nvmrc と同じメジャー）を先に使う。husky からは素のシェルの PATH で呼ばれるため。
export PATH="$PWD/node_modules/.bin:$PATH"
. scripts/lib/gate-node.sh
check_node_major .nvmrc || exit 1

GATE_PID=$$

if [ -n "${CI:-}" ]; then
  GATE_JOBS=0
else
  GATE_JOBS=${GATE_JOBS:-2}
fi
case "$GATE_JOBS" in
  '' | *[!0-9]*)
    echo "GATE_JOBS は 0 以上の整数（0 で絞らない）: ${GATE_JOBS}" >&2
    exit 1
    ;;
esac
MAX_LANES=4
if [ "$GATE_JOBS" -gt 0 ]; then
  [ "$GATE_JOBS" -lt "$MAX_LANES" ] && MAX_LANES=$GATE_JOBS
  # cargo（rustc の並列）・Rust のテストのスレッド・vitest のワーカー（vitest.config.ts が読む）・Vite のビルドのスレッド。
  export GATE_JOBS CARGO_BUILD_JOBS=$GATE_JOBS RUST_TEST_THREADS=$GATE_JOBS RAYON_NUM_THREADS=$GATE_JOBS
  renice -n 10 -p $$ >/dev/null 2>&1 || true
fi
CACHE=()
[ -n "${CI:-}" ] || CACHE=(--cache)

# 止められたら（Ctrl-C・kill・端末を閉じた）、まだ走っているレーンのプロセスグループを止めてから抜ける。
# bash の trap は抜けないので、何もしないと親だけ終わってレーンが走り続ける。
stop_lanes() {
  trap - INT TERM HUP
  echo
  echo "品質ゲートを止めた。レーンを止めてから抜ける"
  local running pid
  running=$(jobs -pr)
  for pid in $running; do
    kill -TERM -- "-$pid" 2>/dev/null
  done
  wait 2>/dev/null
  exit "$1"
}
trap 'stop_lanes 130' INT
trap 'stop_lanes 143' TERM
trap 'stop_lanes 129' HUP

# 親が trap を経ずに死んだとき（kill -9）に、自分のレーンのグループを止める見張り。
guard_lane() {
  (
    while kill -0 "$GATE_PID" 2>/dev/null; do sleep 2; done
    kill -TERM 0 2>/dev/null
  ) &
}

LOGDIR=$(mktemp -d "${TMPDIR:-/tmp}/sekigae-gate.XXXXXX")
STARTED=$(date +%s)
. scripts/lib/gate-step.sh

if [ "$GATE_JOBS" -gt 0 ]; then
  echo "品質ゲート（4レーン。同時に ${MAX_LANES} つまで・各道具 ${GATE_JOBS} 本。絞らないなら GATE_JOBS=0）"
else
  echo "品質ゲート（4レーン並列）"
fi

# レーンの中身。工程は直列で、落ちても次の工程へ進む（1回で全部の失敗を見せる）。
lane_rust() {
  local rc=0
  step rust:fmt cargo fmt --all --check || rc=1
  step rust:clippy cargo clippy --workspace --all-targets --locked -- -D warnings || rc=1
  step rust:test cargo test --workspace --locked || rc=1
  return $rc
}

lane_web() {
  local rc=0
  # 組めなければ、後ろの工程は古い（か無い）出力を読んで紛らわしく落ちるので、ここで打ち切る。
  if step web:wasm bash scripts/build-wasm.sh; then
    step web:typecheck pnpm run typecheck:web || rc=1
    step lint pnpm run lint ${CACHE[@]+"${CACHE[@]}"} || rc=1
    step web:test pnpm run test:web || rc=1
    step web:build pnpm exec vite build || rc=1
  else
    rc=1
  fi
  return $rc
}

lane_tools() {
  local rc=0
  step typecheck pnpm run typecheck || rc=1
  step test pnpm run test || rc=1
  step test:shell pnpm run test:shell || rc=1
  return $rc
}

lane_format() {
  local rc=0
  # package.json と pnpm-lock.yaml が食い違っていないか（node_modules には触らない）。
  step lockfile pnpm install --lockfile-only --frozen-lockfile --ignore-scripts || rc=1
  step format:check pnpm run format:check ${CACHE[@]+"${CACHE[@]}"} || rc=1
  return $rc
}

# 空きができるまで待つ（同時に走るレーンを MAX_LANES までにする）。bash 3.2 に wait -n が無いので数えて待つ。
wait_slot() {
  while [ "$(jobs -pr | wc -l | tr -d ' ')" -ge "$MAX_LANES" ]; do sleep 0.3; done
}

# 各レーンを自分のプロセスグループで起こす（set -m）。止めるときに pnpm → node → vitest のワーカーや
# cargo → rustc までまとめて止めるため。
# set -m の下では背景のジョブの標準入力が端末のままなので、</dev/null で起こす（端末を読むと止まる）。
# レーンの成否はファイルに残す（終わったジョブの終了コードを wait で後から取れるかは bash の版で違う）。
start_lane() {
  wait_slot
  (
    guard_lane
    "lane_$1"
    echo $? >"$LOGDIR/lane-$1.status"
  ) </dev/null &
}

# 長いレーン（道具の test:shell・画面）から起こす。絞ったときに、長いものが最後に1つだけ残るのを避ける。
set -m
start_lane tools
start_lane web
start_lane rust
start_lane format
set +m
wait

failed=0
for lane in rust web tools format; do
  [ "$(cat "$LOGDIR/lane-$lane.status" 2>/dev/null)" = "0" ] || failed=1
done

total=$(($(date +%s) - STARTED))

if [ "$failed" -eq 0 ]; then
  rm -rf "$LOGDIR"
  printf '品質ゲートを通過（%d秒）\n' "$total"
  exit 0
fi

echo
printf '品質ゲートで落ちた工程がある（%d秒）。ログ: %s\n' "$total" "$LOGDIR"
for rcfile in "$LOGDIR"/*.rc; do
  [ -f "$rcfile" ] || continue
  [ "$(cat "$rcfile")" = "0" ] && continue
  name=$(basename "$rcfile" .rc)
  echo
  echo "──── $name ────"
  cat "$LOGDIR/$name.log"
done
exit 1
