# LeadPilot

[Live demo](https://leadpilot.auto-aimation-xyz.workers.dev/) · [Case study](https://praneelmohan.pages.dev/leadpilot) · [Evaluation data](evals/) · [Setup and screenshots](docs/guide.md)

The live application runs on Cloudflare Workers with D1 and Workers AI. FastAPI and SQLite power a separate local version.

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


## Evaluation scope

The fixed 28-case baseline and the 14 new challenge cases test the local industry classifier and scoring rules. They do not measure the hosted LLM or sales conversion.

| Fixture | Industry | Exact score | Rules with reference labels |
| --- | ---: | ---: | ---: |
| Original | 26/28 | 26/28 | 28/28 |
| Challenge | 12/14 | 13/14 | 14/14 |

A software provider serving freight brokers still scores too highly. A maritime insurer returns Unknown, which happens to give the correct score. Keep ambiguous enquiries in human review.

## Observing the Worker

The planner emits one structured event per run, including a bounded fallback reason, inference attempts, cache hits and elapsed milliseconds. Completed research emits its own duration and draft path. Pass a JSON lines export of those events to `node evals/metrics.mjs` for counts, fallback rate, mean and p95 latency. Missing observations stay null. Model calls alone cannot establish billing cost. Compare usage with the actual provider bill.

Run `npm run build:worker` to regenerate the offline HTML and Worker bundle. The offline snapshot is committed for download. Use `npm run deploy` from the authorised Cloudflare account to release a new Worker version. The GitHub evaluation workflow alone does not publish a Worker.
