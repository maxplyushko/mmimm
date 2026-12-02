FROM node:22-alpine AS web
WORKDIR /app/webapp
COPY webapp/package.json webapp/package-lock.json ./
RUN npm ci
COPY webapp/ ./
RUN mkdir -p /app/src/mmimm && npm run build

FROM python:3.14-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock README.md ./
COPY src/ ./src/
RUN uv sync --frozen --no-dev
COPY --from=web /app/src/mmimm/static ./src/mmimm/static
ENV PATH="/app/.venv/bin:$PATH" STORAGE=drive
RUN useradd -r app && chown -R app /app
USER app
CMD ["sh", "-c", "uvicorn mmimm.app:app --host 0.0.0.0 --port ${PORT:-8000}"]
