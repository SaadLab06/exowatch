# ExoWatch scraper service. Playwright base image ships the browsers + OS deps.
FROM mcr.microsoft.com/playwright/python:v1.47.0-jammy

WORKDIR /srv

# Install Python deps first for layer caching.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# The base image already includes browsers; ensure chromium is present for this version.
RUN python -m playwright install chromium

COPY app ./app

EXPOSE 8000

# Reachable from n8n over localhost (PRD §6.3). Bind to 0.0.0.0 inside the container.
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/healthz').status==200 else 1)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
