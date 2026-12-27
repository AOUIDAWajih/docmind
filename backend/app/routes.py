from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel

from .db import connection
from .embeddings import embed
from .ingest.chunking import chunk_pages
from .ingest.loaders import UnsupportedFileType, extract_pages

router = APIRouter()

MAX_UPLOAD_BYTES = 20 * 1024 * 1024

# TODO: remplacer par la verification du JWT Supabase. En attendant, un utilisateur de dev.
DEV_USER_ID = UUID("00000000-0000-0000-0000-000000000001")


def current_user_id() -> UUID:
    return DEV_USER_ID


class WorkspaceIn(BaseModel):
    name: str
    mode: str = "personal"


def _owned_workspace(conn, workspace_id: UUID, user_id: UUID) -> None:
    """Isolation : un utilisateur ne voit que ses propres espaces."""
    row = conn.execute(
        "SELECT 1 FROM workspaces WHERE id = %s AND owner_id = %s", (workspace_id, user_id)
    ).fetchone()
    if not row:
        raise HTTPException(404, "Espace introuvable")


@router.post("/workspaces", status_code=201)
def create_workspace(body: WorkspaceIn, user_id: UUID = Depends(current_user_id)):
    if body.mode not in {"personal", "legal", "research", "enterprise"}:
        raise HTTPException(422, "Mode invalide")
    with connection() as conn:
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
    workspace_id: UUID, file: UploadFile, user_id: UUID = Depends(current_user_id)
):
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Fichier trop volumineux (max 20 Mo)")
    filename = file.filename or "document"
    try:
        pages = extract_pages(filename, data)
    except UnsupportedFileType as e:
        raise HTTPException(415, str(e))
    except Exception:
        raise HTTPException(422, "Impossible de lire ce fichier")
    chunks = chunk_pages(pages)
    if not chunks:
        raise HTTPException(422, "Aucun texte extractible dans ce document")
    vectors = embed([c.content for c in chunks])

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
