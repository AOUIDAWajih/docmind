/** Recherche hybride locale : BM25 (mots-cles) + similarite cosinus, fusionnes par RRF. */

export type StoredChunk = {
  id: string;
  documentId: string;
  filename: string;
  page: number;
  content: string;
  embedding: Float32Array;
};

export type Passage = {
  id: string;
  documentId: string;
  filename: string;
  page: number | null;
  content: string;
  similarity: number;
  score: number;
};

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3);
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function bm25Ranking(chunks: StoredChunk[], query: string, k1 = 1.5, b = 0.75): string[] {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !chunks.length) return [];
  const docs = chunks.map((c) => tokenize(c.content));
  const avgLen = docs.reduce((s, d) => s + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);

  const scored: [string, number][] = [];
  docs.forEach((d, i) => {
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of terms) {
      const f = tf.get(t);
      if (!f) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgLen));
    }
    if (score > 0) scored.push([chunks[i].id, score]);
  });
  return scored.sort((x, y) => y[1] - x[1]).map(([id]) => id);
}

export function rrf(rankings: string[][], k = 60): Map<string, number> {
  const scores = new Map<string, number>();
  for (const ranking of rankings)
    ranking.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1)));
  return scores;
}

export function hybridSearch(
  chunks: StoredChunk[],
  queryVec: Float32Array,
  queryText: string,
  topK = 6,
  pool = 20,
): Passage[] {
  const sims = new Map(chunks.map((c) => [c.id, cosine(queryVec, c.embedding)]));
  const vecRanking = [...sims.entries()].sort((x, y) => y[1] - x[1]).slice(0, pool).map(([id]) => id);
  const ftsRanking = bm25Ranking(chunks, queryText).slice(0, pool);
  const scores = rrf([vecRanking, ftsRanking]);
  const byId = new Map(chunks.map((c) => [c.id, c]));

  return [...scores.entries()]
    .sort((x, y) => y[1] - x[1])
    .slice(0, topK)
    .map(([id, score]) => {
      const c = byId.get(id)!;
      return {
        id,
        documentId: c.documentId,
        filename: c.filename,
        page: c.page,
        content: c.content,
        similarity: sims.get(id) ?? 0,
        score,
      };
    });
}
