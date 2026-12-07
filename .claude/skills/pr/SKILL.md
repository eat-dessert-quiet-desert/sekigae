---
name: pr
description: PR を出すときの台本。実装を終えて「PR を出して」と頼まれたら、または自分で PR を作る前に必ず使う。push → PR → CI → issue へのコメントまで。マージは人
argument-hint: <issue 番号（省略時はブランチ名から取る）>
---

**決定はこの台本が持たない。** 決定は `CLAUDE.md` の「ブランチと PR」にあり、ここはコマンドの叩き方と止まる場所だけ。着手は skill `start`。

## 1. 番号を決める

`$ARGUMENTS`、空ならブランチ名（`<種類>/<番号>-…`）から取る。取れなければ聞く。

## 2. 差分を確かめる

```bash
git fetch origin
git diff --stat origin/main...HEAD
```

関係の無い差分（別の issue の変更・スクショ・一時生成物）が混ざっていたら止まる。スクショ（画像）はコミットしない。

新しく足したトップレベルの関数（`pub fn`・`export function`）を差分から書き出し、それぞれ次を確かめて結果を PR 本文に1行書く（「新しく足した汎用の処理: なし」など）。

- 既存に同じもの・似たものが無いか（名前だけでなく、中で呼んでいる API でも grep する）
- 台帳（`docs/architecture.md`）・標準機能・既存の依存で済まないか
- 卓分けの判断を TypeScript に書いていないか（Rust に寄せる）

## 3. push する

```bash
git push -u origin HEAD
```

push のフックは品質ゲートを回さない（PR の CI が回す）。手元で全工程を確かめたいときだけ、push の前に `pnpm gate` を叩く。
最新の `main` と食い違っていれば `git rebase origin/main` してから push する。

## 4. PR を作る

```bash
gh pr create --base main --title "<日本語の要約>" --body-file <一時ファイル>
```

本文は `.github/pull_request_template.md` の節をそのまま使う。

- 「何を直したか」: 変更の概要と `Closes #<番号>`。ついでに直したものがあれば1行
- 「確かめたこと」: 回したコマンドと、押した操作
- 「確かめていないこと」: 空欄にしない（無ければ「なし」）
- 「計算を変えたとき」: `crates/` を触っていなければ節ごと消す。触っていれば `pnpm compare` の前後の表を貼る
- 「画面を変えたとき」: 画面を触っていなければ節ごと消す。触っていれば skill `verify-ui` で押してからチェックする

一時ファイルは `scratch/` に置く。

## 5. CI を待つ

```bash
gh pr checks <PR 番号> --watch
```

`quality-gate` が落ちたら、ログ（`gh run view <run id> --log-failed`）を読んで直し、push し直す。

## 6. issue にコメントする

```bash
gh issue comment <番号> --body-file <一時ファイル>
```

書くのは変更の概要・PR のリンク・ついでに直したもの。

## 7. ここで止まる

マージと公開（`pnpm release`）はしない（マージはフックと settings の deny で、公開は settings の ask で塞いである）。
「**ここで止まります。<PR の URL> のレビューと merge queue への投入（Merge when ready）をお願いします。**」と書いて終える。

マージされた worktree とブランチは、本体のクローンでの `git pull` の後と、次の `pnpm wt:new` の前に自動で片づく（`pnpm wt:prune`）。
自分で片づけるなら `pnpm dev:stop` の後に、本体のクローンへ移って `pnpm wt:rm <名前>`（worktree の中からは断られる）。プロセスや未コミットの変更が残っていて消せなければ、理由を書いて残す。
