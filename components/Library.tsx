"use client";
import { useMemo, useState } from "react";
import { downloadSheet, downloadZip } from "@/lib/client/export";
import { groupSprites, setTitle, timeAgo, TYPE_ICON } from "@/lib/client/ui";
import { NEUTRAL, STYLES, getStyle } from "@/lib/styles";
import { TEMPLATES } from "@/lib/templates";
import type { SpriteSet, SpriteType } from "@/lib/types";
import { SpriteCard, type CardActions } from "./SpriteCard";

type Sort = "new" | "old" | "name";

export function Library({
  sets,
  selectedId,
  bg,
  actions,
  onRename,
  onFavoriteSet,
  onRegenerate,
  onDeleteSet,
  onGoCreate,
}: {
  sets: SpriteSet[];
  selectedId?: string;
  bg: string;
  actions: CardActions;
  onRename: (id: string, name: string) => void;
  onFavoriteSet: (id: string) => void;
  onRegenerate: (set: SpriteSet) => void;
  onDeleteSet: (id: string) => void;
  onGoCreate: () => void;
}) {
  const [q, setQ] = useState("");
  const [type, setType] = useState<SpriteType | "all">("all");
  const [styleId, setStyleId] = useState("all");
  const [favOnly, setFavOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("new");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = sets.filter((s) => {
      if (type !== "all" && s.type !== type) return false;
      if (styleId !== "all" && s.styleId !== styleId) return false;
      if (favOnly && !s.favorite && !s.sprites.some((x) => x.favorite)) return false;
      const hay = `${setTitle(s)} ${s.subject}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    if (sort === "old") list.sort((a, b) => a.createdAt - b.createdAt);
    else if (sort === "name") list.sort((a, b) => setTitle(a).localeCompare(setTitle(b)));
    else list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  }, [sets, q, type, styleId, favOnly, sort]);

  const chosen = checked.size ? sets.filter((s) => checked.has(s.id)) : shown;
  const favCount = sets.reduce((n, s) => n + s.sprites.filter((x) => x.favorite).length, 0);

  const toggle = (id: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  // exporta só as favoritas, como sets enxutos
  const favoritesAsSets = () =>
    sets
      .map((s) => ({ ...s, sprites: s.sprites.filter((x) => x.favorite) }))
      .filter((s) => s.sprites.length);

  if (!sets.length) {
    return (
      <div className="hero">
        <div className="hero-art">▦</div>
        <h2>Biblioteca vazia</h2>
        <p>Tudo o que você gerar fica guardado aqui, no seu navegador.</p>
        <button className="btn primary" onClick={onGoCreate}>Criar a primeira sprite</button>
      </div>
    );
  }

  return (
    <div className="library">
      <div className="filters panel">
        <input className="input search" placeholder="Buscar… (ex.: espada fogo)" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" value={type} onChange={(e) => setType(e.target.value as SpriteType | "all")}>
          <option value="all">Todos os tipos</option>
          {(Object.keys(TEMPLATES) as SpriteType[]).map((t) => (
            <option key={t} value={t}>{TEMPLATES[t].name}</option>
          ))}
        </select>
        <select className="select" value={styleId} onChange={(e) => setStyleId(e.target.value)}>
          <option value="all">Todos os temas</option>
          {[...STYLES, NEUTRAL].map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="new">Mais recentes</option>
          <option value="old">Mais antigos</option>
          <option value="name">Nome</option>
        </select>
        <button className={`btn ${favOnly ? "on" : ""}`} onClick={() => setFavOnly((f) => !f)}>★ Favoritos {favCount ? `(${favCount})` : ""}</button>
      </div>

      <div className="toolbar">
        <span className="hint">
          {shown.length} de {sets.length} sets
          {checked.size ? ` · ${checked.size} marcado(s)` : ""}
        </span>
        <span className="spacer" />
        {checked.size > 0 && <button className="link-btn" onClick={() => setChecked(new Set())}>Desmarcar</button>}
        <button className="btn" disabled={!!busy || !favCount} onClick={() => run("fav", () => downloadZip(favoritesAsSets()))}>
          {busy === "fav" ? <span className="spinner" /> : "★"} ZIP das favoritas
        </button>
        <button className="btn" disabled={!!busy || !chosen.length} onClick={() => run("sheet", () => downloadSheet(chosen))}>
          {busy === "sheet" ? <span className="spinner" /> : null} Sprite sheet + JSON
        </button>
        <button className="btn primary" disabled={!!busy || !chosen.length} onClick={() => run("zip", () => downloadZip(chosen))}>
          {busy === "zip" ? <span className="spinner" /> : null} Exportar ZIP {checked.size ? "(marcados)" : "(filtrados)"}
        </button>
      </div>

      {shown.length === 0 && <div className="empty">Nada encontrado com esses filtros.</div>}

      {shown.map((set) => {
        const open = !collapsed.has(set.id);
        return (
          <section key={set.id} className={`set panel ${checked.has(set.id) ? "checked" : ""}`}>
            <div className="set-head">
              <input type="checkbox" checked={checked.has(set.id)} onChange={() => toggle(set.id)} aria-label="Marcar set para exportar" />
              <button className="icon-btn" title={open ? "Recolher" : "Expandir"} onClick={() => setCollapsed((c) => { const n = new Set(c); if (n.has(set.id)) n.delete(set.id); else n.add(set.id); return n; })}>
                {open ? "▾" : "▸"}
              </button>
              <span className="type-ico">{TYPE_ICON[set.type]}</span>
              {editing === set.id ? (
                <input
                  className="input rename"
                  autoFocus
                  defaultValue={setTitle(set)}
                  onBlur={(e) => (onRename(set.id, e.target.value), setEditing(null))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    if (e.key === "Escape") setEditing(null);
                  }}
                />
              ) : (
                <h3 onDoubleClick={() => setEditing(set.id)}>{setTitle(set)}</h3>
              )}
              <span className="badge">{TEMPLATES[set.type].name}</span>
              <span className="badge">{getStyle(set.styleId).name}</span>
              {set.request?.look && set.request.look !== "rich" && <span className="badge">{set.request.look}</span>}
              {set.request?.fast && <span className="badge">rápido</span>}
              <span className="hint">há {timeAgo(set.createdAt)}</span>
              <span className="spacer" />
              <button className={`icon-btn ${set.favorite ? "on" : ""}`} title="Favoritar set" onClick={() => onFavoriteSet(set.id)}>★</button>
              <button className="icon-btn" title="Renomear" onClick={() => setEditing(set.id)}>✎</button>
              <button className="icon-btn" title="Gerar de novo (mesmo pedido)" onClick={() => onRegenerate(set)}>⟳</button>
              <button
                className="icon-btn danger"
                title="Excluir set"
                onClick={() => {
                  if (confirm(`Excluir "${setTitle(set)}" e as ${set.sprites.length} sprites dele? Não dá para desfazer.`)) onDeleteSet(set.id);
                }}
              >
                🗑
              </button>
            </div>
            {open && (
              <div className={`card-grid ${set.type === "item" ? "" : "dense"}`}>
                {groupSprites(set).map((g) => (
                  <SpriteCard key={g.key} group={g} bg={bg} selectedId={selectedId} actions={actions} size="sm" />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
