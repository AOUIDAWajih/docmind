# DocMind AI

Plateforme RAG "Grounded AI" : on depose des documents, on pose des questions, et les reponses ne viennent que des documents, avec citations (page + passage). Si la preuve manque, le systeme refuse de repondre.

**Démo :** https://docmind-app-lovat.vercel.app (le premier appel réveille le backend gratuit, ~1 min)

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

## Mode Prive (100 % navigateur)
Page `/prive` : extraction (pdf.js, mammoth), embeddings (transformers.js), recherche hybride BM25 + vecteurs, stockage IndexedDB et LLM WebGPU (WebLLM) tournent dans le navigateur. Aucun document ni aucune question n'est envoye a un serveur ; seuls les modeles et moteurs sont telecharges (Hugging Face, jsDelivr) puis mis en cache. Necessite Chrome ou Edge recent (WebGPU) pour generer les reponses.

## Tests
```
docker compose exec backend pytest                      # backend
docker compose exec frontend npm test                   # logique du mode Prive
# test navigateur reel (Chromium + Playwright), site lance sur localhost:3000 :
docker run --rm --network container:docmind-frontend-1 -v "$PWD/frontend/e2e:/work:ro" \
  mcr.microsoft.com/playwright:v1.50.0-noble sh -c \
  "mkdir /t && cd /t && cp /work/* . && npm i --silent playwright@1.50.0 && node private-mode.mjs"
```

## Authentification et quotas
- Connexion par Supabase Auth (email + mot de passe). Le backend verifie le JWT (signature ES256 via JWKS, audience, emetteur, expiration) et filtre chaque requete par proprietaire : un utilisateur ne peut ni lire, ni interroger, ni supprimer les documents d'un autre (404).
- Sans `SUPABASE_URL`, le backend utilise un utilisateur de dev, mais refuse de demarrer si `ENVIRONMENT=production`.
- Base Supabase : `db/supabase/0001_init.sql` (RLS activee sans politique : l'API publique ne lit rien, seul le backend accede aux donnees).
- Quotas par utilisateur : 10 espaces, 20 documents par espace, 50 questions par jour (reglables dans `backend/app/config.py`).

## Deploiement
1. **Base** : Supabase (schema deja applique, voir `db/supabase/0001_init.sql`). Recuperer l'URI *Session pooler* dans Project settings > Database : c'est `DATABASE_URL`.
2. **Backend** (Render, `render.yaml`) : renseigner `DATABASE_URL`, `OPENROUTER_API_KEY` et `CORS_ORIGINS` (URL du frontend). `ENVIRONMENT=production` impose l'authentification.
3. **Frontend** (Vercel, dossier `frontend`) : `NEXT_PUBLIC_API_URL` (URL Render), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (cle publique, concue pour le navigateur).
4. Supabase > Authentication > URL Configuration : ajouter l'URL Vercel comme *Site URL*.

Limites du palier gratuit : le backend Render s'endort apres inactivite (premiere requete lente) et ses 512 Mo de memoire sont justes pour le modele d'embeddings.
