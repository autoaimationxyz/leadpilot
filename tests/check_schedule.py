"""Use an isolated account and a simulated sender. No Gmail or CRM calls."""

from playwright.sync_api import sync_playwright, expect
from datetime import datetime, timedelta
import sys, secrets

url = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:18743"
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome")
    page = b.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(12000)
    page.on("dialog", lambda d: d.accept())
    page.on("pageerror", lambda e: print(str(e)[:110]))
    page.goto(url, wait_until="domcontentloaded")
    page.evaluate(
        "Object.defineProperty(navigator,'clipboard',{value:{writeText:async key=>window.senderFixture=key}})"
    )

    def btn(name):
        return page.get_by_role("button", name=name, exact=True)

    def click(name):
        btn(name).click()

    click("Sign in")
    click("Register")
    page.fill("[name=username]", "check_" + secrets.token_hex(9))
    page.fill("[name=password]", secrets.token_hex(24))
    click("Create account")
    expect(btn("Account · Saved")).to_be_visible()
    try:
        page.get_by_text("Scheduled mail", exact=False).first.click()
        click("Copy private sender key")
        page.wait_for_function("!!window.senderFixture")
        result = page.evaluate(
            """async()=>{const r=await fetch('/api/queue',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+window.senderFixture},body:JSON.stringify({action:'hello'})});return r.status}"""
        )
        assert result == 200
        click("Refresh sender")
        expect(page.locator(".overview summary").first).to_contain_text("Last contact")
        page.set_input_files(
            "input[type=file]",
            {
                "name": "check.csv",
                "mimeType": "text/csv",
                "buffer": b"company,contact,email\nTest Company,Sam,check@example.invalid\n",
            },
        )
        expect(btn("Send to Salesforce")).to_be_visible()
        click("Send to Salesforce")
        expect(btn("Check access only")).to_be_visible()
        click("Cancel")
        assert not page.get_by_text("Schedule approved email").count()
        click("Approve")
        expect(btn("Account · Saved")).to_be_visible(timeout=15000)
        page.get_by_text("Schedule approved email", exact=True).click()
        page.locator(".handoff input").fill(
            (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M")
        )
        click("Confirm schedule")
        expect(btn("Cancel scheduled email")).to_be_visible(timeout=12000)
        assert not btn("Open in Gmail").count()
        assert not btn("Edit").count()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        click("Cancel scheduled email")
        expect(btn("Approve")).to_be_visible()
        expect(btn("Account · Saved")).to_be_visible(timeout=15000)
        click("Disconnect sender")
        expect(btn("Disconnect sender")).to_have_count(0)
        print(
            "Pairing, heartbeat, approval, scheduling, blocking duplicate actions, cancellation and disconnection passed"
        )
    finally:
        if btn("Account · Saved").count():
            click("Account · Saved")
            click("Delete account")
            expect(btn("Sign in")).to_be_visible(timeout=25000)
            print("Test account removed")
