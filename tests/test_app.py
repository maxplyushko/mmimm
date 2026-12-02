import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

import pytest
from fastapi.testclient import TestClient

from mmimm import auth
from mmimm.app import create_app
from mmimm.config import Settings
from mmimm.repository import JsonRepository
from mmimm.storage import LocalFileStorage

BOT = "123:abc"


def make_settings(**kw):
    base = dict(
        jwt_secret="s3cret",
        allowed_emails=frozenset({"a@x.com"}),
        telegram_bot_token=BOT,
        telegram_webhook_secret="whsec",
    )
    return Settings(**{**base, **kw})


def init_data(tg_id=7, auth_date=None, bot=BOT, tamper=False):
    fields = {"auth_date": str(auth_date or int(time.time())), "user": json.dumps({"id": tg_id})}
    check = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", bot.encode(), hashlib.sha256).digest()
    h = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if tamper:
        fields["user"] = json.dumps({"id": 999})
    return urlencode({**fields, "hash": h})


@pytest.fixture
def ctx(tmp_path):
    path = str(tmp_path / "data.json")
    settings = make_settings(data_file=path)
    repo = JsonRepository(LocalFileStorage(path))
    app = create_app(settings, repo)
    return TestClient(app), repo, settings, path


async def make_user(repo, settings, sub="g1", email="a@x.com"):
    user = await repo.upsert_user(sub, email, "A")
    return user, {"Authorization": f"Bearer {auth.issue_token(settings, user.id)}"}


def test_init_data_valid():
    assert auth.verify_init_data(init_data(), BOT)["id"] == 7


def test_init_data_tampered_and_expired():
    from fastapi import HTTPException

    with pytest.raises(HTTPException):
        auth.verify_init_data(init_data(tamper=True), BOT)
    with pytest.raises(HTTPException):
        auth.verify_init_data(init_data(auth_date=int(time.time()) - 90000), BOT)


def test_webhook_secret(ctx):
    client = ctx[0]
    assert client.post("/api/telegram/webhook", json={}).status_code == 403
    assert client.post("/api/telegram/webhook", json={}, headers={"X-Telegram-Bot-Api-Secret-Token": "bad"}).status_code == 403
    assert client.post("/api/telegram/webhook", json={}, headers={"X-Telegram-Bot-Api-Secret-Token": "whsec"}).status_code == 200


def test_telegram_login_requires_link_then_works(ctx):
    import asyncio

    client, repo, settings, _ = ctx
    r = client.post("/api/auth/telegram", json={"initData": init_data(tg_id=7)})
    assert r.status_code == 409
    assert auth.decode_token(settings, r.json()["detail"]["linkToken"], "link")["tg_id"] == 7
    user, _ = asyncio.run(make_user(repo, settings))
    asyncio.run(repo.link_telegram(user.id, 7))
    r = client.post("/api/auth/telegram", json={"initData": init_data(tg_id=7)})
    assert r.status_code == 200 and r.json()["token"]


def test_expenses_scoping_and_persistence(ctx):
    import asyncio

    client, repo, settings, path = ctx
    u1, h1 = asyncio.run(make_user(repo, settings, "g1", "a@x.com"))
    u2, h2 = asyncio.run(make_user(repo, settings, "g2", "a@x.com"))
    assert client.post("/api/expenses", json={"amount": "0", "category": "food"}, headers=h1).status_code == 422
    assert client.post("/api/expenses", json={"amount": "12.50", "category": "food"}, headers=h1).status_code == 201
    code = client.post("/api/groups", json={"name": "fam"}, headers=h1).json()["group"]["inviteCode"]
    assert client.post("/api/groups/join", json={"code": "nope"}, headers=h2).status_code == 404
    assert client.post("/api/groups/join", json={"code": code}, headers=h2).status_code == 200
    client.post("/api/expenses", json={"amount": "3", "currency": "eur", "category": "bus", "date": "2026-01-02"}, headers=h2)
    assert len(client.get("/api/expenses", headers=h2).json()) == 1
    group = client.get("/api/expenses?scope=group", headers=h2).json()
    assert [e["currency"] for e in group] == ["EUR"]
    assert client.get("/api/expenses").status_code == 401
    reloaded = JsonRepository(LocalFileStorage(path))
    assert len(reloaded.doc.expenses) == 2 and str(reloaded.doc.expenses[0].amount) == "12.50"


def test_guest_login_flag(tmp_path):
    path = str(tmp_path / "data.json")
    repo = JsonRepository(LocalFileStorage(path))
    off = TestClient(create_app(make_settings(data_file=path, storage="drive"), repo))
    assert off.post("/api/auth/guest").status_code == 404
    assert off.get("/api/auth/guest").json() == {"enabled": False}
    on = TestClient(create_app(make_settings(data_file=path, storage="local"), repo))
    assert on.get("/api/auth/guest").json() == {"enabled": True}
    r = on.post("/api/auth/guest")
    assert r.status_code == 200
    me = on.get("/api/me", headers={"Authorization": f"Bearer {r.json()['token']}"}).json()
    assert me["name"] == "Guest" and me["currency"] == make_settings(data_file=path).default_currency.upper()


def test_expense_edit_delete_and_kind(ctx):
    import asyncio

    client, repo, settings, path = ctx
    _, h1 = asyncio.run(make_user(repo, settings, "g1", "a@x.com"))
    _, h2 = asyncio.run(make_user(repo, settings, "g2", "b@x.com"))
    created = client.post("/api/expenses", json={"amount": "5", "category": "pay", "kind": "income"}, headers=h1).json()
    assert created["kind"] == "income"
    assert client.post("/api/expenses", json={"amount": "5", "category": "x", "kind": "bogus"}, headers=h1).status_code == 422
    url = f"/api/expenses/{created['id']}"
    assert client.put(url, json={"amount": "9", "category": "pay"}, headers=h2).status_code == 404
    updated = client.put(url, json={"amount": "9", "category": "salary", "date": "2026-02-03"}, headers=h1).json()
    assert (updated["amount"], updated["kind"], updated["date"]) == ("9", "expense", "2026-02-03")
    assert client.delete(url, headers=h2).status_code == 404
    assert client.delete(url, headers=h1).status_code == 204
    assert client.get("/api/expenses", headers=h1).json() == []


def test_categories(ctx):
    import asyncio

    client, repo, settings, path = ctx
    _, h = asyncio.run(make_user(repo, settings))
    assert client.get("/api/me", headers=h).json()["categories"] is None
    body = {"expense": [[" Cats ", "🐈"], ["  ", "x"]], "income": [["Pay", ""]]}
    me = client.put("/api/me/categories", json=body, headers=h).json()
    assert me["categories"] == {"expense": [["Cats", "🐈"]], "income": [["Pay", ""]]}
    assert JsonRepository(LocalFileStorage(path)).doc.users[0].categories == me["categories"]
    assert client.put("/api/me/categories", json={"expense": [["", "x"]], "income": []}, headers=h).status_code == 422
    assert me["globalCategories"] is None
    g = {"expense": [["Rent", "🏠"]], "income": []}
    _, h2 = asyncio.run(make_user(repo, settings, "g2", "b@x.com"))
    client.put("/api/categories", json=g, headers=h)
    other = client.get("/api/me", headers=h2).json()
    assert (other["globalCategories"], other["categories"]) == (g, None)
    assert JsonRepository(LocalFileStorage(path)).doc.categories == g
