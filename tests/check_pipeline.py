"""Run against the local test server in tests/preview.mjs. All providers are simulated."""

from playwright.sync_api import sync_playwright, expect
import secrets, datetime

url = "http://localhost:18743"
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome")
    page = b.new_page(viewport={"width": 1320, "height": 950})
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.route("https://mail.google.com/**", lambda route: route.abort())
    page.goto(url, wait_until="domcontentloaded")

    def btn(s):
        return page.get_by_role("button", name=s, exact=True)

    def click(s):
        btn(s).click()

    def text(s):
        page.get_by_text(s, exact=True).first.click()

    user = "trial_" + secrets.token_hex(9)
    pw = secrets.token_hex(20)

    def fill(p):
        page.fill("[name=username]", user)
        page.fill("[name=password]", p)

    click("Sign in")
    click("Register")
    fill(pw)
    click("Create account")
    expect(btn("Account · Saved")).to_be_visible()
    expect(page.locator(".queue button")).to_have_count(0)
    print("Registration passed", flush=True)

    def upload(data):
        page.set_input_files(
            "input[type=file]",
            {"name": "leads.csv", "mimeType": "text/csv", "buffer": data.encode()},
        )

    upload("company,website,email\n" + "Acme,acme.com,\nAcme,acme.com,\n")
    page.wait_for_selector('.batch button:text("Dismiss")', timeout=85000)
    print(page.locator(".batch").inner_text(), flush=True)
    expect(page.locator(".research")).to_contain_text("Company research")
    expect(page.locator(".profile")).to_contain_text("Jordan Lee")
    expect(page.locator(".meter b")).to_have_text("82")
    assert page.locator('[name="password"]:visible').count() == 0
    assert not btn("Open in Gmail").count()
    page.locator('[aria-label="Lead stage"]').select_option("Won")
    page.locator(".timeline summary").first.click()
    page.get_by_placeholder("Add a private note").fill("Private note 802")
    click("Save note")
    page.locator(".timeline summary").last.click()
    page.fill(
        "[name=date]",
        (datetime.datetime.now() + datetime.timedelta(days=2)).strftime(
            "%Y-%m-%dT%H:%M"
        ),
    )
    click("Schedule reminder")
    with page.expect_download() as dl:
        click("Download calendar alert")
    assert "BEGIN:VALARM" in dl.value.path().read_text()
    page.locator('.overview summary:has-text("Pipeline")').click()
    expect(page.locator(".figures")).to_contain_text("50.0%")
    page.locator(".recipient input").fill("qa@example.invalid")
    for crm in ["Salesforce", "HubSpot"]:
        with page.expect_download() as dl:
            click(crm + " CSV")
        assert "qa@example.invalid" in dl.value.path().read_text()
    page.locator(".recipient input").fill("qa@example.invalid")
    click("Approve")
    expect(btn("Open in Gmail")).to_be_visible()
    assert "primary" in btn("Open in Gmail").get_attribute("class").split()
    expect(btn("Review direct send")).to_be_hidden()
    direct = page.get_by_text("Optional direct sending", exact=True)
    direct.click()
    expect(btn("Review direct send")).to_be_visible()
    direct.click()
    assert not page.locator('script[src*="accounts.google.com"]').count()
    expect(btn("Account · Saved")).to_be_visible(timeout=15000)
    page.evaluate(
        "window.open=()=>({location:{replace:url=>window.testURL=url},close:()=>{}})"
    )
    click("Open in Gmail")
    page.wait_for_function("!!window.testURL")
    assert "qa%40example.invalid" in page.evaluate("window.testURL")
    expect(page.get_by_text("Optional direct sending", exact=True)).to_have_count(0)
    assert not page.locator('script[src*="accounts.google.com"]').count()
    click("Mark as sent")
    click("Draft follow-up")
    assert not btn("Open in Gmail").count()
    expect(page.locator("article .copy")).to_contain_text("Following up")
    expect(btn("Account · Saved")).to_be_visible(timeout=15000)
    assert "Private note 802" not in page.evaluate("JSON.stringify(localStorage)")
    click("Account · Saved")
    click("Sign out")
    expect(page.locator(".queue button")).to_have_count(1)
    click("Sign in")
    fill(pw + "x")
    click("Unlock workspace")
    expect(page.locator(".desk [role=alert]")).to_contain_text("Incorrect")
    fill(pw)
    click("Unlock workspace")
    expect(page.locator(".queue button")).to_have_count(3)
    page.locator(".queue button").nth(1).click()
    assert "Private note 802" in page.locator("article").text_content()
    page.set_viewport_size({"width": 390, "height": 844})
    assert page.evaluate("document.documentElement.scrollWidth<=390")
    click("Account · Saved")
    click("Delete account")
    expect(btn("Sign in")).to_be_visible()

    assert not errors, errors
    print(
        "Sign-in, wrong passphrase, private reload, analytics, notes, reminder, calendar file, CRM downloads, intercepted compose, follow-up, deletion passed"
    )
