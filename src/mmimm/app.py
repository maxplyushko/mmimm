from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .api import router
from .auth import GoogleOAuth
from .config import Settings
from .repository import JsonRepository, Repository
from .storage import DriveStorage, LocalFileStorage
from .telegram import TelegramClient

STATIC_DIR = Path(__file__).parent / "static"


def build_repo(settings: Settings) -> Repository:
    if settings.storage == "drive":
        return JsonRepository(DriveStorage(settings.google_service_account_json, settings.google_drive_file_id))
    return JsonRepository(LocalFileStorage(settings.data_file))


def create_app(settings: Settings | None = None, repo: Repository | None = None) -> FastAPI:
    settings = settings or Settings()
    if settings.telegram_bot_token and not settings.telegram_webhook_secret:
        raise RuntimeError("TELEGRAM_WEBHOOK_SECRET required when TELEGRAM_BOT_TOKEN is set")
    if not settings.jwt_secret:
        raise RuntimeError("JWT_SECRET required")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if app.state.telegram:
            await app.state.telegram.initialize()
        yield
        if app.state.telegram:
            await app.state.telegram.close()

    app = FastAPI(lifespan=lifespan)
    app.state.settings = settings
    app.state.repo = repo or build_repo(settings)
    app.state.google = GoogleOAuth(settings)
    app.state.telegram = TelegramClient(settings) if settings.telegram_bot_token else None
    app.include_router(router)

    if STATIC_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        async def spa(path: str):
            file = (STATIC_DIR / path).resolve()
            if path and file.is_file() and STATIC_DIR.resolve() in file.parents:
                return FileResponse(file)
            return FileResponse(STATIC_DIR / "index.html")

    return app


def __getattr__(name: str):
    if name == "app":
        return create_app()
    raise AttributeError(name)
