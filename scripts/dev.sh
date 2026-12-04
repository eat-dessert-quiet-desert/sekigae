#!/usr/bin/env bash
#
# 手元で画面を立てる。`pnpm dev`。止めるのは Ctrl-C か、別の端末から `pnpm dev:stop`。
#
# 先に Rust の計算を WebAssembly に組む（scripts/build-wasm.sh）。Rust を直したら `pnpm build:wasm` を流し直すと、
# Vite が組み直した wasm を読み込み直す。
# 待受ポートは割り当てない。Vite が 5173 から空いているポートを選び、URL を出す（worktree を並べても重ならない）。
set -euo pipefail
cd "$(dirname "$0")/.."

bash scripts/build-wasm.sh
exec pnpm exec vite
