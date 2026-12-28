# DocMind AI — état d'avancement

Dernière mise à jour : 2026-12-28.

## Fait et vérifié

| Domaine | Détail |
|---|---|
| Ingestion | PDF / DOCX / TXT / MD, extraction par page, découpage 900/150, embeddings locaux (fastembed, 384 dims) |
| Recherche | Hybride pgvector (cosinus) + plein texte Postgres, fusion RRF, seuil de preuve 0,20 |
| Chat | Réponses en streaming (SSE) via OpenRouter, citations `[n]` validées, refus si pas de preuve, historique de conversation |
| Évaluation | `python -m eval.run [--llm]` : Recall@3 100 %, MRR 0,91, 15/18 réponses correctes, 8/8 pièges refusés |
| Mode Privé | `/prive` : tout dans le navigateur (pdf.js, transformers.js, IndexedDB, WebLLM). Testé sans WebGPU : extraction, vecteurs, refus hors sujet, aucune requête sortante |
| Auth | Supabase Auth, JWT ES256 vérifié via JWKS, isolation entre utilisateurs testée (404 sur les données d'autrui) |
| Quotas | 10 espaces, 20 documents par espace, 50 questions par jour (HTTP 429) |
| Tests | Backend : 28 tests. Frontend : eslint, tsc, 10 tests, build |
| CI | GitHub Actions verte (backend avec pgvector + frontend) |
| Supabase | Projet `docmind` (eu-west-3, plan gratuit), schéma appliqué, 0 utilisateur, 0 donnée |
| Config déploiement | `render.yaml` (backend), README (étapes Render + Vercel) |

## Reste à faire

1. **Déploiement** (bloqué par deux choses de l'utilisateur) :
   - `DATABASE_URL` : Supabase > Project settings > Database > URI *Session pooler*, à saisir directement dans Render (ne pas la coller dans le chat).
   - Accord pour exposer publiquement (les modèles utiliseront la clé OpenRouter, protégée par les quotas).
   - Puis : service Render (accès au dépôt privé), `CORS_ORIGINS` = URL Vercel, projet Vercel avec `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, Site URL Supabase Auth = URL Vercel.
2. **Test du mode Privé avec le vrai LLM** (WebGPU) dans Chrome/Edge : `docker compose up` puis http://localhost:3000/prive.
3. **Vérifier la mémoire Render** (512 Mo gratuits, modèle d'embeddings) et le démarrage à froid.
4. Pistes ensuite : monitoring (Langfuse / Sentry), modes Legal / Research / Enterprise, visibilité du dépôt, démo en ligne dans le README.

## Notes

- Dev local : `.env` active l'auth Supabase. Pour travailler sans compte, vider `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- Les clés ne sont jamais committées (`.env` ignoré).
