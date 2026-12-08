import type { Made, Shape } from "./engine.ts";

export interface SearchRequest {
  shape: Shape;
  seed?: number;
}

/** 探索が必要な間だけ専用 Worker を持つ。画面を離れたら途中の計算も終了する。 */
export async function search(request: SearchRequest, signal: AbortSignal): Promise<Made> {
  signal.throwIfAborted();
  const worker = new Worker(new URL("./plan.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<Made>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("探索を中止", "AbortError")), { once: true });
      worker.onmessage = (event: MessageEvent<Made | null>) => {
        if (event.data) resolve(event.data);
        else reject(new Error("卓分けを作れませんでした"));
      };
      worker.onerror = worker.onmessageerror = () => reject(new Error("卓分けの探索に失敗しました"));
      worker.postMessage(request);
    });
  } finally {
    worker.terminate();
  }
}
