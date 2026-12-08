/**
 * 共有リンク。卓分けの文字列（Rust の code::encode が作る）を URL のフラグメントに載せる。
 * 運営者のサーバーにフラグメントは送られない。リンクを受け取った人は卓分けを復元できる。
 */

/** `#1.12.3.3.…` から文字列を取り出す。空なら undefined。 */
export function codeFromHash(hash: string): string | undefined {
  const code = hash.replace(/^#/, "");
  return code === "" ? undefined : code;
}

/** いまのページの URL に、卓分けの文字列をフラグメントで付ける。 */
export function linkFor(code: string, location: { origin: string; pathname: string }): string {
  return `${location.origin}${location.pathname}#${code}`;
}

/** 端末の共有シートで渡す。無ければクリップボードへ写す。どちらで渡したかを返す。 */
export async function shareLink(
  url: string,
  nav: Navigator = navigator,
): Promise<"shared" | "copied" | "cancelled" | "manual"> {
  if (typeof nav.share === "function") {
    try {
      await nav.share({ url });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  try {
    await nav.clipboard.writeText(url);
    return "copied";
  } catch {
    return "manual";
  }
}
