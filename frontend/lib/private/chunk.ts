/** Decoupage recursif en chunks avec chevauchement (equivalent du splitter du backend). */
const SEPARATORS = ["\n\n", "\n", ". ", " "];

function split(text: string, size: number, seps: string[]): string[] {
  if (text.length <= size) return [text];
  const [sep, ...rest] = seps;
  if (sep === undefined) {
    const out: string[] = [];
    for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
    return out;
  }
  const parts = text.split(sep);
  if (parts.length === 1) return split(text, size, rest);

  const out: string[] = [];
  let current = "";
  for (const part of parts) {
    const candidate = current ? current + sep + part : part;
    if (candidate.length <= size) {
      current = candidate;
      continue;
    }
    if (current) out.push(current);
    if (part.length > size) {
      out.push(...split(part, size, rest));
      current = "";
    } else {
      current = part;
    }
  }
  if (current) out.push(current);
  return out;
}

export type Chunk = { page: number; position: number; content: string };

export function chunkPages(
  pages: { page: number; text: string }[],
  size = 900,
  overlap = 150,
): Chunk[] {
  const chunks: Chunk[] = [];
  for (const { page, text } of pages) {
    const pieces = split(text, size, SEPARATORS).map((p) => p.trim()).filter(Boolean);
    pieces.forEach((piece, i) => {
      let content = piece;
      if (i > 0 && overlap > 0) {
        const tail = pieces[i - 1].slice(-overlap);
        const cut = tail.indexOf(" ");
        const carry = (cut >= 0 ? tail.slice(cut + 1) : tail).trim();
        // le chevauchement ne doit jamais depasser la taille max
        if (carry && carry.length + piece.length + 1 <= size) content = `${carry} ${piece}`;
      }
      chunks.push({ page, position: chunks.length, content });
    });
  }
  return chunks;
}
