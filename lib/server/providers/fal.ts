import type { ImageProvider } from "./types";

const dataUri = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;

/**
 * fal.ai: Flux para gerar, Flux Kontext para editar a partir de uma imagem base
 * e Flux General (image-to-image + ControlNet Union) para pintar moldes.
 */
export function falProvider(): ImageProvider {
  const key = process.env.FAL_KEY;
  const model = process.env.FAL_MODEL || "fal-ai/flux/dev";
  const editModel = process.env.FAL_EDIT_MODEL || "fal-ai/flux-pro/kontext";
  const guideModel = process.env.FAL_GUIDE_MODEL || "fal-ai/flux-general/image-to-image";
  // Pesos do ControlNet Union (canny + depth) no Hugging Face; trocável por .env se a fal mudar.
  const union = process.env.FAL_CONTROLNET_UNION || "InstantX/FLUX.1-dev-Controlnet-Union";
  if (!key) throw new Error("FAL_KEY não configurada em .env.local");

  async function call(endpoint: string, body: Record<string, unknown>) {
    const res = await fetch(`https://fal.run/${endpoint}`, {
      method: "POST",
      headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`fal ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const json = (await res.json()) as { images?: { url: string }[] };
    const url = json.images?.[0]?.url;
    if (!url) throw new Error("fal não retornou imagem.");
    if (url.startsWith("data:")) return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    return Buffer.from(await (await fetch(url)).arrayBuffer());
  }

  return {
    name: `fal:${model}`,
    async generate({ prompt, reference }) {
      const endpoint = reference ? editModel : model;
      const body: Record<string, unknown> = { prompt, num_images: 1, output_format: "png" };
      if (reference) body.image_url = dataUri(reference);
      else body.image_size = "square_hd";
      return call(endpoint, body);
    },
    async paintGuide({ prompt, guide, depth, seed }) {
      return call(guideModel, {
        prompt,
        image_url: dataUri(guide),
        // alto o bastante para a IA desenhar pedras/tábuas por cima dos tons chapados;
        // a forma fica presa pelo ControlNet
        strength: Number(process.env.FAL_GUIDE_STRENGTH || 0.9),
        controlnet_unions: [
          {
            path: union,
            controls: [
              { control_image_url: dataUri(guide), control_mode: "canny", conditioning_scale: 0.7, end_percentage: 0.8 },
              { control_image_url: dataUri(depth), control_mode: "depth", conditioning_scale: 0.5, end_percentage: 0.8 },
            ],
          },
        ],
        num_inference_steps: 28,
        guidance_scale: 3.5,
        num_images: 1,
        output_format: "png",
        ...(seed !== undefined ? { seed } : {}),
      });
    },
  };
}
