#!/usr/bin/env bash
#
# 画面を組んで Cloudflare Workers へ公開する。`pnpm release`。公開は人が流す（エージェントからは確認つき）。
#
# 公開先のアカウントは、手元の環境変数で必ず明示する。無ければビルドもせずに止まる。
#   CLOUDFLARE_ACCOUNT_ID … 公開先のアカウント ID
#   CLOUDFLARE_API_TOKEN  … そのアカウントで Workers を編集できる API トークン
# 明示しないと、wrangler はログインしているアカウントへ確認なしで公開する（別のアカウントへ公開してしまったことがある）。
# どちらの値もリポジトリに書かず、ここでも出力しない。置き方は docs/architecture.md「配る」。
set -euo pipefail
cd "$(dirname "$0")/.."

missing=""
[ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || missing="$missing CLOUDFLARE_ACCOUNT_ID"
[ -n "${CLOUDFLARE_API_TOKEN:-}" ] || missing="$missing CLOUDFLARE_API_TOKEN"
if [ -n "$missing" ]; then
  echo "release: 公開先のアカウントが明示されていない（無いもの:${missing}）。" >&2
  echo "release: CLOUDFLARE_ACCOUNT_ID と CLOUDFLARE_API_TOKEN を手元の環境変数に置いてから流す（docs/architecture.md「配る」）。" >&2
  exit 1
fi

pnpm run build
wrangler deploy
