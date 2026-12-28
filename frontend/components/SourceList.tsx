"use client";

import { useEffect, useRef, useState } from "react";

export type SourceDoc = { id: string; filename: string; detail?: string };
export type PendingFile = { key: string; name: string; startedAt: number; error?: string };

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <>{Math.max(0, Math.round((now - since) / 1000))} s</>;
}

function FileGlyph({ name }: { name: string }) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const label = ext === "pdf" ? "PDF" : ext === "docx" ? "DOC" : ext === "md" ? "MD" : "TXT";
  return (
    <span
      aria-hidden
      className="flex h-7 w-6 shrink-0 items-end justify-center rounded-[3px] border border-rule bg-paper pb-0.5 text-[8px] font-bold text-ink-soft"
    >
      {label}
    </span>
  );
}

/** Liste des documents d'un espace, avec ajout (bouton ou glisser-deposer) et suppression. */
export default function SourceList({
  docs,
  pending,
  accept,
  onAdd,
  onRemove,
  onDismiss,
  disabled,
  slowHint,
}: {
  docs: SourceDoc[];
  pending: PendingFile[];
  accept: string;
  onAdd: (files: File[]) => void;
  onRemove: (id: string, filename: string) => void;
  onDismiss: (key: string) => void;
  disabled?: boolean;
  slowHint?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const working = pending.some((p) => !p.error);

  return (
    <section aria-labelledby="sources-title">
      <div className="flex items-baseline justify-between px-1">
        <h2 id="sources-title" className="text-[13px] font-semibold text-ink">
          Sources {docs.length > 0 && <span className="font-normal text-ink-soft">({docs.length})</span>}
        </h2>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={disabled}
          className="rounded-sm text-[13px] font-semibold text-ink underline decoration-marker-deep decoration-2 underline-offset-4 hover:decoration-ink disabled:opacity-40"
        >
          Ajouter
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept={accept}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            onAdd(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      <ul className="mt-2 space-y-0.5">
        {docs.map((d) => (
          <li key={d.id} className="group flex items-center gap-2.5 rounded-md px-1 py-1.5 hover:bg-paper/70">
            <FileGlyph name={d.filename} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px]" title={d.filename}>
                {d.filename}
              </span>
              {d.detail && <span className="block text-[12px] text-ink-soft">{d.detail}</span>}
            </span>
            <button
              type="button"
              onClick={() => onRemove(d.id, d.filename)}
              aria-label={`Supprimer ${d.filename}`}
              className="rounded-sm px-1 text-ink-soft opacity-0 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </li>
        ))}
        {pending.map((p) => (
          <li key={p.key} className="flex items-start gap-2.5 rounded-md px-1 py-1.5" aria-live="polite">
            <FileGlyph name={p.name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px]" title={p.name}>
                {p.name}
              </span>
              {p.error ? (
                <span className="block text-[12px] leading-snug text-danger">{p.error}</span>
              ) : (
                <span className="block text-[12px] text-ink-soft">
                  Lecture et indexation… <Elapsed since={p.startedAt} />
                </span>
              )}
            </span>
            {p.error && (
              <button
                type="button"
                onClick={() => onDismiss(p.key)}
                aria-label="Masquer cette erreur"
                className="rounded-sm px-1 text-ink-soft hover:text-ink"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                  <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </li>
        ))}
      </ul>
      {working && slowHint && <p className="mt-2 px-1 text-[12px] leading-snug text-ink-soft">{slowHint}</p>}
    </section>
  );
}
