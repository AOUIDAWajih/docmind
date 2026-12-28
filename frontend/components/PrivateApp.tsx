"use client";

import Link from "next/link";
import { type DragEvent, type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import Brand from "@/components/Brand";
import Chat from "@/components/Chat";
import SourceList, { type PendingFile } from "@/components/SourceList";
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
import { type StoredDoc, allChunks, deleteDocument, listDocuments, saveDocument } from "@/lib/private/store";

function Lock({ className = "" }: { className?: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" className={className} aria-hidden>
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export default function PrivateApp() {
  const [docs, setDocs] = useState<StoredDoc[]>([]);
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [progress, setProgress] = useState("");
  const [modelId, setModelId] = useState(MODELS[0].id);
  const [navOpen, setNavOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  // null cote serveur (pas de navigateur), puis la vraie valeur : evite un ecart d'hydratation
  const gpu = useSyncExternalStore<boolean | null>(
    () => () => {},
    () => hasWebGPU(),
    () => null,
  );

  useEffect(() => {
    let alive = true;
    listDocuments().then((d) => alive && setDocs(d)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function add(files: File[]) {
    if (!files.length) return;
    const items = files.map((f) => ({ file: f, key: `${f.name}-${f.size}-${Math.random()}` }));
    setPending((p) => [...p, ...items.map((i) => ({ key: i.key, name: i.file.name, startedAt: Date.now() }))]);
    for (const { file, key } of items) {
      setPending((p) => p.map((x) => (x.key === key ? { ...x, startedAt: Date.now() } : x)));
      try {
        const chunks = chunkPages(await extractPages(file));
        if (!chunks.length) throw new Error("Aucun texte lisible : le fichier est peut-être une image scannée.");
        const vectors = await embedTexts(
          chunks.map((c) => c.content),
          (p) => setProgress(`Téléchargement du modèle de recherche : ${Math.round(p)} %`),
        );
        setProgress("");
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
        setPending((p) => p.filter((x) => x.key !== key));
      } catch (e) {
        setProgress("");
        setPending((p) => p.map((x) => (x.key === key ? { ...x, error: (e as Error).message } : x)));
      }
    }
  }

  async function remove(id: string, filename: string) {
    if (!confirm(`Supprimer « ${filename} » de ce navigateur ?`)) return;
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
    let answer = "";
    try {
      setProgress("Préparation du modèle de langage");
      const engine = await loadEngine(modelId, (_t, ratio) =>
        setProgress(`Téléchargement du modèle de langage : ${Math.round(ratio * 100)} %`),
      );
      setProgress("");
      for await (const token of generate(engine, buildMessages(question, passages, history))) {
        answer += token;
        h.onToken(token);
      }
    } catch {
      setProgress("");
      h.onError("Le modèle n'a pas pu démarrer sur cet appareil. Choisis le modèle plus léger dans le menu.");
      return;
    }
    h.onDone(extractCitations(answer, passages));
  };

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    add(Array.from(e.dataTransfer.files));
  }

  let content: ReactNode;
  if (docs.length === 0) {
    content = (
      <div className="flex flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto w-full max-w-[44rem] px-6 py-16 md:px-10 md:py-24">
          <h1 className="font-serif text-[32px] font-semibold leading-[1.15] tracking-[-0.01em]">
            Tes documents restent ici
          </h1>
          <p className="mt-3 max-w-prose text-[16px] leading-relaxed text-ink-soft">
            En mode Privé, la lecture des fichiers, la recherche et la rédaction des réponses se font sur ton
            appareil. Les documents sont gardés dans ce navigateur jusqu&apos;à ce que tu les supprimes.
          </p>
          <label className="mt-8 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-sealed/35 bg-sealed-tint/40 px-6 py-12 text-center hover:border-sealed focus-within:border-sealed">
            <span className="text-[15px] font-semibold">Dépose tes fichiers ici, ou clique pour les choisir</span>
            <span className="mt-1.5 text-[13px] text-ink-soft">PDF, Word (.docx), texte ou Markdown</span>
            <input
              type="file"
              multiple
              accept={ACCEPTED}
              className="sr-only"
              onChange={(e) => {
                add(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </label>
          <ol className="mt-10 space-y-4 text-[14px] leading-relaxed">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sealed-tint text-[12px] font-bold text-sealed">1</span>
              <span>
                <span className="font-semibold">Premier document :</span>{" "}
                <span className="text-ink-soft">le modèle de recherche (120 Mo) se télécharge une fois, puis reste en cache.</span>
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sealed-tint text-[12px] font-bold text-sealed">2</span>
              <span>
                <span className="font-semibold">Première question :</span>{" "}
                <span className="text-ink-soft">le modèle de langage (1,6 à 2,5 Go) se télécharge à son tour. Compte quelques minutes.</span>
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sealed-tint text-[12px] font-bold text-sealed">3</span>
              <span>
                <span className="font-semibold">Ensuite :</span>{" "}
                <span className="text-ink-soft">tout fonctionne hors ligne, sans rien envoyer à aucun serveur.</span>
              </span>
            </li>
          </ol>
        </div>
      </div>
    );
  } else {
    content = (
      <Chat
        ask={ask}
        disabledReason={gpu === false ? "Ce navigateur ne permet pas de faire tourner le modèle (WebGPU absent)" : undefined}
        empty={
          <div className="pb-10">
            <h2 className="font-serif text-[26px] font-semibold leading-tight tracking-[-0.01em]">Que veux-tu savoir&nbsp;?</h2>
            <p className="mt-3 max-w-prose text-[15px] leading-relaxed text-ink-soft">
              Les réponses viennent de {docs.length === 1 ? "ton document" : `tes ${docs.length} documents`} et sont
              rédigées sur ton appareil. Clique sur un marqueur comme <span className="cite !cursor-default">1</span> pour
              lire le passage d&apos;origine.
            </p>
          </div>
        }
      />
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      {navOpen && (
        <button aria-label="Fermer le menu" onClick={() => setNavOpen(false)} className="fixed inset-0 z-20 bg-ink/20 md:hidden" />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-[17.5rem] shrink-0 flex-col border-r border-rule bg-desk transition-transform duration-200 md:static md:translate-x-0 ${
          navOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="px-5 pt-5">
          <Brand href="/prive" />
        </div>
        <div className="mx-4 mt-5 rounded-lg bg-sealed px-4 py-3.5 text-paper">
          <p className="flex items-center gap-2 text-[14px] font-semibold">
            <Lock /> Mode Privé
          </p>
          <p className="mt-1 text-[12.5px] leading-snug text-paper/85">
            Rien ne quitte cet appareil : ni tes documents, ni tes questions.
          </p>
        </div>

        <div className="mt-6 flex-1 space-y-7 overflow-y-auto px-4 pb-6">
          <SourceList
            docs={docs.map((d) => ({ id: d.id, filename: d.filename, detail: `${d.chunks} passages` }))}
            pending={pending}
            accept={ACCEPTED}
            onAdd={add}
            onRemove={remove}
            onDismiss={(key) => setPending((p) => p.filter((x) => x.key !== key))}
          />

          <section>
            <label htmlFor="model" className="block px-1 text-[13px] font-semibold">
              Modèle de langage
            </label>
            <select
              id="model"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              className="mt-2 h-10 w-full rounded-md border border-rule bg-paper px-2.5 text-[13px] outline-none focus:border-ink"
            >
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 px-1 text-[12px] leading-snug text-ink-soft">
              Le 3B répond mieux, le 1,5B se télécharge plus vite.
            </p>
            {gpu === false && (
              <p className="mt-2 px-1 text-[12.5px] leading-snug text-danger">
                Ce navigateur n&apos;a pas WebGPU. Ouvre cette page dans Chrome ou Edge récent, sur ordinateur, pour
                poser des questions.
              </p>
            )}
          </section>
        </div>

        <div className="border-t border-rule px-5 py-4">
          <Link href="/" className="rounded-sm text-[13px] text-ink-soft hover:text-ink">
            Revenir au mode Cloud
          </Link>
        </div>
      </aside>

      <main
        className="relative flex min-w-0 flex-1 flex-col"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={onDrop}
      >
        <header className="flex min-h-[60px] items-center gap-3 border-b border-rule bg-paper px-4 md:px-10">
          <button onClick={() => setNavOpen(true)} aria-label="Ouvrir le menu" className="-ml-1 rounded-md p-2 md:hidden">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
              <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-serif text-[18px] font-semibold leading-tight">
              <Lock className="text-sealed" /> Sur cet appareil
            </p>
            <p className="text-[12px] text-ink-soft" aria-live="polite">
              {progress || (docs.length === 0 ? "Aucune source" : docs.length === 1 ? "1 source" : `${docs.length} sources`)}
            </p>
          </div>
        </header>

        {content}

        {dragging && (
          <div className="pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-sealed bg-paper/90">
            <p className="text-[16px] font-semibold text-sealed">Dépose pour lire ces fichiers sur ton appareil</p>
          </div>
        )}
      </main>
    </div>
  );
}
