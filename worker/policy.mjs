const terms = `<h1>Terms of use</h1>
<p>LeadPilot is a demonstration and a sales workspace. Use it only for contacts and company information you are authorised to process. Do not use it for spam, unsolicited bulk mail, impersonation or illegal activity. Respect opt-outs and applicable laws.</p>
<p>Website facts and AI drafts may be incorrect. Verify sources, names, addresses and the entire message before approval. Scores are rules-based indicators of fit. They do not predict conversion.</p>
<p>You control your connected accounts, credentials and scheduled messages. Cancel pending email before withdrawing permission. Check the sender account for uncertain delivery. Free service quotas, provider availability and timing can affect processing. Keep a backup and protect your passphrase.</p>`;
const privacy = `<h1>Privacy and Google data</h1>
<p>LeadPilot uses company details, contact information, notes and drafts to research leads, score fit and help you send approved email. The public replay uses a simulated contact.</p>
<h2>Storage and removal</h2>
<p>Guest data stays in browser storage unless you use cloud features. Clear site data to remove the local copy. Cloud sync and signed-in accounts store encrypted snapshots in Cloudflare D1 until you delete the cloud copy or account. Sign-in uses a hashed username and access verifier. Lost passphrases cannot be recovered.</p>
<h2>Company research and CRM</h2>
<p>Cloudflare processes company fields and roles. Workers AI receives company name, role and public website excerpts. When fields are missing, Wikidata can receive the company name. Review public results for errors. CRM exports create local files. Only an explicit CRM request forwards your selected contact fields and access credential to HubSpot or Salesforce through the Worker. The application does not retain CRM tokens.</p>
<h2>Google account access</h2>
<p>Direct Gmail delivery requests only gmail.send permission. The Google access token stays in the browser for the selected action. LeadPilot uses it to send the approved recipient, subject and message directly to Gmail. It does not read inbox messages. The separate Open in Gmail action places draft information in a Google compose URL that may appear in browser history.</p>
<p>If you install the optional personal Google Apps Script, it uses MailApp to send due messages from your account and a timer to check the queue. The script holds a private sender key. Scheduled messages are encrypted in D1. The Worker decrypts them for the paired script when due. A claim or cancellation clears the queued payload. Expired payloads are removed on the next queue status check. Status and timestamps remain until account deletion. Random approval IDs and reservation timestamps are retained to prevent duplicate sends.</p>
<p>LeadPilot does not sell Google user data, use it for advertising or use it to train AI models. Its use and transfer of Google API data follows the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including Limited Use requirements. <a href="https://myaccount.google.com/connections">Revoke Google access</a> at any time. Stop any personal script triggers separately. Deleting a workspace cannot recall sent email or delete records from external services.</p>`;
export function policy(path) {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>LeadPilot · ${path === "/privacy" ? "Privacy" : "Terms"}</title><style>body{font:17px/1.65 system-ui;color:#17243a;background:#f5f7fb;max-width:720px;margin:3em auto;padding:0 22px}a{color:#21469a}h2{margin-top:1.6em;font-size:1.25rem}</style><a href="/">← LeadPilot</a><main>${path === "/privacy" ? privacy : terms}</main><p>Questions or requests? <a href="https://github.com/autoaimationxyz/leadpilot/issues">Contact the project</a>. Never post private information in public issues.</p><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></html>`,
    {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "referrer-policy": "no-referrer",
      },
    },
  );
}
