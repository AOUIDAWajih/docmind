"use client";

import { useEffect, useRef, useState } from "react";
import type { AskFn, Citation } from "@/lib/api";

type Message = {
  role: "user" | "assistant";
  text: string;
  citations?: Citation[];
  error?: boolean;
};

export default function Chat({ ask, disabledReason }: { ask: AskFn; disabledReason?: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [active, setActive] = useState<Citation | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const patchLast = (fn: (m: Message) => Message) =>
    setMessages((prev) => prev.map((m, i) => (i === prev.length - 1 ? fn(m) : m)));

  async function send() {
    const question = input.trim();
    if (!question || busy) return;
    setInput("");
    setBusy(true);
    const history = messages
      .filter((m) => m.text && !m.error)
      .slice(-6)
      .map((m) => [m.role, m.text] as ["user" | "assistant", string]);
    setMessages((p) => [...p, { role: "user", text: question }, { role: "assistant", text: "" }]);
    try {
      await ask(
        question,
        conversationId,
        {
          onStart: setConversationId,
          onToken: (t) => patchLast((m) => ({ ...m, text: m.text + t })),
          onDone: (citations) => patchLast((m) => ({ ...m, citations })),
          onError: (message) => patchLast((m) => ({ ...m, text: message, error: true })),
        },
        history,
      );
    } catch {
      patchLast((m) => ({ ...m, text: "Une erreur est survenue, réessaie.", error: true }));
    }
    setBusy(false);
  }

  function renderText(m: Message) {
    return m.text.split(/(\[\d+\])/g).map((part, i) => {
      const n = /^\[(\d+)\]$/.exec(part)?.[1];
      const cite = n ? m.citations?.find((c) => c.n === Number(n)) : undefined;
      if (!cite) return <span key={i}>{part}</span>;
      return (
        <button
          key={i}
          onClick={() => setActive(cite)}
          className="mx-0.5 rounded bg-indigo-100 px-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-200"
          title={`${cite.filename}, page ${cite.page}`}
        >
          {n}
        </button>
      );
    });
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {messages.length === 0 && (
            <p className="mt-16 text-center text-sm text-zinc-500">
              Pose une question sur tes documents. Les réponses ne viennent que de leur contenu.
            </p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "flex justify-end" : "flex"}>
              <div
                className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-indigo-600 text-white"
                    : m.error
                      ? "bg-red-50 text-red-700"
                      : "bg-zinc-100 text-zinc-900"
                }`}
              >
                {m.role === "assistant" && !m.text && busy ? "…" : renderText(m)}
              </div>
            </div>
          ))}
          <div ref={bottom} />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex gap-2 border-t border-zinc-200 p-4"
        >
          <input
            disabled={!!disabledReason}
            title={disabledReason}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pose ta question…"
            className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
          <button
            disabled={busy || !input.trim() || !!disabledReason}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            Envoyer
          </button>
        </form>
      </div>

      {active && (
        <aside className="w-80 shrink-0 overflow-y-auto border-l border-zinc-200 bg-zinc-50 p-4">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">Source [{active.n}]</p>
              <p className="text-xs text-zinc-500">
                {active.filename}
                {active.page ? ` · page ${active.page}` : ""}
              </p>
            </div>
            <button onClick={() => setActive(null)} className="text-zinc-400 hover:text-zinc-700">
              ✕
            </button>
          </div>
          <p className="whitespace-pre-wrap rounded-lg bg-white p-3 text-sm leading-relaxed text-zinc-700 ring-1 ring-zinc-200">
            {active.passage}
          </p>
        </aside>
      )}
    </div>
  );
}
