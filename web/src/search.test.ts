import { afterEach, expect, it, vi } from "vitest";
import { search } from "./search.ts";
import { testEngine } from "./test-engine.ts";

const request = { shape: { people: 4, tables: 2, rounds: 2 }, seed: 1 };
const engine = await testEngine();

afterEach(() => vi.unstubAllGlobals());

it("中断・起動失敗・計算失敗の後に新しい Worker で作り直せる", async () => {
  const results = engine.make(request.shape, request.seed);
  const workers: TestWorker[] = [];
  class TestWorker {
    terminate = vi.fn();
    onmessage?: (event: MessageEvent) => void;
    onerror?: () => void;
    postMessage = vi.fn();
    constructor() {
      workers.push(this);
    }
  }
  vi.stubGlobal(
    "Worker",
    class {
      constructor() {
        throw new Error("起動失敗");
      }
    },
  );
  const signal = new AbortController().signal;
  await expect(search(request, signal)).rejects.toThrow();
  vi.stubGlobal("Worker", TestWorker);
  const abort = new AbortController();
  const cancelled = search(request, abort.signal);
  abort.abort();
  await expect(cancelled).rejects.toMatchObject({ name: "AbortError" });
  const failed = search(request, signal);
  workers[1]!.onmessage?.(new MessageEvent("message", { data: null }));
  await expect(failed).rejects.toThrow();
  const error = search(request, signal);
  workers[2]!.onerror?.();
  await expect(error).rejects.toThrow();
  const completed = search(request, signal);
  workers[3]!.onmessage?.(new MessageEvent("message", { data: results }));
  await expect(completed).resolves.toEqual(results);
  for (const worker of workers) {
    expect(worker.postMessage).toHaveBeenCalledWith(request);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  }
});
