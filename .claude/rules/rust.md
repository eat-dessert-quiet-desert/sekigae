---
paths:
  - "crates/**"
  - "Cargo.toml"
  - "rust-toolchain.toml"
  - "scripts/build-wasm.sh"
---

# 計算（Rust・WebAssembly の口）

- 判断は `crates/core` に置き、`crates/wasm` は型の詰め替えと呼び出しだけにする。core はブラウザ・wasm-bindgen に依存させない。
- 入力（人数・卓数・回数・共有の文字列）は core の入口で検証して `Error` を返す。`unwrap`・`expect`・添字で落ちる経路を入力から作らない（落ちうるなら `# Panics` に書く）。
- 上限は `limits.rs` の1箇所。変えたら画面は `Limits` から読むので TypeScript 側は直さない。
- 同じ種なら同じ結果になること（`SmallRng::seed_from_u64`）。時刻や `thread_rng` を使わない。
- 卓分けの性質（全員1卓・人数の差が1以内・くじ引き以上・下限以下にならない・文字列の往復）は `tests/properties.rs` の proptest で持つ。性質を足したらそこに足す。
- 計算を変えたら `pnpm compare` の前後の表を PR 本文に貼る（重複ペア数と計算時間）。
- 共有の文字列の形を変えるなら、先頭の版の数字を上げ、前の版を開けるかを決めて PR に書く。
- 整形は `cargo fmt`、警告は clippy pedantic を `-D warnings` で落とす。`#[allow]` は理由のコメントつきで最小の範囲に。
- 理由とアルゴリズムは `docs/algorithm.md`。
