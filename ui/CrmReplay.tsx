import React, { useRef, useEffect } from "react";
import { CheckCircle2, X } from "lucide-react";
import hubspotImage from "../docs/images/hubspot.jpg";
import salesforceImage from "../docs/images/salesforce.jpg";
export function CrmReplay() {
  const panel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const update = () => {
      const el = panel.current;
      if (!el) return;
      if (location.hash === "#crm" && !el.open) el.showModal();
      if (location.hash !== "#crm" && el.open) el.close();
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return (
    <>
      <button
        ref={trigger}
        aria-haspopup="dialog"
        onClick={() => panel.current.showModal()}
      >
        <CheckCircle2 size={17} /> HubSpot &amp; Salesforce
      </button>
      <dialog
        ref={panel}
        className="crm-proof"
        aria-labelledby="crm-proof-title"
        onClose={() => {
          if (location.hash === "#crm")
            history.replaceState(
              history.state,
              "",
              location.pathname + location.search,
            );
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        <div className="crm-proof-head">
          <strong>Verified live · 16 Dec 2026</strong>
          <button
            aria-label="Close CRM walkthrough"
            onClick={() => panel.current.close()}
          >
            <X size={18} />
          </button>
        </div>
        <h2 id="crm-proof-title">One test contact, two CRMs</h2>
        <p>
          We used the same fictional contact for both tests. This read-only
          replay shows the saved records and makes no changes to either CRM.
        </p>
        <div className="crm-proof-grid">
          <div>
            <h3>HubSpot Free</h3>
            <p>
              From Lead activity, we chose <b>Send to HubSpot</b>, reviewed the
              fields and selected <b>Create contact</b>.
            </p>
            <figure>
              <img
                src={hubspotImage}
                width="246"
                height="126"
                alt="HubSpot Contacts showing Test LeadPilot in the CRM Test role"
              />
            </figure>
            <p>
              <b>1 contact found.</b> We matched the email, name, company and
              role, then revoked the test key.
            </p>
          </div>
          <div>
            <h3>Salesforce Developer Edition</h3>
            <p>
              LeadPilot checked permission to create leads, then sent the test
              record to a Trailhead playground through the live API.
            </p>
            <figure>
              <img
                src={salesforceImage}
                width="322"
                height="165"
                alt="Salesforce lead Test LeadPilot with the CRM Test title and test company"
              />
            </figure>
            <p>
              <b>0 → 1 matching lead.</b> We read back the first name, last
              name, email, company, title and city. All six matched.
            </p>
          </div>
        </div>
      </dialog>
    </>
  );
}
