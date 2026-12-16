# LeadPilot

[Try the live demo](https://leadpilot.auto-aimation-xyz.workers.dev/) · [Portfolio case study](https://praneelmohan.pages.dev/leadpilot)

Review inbound leads, inspect the evidence for each score, and approve a first-touch email. This working prototype follows the [Northwind portfolio mockup](https://praneelmohan.pages.dev/leadpilot.html). All six starter records are fictional. The hosted app supports send-only Gmail for authorised testers. The offline file and Python app do not send mail.

## Live Cloudflare app

Select **Research Flexport** for a live example with a fictional contact and illustrative lead details. Or choose **Add lead**, supply a company name and homepage domain, enter the rep's information about the prospect, and choose **Qualify lead**. Leave industry blank for automatic classification. CSV imports start with input-only scores. Use **Research lead** on an imported row to add its website. Reopen an approved draft before refreshing research.

The public Worker serves React and handles POST /api/qualify. No OpenAI key is required. The browser keeps a local copy. Encrypted D1 sync is optional. Cloudflare processes the company domain, name, role, city, staff count, hiring flag and industry. The model receives company name, job role and public website excerpts. Only use data you are permitted to process. Reset demo replaces the current records, including the synced copy if sync is enabled.

1. The Worker fetches the public HTTPS homepage and checks its title and description against the supplied brand. It follows only same-domain redirects with optional www. Sites without readable metadata or matching names can fail. A matching name is not proof of legal identity. The agent reads visible headings and paragraphs and checks up to three additional same-origin service, company and career pages. On sites without relevant links it tries standard paths. It skips inaccessible pages. Public pages may be cached for 30 minutes.
2. A small illustrative Naive Bayes classifier infers industry from the text. When uncertain, the agent uses the model classification, then the entered industry if still unknown. Other score inputs come from the rep. The service does not independently verify headcount, location or hiring.
3. Cloudflare Workers AI generates a subject, opening question and supporting quote. The Worker checks the quote against the cited page and draft, tries an alternate model on failure, then uses a labelled fallback if needed. The product description and closing use fixed copy. Review every claim before using a draft.
4. Requests are limited per Cloudflare location to six per IP and 30 total per minute. These are abuse controls, not a global spending cap. Workers AI usage counts against the account allowance. D1 and AI calls stop working at the free plan limits. No paid enrichment service or email relay is required.

### Cloud sync

Choose **Cloud sync → Save this workspace to D1** to upload your browser records. Copy the private code to a password manager. Open LeadPilot on another device, choose Cloud sync, and enter that code. Reload to pull updates. The code is a bearer credential for the workspace. Anyone with it can read, change or delete the records. There is no account recovery. Disconnecting keeps your local copy. Delete the cloud copy separately before discarding the code if needed.

The browser derives separate encryption and access keys from a random 256-bit code. D1 stores an encrypted AES-GCM snapshot, a hashed access identifier, revision and update time. The encrypted payload limit is 1.6 MB. A stale write is rejected. Wait for **D1 synced** before closing the tab. If sync pauses, preserve any local changes before loading the latest cloud copy. Browser storage contains the local records and code, so avoid shared devices.

### Approved Gmail delivery

The Gmail API client is in Google testing mode. Only added test users can connect. An optional email column is accepted in the live CSV import. Enter a single recipient, review or edit the draft and choose **Approve**. Then choose **Review & send with Gmail → Connect Gmail**, select the sending account and review Google's permission prompt. Google may show a test-app notice. Only **Send now** dispatches a message. Cancel closes the dialog without sending. Reopening, editing or researching again requires new approval.

The approval snapshot binds recipient, subject and body. The browser rechecks the current copy and any synced version before delivery. The Worker atomically reserves the random approval ID in D1 before the browser submits the MIME message directly to Gmail. Only the ID and timestamp are recorded in the dispatch table. A failed or uncertain send never retries automatically. Check Gmail Sent before reopening and approving a new attempt. This is a single-user review flow, not a multi-user compliance system.

Gmail access uses only gmail.send. No access token or refresh token is stored in the workspace or sent to Cloudflare. The in-memory token is discarded on cancellation or after the send attempt. Revoke permission at [Google Account connections](https://myaccount.google.com/connections). Gmail receives the message and recipient when you send. Google API data is used only for user-requested delivery, in accordance with the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including Limited Use requirements.

### Deploy your own Worker

Use Node 22.12 or newer. Authenticate Wrangler with a Cloudflare account that has Workers and Workers AI access. Pick a unique Worker name and rate limit namespace IDs in wrangler.jsonc. Create your own D1 database and replace the database ID in wrangler.jsonc. Apply schema.sql in the D1 console or via Wrangler. For Gmail, enable Gmail API in a Google project, create a web OAuth client for your exact HTTPS origin, add gmail.send and your approved test users, and replace the public client ID in gmail.mjs. No client secret belongs in the browser. The build embeds the React bundle in the Worker.

```sh
npm ci
npx wrangler login
npx wrangler d1 create leadpilot-db
# Set your database ID in wrangler.jsonc before applying the schema.
npx wrangler d1 execute leadpilot-db --remote --file=schema.sql
node --test worker.test.mjs
npm run deploy
```

GET /api/health reports the configured model. Check the engine field on each qualification result to distinguish live inference from fallback.

```sh
curl -H 'Content-Type: application/json' https://leadpilot.auto-aimation-xyz.workers.dev/api/qualify \
  -d '{"company":"Flexport","website":"www.flexport.com","role":"Head of Sales","city":"Delhi","staff":120,"hiring":false,"industry":"Unknown"}'
```

## Offline demo

Open **LeadPilot-Demo.html** in Chrome. Select Northwind Logistics, edit the message to Asha, save it, and approve. The demo stores records in browser storage when available. Reset demo replaces those records with the six examples. Use sample data on shared computers.

## Separate local FastAPI and SQLite version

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

The Python tests cover six labelled cases, draft content, CSV rejection and atomicity, approval conflicts and simulated research. The Chrome check compares the two score lists and exercises offline edits, persistence, CSV import and form entry. Screenshots stay local. CI runs the Python suite, Worker tests and both builds on pushes and pull requests.
