---
paths:
  - ".github/**"
---

# GitHub Actions・Dependabot・PR テンプレート

- 必須チェックは `quality-gate` の1本。工程を足すときはジョブを増やさず、`pnpm gate` の中に足す。
- `on:` に `push:` を足さない（strict を必須にしている代わり）。draft の PR でも回す（`if: … draft == false` を足さない。skipped は成功として扱われる）。
- 式（`${{ … }}`）を `run:` に直に埋め込まず、`env:` で渡す。式の中の文字列はシングルクォートだけ。
- Node・pnpm・Rust・wasm-bindgen の版を書かない。真実源（`packageManager`・`devEngines.runtime`・`rust-toolchain.toml`・`Cargo.lock`）から入れる。`actions/setup-node` や Rust を入れる外部の action を使わない。
- `pull_request_target` を使わない（外から来た PR のコードを、書き込み権限つきで動かさない）。
- actions は commit SHA で固定し、行末のコメントに版を書く。
- 全ジョブに `timeout-minutes` を付ける。`permissions` は要る分だけ書く。
- GitHub 側の設定を変えたら、`docs/github-settings.md` の表も同じ PR で直す。
