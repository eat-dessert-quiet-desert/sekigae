/**
 * .claude/settings.json の許可ルールの形。
 */
import { describe, expect, it } from "vitest";
import { settings } from "./helpers.ts";

const { allow, deny, ask } = settings().permissions;
const bash = (rules: string[]) => rules.filter((r) => r.startsWith("Bash("));

describe("許可ルール", () => {
  it.each([...allow, ...deny, ...ask].filter((r) => r.startsWith("Bash(")))("%s は `Bash(<前方> *)` の形", (rule) => {
    // `:*` は古い書き方。前方一致は「語 + 空白 + *」で書く。
    expect(rule).not.toContain(":*");
    expect(rule).toMatch(/^Bash\(\S.* \*[^)]*\)$/);
  });

  it.each(bash(allow))("allow の %s は取り消せない操作を含まない", (rule) => {
    expect(rule).not.toMatch(/merge|delete|deploy|secret|push|--force|reset|\brm\b/);
  });

  it("deny / ask と同じものを allow に置かない", () => {
    for (const rule of allow) {
      expect(deny, rule).not.toContain(rule);
      expect(ask, rule).not.toContain(rule);
    }
  });
});
