/** Embeddings calcules dans le navigateur (transformers.js, ONNX/WASM). Meme modele que le backend. */
const MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";

type Extractor = (
  texts: string[],
  opts: { pooling: "mean"; normalize: boolean },
) => Promise<{ data: Float32Array; dims: number[] }>;

let extractor: Promise<Extractor> | null = null;

function load(onProgress?: (percent: number) => void): Promise<Extractor> {
  if (!extractor) {
    extractor = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.allowLocalModels = false;
      const fileProgress = new Map<string, number>();
      const ex = await pipeline("feature-extraction", MODEL, {
        dtype: "q8",
        progress_callback: (e: { status: string; file?: string; progress?: number }) => {
          if (e.status === "progress" && e.file && e.progress !== undefined) {
            fileProgress.set(e.file, e.progress);
            const all = [...fileProgress.values()];
            onProgress?.(all.reduce((a, b) => a + b, 0) / all.length);
          }
        },
      });
      return ex as unknown as Extractor;
    })().catch((err) => {
      extractor = null; // permet de reessayer
      throw err;
    });
  }
  return extractor;
}

export async function embedTexts(
  texts: string[],
  onModelProgress?: (percent: number) => void,
): Promise<Float32Array[]> {
  const ex = await load(onModelProgress);
  const out: Float32Array[] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const t = await ex(texts.slice(i, i + 16), { pooling: "mean", normalize: true });
    const dim = t.dims[1];
    for (let j = 0; j < t.dims[0]; j++) out.push(t.data.slice(j * dim, (j + 1) * dim));
  }
  return out;
}
