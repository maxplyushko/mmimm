import os
from dataclasses import dataclass, field


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


@dataclass(frozen=True)
class Settings:
    jwt_secret: str = field(default_factory=lambda: _env("JWT_SECRET"))
    jwt_expiry_days: int = field(default_factory=lambda: int(_env("JWT_EXPIRY_DAYS", "30")))
    allowed_emails: frozenset[str] = field(
        default_factory=lambda: frozenset(e.strip().lower() for e in _env("ALLOWED_EMAILS").split(",") if e.strip())
    )
    default_currency: str = field(default_factory=lambda: _env("DEFAULT_CURRENCY", "USD"))
    google_client_id: str = field(default_factory=lambda: _env("GOOGLE_CLIENT_ID"))
    google_client_secret: str = field(default_factory=lambda: _env("GOOGLE_CLIENT_SECRET"))
    google_redirect_uri: str = field(default_factory=lambda: _env("GOOGLE_REDIRECT_URI"))
    storage: str = field(default_factory=lambda: _env("STORAGE", "local"))
    data_file: str = field(default_factory=lambda: _env("DATA_FILE", "data.json"))
    google_service_account_json: str = field(default_factory=lambda: _env("GOOGLE_SERVICE_ACCOUNT_JSON"))
    google_drive_file_id: str = field(default_factory=lambda: _env("GOOGLE_DRIVE_FILE_ID"))
    telegram_bot_token: str = field(default_factory=lambda: _env("TELEGRAM_BOT_TOKEN"))
    telegram_webhook_secret: str = field(default_factory=lambda: _env("TELEGRAM_WEBHOOK_SECRET"))
    telegram_webhook_url: str = field(default_factory=lambda: _env("TELEGRAM_WEBHOOK_URL"))
    telegram_web_app_url: str = field(default_factory=lambda: _env("TELEGRAM_WEB_APP_URL"))
    telegram_start_message: str = field(
        default_factory=lambda: _env("TELEGRAM_START_MESSAGE", "Track your expenses")
    )
    telegram_start_button_text: str = field(default_factory=lambda: _env("TELEGRAM_START_BUTTON_TEXT", "Open"))

    @property
    def guest_login(self) -> bool:
        return self.storage == "local"

    def email_allowed(self, email: str) -> bool:
        return "*" in self.allowed_emails or email.lower() in self.allowed_emails
