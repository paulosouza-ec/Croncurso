from datetime import date
from types import SimpleNamespace
from typing import Any

from concurso_watch.db.supabase_repo import SupabaseRepository


class FakeQuery:
    def __init__(self, calls: list[dict[str, Any]], response_data: list[dict[str, Any]]) -> None:
        self._calls = calls
        self._response_data = response_data
        self._record: dict[str, Any] = {}
        self._calls.append(self._record)

    def update(self, payload: dict[str, Any]) -> "FakeQuery":
        self._record["update"] = payload
        return self

    def lt(self, column: str, value: str) -> "FakeQuery":
        self._record.setdefault("lt", []).append((column, value))
        return self

    def in_(self, column: str, values: list[str]) -> "FakeQuery":
        self._record["in_"] = (column, values)
        return self

    def or_(self, expression: str) -> "FakeQuery":
        self._record["or_"] = expression
        return self

    def execute(self) -> SimpleNamespace:
        return SimpleNamespace(data=self._response_data)


class FakeClient:
    def __init__(self, responses: list[list[dict[str, Any]]]) -> None:
        self.calls: list[dict[str, Any]] = []
        self._responses = list(responses)

    def table(self, name: str) -> FakeQuery:
        assert name == "concursos"
        data = self._responses.pop(0)
        return FakeQuery(self.calls, data)


def test_refresh_statuses_by_date_transitions_expected_statuses() -> None:
    repo = SupabaseRepository.__new__(SupabaseRepository)
    fake_client = FakeClient(
        responses=[
            [{"id": "c-1"}, {"id": "c-2"}],
            [{"id": "c-3"}],
        ]
    )
    repo._client = fake_client  # type: ignore[assignment]

    result = repo.refresh_statuses_by_date(today=date(2026, 12, 31))

    assert result == {"encerrados": 2, "em_andamento": 1}
    assert len(fake_client.calls) == 2

    encerrados_call = fake_client.calls[0]
    assert encerrados_call["update"] == {"status": "encerrado"}
    assert encerrados_call["lt"] == [("data_prova", "2026-12-31")]
    assert encerrados_call["in_"] == ("status", ["novo", "aberto", "retificado", "em_andamento"])

    em_andamento_call = fake_client.calls[1]
    assert em_andamento_call["update"] == {"status": "em_andamento"}
    assert em_andamento_call["lt"] == [("inscricao_fim", "2026-12-31")]
    assert em_andamento_call["or_"] == "data_prova.gte.2026-12-31,data_prova.is.null"
    assert em_andamento_call["in_"] == ("status", ["novo", "aberto", "retificado"])
