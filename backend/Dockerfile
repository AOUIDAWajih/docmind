FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 FASTEMBED_CACHE_PATH=/opt/models

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Le modele d'embeddings est integre a l'image : pas de telechargement au demarrage
RUN python -c "from fastembed import TextEmbedding; TextEmbedding('sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2')"

COPY . .
# Processus non-root : une faille applicative n'a pas les droits root dans le conteneur
RUN useradd --system --create-home app && chown -R app /app /opt/models
USER app
EXPOSE 8000
# $PORT est fourni par l'hebergeur (Render) ; 8000 par defaut en local
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
