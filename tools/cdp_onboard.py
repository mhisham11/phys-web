#!/usr/bin/env python3
"""First-run welcome + quick tour browser test (fresh profile)."""
import sys
import time

from cdp import Browser, BASE

PASS, FAIL = [], []


def check(name, cond, detail=""):
    if cond:
        PASS.append(name); print(f"  ok   {name}")
    else:
        FAIL.append((name, detail)); print(f"  FAIL {name}  {detail}")


def wait(fn, timeout=10, step=0.15):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        try:
            last = fn()
            if last:
                return last
        except Exception as exc:  # noqa: BLE001
            last = exc
        time.sleep(step)
    return None


def main():
    b = Browser(width=1400, height=950, port=9347)
    try:
        b.goto(BASE + "/#/formulas", 1.5)

        print("== welcome prompt ==")
        check("welcome is shown on a fresh visit", wait(lambda: b.js("!document.getElementById('welcome').hidden"), 6))
        txt = b.js("document.querySelector('.welcome-card').textContent.replace(/\\s+/g,' ').trim()")
        check("welcome introduces Live matches", "Live" in txt and "+1 point" in txt, txt[:120])
        check("welcome explains it's not required", "No account needed" in txt)
        check("name field focused", b.js("document.activeElement && document.activeElement.id") == "welcomeName")
        b.shot("onboard-01-welcome.png")

        print("== pick a name ==")
        b.js("""(() => { const i = document.getElementById('welcomeName'); i.value = 'Ada';
                 i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()""")
        b.js("document.querySelector('#welcomeForm').requestSubmit ? document.querySelector('#welcomeForm').requestSubmit() : document.querySelector('#welcomeForm').dispatchEvent(new Event('submit', {bubbles:true}))")
        check("welcome closes after saving", wait(lambda: b.js("document.getElementById('welcome').hidden"), 5))
        check("name stored locally", b.js("localStorage.getItem('pf.v1.name')") == '"Ada"' or b.js("JSON.parse(localStorage.getItem('pf.v1.name'))") == "Ada")
        check("live client picked the name up", wait(lambda: b.js("LIVE.name") == "Ada", 5))
        check("server greeted as Ada", wait(lambda: b.js("LIVE.you && LIVE.you.name") == "Ada", 6), str(b.js("LIVE.you && LIVE.you.name")))

        print("== tour ==")
        check("tour starts after saving the name", wait(lambda: b.js("!!document.querySelector('.tour-tip') && !document.querySelector('.tour-tip').hidden"), 8))
        check("tour step 1 of 5", wait(lambda: "1 / 5" in b.js("document.querySelector('.tour-tip .kicker').textContent"), 4),
              b.js("document.querySelector('.tour-tip .kicker').textContent"))
        check("first target is highlighted", b.js("!!document.querySelector('.tour-ring')"))
        check("tour opened the first topic to show a card", wait(lambda: b.js("document.querySelectorAll('.tree-body:not([hidden])').length") == 1, 4))
        b.shot("onboard-02-tour-step1.png")

        for i in range(6):
            if b.js("document.querySelector('.tour-tip').hidden"):
                break
            b.js("document.querySelector('[data-tour-next]').click()")
            time.sleep(0.35)
        check("tour closes at the end", wait(lambda: b.js("document.querySelector('.tour-tip').hidden"), 4))
        check("tour ring removed", b.js("document.querySelectorAll('.tour-ring').length") == 0)
        check("tour marked as seen", b.js("JSON.parse(localStorage.getItem('pf.v1.tour'))") is True)
        check("first topic collapsed again after tour", b.js("document.querySelectorAll('.tree-body:not([hidden])').length") == 0)

        print("== it doesn't come back ==")
        b.send("Page.reload", {})
        time.sleep(1.3)
        check("no welcome on reload", b.js("document.getElementById('welcome').hidden") is True)
        check("no tour on reload", b.js("!document.querySelector('.tour-tip') || document.querySelector('.tour-tip').hidden"))
        check("name still there", b.js("LIVE.name") == "Ada")

        print("== tour can be reopened from About ==")
        b.goto(BASE + "/#/about", 0.9)
        check("About has a tour button", b.js("!!document.querySelector('#tourStart')"))
        b.js("document.querySelector('#tourStart').click()")
        check("tour restarts", wait(lambda: b.js("!!document.querySelector('.tour-tip') && !document.querySelector('.tour-tip').hidden"), 8))
        b.js("document.querySelector('[data-tour-skip]').click()")
        time.sleep(0.3)
        check("skip closes the tour", b.js("document.querySelector('.tour-tip').hidden") is True)
        check("no console errors", len([e for e in b.errors() if "favicon" not in e.lower()]) == 0, str(b.errors())[:300])
    finally:
        b.close()

    print(f"\n{len(PASS)} passed, {len(FAIL)} failed")
    if FAIL:
        for n, d in FAIL:
            print("  FAILED:", n, "|", d)
        sys.exit(1)


if __name__ == "__main__":
    main()
