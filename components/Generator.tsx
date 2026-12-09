"use client";
import { useRef, useState } from "react";
import { fileToDataUrl, shrinkDataUrl } from "@/lib/client/canvas";
import { STYLES, getStyle } from "@/lib/styles";
import { TEMPLATES } from "@/lib/templates";
import type { GenerateRequest, GenerateResponse, SpriteSet, SpriteType } from "@/lib/types";

const TYPE_ORDER: SpriteType[] = ["item", "stackable", "ground", "wall", "outfit"];

const PLACEHOLDERS: Record<SpriteType, string> = {
  item: "ex.: espada de ferro com cabo de couro",
  stackable: "ex.: moedas de ouro",
  ground: "ex.: grama alta, terra batida, pedra de calçamento",
  wall: "ex.: pedra cinza de castelo",
  outfit: "ex.: mago com manto vermelho de fogo, cavaleiro de armadura dourada",
};

export function Generator({ provider, onGenerated }: { provider: string; onGenerated: (sets: SpriteSet[], warnings: string[]) => void }) {
  const [type, setType] = useState<SpriteType>("item");
  const [styleId, setStyleId] = useState(STYLES[0].id);
  const [subject, setSubject] = useState("");
  const [reference, setReference] = useState<string | null>(null);
  const [referenceMode, setReferenceMode] = useState<"convert" | "inspire">("inspire");
  const [options, setOptions] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const style = getStyle(styleId);

  async function pickFile(file?: File) {
    if (!file || !file.type.startsWith("image/")) return;
    setReference(await shrinkDataUrl(await fileToDataUrl(file)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body: GenerateRequest = {
        type,
        styleId,
        subject,
        reference: reference ?? undefined,
        referenceMode,
        options,
      };
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as GenerateResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || `Erro ${res.status}`);
      onGenerated(json.sets, json.warnings);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const count = type === "item" ? options : type === "ground" ? 16 : TEMPLATES[type].pieces.length;

  return (
    <form onSubmit={submit} style={{ display: "contents" }}>
      <div>
        <p className="section-title">1. O que gerar</p>
        <div className="type-grid">
          {TYPE_ORDER.map((t) => (
            <button type="button" key={t} className={`type-card ${type === t ? "active" : ""}`} onClick={() => setType(t)}>
              <strong>{TEMPLATES[t].name}</strong>
              <span>{TEMPLATES[t].description}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <p className="section-title">2. Estilo</p>
        <select className="select" value={styleId} onChange={(e) => setStyleId(e.target.value)}>
          {STYLES.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <div className="swatches" title="Paleta do estilo: toda sprite é ajustada a estas cores">
          {style.palette.map((c) => (
            <span key={c} className="swatch" style={{ background: c }} />
          ))}
        </div>
      </div>

      <div className="field">
        <p className="section-title">3. Descrição</p>
        <textarea
          className="textarea"
          placeholder={PLACEHOLDERS[type]}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          required
        />
      </div>

      <div className="field">
        <p className="section-title">Referência (opcional)</p>
        {reference ? (
          <div className="ref-preview">
            <img src={reference} alt="Referência" className="checker" />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="segmented">
                <button type="button" className={referenceMode === "inspire" ? "active" : ""} onClick={() => setReferenceMode("inspire")}>Inspirar</button>
                <button type="button" className={referenceMode === "convert" ? "active" : ""} onClick={() => setReferenceMode("convert")}>Converter</button>
              </div>
              <button type="button" className="btn small" onClick={() => setReference(null)}>Remover</button>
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
      </div>

      {type === "item" && (
        <div className="field">
          <p className="section-title">Opções por geração</p>
          <div className="segmented">
            {[1, 2, 4].map((n) => (
              <button type="button" key={n} className={options === n ? "active" : ""} onClick={() => setOptions(n)}>{n}</button>
            ))}
          </div>
        </div>
      )}

      <div className="field">
        <button className="btn primary" disabled={busy || !subject.trim()}>
          {busy ? <><span className="spinner" /> Gerando…</> : `Gerar ${count} sprite${count > 1 ? "s" : ""}`}
        </button>
        <span className="hint">
          Modelo: <span className="badge">{provider}</span>
          {provider === "mock" && " — sprites de teste, sem IA. Configure .env.local para usar a API."}
        </span>
        {error && <span className="error">{error}</span>}
      </div>
    </form>
  );
}
