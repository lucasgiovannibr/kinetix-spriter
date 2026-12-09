"use client";
import { useEffect, useRef, useState } from "react";

/** Estado persistido no navegador (só conveniência local: o MVP ainda não tem conta nem banco). */
export function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw));
    } catch {
      /* armazenamento indisponível: segue só em memória */
    }
    loaded.current = true;
  }, [key]);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* cota estourada ou modo privado */
    }
  }, [key, value]);

  return [value, setValue] as const;
}

// ---------- IndexedDB (sem o limite de ~5 MB do localStorage) ----------

const DB = "tibia-sprite-studio";
const STORE = "kv";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => reject(r.error);
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Estado guardado no IndexedDB. Na primeira carga migra o valor antigo do localStorage (mesma chave),
 * que fica lá como cópia de segurança. `ready` diz quando o valor salvo já foi lido.
 */
export function useStoredState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let v: T | undefined = await idbGet<T>(key);
        if (v === undefined) {
          const raw = localStorage.getItem(key);
          if (raw) {
            v = JSON.parse(raw) as T;
            await idbSet(key, v);
          }
        }
        if (alive && v !== undefined) setValue(v);
      } catch {
        /* IndexedDB indisponível: segue só em memória */
      }
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [key]);

  useEffect(() => {
    if (!ready) return;
    idbSet(key, value).catch(() => {});
  }, [key, value, ready]);

  return [value, setValue, ready] as const;
}

export function uid() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}
