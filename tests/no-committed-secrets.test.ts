/**
 * 鍵らしき文字列をコミットしない。
 *
 * 一度コミットした鍵は履歴に残る。public なリポジトリなので、push した時点で誰でも読める。
 * GitHub の push protection もあるが、CI の品質ゲート（quality-gate）で落とす。手元でも任意の `pnpm gate`（`pnpm test`）で
 * push の前に見つけて直せる。
 *
 * 見るのは形の決まった鍵（サービスの接頭辞を持つもの）・秘密鍵のブロック・接続文字列に埋まったパスワードと、
 * アカウント ID を入れる名前に続く値だけ。乱雑さで広く拾うとハッシュや lockfile で誤検知し、
 * 「落ちたら除外を足す」運用になって検知が死ぬ。新しい外部サービスを使い始めたら、その接頭辞を `SECRET_PATTERNS` に足す。
 *
 * アカウント ID は鍵ではない（それだけでは操作できない）が、どのアカウントで動かしているかを特定できるので書かない。
 * 32桁の16進はハッシュにも多いので、アカウント ID を入れる名前（`CLOUDFLARE_ACCOUNT_ID`・`account_id`・`accountId`）
 * の直後にあるものだけを拾う。
 */
import { describe, expect, it } from "vitest";
import { lineOf, trackedTextFiles } from "./lib/sources.ts";

/** 見本を持つこのテスト自身だけを外す。鍵でないものに当たったら、除外ではなく書き方を変える（`xxx` に置き換える）。 */
const SELF = "tests/no-committed-secrets.test.ts";

/** `requireDigit` は数字を含まない一致を捨てる印（英字だけの長い綴りは見本や英文のことが多い）。 */
const SECRET_PATTERNS: readonly { name: string; re: RegExp; requireDigit?: true }[] = [
  { name: "Anthropic / OpenAI の API キー", re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}/g, requireDigit: true },
  {
    name: "GitHub のトークン",
    re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g,
    requireDigit: true,
  },
  { name: "AWS のアクセスキー", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: "Slack のトークン", re: /\bxox[abprs]-[A-Za-z0-9-]{12,}/g },
  { name: "Google の API キー", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: "秘密鍵のブロック", re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g },
  {
    name: "アカウント ID",
    re: /\b(?:(?:CLOUDFLARE|CF)_ACCOUNT_ID|account_id|accountId)["']?\s*[:=]\s*["']?[0-9A-Fa-f]{32}(?![0-9A-Za-z])/g,
  },
];

/** 接続文字列のパスワード部。12文字以上で英字と数字が混ざるもの（生成された実物）だけを拾う。 */
const CONNECTION_PASSWORD = /(?:postgres(?:ql)?|mysql|rediss?|mongodb(?:\+srv)?):\/\/[^\s:@/]+:([^\s:@/]{12,})@/g;

export function secretOffenders(files: readonly { rel: string; text: string }[]): string[] {
  const offenders: string[] = [];
  for (const { rel, text } of files) {
    for (const p of SECRET_PATTERNS) {
      for (const found of text.matchAll(p.re)) {
        if (p.requireDigit && !/[0-9]/.test(found[0])) continue;
        offenders.push(`${rel}:${lineOf(text, found.index)}（${p.name}）`);
      }
    }
    for (const password of text.matchAll(CONNECTION_PASSWORD)) {
      const value = password[1] ?? "";
      if (!/[${}<>]/.test(value) && /[A-Za-z]/.test(value) && /[0-9]/.test(value)) {
        offenders.push(`${rel}:${lineOf(text, password.index)}（接続文字列のパスワード）`);
      }
    }
  }
  return offenders;
}

const one = (text: string) => secretOffenders([{ rel: "x", text }]);

/** アカウント ID の形をした明らかなダミー（32桁の16進）。 */
const DUMMY_HEX32 = "0123456789abcdef".repeat(2);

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
      "CLOUDFLARE_ACCOUNT_ID=" + DUMMY_HEX32,
      "export CLOUDFLARE_ACCOUNT_ID='" + DUMMY_HEX32 + "'",
      '"account_id": "' + DUMMY_HEX32 + '"',
      'account_id = "' + DUMMY_HEX32 + '"',
      "accountId: '" + DUMMY_HEX32 + "'",
    ]) {
      expect(one(sample), sample.slice(0, 12)).toHaveLength(1);
    }
    for (const allowed of [
      "OPENAI_API_KEY=sk-xxx",
      'const SECRET = "sk-fixture-must-never-be-printed"',
      "postgres://postgres:postgres@localhost:5432/app",
      "postgres://u:${DATABASE_PASSWORD}@db.example.com/app",
      // 名前に続かない32桁の16進（ハッシュ）・空の雛形・置き換え用の印・32桁より長い16進（コミットの SHA）。
      `"checksum": "${DUMMY_HEX32}"`,
      DUMMY_HEX32,
      "CLOUDFLARE_ACCOUNT_ID=",
      "CLOUDFLARE_ACCOUNT_ID=<your-account-id>",
      `accountId = "${DUMMY_HEX32}01234567"`,
    ]) {
      expect(one(allowed), allowed).toEqual([]);
    }
  });

  it.each([false, true])("許容する見本の前後にある該当行をすべて報告する（逆順 %s）", (reverse) => {
    const token = "sk-proj-" + "A1".repeat(20);
    const example = "sk-proj-" + "a".repeat(40);
    const password = "postgres://fixture:" + "a1".repeat(8) + "@localhost/app";
    const placeholder = "postgres://fixture:${DATABASE_PASSWORD}@localhost/app";
    const candidates = [example, token, token, placeholder, password, password];
    if (reverse) candidates.reverse();
    const expected = candidates.flatMap((value, index) => {
      if (value === token) return [`x:${index + 1}（Anthropic / OpenAI の API キー）`];
      if (value === password) return [`x:${index + 1}（接続文字列のパスワード）`];
      return [];
    });
    expect(one(candidates.join("\n")).sort()).toEqual(expected.sort());
  });

  it("コード・設定・ドキュメントに鍵が無い", () => {
    expect(
      secretOffenders(files),
      "鍵らしき文字列がコミット対象に入っている。値は手元の .env に置く。鍵をコミットしてしまったら、まず鍵を失効させて発行し直す（履歴からは消せない。docs/public-repo.md）",
    ).toEqual([]);
  });
});
