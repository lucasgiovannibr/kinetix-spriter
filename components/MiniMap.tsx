"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadImage } from "@/lib/client/canvas";
import { bordersForNeighbors } from "@/lib/pixel/borders";
import { WALL_PIECES } from "@/lib/templates";
import type { Sprite, SpriteSet } from "@/lib/types";

export const MAP_W = 12;
export const MAP_H = 9;
const TILE = 32;
const SCALE = 2;

export interface MapState {
  ground: (string | null)[];
  wall: ({ setId: string; piece: string } | null)[];
  item: (string | null)[];
}

export const emptyMap = (): MapState => ({
  ground: Array(MAP_W * MAP_H).fill(null),
  wall: Array(MAP_W * MAP_H).fill(null),
  item: Array(MAP_W * MAP_H).fill(null),
});

type Brush =
  | { kind: "ground"; setId: string }
  | { kind: "wall"; setId: string; piece: string }
  | { kind: "item"; spriteId: string }
  | { kind: "erase" };

const idx = (x: number, y: number) => y * MAP_W + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;

/**
 * Peça de parede conforme os vizinhos, igual ao cliente: cada peça se estende só para OESTE (H)
 * e/ou NORTE (V) a partir do encontro no canto inferior-direito do tile. Os vizinhos a leste/sul
 * já chegam até este tile, então só olhamos oeste e norte.
 */
function autoWallPiece(map: MapState, x: number, y: number) {
  const has = (dx: number, dy: number) => inside(x + dx, y + dy) && !!map.wall[idx(x + dx, y + dy)];
  const w = has(-1, 0);
  const n = has(0, -1);
  return w && n ? "corner" : w ? "h" : n ? "v" : "pillar";
}

const DOOR_KINDS = [
  { kind: "default", label: "Porta" },
  { kind: "locked", label: "Porta trancada" },
  { kind: "experience", label: "Porta de nível" },
  { kind: "house", label: "Porta de casa" },
];

/**
 * Peça final de uma célula. Portas são guardadas como "door_<tipo>_<closed|open>" e a orientação
 * sai dos vizinhos: parede a leste/oeste → porta H, senão V.
 */
function resolvePiece(map: MapState, x: number, y: number, piece: string) {
  if (piece === "auto") return autoWallPiece(map, x, y);
  if (/^door_[a-z]+_(closed|open)$/.test(piece)) {
    const has = (dx: number, dy: number) => inside(x + dx, y + dy) && !!map.wall[idx(x + dx, y + dy)];
    return `${piece}_${has(-1, 0) || has(1, 0) ? "h" : "v"}`;
  }
  return piece;
}

export function MiniMap({ sets, map, setMap }: { sets: SpriteSet[]; map: MapState; setMap: (fn: (m: MapState) => MapState) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [brush, setBrush] = useState<Brush>({ kind: "erase" });
  const [night, setNight] = useState(false);

  const groundSets = sets.filter((s) => s.type === "ground");
  const wallSets = sets.filter((s) => s.type === "wall");
  const items = sets.filter((s) => s.type === "item" || s.type === "stackable").flatMap((s) => s.sprites);

  const lookup = useMemo(() => {
    const bySet = new Map(sets.map((s) => [s.id, s]));
    const byId = new Map<string, Sprite>();
    for (const s of sets) for (const sp of s.sprites) byId.set(sp.id, sp);
    return { bySet, byId };
  }, [sets]);

  // Escolhe um pincel inicial útil quando surgem sets.
  useEffect(() => {
    if (brush.kind === "erase" && groundSets[0]) setBrush({ kind: "ground", setId: groundSets[0].id });
  }, [groundSets.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;

    const spriteByKey = (setId: string, key: string) => lookup.bySet.get(setId)?.sprites.find((s) => s.key === key);

    (async () => {
      const draws: (() => void)[] = [];
      const queue = async (sp: Sprite | undefined, x: number, y: number) => {
        if (!sp) return;
        const img = await loadImage(sp.png);
        // Ancorado no canto inferior direito do tile, como no Tibia: sprites 64×64 sobem para cima-esquerda.
        const dx = (x * TILE - (sp.width - TILE)) * SCALE;
        const dy = (y * TILE - (sp.height - TILE)) * SCALE;
        draws.push(() => ctx.drawImage(img, dx, dy, sp.width * SCALE, sp.height * SCALE));
      };

      // 1) pisos  2) bordas  3) paredes  4) itens — nessa ordem de camadas
      for (let y = 0; y < MAP_H; y++)
        for (let x = 0; x < MAP_W; x++) {
          const g = map.ground[idx(x, y)];
          if (g) await queue(spriteByKey(g, `ground/${(y % 2) * 2 + (x % 2)}`), x, y);
        }
      for (let y = 0; y < MAP_H; y++)
        for (let x = 0; x < MAP_W; x++) {
          const own = map.ground[idx(x, y)];
          const near = new Set<string>();
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              if (!inside(x + dx, y + dy) || (!dx && !dy)) continue;
              const g = map.ground[idx(x + dx, y + dy)];
              if (g && g !== own) near.add(g);
            }
          for (const g of near) {
            const at = (dx: number, dy: number) => inside(x + dx, y + dy) && map.ground[idx(x + dx, y + dy)] === g;
            const keys = bordersForNeighbors({
              n: at(0, -1), s: at(0, 1), e: at(1, 0), w: at(-1, 0),
              ne: at(1, -1), nw: at(-1, -1), se: at(1, 1), sw: at(-1, 1),
            });
            for (const k of keys) await queue(spriteByKey(g, `border/${k}`), x, y);
          }
        }
      for (let y = 0; y < MAP_H; y++)
        for (let x = 0; x < MAP_W; x++) {
          const w = map.wall[idx(x, y)];
          if (!w) continue;
          const piece = resolvePiece(map, x, y, w.piece);
          await queue(spriteByKey(w.setId, `wall/${piece}`), x, y);
        }
      for (let y = 0; y < MAP_H; y++)
        for (let x = 0; x < MAP_W; x++) {
          const it = map.item[idx(x, y)];
          if (it) await queue(lookup.byId.get(it), x, y);
        }

      if (!alive) return;
      ctx.fillStyle = "#0b0c0e";
      ctx.fillRect(0, 0, c.width, c.height);
      for (const d of draws) d();
      if (night) {
        ctx.fillStyle = "rgba(10, 14, 40, 0.55)";
        ctx.fillRect(0, 0, c.width, c.height);
      }
    })();
    return () => {
      alive = false;
    };
  }, [map, lookup, night]);

  const paint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.currentTarget.width / rect.width;
    const x = Math.floor(((e.clientX - rect.left) * sx) / (TILE * SCALE));
    const y = Math.floor(((e.clientY - rect.top) * sx) / (TILE * SCALE));
    if (!inside(x, y)) return;
    const i = idx(x, y);
    setMap((m) => {
      const next: MapState = { ground: [...m.ground], wall: [...m.wall], item: [...m.item] };
      if (brush.kind === "ground") next.ground[i] = brush.setId;
      else if (brush.kind === "wall") {
        const cur = next.wall[i];
        // clicar de novo numa porta do mesmo tipo abre/fecha
        if (cur && cur.setId === brush.setId && brush.piece.startsWith("door_") && cur.piece.replace("_open", "_closed") === brush.piece)
          next.wall[i] = { ...cur, piece: cur.piece.endsWith("_open") ? brush.piece : brush.piece.replace("_closed", "_open") };
        else next.wall[i] = { setId: brush.setId, piece: brush.piece };
      }
      else if (brush.kind === "item") next.item[i] = brush.spriteId;
      else if (next.item[i]) next.item[i] = null;
      else if (next.wall[i]) next.wall[i] = null;
      else next.ground[i] = null;
      return next;
    });
  };

  const isBrush = (b: Brush) => JSON.stringify(b) === JSON.stringify(brush);
  const thumb = (sp: Sprite | undefined) => (sp ? <img className="px" src={sp.png} alt={sp.label} /> : "?");

  return (
    <div className="minimap">
      <canvas
        ref={canvasRef}
        className="px"
        width={MAP_W * TILE * SCALE}
        height={MAP_H * TILE * SCALE}
        style={{ maxWidth: "100%" }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          paint(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && brush.kind !== "item" && !(brush.kind === "wall" && brush.piece.startsWith("door_")) && paint(e)}
      />

      <div className="brushes">
        <div className="tools">
          <button className={`btn small ${brush.kind === "erase" ? "on" : ""}`} onClick={() => setBrush({ kind: "erase" })}>Borracha</button>
          <button className={`btn small ${night ? "on" : ""}`} onClick={() => setNight((n) => !n)}>{night ? "Noite" : "Dia"}</button>
          <button
            className="btn small"
            disabled={brush.kind !== "ground"}
            onClick={() => brush.kind === "ground" && setMap((m) => ({ ...m, ground: m.ground.map(() => brush.setId) }))}
          >
            Preencher com piso
          </button>
          <button className="btn small danger" onClick={() => setMap(() => emptyMap())}>Limpar</button>
        </div>

        <div>
          <p className="section-title">Pisos</p>
          {groundSets.length ? (
            <div className="brush-list">
              {groundSets.map((s) => (
                <button key={s.id} className={`brush ${isBrush({ kind: "ground", setId: s.id }) ? "active" : ""}`} title={s.subject} onClick={() => setBrush({ kind: "ground", setId: s.id })}>
                  {thumb(s.sprites.find((sp) => sp.key === "ground/0"))}
                </button>
              ))}
            </div>
          ) : <p className="hint">Gere um "Piso + bordas" para pintar aqui.</p>}
        </div>

        <div>
          <p className="section-title">Paredes</p>
          {wallSets.length ? wallSets.map((s) => (
            <div key={s.id} style={{ marginBottom: 8 }}>
              <div className="brush-list">
                <button className={`brush ${isBrush({ kind: "wall", setId: s.id, piece: "auto" }) ? "active" : ""}`} title={`${s.subject} — conecta sozinha`} onClick={() => setBrush({ kind: "wall", setId: s.id, piece: "auto" })}>
                  {thumb(s.sprites.find((sp) => sp.key === "wall/corner"))}
                </button>
                {WALL_PIECES.filter((p) => p.key.includes("_") && !p.key.startsWith("door_")).map((p) => (
                  <button key={p.key} className={`brush ${isBrush({ kind: "wall", setId: s.id, piece: p.key }) ? "active" : ""}`} title={p.label} onClick={() => setBrush({ kind: "wall", setId: s.id, piece: p.key })}>
                    {thumb(s.sprites.find((sp) => sp.key === `wall/${p.key}`))}
                  </button>
                ))}
              </div>
              {s.sprites.some((sp) => sp.key.startsWith("wall/door_")) && <div className="brush-list" style={{ marginTop: 6 }}>
                {DOOR_KINDS.map((d) => {
                  const piece = `door_${d.kind}_closed`;
                  return (
                    <button key={piece} className={`brush ${isBrush({ kind: "wall", setId: s.id, piece }) ? "active" : ""}`} title={`${d.label} — clique de novo para abrir/fechar`} onClick={() => setBrush({ kind: "wall", setId: s.id, piece })}>
                      {thumb(s.sprites.find((sp) => sp.key === `wall/${piece}_h`))}
                    </button>
                  );
                })}
              </div>}
              <p className="hint" style={{ margin: "4px 0 0" }}>O primeiro pincel conecta as paredes sozinho; depois vêm janelas, passagens e portas (a porta vira H ou V sozinha; clique nela de novo para abrir/fechar).</p>
            </div>
          )) : <p className="hint">Gere um set de "Paredes".</p>}
        </div>

        <div>
          <p className="section-title">Itens</p>
          {items.length ? (
            <div className="brush-list">
              {items.map((sp) => (
                <button key={sp.id} className={`brush ${isBrush({ kind: "item", spriteId: sp.id }) ? "active" : ""}`} title={sp.label} onClick={() => setBrush({ kind: "item", spriteId: sp.id })}>
                  {thumb(sp)}
                </button>
              ))}
            </div>
          ) : <p className="hint">Gere itens ou empilháveis.</p>}
        </div>
      </div>
    </div>
  );
}
