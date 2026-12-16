from playwright.sync_api import sync_playwright
from pathlib import Path
import os

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    page = b.new_page(viewport={"width": 1360, "height": 1000})
    page.on("pageerror", lambda e: print("ERROR", e))
    for url in [
        Path("LeadPilot-Demo.html").resolve().as_uri(),
        os.getenv("LEAD_TEST_URL", "http://localhost:8741"),
    ]:
        page.context.set_offline(url.startswith("file"))
        page.goto(url)
        page.wait_for_selector(".meter", timeout=4000)
        assert page.locator("em").all_text_contents() == ["43"]
        assert page.locator("article h2").inner_text() == "Delhivery"
        print(url, page.locator("em").all_text_contents())
        page.screenshot(path="desktop.png", full_page=True)
        if url.startswith("file"):

            def click(name):
                page.get_by_role("button", name=name, exact=True).click(timeout=2000)

            assert (
                "international freight solutions"
                in page.locator(".research").inner_text()
            )
            assert "destination country" in page.locator("article .copy").inner_text()
            assert "@" not in page.locator("body").inner_text()
            assert not page.locator("input[type=email]").count()
            with page.expect_download() as download:
                page.get_by_text("Sample CSV", exact=True).click()
            assert download.value.path().read_bytes() == Path("sample.csv").read_bytes()
            click("Edit")
            page.locator("textarea").fill("Edited test")
            click("Save draft")
            click("Approve")
            page.reload()
            page.wait_for_selector("text=Reopen", timeout=3000)
            page.set_input_files("input[type=file]", "sample.csv")
            page.wait_for_selector(".queue button:nth-child(2)", timeout=3000)
            assert page.locator("em").all_text_contents() == ["43", "43"]
            assert "destination country" in page.locator("article .copy").inner_text()
            assert (
                "international freight solutions"
                in page.locator(".research").inner_text()
            )
            modified = Path("sample.csv").read_text().replace("75251", "120")
            page.set_input_files(
                "input[type=file]",
                {
                    "name": "modified.csv",
                    "mimeType": "text/csv",
                    "buffer": modified.encode(),
                },
            )
            page.wait_for_selector(".queue button:nth-child(3)", timeout=3000)
            assert page.locator(".meter b").inner_text() == "68"
            assert not page.locator(".research").count()
            page.on("dialog", lambda d: d.accept())
            click("Reset demo")
            assert page.locator("em").all_text_contents() == ["43"]
            assert "destination country" in page.locator("article .copy").inner_text()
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
