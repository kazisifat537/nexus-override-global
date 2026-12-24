"""Local browser regression tests. No live messages or installer downloads.
Run: python tests/smoke.py (requires Python Playwright and Chromium).
"""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
import json, os
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
data = json.loads((ROOT / "data/products.json").read_text())
repo = data["company"]["githubRepo"]
release = json.loads("{\"tag_name\":\"v1.2.0\",\"published_at\":\"2026-12-22T05:19:32Z\",\"assets\":[{\"name\":\"NOA_Setup_v1.2.0.exe\",\"size\":14781352,\"digest\":\"sha256:5fad855a5e520574591e005f98130555027db3703aa41169a9b9ad7ddc588fe7\",\"browser_download_url\":\"https://github.com/kazisifat537/nexus-override-global/releases/download/v1.2.0/NOA_Setup_v1.2.0.exe\"},{\"name\":\"NOA_v1.2.0.apk\",\"size\":62559480,\"digest\":\"sha256:cbca12e9384c50ce33c48c7eacbe8b1058c4aea1461d7c5a3b0d2052901c4d74\",\"browser_download_url\":\"https://github.com/kazisifat537/nexus-override-global/releases/download/v1.2.0/NOA_v1.2.0.apk\"}]}")
# Serve the real files locally. All external requests are blocked or mocked.
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
tests = []
def passed(name):
    tests.append(name)
    print("PASS", name, flush=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    context = browser.new_context(permissions=["clipboard-read", "clipboard-write"], viewport={"width": 1366,"height": 900}, user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/132.0.0.0 Safari/537.36")
    form_result = {"success": False}
    form_calls = []
    api_mode = {"release":release}
    def network(route):
        url = route.request.url
        if url.startswith(base + "/"):
            route.continue_()
        elif url == f"https://api.github.com/repos/{repo}/releases/latest":
            route.fulfill(status=200, json=api_mode["release"])
        elif url == "https://api.web3forms.com/submit":
            form_calls.append(True)
            route.fulfill(status=200, json=form_result)
        else:
            route.abort()
    context.route("**/*", network)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e:errors.append(str(e)))
    page.goto(base + "/#/home")
    expect(page.locator("#homeBentoGrid article").first).to_be_visible()
    expect(page.locator(".nav-link.active")).to_have_text("Home")
    passed("Homepage and local data load")

    page.locator(".nav-link[data-route=products]").click()
    expect(page).to_have_url(base + "/#/products")
    page.locator("[data-prod-filter=available]").click()
    expect(page.locator("#productsGrid article")).to_have_count(1)
    page.locator("#productsGrid [data-open-modal=downloadModal]").click()
    modal=page.locator("#downloadModal")
    expect(modal).to_be_visible()
    for asset in release["assets"]:
        digest=asset["digest"][7:]
        expect(modal.locator(f'a[href="https://www.virustotal.com/gui/file/{digest}"]')).to_have_count(1)
        expect(modal.locator(f'a[href="{asset["browser_download_url"]}"]')).to_have_count(1)
        expect(modal.locator(f'button[data-sha="{digest}"]')).to_have_count(1)
    modal.locator(".copy-sha").first.click()
    expect(page.locator("#toast")).to_contain_text("copied")
    assert page.evaluate("navigator.clipboard.readText()")==release["assets"][0]["digest"][7:]
    page.keyboard.press("Escape")
    expect(modal).not_to_be_visible()
    passed("Product filter, download digests, full clipboard and Escape")

    page.locator("#productsGrid [data-route=noa]").click()
    expect(page).to_have_url(base+"/#/noa")
    page.go_back()
    expect(page.locator("#view-products")).to_be_visible()
    page.go_forward()
    expect(page.locator("#view-noa")).to_be_visible()
    passed("Browser Back and Forward")

    stats=page.locator("#sandboxStats")
    expect(stats).to_contain_text("21 pcs")
    page.locator("#sbBleed").fill("0")
    expect(stats).to_contain_text("24 pcs")
    page.locator("#sbArtW").fill("500")
    expect(stats).to_contain_text("0 pcs")
    expect(page.locator("#sbExportBtn")).to_be_disabled()
    page.locator("#sbArtW").fill("")
    expect(stats).to_contain_text("valid dimensions")
    page.locator("#sbArtW").fill("50")
    page.locator("#sbBleed").fill("3")
    expect(stats).to_contain_text("21 pcs")
    page.locator("#sbMirror").check()
    assert page.locator("#plateSvg text[transform]").count()==21
    with page.expect_download() as dl:
        page.locator("#sbExportBtn").click()
    assert dl.value.suggested_filename.endswith(".svg")
    passed("Zero bleed, oversize, empty input, mirror, and sample SVG export")

    page.locator(".nav-link[data-route=roadmap]").click()
    expect(page.locator("#roadmapBoard")).to_be_visible()
    first=page.locator("[data-upvote]").first
    first.click()
    expect(first).to_have_attribute("aria-pressed","true")
    expect(first).to_contain_text("Interest saved")
    first.click()
    expect(first).to_have_attribute("aria-pressed","false")
    passed("Roadmap interest is local, no invented count")

    page.locator(".nav-link[data-route=contact]").click()
    page.locator("#cName").fill("Local Test")
    page.locator("#cEmail").fill("test@example.invalid")
    page.locator("#cMsg").fill("Local test only")
    page.locator("#contactForm [type=submit]").click()
    expect(page.locator("#contactForm .form-feedback")).to_contain_text("not confirmed")
    expect(page.locator("#cMsg")).to_have_value("Local test only")
    form_result["success"]=True
    page.locator("#contactForm [type=submit]").click()
    expect(page.locator("#contactForm .form-feedback")).to_contain_text("successfully")
    expect(page.locator("#cMsg")).to_have_value("")
    assert len(form_calls)==2
    passed("Contact failure preserves inputs; confirmed mock success resets")

    page.locator(".nav-link[data-route=products]").click()
    page.locator("[data-prod-filter=all]").click()
    page.locator("#productsGrid .open-notify-btn").first.click()
    page.locator("#notifyEmail").fill("test@example.invalid")
    page.locator("#notifyForm [type=submit]").click()
    expect(page.locator("#notifyForm .form-feedback")).to_contain_text("request sent")
    page.keyboard.press("Escape")
    passed("Notify request uses honest feedback (mocked)")
    page.keyboard.press("Control+k")
    expect(page.locator("#cmdInput")).to_be_focused()
    page.keyboard.press("Shift+Tab")
    assert page.evaluate("document.querySelector('#cmdModal').contains(document.activeElement)")
    page.keyboard.press("Escape")
    expect(page.locator("#cmdModal")).not_to_be_visible()
    passed("Accessible command dialog focus trap")

    page.locator("footer [data-lang=bn]").click()
    expect(page.locator("html")).to_have_attribute("lang","bn")
    page.locator("footer [data-lang=en]").click()
    expect(page.locator("html")).to_have_attribute("lang","en")
    passed("Bilingual switch")

    # An incomplete newer release must retain the pinned current release.
    api_mode["release"]={"tag_name":"v1.3.0","assets":[{"name":"test.exe","size":1,"browser_download_url":f"https://github.com/{repo}/releases/download/v1.3.0/test.exe"}]}
    page.goto(base+"/#/home")
    page.reload()
    expect(page.locator("#homeBentoGrid article").first).to_be_visible()
    expect(page.locator('[data-i18n=metric_2_val]')).to_contain_text("1.2.0")
    passed("Incomplete new release falls back to the verified pinned version")
    api_mode["release"]=release
    assert not errors, errors

    mobile=browser.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True, device_scale_factor=1, user_agent="Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0 Mobile Safari/537.36")
    mobile.route("**/*", network)
    mp=mobile.new_page()
    mp.goto(base+"/#/home")
    expect(mp.locator("#homeBentoGrid article").first).to_be_visible()
    mp.locator("#openDrawerBtn").click()
    expect(mp.locator("#navDrawer")).to_have_class("mobile-drawer open")
    mp.locator("#navDrawer [data-route=noa]").click()
    expect(mp.locator("#view-noa")).to_be_visible()
    expect(mp.locator("#noaSmartDownloadBtn")).to_contain_text("Android")
    for width in [360,390,768,1024,1366]:
        mp.set_viewport_size({"width":width,"height":900})
        for route in ["home","products","divisions","noa","roadmap","about","contact"]:
            mp.goto(base+"/#/"+route)
            expect(mp.locator("#view-"+route)).to_be_visible()
            assert mp.evaluate("document.documentElement.scrollWidth <= window.innerWidth+1"), (width,route)
    passed("Mobile drawer, Android CTA, and no page-wide overflow at 5 viewport widths")
    browser.close()
server.shutdown()
print(f"{len(tests)} regression groups passed.")
