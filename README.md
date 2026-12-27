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

## Evaluation du RAG
```
docker compose exec backend python -m eval.run          # recherche + seuil de refus
docker compose exec backend python -m eval.run --llm    # + generation et citations
```
Jeu de test : 3 documents, 18 questions avec reponse, 8 pieges sans reponse (`backend/eval/`).

| Metrique | Resultat |
|---|---|
| Recall@3 / Recall@6 | 100 % |
| MRR | 0,91 |
| Reponses correctes | 15 / 18 |
| Citation sur le bon passage | 16 / 18 |
| Pieges correctement refuses | 8 / 8 |

Le seuil de similarite seul ne suffit pas a refuser : une question hors sujet est bloquee avant le LLM, mais une question sur le meme sujet que les documents (ex. le chiffre d'affaires d'une societe dont on ne parle que de la creation) passe le seuil et c'est le LLM qui refuse, via ses consignes. Petit jeu de test : ces chiffres sont indicatifs, pas une garantie.
