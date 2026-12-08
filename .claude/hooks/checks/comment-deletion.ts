import { verbOf } from "../lib/shell.ts";
import type { Check } from "../lib/types.ts";

export const commentDeletionCheck: Check = ({ commands }) => {
  for (const command of commands ?? []) {
    if (verbOf(command) !== "gh") continue;
    const [, ...args] = command.argv;
    // -R はサブコマンドの前後に置ける。本文・ファイル名・リポジトリ名はオプションとして解釈しない。
    const words: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]!;
      if (arg === "--") break;
      if (["-R", "--repo", "-b", "--body", "-F", "--body-file"].includes(arg)) i++;
      else if (/^--delete-last(?:=(?:true|1|t))?$/i.test(arg) || !arg.startsWith("-")) words.push(arg);
    }
    if (
      ["pr", "issue"].includes(words[0] ?? "") &&
      words[1] === "comment" &&
      words.slice(2).some((arg) => arg.startsWith("--delete-last"))
    ) {
      return "公開済みのコメントは残し、訂正は新しいコメントで伝えてください。";
    }
  }
  return undefined;
};
