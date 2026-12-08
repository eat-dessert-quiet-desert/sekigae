import { describe, expect, it, vi } from "vitest";
import { codeFromHash, linkFor, shareLink } from "./share.ts";

describe("共有リンク（share.ts）", () => {
  it("フラグメントから文字列を取り出す。空なら無い", () => {
    expect(codeFromHash("#1.12.3.3.abc")).toBe("1.12.3.3.abc");
    expect(codeFromHash("#")).toBeUndefined();
    expect(codeFromHash("")).toBeUndefined();
  });

  it("いまのページに、文字列をフラグメントで付ける（クエリは付けない）", () => {
    expect(linkFor("1.12.3.3.abc", { origin: "https://example.com", pathname: "/" })).toBe(
      "https://example.com/#1.12.3.3.abc",
    );
  });

  const nav = (share?: () => Promise<void>) => {
    const writeText = vi.fn(() => Promise.resolve());
    return { navigator: { share, clipboard: { writeText } } as unknown as Navigator, writeText };
  };

  it("共有シートがあればそれで渡す", async () => {
    const { navigator, writeText } = nav(() => Promise.resolve());
    expect(await shareLink("https://example.com/#x", navigator)).toBe("shared");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("共有シートを閉じたら、写さずに終える", async () => {
    const { navigator, writeText } = nav(() => Promise.reject(new DOMException("closed", "AbortError")));
    expect(await shareLink("https://example.com/#x", navigator)).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("共有シートが無いか使えなければ、クリップボードへ写す", async () => {
    for (const share of [undefined, () => Promise.reject(new Error("not allowed"))]) {
      const { navigator, writeText } = nav(share);
      expect(await shareLink("https://example.com/#x", navigator)).toBe("copied");
      expect(writeText).toHaveBeenCalledWith("https://example.com/#x");
    }
  });
  it("コピーできないときは手動で共有できる", async () => {
    for (const device of [{}, { clipboard: { writeText: () => Promise.reject(new Error("拒否")) } }]) {
      expect(await shareLink("https://example.com/#x", device as unknown as Navigator)).toBe("manual");
    }
  });
});
