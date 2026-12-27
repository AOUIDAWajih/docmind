# DocMind AI

Plateforme RAG "Grounded AI" : on depose des documents, on pose des questions, et les reponses ne viennent que des documents, avec citations (page + passage). Si la preuve manque, le systeme refuse de repondre.

## Stack
- Backend : FastAPI + LangChain (loaders, splitters) + pipeline RAG custom
- BDD : PostgreSQL + pgvector (Docker en local, Supabase en prod)
- Frontend : Next.js + TypeScript + Tailwind
- Dev : Docker Compose

## Demarrage
```
cp .env.example .env
docker compose up --build
```
API : http://localhost:8000/health
