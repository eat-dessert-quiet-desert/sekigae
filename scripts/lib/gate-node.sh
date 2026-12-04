#!/usr/bin/env bash
#
# 品質ゲートの最初に、動いている Node のメジャー版が .nvmrc と同じかを見る。呼ぶ側で source する。
#
# 違うメジャーで全工程を通しても「手元では通るが CI（.nvmrc の版）で落ちる」変更を素通りさせる。
# .nvmrc と package.json の engines は宣言で、バージョンマネージャが無ければ何も起きない。実際に止めるのはここ。
# 重い工程を起こす前に落とす。
check_node_major() {
  local want have
  want=$(tr -d ' \t\r' <"$1" | grep -v '^$' | head -1 | sed 's/^v//' | cut -d. -f1)
  have=$(node -v 2>/dev/null | sed 's/^v//' | cut -d. -f1)
  if [ -z "$want" ] || [ "$want" != "$have" ]; then
    echo "Node のメジャー版が違う（必要: ${want:-?}.x / 実行中: $(node -v 2>/dev/null || echo なし)）。pnpm install で node_modules/.bin/node を入れ直す。" >&2
    return 1
  fi
}
