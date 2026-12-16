import csv
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from api.qualification import Lead, qualify
from api.app import app

sample = Path("tests/fixtures/legacy.csv").read_text()
cases = list(csv.DictReader(sample.splitlines()))


@pytest.mark.parametrize(
    "row,expected,hiring",
    zip(cases, [86, 82, 57, 57, 31, 0], [True, False, True, False, True, False]),
    ids=[r["company"] for r in cases],
)
def test_eval(row, expected, hiring):
    result = qualify(Lead(**row))
    assert result["score"] == expected == sum(e["points"] for e in result["evidence"])
    assert result["draft"].startswith("Hi " + row["contact"] + ",")
    assert row["company"] in result["draft"]
    assert ("growing its sales ops team" in result["draft"]) == hiring
    assert not result["approved"]


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("LEAD_DB", str(tmp_path / "test.db"))
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    return TestClient(app)


def test_delhivery_import(client):
    [row] = client.post("/api/import", content=Path("sample.csv").read_bytes()).json()
    assert row["company"] == "Delhivery" and row["contact"] == "Simulated contact"
    assert row["score"] == 43
    assert [e["points"] for e in row["evidence"]] == [30, 0, 0, 13, 0]


def test_import(client):
    assert (
        client.post("/api/import", content=sample.replace("540", "-10")).status_code
        == 422
    )
    assert client.get("/api/leads").json() == []
    assert len(client.post("/api/import", content=sample).json()) == 6
    assert client.post("/api/import", content=b"x" * 500001).status_code == 413


def test_approval(client):
    lead = client.post("/api/leads", json=cases[0]).json()
    assert lead["score"] == 86
    url = "/api/leads/" + str(lead["id"])
    change = dict(draft="Updated", version=1, approved=True)
    assert client.put(url, json={**change, "draft": " "}).status_code == 422
    assert client.put(url, json=change).json()["approved"]
    assert client.put(url, json=change).status_code == 409
    assert client.get("/api/leads").json()[0]["draft"] == "Updated"
    assert not client.put(url, json={**change, "approved": False, "version": 2}).json()[
        "approved"
    ]


def test_research(client, monkeypatch):
    client.post("/api/leads", json=cases[0])
    url = "/api/leads/1/research"
    assert client.post(url).status_code == 503
    monkeypatch.setenv("OPENAI_API_KEY", "fake")

    def mock(*args, **kwargs):
        assert "Asha" not in kwargs["json"]["input"]
        part = dict(
            text="Company profile",
            annotations=[dict(type="url_citation", url="https://example.org")],
        )
        return httpx.Response(
            200,
            request=httpx.Request("POST", args[0]),
            json={"output": [{"content": [part]}]},
        )

    monkeypatch.setattr(httpx, "post", mock)
    assert client.post(url).json()["links"] == ["https://example.org"]
