---
paths:
  - "scripts/worktree/**"
  - "scripts/dev.sh"
  - "scripts/dev-stop.sh"
  - ".husky/post-merge"
  - "tests/worktree.shell.test.ts"
---

# worktree と dev サーバーのスクリプト

- 名前から決まるもの（置き場・ブランチ）と「自分の dev サーバー」の判定は `scripts/worktree/lib.sh` の1箇所で決め、作る側と消す側が同じ関数を呼ぶ。
- `create.sh` の stdout は worktree の絶対パスだけ。経過はすべて stderr へ。途中で止まっても同じ名前でもう一度呼べば揃う（冪等）。
- 消す側は臆病に: `--force` を使わない・中でプロセスが動いていれば消さない。残したら理由を出す。
- 止めるのは「listen している vite・wrangler で、cwd が自分の作業場所のもの」だけ。同じフォルダのエディタやエージェントのセッションも listen しているので、cwd だけで判定しない。
- 判定は呼んだ場所のリポジトリで行う（スクリプトの置き場ではなく）。
- macOS の `/bin/bash`（3.2）で動くこと（`wait -n`・連想配列・空配列の展開を使わない）。
- テストは一時ディレクトリのフィクスチャで回し、このリポジトリ自身に当てない。`gh` は偽物を差し込む。
- 理由は `docs/worktree.md`。
