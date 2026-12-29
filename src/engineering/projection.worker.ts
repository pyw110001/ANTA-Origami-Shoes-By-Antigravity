import { threeViews } from "./projection.ts";
import type { Part } from "./geometry.ts";

self.onmessage = ({ data }: MessageEvent<Part[]>) => {
  self.postMessage(threeViews(data));
};
