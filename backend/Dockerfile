FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Le modele d'embeddings est integre a l'image (pas de telechargement au demarrage) et converti
# en donnees externes pour tenir dans 512 Mo de RAM. `onnx` ne sert qu'a cette etape.
COPY scripts/prepare_model.py scripts/prepare_model.py
RUN pip install --no-cache-dir onnx==1.19.1 && python scripts/prepare_model.py /opt/models/embedder && pip uninstall -y onnx

COPY . .
# Processus non-root : une faille applicative n'a pas les droits root dans le conteneur
RUN useradd --system --create-home app && chown -R app /app
USER app
EXPOSE 8000
# $PORT est fourni par l'hebergeur (Render) ; 8000 par defaut en local
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
