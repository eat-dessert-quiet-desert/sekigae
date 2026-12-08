import { loadEngine } from "./engine.ts";
import type { SearchRequest } from "./search.ts";

self.onmessage = async ({ data }: MessageEvent<SearchRequest>) => {
  try {
    const engine = await loadEngine();
    self.postMessage(engine.make(data.shape, data.seed));
  } catch {
    self.postMessage(null);
  }
};
