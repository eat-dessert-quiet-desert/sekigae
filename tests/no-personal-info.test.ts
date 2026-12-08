/**
 * 実在しうるメールアドレスをコミットしない（docs/public-repo.md）。
 *
 * public なリポジトリなので、書いた時点で誰でも読め、履歴からも消せない。例が要るときは `example.com` のドメインを使う
 * （RFC 2606 で例示用に予約されていて、実在の誰にも届かない）。
 * 人名・勤務先は機械で見分けられないので、書く人が docs/public-repo.md の表で確かめる。
 */
import { describe, expect, it } from "vitest";
import { lineOf, trackedTextFiles } from "./lib/sources.ts";

/** 見本を持つこのテスト自身だけを外す。ほかを足さない。 */
const SELF = "tests/no-personal-info.test.ts";

const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b/g;

/** 例示用に予約されたドメインと、手元の宛先。 */
const ALLOWED_DOMAINS = /^(?:(?:[a-z0-9-]+\.)*example\.(?:com|org|net)|localhost)$/i;

export function emailOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) =>
    [...text.matchAll(EMAIL)]
      .filter((m) => !ALLOWED_DOMAINS.test(m[1] ?? ""))
      .map((m) => `${rel}:${lineOf(text, m.index)}（メールアドレス）`),
  );
}

const one = (text: string) => emailOffenders([{ rel: "x", text }]);

describe("実在しうるメールアドレスをコミットしない", () => {
  const files = trackedTextFiles({ exclude: [SELF] });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(one("見本\nfixture" + "@mail.invalid")).toEqual(["x:2（メールアドレス）"]);
    for (const sample of [
      "taro" + "@gmail.com",
      "a.b+c" + "@company.co.jp",
      "1234+name" + "@users.noreply.github.com",
    ]) {
      expect(one(sample), sample).toHaveLength(1);
    }
    for (const allowed of [
      "test@example.com",
      "owner@mail.example.org",
      "t@localhost",
      "pnpm@10.34.9",
      "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
      "@types/node",
    ]) {
      expect(one(allowed), allowed).toEqual([]);
    }
  });

  it("コード・設定・ドキュメントに example 以外のメールアドレスが無い", () => {
    expect(
      emailOffenders(files),
      "実在しうるメールアドレスが入っている。例なら test@example.com のような例示用のドメインに置き換える",
    ).toEqual([]);
  });
});
