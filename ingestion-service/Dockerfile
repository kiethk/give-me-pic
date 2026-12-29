FROM python:3.11-slim

ARG INSTALL_LOCAL_ML=false

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8000 \
    ENABLE_LOCAL_OCR=${INSTALL_LOCAL_ML} \
    INGESTION_MAX_WORKERS=1

RUN apt-get update \
    && if [ "$INSTALL_LOCAL_ML" = "true" ]; then \
         apt-get install -y --no-install-recommends curl libgl1 libglib2.0-0 libgomp1; \
       else \
         apt-get install -y --no-install-recommends curl; \
       fi \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --shell /bin/bash appuser

WORKDIR /app

COPY requirements-base.txt requirements-ml.txt ./
RUN pip install --no-cache-dir -r requirements-base.txt \
    && if [ "$INSTALL_LOCAL_ML" = "true" ]; then \
         pip install --no-cache-dir -r requirements-ml.txt; \
       fi

COPY app ./app
COPY scripts ./scripts

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD sh -c 'curl -fsS http://127.0.0.1:${PORT:-8000}/health || exit 1'

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
