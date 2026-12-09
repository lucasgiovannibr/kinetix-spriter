"use client";
import JSZip from "jszip";
import type { Sprite, SpriteSet } from "../types";
import { loadImage } from "./canvas";

function slug(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "sprite";
}

export function spriteFileName(s: Sprite) {
  return `${s.key.replace(/\//g, "_")}.png`;
}

export function setFolderName(set: SpriteSet) {
  return `${set.type}-${slug(set.subject)}-${set.id.slice(0, 6)}`;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function downloadSprite(set: SpriteSet, s: Sprite) {
  const blob = await (await fetch(s.png)).blob();
  download(blob, `${setFolderName(set)}_${spriteFileName(s)}`);
}

export interface SheetFrame {
  key: string;
  label: string;
  set: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Monta uma sprite sheet (grade de 32 px) + o mapa de posições em JSON. */
export async function buildSheet(sets: SpriteSet[], cols = 8): Promise<{ png: Blob; json: { frames: SheetFrame[] } }> {
  const sprites = sets.flatMap((set) => set.sprites.map((s) => ({ set, s })));
  const cell = Math.max(32, ...sprites.map(({ s }) => Math.max(s.width, s.height)));
  const rows = Math.max(1, Math.ceil(sprites.length / cols));
  const c = document.createElement("canvas");
  c.width = cols * cell;
  c.height = rows * cell;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  const frames: SheetFrame[] = [];
  for (let i = 0; i < sprites.length; i++) {
    const { set, s } = sprites[i];
    const x = (i % cols) * cell;
    const y = Math.floor(i / cols) * cell;
    ctx.drawImage(await loadImage(s.png), x, y);
    frames.push({ key: s.key, label: s.label, set: setFolderName(set), x, y, w: s.width, h: s.height });
  }
  const png = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
  return { png, json: { frames } };
}

export async function downloadSheet(sets: SpriteSet[]) {
  const { png, json } = await buildSheet(sets);
  download(png, "sprite-sheet.png");
  download(new Blob([JSON.stringify(json, null, 2)], { type: "application/json" }), "sprite-sheet.json");
}

/** ZIP com uma pasta por set, a sheet geral e um manifest com metadados. */
export async function downloadZip(sets: SpriteSet[]) {
  const zip = new JSZip();
  for (const set of sets) {
    const folder = zip.folder(`${set.type}/${setFolderName(set)}`)!;
    for (const s of set.sprites) {
      const bytes = await (await fetch(s.png)).arrayBuffer();
      folder.file(spriteFileName(s), bytes);
    }
  }
  const { png, json } = await buildSheet(sets);
  zip.file("sprite-sheet.png", png);
  zip.file("sprite-sheet.json", JSON.stringify(json, null, 2));
  zip.file(
    "manifest.json",
    JSON.stringify(
      {
        generator: "Tibia Sprite Studio",
        exportedAt: new Date().toISOString(),
        sets: sets.map((set) => ({
          folder: `${set.type}/${setFolderName(set)}`,
          type: set.type,
          style: set.styleId,
          subject: set.subject,
          provider: set.provider,
          sprites: set.sprites.map((s) => ({ key: s.key, label: s.label, file: spriteFileName(s), w: s.width, h: s.height })),
        })),
      },
      null,
      2,
    ),
  );
  download(await zip.generateAsync({ type: "blob" }), "tibia-sprites.zip");
}
