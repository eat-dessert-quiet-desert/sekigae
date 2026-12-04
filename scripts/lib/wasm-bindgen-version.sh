#!/usr/bin/env bash
#
# Cargo.lock に入っている wasm-bindgen の版を1行で出す。wasm-bindgen の CLI はこの版と同じでないと出力を読めない。
# 読むのは scripts/build-wasm.sh（手元の CLI の版の検査）と CI（同じ版の CLI を入れる）。
set -euo pipefail
cd "$(dirname "$0")/../.."
awk '/^name = "wasm-bindgen"$/ { getline; gsub(/[^0-9.]/, ""); print; exit }' Cargo.lock
