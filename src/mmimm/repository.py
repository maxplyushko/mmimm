import asyncio
import json
import secrets
import uuid
from dataclasses import asdict
from datetime import UTC, datetime
from decimal import Decimal
from typing import Protocol

from .models import Doc, Expense, Group, User
from .storage import BlobStorage


class Repository(Protocol):
    async def get_user(self, user_id: str) -> User | None: ...

    async def get_user_by_sub(self, sub: str) -> User | None: ...

    async def get_user_by_tg_id(self, tg_id: int) -> User | None: ...

    async def upsert_user(self, sub: str, email: str, name: str) -> User: ...

    async def link_telegram(self, user_id: str, tg_id: int) -> None: ...

    async def get_global_categories(self) -> dict[str, list[list[str]]] | None: ...

    async def set_categories(self, user_id: str | None, categories: dict[str, list[list[str]]]) -> None: ...

    async def get_group(self, group_id: str) -> Group | None: ...

    async def create_group(self, user_id: str, name: str) -> Group: ...

    async def join_group(self, user_id: str, invite_code: str) -> Group: ...

    async def add_expense(
        self, user_id: str, amount: Decimal, currency: str, category: str, note: str, date: str, kind: str = "expense"
    ) -> Expense: ...

    async def update_expense(
        self, user_id: str, expense_id: str, amount: Decimal, currency: str, category: str, note: str, date: str, kind: str
    ) -> Expense: ...

    async def delete_expense(self, user_id: str, expense_id: str) -> None: ...

    async def list_expenses(
        self, user_id: str, group: bool, date_from: str | None, date_to: str | None
    ) -> list[Expense]: ...


class RepositoryError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


class JsonRepository:
    def __init__(self, storage: BlobStorage):
        self.storage = storage
        self.lock = asyncio.Lock()
        self.doc = self._load()

    def _load(self) -> Doc:
        raw = self.storage.read().strip()
        if not raw:
            return Doc()
        d = json.loads(raw)
        return Doc(
            users=[User(**u) for u in d.get("users", [])],
            groups=[Group(**g) for g in d.get("groups", [])],
            expenses=[Expense.from_json(e) for e in d.get("expenses", [])],
            categories=d.get("categories"),
        )

    async def _persist(self) -> None:
        payload = {
            "users": [asdict(u) for u in self.doc.users],
            "groups": [asdict(g) for g in self.doc.groups],
            "expenses": [e.to_json() for e in self.doc.expenses],
            "categories": self.doc.categories,
        }
        await asyncio.to_thread(self.storage.write, json.dumps(payload, indent=1))

    async def get_user(self, user_id: str) -> User | None:
        return next((u for u in self.doc.users if u.id == user_id), None)

    async def get_user_by_sub(self, sub: str) -> User | None:
        return next((u for u in self.doc.users if u.sub == sub), None)

    async def get_user_by_tg_id(self, tg_id: int) -> User | None:
        return next((u for u in self.doc.users if u.tg_id == tg_id), None)

    async def upsert_user(self, sub: str, email: str, name: str) -> User:
        async with self.lock:
            user = await self.get_user_by_sub(sub)
            if user:
                user.email, user.name = email, name
            else:
                user = User(id=str(uuid.uuid4()), email=email, name=name, sub=sub)
                self.doc.users.append(user)
            await self._persist()
            return user

    async def link_telegram(self, user_id: str, tg_id: int) -> None:
        async with self.lock:
            for u in self.doc.users:
                if u.tg_id == tg_id:
                    u.tg_id = None
            user = await self.get_user(user_id)
            if user:
                user.tg_id = tg_id
            await self._persist()

    async def get_global_categories(self) -> dict[str, list[list[str]]] | None:
        return self.doc.categories

    async def set_categories(self, user_id: str | None, categories: dict[str, list[list[str]]]) -> None:
        async with self.lock:
            if user_id is None:
                self.doc.categories = categories
            else:
                (await self.get_user(user_id)).categories = categories
            await self._persist()

    async def get_group(self, group_id: str) -> Group | None:
        return next((g for g in self.doc.groups if g.id == group_id), None)

    async def create_group(self, user_id: str, name: str) -> Group:
        async with self.lock:
            user = await self.get_user(user_id)
            if user.group_id:
                raise RepositoryError(400, "Already in a group")
            name = name.strip()
            if not name:
                raise RepositoryError(400, "Group name is required")
            if any(g.name == name for g in self.doc.groups):
                raise RepositoryError(409, "Group name already taken")
            group = Group(id=str(uuid.uuid4()), name=name, invite_code=secrets.token_urlsafe(8))
            self.doc.groups.append(group)
            user.group_id = group.id
            await self._persist()
            return group

    async def join_group(self, user_id: str, invite_code: str) -> Group:
        async with self.lock:
            user = await self.get_user(user_id)
            if user.group_id:
                raise RepositoryError(400, "Already in a group")
            group = next((g for g in self.doc.groups if secrets.compare_digest(g.invite_code, invite_code)), None)
            if not group:
                raise RepositoryError(404, "Invalid invite code")
            user.group_id = group.id
            await self._persist()
            return group

    async def add_expense(
        self, user_id: str, amount: Decimal, currency: str, category: str, note: str, date: str, kind: str = "expense"
    ) -> Expense:
        async with self.lock:
            user = await self.get_user(user_id)
            expense = Expense(
                id=str(uuid.uuid4()),
                user_id=user_id,
                group_id=user.group_id,
                amount=amount,
                currency=currency,
                category=category,
                note=note,
                date=date,
                created_at=datetime.now(UTC).isoformat(),
                kind=kind,
            )
            self.doc.expenses.append(expense)
            await self._persist()
            return expense

    def _own_expense(self, user_id: str, expense_id: str) -> Expense:
        expense = next((e for e in self.doc.expenses if e.id == expense_id and e.user_id == user_id), None)
        if not expense:
            raise RepositoryError(404, "Expense not found")
        return expense

    async def update_expense(
        self, user_id: str, expense_id: str, amount: Decimal, currency: str, category: str, note: str, date: str, kind: str
    ) -> Expense:
        async with self.lock:
            expense = self._own_expense(user_id, expense_id)
            expense.amount, expense.currency, expense.category = amount, currency, category
            expense.note, expense.date, expense.kind = note, date, kind
            await self._persist()
            return expense

    async def delete_expense(self, user_id: str, expense_id: str) -> None:
        async with self.lock:
            self.doc.expenses.remove(self._own_expense(user_id, expense_id))
            await self._persist()

    async def list_expenses(
        self, user_id: str, group: bool, date_from: str | None, date_to: str | None
    ) -> list[Expense]:
        user = await self.get_user(user_id)
        if group and not user.group_id:
            raise RepositoryError(409, "User is not in a group")
        items = [
            e
            for e in self.doc.expenses
            if (e.group_id == user.group_id if group else e.user_id == user_id)
            and (not date_from or e.date >= date_from)
            and (not date_to or e.date <= date_to)
        ]
        return sorted(items, key=lambda e: (e.date, e.created_at), reverse=True)
