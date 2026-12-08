#!/usr/bin/env bash
#
# 画面を組んで Cloudflare Workers へ公開する。`pnpm release`。公開は人が流す（エージェントからは確認つき）。
#
# 公開先のアカウント ID（CLOUDFLARE_ACCOUNT_ID）を必ず明示する。無ければビルドもせずに止まる。
# 明示しないと、wrangler はログインしているアカウントへ確認なしで公開する（別のアカウントへ公開してしまったことがある）。
# 明示すれば、wrangler はその ID を API の宛先に入れて公開し、使えなければ止まる（ほかのアカウントへは出さない）。
# 認証は、CLOUDFLARE_API_TOKEN があればそれ、無ければ wrangler のログイン（このフォルダに紐づけたプロファイルを含む）。
#
# 値はシェルの環境変数か、頂点の .env・.env.local に置く（雛形は .env.example）。wrangler 自身も同じ順で読み、
# 同じ名前ならシェルの環境変数が勝ち、.env.local が .env に勝つ。ここでは Node で同じ順に読み、形式を確かめた値を公開時に渡す。
# 値はリポジトリに書かず、ここでも出力しない。置き方と根拠は docs/architecture.md「公開先のアカウントを明示する」。
set -euo pipefail
cd "$(dirname "$0")/.."

env_files=()
for f in .env .env.local; do
  [ -f "$f" ] && env_files+=("--env-file=$f")
done

# 空の配列を "${a[@]}" で展開すると、macOS の bash 3.2 は set -u で止まるので `+` で包む。
if ! release_account=$(node ${env_files[@]+"${env_files[@]}"} -e '
  const id = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
  if (id.length !== 32 || /[^0-9a-f]/i.test(id)) process.exit(1);
  process.stdout.write(id);
'); then
  echo "release: CLOUDFLARE_ACCOUNT_ID に32桁の16進数を指定してください。" >&2
  echo "release: シェルの環境変数か .env（雛形は .env.example）に置いてから流す（docs/architecture.md「公開先のアカウントを明示する」）。" >&2
  exit 1
fi

pnpm run build
CLOUDFLARE_ACCOUNT_ID="$release_account" wrangler deploy
