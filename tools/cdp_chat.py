#!/usr/bin/env python3
"""Browser test for the AI tutor drawer (run with the mock AI upstream)."""
import sys
import time

from cdp import Browser, BASE

PASS, FAIL = [], []
REPLY_TEXT = "(sel) => { const m = document.querySelector(sel); if (!m) return ''; const c = m.cloneNode(true); const r = c.querySelector('.msg-role'); if (r) r.remove(); return c.textContent.trim(); }"



def check(name, cond, detail=""):
    if cond:
        PASS.append(name)
        print(f"  ok   {name}")
    else:
        FAIL.append((name, detail))
        print(f"  FAIL {name}  {detail}")


def wait(fn, timeout=15, step=0.15):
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
    b = Browser(width=1400, height=950, port=9345)
    try:
        b.goto(BASE + "/#/formulas", 1.2)
        b.js("localStorage.setItem('pf.v1.onboarded','true'); localStorage.setItem('pf.v1.name','Tester'); 1")
        b.send("Page.reload", {})
        time.sleep(0.9)
        # fresh conversation for this browser profile
        b.js("localStorage.removeItem('pf.v1.chat'); 1")

        print("== open drawer ==")
        b.js("document.querySelector('#chatToggle').click()")
        time.sleep(0.4)
        check("drawer opens", b.js("document.body.classList.contains('chat-open')") is True)
        check("drawer aria", b.js("document.querySelector('#chat').getAttribute('aria-hidden')") == "false")
        check("config says enabled", wait(lambda: b.js("CHAT.enabled === true"), 8), str(b.js("CHAT.enabled")))
        model_label = b.js("document.querySelector('#chatModel').textContent").strip()
        check("model label shown", bool(model_label) and model_label != "not connected", model_label)
        check("suggestions shown", b.js("document.querySelectorAll('[data-chat-suggest]').length") >= 3)
        b.shot("chat-01-open.png")

        print("== ask from a formula card ==")
        b.js("document.querySelector('#f-density [data-act=\"ask\"]').click()")
        time.sleep(0.4)
        check("context set from card", b.js("CHAT.context && CHAT.context.id") == "density", str(b.js("CHAT.context")))
        check("context chip visible", b.js("!document.querySelector('#chatContext').hidden"))
        check("context chip names the formula", "Density" in b.js("document.querySelector('#chatContext').textContent"),
              b.js("document.querySelector('#chatContext').textContent"))

        print("== send a question ==")
        b.js("""(() => { const i = document.querySelector('#chatInput'); i.value = 'Why is density mass over volume?';
                 i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()""")
        b.js("document.querySelector('#chatSend').click()")
        check("user bubble appears", wait(lambda: b.js("document.querySelectorAll('.msg.user').length") == 1, 5))
        reply = wait(lambda: b.js(f"({REPLY_TEXT})('.msg.assistant')"), 12)
        check("assistant replies", bool(reply), str(reply)[:120])
        check("grounding context reached the model", reply and "ctx=density" in reply, str(reply)[:160])
        check("reply quotes our message", reply and "echo=Why is density" in reply, str(reply)[:160])
        b.shot("chat-02-reply.png")

        print("== second turn + history ==")
        b.js("""(() => { const i = document.querySelector('#chatInput'); i.value = 'And the units?';
                 i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()""")
        b.js("document.querySelector('#chatSend').click()")
        LAST_REPLY = "(() => { const n = document.querySelectorAll('.msg.assistant'); if (n.length < 2) return ''; const c = n[n.length-1].cloneNode(true); const r = c.querySelector('.msg-role'); if (r) r.remove(); return c.textContent.trim(); })()"
        reply2 = wait(lambda: b.js(LAST_REPLY), 12)
        check("second reply arrives", bool(reply2), str(reply2)[:100])
        check("history sent to model (turns>=4)", reply2 and "turns=4" in reply2, str(reply2)[:120])

        print("== persists across reload ==")
        b.send("Page.reload", {})
        time.sleep(1.3)
        b.drain(0.2)
        b.js("document.querySelector('#chatToggle').click()")
        restored = wait(lambda: b.js("CHAT.messages.length") >= 4, 8)
        check("conversation restored after reload", bool(restored), str(b.js("CHAT.messages.length")))
        check("restored assistant text rendered", b.js("document.querySelectorAll('.msg.assistant').length") >= 2)

        print("== clear + close ==")
        b.js("document.querySelector('#chatClear').click()")
        check("clear empties the log", wait(lambda: b.js("CHAT.messages.length") == 0, 5))
        check("suggestions return", wait(lambda: b.js("document.querySelectorAll('[data-chat-suggest]').length") >= 3, 5))
        b.js("document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}))")
        time.sleep(0.3)
        check("Escape closes the drawer", b.js("document.body.classList.contains('chat-open')") is False)
        check("no console errors", len([e for e in b.errors() if "favicon" not in e.lower()]) == 0, str(b.errors())[:400])
    finally:
        b.close()

    print(f"\n{len(PASS)} passed, {len(FAIL)} failed")
    if FAIL:
        for n, d in FAIL:
            print("  FAILED:", n, "|", d)
        sys.exit(1)


if __name__ == "__main__":
    main()
