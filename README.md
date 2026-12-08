# sekigae

交流会の「次の卓分け」を作る。人数・卓数・回数を入れると、毎回全員が1つの卓に座り、卓の人数の差が1人以内のまま、
同じ人との同卓（重複ペア）ができるだけ少ない卓分けを作る。できた卓分けはリンクで配れる。

- 名前は扱わず、参加者は番号だけ
- 計算は端末のブラウザの中（Rust を WebAssembly にしたもの）で行い、卓分けは運営者のサーバーに送信・保存しない。共有リンクには全員の卓分けが含まれ、受け取った人が開ける
- 共有リンクは卓分けを URL のフラグメント（`#` の後ろ）に載せ、開いた端末で検証してから表にする

## くじ引きとの比較

同じ種のくじ引きを出発点に、2回以上同卓する組を減らす。表は種を5つ変えた平均で、時間はネイティブで測った。

| 人数 | 卓数 | 回数 | くじ引き | 探した卓分け | 探した時間 |
| ---: | ---: | ---: | -------: | -----------: | ---------: |
|   12 |    3 |    3 |  11.4 組 |       3.0 組 |  1 ms 未満 |
|   20 |    4 |    5 |  55.4 組 |      22.4 組 |      13 ms |
|   40 |    8 |    6 |  92.2 組 |       0.8 組 |      27 ms |
|   60 |   10 |   10 | 371.8 組 |      93.8 組 |      76 ms |

全体の表と探し方は [docs/algorithm.md](docs/algorithm.md)。手元で `pnpm compare` を流すと同じ表が出る。

## 手元で動かす

要るもの: [rustup](https://rustup.rs/)・Node 24 と pnpm（`corepack enable` で入る）。Rust と Node の版はリポジトリが決める。

```bash
pnpm install
cargo install wasm-bindgen-cli --version "$(bash scripts/lib/wasm-bindgen-version.sh)" --locked
pnpm dev        # 出た URL をスマホの幅で開く
pnpm gate       # CI と同じ品質ゲート（手元では任意）
```

構成と選んだ理由は [docs/architecture.md](docs/architecture.md)、そのほかの文書は [docs/README.md](docs/README.md) の索引から。
