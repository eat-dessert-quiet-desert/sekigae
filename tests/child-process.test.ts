/**
 * テストが起こす子プロセスの env と打ち切りを tests/lib/child-env.ts の1箇所に寄せていることを固定する。
 *
 * - env は `childEnv()` を通す（エージェントのセッションや git のフックの env を子へ漏らさない）
 * - 同期で起こすなら `timeout` を付ける（`execFileSync` / `spawnSync` の間は vitest の testTimeout が効かない）
 */
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { lineOf, sourceTexts } from "./lib/sources.ts";

const SYNC = new Set(["execFileSync", "spawnSync", "execSync"]);
const ASYNC = new Set(["execFile", "spawn", "exec"]);

/** 子プロセスを起こす呼び出しのうち、決めごとを守っていないものを `相対パス:行（理由）` で返す。 */
export function childProcessOffenders(files: readonly { rel: string; text: string }[]): string[] {
  const offenders: string[] = [];
  for (const { rel, text } of files) {
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true);
    // child_process から読み込んだ名前だけを見る（RegExp の exec などを取り違えない）。
    const imported = new Map<string, string>();
    const namespaces = new Set<string>();
    for (const statement of sf.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      if (!/^(node:)?child_process$/.test(statement.moduleSpecifier.text)) continue;
      const bindings = statement.importClause?.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) imported.set(el.name.text, (el.propertyName ?? el.name).text);
      }
    }
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const name = ts.isIdentifier(callee)
          ? (imported.get(callee.text) ?? "")
          : ts.isPropertyAccessExpression(callee) &&
              ts.isIdentifier(callee.expression) &&
              namespaces.has(callee.expression.text)
            ? callee.name.text
            : "";
        if (SYNC.has(name) || ASYNC.has(name)) {
          const options = node.arguments.find(ts.isObjectLiteralExpression);
          const prop = (key: string) =>
            options?.properties.find((p) => p.name !== undefined && ts.isIdentifier(p.name) && p.name.text === key);
          const env = prop("env");
          const usesChildEnv =
            env !== undefined &&
            ts.isPropertyAssignment(env) &&
            ts.isCallExpression(env.initializer) &&
            env.initializer.expression.getText(sf) === "childEnv";
          const line = lineOf(text, node.getStart(sf));
          if (!usesChildEnv) offenders.push(`${rel}:${line}（${name} の env を childEnv() で作っていない）`);
          if (SYNC.has(name) && prop("timeout") === undefined)
            offenders.push(`${rel}:${line}（${name} に timeout が無い）`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return offenders;
}

describe("テストの子プロセス", () => {
  const files = sourceTexts({ roots: ["tests"], includeTests: true });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(10);
    const bad = [
      'import { execFile, spawnSync } from "node:child_process";',
      'spawnSync("bash", ["x"], { encoding: "utf8" });',
      'execFile("git", [], { env: process.env });',
      "/x/.exec(s);",
    ].join("\n");
    expect(childProcessOffenders([{ rel: "x.ts", text: bad }])).toEqual([
      "x.ts:2（spawnSync の env を childEnv() で作っていない）",
      "x.ts:2（spawnSync に timeout が無い）",
      "x.ts:3（execFile の env を childEnv() で作っていない）",
    ]);
    const good =
      'import * as cp from "node:child_process";\ncp.spawnSync("bash", ["x"], { env: childEnv(), timeout: CHILD_TIMEOUT_MS });';
    expect(childProcessOffenders([{ rel: "x.ts", text: good }])).toEqual([]);
    const namespaced = 'import * as cp from "node:child_process";\ncp.execSync("x");';
    expect(childProcessOffenders([{ rel: "y.ts", text: namespaced }])).toEqual([
      "y.ts:2（execSync の env を childEnv() で作っていない）",
      "y.ts:2（execSync に timeout が無い）",
    ]);
  });

  it("env は childEnv() を通し、同期なら timeout を付けている", () => {
    expect(
      childProcessOffenders(files),
      "子プロセスは tests/lib/child-env.ts の childEnv() と CHILD_TIMEOUT_MS で起こす",
    ).toEqual([]);
  });
});
