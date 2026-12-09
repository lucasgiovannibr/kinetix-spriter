import { NextResponse } from "next/server";
import { generate } from "@/lib/server/generate";
import type { GenerateRequest } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GenerateRequest;
    const result = await generate(body);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

/** Status para o cabeçalho: provedor, modelo e se o ComfyUI local está respondendo. */
export async function GET() {
  const provider = process.env.IMAGE_PROVIDER || "mock";
  let online = provider !== "comfy";
  let gpu: string | undefined;
  if (provider === "comfy") {
    try {
      const r = await fetch(`${process.env.COMFY_URL || "http://127.0.0.1:8188"}/system_stats`, { signal: AbortSignal.timeout(1500) });
      online = r.ok;
      const j = (await r.json()) as { devices?: { name?: string }[] };
      gpu = j.devices?.[0]?.name?.replace(/^cuda:\d+\s*/, "").replace(/\s*:.*$/, "");
    } catch {
      online = false;
    }
  }
  const model = process.env.COMFY_UNET || process.env.COMFY_CKPT || process.env.FAL_MODEL;
  return NextResponse.json({ provider, model, online, gpu });
}
