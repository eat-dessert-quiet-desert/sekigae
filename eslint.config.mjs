// tsconfig のプロジェクトに合わせ、道具・ブラウザ・Worker・テストそれぞれの型を使う。
// 使い捨ての作業ディレクトリと生成物は .gitignore と同じものを globalIgnores に書く（eslint は .gitignore を読まない。
// 漏れは tests/quality-gate-ignores.test.ts が落とす）。
import { builtinModules } from "node:module";
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

const webTests = ["web/src/**/*.test.ts", "web/src/test-engine.ts"];
const workers = ["web/src/**/*.worker.ts"];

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
    },
  },
  {
    ignores: ["web/src/**/*.ts"],
    languageOptions: { globals: globals.node },
  },
  {
    files: webTests,
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ["web/src/**/*.ts"],
    ignores: [...workers, ...webTests],
    languageOptions: { globals: globals.browser },
  },
  {
    files: workers,
    languageOptions: { globals: globals.worker },
  },
  {
    files: ["web/src/**/*.ts"],
    ignores: webTests,
    rules: {
      "no-restricted-globals": [
        "error",
        "process",
        "Buffer",
        "require",
        "__dirname",
        "__filename",
        "module",
        "exports",
      ],
      "no-restricted-imports": ["error", { paths: builtinModules, patterns: ["node:*"] }],
    },
  },
  {
    // tsconfig の対象外（設定ファイルの .mjs）は型情報なしで見る。
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
