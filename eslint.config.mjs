// リポジトリの道具と画面の eslint。型情報つき（projectService）で、それぞれ近い tsconfig（根か web/）の対象を見る。
// 使い捨ての作業ディレクトリと生成物は .gitignore と同じものを globalIgnores に書く（eslint は .gitignore を読まない。
// 漏れは tests/quality-gate-ignores.test.ts が落とす）。
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "dist/**",
    "target/**",
    "web/src/wasm/**",
    ".wrangler/**",
    ".claude/worktrees/**",
    ".playwright-mcp/**",
    "scratch/**",
    "personal-memos/**",
    "test-results/**",
    "playwright-report/**",
    ".idea/**",
    ".vscode/**",
  ]),
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.node },
    },
  },
  {
    // 画面はブラウザで動く。node の大域を使わせない。
    files: ["web/**/*.ts"],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // tsconfig の対象外（設定ファイルの .mjs）は型情報なしで見る。
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
