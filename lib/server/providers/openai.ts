import type { ImageProvider } from "./types";

/** OpenAI Images API (gpt-image-1). Usa /edits quando há imagem de referência. */
export function openaiProvider(): ImageProvider {
  const key = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-1";
  if (!key) throw new Error("OPENAI_API_KEY não configurada em .env.local");

  return {
    name: `openai:${model}`,
    async generate({ prompt, reference }) {
      let res: Response;
      if (reference) {
        const form = new FormData();
        form.append("model", model);
        form.append("prompt", prompt);
        form.append("size", "1024x1024");
        form.append("image", new Blob([new Uint8Array(reference)], { type: "image/png" }), "reference.png");
        res = await fetch("https://api.openai.com/v1/images/edits", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}` },
          body: form,
        });
      } else {
        res = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model, prompt, size: "1024x1024", quality: "medium", n: 1 }),
        });
      }
      if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const json = (await res.json()) as { data: { b64_json?: string; url?: string }[] };
      const item = json.data?.[0];
      if (item?.b64_json) return Buffer.from(item.b64_json, "base64");
      if (item?.url) return Buffer.from(await (await fetch(item.url)).arrayBuffer());
      throw new Error("OpenAI não retornou imagem.");
    },
  };
}
