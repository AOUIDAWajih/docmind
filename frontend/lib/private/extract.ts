/** Lecture des fichiers dans le navigateur : rien n'est envoye a un serveur. */
export const ACCEPTED = ".pdf,.docx,.txt,.md";

export type Page = { page: number; text: string };

export async function extractPages(file: File): Promise<Page[]> {
  const name = file.name.toLowerCase();
  let pages: Page[];

  if (name.endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      const text = content.items.map((it) => ("str" in it ? it.str : "")).join(" ");
      pages.push({ page: i, text: text.replace(/\s+/g, " ").trim() });
    }
  } else if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth/mammoth.browser");
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    pages = [{ page: 1, text: value }];
  } else if (name.endsWith(".txt") || name.endsWith(".md")) {
    pages = [{ page: 1, text: await file.text() }];
  } else {
    throw new Error("Type de fichier non supporté");
  }
  return pages.filter((p) => p.text.trim());
}
