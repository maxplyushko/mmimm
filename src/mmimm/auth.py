import asyncio
import hashlib
import hmac
import json
import time
import uuid
from urllib.parse import parse_qsl, urlencode

import httpx
import jwt
from fastapi import HTTPException, Request

from .config import Settings
from .models import User

TG_AUTH_MAX_AGE = 86400
LINK_TTL = 600
STATE_TTL = 600
GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"


def issue_token(settings: Settings, user_id: str) -> str:
    exp = int(time.time()) + settings.jwt_expiry_days * 86400
    return jwt.encode({"sub": user_id, "typ": "access", "exp": exp}, settings.jwt_secret, algorithm="HS256")


def decode_token(settings: Settings, token: str, typ: str) -> dict:
    try:
        claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid token")
    if claims.get("typ") != typ:
        raise HTTPException(401, "Invalid token")
    return claims


def issue_link_token(settings: Settings, tg_id: int) -> str:
    return jwt.encode(
        {"tg_id": tg_id, "typ": "link", "exp": int(time.time()) + LINK_TTL}, settings.jwt_secret, algorithm="HS256"
    )


def verify_init_data(init_data: str, bot_token: str, now: float | None = None) -> dict:
    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    received = pairs.pop("hash", None)
    if not received:
        raise HTTPException(401, "Invalid initData")
    check = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received):
        raise HTTPException(401, "Invalid initData")
    if (now or time.time()) - int(pairs.get("auth_date", "0")) > TG_AUTH_MAX_AGE:
        raise HTTPException(401, "initData expired")
    try:
        return json.loads(pairs["user"])
    except (KeyError, ValueError):
        raise HTTPException(401, "Invalid initData")


async def current_user(request: Request) -> User:
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        raise HTTPException(401, "Missing token")
    claims = decode_token(request.app.state.settings, header[7:], "access")
    user = await request.app.state.repo.get_user(claims["sub"])
    if not user:
        raise HTTPException(401, "Unknown user")
    return user


class GoogleOAuth:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.states: dict[str, tuple[str, str | None, float]] = {}

    def configured(self) -> bool:
        s = self.settings
        return bool(s.google_client_id and s.google_client_secret and s.google_redirect_uri)

    def auth_url(self, mode: str, link: str | None) -> str:
        if not self.configured():
            raise HTTPException(503, "Google OAuth not configured")
        now = time.time()
        self.states = {k: v for k, v in self.states.items() if v[2] > now}
        state = uuid.uuid4().hex
        self.states[state] = (mode, link, now + STATE_TTL)
        query = urlencode(
            {
                "client_id": self.settings.google_client_id,
                "redirect_uri": self.settings.google_redirect_uri,
                "response_type": "code",
                "scope": "openid email profile",
                "state": state,
            }
        )
        return f"{GOOGLE_AUTH_URL}?{query}"

    async def exchange(self, code: str, state: str) -> tuple[dict, str, str | None]:
        entry = self.states.pop(state, None)
        if not entry or entry[2] < time.time():
            raise HTTPException(400, "Invalid or expired state")
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": self.settings.google_client_id,
                    "client_secret": self.settings.google_client_secret,
                    "redirect_uri": self.settings.google_redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
        if resp.status_code != 200:
            raise HTTPException(400, "Google token exchange failed")
        info = await asyncio.to_thread(self._verify_id_token, resp.json()["id_token"])
        return info, entry[0], entry[1]

    def _verify_id_token(self, id_token: str) -> dict:
        from google.auth.transport import requests as g_requests
        from google.oauth2 import id_token as g_id_token

        try:
            return g_id_token.verify_oauth2_token(id_token, g_requests.Request(), self.settings.google_client_id)
        except ValueError:
            raise HTTPException(400, "Invalid Google id_token")
