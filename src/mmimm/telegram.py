import httpx

from .config import Settings


class TelegramClient:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.http = httpx.AsyncClient(base_url=f"https://api.telegram.org/bot{settings.telegram_bot_token}", timeout=15)

    async def call(self, method: str, body: dict) -> None:
        resp = await self.http.post(f"/{method}", json=body)
        resp.raise_for_status()

    async def initialize(self) -> None:
        s = self.settings
        if s.telegram_webhook_url:
            await self.call(
                "setWebhook",
                {
                    "url": s.telegram_webhook_url,
                    "secret_token": s.telegram_webhook_secret,
                    "allowed_updates": ["message"],
                },
            )
        if s.telegram_web_app_url:
            await self.call(
                "setChatMenuButton",
                {"menu_button": {"type": "web_app", "text": s.telegram_start_button_text, "web_app": {"url": s.telegram_web_app_url}}},
            )

    async def send_start(self, chat_id: int) -> None:
        s = self.settings
        body: dict = {"chat_id": chat_id, "text": s.telegram_start_message}
        if s.telegram_web_app_url:
            body["reply_markup"] = {
                "inline_keyboard": [[{"text": s.telegram_start_button_text, "web_app": {"url": s.telegram_web_app_url}}]]
            }
        await self.call("sendMessage", body)

    async def close(self) -> None:
        await self.http.aclose()
