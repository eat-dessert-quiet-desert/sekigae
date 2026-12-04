#!/usr/bin/env bash
#
# Rust の計算（crates/wasm）を WebAssembly に組み、画面から読む JavaScript の口を web/src/wasm/ に出す。`pnpm build:wasm`。
#
# 出力は生成物なのでコミットしない（.gitignore）。画面の型検査・テスト・ビルドの前にこれを流す（品質ゲートも同じ順）。
#
# wasm-bindgen の CLI は、Cargo.lock の wasm-bindgen と同じ版でないと出力を読めない。違えば入れ方を出して止まる
# （黙って入れ直さない。マシン全体の ~/.cargo/bin を書き換えるため）。
# ビルドの出力先は target/wasm に分ける。Rust のテスト（target/）と並列に走らせても、ロックを取り合わない。
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=web/src/wasm
TARGET_DIR=target/wasm

want=$(bash scripts/lib/wasm-bindgen-version.sh)
have=$(wasm-bindgen --version 2>/dev/null | awk '{ print $2 }' || true)
if [ -z "$want" ]; then
  echo "build:wasm: Cargo.lock に wasm-bindgen が無い" >&2
  exit 1
fi
if [ "$have" != "$want" ]; then
  echo "build:wasm: wasm-bindgen の CLI が ${have:-無い}（必要なのは ${want}）。次で入れる:" >&2
  echo "  cargo install wasm-bindgen-cli --version ${want} --locked" >&2
  exit 1
fi

cargo build --locked --release -p sekigae-wasm --target wasm32-unknown-unknown --target-dir "$TARGET_DIR" >&2
wasm-bindgen --target web --out-dir "$OUT" --out-name sekigae \
  "$TARGET_DIR/wasm32-unknown-unknown/release/sekigae_wasm.wasm"
echo "build:wasm: ${OUT}/sekigae_bg.wasm（$(wc -c <"$OUT/sekigae_bg.wasm" | tr -d ' ') バイト）" >&2
