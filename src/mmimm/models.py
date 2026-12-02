from dataclasses import asdict, dataclass, field
from decimal import Decimal


@dataclass
class User:
    id: str
    email: str
    name: str
    sub: str
    tg_id: int | None = None
    group_id: str | None = None
    categories: dict[str, list[list[str]]] | None = None


@dataclass
class Group:
    id: str
    name: str
    invite_code: str


@dataclass
class Expense:
    id: str
    user_id: str
    group_id: str | None
    amount: Decimal
    currency: str
    category: str
    note: str
    date: str
    created_at: str
    kind: str = "expense"

    def to_json(self) -> dict:
        d = asdict(self)
        d["amount"] = str(self.amount)
        return d

    @classmethod
    def from_json(cls, d: dict) -> "Expense":
        return cls(**{**d, "amount": Decimal(d["amount"])})


@dataclass
class Doc:
    users: list[User] = field(default_factory=list)
    groups: list[Group] = field(default_factory=list)
    expenses: list[Expense] = field(default_factory=list)
    categories: dict[str, list[list[str]]] | None = None
