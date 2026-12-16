# LeadPilot

[Try the live demo](https://leadpilot.auto-aimation-xyz.workers.dev/) · [Portfolio case study](https://praneelmohan.pages.dev/leadpilot)

LeadPilot helps a sales rep decide which inbound leads to call first and what to ask. It reads public company pages, shows how five rules add up to a fit score, and drafts an email. The rep can edit the message, approve it for one recipient and send it now or [schedule it for later](#4-schedule-an-approved-email).

**Live CRM checks passed on 16 December 2026.** LeadPilot created one test contact in HubSpot Free and one test lead in a Salesforce Developer Edition playground. I verified both saved records using synthetic data. [View the read-only CRM walkthrough](https://leadpilot.auto-aimation-xyz.workers.dev/#crm) or [see the checks](#hubspot-and-salesforce-integrations).

**Try the Delhivery replay.** Open the [live app](https://leadpilot.auto-aimation-xyz.workers.dev/) and select **View replay** if you already have a saved workspace. Read the Careers excerpt, check the 43/100 score, then edit and approve a copy of the email. The replay has no recipient and cannot send mail.

**Run fresh research** creates a separate Delhivery lead with a simulated contact. Website content and AI drafts can change. Choose **Open in Gmail** to send or schedule a real approved draft without granting LeadPilot access to Gmail.

![LeadPilot dashboard showing Delhivery at 43 out of 100 with a simulated Head of Sales contact](images/dashboard.jpg)

## One lead from research to inbox

On 16 December 2026, I ran Delhivery through the deployed app. I used a simulated Head of Sales role and sent one approved test email to my own inbox. No message went to Delhivery.

### 1. Find a specific reason to write

The Worker checked the company name against the homepage and read the About and Careers pages. The [Careers page](https://www.delhivery.com/careers) mentioned “international freight solutions”. Workers AI used that phrase to draft a question about shipping needs. I could read the passage before deciding whether to use it.

![The research panel with the Delhivery Careers excerpt expanded and the cited phrase highlighted](images/research.jpg)

### 2. Explain the 43/100 score

| Signal | Evidence used in the test | Points |
| --- | --- | ---: |
| Industry | The website describes a logistics business. | 30 |
| Contact role | Head of Sales, a simulated decision-maker. | 13 |
| Team size | [75,251 people in Q2 FY27](https://www.delhivery.com/uploads/2026/10/EarningsPresentation_Q2FY27.pdf#page=10), outside the 50–250 target. | 0 |
| Location | The [Gurugram corporate office](https://www.delhivery.com/uploads/2026/08/Notice_FY26.pdf#page=1) falls outside the target cities. | 0 |
| Sales operations hiring | No current hiring signal was supplied. | 0 |

**43 points means possible fit.** The score measures how closely the inputs match the configured customer profile. It does not estimate the chance of a sale.

![Delhivery earns 30 points for logistics and 13 for the simulated role. The other three rules add zero.](images/score.jpg)

### 3. Edit, approve and send

I edited the opening question to ask how the team weighs shipment size against destination. I approved the exact recipient and draft, connected Gmail, reviewed the message again, then selected **Send now**.

![Approved Delhivery replay asking whether shipment size or destination determines who to call first](images/email.jpg)

The screenshot shows the approved copy in the public replay. It has no recipient, and sending is disabled.

### 4. Schedule an approved email

For a separate test on 16 December 2026, I approved a short test message for a private inbox. I waited for **Account · Saved**, chose **Schedule approved email**, set the local time and selected **Confirm schedule**. LeadPilot reserved the approval once and stored the encrypted message in Cloudflare D1.

A [private Google Apps Script](#personal-scheduled-sender) checks for due mail every five minutes. It can run with the browser closed. To change a queued draft, cancel it before the sender claims it, then review and approve the new copy.

| Scheduled delivery test | Time or result (IST) |
| --- | --- |
| Requested send time | 6:12 pm |
| Sender checked the queue | 6:15:21 pm |
| Gmail inbox receipt | 6:15:23 pm, 3 minutes 23 seconds after the requested time |
| Final check | One matching message in the inbox, **Sent via Gmail** in LeadPilot and zero active jobs |

I matched the subject, body and test reference in the receiving inbox. The sender has no inbox access. The five-minute interval explains why delivery can come after the selected time.

### What I verified

| Check | Result |
| --- | --- |
| Send now | LeadPilot recorded the send. I matched the subject and message body in the receiving Gmail inbox at 4:53 pm IST. |
| Duplicate prevention | A second reservation for the same approval returned HTTP 409. No duplicate email was sent. |
| Encrypted D1 sync | Save, restore, workspace isolation, stale-write rejection, update and deletion passed with test data. |
| [Automated tests](https://github.com/autoaimationxyz/leadpilot/actions) | 29 JavaScript tests and 10 Python tests passed. The automated tests simulate external services. |

These two live tests verify the delivery workflow. They do not establish conversion lift, time saved or deliverability at scale.

## Using the live workspace

- **Sign in → Register** creates an individual encrypted workspace. Choose a unique username and a long passphrase. The guest queue stays separate unless you copy it. Wait for **Account · Saved** before leaving. Sign in again after reloading. There is no recovery or reset for a forgotten passphrase.
- **Pipeline & insights → Research CSV template** provides the batch format. Import a CSV with company and website columns and confirm research. Rows without websites stay manual. Keep the tab open. Stop after a lead, or run the remaining queue later. Errors stay on the affected leads. The queue skips approved, sent and previously researched leads. A lookup replaces an unapproved draft.
- **Enrichment** looks for employee counts, office location and public name/title pairs on official pages. Omit contact, role and email for a leadership match. Check source excerpts before outreach. If the website leaves gaps, the app may send the company name to Wikidata. It uses only one unambiguous entity whose official website domain matches, and excludes end-dated leadership claims and employee counts over two calendar years old. The app does not guess email addresses. Unknown fields score zero.
- **Lead activity** stores the latest 100 events and notes per lead. Set a reminder in local time, then download the calendar alert for reminders while the tab is closed. A sent message can generate a separate follow-up draft requiring its own approval.
- **Pipeline & insights** reports leads, research, approvals, sends, replies, wins and conversion. Set stages manually. Conversion counts leads currently marked Won divided by all original leads. Examples and follow-ups are excluded. Manual Gmail confirmations are self-reported.

### HubSpot and Salesforce integrations

Both live tests used the same fictional contact. No customer data or outreach was involved.

| Saved record | Verification |
| --- | --- |
| **HubSpot Free**<br>![HubSpot contact named Test LeadPilot with the CRM Test role](images/hubspot.jpg) | I created the contact from the LeadPilot dashboard. One record matched the test email, name, company and role. I revoked the key and confirmed the contact remained. |
| **Salesforce Developer Edition**<br>![Salesforce lead named Test LeadPilot with the CRM Test title and a test company](images/salesforce.jpg) | I checked permissions through the live API and created one lead. A Salesforce query went from zero matches to one. First name, last name, email, company, title and city all matched. |

LeadPilot supports CSV imports and exports for HubSpot contacts and Salesforce leads. Map any custom columns during import. For a single live write, choose **Send to HubSpot** or **Send to Salesforce** under Lead activity. The Worker forwards only the selected fields and access credential. It does not retain credentials or run background CRM sync.

- HubSpot uses a [service key](https://developers.hubspot.com/changelog/service-keys) with `crm.objects.contacts.write` or a compatible existing private app token. Create contact does a real write.
- Salesforce uses your My Domain hostname and a short-lived OAuth access token from an API-enabled org. Trailhead playgrounds can use a hostname such as `example-dev-ed.trailblaze.my.salesforce.com`. **Check access only** reads Lead permissions without sending contact data. **Create lead** writes a new record. An existing record is never updated. Only use provider accounts you are authorised to manage. CSV exchange remains available without API access.

### Workspace privacy

The browser derives account keys with PBKDF2-SHA256 (600,000 iterations) using the normalized username as part of the salt. The passphrase and decryption key stay in the tab. D1 stores a hashed username, hashed access verifier and revisioned AES-GCM ciphertext. The encrypted snapshot limit is 1.6 MB. Use one editing tab at a time to avoid conflicts. Accounts can be deleted from the Account menu. Guest cloud sync codes still work separately.

## How the hosted app works

Add a lead with its company name and website, or import a [sample CSV](../sample.csv). CSV leads initially use the supplied fields. Choose **Research lead** to look up a company. Leave industry blank in the form for automatic classification. Reopen an approved draft before changing it.

The public Worker serves React and handles POST /api/qualify. No OpenAI key is required. Guest mode saves a local copy with optional encrypted D1 sync. Signed-in accounts save to D1. Cloudflare processes the company domain, name, role, city, staff count, hiring flag and industry. The model receives company name, job role and public website excerpts. Only use data you are permitted to process. Reset demo replaces the current records, including the synced copy if sync is enabled.

1. The Worker fetches the public HTTPS homepage and checks its title and description against the supplied brand. It follows only same-domain redirects with optional www. Sites without readable metadata or matching names can fail. A matching name is not proof of legal identity. The agent reads visible headings and paragraphs and checks up to four additional same-origin service, company, leadership and career pages. On sites without relevant links it tries standard paths. It skips inaccessible pages. Public pages may be cached for 30 minutes.
2. A small illustrative Naive Bayes classifier infers industry from the text. When uncertain, the agent uses the model classification, then the entered industry if still unknown. The rep can supply staff count, role and location. The app tries to fill missing values from website evidence. Hiring is always supplied by the rep.
3. Workers AI calls read_source or find_passages over the retrieved pages. A failed search allows one more attempt. Without a usable selection, the Worker uses all excerpts. Cloudflare Workers AI generates a subject, opening question and supporting quote. The Worker checks the quote against the cited page and draft, tries an alternate model on failure, then uses a labelled fallback if needed. The product description and closing use fixed copy. Review every claim before using a draft.
4. Requests are limited per Cloudflare location to six per IP and 30 total per minute. These are abuse controls, not a global spending cap. Workers AI usage counts against the account allowance. D1 and AI calls stop working at the free plan limits. No paid enrichment service or email relay is required.

### Cloud sync

Choose **Cloud sync → Save this workspace to D1** to upload your browser records. Copy the private code to a password manager. Open LeadPilot on another device, choose Cloud sync, and enter that code. Reload to pull updates. The code is a bearer credential for the workspace. Anyone with it can read, change or delete the records. There is no account recovery. Disconnecting keeps your local copy. Delete the cloud copy separately before discarding the code if needed.

The browser derives separate encryption and access keys from a random 256-bit code. D1 stores an encrypted AES-GCM snapshot, a hashed access identifier, revision and update time. The encrypted payload limit is 1.6 MB. A stale write is rejected. Wait for **D1 synced** before closing the tab. If sync pauses, preserve any local changes before loading the latest cloud copy. Browser storage contains the local records and code, so avoid shared devices.

### Approved Gmail delivery

**Open in Gmail** is the default for guests and signed-in users. Add a recipient before approval, then choose **Open in Gmail**. Check the selected Google account, recipient and draft there. Use Gmail’s Send or Schedule send menu. The draft and recipient travel in the compose URL and may appear in browser history. Record the send manually after confirming it. The app cannot track changes or delivery in that window. Gmail manages its own scheduled messages separately from LeadPilot’s personal sender.

**Direct API sending** requires a signed-in LeadPilot workspace. Sign in before adding the lead or copy the guest queue at registration. The Google Cloud project is in production with the send-only scope. The send-only permission is unverified. Google may show a warning and applies a [100-user cap](https://support.google.com/cloud/answer/13464323?hl=en) to this flow. An optional email column is accepted in the live CSV import. Enter a single recipient, review or edit the draft and choose **Approve**. Then choose **Optional direct sending → Review direct send → Connect Gmail**, select the sending account and review Google's permission prompt. Only **Send now** dispatches a message. Cancel closes the dialog without sending. Reopening, editing or researching again requires new approval.

For direct sending, the approval snapshot binds recipient, subject and body. The browser rechecks the current copy and any synced version before delivery. The Worker verifies the workspace credential and revision, then atomically reserves the random approval ID in D1 before the browser submits the MIME message directly to Gmail. Only the ID and timestamp are recorded in the dispatch table. A failed or uncertain send never retries automatically. Check Gmail Sent before reopening and approving a new attempt. This is a single-user review flow, not a multi-user compliance system.

Gmail access uses only gmail.send. No access token or refresh token is stored in the workspace or sent to Cloudflare. The in-memory token is discarded on cancellation or after the send attempt. Revoke permission at [Google Account connections](https://myaccount.google.com/connections). With direct API sending, Gmail receives the message and recipient when you send. Google API data is used only for user-requested delivery, in accordance with the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including Limited Use requirements.

### Personal scheduled sender

1. Sign in and open **Scheduled mail**. Copy [Sender.gs](../Sender.gs) into a new private Google Apps Script project under the account that should send your messages. Use only one sender per workspace. If hosting your own Worker, change the script endpoint to your HTTPS origin.
2. Copy the private sender key from LeadPilot and put it in **Project Settings → Script Properties** under `LEADPILOT_KEY`. Never share this key or put it in source control. Run `installLeadPilot` and authorise Google MailApp, outbound requests and the timer. Refresh the sender in LeadPilot. No inbox read access is required.
3. Review and approve each message with its recipient. Wait for **Account · Saved**, choose **Schedule approved email**, then confirm a time within 90 days. This also works on separately approved follow-ups. Cancel under Scheduled mail before a job is claimed. Cancellation clears approval.
4. The private timer checks every five minutes and claims up to five due messages per run, subject to Google quotas. The browser can be closed. The Worker decrypts each due message for the paired script and erases its queued body on claim. Jobs over an hour late expire. A lost acknowledgement is treated as uncertain and never automatically retried. Check the sending account. No reply detection or automated stop-on-reply is implied.
5. Cancel remaining scheduled jobs, disconnect in LeadPilot and run `stopLeadPilot` in Google to remove the timer. Delete the script property when finished.

The optional sender requires its own Google consent. It does not change the public verification status of the direct Gmail API client. [Privacy](https://leadpilot.auto-aimation-xyz.workers.dev/privacy) and [Terms](https://leadpilot.auto-aimation-xyz.workers.dev/terms) are available on the Worker.

### Deploy your own Worker

Use Node 22.12 or newer. Authenticate Wrangler with a Cloudflare account that has Workers and Workers AI access. Pick a unique Worker name and rate limit namespace IDs in wrangler.jsonc. Create your own D1 database and replace the database ID in wrangler.jsonc. Apply schema.sql in the D1 console or via Wrangler. For Gmail, enable Gmail API in a Google project, create a web OAuth client for your exact HTTPS origin, add gmail.send and your approved test users, and replace the public client ID in gmail.mjs. No client secret belongs in the browser. The build embeds the React bundle in the Worker.

```sh
npm ci
npx wrangler login
npx wrangler d1 create leadpilot-db
# Set your database ID in wrangler.jsonc before applying the schema.
npx wrangler d1 execute leadpilot-db --remote --file=schema.sql
npm test && npm run eval
npm run deploy
```

GET /api/health reports the configured model. Check the engine field on each qualification result to distinguish live inference from fallback.

```sh
curl -H 'Content-Type: application/json' https://leadpilot.auto-aimation-xyz.workers.dev/api/qualify \
  -d '{"company":"Flexport","website":"www.flexport.com","role":"Head of Sales","city":"Delhi","staff":120,"hiring":false,"industry":"Unknown"}'
```

## Offline demo

Download [LeadPilot-Demo.html](https://github.com/autoaimationxyz/leadpilot/raw/main/LeadPilot-Demo.html) and open it in Chrome. Review the saved Careers excerpt, check the 43/100 score, then edit and approve the email. The replay works offline. Following external source links requires internet access. There is no recipient or send action.

**Sample CSV** downloads the same [Delhivery row](../sample.csv) with a simulated contact. Importing it offline adds a fresh copy of the replay. Changing the inputs gives you a new score and a template draft. The browser saves edits locally when storage is available. **Reset demo** replaces all local leads with one fresh replay.

## Separate local FastAPI and SQLite version

From the project directory with Python 3.9–3.12 installed, run

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m api.app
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

The hosted app, offline demo and local API share the weights in [rules.json](../rules.json). They are not calibrated conversion probabilities. Scores of 70 and above indicate good fit, 40–69 possible fit, and below 40 low fit.

| Input | Points |
| --- | ---: |
| Logistics, freight or distribution | 30 |
| 50–250 staff inclusive | 25 |
| Sales operations hiring this month | 18 |
| Role includes Head, VP, Founder, Director, Chief, CEO or COO | 13 |
| Mumbai, Bengaluru or Delhi | 14 |

Delhivery earns 30 industry points and 13 role points. Rebuild after changing the rules. The local API generates template drafts from supplied fields. The synchronous Python workflow uses SQLite. Background workers, PostgreSQL, ClickHouse, R2 and automatic research are outside this prototype.

## Development and checks

The React UI is bundled into the single HTML file. With Node 22+ and npm, run `npm ci && npm run build` after editing ui/ui.tsx, ui/ui.css, rules.json or sample.csv. Commit the updated HTML.

```sh
python -m pip install pytest playwright
python -m pytest -q
# With Chrome installed and a fresh Delhivery-seeded local server running
python tests/check_browser.py
```

The Python tests cover the Delhivery import, six additional scoring cases, draft content, CSV rejection and atomicity, approval conflicts and simulated research. The Chrome check compares the two score lists and exercises offline edits, persistence, CSV import and form entry. Browser checks save their screenshots locally. CI runs the Python suite, Worker tests and both builds on pushes and pull requests.

To test the signed-in workflow locally, build with `npm run build:worker`, start `node tests/preview.mjs` and run `python tests/check_pipeline.py` in another terminal. The preview uses a temporary in-memory database, simulated official pages and an intercepted Gmail handoff. No CRM record or email is sent.

Run `python tests/check_schedule.py` against the test preview to check pairing, scheduling and cancellation with a simulated sender.

Run `python tests/check_guest.py` against the preview to check mobile and desktop Gmail compose without contacting Google or sending mail.
