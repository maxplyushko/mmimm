# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Backend (Python >=3.14, uv):
- `uv sync` — install deps
- `uv run mmimm` — serve on `$PORT` (default 8000); or `uv run uvicorn mmimm.app:app --reload`
- `uv run pytest` — all tests; `uv run pytest tests/test_app.py::test_webhook_secret` — single test

Frontend (`webapp/`, Vite + React 19 + TS):
- `npm ci`, `npm run dev` (proxies `/api` to `$WEBAPP_BACKEND_URL` or `http://localhost:8000`), `npm run build` (`tsc -b && vite build`)

No linter configured.

## Architecture

Single FastAPI service that also serves the SPA. Deployed as one Docker image on Render (`render.yaml`); Dockerfile builds webapp first, then copies the output into the Python image.

- `vite build` outputs to `src/mmimm/static/` (gitignored, wiped on each build). `app.py` mounts `/assets` and a catch-all SPA fallback only if that dir exists, so backend runs fine without a frontend build.
- `app.py:create_app(settings, repo)` is the factory; module-level `app` is lazy via `__getattr__` (so importing `mmimm.app` doesn't require env vars). Dependencies (`settings`, `repo`, `google`, `telegram`) live on `app.state`. Startup raises if `JWT_SECRET` missing, or `TELEGRAM_BOT_TOKEN` set without `TELEGRAM_WEBHOOK_SECRET`.
- Config is the frozen `Settings` dataclass in `config.py`, read from env at construction (see `.env.example`).
- Persistence: `Repository` protocol (`repository.py`) → `JsonRepository` stores the whole `Doc` as one JSON blob via a `BlobStorage` protocol (`storage.py`). `STORAGE=local` writes `DATA_FILE` atomically; `STORAGE=drive` reads/writes a single Google Drive file via service account (Dockerfile defaults to `drive` since Render disk is ephemeral). `STORAGE=local` also enables guest sign-in (`/api/auth/guest`). Tests inject a repo directly.
- Auth (`auth.py`, `api.py`): two login paths issue the app's own JWT — Google OAuth (gated by `ALLOWED_EMAILS`, `*` allows all) and Telegram Mini App `initData` verified with the bot token. Telegram users must first link to a Google-authenticated account via a short-lived link token (`/auth/google/start?mode=...&link=...`). JWTs carry a `typ` claim checked by `decode_token`.
- Telegram bot (`telegram.py`): webhook at `/api/telegram/webhook`, verified by secret-token header; registered on app startup, closed on shutdown.
- Expenses are scoped per user or per group (`group` query flag); groups join by invite code.
