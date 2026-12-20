"""Run from the repository root with Playwright and Chromium installed."""
import shutil
import sys
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "graphics-check"))
from capture import SETUP, QuietServer


def check(browser, site, phone):
    context = browser.new_context(
        viewport=dict(width=390, height=844) if phone else dict(width=1920, height=1080),
        device_scale_factor=2 if phone else 1,
        is_mobile=phone,
        has_touch=phone,
        service_workers="block",
    )

    def offline(route):
        req = route.request
        if req.method == "GET" and req.url.startswith(site + "/") and "/api/" not in req.url:
            return route.continue_()
        route.abort()

    context.route("**/*", offline)
    context.route_web_socket("**/*", lambda socket: socket.close())
    page = context.new_page()
    page.add_init_script(SETUP + "localStorage.setItem('riverside.hero.chosen','0');")
    try:
        page.goto(site + "/walk/?online=0", wait_until="domcontentloaded")
        dialog = page.locator(".resident-choice")
        dialog.wait_for(state="visible")
        editor = dialog.locator("button[type=button]")
        for hero in ("girl", "mark", "girl"):
            card = dialog.locator("label").filter(has=page.locator("input[value=" + hero + "]"))
            card.click()
            # The hidden attribute alone can be overridden by display:block.
            hidden, height = editor.evaluate("b => [b.hidden, b.offsetHeight]")
            print(page.viewport_size, hero, hidden, height, flush=True)
            assert hidden == (hero == "girl")
            assert (height > 0) == (hero == "mark")
            assert dialog.locator("button[type=submit]").is_visible()
    finally:
        context.close()


handler = partial(QuietServer, directory="voxel-field")
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--disable-background-networking"],
    )
    try:
        for mobile in (True, False):
            check(browser, f"http://127.0.0.1:{server.server_port}", mobile)
    finally:
        browser.close()
        server.shutdown()
