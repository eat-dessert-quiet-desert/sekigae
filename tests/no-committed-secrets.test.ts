/**
 * 鍵らしき文字列をコミットしない。
 *
 * 一度コミットした鍵は履歴に残る。public なリポジトリなので、push した時点で誰でも読める。
 * GitHub の push protection もあるが、push の前のゲート（`pnpm test`）で落として手元で直せるようにする。
 *
 * 見るのは形の決まった鍵（サービスの接頭辞を持つもの）・秘密鍵のブロック・接続文字列に埋まったパスワードだけ。
 * 乱雑さで広く拾うとハッシュや lockfile で誤検知し、「落ちたら除外を足す」運用になって検知が死ぬ。
 * 新しい外部サービスを使い始めたら、その接頭辞を `SECRET_PATTERNS` に足す。
 */
import { describe, expect, it } from "vitest";
import { lineOf, trackedTextFiles } from "./lib/sources.ts";

/** 見本を持つこのテスト自身だけを外す。鍵でないものに当たったら、除外ではなく書き方を変える（`xxx` に置き換える）。 */
const SELF = "tests/no-committed-secrets.test.ts";

/** `requireDigit` は数字を含まない一致を捨てる印（英字だけの長い綴りは見本や英文のことが多い）。 */
const SECRET_PATTERNS: readonly { name: string; re: RegExp; requireDigit?: true }[] = [
  { name: "Anthropic / OpenAI の API キー", re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}/, requireDigit: true },
  {
    name: "GitHub のトークン",
    re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/,
    requireDigit: true,
  },
  { name: "AWS のアクセスキー", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: "Slack のトークン", re: /\bxox[abprs]-[A-Za-z0-9-]{12,}/ },
  { name: "Google の API キー", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "秘密鍵のブロック", re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/ },
];

/** 接続文字列のパスワード部。12文字以上で英字と数字が混ざるもの（生成された実物）だけを拾う。 */
const CONNECTION_PASSWORD = /(?:postgres(?:ql)?|mysql|rediss?|mongodb(?:\+srv)?):\/\/[^\s:@/]+:([^\s:@/]{12,})@/;

export function secretOffenders(files: readonly { rel: string; text: string }[]): string[] {
  const offenders: string[] = [];
  for (const { rel, text } of files) {
    for (const p of SECRET_PATTERNS) {
      const found = p.re.exec(text);
      if (found && (!p.requireDigit || /[0-9]/.test(found[0]))) {
        offenders.push(`${rel}:${lineOf(text, found.index)}（${p.name}）`);
      }
    }
    const password = CONNECTION_PASSWORD.exec(text);
    const value = password?.[1] ?? "";
    if (password && !/[${}<>]/.test(value) && /[A-Za-z]/.test(value) && /[0-9]/.test(value)) {
      offenders.push(`${rel}:${lineOf(text, password.index)}（接続文字列のパスワード）`);
    }
  }
  return offenders;
}

const one = (text: string) => secretOffenders([{ rel: "x", text }]);

// 見本は字面を割って書く（GitHub の push protection や他の走査に、見本そのものが当たらないように）。
describe("鍵らしき文字列をコミットしない", () => {
  const files = trackedTextFiles({ exclude: [SELF] });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(50);
    for (const sample of [
      "sk-ant-api03-" + "b1".repeat(20),
      "sk-proj-" + "A1".repeat(20),
      "ghp_" + "c3".repeat(18),
      "github_pat_" + "d1".repeat(30),
      "AKIA" + "F".repeat(16),
      "xox" + "b-" + "1".repeat(12) + "-abcdefghijkl",
      "AIza" + "g4".repeat(17) + "h",
      "-----BEGIN RSA " + "PRIVATE KEY-----",
      "postgres://owner:Ab12Cd34Ef56" + "@db.example.com/app",
    ]) {
      expect(one(sample), sample.slice(0, 12)).toHaveLength(1);
    }
    for (const allowed of [
      "OPENAI_API_KEY=sk-xxx",
      'const SECRET = "sk-fixture-must-never-be-printed"',
      "postgres://postgres:postgres@localhost:5432/app",
      "postgres://u:${DATABASE_PASSWORD}@db.example.com/app",
    ]) {
      expect(one(allowed), allowed).toEqual([]);
    }
  });

  it("コード・設定・ドキュメントに鍵が無い", () => {
    expect(
      secretOffenders(files),
      "鍵らしき文字列がコミット対象に入っている。値は手元の .env に置く。コミットしてしまったら、まず鍵を失効させて発行し直す（履歴からは消せない。docs/public-repo.md）",
    ).toEqual([]);
  });
});
