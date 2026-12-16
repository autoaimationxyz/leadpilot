# LeadPilot

[Live demo](https://leadpilot.auto-aimation-xyz.workers.dev/) · [Case study](https://praneelmohan.pages.dev/leadpilot) · [Evaluation data](evals/) · [Setup and screenshots](docs/guide.md)

LeadPilot helps sales reps decide who to call first. An AI agent selects evidence from company websites. Five rules explain the score, and a rep edits and approves the email before sending.

**Try it** — Open Delhivery to inspect the saved 43/100 score. Choose **Run fresh research** to see a new tool selection and draft. The replay has a simulated contact and cannot send.

**Measured results** — 26 of 28 labelled examples matched both industry and score. On six live websites, all six drafts quoted the cited page. The model identified four industries correctly and the combined classifier identified six.

![Delhivery dashboard, research excerpt, score breakdown and approved draft](docs/images/walkthrough.gif)

## How it works

```mermaid
flowchart TD
  A[React dashboard] --> B[Cloudflare Worker]
  B --> C[Company website excerpts]
  C --> D[Workers AI chooses read_source or find_passages]
  D --> E[Quote check and draft]
  C --> F[Industry classification and five scoring rules]
  E --> G[Rep reviews evidence and score]
  F --> G
  G --> H[Approve exact email]
  H --> I[Open in Gmail to send or schedule]
  H --> L[Optional direct or paired sender]
  G --> J[Confirm HubSpot or Salesforce write]
  A <-->|Encrypted workspace| K[(D1)]
```

The agent can read retrieved text. It has no Gmail or CRM tools. **Open in Gmail** is the default for guests and signed-in users. Review the approved draft and send or schedule it in Gmail without granting LeadPilot access. Signed-in users can also use a paired sender or opt into direct sending. The direct Gmail permission is unverified, so Google may show a warning and limits authorisations to 100 users.

I previously verified [immediate and scheduled Gmail delivery](docs/guide.md#what-i-verified) in a test inbox and checked [HubSpot and Salesforce records](docs/guide.md#hubspot-and-salesforce-integrations) with synthetic data. [View the CRM replay](https://leadpilot.auto-aimation-xyz.workers.dev/#crm).

## Reproduce the checks

Use Node 22.12+ and Python 3.12. These commands use local fixtures.

```sh
npm ci
npm run build:worker
npm test
npm run eval
python -m pip install -r requirements.txt pytest
python -m pytest -q
```

[Architecture and trade-offs](docs/design.md) · [Offline demo](https://github.com/autoaimationxyz/leadpilot/raw/main/LeadPilot-Demo.html) · [Sample CSV](sample.csv) · [Separate local FastAPI version](docs/guide.md#separate-local-fastapi-and-sqlite-version)
