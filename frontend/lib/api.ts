export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type Workspace = { id: string; name: string; mode: string };
export type Doc = { id: string; filename: string; status: string };
export type Citation = {
  n: number;
  filename: string;
  page: number | null;
  passage: string;
};

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ?? `Erreur ${res.status}`);
  }
  return res.json();
}

export const listWorkspaces = () =>
  fetch(`${API}/workspaces`).then((r) => json<Workspace[]>(r));

export const createWorkspace = (name: string) =>
  fetch(`${API}/workspaces`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  }).then((r) => json<Workspace>(r));

export const listDocuments = (ws: string) =>
  fetch(`${API}/workspaces/${ws}/documents`).then((r) => json<Doc[]>(r));

export const uploadDocument = (ws: string, file: File) => {
  const form = new FormData();
  form.append("file", file);
  return fetch(`${API}/workspaces/${ws}/documents`, { method: "POST", body: form }).then(
    (r) => json<{ id: string; chunks: number }>(r),
  );
};

export const deleteDocument = (ws: string, id: string) =>
  fetch(`${API}/workspaces/${ws}/documents/${id}`, { method: "DELETE" });

export type ChatHandlers = {
  onStart: (conversationId: string) => void;
  onToken: (text: string) => void;
  onDone: (citations: Citation[]) => void;
  onError: (message: string) => void;
};

export type History = ["user" | "assistant", string][];

/** Fonction qui repond a une question : serveur (Cloud) ou navigateur (Prive). */
export type AskFn = (
  question: string,
  conversationId: string | null,
  handlers: ChatHandlers,
  history: History,
) => Promise<void>;

/** Lit le flux SSE du backend (events: start, token, done, error). */
export async function streamChat(
  ws: string,
  question: string,
  conversationId: string | null,
  h: ChatHandlers,
) {
  const res = await fetch(`${API}/workspaces/${ws}/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question, conversation_id: conversationId }),
  });
  if (!res.ok || !res.body) {
    h.onError(`Erreur ${res.status}`);
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      const event = /^event: (.*)$/m.exec(frame)?.[1];
      const data = /^data: (.*)$/m.exec(frame)?.[1];
      if (!event || !data) continue;
      const payload = JSON.parse(data);
      if (event === "start") h.onStart(payload.conversation_id);
      else if (event === "token") h.onToken(payload.text);
      else if (event === "done") h.onDone(payload.citations);
      else if (event === "error") h.onError(payload.message);
    }
  }
}
