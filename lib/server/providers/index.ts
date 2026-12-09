import { comfyProvider } from "./comfy";
import { falProvider } from "./fal";
import { mockProvider } from "./mock";
import { openaiProvider } from "./openai";
import type { ImageProvider } from "./types";

export function getProvider(): ImageProvider {
  const name = (process.env.IMAGE_PROVIDER || "mock").toLowerCase();
  switch (name) {
    case "openai":
      return openaiProvider();
    case "fal":
      return falProvider();
    case "comfy":
      return comfyProvider();
    default:
      return mockProvider();
  }
}
