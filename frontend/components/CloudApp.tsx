"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { authEnabled, supabase } from "@/lib/supabase";
import Chat from "@/components/Chat";
import {
  Doc,
  Workspace,
  createWorkspace,
  deleteDocument,
  listDocuments,
  listWorkspaces,
  streamChat,
  uploadDocument,
} from "@/lib/api";

export default function CloudApp() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const loadDocs = useCallback(async (id: string) => {
    try {
      setDocs(await listDocuments(id));
    } catch {
      setDocs([]);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    listWorkspaces()
      .then((ws) => {
        if (!alive) return;
        setWorkspaces(ws);
        setCurrent((c) => c ?? ws[0]?.id ?? null);
      })
      .catch(() => alive && setError("Le serveur ne répond pas."));
    return () => {
      alive = false;
    };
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

  async function newWorkspace() {
    const name = prompt("Nom de l'espace de travail ?");
    if (!name?.trim()) return;
    const ws = await createWorkspace(name.trim());
    setWorkspaces((p) => [ws, ...p]);
    setCurrent(ws.id);
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length || !current) return;
    setUploading(true);
    setError("");
    for (const f of Array.from(files)) {
      try {
        await uploadDocument(current, f);
      } catch (e) {
        setError(`${f.name} : ${(e as Error).message}`);
      }
    }
    await loadDocs(current);
    setUploading(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function remove(id: string) {
    if (!current || !confirm("Supprimer définitivement ce document ?")) return;
    await deleteDocument(current, id);
    loadDocs(current);
  }

  return (
    <div className="flex h-screen bg-white text-zinc-900">
      <aside className="flex w-64 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50">
        <div className="p-4">
          <h1 className="text-lg font-bold tracking-tight">DocMind AI</h1>
          <p className="text-xs text-zinc-500">Réponses fondées sur tes documents</p>
          <Link
            href="/prive"
            className="mt-3 block rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
          >
            🔒 Mode Privé : tout reste dans ton navigateur →
          </Link>
        </div>
        <div className="px-3">
          <button
            onClick={newWorkspace}
            className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            + Nouvel espace
          </button>
        </div>
        <nav className="mt-3 flex-1 space-y-0.5 overflow-y-auto px-2">
          {workspaces.map((w) => (
            <button
              key={w.id}
              onClick={() => setCurrent(w.id)}
              className={`w-full truncate rounded-md px-3 py-2 text-left text-sm ${
                w.id === current ? "bg-indigo-100 font-medium text-indigo-800" : "hover:bg-zinc-200"
              }`}
            >
              {w.name}
            </button>
          ))}
        </nav>

        {current && (
          <div className="border-t border-zinc-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Documents
              </p>
              <button
                onClick={() => fileInput.current?.click()}
                disabled={uploading}
                className="text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50"
              >
                {uploading ? "Envoi…" : "+ Ajouter"}
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md"
                className="hidden"
                onChange={(e) => onFiles(e.target.files)}
              />
            </div>
            <ul className="max-h-48 space-y-1 overflow-y-auto">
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
            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
          </div>
        )}
        {authEnabled && (
          <button
            onClick={() => supabase().auth.signOut()}
            className="border-t border-zinc-200 px-4 py-3 text-left text-xs text-zinc-500 hover:bg-zinc-100"
          >
            Se déconnecter
          </button>
        )}
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {current ? (
          <Chat key={current} ask={(q, c, h) => streamChat(current, q, c, h)} />
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">
            {error || "Crée un espace de travail pour commencer."}
          </div>
        )}
      </main>
    </div>
  );
}
