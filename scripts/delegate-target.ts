/**
 * 調査や機械作業の出し先（Codex か Claude のサブエージェントか）を決める。skill `delegate` が呼ぶ。
 *
 *   node scripts/delegate-target.ts
 *
 * 出力: 1行目が `codex` か `claude`。`codex` のときは2行目に CLI のパス。最後の行は理由。
 *
 * Codex の使用率は、Codex が手元に残すセッションの記録（`~/.codex/sessions/**\/rollout-*.jsonl`）の
 * いちばん新しい `rate_limits` から読む。読めない・CLI が無い・上限に近いときは Claude に出す。
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** これ以上使っていたら Codex に出さない（残りを人の作業のために空けておく）。 */
export const CODEX_LIMIT_PERCENT = 80;

export interface Window {
  readonly usedPercent: number;
  /** 窓が戻る時刻（UNIX 秒）。過ぎていれば使用率は 0 とみなす。 */
  readonly resetsAt?: number;
}

export interface Decision {
  readonly target: "codex" | "claude";
  readonly bin?: string;
  readonly reason: string;
}

export function decide(bin: string | undefined, windows: readonly Window[] | undefined, nowSec: number): Decision {
  if (bin === undefined) return { target: "claude", reason: "Codex の CLI が見つからない" };
  if (windows === undefined) return { target: "claude", reason: "Codex の使用率が読めない" };
  const used = Math.max(
    0,
    ...windows.map((w) => (w.resetsAt !== undefined && w.resetsAt <= nowSec ? 0 : w.usedPercent)),
  );
  return used < CODEX_LIMIT_PERCENT
    ? { target: "codex", bin, reason: `Codex の使用率 ${used}%` }
    : { target: "claude", reason: `Codex の使用率 ${used}%（${CODEX_LIMIT_PERCENT}% 以上）` };
}

/** セッションの記録の1行から、使用率の窓（primary・secondary）を取り出す。 */
export function windowsOf(line: string): Window[] | undefined {
  if (!line.includes('"rate_limits"')) return undefined;
  let found: unknown;
  try {
    found = findKey(JSON.parse(line), "rate_limits");
  } catch {
    return undefined;
  }
  if (typeof found !== "object" || found === null) return undefined;
  const windows: Window[] = [];
  for (const key of ["primary", "secondary"]) {
    const w = (found as Record<string, unknown>)[key];
    if (typeof w !== "object" || w === null) continue;
    const { used_percent: used, resets_at: resets } = w as Record<string, unknown>;
    if (typeof used !== "number") continue;
    windows.push(typeof resets === "number" ? { usedPercent: used, resetsAt: resets } : { usedPercent: used });
  }
  return windows.length > 0 ? windows : undefined;
}

function findKey(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  if (key in value) return (value as Record<string, unknown>)[key];
  for (const child of Object.values(value)) {
    const hit = findKey(child, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** `26.1123.101703` のような版を数として比べる。 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map(Number);
  const pb = b.split(/[.-]/).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

function findCodexBin(): string | undefined {
  const fromEnv = process.env["CODEX_BIN"];
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  for (const dir of (process.env["PATH"] ?? "").split(delimiter)) {
    if (dir !== "" && existsSync(join(dir, "codex"))) return join(dir, "codex");
  }
  const extensions = join(homedir(), ".vscode", "extensions");
  const prefix = "openai.chatgpt-";
  const installed = existsSync(extensions)
    ? readdirSync(extensions)
        .filter((d) => d.startsWith(prefix))
        .sort((a, b) => compareVersions(b.slice(prefix.length), a.slice(prefix.length)))
    : [];
  for (const ext of installed) {
    const binDir = join(extensions, ext, "bin");
    if (!existsSync(binDir)) continue;
    for (const platform of readdirSync(binDir)) {
      const bin = join(binDir, platform, "codex");
      if (existsSync(bin)) return bin;
    }
  }
  const app = "/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex";
  return existsSync(app) ? app : undefined;
}

function latestWindows(): Window[] | undefined {
  const root = join(homedir(), ".codex", "sessions");
  if (!existsSync(root)) return undefined;
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((f) => /(^|\/)rollout-[^/]*\.jsonl$/.test(f))
    .map((f) => join(root, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const file of files.slice(0, 5)) {
    const lines = readFileSync(file, "utf8").split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const windows = windowsOf(lines[i] ?? "");
      if (windows) return windows;
    }
  }
  return undefined;
}

if (import.meta.main) {
  const d = decide(findCodexBin(), latestWindows(), Date.now() / 1000);
  console.log([d.target, ...(d.bin ? [d.bin] : []), d.reason].join("\n"));
}
