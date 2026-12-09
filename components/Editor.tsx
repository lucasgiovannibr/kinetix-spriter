"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { dataUrlToRGBA, rgbaToDataUrl } from "@/lib/client/canvas";
import { cloneImage, getPx, luminance, setPx, type RGBA } from "@/lib/pixel/image";
import { validateSprite } from "@/lib/pixel/postprocess";
import { specById } from "@/lib/spec";
import { getStyle, hexToRgb } from "@/lib/styles";
import type { Sprite, SpriteSet, ValidationResult } from "@/lib/types";

type Tool = "pencil" | "eraser" | "fill" | "picker";

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: "pencil", label: "Lápis", key: "b" },
  { id: "eraser", label: "Borracha", key: "e" },
  { id: "fill", label: "Balde", key: "g" },
  { id: "picker", label: "Conta-gotas", key: "i" },
];

export function Editor({
  set,
  sprite,
  onSave,
  onBack,
}: {
  set: SpriteSet | undefined;
  sprite: Sprite | undefined;
  onSave: (png: string, validation: ValidationResult) => void;
  onBack?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<RGBA | null>(null);
  const undo = useRef<RGBA[]>([]);
  const redo = useRef<RGBA[]>([]);
  // cores que a sprite já tinha ao abrir: a conversão fiel (processOnGrid) usa as cores da própria
  // imagem da IA, então só a paleta do estilo dava "pixels fora da paleta" em toda sprite nova
  const ownColors = useRef<[number, number, number][]>([]);
  const [version, setVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [tool, setTool] = useState<Tool>("pencil");
  const [grid, setGrid] = useState(true);
  const style = getStyle(set?.styleId ?? "");
  const [color, setColor] = useState(style.palette[3] ?? "#ffffff");
  const [preview, setPreview] = useState<string | null>(null);
  const [zoomStep, setZoomStep] = useState(0);
  const [spriteColors, setSpriteColors] = useState<string[]>([]);
  const [hover, setHover] = useState<[number, number] | null>(null);

  const fitZoom = sprite ? Math.max(4, Math.floor(512 / Math.max(sprite.width, sprite.height))) : 16;
  const zoom = Math.max(2, fitZoom + zoomStep * Math.max(1, Math.round(fitZoom / 4)));

  useEffect(() => {
    if (!sprite) return;
    let alive = true;
    dataUrlToRGBA(sprite.png).then((img) => {
      if (!alive) return;
      imgRef.current = img;
      const seen = new Map<number, [number, number, number]>();
      for (let i = 0; i < img.data.length; i += 4)
        if (img.data[i + 3]) seen.set((img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2], [img.data[i], img.data[i + 1], img.data[i + 2]]);
      ownColors.current = [...seen.values()];
      // cores da própria sprite, da mais escura para a mais clara (a IA não usa a paleta do estilo)
      const hex = (c: [number, number, number]) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      const counts = new Map<number, number>();
      for (let i = 0; i < img.data.length; i += 4)
        if (img.data[i + 3]) {
          const k = (img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2];
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
      setSpriteColors(
        [...seen.entries()]
          .sort((a, b) => (counts.get(b[0]) ?? 0) - (counts.get(a[0]) ?? 0))
          .slice(0, 48)
          .map(([, c]) => c)
          .sort((a, b) => luminance(a) - luminance(b))
          .map(hex),
      );
      undo.current = [];
      redo.current = [];
      setDirty(false);
      setVersion((v) => v + 1);
    });
    return () => {
      alive = false;
    };
  }, [sprite?.id, sprite?.png]); // eslint-disable-line react-hooks/exhaustive-deps

  // Desenho do canvas ampliado + prévia em tamanho real.
  useEffect(() => {
    const img = imgRef.current;
    const c = canvasRef.current;
    if (!img || !c) return;
    c.width = img.w * zoom;
    c.height = img.h * zoom;
    const ctx = c.getContext("2d")!;
    for (let y = 0; y < img.h * 2; y++)
      for (let x = 0; x < img.w * 2; x++) {
        ctx.fillStyle = (x + y) % 2 ? "#34373f" : "#2b2e35";
        ctx.fillRect((x * zoom) / 2, (y * zoom) / 2, zoom / 2, zoom / 2);
      }
    for (let y = 0; y < img.h; y++)
      for (let x = 0; x < img.w; x++) {
        const [r, g, b, a] = getPx(img, x, y);
        if (!a) continue;
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x * zoom, y * zoom, zoom, zoom);
      }
    if (grid) {
      ctx.strokeStyle = "rgba(255,255,255,0.07)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= img.w; i++) {
        ctx.beginPath();
        ctx.moveTo(i * zoom + 0.5, 0);
        ctx.lineTo(i * zoom + 0.5, img.h * zoom);
        ctx.stroke();
      }
      for (let i = 0; i <= img.h; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * zoom + 0.5);
        ctx.lineTo(img.w * zoom, i * zoom + 0.5);
        ctx.stroke();
      }
    }
    setPreview(rgbaToDataUrl(img));
  }, [version, zoom, grid]);

  const snapshot = () => {
    if (!imgRef.current) return;
    undo.current.push(cloneImage(imgRef.current));
    if (undo.current.length > 100) undo.current.shift();
    redo.current = [];
  };

  const changed = () => {
    setDirty(true);
    setVersion((v) => v + 1);
  };

  const undoLast = useCallback(() => {
    const prev = undo.current.pop();
    if (!prev) return;
    if (imgRef.current) redo.current.push(cloneImage(imgRef.current));
    imgRef.current = prev;
    changed();
  }, []);

  const redoLast = useCallback(() => {
    const next = redo.current.pop();
    if (!next) return;
    if (imgRef.current) undo.current.push(cloneImage(imgRef.current));
    imgRef.current = next;
    changed();
  }, []);

  const apply = (x: number, y: number) => {
    const img = imgRef.current;
    if (!img || x < 0 || y < 0 || x >= img.w || y >= img.h) return;
    if (tool === "pencil") {
      const [r, g, b] = hexToRgb(color);
      setPx(img, x, y, r, g, b, 255);
    } else if (tool === "eraser") {
      setPx(img, x, y, 0, 0, 0, 0);
    } else if (tool === "picker") {
      const [r, g, b, a] = getPx(img, x, y);
      if (a) setColor(`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`);
      setTool("pencil");
      return;
    } else if (tool === "fill") {
      const target = getPx(img, x, y).join(",");
      const [r, g, b] = hexToRgb(color);
      if (target === `${r},${g},${b},255`) return;
      const stack = [[x, y]];
      const seen = new Set<number>();
      while (stack.length) {
        const [px, py] = stack.pop()!;
        if (px < 0 || py < 0 || px >= img.w || py >= img.h) continue;
        const k = py * img.w + px;
        if (seen.has(k) || getPx(img, px, py).join(",") !== target) continue;
        seen.add(k);
        setPx(img, px, py, r, g, b, 255);
        stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
      }
    }
    changed();
  };

  const cell = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = e.currentTarget.width / rect.width;
    return [Math.floor(((e.clientX - rect.left) * scale) / zoom), Math.floor(((e.clientY - rect.top) * scale) / zoom)];
  };

  const transform = (fn: (img: RGBA) => RGBA) => {
    if (!imgRef.current) return;
    snapshot();
    imgRef.current = fn(imgRef.current);
    changed();
  };

  const mirror = (axis: "h" | "v") =>
    transform((img) => {
      const out = cloneImage(img);
      for (let y = 0; y < img.h; y++)
        for (let x = 0; x < img.w; x++) {
          const [r, g, b, a] = getPx(img, axis === "h" ? img.w - 1 - x : x, axis === "v" ? img.h - 1 - y : y);
          setPx(out, x, y, r, g, b, a);
        }
      return out;
    });

  const outline = () =>
    transform((img) => {
      const pal = style.palette.map(hexToRgb);
      const dark = pal.reduce((a, b) => (luminance(b) < luminance(a) ? b : a));
      const out = cloneImage(img);
      const op = (x: number, y: number) => x >= 0 && y >= 0 && x < img.w && y < img.h && getPx(img, x, y)[3] > 0;
      for (let y = 0; y < img.h; y++)
        for (let x = 0; x < img.w; x++)
          if (!op(x, y) && (op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1))) setPx(out, x, y, ...dark, 255);
      return out;
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
        e.preventDefault();
        redoLast();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoLast();
        return;
      }
      if (e.key === "+" || e.key === "=") setZoomStep((z) => Math.min(6, z + 1));
      if (e.key === "-") setZoomStep((z) => Math.max(-3, z - 1));
      const t = TOOLS.find((t) => t.key === e.key.toLowerCase());
      if (t) setTool(t.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoLast, redoLast]);

  if (!sprite || !set) {
    return (
      <div className="hero">
        <div className="hero-art">✎</div>
        <h2>Nenhuma sprite aberta</h2>
        <p>Na Biblioteca ou no Criar, dê duplo clique numa sprite (ou use ✎) para editar aqui.</p>
        {onBack && <button className="btn primary" onClick={onBack}>Ir para a Biblioteca</button>}
      </div>
    );
  }

  // tira de andar (8 quadros lado a lado) não é checada; outfit é 64×64 entregue ampliado
  const strip = !!sprite.frames;
  // escala = quadro entregue / quadro do cliente (item livre sai em 64×64 e o cliente mede em 32×32)
  const spec = strip ? undefined : specById(sprite.specId);
  const checkOpts = {
    fullCoverage: sprite.category === "ground",
    kind: strip ? undefined : sprite.category,
    spec,
    scale: sprite.category === "outfit" ? sprite.width / 64 : spec && sprite.width % spec.canvas[0] === 0 ? sprite.width / spec.canvas[0] : 1,
  };

  const save = () => {
    const img = imgRef.current;
    if (!img) return;
    const validation = validateSprite(img, [...style.palette.map(hexToRgb), ...ownColors.current], checkOpts);
    onSave(rgbaToDataUrl(img), validation);
    setDirty(false);
  };

  const live = imgRef.current
    ? validateSprite(imgRef.current, [...style.palette.map(hexToRgb), ...ownColors.current], checkOpts)
    : sprite.validation;

  return (
    <div className="editor">
      <div className="editor-left">
      <div className="editor-bar">
        {onBack && <button className="btn small" onClick={onBack}>← Voltar</button>}
        <span className="hint">{sprite.width}×{sprite.height} · zoom {zoom}×{hover ? ` · x ${hover[0]}, y ${hover[1]}` : ""}</span>
        <span className="spacer" />
        <button className="icon-btn" title="Menos zoom (-)" onClick={() => setZoomStep((z) => Math.max(-3, z - 1))}>−</button>
        <button className="icon-btn" title="Mais zoom (+)" onClick={() => setZoomStep((z) => Math.min(6, z + 1))}>+</button>
      </div>
      <div className="editor-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="px"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            snapshot();
            apply(...(cell(e) as [number, number]));
          }}
          onPointerMove={(e) => {
            setHover(cell(e) as [number, number]);
            if (e.buttons !== 1 || (tool !== "pencil" && tool !== "eraser")) return;
            apply(...(cell(e) as [number, number]));
          }}
          onPointerLeave={() => setHover(null)}
        />
      </div>
      </div>

      <div className="editor-side">
        <div>
          <p className="section-title">{set.subject} · {sprite.label}</p>
          <div className="tools">
            {TOOLS.map((t) => (
              <button key={t.id} className={`btn small ${tool === t.id ? "on" : ""}`} onClick={() => setTool(t.id)} title={`Atalho: ${t.key.toUpperCase()}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="section-title">Cor</p>
          <div className="color-row">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} title="Escolher qualquer cor" />
            <span className="badge">{color}</span>
          </div>
        </div>

        {spriteColors.length > 0 && (
          <div>
            <p className="section-title">Cores da sprite</p>
            <div className="palette-grid small">
              {spriteColors.map((c) => (
                <button key={c} className={color === c ? "active" : ""} style={{ background: c }} onClick={() => setColor(c)} title={c} />
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="section-title">Paleta do estilo</p>
          <div className="palette-grid">
            {style.palette.map((c) => (
              <button key={c} className={color === c ? "active" : ""} style={{ background: c }} onClick={() => setColor(c)} title={c} />
            ))}
          </div>
        </div>

        <div className="tools">
          <button className="btn small" onClick={undoLast}>↶ Desfazer</button>
          <button className="btn small" onClick={redoLast}>↷ Refazer</button>
          <button className="btn small" onClick={() => mirror("h")}>Espelhar ↔</button>
          <button className="btn small" onClick={() => mirror("v")}>Espelhar ↕</button>
          <button className="btn small" onClick={outline}>Contorno</button>
          <button className={`btn small ${grid ? "on" : ""}`} onClick={() => setGrid((g) => !g)}>Grade</button>
        </div>

        <div>
          <p className="section-title">Prévia</p>
          <div className="previews">
            {[1, 2, 3].map((s) => (
              <div key={s} className="pv">
                {preview && (
                  <img className="px" src={preview} alt="" style={{ width: sprite.width * s, height: sprite.height * s, background: "#4b6b3a" }} />
                )}
                {s}×
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="section-title">Regras do Tibia</p>
          {live.ok ? <span className="ok-line">✓ Tamanho, transparência e paleta corretos.</span> : (
            <ul className="issues">{live.issues.map((i) => <li key={i}>{i}</li>)}</ul>
          )}
          {live.style && (
            <>
              <p className="section-title">Estilo (comparado com o cliente)</p>
              {live.style.warnings.length ? (
                <ul className="issues style">{live.style.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              ) : (
                <span className="ok-line">✓ Contorno, luz e rampas de cor dentro do medido no Tibia.</span>
              )}
            </>
          )}
          {live.shape && (
            <>
              <p className="section-title">Forma ({specById(live.shape.specId)?.label ?? live.shape.specId})</p>
              {live.shape.warnings.length ? (
                <ul className="issues style">{live.shape.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              ) : (
                <span className="ok-line">
                  ✓ {live.shape.metrics.width}×{live.shape.metrics.height} px, base na linha {live.shape.metrics.baseY}: dentro do medido no cliente.
                </span>
              )}
            </>
          )}
        </div>

        <button className="btn primary" disabled={!dirty} onClick={save}>
          {dirty ? "Salvar alterações" : "Salvo"}
        </button>
      </div>
    </div>
  );
}
