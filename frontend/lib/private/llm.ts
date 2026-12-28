/** LLM execute dans le navigateur via WebGPU (WebLLM). Les poids sont telecharges une fois puis mis en cache. */
import type { ChatMessage } from "./rag";

export const MODELS = [
  { id: "Qwen2.5-3B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 · 3B (meilleure qualité, ~2,5 Go)" },
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 · 1,5B (plus léger, ~1,6 Go)" },
];

export function hasWebGPU(): boolean {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}

type Engine = {
  chat: {
    completions: {
      create: (req: {
        messages: ChatMessage[];
        stream: true;
        temperature: number;
        max_tokens: number;
      }) => Promise<AsyncIterable<{ choices: { delta: { content?: string | null } }[] }>>;
    };
  };
};

let loaded: { modelId: string; engine: Promise<Engine> } | null = null;

export function loadEngine(modelId: string, onProgress: (text: string, ratio: number) => void) {
  if (loaded?.modelId === modelId) return loaded.engine;
  const engine = (async () => {
    const webllm = await import("@mlc-ai/web-llm");
    return (await webllm.CreateMLCEngine(modelId, {
      initProgressCallback: (r) => onProgress(r.text, r.progress),
    })) as unknown as Engine;
  })().catch((err) => {
    loaded = null;
    throw err;
  });
  loaded = { modelId, engine };
  return engine;
}

export async function* generate(engine: Engine, messages: ChatMessage[]): AsyncGenerator<string> {
  const stream = await engine.chat.completions.create({
    messages,
    stream: true,
    temperature: 0,
    max_tokens: 512,
  });
  for await (const chunk of stream) {
    const text = chunk.choices[0]?.delta?.content;
    if (text) yield text;
  }
}
