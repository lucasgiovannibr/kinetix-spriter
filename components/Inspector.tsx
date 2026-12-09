"use client";
import { useEffect, useState } from "react";
import { dataUrlToRGBA } from "@/lib/client/canvas";
import { groupSprites, PREVIEW_BG, setTitle, timeAgo } from "@/lib/client/ui";
import { specById } from "@/lib/spec";
import { getStyle } from "@/lib/styles";
import { TEMPLATES } from "@/lib/templates";
import type { Sprite, SpriteSet } from "@/lib/types";
import type { CardActions } from "./SpriteCard";

/** Cores distintas e % de pixels ocupados, calculados no navegador. */
function useStats(sprite?: Sprite) {
  const [stats, setStats] = useState<{ colors: number; fill: number } | null>(null);
  useEffect(() => {
    if (!sprite) return;
    let alive = true;
    dataUrlToRGBA(sprite.png).then((img) => {
      const seen = new Set<number>();
      let op = 0;
      for (let i = 0; i < img.data.length; i += 4)
        if (img.data[i + 3]) ((op += 1), seen.add((img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2]));
      if (alive) setStats({ colors: seen.size, fill: Math.round((op * 100) / (img.w * img.h)) });
    });
    return () => {
      alive = false;
    };
  }, [sprite?.png]); // eslint-disable-line react-hooks/exhaustive-deps
  return stats;
}

export function Inspector({
  set,
  sprite,
  bgId,
  setBgId,
  actions,
  onCopy,
  onRegenerate,
  onDeleteSprite,
}: {
  set?: SpriteSet;
  sprite?: Sprite;
  bgId: string;
  setBgId: (id: string) => void;
  actions: CardActions;
  onCopy: (s: Sprite) => void;
  onRegenerate: (set: SpriteSet) => void;
  onDeleteSprite: (set: SpriteSet, s: Sprite) => void;
}) {
  const [zoom, setZoom] = useState(4);
  const stats = useStats(sprite);
  if (!set || !sprite) {
    return (
      <aside className="inspector panel empty-insp">
        <p>Clique numa sprite para ver os detalhes.</p>
        <p className="hint">Duplo clique abre no editor.</p>
      </aside>
    );
  }
  const bg = PREVIEW_BG.find((b) => b.id === bgId)?.css ?? "";
  const group = groupSprites(set).find((g) => [g.big?.id, g.small?.id, g.main.id].includes(sprite.id));
  const twin = group && (sprite.id === group.big?.id ? group.small : group.big);
  const fit = Math.max(1, Math.min(zoom, Math.floor(256 / Math.max(sprite.width, sprite.height))));
  const v = sprite.validation;
  const warnings = [...(v.style?.warnings ?? []), ...(v.shape?.warnings ?? [])];
  const spec = specById(sprite.specId);

  return (
    <aside className="inspector panel">
      <div className="insp-head">
        <div>
          <div className="insp-title">{setTitle(set)}</div>
          <div className="hint">{sprite.label}</div>
        </div>
        <button className={`icon-btn ${sprite.favorite ? "on" : ""}`} title="Favoritar" onClick={() => actions.onFavorite(sprite)}>★</button>
      </div>

      <div className={`insp-stage ${bg ? "" : "checker"}`} style={bg ? { background: bg } : undefined}>
        {sprite.frames ? (
          <span
            className="px anim"
            style={{ backgroundImage: `url(${sprite.png})`, ["--n" as string]: sprite.frames, animationDuration: `${sprite.frames / (sprite.fps ?? 9)}s`, width: (sprite.width / sprite.frames) * fit, height: sprite.height * fit }}
          />
        ) : (
          <img className="px" src={sprite.png} alt="" style={{ width: sprite.width * fit, height: sprite.height * fit }} />
        )}
      </div>

      <div className="insp-controls">
        <div className="bg-swatches">
          {PREVIEW_BG.map((b) => (
            <button key={b.id} className={`bg-sw ${b.id === bgId ? "active" : ""} ${b.css ? "" : "checker"}`} style={b.css ? { background: b.css } : undefined} title={b.name} onClick={() => setBgId(b.id)} />
          ))}
        </div>
        <div className="zoom">
          <button className="icon-btn" onClick={() => setZoom((z) => Math.max(1, z - 1))}>−</button>
          <span>{fit}×</span>
          <button className="icon-btn" onClick={() => setZoom((z) => Math.min(8, z + 1))}>+</button>
        </div>
      </div>

      <div className="insp-real">
        <span className="hint">Tamanho real:</span>
        <span className="real-row" style={bg ? { background: bg } : undefined}>
          <img className="px" src={sprite.png} alt="" style={{ width: sprite.frames ? sprite.width / sprite.frames : sprite.width, height: sprite.height, objectFit: "cover", objectPosition: "left" }} />
          {twin && <img className="px" src={twin.png} alt="" style={{ width: twin.width, height: twin.height }} />}
        </span>
      </div>

      <dl className="facts">
        <dt>Tamanho</dt><dd>{sprite.width}×{sprite.height}{sprite.frames ? ` · ${sprite.frames} quadros` : ""}</dd>
        <dt>Cores</dt><dd>{stats?.colors ?? "…"}</dd>
        <dt>Ocupação</dt><dd>{stats ? `${stats.fill}%` : "…"}</dd>
        <dt>Tipo</dt><dd>{TEMPLATES[set.type].name}{spec ? ` · ${spec.label}` : ""}</dd>
        <dt>Tema</dt><dd>{getStyle(set.styleId).name}</dd>
        <dt>Gerado</dt><dd>há {timeAgo(set.createdAt)} · {set.provider.replace(/^comfy:/, "")}</dd>
      </dl>

      <div className="checks">
        {v.ok ? <div className="ok-line">✓ Tamanho, transparência e paleta corretos</div> : v.issues.map((i) => <div key={i} className="bad-line">✕ {i}</div>)}
        {warnings.length === 0 ? (
          <div className="ok-line">✓ Dentro do medido no cliente</div>
        ) : (
          <details>
            <summary className="warn-line">{warnings.length} aviso(s) de estilo/forma</summary>
            <ul className="issues">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          </details>
        )}
      </div>

      <div className="insp-actions">
        <button className="btn primary" onClick={() => actions.onEdit(sprite)}>✎ Editar</button>
        <button className="btn" onClick={() => actions.onDownload(sprite)}>⤓ Baixar PNG</button>
        <button className="btn" onClick={() => onCopy(sprite)}>⧉ Copiar</button>
        <button className="btn" onClick={() => actions.onReference(sprite)} title="Abre o Criar com esta sprite como referência">↻ Variações</button>
        <button className="btn" onClick={() => onRegenerate(set)} title="Mesmo pedido, novas opções">⟳ Gerar de novo</button>
        <button className="btn danger" onClick={() => onDeleteSprite(set, sprite)}>🗑 Excluir</button>
      </div>
    </aside>
  );
}
