"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { AskFn, Citation, History } from "@/lib/api";
import { claimFor, highlight } from "@/lib/highlight";
import { NO_EVIDENCE_MESSAGE } from "@/lib/private/rag";

type Exchange = {
  question: string;
  answer: string;
  citations: Citation[];
  state: "waiting" | "streaming" | "done" | "error";
};

type Open = { at: number; cite: Citation };

function pageLabel(c: Citation) {
  return c.page ? `page ${c.page}` : "texte entier";
}

function Answer({
  ex,
  at,
  open,
  onCite,
}: {
  ex: Exchange;
  at: number;
  open: Open | null;
  onCite: (o: Open) => void;
}) {
  if (ex.state === "waiting") {
    return (
      <p className="mt-3 flex items-center gap-3 text-[14px] text-ink-soft" role="status">
        <span className="searching" aria-hidden />
        Recherche dans tes documents
      </p>
    );
  }
  if (ex.state === "error") {
    return (
      <p className="mt-3 text-[15px] leading-relaxed text-danger" role="alert">
        {ex.answer || "La réponse n'a pas pu être générée."} Réessaie dans un instant.
      </p>
    );
  }
  if (ex.answer.trim() === NO_EVIDENCE_MESSAGE) {
    return (
      <div className="mt-3 border-l-2 border-rule pl-4">
        <p className="font-serif text-[17px] leading-[1.7] text-ink">
          Tes documents ne contiennent pas cette information.
        </p>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
          DocMind ne répond qu&apos;avec ce qu&apos;il trouve dans tes sources. Reformule la question,
          ou ajoute le document qui contient la réponse.
        </p>
      </div>
    );
  }

  const parts = ex.answer.split(/(\[\d+\])/g);
  const citeAt = (i: number) => {
    const n = /^\[(\d+)\]$/.exec(parts[i] ?? "")?.[1];
    return n ? ex.citations.find((c) => c.n === Number(n)) : undefined;
  };
  const chip = (cite: Citation, key: number) => (
    <button
      key={key}
      type="button"
      className="cite"
      aria-pressed={open?.at === at && open.cite.n === cite.n}
      aria-label={`Source ${cite.n} : ${cite.filename}, ${pageLabel(cite)}`}
      onClick={() => onCite({ at, cite })}
    >
      {cite.n}
    </button>
  );
  // Un marqueur reste colle au mot qui le precede : jamais seul en debut de ligne.
  const nodes: ReactNode[] = [];
  for (let i = 0; i < parts.length; i++) {
    const own = citeAt(i);
    if (own) {
      nodes.push(chip(own, i));
      continue;
    }
    const chips: ReactNode[] = [];
    let j = i + 1;
    for (; j < parts.length; j++) {
      const c = citeAt(j);
      if (c) chips.push(chip(c, j));
      else if (parts[j] !== "") break;
    }
    if (!chips.length) {
      nodes.push(<span key={i}>{parts[i]}</span>);
      continue;
    }
    const word = /\S+\s*$/.exec(parts[i]);
    const head = word ? parts[i].slice(0, word.index) : parts[i];
    nodes.push(
      <span key={i}>{head}</span>,
      <span key={`${i}-w`} className="whitespace-nowrap">
        {word?.[0]}
        {chips}
      </span>,
    );
    i = j - 1;
  }
  return (
    <>
      <div className="mt-3 whitespace-pre-wrap font-serif text-[17px] leading-[1.7] text-ink">{nodes}</div>
      {ex.state === "done" && ex.citations.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ink-soft">
          {ex.citations.map((c) => (
            <li key={c.n}>
              <button
                type="button"
                onClick={() => onCite({ at, cite: c })}
                className="rounded-sm text-left hover:text-ink"
              >
                <span className="cite" aria-hidden>
                  {c.n}
                </span>{" "}
                {c.filename}, {pageLabel(c)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SourcePanel({ open, answer, onClose }: { open: Open; answer: string; onClose: () => void }) {
  const segments = highlight(open.cite.passage, claimFor(answer, open.cite.n));
  return (
    <>
      <button
        type="button"
        aria-label="Fermer la source"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-ink/20 md:hidden"
      />
      <aside
        aria-label={`Source ${open.cite.n}`}
        className="fixed inset-x-0 bottom-0 z-40 max-h-[72dvh] overflow-y-auto rounded-t-xl border-t border-rule bg-desk px-6 pb-8 pt-5 md:static md:z-auto md:max-h-none md:w-[25rem] md:shrink-0 md:rounded-none md:border-l md:border-t-0 md:pt-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold">
              Source <span className="cite !cursor-default !m-0">{open.cite.n}</span>
            </p>
            <p className="mt-2 truncate text-[15px] font-semibold" title={open.cite.filename}>
              {open.cite.filename}
            </p>
            <p className="text-[13px] text-ink-soft">{pageLabel(open.cite)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la source"
            className="rounded-sm p-1 text-ink-soft hover:text-ink"
          >
            <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden>
              <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <blockquote className="mt-5 rounded-md border border-rule bg-paper px-5 py-4 font-serif text-[15.5px] leading-[1.75] text-ink-soft">
          {segments.map((s, i) =>
            s.hit ? (
              <mark key={`${open.at}-${open.cite.n}-${i}`} className="marker marker-sweep">
                {s.text}
              </mark>
            ) : (
              <span key={i}>{s.text}</span>
            ),
          )}
        </blockquote>
        <p className="mt-3 text-[12px] leading-relaxed text-ink-soft">
          Passage extrait tel quel de ton document. La phrase surlignée est celle qui appuie le plus la
          réponse.
        </p>
      </aside>
    </>
  );
}

export default function Chat({
  ask,
  disabledReason,
  empty,
}: {
  ask: AskFn;
  disabledReason?: string;
  empty?: ReactNode;
}) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [exchanges]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const patchLast = (fn: (e: Exchange) => Exchange) =>
    setExchanges((prev) => prev.map((e, i) => (i === prev.length - 1 ? fn(e) : e)));

  function resize() {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }

  async function send() {
    const question = input.trim();
    if (!question || busy || disabledReason) return;
    setInput("");
    requestAnimationFrame(resize);
    setBusy(true);
    const history: History = exchanges
      .filter((e) => e.state === "done")
      .flatMap((e): History => [
        ["user", e.question],
        ["assistant", e.answer],
      ])
      .slice(-6);
    setExchanges((p) => [...p, { question, answer: "", citations: [], state: "waiting" }]);
    try {
      await ask(
        question,
        conversationId,
        {
          onStart: setConversationId,
          onToken: (t) => patchLast((e) => ({ ...e, answer: e.answer + t, state: "streaming" })),
          onDone: (citations) => patchLast((e) => ({ ...e, citations, state: "done" })),
          onError: (message) => patchLast((e) => ({ ...e, answer: message, state: "error" })),
        },
        history,
      );
    } catch {
      patchLast((e) => ({ ...e, answer: "Le serveur est injoignable.", state: "error" }));
    }
    patchLast((e) => (e.state === "streaming" ? { ...e, state: "done" } : e));
    setBusy(false);
    field.current?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col bg-paper">
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[44rem] px-6 pb-10 pt-10 md:px-10">
            {exchanges.length === 0 && empty}
            <ol className="space-y-12">
              {exchanges.map((ex, i) => (
                <li key={i}>
                  <h3 className="text-[16px] font-semibold leading-snug text-ink">{ex.question}</h3>
                  <Answer ex={ex} at={i} open={open} onCite={setOpen} />
                </li>
              ))}
            </ol>
            <div ref={bottom} />
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="border-t border-rule bg-paper"
        >
          <div className="mx-auto flex w-full max-w-[44rem] items-end gap-3 px-6 py-4 md:px-10">
            <label htmlFor="question" className="sr-only">
              Ta question
            </label>
            <textarea
              id="question"
              ref={field}
              rows={1}
              disabled={!!disabledReason}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                resize();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={disabledReason ?? "Pose ta question"}
              className="max-h-[200px] min-h-[44px] flex-1 resize-none rounded-md border border-rule bg-paper px-3.5 py-2.5 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-soft/80 focus:border-ink disabled:bg-desk"
            />
            <button
              disabled={busy || !input.trim() || !!disabledReason}
              className="h-[44px] shrink-0 rounded-md bg-ink px-4 text-[14px] font-semibold text-paper hover:bg-ink/90 disabled:opacity-35"
            >
              {busy ? "Réponse…" : "Demander"}
            </button>
          </div>
        </form>
      </div>

      {open && exchanges[open.at] && (
        <SourcePanel open={open} answer={exchanges[open.at].answer} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
