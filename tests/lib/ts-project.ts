/**
 * tsconfig.json をテストから読むための部品。
 *
 * 対象ファイルは tsc 自身の解決（include / exclude）に聞く。設定ファイルの文字列を自分で解釈しない
 * （解釈が tsc と食い違ったときに気付けない）。テスト専用。
 */
import ts from "typescript";
import { readSource, REPO_ROOT } from "./sources.ts";

/** tsconfig.json（コメント付き）を JSON として読む。 */
export function readTsconfigJson(): unknown {
  const parsed = ts.parseConfigFileTextToJson("tsconfig.json", readSource("tsconfig.json"));
  if (parsed.error) throw new Error("tsconfig.json を読めない");
  const config: unknown = parsed.config;
  return config;
}

/** tsconfig.json を解決した結果（対象ファイル・コンパイラオプション）。 */
export function parseTsconfig(): ts.ParsedCommandLine {
  return ts.parseJsonConfigFileContent(readTsconfigJson(), ts.sys, REPO_ROOT);
}
