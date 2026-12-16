from playwright.sync_api import sync_playwright
from pathlib import Path

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    page = b.new_page(viewport={"width": 1360, "height": 1000})
    page.on("pageerror", lambda e: print("ERROR", e))
    for url in [
        Path("LeadPilot-Demo.html").resolve().as_uri(),
        "http://localhost:8741",
    ]:
        page.goto(url)
        page.wait_for_selector(".meter", timeout=4000)
        assert page.locator("em").all_text_contents() == [
            "86",
            "82",
            "57",
            "57",
            "31",
            "0",
        ]
        print(url, page.locator("em").all_text_contents())
        page.screenshot(path="desktop.png", full_page=True)
        if url.startswith("file"):

            def click(name):
                page.get_by_role("button", name=name, exact=True).click(timeout=2000)

            click("Edit")
            page.locator("textarea").fill("Edited test")
            click("Save draft")
            click("Approve")
            page.reload()
            page.wait_for_selector("text=Reopen", timeout=3000)
            page.set_input_files("input[type=file]", "sample.csv")
            assert page.locator("em").count() == 12
            click("Add lead")
            for field, v in zip(
                ["company", "contact", "role", "city", "staff", "industry"],
                ["Test", "Joe", "VP", "Mumbai", "150", "Freight"],
            ):
                page.fill("[name=" + field + "]", v)
            click("Qualify lead")
            assert page.locator(".meter b").inner_text() == "82"
            page.set_viewport_size({"width": 390, "height": 844})
            assert page.evaluate("document.documentElement.scrollWidth<=390")
            page.locator("article").evaluate("(e)=>e.scrollIntoView()")
            page.wait_for_timeout(350)
            page.screenshot(path="detail.png")
            page.screenshot(path="mobile.png", full_page=True)
            page.set_viewport_size({"width": 1360, "height": 1000})
    b.close()
