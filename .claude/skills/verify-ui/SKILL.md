---
name: verify-ui
description: 画面を変えたあと、スマホの幅のブラウザで押して確かめる台本。「画面を確かめて」「見た目を見て」と頼まれたとき、PR の前に画面を触ったとき
---

**決定はこの台本が持たない。** 見せ方の決定は `CLAUDE.md` の「画面の作り方」、確かめる項目は `.github/pull_request_template.md` の「画面を変えたとき」にある。ここは押し方と片づけ方だけ。

## 1. dev サーバーを立てる

worktree の中で `pnpm dev` を裏で立て（Claude Code は `run_in_background`）、出た URL（`http://localhost:<ポート>/`）を使う。ポートは決め打ちしない。

## 2. ブラウザで押す

Playwright MCP（headless）を使う。窓を開く設定に変えない。

1. 画面の大きさを 390×844 にし、`innerWidth` で確かめてから見る（開き直すと戻る）。
2. PR テンプレートの「画面を変えたとき」の項目を、上から順に**実際に押して**確かめる。押さずに「確かめた」と書かない。
3. 崩れは数値で見る: `browser_evaluate` で `document.documentElement.scrollWidth <= innerWidth`（横にはみ出さない）、`getBoundingClientRect()`（被り・押せる大きさ 44px）。要素は `browser_find` で探す。
4. 見た目を人に見せるときだけ撮る。置き場は `scratch/screens/`（gitignore 済み）で、**画像はコミットしない**。撮った画像やページ全体のスナップショット（`.playwright-mcp/`）を会話に読み込まない。

## 3. 片づける

確かめ終わったら、成否に関わらず次をする。残すと、同じ作業場所の後のセッションがブラウザもポートも使えなくなる。

1. ブラウザを閉じる（`browser_close`）。
2. `pnpm dev:stop` で、自分の作業場所の dev サーバーだけを止める。`pkill` は使わない。

## 4. 報告する

押した操作と、数値で見た結果（`scrollWidth` など）を1行ずつ書く。押せなかった経路は「確かめていないこと」に理由と一緒に書く。
