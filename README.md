# LeadPilot

[Try the live demo](https://leadpilot-praneel-demo.praneelmohan2005.chatgpt.site/) · [Portfolio case study](https://praneelmohan.pages.dev/leadpilot)

Review inbound leads, inspect the evidence for each score, and approve a first-touch email. This working prototype follows the [Northwind portfolio mockup](https://praneelmohan.pages.dev/leadpilot.html). All six starter records are fictional. No outbound mail service is connected.

## Try it

Open **LeadPilot-Demo.html** in Chrome. Select Northwind Logistics, edit the message to Asha, save it, and approve. The demo stores records in browser storage when available. Reset demo replaces those records with the six examples. Use sample data on shared computers.

## Run the API and dashboard

From the project directory with Python 3.9–3.12 installed, run

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

Visit [the dashboard](http://127.0.0.1:8741/) or [API docs](http://127.0.0.1:8741/docs). The first launch seeds SQLite. Set LEAD_DB to choose another file. Alternatively run `docker compose up --build` with Docker Compose. Its named volume persists records across restarts.

Use only on a trusted local machine. The API has no authentication. Production deployment requires access controls, privacy review, request limits and monitoring.

## Workflow

- POST /api/leads accepts one JSON object with the sample CSV fields. GET /api/leads returns stored results.
- POST /api/import accepts a raw UTF-8 CSV body with the seven sample headers, up to 500 rows and 500 KB. Invalid rows reject the batch. Repeated imports create additional records.
- PUT /api/leads/{id} takes draft, approved and the current version. A stale version returns 409. Editing through the dashboard resets approval.
- POST /api/leads/{id}/research is optional. Set OPENAI_API_KEY before startup to enable the research button. This submits company, city and industry to the OpenAI Responses API and requests web search. Provider charges may apply. RESEARCH_MODEL overrides the default gpt-4.1-mini. Cited notes are temporary and require human verification. They never alter the score or draft.

```sh
curl -H 'Content-Type: text/csv' --data-binary @sample.csv http://127.0.0.1:8741/api/import
```

## Scoring assumptions

These illustrative rules reproduce the 86-point mockup. They are not calibrated conversion probabilities. Scores of 70 and above indicate good fit, 40–69 possible fit, and below 40 low fit.

| Input | Points |
| --- | ---: |
| Logistics, freight or distribution | 30 |
| 50–250 staff inclusive | 25 |
| Sales operations hiring this month | 18 |
| Role includes Head, VP, Founder, Director, Chief, CEO or COO | 13 |
| Mumbai, Bengaluru or Delhi | 14 |

Northwind earns 30 + 25 + 18 + 13. Pune receives no metro points. Change rules.json and rebuild to update both implementations. Drafts use templates and supplied fields. The synchronous Python workflow uses SQLite. Background workers, PostgreSQL, ClickHouse, R2 and automatic research are outside this prototype.

## Development and checks

The React UI is bundled into the single HTML file. With Node 22+ and npm, run `npm ci && npm run build` after editing ui.tsx, ui.css, rules.json or sample.csv. Commit the updated HTML.

```sh
python -m pip install pytest playwright
python -m pytest -q
# With Chrome installed and a fresh six-record local server running
python check_browser.py
```

The tests cover six labelled cases, draft content, CSV rejection and atomicity, approval conflicts and simulated research. The Chrome check compares the two score lists and exercises offline edits, persistence, CSV import and form entry. Screenshots stay local. CI runs the Python suite and frontend build on pushes and pull requests.
