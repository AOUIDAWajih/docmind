/**
 * Trouve, dans un passage source, la phrase qui appuie le plus une affirmation de la reponse,
 * pour la surligner quand on ouvre la citation.
 */

const STOPWORDS = new Set(
  (
    "les des une est dans pour par sur avec que qui pas plus son ses aux ont elle ils elles " +
    "cette ces mais ete sont etre avoir fait comme tout tous leur leurs nous vous lui entre " +
    "the and for with that this are was were from has have its not but can will"
  ).split(" "),
);

function normalize(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

/** Mots significatifs : 3 lettres ou plus, ou n'importe quel nombre (2019, 42...). */
export function keywords(text: string): Set<string> {
  const words = normalize(text).match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter((w) => (/^\d+$/.test(w) || w.length >= 3) && !STOPWORDS.has(w)));
}

/** Decoupe en phrases en gardant les espaces, pour pouvoir recoller le texte a l'identique. */
export function sentences(text: string): string[] {
  return text.match(/[^.!?…\n]+(?:[.!?…]+|\n+|$)\s*/gu)?.filter((s) => s.length > 0) ?? [text];
}

/** La phrase de la reponse qui porte le marqueur [n], sans les marqueurs. */
export function claimFor(answer: string, n: number): string {
  const marker = `[${n}]`;
  const withMarker = sentences(answer).filter((s) => s.includes(marker));
  const claim = withMarker.length ? withMarker.join(" ") : answer;
  return claim.replace(/\[\d+\]/g, " ");
}

export type Segment = { text: string; hit: boolean };

/** Decoupe le passage en segments ; la phrase la plus proche de l'affirmation est marquee `hit`. */
export function highlight(passage: string, claim: string): Segment[] {
  const target = keywords(claim);
  const parts = sentences(passage);
  let best = -1;
  let bestScore = 0;
  parts.forEach((s, i) => {
    let score = 0;
    for (const w of keywords(s)) if (target.has(w)) score += /^\d+$/.test(w) ? 2 : 1;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return parts.map((text, i) => ({ text, hit: i === best }));
}
