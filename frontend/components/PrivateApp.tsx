"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Chat from "@/components/Chat";
import type { AskFn } from "@/lib/api";
import { chunkPages } from "@/lib/private/chunk";
import { embedTexts } from "@/lib/private/embed";
import { ACCEPTED, extractPages } from "@/lib/private/extract";
import { MODELS, generate, hasWebGPU, loadEngine } from "@/lib/private/llm";
import {
  NO_EVIDENCE_MESSAGE,
  buildMessages,
  extractCitations,
  hasEnoughEvidence,
  retrievalQuery,
} from "@/lib/private/rag";
import { hybridSearch } from "@/lib/private/search";
import type { StoredChunk } from "@/lib/private/search";
import { StoredDoc, allChunks, deleteDocument, listDocuments, saveDocument } from "@/lib/private/store";

export default function PrivateApp() {
  const [docs, setDocs] = useState<StoredDoc[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [modelId, setModelId] = useState(MODELS[0].id);
  // null cote serveur (pas de navigateur), puis la vraie valeur : evite un ecart d'hydratation
  const gpu = useSyncExternalStore<boolean | null>(
    () => () => {},
    () => hasWebGPU(),
    () => null,
  );
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    listDocuments().then((d) => alive && setDocs(d)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    for (const file of Array.from(files)) {
      try {
        setStatus(`Lecture de ${file.name}…`);
        const chunks = chunkPages(await extractPages(file));
        if (!chunks.length) throw new Error("aucun texte extractible");
        setStatus("Chargement du modèle d'embeddings (une seule fois)…");
        const vectors = await embedTexts(
          chunks.map((c) => c.content),
          (p) => setStatus(`Téléchargement du modèle d'embeddings… ${Math.round(p)} %`),
        );
        const id = crypto.randomUUID();
        const stored: StoredChunk[] = chunks.map((c, i) => ({
          id: crypto.randomUUID(),
          documentId: id,
          filename: file.name,
          page: c.page,
          content: c.content,
          embedding: vectors[i],
        }));
        await saveDocument({ id, filename: file.name, chunks: stored.length }, stored);
        setDocs(await listDocuments());
      } catch (e) {
        setError(`${file.name} : ${(e as Error).message}`);
      }
    }
    setStatus("");
    setBusy(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function remove(id: string) {
    if (!confirm("Supprimer définitivement ce document de ton navigateur ?")) return;
    await deleteDocument(id);
    setDocs(await listDocuments());
  }

  const ask: AskFn = async (question, _conv, h, history) => {
    h.onStart("local");
    const chunks = await allChunks();
    if (!chunks.length) {
      h.onError("Ajoute d'abord un document.");
      return;
    }
    const query = retrievalQuery(question, history);
    const [qvec] = await embedTexts([query]);
    const passages = hybridSearch(chunks, qvec, query);
    if (!hasEnoughEvidence(passages)) {
      h.onToken(NO_EVIDENCE_MESSAGE);
      h.onDone([]);
      return;
    }
    setStatus("Chargement du modèle de langage (premier lancement : plusieurs minutes)…");
    let answer = "";
    try {
      const engine = await loadEngine(modelId, (_t, ratio) =>
        setStatus(`Chargement du modèle de langage… ${Math.round(ratio * 100)} %`),
      );
      setStatus("");
      for await (const token of generate(engine, buildMessages(question, passages, history))) {
        answer += token;
        h.onToken(token);
      }
    } catch {
      setStatus("");
      h.onError("Le modèle n'a pas pu démarrer sur cet appareil. Essaie le modèle plus léger.");
      return;
    }
    h.onDone(extractCitations(answer, passages));
  };

  return (
    <div className="flex h-screen bg-white text-zinc-900">
      <aside className="flex w-72 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50">
        <div className="p-4">
          <Link href="/" className="text-xs text-zinc-500 hover:underline">
            ← Mode Cloud
          </Link>
          <h1 className="mt-1 text-lg font-bold tracking-tight">Mode Privé</h1>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600">
            Tes documents et tes questions ne quittent jamais ce navigateur : lecture, vecteurs,
            recherche et IA tournent sur ton appareil. Seuls les modèles et les moteurs d&apos;IA
            sont téléchargés (depuis Hugging Face et jsDelivr), une fois, puis gardés en cache.
          </p>
        </div>

        {gpu === false && (
          <p className="mx-3 mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-200">
            WebGPU n&apos;est pas disponible ici. Utilise Chrome ou Edge récent sur ordinateur pour
            poser des questions.
          </p>
        )}

        <div className="px-3">
          <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
            Modèle de langage
          </label>
          <select
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm"
          >
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto border-t border-zinc-200 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Documents</p>
            <button
              onClick={() => fileInput.current?.click()}
              disabled={busy}
              className="text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50"
            >
              + Ajouter
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPTED}
              className="hidden"
              onChange={(e) => onFiles(e.target.files)}
            />
          </div>
          <ul className="space-y-1">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate" title={d.filename}>
                  {d.filename}
                </span>
                <button
                  onClick={() => remove(d.id)}
                  className="text-zinc-400 hover:text-red-600"
                  title="Supprimer"
                >
                  ✕
                </button>
              </li>
            ))}
            {docs.length === 0 && <li className="text-xs text-zinc-400">Aucun document</li>}
          </ul>
          {status && <p className="mt-3 text-xs text-indigo-700">{status}</p>}
          {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <Chat
          ask={ask}
          disabledReason={gpu === false ? "WebGPU indisponible sur cet appareil" : undefined}
        />
      </main>
    </div>
  );
}
