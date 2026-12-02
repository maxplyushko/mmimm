import hmac
from datetime import date as date_cls
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel, Field

from . import auth
from .models import User
from .repository import RepositoryError

router = APIRouter(prefix="/api")
CurrentUser = Annotated[User, Depends(auth.current_user)]


class TelegramLogin(BaseModel):
    init_data: str = Field(alias="initData")


class GroupCreate(BaseModel):
    name: str


class GroupJoin(BaseModel):
    code: str


class ExpenseCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    currency: str | None = Field(default=None, pattern=r"^[A-Za-z]{3}$")
    category: str = Field(min_length=1, max_length=64)
    note: str = Field(default="", max_length=500)
    date: date_cls | None = None
    kind: Literal["expense", "income"] = "expense"


CategoryName = Annotated[str, Field(min_length=1, max_length=64)]
CategoryIcon = Annotated[str, Field(max_length=16)]
CategoryList = Annotated[list[tuple[CategoryName, CategoryIcon]], Field(max_length=50)]


class Categories(BaseModel):
    expense: CategoryList
    income: CategoryList


def expense_out(e) -> dict:
    return {**e.to_json()}


async def user_out(request: Request, user: User) -> dict:
    group = await request.app.state.repo.get_group(user.group_id) if user.group_id else None
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "telegramLinked": user.tg_id is not None,
        "currency": request.app.state.settings.default_currency.upper(),
        "categories": user.categories,
        "globalCategories": await request.app.state.repo.get_global_categories(),
        "group": {"id": group.id, "name": group.name, "inviteCode": group.invite_code} if group else None,
    }


@router.get("/auth/google/start")
async def google_start(request: Request, mode: str = "web", link: str | None = None):
    if mode not in ("web", "tg"):
        raise HTTPException(400, "Invalid mode")
    if mode == "tg":
        if not link:
            raise HTTPException(400, "Missing link token")
        auth.decode_token(request.app.state.settings, link, "link")
    return RedirectResponse(request.app.state.google.auth_url(mode, link))


@router.get("/auth/google/callback")
async def google_callback(request: Request, code: str, state: str):
    app = request.app.state
    info, mode, link = await app.google.exchange(code, state)
    email = info.get("email", "")
    if not info.get("email_verified") or not app.settings.email_allowed(email):
        raise HTTPException(403, "Email not allowed")
    user = await app.repo.upsert_user(info["sub"], email, info.get("name") or email)
    if mode == "tg":
        claims = auth.decode_token(app.settings, link, "link")
        await app.repo.link_telegram(user.id, claims["tg_id"])
        return HTMLResponse("<p>Signed in. Return to Telegram and tap continue.</p>")
    token = auth.issue_token(app.settings, user.id)
    return RedirectResponse(f"/#token={token}")


@router.get("/auth/guest")
async def guest_enabled(request: Request):
    return {"enabled": request.app.state.settings.guest_login}


@router.post("/auth/guest")
async def guest_login(request: Request):
    app = request.app.state
    if not app.settings.guest_login:
        raise HTTPException(404, "Not found")
    user = await app.repo.upsert_user("guest", "guest@local", "Guest")
    return {"token": auth.issue_token(app.settings, user.id)}


@router.post("/auth/telegram")
async def telegram_login(request: Request, body: TelegramLogin):
    app = request.app.state
    if not app.settings.telegram_bot_token:
        raise HTTPException(503, "Telegram not configured")
    tg_user = auth.verify_init_data(body.init_data, app.settings.telegram_bot_token)
    user = await app.repo.get_user_by_tg_id(tg_user["id"])
    if not user or not app.settings.email_allowed(user.email):
        raise HTTPException(409, detail={"linkToken": auth.issue_link_token(app.settings, tg_user["id"])})
    return {"token": auth.issue_token(app.settings, user.id)}


@router.post("/telegram/webhook")
async def telegram_webhook(request: Request, x_telegram_bot_api_secret_token: Annotated[str | None, Header()] = None):
    app = request.app.state
    secret = app.settings.telegram_webhook_secret
    if not secret:
        raise HTTPException(401, "Webhook secret not configured")
    if not hmac.compare_digest(x_telegram_bot_api_secret_token or "", secret):
        raise HTTPException(403, "Forbidden")
    update = await request.json()
    message = update.get("message") or {}
    if (message.get("text") or "").startswith("/start") and app.telegram:
        await app.telegram.send_start(message["chat"]["id"])
    return {"ok": True}


@router.get("/me")
async def me(request: Request, user: CurrentUser):
    return await user_out(request, user)


async def _set_categories(request: Request, user_id: str | None, body: Categories) -> None:
    cats = {k: [[n.strip(), i.strip()] for n, i in v if n.strip()] for k, v in body.model_dump().items()}
    await request.app.state.repo.set_categories(user_id, cats)


@router.put("/me/categories")
async def set_my_categories(request: Request, user: CurrentUser, body: Categories):
    await _set_categories(request, user.id, body)
    return await user_out(request, user)


@router.put("/categories")
async def set_global_categories(request: Request, user: CurrentUser, body: Categories):
    await _set_categories(request, None, body)
    return await user_out(request, user)


@router.post("/groups")
async def create_group(request: Request, user: CurrentUser, body: GroupCreate):
    try:
        await request.app.state.repo.create_group(user.id, body.name)
    except RepositoryError as e:
        raise HTTPException(e.status, e.message)
    return await user_out(request, user)


@router.post("/groups/join")
async def join_group(request: Request, user: CurrentUser, body: GroupJoin):
    try:
        await request.app.state.repo.join_group(user.id, body.code)
    except RepositoryError as e:
        raise HTTPException(e.status, e.message)
    return await user_out(request, user)


@router.post("/expenses", status_code=201)
async def add_expense(request: Request, user: CurrentUser, body: ExpenseCreate):
    settings = request.app.state.settings
    expense = await request.app.state.repo.add_expense(
        user.id,
        body.amount,
        (body.currency or settings.default_currency).upper(),
        body.category.strip(),
        body.note.strip(),
        (body.date or date_cls.today()).isoformat(),
        body.kind,
    )
    return expense_out(expense)


@router.put("/expenses/{expense_id}")
async def update_expense(request: Request, user: CurrentUser, expense_id: str, body: ExpenseCreate):
    settings = request.app.state.settings
    try:
        expense = await request.app.state.repo.update_expense(
            user.id,
            expense_id,
            body.amount,
            (body.currency or settings.default_currency).upper(),
            body.category.strip(),
            body.note.strip(),
            (body.date or date_cls.today()).isoformat(),
            body.kind,
        )
    except RepositoryError as e:
        raise HTTPException(e.status, e.message)
    return expense_out(expense)


@router.delete("/expenses/{expense_id}", status_code=204)
async def delete_expense(request: Request, user: CurrentUser, expense_id: str):
    try:
        await request.app.state.repo.delete_expense(user.id, expense_id)
    except RepositoryError as e:
        raise HTTPException(e.status, e.message)


@router.get("/expenses")
async def list_expenses(
    request: Request,
    user: CurrentUser,
    scope: str = Query("me", pattern="^(me|group)$"),
    date_from: str | None = Query(None, alias="from"),
    date_to: str | None = Query(None, alias="to"),
):
    try:
        items = await request.app.state.repo.list_expenses(user.id, scope == "group", date_from, date_to)
    except RepositoryError as e:
        raise HTTPException(e.status, e.message)
    return [expense_out(e) for e in items]
