import csv
import io
import json
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, ConfigDict, ValidationError

from .qualification import Lead, qualify, research

app = FastAPI(title="LeadPilot")


@contextmanager
def database():
    conn = sqlite3.connect(os.getenv("LEAD_DB", "leads.db"))
    try:
        with conn:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS leads(id INTEGER PRIMARY KEY, data TEXT)"
            )
            yield conn
    finally:
        conn.close()


def add(conn, lead, source):
    record = dict(**qualify(lead), source=source, version=1)
    key = conn.execute(
        "INSERT INTO leads(data) VALUES (?)", (json.dumps(record),)
    ).lastrowid
    return dict(id=key, **record)


def batch(raw, source):
    try:
        reader = csv.DictReader(io.StringIO(raw.lstrip("\ufeff")), strict=True)
        if sorted(reader.fieldnames or []) != sorted(Lead.model_fields):
            raise HTTPException(422, "Use the sample CSV headers")
        rows = [Lead.model_validate(row) for row in reader]
    except (ValidationError, csv.Error) as exc:
        raise HTTPException(422, f"Invalid CSV at line {reader.line_num}") from exc
    if not 1 <= len(rows) <= 500:
        raise HTTPException(422, "Import 1 to 500 rows")
    with database() as conn:
        return [add(conn, lead, source) for lead in rows]


@app.get("/", response_class=HTMLResponse)
def dashboard():
    mode = "on" if os.getenv("OPENAI_API_KEY") else "off"
    return (
        Path("LeadPilot-Demo.html")
        .read_text()
        .replace('data-mode="demo"', f'data-mode="api" data-research="{mode}"', 1)
    )


@app.get("/api/leads")
def listing():
    with database() as conn:
        return [
            dict(id=i, **json.loads(data))
            for i, data in conn.execute("SELECT * FROM leads")
        ]


@app.post("/api/leads", status_code=201)
def create(lead: Lead):
    with database() as conn:
        return add(conn, lead, "Form")


@app.post("/api/import")
async def upload(request: Request):
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > 500000:
            raise HTTPException(413, "CSV exceeds 500 KB")
    try:
        return batch(raw.decode(), "CSV")
    except UnicodeError:
        raise HTTPException(422, "Use UTF-8 CSV")


class Review(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True, str_min_length=1, str_max_length=3000
    )
    draft: str
    approved: bool
    version: int


def read(conn, key):
    row = conn.execute("SELECT data FROM leads WHERE id=?", (key,)).fetchone()
    if not row:
        raise HTTPException(404, "Lead not found")
    return json.loads(row[0])


@app.put("/api/leads/{key}")
def review(key: int, change: Review):
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        record = read(conn, key)
        if record["version"] != change.version:
            raise HTTPException(409, "Lead changed. Reload before reviewing.")
        record.update(change.model_dump(), version=change.version + 1)
        conn.execute("UPDATE leads SET data=? WHERE id=?", (json.dumps(record), key))
        return dict(id=key, **record)


@app.post("/api/leads/{key}/research")
def investigate(key: int):
    with database() as conn:
        row = read(conn, key)
    try:
        return research(Lead(**{k: row[k] for k in Lead.model_fields}))
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc


if __name__ == "__main__":
    if not listing():
        batch(Path("sample.csv").read_text(), "Sample")
    import uvicorn

    uvicorn.run(app, host=os.getenv("HOST", "127.0.0.1"), port=8741)
