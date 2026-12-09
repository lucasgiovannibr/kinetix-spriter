"use client";
import type { SpriteGroup } from "@/lib/client/ui";
import type { Sprite } from "@/lib/types";

export interface CardActions {
  onSelect: (s: Sprite) => void;
  onEdit: (s: Sprite) => void;
  onFavorite: (s: Sprite) => void;
  onDownload: (s: Sprite) => void;
  onReference: (s: Sprite) => void;
}

function flagOf(s: Sprite) {
  if (!s.validation.ok) return "bad";
  if (s.validation.style?.warnings.length || s.validation.shape?.warnings.length) return "style";
  return "ok";
}

function Px({ s, size, bg }: { s: Sprite; size: number; bg: string }) {
  if (s.frames)
    return (
      <span
        className="px anim"
        role="img"
        aria-label={s.label}
        style={{ backgroundImage: `url(${s.png})`, ["--n" as string]: s.frames, animationDuration: `${s.frames / (s.fps ?? 9)}s`, width: size, height: size }}
      />
    );
  return <img className="px" src={s.png} alt={s.label} style={{ width: size, height: size, background: bg || undefined }} />;
}

/** Uma opção: o par 64×64 + 32×32 (itens) ou uma sprite só (piso, parede, outfit…). */
export function SpriteCard({
  group,
  selectedId,
  bg,
  size = "md",
  actions,
}: {
  group: SpriteGroup;
  selectedId?: string;
  bg: string;
  size?: "sm" | "md" | "lg";
  actions: CardActions;
}) {
  const main = group.main;
  const fav = !!(group.big?.favorite || group.small?.favorite);
  const selected = [group.big?.id, group.small?.id, main.id].includes(selectedId);
  const bigPx = size === "lg" ? 192 : size === "md" ? 128 : 96;
  const isPair = !!(group.big && group.small);
  const single = !isPair;
  // sprites grandes (outfit 128, paredes) cabem no mesmo quadro
  const singleSize = single ? Math.min(bigPx, Math.max(main.width, main.height) * (main.width <= 32 ? 3 : main.width <= 64 ? 2 : 1)) : bigPx;

  return (
    <div className={`card ${selected ? "selected" : ""} ${fav ? "fav" : ""}`} onClick={() => actions.onSelect(main)} onDoubleClick={() => actions.onEdit(main)}>
      <div className={`card-stage ${bg ? "" : "checker"}`} style={bg ? { background: bg } : undefined}>
        {isPair ? (
          <>
            <button className="stage-px" title={group.big!.label} onClick={(e) => (e.stopPropagation(), actions.onSelect(group.big!))}>
              <Px s={group.big!} size={bigPx} bg="" />
              <span className="dim">64</span>
            </button>
            <button className="stage-px" title={group.small!.label} onClick={(e) => (e.stopPropagation(), actions.onSelect(group.small!))}>
              <Px s={group.small!} size={bigPx / 2} bg="" />
              <span className="dim">32</span>
            </button>
          </>
        ) : (
          <span className="stage-px">
            <Px s={main} size={singleSize} bg="" />
          </span>
        )}
        <span className={`flag ${flagOf(main)}`} title={[...main.validation.issues, ...(main.validation.style?.warnings ?? []), ...(main.validation.shape?.warnings ?? [])].join("\n") || "Dentro das regras do Tibia"} />
      </div>
      <div className="card-foot">
        <span className="card-label">{group.label}</span>
        <span className="card-actions" onClick={(e) => e.stopPropagation()}>
          <button className={`icon-btn ${fav ? "on" : ""}`} title={fav ? "Tirar dos favoritos" : "Favoritar"} onClick={() => actions.onFavorite(main)}>★</button>
          <button className="icon-btn" title="Abrir no editor" onClick={() => actions.onEdit(main)}>✎</button>
          <button className="icon-btn" title="Baixar PNG" onClick={() => actions.onDownload(main)}>⤓</button>
          <button className="icon-btn" title="Usar como referência para gerar variações" onClick={() => actions.onReference(main)}>↻</button>
        </span>
      </div>
    </div>
  );
}
