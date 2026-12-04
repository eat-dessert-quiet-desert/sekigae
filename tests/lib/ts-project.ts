/**
 * tsconfig.json をテストから読むための部品（AST・import を見る走査用）。
 *
 * 対象ファイルは tsc 自身の解決（include / exclude）に聞く。設定ファイルの文字列を自分で解釈しない
 * （解釈が tsc と食い違ったときに気付けない）。テスト専用。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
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

/** リポジトリ自身のソースか（依存・型定義を除く）。 */
export function isRepoSource(file: string): boolean {
  return !file.includes("node_modules") && !file.endsWith(".d.ts");
}

/** 型検査の対象のうち、リポジトリ自身のソース（絶対パス）。 */
export function repoSourceFiles(parsed: ts.ParsedCommandLine = parseTsconfig()): string[] {
  return parsed.fileNames.filter(isRepoSource);
}

/** 頂点からの相対パス。 */
export function relFromRepo(file: string): string {
  return path.relative(REPO_ROOT, file);
}

/** 1ファイルの import（行き先はリポジトリの中のファイルの絶対パス、`pos` は書いてある位置）。 */
export interface FileImports {
  readonly file: string;
  readonly text: string;
  readonly imports: readonly { readonly to: string; readonly pos: number }[];
}

/**
 * 型検査の対象のソースごとに、リポジトリの中へ向かう import を返す（依存パッケージへのものは落とす）。
 * import・export … from・require・動的 import をまとめて拾う（型だけの import も含む）。
 */
export function repoImports(parsed: ts.ParsedCommandLine = parseTsconfig()): FileImports[] {
  const resolve = createModuleResolver(parsed);
  return repoSourceFiles(parsed).map((file) => {
    const text = readFileSync(file, "utf8");
    const imports = ts.preProcessFile(text, true, true).importedFiles.flatMap((i) => {
      const to = resolve(i.fileName, file);
      return to === null ? [] : [{ to, pos: i.pos }];
    });
    return { file: path.resolve(file), text, imports };
  });
}

/**
 * `import "…"` の行き先をリポジトリの中のファイル（絶対パス）へ解決する関数。依存パッケージへ向かうものは `null`。
 * tsc の解決器を使うので `@/` も tsconfig の paths どおりに解決される。走査1回につき1つ作って使い回す。
 */
export function createModuleResolver(
  parsed: ts.ParsedCommandLine = parseTsconfig(),
): (specifier: string, from: string) => string | null {
  const options = parsed.options;
  const host = ts.createCompilerHost(options);
  const cache = ts.createModuleResolutionCache(REPO_ROOT, (f) => f, options);
  return (specifier, from) => {
    const resolved = ts.resolveModuleName(specifier, from, options, host, cache).resolvedModule;
    if (!resolved || resolved.isExternalLibraryImport) return null;
    const target = path.resolve(resolved.resolvedFileName);
    return isRepoSource(target) ? target : null;
  };
}
