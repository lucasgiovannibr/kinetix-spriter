"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Create } from "@/components/Create";
import { Editor } from "@/components/Editor";
import { Inspector } from "@/components/Inspector";
import { Library } from "@/components/Library";
import { MiniMap, emptyMap, type MapState } from "@/components/MiniMap";
import type { CardActions } from "@/components/SpriteCard";
import { downloadSprite } from "@/lib/client/export";
import { usePersistentState, useStoredState, uid } from "@/lib/client/store";
import { DEFAULT_DRAFT, PREVIEW_BG, setTitle, type Draft, type Job } from "@/lib/client/ui";
import type { GenerateRequest, GenerateResponse, Sprite, SpriteSet } from "@/lib/types";

type View = "create" | "library" | "editor" | "map";

interface Status {
  provider: string;
  model?: string;
  online: boolean;
  gpu?: string;
}

const NAV: { id: View; label: string; key: string }[] = [
  { id: "create", label: "Criar", key: "1" },
  { id: "library", label: "Biblioteca", key: "2" },
  { id: "editor", label: "Editor", key: "3" },
  { id: "map", label: "Mini-mapa", key: "4" },
];

export default function Home() {
  const [sets, setSets, ready] = useStoredState<SpriteSet[]>("tss.sets.v1", []);
  const [map, setMap] = usePersistentState<MapState>("tss.map.v1", emptyMap());
  const [savedDraft, setSavedDraft] = usePersistentState<Draft>("tss.draft.v2", DEFAULT_DRAFT);
  const [reference, setReference] = useState<string | null>(null);
  const [bgId, setBgId] = usePersistentState("tss.bg.v1", "checker");
  const [view, setView] = useState<View>("create");
  const [selected, setSelected] = useState<{ setId: string; spriteId: string } | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // o rascunho persiste; a imagem de referência fica só em memória (pode ser grande)
  const draft: Draft = { ...DEFAULT_DRAFT, ...savedDraft, reference };
  const setDraft = useCallback(
    (fn: (d: Draft) => Draft) => {
      setSavedDraft((prev) => {
        const next = fn({ ...DEFAULT_DRAFT, ...prev, reference });
        if (next.reference !== reference) setReference(next.reference ?? null);
        const { reference: _r, ...rest } = next; // eslint-disable-line @typescript-eslint/no-unused-vars
        return { ...rest, reference: null };
      });
    },
    [reference, setSavedDraft],
  );

  const notify = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  };

  // status do ComfyUI (a cada 20 s)
  useEffect(() => {
    const load = () =>
      fetch("/api/generate")
        .then((r) => r.json())
        .then(setStatus)
        .catch(() => setStatus({ provider: "?", online: false }));
    load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, []);

  // ---------- fila de geração: um pedido por vez (o ComfyUI local é serial) ----------
  const running = jobs.find((j) => j.status === "running");
  const nextQueued = jobs.find((j) => j.status === "queued");
  useEffect(() => {
    if (running || !nextQueued) return;
    const job = nextQueued;
    const startedAt = Date.now();
    setJobs((js) => js.map((j) => (j.id === job.id ? { ...j, status: "running", startedAt } : j)));
    (async () => {
      try {
        const res = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(job.request) });
        const json = (await res.json()) as GenerateResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || `Erro ${res.status}`);
        const elapsedMs = Date.now() - startedAt;
        const { reference: _ref, ...request } = job.request; // eslint-disable-line @typescript-eslint/no-unused-vars
        const newSets = json.sets.map((s) => ({ ...s, request, elapsedMs }));
        setSets((prev) => [...newSets, ...prev]);
        setJobs((js) => js.map((j) => (j.id === job.id ? { ...j, status: "done", finishedAt: Date.now(), warnings: json.warnings, setIds: newSets.map((s) => s.id) } : j)));
        const first = newSets[0]?.sprites[0];
        if (first) setSelected({ setId: newSets[0].id, spriteId: first.id });
        notify(`Pronto: ${job.request.subject}`);
      } catch (e) {
        setJobs((js) => js.map((j) => (j.id === job.id ? { ...j, status: "error", finishedAt: Date.now(), error: (e as Error).message } : j)));
      }
    })();
  }, [running, nextQueued, setSets]); // eslint-disable-line react-hooks/exhaustive-deps

  // título da aba mostra o andamento (dá para acompanhar de outra aba)
  const pending = jobs.filter((j) => j.status === "queued" || j.status === "running").length;
  useEffect(() => {
    document.title = pending ? `(${pending}) Gerando… · Tibia Sprite Studio` : "Tibia Sprite Studio";
  }, [pending]);

  const enqueue = (request: GenerateRequest) => {
    setJobs((js) => [...js, { id: uid(), request, status: "queued", createdAt: Date.now() }]);
    setView("create");
  };

  const enqueueDraft = () => {
    const { reference: ref, ...d } = draft;
    enqueue({
      type: d.type,
      styleId: d.styleId,
      subject: d.subject.trim(),
      reference: ref ?? undefined,
      referenceMode: d.referenceMode,
      options: d.options,
      look: d.look,
      fast: d.fast,
    });
  };

  // ---------- seleção e ações ----------
  const findSet = (spriteId: string) => sets.find((s) => s.sprites.some((x) => x.id === spriteId));
  const selSet = sets.find((s) => s.id === selected?.setId);
  const selSprite = selSet?.sprites.find((s) => s.id === selected?.spriteId);

  const updateSprite = (spriteId: string, fn: (s: Sprite) => Sprite) =>
    setSets((prev) => prev.map((set) => (set.sprites.some((x) => x.id === spriteId) ? { ...set, sprites: set.sprites.map((x) => (x.id === spriteId ? fn(x) : x)) } : set)));

  const actions: CardActions = {
    onSelect: (s) => {
      const set = findSet(s.id);
      if (set) setSelected({ setId: set.id, spriteId: s.id });
    },
    onEdit: (s) => {
      const set = findSet(s.id);
      if (set) setSelected({ setId: set.id, spriteId: s.id });
      setView("editor");
    },
    onFavorite: (s) => updateSprite(s.id, (x) => ({ ...x, favorite: !x.favorite })),
    onDownload: (s) => {
      const set = findSet(s.id);
      if (set) downloadSprite(set, s);
    },
    onReference: (s) => {
      const set = findSet(s.id);
      setDraft((d) => ({ ...d, reference: s.png, referenceMode: "inspire", subject: set?.subject ?? d.subject, type: set?.type ?? d.type, styleId: set?.styleId ?? d.styleId }));
      setView("create");
      notify("Sprite usada como referência: ajuste a descrição e gere variações");
    },
  };

  const copySprite = async (s: Sprite) => {
    try {
      const blob = await (await fetch(s.png)).blob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      notify("PNG copiado para a área de transferência");
    } catch {
      notify("O navegador não deixou copiar a imagem");
    }
  };

  const regenerate = (set: SpriteSet) => {
    enqueue(set.request ?? { type: set.type, styleId: set.styleId, subject: set.subject, options: 4 });
    notify(`Na fila: ${setTitle(set)}`);
  };

  const deleteSprite = (set: SpriteSet, s: Sprite) => {
    setSets((prev) => prev.map((x) => (x.id === set.id ? { ...x, sprites: x.sprites.filter((y) => y.id !== s.id) } : x)).filter((x) => x.sprites.length));
    if (selected?.spriteId === s.id) setSelected(null);
    notify("Sprite excluída");
  };

  // resultados mostrados no Criar: os desta sessão; sem nenhum, os 2 últimos sets
  const results = useMemo(() => {
    const ids = jobs.flatMap((j) => j.setIds ?? []).reverse();
    const mine = ids.map((id) => sets.find((s) => s.id === id)).filter(Boolean) as SpriteSet[];
    return mine.length ? mine : jobs.length ? [] : sets.slice(0, 2);
  }, [jobs, sets]);

  const recent = useMemo(() => [...new Set(sets.map((s) => s.subject))].slice(0, 6), [sets]);
  const bg = PREVIEW_BG.find((b) => b.id === bgId)?.css ?? "";
  const totalSprites = sets.reduce((n, s) => n + s.sprites.length, 0);

  // atalhos 1–4 trocam de tela (fora de campos de texto)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = NAV.find((x) => x.key === e.key);
      if (n && view !== "editor") setView(n.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view]);

  return (
    <div className="shell">
      <header className="header">
        <div className="brand">
          <div className="brand-mark">TS</div>
          <div>
            <h1>Tibia Sprite Studio</h1>
            <small>Sprites de Tibia com IA local</small>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((n) => (
            <button key={n.id} className={`nav-tab ${view === n.id ? "active" : ""}`} onClick={() => setView(n.id)} aria-label={n.label} title={`${n.label} (atalho: ${n.key})`}>
              {n.label}
              {n.id === "create" && pending > 0 && <span className="count">{pending}</span>}
              {n.id === "library" && <span className="count muted">{sets.length}</span>}
            </button>
          ))}
        </nav>
        <span className="spacer" />
        <div className="status" title={status?.model ?? ""}>
          <span className={`dot ${status?.online ? "on" : "off"}`} />
          {status ? (
            <span>
              {status.provider === "comfy" ? "ComfyUI" : status.provider} {status.online ? "online" : "offline"}
              {status.gpu ? <span className="muted"> · {status.gpu.replace("NVIDIA GeForce ", "")}</span> : null}
            </span>
          ) : (
            <span className="muted">verificando…</span>
          )}
        </div>
        <div className="hint">{totalSprites} sprites</div>
      </header>

      <main className={`body view-${view}`}>
        {!ready ? (
          <div className="hero"><span className="spinner" /></div>
        ) : (
          <>
            {view === "create" && (
              <Create
                draft={draft}
                setDraft={setDraft}
                jobs={jobs}
                results={results}
                recent={recent}
                bg={bg}
                selectedId={selected?.spriteId}
                actions={actions}
                onEnqueue={enqueueDraft}
                onCancel={(id) => setJobs((js) => js.filter((j) => j.id !== id))}
                onClearDone={() => setJobs((js) => js.filter((j) => j.status === "queued" || j.status === "running"))}
              />
            )}
            {view === "library" && (
              <div className="lib-layout">
                <Library
                  sets={sets}
                  selectedId={selected?.spriteId}
                  bg={bg}
                  actions={actions}
                  onRename={(id, name) => setSets((prev) => prev.map((s) => (s.id === id ? { ...s, name: name.trim() || undefined } : s)))}
                  onFavoriteSet={(id) => setSets((prev) => prev.map((s) => (s.id === id ? { ...s, favorite: !s.favorite } : s)))}
                  onRegenerate={regenerate}
                  onDeleteSet={(id) => {
                    setSets((prev) => prev.filter((s) => s.id !== id));
                    if (selected?.setId === id) setSelected(null);
                    notify("Set excluído");
                  }}
                  onGoCreate={() => setView("create")}
                />
                <Inspector
                  set={selSet}
                  sprite={selSprite}
                  bgId={bgId}
                  setBgId={setBgId}
                  actions={actions}
                  onCopy={copySprite}
                  onRegenerate={regenerate}
                  onDeleteSprite={deleteSprite}
                />
              </div>
            )}
            {view === "editor" && (
              <Editor
                set={selSet}
                sprite={selSprite}
                onBack={() => setView("library")}
                onSave={(png, validation) => selSprite && updateSprite(selSprite.id, (s) => ({ ...s, png, validation }))}
              />
            )}
            {view === "map" && <MiniMap sets={sets} map={map} setMap={(fn) => setMap(fn)} />}
          </>
        )}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
