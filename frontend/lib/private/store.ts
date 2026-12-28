/** Stockage local (IndexedDB) : les documents et leurs vecteurs restent dans le navigateur. */
import type { StoredChunk } from "./search";

export type StoredDoc = { id: string; filename: string; chunks: number };

const DB_NAME = "docmind-private";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore("docs", { keyPath: "id" });
      db.createObjectStore("chunks", { keyPath: "id" }).createIndex("documentId", "documentId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function all<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(store).objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDocument(doc: StoredDoc, chunks: StoredChunk[]): Promise<void> {
  const db = await open();
  const tx = db.transaction(["docs", "chunks"], "readwrite");
  tx.objectStore("docs").put(doc);
  for (const c of chunks) tx.objectStore("chunks").put(c);
  await done(tx);
  db.close();
}

export async function listDocuments(): Promise<StoredDoc[]> {
  const db = await open();
  const docs = await all<StoredDoc>(db, "docs");
  db.close();
  return docs;
}

export async function allChunks(): Promise<StoredChunk[]> {
  const db = await open();
  const chunks = await all<StoredChunk>(db, "chunks");
  db.close();
  return chunks;
}

/** Suppression definitive du document et de tous ses vecteurs. */
export async function deleteDocument(id: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(["docs", "chunks"], "readwrite");
  tx.objectStore("docs").delete(id);
  const index = tx.objectStore("chunks").index("documentId");
  index.openKeyCursor(IDBKeyRange.only(id)).onsuccess = (e) => {
    const cursor = (e.target as IDBRequest<IDBCursor | null>).result;
    if (cursor) {
      tx.objectStore("chunks").delete(cursor.primaryKey);
      cursor.continue();
    }
  };
  await done(tx);
  db.close();
}
