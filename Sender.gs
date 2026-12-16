// Personal LeadPilot sender. Keep this project private.
// Set LEADPILOT_KEY under Project Settings > Script Properties, then run installLeadPilot.
function leadPilotRequest_(data) {
  const key = PropertiesService.getScriptProperties().getProperty("LEADPILOT_KEY");
  if (!/^[a-f0-9]{64}$/.test(key || "")) throw Error("Set your private LEADPILOT_KEY first.");
  const response = UrlFetchApp.fetch("https://leadpilot.auto-aimation-xyz.workers.dev/api/queue", {
    method: "post", contentType: "application/json", followRedirects: false,
    headers: {Authorization:"Bearer "+key}, payload: JSON.stringify(data), muteHttpExceptions:true
  });
  if (response.getResponseCode() !== 200) throw Error("Check your LeadPilot connection and schedule.");
  return JSON.parse(response.getContentText());
}
function stopLeadPilot() {
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="runLeadPilot").forEach(t=>ScriptApp.deleteTrigger(t));
}
function installLeadPilot() {
  MailApp.getRemainingDailyQuota();
  leadPilotRequest_({action:"hello"});
  stopLeadPilot();
  ScriptApp.newTrigger("runLeadPilot").timeBased().everyMinutes(5).create();
}
function runLeadPilot() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const max = Math.min(5, MailApp.getRemainingDailyQuota());
    for (let i=0;i<max;i++) {
      const job = leadPilotRequest_({action:"poll"}).job;
      if (!job) return;
      let result = "uncertain";
      try {
        if (!/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(job.recipient) || /[\r\n]/.test(job.subject)) throw Error("Check recipient.");
        MailApp.sendEmail(job.recipient,job.subject,job.body);
        result = "sent";
      } finally {
        leadPilotRequest_({action:"complete",id:job.id,result:result});
      }
    }
  } finally { lock.releaseLock(); }
}
