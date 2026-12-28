"use client";

import Link from "next/link";
import { type DragEvent, type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import Brand from "@/components/Brand";
import Chat from "@/components/Chat";
import SourceList, { type PendingFile } from "@/components/SourceList";
import {
  type Doc,
  type Workspace,
  createWorkspace,
  deleteDocument,
  listDocuments,
  listWorkspaces,
  streamChat,
  uploadDocument,
} from "@/lib/api";
import { authEnabled, supabase } from "@/lib/supabase";

const ACCEPT = ".pdf,.docx,.txt,.md";
const MAX_BYTES = 20 * 1024 * 1024;

function precheck(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (!ext || !["pdf", "docx", "txt", "md"].includes(ext)) return "Format non pris en charge : PDF, Word (.docx), texte ou Markdown.";
  if (file.size > MAX_BYTES) return "Fichier trop lourd : 20 Mo maximum.";
  return null;
}

function NewWorkspaceForm({ onCreate, onCancel, big }: { onCreate: (name: string) => Promise<void>; onCancel?: () => void; big?: boolean }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await onCreate(name.trim());
      setName("");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className={big ? "mt-6 max-w-md" : "mt-2 px-1"}>
      <label htmlFor={big ? "ws-big" : "ws-side"} className={big ? "text-[14px] font-semibold" : "sr-only"}>
        Nom de l&apos;espace
      </label>
      <div className={`flex gap-2 ${big ? "mt-2" : ""}`}>
        <input
          id={big ? "ws-big" : "ws-side"}
          autoFocus
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onCancel?.()}
          placeholder="Par exemple : Mémoire de master"
          className={`min-w-0 flex-1 rounded-md border border-rule bg-paper px-3 text-ink outline-none placeholder:text-ink-soft/70 focus:border-ink ${big ? "h-11 text-[15px]" : "h-9 text-[14px]"}`}
        />
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className={`shrink-0 rounded-md bg-ink px-3 font-semibold text-paper hover:bg-ink/90 disabled:opacity-35 ${big ? "h-11 text-[14px]" : "h-9 text-[13px]"}`}
        >
          Créer
        </button>
      </div>
      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}
    </form>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 overflow-y-auto bg-paper">
      <div className="mx-auto w-full max-w-[44rem] px-6 py-16 md:px-10 md:py-24">{children}</div>
    </div>
  );
}

export default function CloudApp() {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [loadError, setLoadError] = useState("");
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const ws = workspaces?.find((w) => w.id === current) ?? null;

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => alive && setSlow(true), 3000);
    listWorkspaces()
      .then((list) => {
        if (!alive) return;
        setWorkspaces(list);
        setLoadError("");
        setCurrent((c) => c ?? list[0]?.id ?? null);
      })
      .catch(() => alive && setLoadError("Le serveur ne répond pas."))
      .finally(() => clearTimeout(t));
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [attempt]);

  const reloadDocs = useCallback(async (id: string) => {
    try {
      setDocs(await listDocuments(id));
    } catch {
      setDocs([]);
    }
  }, []);

  useEffect(() => {
    if (!current) return;
    let alive = true;
    listDocuments(current)
      .then((d) => alive && setDocs(d))
      .catch(() => alive && setDocs([]));
    return () => {
      alive = false;
    };
  }, [current]);

  async function create(name: string) {
    const w = await createWorkspace(name);
    setWorkspaces((p) => [w, ...(p ?? [])]);
    setCurrent(w.id);
    setDocs([]);
    setPending([]);
    setCreating(false);
    setNavOpen(false);
  }

  function select(id: string) {
    if (id === current) return setNavOpen(false);
    setCurrent(id);
    setDocs([]);
    setPending([]);
    setNavOpen(false);
  }

  async function add(files: File[]) {
    if (!current || !files.length) return;
    const target = current;
    const items = files.map((f) => ({ file: f, key: `${f.name}-${f.size}-${Math.random()}`, error: precheck(f) }));
    setPending((p) => [
      ...p,
      ...items.map((i) => ({ key: i.key, name: i.file.name, startedAt: Date.now(), error: i.error ?? undefined })),
    ]);
    for (const item of items) {
      if (item.error) continue;
      setPending((p) => p.map((x) => (x.key === item.key ? { ...x, startedAt: Date.now() } : x)));
      try {
        await uploadDocument(target, item.file);
        setPending((p) => p.filter((x) => x.key !== item.key));
        await reloadDocs(target);
      } catch (e) {
        setPending((p) => p.map((x) => (x.key === item.key ? { ...x, error: (e as Error).message } : x)));
      }
    }
  }

  async function remove(id: string, filename: string) {
    if (!current || !confirm(`Supprimer « ${filename} » ? Ses passages seront effacés de DocMind.`)) return;
    await deleteDocument(current, id);
    reloadDocs(current);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (current) add(Array.from(e.dataTransfer.files));
  }

  let content: ReactNode;
  if (workspaces === null) {
    content = (
      <Centered>
        {loadError ? (
          <>
            <h1 className="font-serif text-[28px] font-semibold leading-tight">Le serveur ne répond pas</h1>
            <p className="mt-3 max-w-prose text-[15px] leading-relaxed text-ink-soft">
              Vérifie ta connexion, puis réessaie. Le mode Privé, lui, fonctionne sans serveur.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => {
                  setLoadError("");
                  setAttempt((a) => a + 1);
                }}
                className="h-10 rounded-md bg-ink px-4 text-[14px] font-semibold text-paper hover:bg-ink/90"
              >
                Réessayer
              </button>
              <Link href="/prive" className="flex h-10 items-center rounded-md border border-rule px-4 text-[14px] font-semibold hover:border-ink">
                Ouvrir le mode Privé
              </Link>
            </div>
          </>
        ) : (
          <p className="flex items-center gap-3 text-[15px] text-ink-soft" role="status">
            <span className="searching" aria-hidden />
            {slow ? "Le serveur se réveille, ça peut prendre une minute sur l'offre gratuite." : "Chargement de tes espaces"}
          </p>
        )}
      </Centered>
    );
  } else if (!ws) {
    content = (
      <Centered>
        <h1 className="font-serif text-[32px] font-semibold leading-[1.15] tracking-[-0.01em]">Crée ton premier espace</h1>
        <p className="mt-3 max-w-prose text-[16px] leading-relaxed text-ink-soft">
          Un espace regroupe les documents d&apos;un même sujet : un dossier client, un cours, un projet.
          DocMind ne cherche ses réponses que dans les documents de l&apos;espace ouvert.
        </p>
        <NewWorkspaceForm big onCreate={create} />
      </Centered>
    );
  } else if (docs.length === 0) {
    content = (
      <Centered>
        <h1 className="font-serif text-[32px] font-semibold leading-[1.15] tracking-[-0.01em]">Ajoute tes sources</h1>
        <p className="mt-3 max-w-prose text-[16px] leading-relaxed text-ink-soft">
          DocMind lit tes documents, les découpe en passages et les indexe. Ensuite, chaque réponse renvoie à la page exacte d&apos;où elle vient.
        </p>
        <label className="mt-8 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-rule bg-desk/40 px-6 py-12 text-center hover:border-ink focus-within:border-ink">
          <span className="text-[15px] font-semibold">Dépose tes fichiers ici, ou clique pour les choisir</span>
          <span className="mt-1.5 text-[13px] text-ink-soft">PDF, Word (.docx), texte ou Markdown, jusqu&apos;à 20 Mo chacun</span>
          <input
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => {
              add(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>
        {pending.length > 0 && (
          <p className="mt-4 text-[13px] text-ink-soft">
            Indexation en cours, suis l&apos;avancement dans la colonne Sources.
          </p>
        )}
      </Centered>
    );
  } else {
    content = (
      <Chat
        key={ws.id}
        ask={(q, c, h) => streamChat(ws.id, q, c, h)}
        empty={
          <div className="pb-10">
            <h2 className="font-serif text-[26px] font-semibold leading-tight tracking-[-0.01em]">
              Que veux-tu savoir&nbsp;?
            </h2>
            <p className="mt-3 max-w-prose text-[15px] leading-relaxed text-ink-soft">
              DocMind répond à partir de {docs.length === 1 ? "ton document" : `tes ${docs.length} documents`}, et
              de rien d&apos;autre. Chaque affirmation porte un marqueur comme <span className="cite !cursor-default">1</span> :
              clique dessus pour lire le passage d&apos;origine.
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
        <div className="px-5 pb-5 pt-5">
          <Brand />
        </div>

        <div className="flex-1 space-y-7 overflow-y-auto px-4 pb-6">
          <section aria-labelledby="ws-title">
            <div className="flex items-baseline justify-between px-1">
              <h2 id="ws-title" className="text-[13px] font-semibold">
                Espaces
              </h2>
              {workspaces && workspaces.length > 0 && !creating && (
                <button
                  onClick={() => setCreating(true)}
                  className="rounded-sm text-[13px] font-semibold underline decoration-marker-deep decoration-2 underline-offset-4 hover:decoration-ink"
                >
                  Nouveau
                </button>
              )}
            </div>
            {creating && <NewWorkspaceForm onCreate={create} onCancel={() => setCreating(false)} />}
            <ul className="mt-2 space-y-0.5">
              {workspaces?.map((w) => (
                <li key={w.id}>
                  <button
                    onClick={() => select(w.id)}
                    aria-current={w.id === current ? "true" : undefined}
                    className={`w-full truncate rounded-md px-3 py-2 text-left text-[14px] ${
                      w.id === current
                        ? "bg-paper font-semibold shadow-[inset_3px_0_0_var(--color-ink)]"
                        : "text-ink-soft hover:bg-paper/60 hover:text-ink"
                    }`}
                  >
                    {w.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {ws && (
            <SourceList
              docs={docs}
              pending={pending}
              accept={ACCEPT}
              onAdd={add}
              onRemove={remove}
              onDismiss={(key) => setPending((p) => p.filter((x) => x.key !== key))}
              slowHint="Sur l'offre gratuite, compte environ une minute pour 15 pages."
            />
          )}
        </div>

        <div className="space-y-3 border-t border-rule px-5 py-4">
          <Link href="/prive" className="group flex items-start gap-2.5 rounded-sm">
            <svg width="16" height="16" viewBox="0 0 16 16" className="mt-0.5 shrink-0 text-sealed" aria-hidden>
              <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
              <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            <span>
              <span className="block text-[13px] font-semibold text-sealed group-hover:underline">Mode Privé</span>
              <span className="block text-[12px] leading-snug text-ink-soft">Tout se passe dans ton navigateur, sans compte</span>
            </span>
          </Link>
          {authEnabled && (
            <button onClick={() => supabase().auth.signOut()} className="rounded-sm text-[13px] text-ink-soft hover:text-ink">
              Se déconnecter
            </button>
          )}
        </div>
      </aside>

      <main
        className="relative flex min-w-0 flex-1 flex-col"
        onDragOver={(e) => {
          if (!ws) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={onDrop}
      >
        <header className="flex min-h-[60px] items-center gap-3 border-b border-rule bg-paper px-4 md:px-10">
          <button
            onClick={() => setNavOpen(true)}
            aria-label="Ouvrir le menu"
            className="-ml-1 rounded-md p-2 text-ink md:hidden"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
              <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
          {ws ? (
            <div className="min-w-0">
              <h1 className="truncate font-serif text-[18px] font-semibold leading-tight">{ws.name}</h1>
              <p className="text-[12px] text-ink-soft">
                {docs.length === 0 ? "Aucune source" : docs.length === 1 ? "1 source" : `${docs.length} sources`}
              </p>
            </div>
          ) : (
            <span className="md:hidden">
              <Brand />
            </span>
          )}
        </header>

        {content}

        {dragging && ws && (
          <div className="pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-ink bg-paper/90">
            <p className="text-center text-[16px] font-semibold">
              Dépose pour ajouter à « {ws.name} »
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
