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
| Tests | Backend : 36 tests. Frontend : eslint, tsc, 15 tests, build |
| Interface | Refonte « surligneur » (commit deb5545) : palette encre / papier / jaune réservé aux preuves, Literata + Schibsted Grotesk, réponses en dossier avec marqueurs cliquables qui ouvrent le passage source et surlignent la phrase d'appui, état de refus dédié, accueil avec exemple animé, glisser-déposer, tiroir et panneau bas sur mobile. Vérifiée en captures (bureau, mobile 390 et 320 px) |
| CI | GitHub Actions verte (backend avec pgvector + frontend) |
| Supabase | Projet `docmind` (eu-west-3, plan gratuit), schéma appliqué, 0 utilisateur, 0 donnée |
| Config déploiement | `render.yaml` (backend), README (étapes Render + Vercel) |

## Déploiement (2026-12-28)

- Dépôt public : https://github.com/AOUIDAWajih/docmind (secret scanning + push protection activés).
- Frontend : Vercel, projet `docmind-app`, https://docmind-app-lovat.vercel.app (en ligne).
- Backend : Render, service `docmind-api` (plan gratuit, Francfort), https://docmind-api-n43v.onrender.com (`/health` OK).
- Audit de sécurité fait : historique git sans secret ni e-mail, `pip-audit` et `npm audit` propres (hors `pillow`, sans correctif, non utilisé pour des images), upload borné, `/docs` masqué en production, CORS strict, conteneur non-root, droits `anon`/`authenticated` retirés sur Supabase, RLS actif.

## Vérifié en ligne (2026-12-28)

- Parcours complet sur la production : connexion Supabase, création d'espace, envoi de document, réponses citées (« Marie Dupont à Lyon [1] », « 42 grammes [1] »), refus hors sujet et refus d'une information absente.
- Mémoire Render : ~410 Mo sur 512 pendant un gros envoi, aucun plantage.
- Limite du plan gratuit : 0,15 CPU, soit ~1 passage par seconde (52 passages = 49 s). `MAX_CHUNKS_PER_DOCUMENT=120` sur Render (≈ 2 min, ~35 pages de texte) ; au-delà, refus clair (413).

## Reste à faire

1. **Inscription réelle par e-mail** sur https://docmind-app-lovat.vercel.app (Site URL Supabase réglée) : vérifier que le lien de confirmation ramène bien sur le site.
2. **Mode Privé avec le vrai LLM** (WebGPU, Chrome/Edge).
3. Render ne redéploie pas tout seul après un push (pas de webhook GitHub) : déclencher le déploiement depuis le tableau de bord ou via l'API. À régler en connectant GitHub à Render, ou garder le déclenchement manuel. (Vercel, lui, redéploie à chaque push.)
4. Pistes ensuite : envoi en arrière-plan pour les gros documents, monitoring (Langfuse / Sentry), modes Legal / Research / Enterprise.
