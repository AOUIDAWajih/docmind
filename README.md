# DocMind AI

Plateforme RAG "Grounded AI" : on dépose des documents, on pose des questions, et les réponses ne viennent que des documents, avec citations (page + passage). Si la preuve manque, le système refuse de répondre.

**Démo :** https://docmind-app-lovat.vercel.app (le premier appel réveille le backend gratuit, environ 30 s)

<p align="center">
  <img src="docs/screenshots/accueil-bureau.png" alt="Page d'accueil de DocMind sur ordinateur : titre, exemple de réponse citée avec le passage source surligné, formulaire de connexion" width="72%">
  &nbsp;
  <img src="docs/screenshots/accueil-mobile.png" alt="Page d'accueil de DocMind sur mobile" width="22%">
</p>

## Ce que fait DocMind
- **Réponses citées** : chaque affirmation porte un marqueur `[n]`. Un clic ouvre le passage d'origine (fichier, page) et surligne la phrase qui appuie la réponse.
- **Refus quand la preuve manque** : seuil de similarité avant le LLM, puis consignes strictes au LLM. Message dédié : « Tes documents ne contiennent pas cette information. »
- **Deux modes** : Cloud (compte, serveur, multi-documents) et Privé (`/prive`), où tout tourne dans le navigateur.

## Stack
- Backend : FastAPI + LangChain (loaders, splitters, LLM) + pipeline RAG maison
- Embeddings : ONNX Runtime + SentencePiece (paraphrase-multilingual-MiniLM-L12-v2, 384 dimensions), en local sur le serveur
- Recherche : PostgreSQL + pgvector (cosinus) + plein texte Postgres, fusion RRF
- LLM : OpenRouter (modèle gratuit), réponses en streaming (SSE)
- Frontend : Next.js + TypeScript + Tailwind
- Auth : Supabase Auth (JWT ES256 vérifié via JWKS)
- Dev : Docker Compose. Prod : Vercel (frontend), Render (backend), Supabase (base + auth)

## Démarrage
```
cp .env.example .env
docker compose up --build
```
API : http://localhost:8000/health. Site : http://localhost:3000

## Évaluation du RAG
```
docker compose exec backend python -m eval.run          # recherche + seuil de refus
docker compose exec backend python -m eval.run --llm    # + génération et citations
```
Jeu de test : 3 documents, 18 questions avec réponse, 8 pièges sans réponse (`backend/eval/`).

| Métrique | Résultat |
|---|---|
| Recall@1 | 94 % |
| Recall@3 / Recall@6 | 100 % |
| MRR | 0,97 |
| Réponses correctes | 15 / 18 |
| Citation sur le bon passage | 16 / 18 |
| Pièges correctement refusés | 8 / 8 |

Le seuil de similarité seul ne suffit pas à refuser : une question hors sujet est bloquée avant le LLM, mais une question sur le même sujet que les documents (ex. le chiffre d'affaires d'une société dont on ne parle que de la création) passe le seuil, et c'est le LLM qui refuse, via ses consignes. Le jeu de test est petit : ces chiffres sont indicatifs, pas une garantie.

## Mode Privé (100 % navigateur)
Page `/prive` : extraction (pdf.js, mammoth), embeddings (transformers.js), recherche hybride BM25 + vecteurs, stockage IndexedDB et LLM WebGPU (WebLLM) tournent dans le navigateur. Aucun document ni aucune question n'est envoyé à un serveur ; seuls les modèles et moteurs sont téléchargés (Hugging Face, jsDelivr), puis mis en cache. Il faut Chrome ou Edge récent (WebGPU) pour générer les réponses.

## Tests
```
docker compose exec backend pytest                      # backend (36 tests)
docker compose exec frontend npm test                   # logique du mode Privé et du surlignage
# test navigateur réel (Chromium + Playwright), site lancé sur localhost:3000 :
docker run --rm --network container:docmind-frontend-1 -v "$PWD/frontend/e2e:/work:ro" \
  mcr.microsoft.com/playwright:v1.66.0-noble sh -c \
  "mkdir /t && cd /t && cp /work/* . && npm i --silent playwright@1.66.0 && node private-mode.mjs"
```

## Authentification et quotas
- Connexion par Supabase Auth (e-mail + mot de passe). Le backend vérifie le JWT (signature ES256 via JWKS, audience, émetteur, expiration) et filtre chaque requête par propriétaire : un utilisateur ne peut ni lire, ni interroger, ni supprimer les documents d'un autre (404).
- Sans `SUPABASE_URL`, le backend utilise un utilisateur de dev, mais refuse de démarrer si `ENVIRONMENT=production`.
- Base Supabase : `db/supabase/0001_init.sql` (RLS activée sans politique : l'API publique ne lit rien, seul le backend accède aux données).
- Quotas par utilisateur : 10 espaces, 20 documents par espace, 50 questions par jour (réglables dans `backend/app/config.py`).

## Déploiement
1. **Base** : Supabase (schéma dans `db/supabase/0001_init.sql`). Récupérer l'URI *Session pooler* dans Project settings > Database : c'est `DATABASE_URL`.
2. **Backend** (Render, `render.yaml`) : renseigner `DATABASE_URL`, `OPENROUTER_API_KEY` et `CORS_ORIGINS` (URL du frontend). `ENVIRONMENT=production` impose l'authentification.
3. **Frontend** (Vercel, dossier `frontend`) : `NEXT_PUBLIC_API_URL` (URL Render), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (clé publique, conçue pour le navigateur).
4. Supabase > Authentication > URL Configuration : ajouter l'URL Vercel comme *Site URL*.

## Limites connues et améliorations prévues
La démo tourne entièrement sur des offres gratuites, ce qui a un coût en vitesse :

| Limite | Cause | Amélioration prévue |
|---|---|---|
| Première requête lente (~30 s) | Render gratuit met le serveur en veille après 15 min sans visite | Appel de santé régulier pour le garder éveillé |
| Indexation lente (~1 passage par seconde) | Render gratuit : 0,15 processeur | Calculer les embeddings dans le navigateur (même modèle que le mode Privé) et n'envoyer que les vecteurs |
| Documents limités à 120 passages en ligne (~35 pages de texte) | Même cause, pour rester sous le délai de réponse | Indexation en arrière-plan avec suivi de progression ; limite levée par l'amélioration précédente |
| Quelques secondes avant le premier mot | Modèle LLM gratuit partagé sur OpenRouter | Fournisseur plus rapide (ex. Groq) ou modèle plus petit |
| Mode Privé lent au premier usage | Téléchargement du modèle (1,6 à 2,5 Go), puis calcul sur la carte graphique | Proposer d'abord le petit modèle ; indiquer la taille avant le téléchargement |

Autres pistes : monitoring (Langfuse, Sentry), modes métier (juridique, recherche, entreprise), export des réponses avec leurs sources.

## Licence
MIT
