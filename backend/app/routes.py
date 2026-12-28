import json
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .auth import current_user_id
from .config import settings
from .db import connection
from .embeddings import embed
from .llm import get_llm
from .rag import extract_citations, retrieval_query, stream_answer
from .retrieval import hybrid_search
from .ingest.chunking import chunk_pages
from .ingest.loaders import DocumentTooLarge, UnsupportedFileType, extract_pages

router = APIRouter()

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
MAX_CHUNKS_PER_DOCUMENT = 1500  # borne le cout CPU des embeddings et la taille en base

class WorkspaceIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    mode: str = "personal"


def _owned_workspace(conn, workspace_id: UUID, user_id: UUID) -> None:
    """Isolation : un utilisateur ne voit que ses propres espaces."""
    row = conn.execute(
        "SELECT 1 FROM workspaces WHERE id = %s AND owner_id = %s", (workspace_id, user_id)
    ).fetchone()
    if not row:
        raise HTTPException(404, "Espace introuvable")



def _prepare_document(filename: str, data: bytes):
    try:
        pages = extract_pages(filename, data)
    except UnsupportedFileType as e:
        raise HTTPException(415, str(e))
    except DocumentTooLarge as e:
        raise HTTPException(413, str(e))
    except Exception:
        raise HTTPException(422, "Impossible de lire ce fichier")
    chunks = chunk_pages(pages)
    if not chunks:
        raise HTTPException(422, "Aucun texte extractible dans ce document")
    if len(chunks) > MAX_CHUNKS_PER_DOCUMENT:
        raise HTTPException(413, "Document trop long (trop de passages à indexer)")
    return pages, chunks, embed([c.content for c in chunks])


@router.post("/workspaces", status_code=201)
def create_workspace(body: WorkspaceIn, user_id: UUID = Depends(current_user_id)):
    if body.mode not in {"personal", "legal", "research", "enterprise"}:
        raise HTTPException(422, "Mode invalide")
    with connection() as conn:
        owned = conn.execute(
            "SELECT count(*) FROM workspaces WHERE owner_id = %s", (user_id,)
        ).fetchone()[0]
        if owned >= settings.max_workspaces:
            raise HTTPException(429, f"Limite atteinte : {settings.max_workspaces} espaces maximum")
        row = conn.execute(
            "INSERT INTO workspaces (owner_id, name, mode) VALUES (%s, %s, %s) "
            "RETURNING id, name, mode",
            (user_id, body.name, body.mode),
        ).fetchone()
    return {"id": row[0], "name": row[1], "mode": row[2]}


@router.get("/workspaces")
def list_workspaces(user_id: UUID = Depends(current_user_id)):
    with connection() as conn:
        rows = conn.execute(
            "SELECT id, name, mode FROM workspaces WHERE owner_id = %s ORDER BY created_at DESC",
            (user_id,),
        ).fetchall()
    return [{"id": r[0], "name": r[1], "mode": r[2]} for r in rows]


@router.post("/workspaces/{workspace_id}/documents", status_code=201)
async def upload_document(
    workspace_id: UUID,
    file: UploadFile,
    request: Request,
    user_id: UUID = Depends(current_user_id),
):
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_UPLOAD_BYTES + 1024 * 1024:
        raise HTTPException(413, "Fichier trop volumineux (max 20 Mo)")
    with connection() as conn:  # verifie l'acces et le quota AVANT le travail couteux
        _owned_workspace(conn, workspace_id, user_id)
        count = conn.execute(
            "SELECT count(*) FROM documents WHERE workspace_id = %s", (workspace_id,)
        ).fetchone()[0]
    if count >= settings.max_documents_per_workspace:
        raise HTTPException(
            429, f"Limite atteinte : {settings.max_documents_per_workspace} documents par espace"
        )
    # Lecture bornee : on ne charge jamais plus de MAX_UPLOAD_BYTES + 1 octets
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Fichier trop volumineux (max 20 Mo)")
    filename = (file.filename or "document")[:255]
    # Extraction + embeddings = calcul CPU : hors de la boucle d'evenements pour ne pas bloquer l'API
    pages, chunks, vectors = await run_in_threadpool(_prepare_document, filename, data)

    with connection() as conn:
        _owned_workspace(conn, workspace_id, user_id)
        doc_id = conn.execute(
            "INSERT INTO documents (workspace_id, filename, mime_type, status) "
            "VALUES (%s, %s, %s, 'ready') RETURNING id",
            (workspace_id, filename, file.content_type),
        ).fetchone()[0]
        with conn.cursor() as cur:
            cur.executemany(
                "INSERT INTO chunks (document_id, workspace_id, page, position, content, embedding) "
                "VALUES (%s, %s, %s, %s, %s, %s)",
                [
                    (doc_id, workspace_id, c.page, c.position, c.content, v)
                    for c, v in zip(chunks, vectors)
                ],
            )
    return {"id": doc_id, "filename": filename, "pages": len(pages), "chunks": len(chunks)}


@router.get("/workspaces/{workspace_id}/documents")
def list_documents(workspace_id: UUID, user_id: UUID = Depends(current_user_id)):
    with connection() as conn:
        _owned_workspace(conn, workspace_id, user_id)
        rows = conn.execute(
            "SELECT id, filename, status FROM documents WHERE workspace_id = %s "
            "ORDER BY created_at DESC",
            (workspace_id,),
        ).fetchall()
    return [{"id": r[0], "filename": r[1], "status": r[2]} for r in rows]


@router.delete("/workspaces/{workspace_id}/documents/{document_id}", status_code=204)
def delete_document(
    workspace_id: UUID, document_id: UUID, user_id: UUID = Depends(current_user_id)
):
    """Suppression definitive : les chunks partent en cascade."""
    with connection() as conn:
        _owned_workspace(conn, workspace_id, user_id)
        conn.execute(
            "DELETE FROM documents WHERE id = %s AND workspace_id = %s",
            (document_id, workspace_id),
        )


class ChatIn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    conversation_id: UUID | None = None


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str, ensure_ascii=False)}\n\n"


def _generate(question: str, passages, history):
    """Essaie le modele principal, puis le modele de secours si rien n'est encore envoye."""
    for model in (settings.llm_model, settings.llm_fallback_model):
        sent = False
        try:
            for token in stream_answer(get_llm(model), question, passages, history):
                sent = True
                yield token
            return
        except Exception:
            if sent or model == settings.llm_fallback_model:
                raise


@router.post("/workspaces/{workspace_id}/chat")
def chat(workspace_id: UUID, body: ChatIn, user_id: UUID = Depends(current_user_id)):
    with connection() as conn:
        _owned_workspace(conn, workspace_id, user_id)
        used = conn.execute(
            "SELECT count(*) FROM messages m "
            "JOIN conversations c ON c.id = m.conversation_id "
            "JOIN workspaces w ON w.id = c.workspace_id "
            "WHERE w.owner_id = %s AND m.role = 'user' AND m.created_at > now() - interval '1 day'",
            (user_id,),
        ).fetchone()[0]
        if used >= settings.daily_message_limit:
            raise HTTPException(
                429, f"Limite quotidienne atteinte ({settings.daily_message_limit} questions par jour)"
            )
        conv_id = body.conversation_id
        history: list[tuple[str, str]] = []
        if conv_id:
            ok = conn.execute(
                "SELECT 1 FROM conversations WHERE id = %s AND workspace_id = %s",
                (conv_id, workspace_id),
            ).fetchone()
            if not ok:
                raise HTTPException(404, "Conversation introuvable")
            rows = conn.execute(
                "SELECT role, content FROM messages WHERE conversation_id = %s "
                "ORDER BY created_at DESC LIMIT 6",
                (conv_id,),
            ).fetchall()
            history = [(r[0], r[1]) for r in reversed(rows)]
        else:
            conv_id = conn.execute(
                "INSERT INTO conversations (workspace_id) VALUES (%s) RETURNING id", (workspace_id,)
            ).fetchone()[0]
        passages = hybrid_search(conn, workspace_id, retrieval_query(body.question, history))
        conn.execute(
            "INSERT INTO messages (conversation_id, role, content) VALUES (%s, 'user', %s)",
            (conv_id, body.question),
        )

    def events():
        yield _sse("start", {"conversation_id": conv_id})
        parts: list[str] = []
        try:
            for token in _generate(body.question, passages, history):
                parts.append(token)
                yield _sse("token", {"text": token})
        except Exception:
            yield _sse("error", {"message": "Le modèle de langage est indisponible, réessaie."})
            return
        answer = "".join(parts)
        citations = extract_citations(answer, passages)
        with connection() as conn:
            conn.execute(
                "INSERT INTO messages (conversation_id, role, content, citations) "
                "VALUES (%s, 'assistant', %s, %s)",
                (conv_id, answer, json.dumps(citations, default=str)),
            )
        yield _sse("done", {"citations": citations})

    return StreamingResponse(events(), media_type="text/event-stream")
