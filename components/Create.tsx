"use client";
import { useEffect, useRef, useState } from "react";
import { fileToDataUrl, shrinkDataUrl } from "@/lib/client/canvas";
import {
  appendChip, CHIPS, estimateMs, fmtClock, groupSprites, LOOKS, randomIdea, setTitle, TYPE_ICON,
  type Draft, type Job,
} from "@/lib/client/ui";
import { AUTO, AUTO_ID, NEUTRAL, STYLES, getStyle, resolveStyle, type StylePreset } from "@/lib/styles";
import { TEMPLATES } from "@/lib/templates";
import { toEnglish, unknownWords } from "@/lib/translate";
import type { SpriteSet, SpriteType } from "@/lib/types";
import { SpriteCard, type CardActions } from "./SpriteCard";

const TYPE_ORDER: SpriteType[] = ["item", "outfit", "ground", "wall", "stackable"];

const PLACEHOLDERS: Record<SpriteType, string> = {
  item: "ex.: espada longa com chamas de fogo e guarda ornamentada",
  stackable: "ex.: moedas de ouro",
  ground: "ex.: grama alta, terra batida, pedra de calçamento",
  wall: "ex.: pedra cinza de castelo",
  outfit: "ex.: mago com manto vermelho de fogo",
};

export function Create({
  draft,
  setDraft,
  jobs,
  results,
  recent,
  bg,
  selectedId,
  actions,
  onEnqueue,
  onCancel,
  onClearDone,
}: {
  draft: Draft;
  setDraft: (fn: (d: Draft) => Draft) => void;
  jobs: Job[];
  results: SpriteSet[];
  recent: string[];
  bg: string;
  selectedId?: string;
  actions: CardActions;
  onEnqueue: () => void;
  onCancel: (id: string) => void;
  onClearDone: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(Date.now());
  const auto = draft.styleId === AUTO_ID;
  // tema que vai de fato para a IA (no Automático, o que a descrição pede)
  const style = resolveStyle(draft.styleId, draft.subject);
  // o que a descrição pede, para o card Automático e o aviso de conflito
  const detected = resolveStyle(AUTO_ID, draft.subject);
  const card = (s: StylePreset, label = s.name) => (
    <button type="button" key={s.id} className={`style-card ${draft.styleId === s.id ? "active" : ""}`} onClick={() => set({ styleId: s.id })}>
      <span className="style-name">{label}</span>
      <span className="style-strip">
        {s.palette.slice(0, 12).map((c) => (
          <i key={c} style={{ background: c }} />
        ))}
      </span>
    </button>
  );
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const active = jobs.filter((j) => j.status === "queued" || j.status === "running");

  useEffect(() => {
    if (!active.length) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [active.length]);

  async function pickFile(file?: File) {
    if (!file || !file.type.startsWith("image/")) return;
    set({ reference: await shrinkDataUrl(await fileToDataUrl(file)) });
  }

  const count = draft.type === "item" ? draft.options : draft.type === "ground" ? 16 : TEMPLATES[draft.type].pieces.length;

  return (
    <div className="create">
      <form
        className="panel create-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.subject.trim()) onEnqueue();
        }}
      >
        <section>
          <p className="section-title">O que criar</p>
          <div className="type-row">
            {TYPE_ORDER.map((t) => (
              <button type="button" key={t} className={`type-pill ${draft.type === t ? "active" : ""}`} onClick={() => set({ type: t })} title={TEMPLATES[t].description}>
                <span className="type-ico">{TYPE_ICON[t]}</span>
                {TEMPLATES[t].name}
              </button>
            ))}
          </div>
          <p className="hint type-desc">{TEMPLATES[draft.type].description}</p>
        </section>

        <section>
          <div className="row-between">
            <p className="section-title">Descrição</p>
            <button type="button" className="link-btn" onClick={() => set({ subject: randomIdea(draft.type, draft.subject) })}>🎲 Surpreenda-me</button>
          </div>
          <textarea
            className="textarea big"
            placeholder={PLACEHOLDERS[draft.type]}
            value={draft.subject}
            onChange={(e) => set({ subject: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && draft.subject.trim()) {
                e.preventDefault();
                onEnqueue();
              }
            }}
          />
          {draft.subject.trim() && (
            <div className="reads-as">
              <span className="hint">A IA vai ler:</span> <code>{toEnglish(draft.subject.trim())}</code>
              {unknownWords(draft.subject).length > 0 && (
                <div className="warn-line">
                  Palavra(s) que ela pode não entender: <b>{unknownWords(draft.subject).join(", ")}</b> — troque por um sinônimo ou escreva em inglês.
                </div>
              )}
            </div>
          )}
          <div className="chips">
            {CHIPS[draft.type].map((c) => (
              <button type="button" key={c.text} className="chip" onClick={() => set({ subject: appendChip(draft.subject, c.text) })}>
                {c.label}
              </button>
            ))}
          </div>
          {recent.length > 0 && (
            <div className="recent">
              <span className="hint">Recentes:</span>
              {recent.map((r) => (
                <button type="button" key={r} className="chip ghost" onClick={() => set({ subject: r })} title="Usar este pedido">
                  {r}
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <p className="section-title">Tema</p>
          <button type="button" className={`style-card style-auto ${auto ? "active" : ""}`} onClick={() => set({ styleId: AUTO_ID })}>
            <span className="style-name">✨ {AUTO.name}</span>
            <span className="hint">
              {!draft.subject.trim()
                ? "Lê a descrição e escolhe o tema sozinho"
                : detected.id === NEUTRAL.id
                  ? "Nenhum tema reconhecido: cores da descrição"
                  : <>Detectado: <b>{detected.name}</b></>}
            </span>
          </button>
          <p className="style-group">Datas comemorativas</p>
          <div className="style-grid">{STYLES.filter((s) => s.seasonal).map((s) => card(s))}</div>
          <p className="style-group">Ambientes</p>
          <div className="style-grid">{STYLES.filter((s) => !s.seasonal).map((s) => card(s))}</div>
          <p className="hint">
            {!auto && style.id !== detected.id && detected.id !== NEUTRAL.id && (
              <span className="warn-line">A descrição parece ser de <b>{detected.name}</b>; o tema escolhido vai mandar nas cores. </span>
            )}
            {style.prompt}
          </p>
        </section>

        {draft.type === "item" && (
          <section className="grid-2">
            <div>
              <p className="section-title">Visual</p>
              <div className="segmented">
                {LOOKS.map((l) => (
                  <button type="button" key={l.id} className={draft.look === l.id ? "active" : ""} onClick={() => set({ look: l.id })} title={l.hint}>
                    {l.name}
                  </button>
                ))}
              </div>
              <p className="hint">{LOOKS.find((l) => l.id === draft.look)?.hint}</p>
            </div>
            <div>
              <p className="section-title">Opções</p>
              <div className="segmented">
                {[1, 2, 4].map((n) => (
                  <button type="button" key={n} className={draft.options === n ? "active" : ""} onClick={() => set({ options: n })}>
                    {n}
                  </button>
                ))}
              </div>
              <label className="toggle" title="Uma geração só com as 4 opções numa prancha 2×2: ~4× mais rápido, com menos detalhe">
                <input type="checkbox" checked={draft.fast} onChange={(e) => set({ fast: e.target.checked })} />
                <span>Modo rápido (prancha 2×2)</span>
              </label>
            </div>
          </section>
        )}

        <section>
          <p className="section-title">Referência (opcional)</p>
          {draft.reference ? (
            <div className="ref-preview">
              <img src={draft.reference} alt="Referência" className="checker px" />
              <div className="ref-side">
                <div className="segmented">
                  <button type="button" className={draft.referenceMode === "inspire" ? "active" : ""} onClick={() => set({ referenceMode: "inspire" })}>Inspirar</button>
                  <button type="button" className={draft.referenceMode === "convert" ? "active" : ""} onClick={() => set({ referenceMode: "convert" })}>Converter</button>
                </div>
                <button type="button" className="btn small" onClick={() => set({ reference: null })}>Remover</button>
              </div>
            </div>
          ) : (
            <div
              className="dropzone"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                pickFile(e.dataTransfer.files[0]);
              }}
            >
              Arraste uma imagem ou clique para escolher
            </div>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
        </section>

        <div className="submit-row">
          <button className="btn primary big" disabled={!draft.subject.trim()}>
            {active.length ? "Adicionar à fila" : "Gerar"} · {count} sprite{count > 1 ? "s" : ""}
          </button>
          <span className="hint">Ctrl+Enter · ~{fmtClock(estimateMs({ ...draft, reference: undefined }))}</span>
        </div>
      </form>

      <div className="stage">
        {jobs.length > 0 && (
          <div className="queue">
            <div className="row-between">
              <p className="section-title">Fila</p>
              {jobs.some((j) => j.status === "done" || j.status === "error") && (
                <button className="link-btn" onClick={onClearDone}>Limpar concluídos</button>
              )}
            </div>
            {jobs.map((j) => {
              const est = estimateMs(j.request);
              const el = j.status === "running" ? now - (j.startedAt ?? now) : (j.finishedAt ?? now) - (j.startedAt ?? j.createdAt);
              const pct = j.status === "running" ? Math.min(95, (el / est) * 100) : j.status === "done" ? 100 : 0;
              return (
                <div key={j.id} className={`job ${j.status}`}>
                  <span className="job-ico">{TYPE_ICON[j.request.type]}</span>
                  <div className="job-main">
                    <div className="job-title">{j.request.subject}</div>
                    <div className="job-meta">
                      {resolveStyle(j.request.styleId, j.request.subject).name}
                      {j.request.type === "item" && ` · ${j.request.options} opç. · ${LOOKS.find((l) => l.id === (j.request.look ?? "rich"))?.name}${j.request.fast ? " · rápido" : ""}`}
                      {" · "}
                      {j.status === "queued" && "na fila"}
                      {j.status === "running" && <>gerando {fmtClock(el)} <span className="muted">/ ~{fmtClock(est)}</span></>}
                      {j.status === "done" && <>pronto em {fmtClock(el)}</>}
                      {j.status === "error" && <span className="err">{j.error}</span>}
                    </div>
                    {(j.status === "running" || j.status === "done") && (
                      <div className="bar"><i style={{ width: `${pct}%` }} /></div>
                    )}
                    {!!j.warnings?.length && <div className="job-warn">{j.warnings.join(" · ")}</div>}
                  </div>
                  {j.status === "queued" && (
                    <button className="icon-btn" title="Tirar da fila" onClick={() => onCancel(j.id)}>✕</button>
                  )}
                  {j.status === "running" && <span className="spinner" />}
                </div>
              );
            })}
          </div>
        )}

        {results.length === 0 && jobs.length === 0 ? (
          <div className="hero">
            <div className="hero-art">⚔</div>
            <h2>Descreva o item e gere</h2>
            <p>
              Cada opção sai em <b>64×64</b> (fiel à arte da IA) e em <b>32×32</b> (tamanho do tile do Tibia).
              Gere várias, favorite as melhores ★ e refine no editor.
            </p>
            <div className="hero-tips">
              <span>🎲 Sem ideia? Use “Surpreenda-me”.</span>
              <span>➕ Você pode enfileirar vários pedidos.</span>
              <span>↻ Use uma sprite como referência para criar variações.</span>
            </div>
          </div>
        ) : (
          results.map((s) => (
            <section key={s.id} className="result">
              <div className="row-between">
                <h3>
                  <span className="type-ico">{TYPE_ICON[s.type]}</span> {setTitle(s)}
                </h3>
                <span className="hint">
                  {getStyle(s.styleId).name}
                  {s.elapsedMs ? ` · ${fmtClock(s.elapsedMs)}` : ""}
                </span>
              </div>
              <div className={`card-grid ${s.type === "item" ? "" : "dense"}`}>
                {groupSprites(s).map((g) => (
                  <SpriteCard key={g.key} group={g} bg={bg} selectedId={selectedId} actions={actions} size={s.type === "item" ? "md" : "sm"} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
