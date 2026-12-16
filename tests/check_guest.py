"""Exercise the guest flow with a synthetic lead, intercepting Gmail locally."""

import sys
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    for width in (390, 1360):
        page = browser.new_page(viewport={"width": width, "height": 900})
        page.set_default_timeout(7000)
        requests = []
        page.on(
            "request",
            lambda r: (
                requests.append(r.url)
                if r.method == "POST" or "accounts.google.com" in r.url
                else None
            ),
        )
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(sys.argv[1] if len(sys.argv) > 1 else "http://localhost:18743")
        page.evaluate(
            "window.open=()=>({location:{replace:url=>window.compose=url},close:()=>{}})"
        )
        page.set_input_files(
            "input[type=file]",
            {
                "name": "guest.csv",
                "mimeType": "text/csv",
                "buffer": b"company,contact,email\nTestCo,Example,qa@example.invalid\n",
            },
        )
        expect(page.locator("article h2:visible")).to_have_text("TestCo")
        compose = page.get_by_role("button", name="Open in Gmail", exact=True)
        expect(compose).to_have_count(0)
        page.get_by_role("button", name="Approve", exact=True).click()
        expect(compose).to_be_visible()
        assert "primary" in compose.get_attribute("class").split()
        expect(page.get_by_text("Optional direct sending")).to_have_count(0)
        compose.click()
        page.wait_for_function("!!window.compose")
        url = page.evaluate("window.compose")
        assert (
            url.startswith("https://mail.google.com/") and "qa%40example.invalid" in url
        )
        expect(page.get_by_role("button", name="Mark as sent")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not requests
        print(width, "guest compose passed without authorisation or delivery")
        page.close()
    browser.close()
