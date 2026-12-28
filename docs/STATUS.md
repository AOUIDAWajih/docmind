# DocMind AI — état d'avancement

Dernière mise à jour : 2026-12-28.

## Fait et vérifié

| Domaine | Détail |
|---|---|
| Ingestion | PDF / DOCX / TXT / MD, extraction par page, découpage 900/150, embeddings locaux (ONNX Runtime, 384 dims) |
| Recherche | Hybride pgvector (cosinus) + plein texte Postgres, fusion RRF, seuil de preuve 0,15 |
| Chat | Réponses en streaming (SSE) via OpenRouter, citations `[n]` validées, refus si pas de preuve, historique de conversation |
| Évaluation | `python -m eval.run [--llm]` : Recall@3 100 %, MRR 0,91, 15/18 réponses correctes, 8/8 pièges refusés |
| Mode Privé | `/prive` : tout dans le navigateur (pdf.js, transformers.js, IndexedDB, WebLLM). Testé sans WebGPU : extraction, vecteurs, refus hors sujet, aucune requête sortante |
| Auth | Supabase Auth, JWT ES256 vérifié via JWKS, isolation entre utilisateurs testée (404 sur les données d'autrui) |
| Quotas | 10 espaces, 20 documents par espace, 50 questions par jour (HTTP 429) |
| Tests | Backend : 28 tests. Frontend : eslint, tsc, 10 tests, build |
| CI | GitHub Actions verte (backend avec pgvector + frontend) |
| Supabase | Projet `docmind` (eu-west-3, plan gratuit), schéma appliqué, 0 utilisateur, 0 donnée |
| Config déploiement | `render.yaml` (backend), README (étapes Render + Vercel) |

## Déploiement (2026-12-28)

- Dépôt public : https://github.com/AOUIDAWajih/docmind (secret scanning + push protection activés).
- Frontend : Vercel, projet `docmind-app`, https://docmind-app-lovat.vercel.app (en ligne).
- Backend : Render, service `docmind-api` (plan gratuit, Francfort), https://docmind-api-n43v.onrender.com (`/health` OK).
- Audit de sécurité fait : historique git sans secret ni e-mail, `pip-audit` et `npm audit` propres (hors `pillow`, sans correctif, non utilisé pour des images), upload borné, `/docs` masqué en production, CORS strict, conteneur non-root, droits `anon`/`authenticated` retirés sur Supabase, RLS actif.

## Reste à faire

Constat (2026-12-28) : l'envoi de document plantait sur Render gratuit (512 Mo). Cause : le modèle d'embeddings + son tokenizer prenaient ~750 Mo. Corrigé sans payer : modèle ONNX stocké en données externes (projeté en mémoire) et tokenizer SentencePiece (5 Mo) à la place de `tokenizers` (300 Mo). Mesuré : pic à 367 Mo sous une limite de 512 Mo, vecteurs identiques en direction à ceux de l'ancien chargeur (cosinus 1,0). Hugging Face Spaces Docker (PRO) et l'API d'inférence (carte bancaire) ont été écartés : pas gratuits.

1. **Vérifier en ligne** après le redéploiement Render : envoi de document, question avec citation, refus hors sujet.
2. **Supabase > Authentication > URL Configuration** : Site URL = https://docmind-app-lovat.vercel.app (+ Redirect URLs). Vérifier confirmation d'e-mail et longueur minimale du mot de passe.
3. **Mode Privé avec le vrai LLM** (WebGPU, Chrome/Edge).
4. Pistes ensuite : monitoring (Langfuse / Sentry), modes Legal / Research / Enterprise.
