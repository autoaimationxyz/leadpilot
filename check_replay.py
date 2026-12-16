"""Check the public replay in a clean Chrome profile without sending mail."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True)
    for width in (1360, 390):
        page = browser.new_page(viewport={"width": width, "height": 900})
        posts = []
        page.on("request", lambda r: posts.append(r.url) if r.method == "POST" else None)
        if len(sys.argv) > 1:
            page.goto(sys.argv[1])
        else:
            html = Path("LeadPilot-Demo.html").read_text().replace('data-mode="demo"', 'data-mode="live"')
            page.route("https://localhost/", lambda route: route.fulfill(content_type="text/html", body=html))
            page.goto("https://localhost/")
        page.wait_for_selector(".meter", timeout=5000)
        assert page.locator("article h2").inner_text() == "Delhivery"
        assert page.locator(".meter b").inner_text() == "43"
        assert page.locator(".reason b").all_text_contents() == ["+30", "+0", "+0", "+13", "+0"]
        assert "international freight solutions" in page.locator(".research").inner_text()
        assert "destination country" in page.locator("article .copy").inner_text()
        assert "@" not in page.evaluate("localStorage.getItem('leadpilot-demo-1')")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not page.locator(".recipient").count()
        def click(name):
            page.get_by_role("button", name=name, exact=True).click(timeout=3000)
        click("Edit")
        page.locator("textarea").fill("Edited test")
        click("Save draft")
        click("Approve")
        page.reload()
        page.wait_for_selector("text=Reopen", timeout=3000)
        assert page.locator("article .copy").inner_text() == "Edited test"
        assert not page.get_by_text("Send now", exact=True).is_visible()
        page.on("dialog", lambda d: d.accept())
        click("Reset demo")
        assert "destination country" in page.locator("article .copy").inner_text()
        assert not posts
        print(width, "passed")
        page.close()
    browser.close()
