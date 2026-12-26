#!/usr/bin/env python3
"""Tiny Chrome DevTools Protocol harness for verifying Formula Lab.

Usage: python3 cdp.py
It launches headless Chromium, drives the site through its main features,
asserts on the results and writes screenshots to ../shots/.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

from websockets.sync.client import connect

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:8778")
PORT = int(os.environ.get("CDP_PORT", "9333"))
SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "shots")
os.makedirs(SHOTS, exist_ok=True)

PASS, FAIL = [], []


def check(name, cond, detail=""):
    if cond:
        PASS.append(name)
        print(f"  ok   {name}")
    else:
        FAIL.append((name, detail))
        print(f"  FAIL {name}  {detail}")


class Browser:
    def __init__(self, width=1500, height=1000, port=None):
        port = port or PORT
        self.port = port
        self.profile = tempfile.mkdtemp(prefix="cdp-profile-")
        self.proc = subprocess.Popen(
            [
                "chromium", "--headless=new", "--no-sandbox", "--disable-gpu",
                "--disable-dev-shm-usage", "--hide-scrollbars",
                f"--remote-debugging-port={port}",
                f"--window-size={width},{height}",
                f"--user-data-dir={self.profile}",
                "about:blank",
            ],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        ws_url = None
        for _ in range(80):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2) as r:
                    targets = json.load(r)
                page = next((t for t in targets if t.get("type") == "page"), None)
                if page:
                    ws_url = page["webSocketDebuggerUrl"]
                    break
            except Exception:
                pass
            time.sleep(0.25)
        if not ws_url:
            raise RuntimeError("could not reach chromium devtools")
        self.ws = connect(ws_url, max_size=80 * 1024 * 1024, open_timeout=20)
        self.id = 0
        self.events = []
        self.send("Page.enable")
        self.send("Runtime.enable")
        self.send("Log.enable")
        self.send("Network.enable")

    def send(self, method, params=None):
        self.id += 1
        mid = self.id
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params or {}}))
        deadline = time.time() + 45
        while time.time() < deadline:
            msg = json.loads(self.ws.recv(timeout=45))
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})
            self.events.append(msg)
        raise TimeoutError(method)

    def drain(self, seconds=0.35):
        end = time.time() + seconds
        while time.time() < end:
            try:
                self.events.append(json.loads(self.ws.recv(timeout=0.05)))
            except TimeoutError:
                break
            except Exception:
                break

    def js(self, expr):
        r = self.send("Runtime.evaluate", {
            "expression": expr, "returnByValue": True, "awaitPromise": True,
        })
        if "exceptionDetails" in r:
            raise RuntimeError("JS error: " + json.dumps(r["exceptionDetails"])[:600])
        return r["result"].get("value")

    def goto(self, url, wait=0.9):
        self.send("Page.navigate", {"url": url})
        time.sleep(wait)
        self.drain(0.2)

    def viewport(self, w, h, mobile=False):
        self.send("Emulation.setDeviceMetricsOverride", {
            "width": w, "height": h, "deviceScaleFactor": 1, "mobile": mobile,
        })
        time.sleep(0.35)

    def shot(self, name, full=False):
        params = {"format": "png"}
        if full:
            metrics = self.send("Page.getLayoutMetrics")
            size = metrics.get("cssContentSize") or metrics.get("contentSize")
            params["clip"] = {"x": 0, "y": 0, "width": size["width"], "height": min(size["height"], 6000), "scale": 1}
            params["captureBeyondViewport"] = True
        data = self.send("Page.captureScreenshot", params)["data"]
        path = os.path.join(SHOTS, name)
        with open(path, "wb") as fh:
            fh.write(base64.b64decode(data))
        print(f"  shot {name} ({os.path.getsize(path)//1024} KB)")

    def errors(self):
        out = []
        for ev in self.events:
            if ev.get("method") == "Runtime.exceptionThrown":
                out.append(json.dumps(ev["params"])[:400])
            if ev.get("method") == "Runtime.consoleAPICalled" and ev["params"].get("type") == "error":
                out.append("console.error: " + json.dumps(ev["params"].get("args", []))[:400])
            if ev.get("method") == "Log.entryAdded" and ev["params"]["entry"]["level"] == "error":
                out.append("log: " + ev["params"]["entry"]["text"][:300])
        return out

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        self.proc.terminate()


def main():
    b = Browser()
    try:
        print("== 1. load home ==")
        b.goto(BASE + "/#/formulas", 1.4)
        # fresh profile: dismiss the first-run welcome so the suite starts clean
        b.js("localStorage.setItem('pf.v1.onboarded','true'); localStorage.setItem('pf.v1.name','Harness'); 1")
        b.send("Page.reload", {})
        time.sleep(1.0)
        b.drain(0.2)
        check("page title", "0625" in b.js("document.title"), b.js("document.title"))
        n = b.js("document.querySelectorAll('#cards .card').length")
        check("all formula cards render", n == b.js("TOTAL"), f"{n} cards")
        check("pyramids count", b.js("document.querySelectorAll('#cards .pyr-btn').length") == b.js("TRI_ENTRIES.length"),
              str(b.js("document.querySelectorAll('#cards .pyr-btn').length")))
        check("hero spec list", b.js("document.querySelectorAll('#hero .spec > div').length") == 5)
        check("tree: one section per topic", b.js("document.querySelectorAll('.tree-topic').length") == b.js("TOPICS.length"))
        check("tree: collapsed by default", b.js("document.querySelectorAll('.tree-body:not([hidden])').length") == 0)
        b.js("document.querySelector('.tree-topic [data-tree]').click()")
        time.sleep(0.3)
        check("tree: clicking a topic opens it", b.js("document.querySelectorAll('.tree-body:not([hidden])').length") == 1)
        check("tree: open topic shows its cards", b.js("document.querySelectorAll('.tree-body:not([hidden]) .card').length") == b.js("E.filter(e => e.topic === 't1').length"))
        b.shot("01b-tree-one-open.png")
        b.js("document.querySelector('#expandAll').click()")
        time.sleep(0.35)
        check("tree: expand all shows all cards", b.js("[...document.querySelectorAll('#cards .card')].filter(c => c.offsetParent !== null).length") == b.js("TOTAL"))
        check("tree: expand all label flips", b.js("document.querySelector('#expandAll').textContent") == "Collapse all")
        b.shot("01c-tree-all-open.png")
        b.js("document.querySelector('#expandAll').click()")
        time.sleep(0.3)
        check("tree: collapse all", b.js("document.querySelectorAll('.tree-body:not([hidden])').length") == 0)
        check("sidebar topics", b.js("document.querySelectorAll('#sidebar [data-topic]').length") == b.js("TOPICS.length + 1"))
        b.shot("01-home-top.png")
        b.shot("01-home-full.png", full=True)

        print("== 2. no horizontal overflow at 4 widths ==")
        for w, h, mob in [(1500, 1000, False), (1100, 900, False), (820, 1000, False), (390, 844, True)]:
            b.viewport(w, h, mob)
            sw = b.js("document.documentElement.scrollWidth")
            iw = b.js("window.innerWidth")
            check(f"no h-overflow @{w}", sw <= iw + 1, f"scrollWidth={sw} innerWidth={iw}")
            if w == 390:
                b.goto(BASE + "/#/formulas", 0.8)
                b.shot("02-mobile-home.png")
            if w == 820:
                b.shot("02-tablet-home.png")
        b.viewport(1500, 1000)

        print("== 3. search ==")
        b.goto(BASE + "/#/formulas", 0.9)
        b.js("""(() => { const i = document.querySelector('#search'); i.value = 'density';
                 i.dispatchEvent(new Event('input', {bubbles: true})); return true; })()""")
        time.sleep(0.3)
        cnt = b.js("document.querySelectorAll('#cards .card').length")
        check("search 'density' filters", 1 <= cnt <= 6, f"{cnt} cards")
        check("count label updates", "of" in b.js("document.querySelector('#count').textContent"))
        b.js("""(() => { const i = document.querySelector('#search'); i.value = 'v = s / t';
                 i.dispatchEvent(new Event('input', {bubbles: true})); return true; })()""")
        time.sleep(0.25)
        check("formula-text search finds speed", b.js("document.querySelectorAll('#cards .card').length") >= 1,
              str(b.js("document.querySelectorAll('#cards .card').length")))
        b.js("""(() => { const i = document.querySelector('#search'); i.value = 'zzzz';
                 i.dispatchEvent(new Event('input', {bubbles: true})); return true; })()""")
        time.sleep(0.2)
        check("empty state shows", b.js("!!document.querySelector('.empty')"))
        b.js("document.querySelector('#clearFilters').click()")
        time.sleep(0.25)
        check("clear filters restores all", b.js("document.querySelectorAll('#cards .card').length") == b.js("TOTAL"))

        print("== 4. topic / level filters ==")
        b.js("document.querySelector('[data-topic=\"t3\"]').click()")
        time.sleep(0.25)
        waves = b.js("E.filter(e => e.topic === 't3').length")
        check("topic filter waves", b.js("document.querySelectorAll('#cards .card').length") == waves, str(waves))
        b.js("document.querySelector('#sidebar [data-topic=\"all\"]').click()")
        time.sleep(0.2)
        b.js("document.querySelector('[data-level=\"extended\"]').click()")
        time.sleep(0.25)
        ext = b.js("E.filter(e => e.level === 'extended').length")
        check("level filter extended", b.js("document.querySelectorAll('#cards .card').length") == ext, str(ext))
        b.js("document.querySelector('#sidebar [data-level=\"all\"]').click()")
        time.sleep(0.2)

        print("== 5. pyramid interaction (speed card) ==")
        b.js("document.querySelector('#f-speed .pyr-btn').click()")
        time.sleep(0.35)
        check("pyramid panel opens", b.js("!document.querySelector('#f-speed .pyr-panel').hidden"))
        check("pyramid has 3 parts", b.js("document.querySelectorAll('#f-speed .tri-part').length") == 3)
        read = b.js("document.querySelector('#f-speed .tri-readout .tri-formula').textContent.replace(/\\s+/g,' ').trim()")
        check("default readout is v = s/t", "v = s" in read and "t" in read, read)
        b.js("document.querySelector('#f-speed .tri-part[data-part=\"top\"]').dispatchEvent(new MouseEvent('click', {bubbles:true}))")
        time.sleep(0.2)
        read_top = b.js("document.querySelector('#f-speed .tri-readout .tri-formula').textContent.replace(/\\s+/g,' ').trim()")
        check("click top gives s = v × t", "s = v × t" in read_top.replace("×", "×"), read_top)
        lbl = b.js("document.querySelector('#f-speed .tri-readout .tri-label').textContent")
        check("label says make s the subject", "subject" in lbl.lower(), lbl)
        b.js("document.querySelector('#f-speed .tri-part[data-part=\"right\"]').dispatchEvent(new MouseEvent('click', {bubbles:true}))")
        time.sleep(0.2)
        read_right = b.js("document.querySelector('#f-speed .tri-readout .tri-formula').textContent.replace(/\\s+/g,' ').trim()")
        check("click right gives t = s/v", read_right.startswith("t = s"), read_right)
        words = b.js("document.querySelector('#f-speed .tri-readout .tri-words').textContent")
        check("word form shown", "÷" in words and "time" in words, words)
        b.shot("03-pyramid-open.png")
        # keyboard activation of a triangle part
        b.js("""(() => { const g = document.querySelector('#f-speed .tri-part[data-part="left"]');
                 g.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); return true; })()""")
        time.sleep(0.2)
        read_left = b.js("document.querySelector('#f-speed .tri-readout .tri-formula').textContent.replace(/\\s+/g,' ').trim()")
        check("keyboard Enter selects part", read_left.startswith("v = s"), read_left)
        # form chip opens + selects
        b.js("document.querySelector('#f-density .form-chip[data-part=\"top\"]').click()")
        time.sleep(0.3)
        check("form chip opens pyramid and selects", b.js("!document.querySelector('#f-density .pyr-panel').hidden") and
              b.js("document.querySelector('#f-density .tri-part.active').dataset.part") == "top")

        print("== 6. star + deep link ==")
        b.js("document.querySelector('#f-density [data-act=\"star\"]').click()")
        time.sleep(0.25)
        check("star persists", b.js("!!JSON.parse(localStorage.getItem('pf.v1.star') || '{}').density"))
        check("sidebar starred count", b.js("document.querySelector('[data-list=\"star\"] .cnt').textContent") == "1")
        b.goto(BASE + "/#/f/hubble", 1.2)
        time.sleep(0.6)
        check("deep link focuses card", b.js("document.querySelector('#f-hubble').classList.contains('flash')"))
        inview = b.js("""(() => { const r = document.querySelector('#f-hubble').getBoundingClientRect();
                         return r.top >= -5 && r.top < window.innerHeight; })()""")
        check("deep link card scrolled into view", inview)
        check("deep link opened its topic", b.js("!!document.querySelector('#f-hubble').offsetParent"))

        print("== 7. pyramids view ==")
        b.goto(BASE + "/#/pyramids", 1.0)
        check("pyramid cards", b.js("document.querySelectorAll('.pyramid-card').length") == b.js("TRI_ENTRIES.length"))
        b.js("document.querySelector('.pyramid-card[data-id=\"resistance\"] .tri-part[data-part=\"right\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))")
        time.sleep(0.25)
        r = b.js("document.querySelector('.pyramid-card[data-id=\"resistance\"] .tri-formula').textContent.replace(/\\s+/g,' ').trim()")
        check("pyramid view rearrange R", "R = V" in r, r)
        check("pyramid view chip active", b.js("document.querySelector('.pyramid-card[data-id=\"resistance\"] .form-chip.active') !== null"))
        b.shot("04-pyramids.png")

        print("== 8. study mode ==")
        b.goto(BASE + "/#/study", 0.9)
        check("study setup visible", b.js("!!document.querySelector('#studyStart')"))
        b.js("document.querySelector('#studyScope [data-scope=\"t3\"]').click()")
        time.sleep(0.25)
        check("deck count updates", "6" in b.js("document.querySelector('#setupCount').textContent"),
              b.js("document.querySelector('#setupCount').textContent"))
        b.js("document.querySelector('#studyStart').click()")
        time.sleep(0.4)
        check("study card shows", b.js("!!document.querySelector('.flash')"))
        b.shot("05-study-front.png")
        b.js("document.querySelector('#flipBtn').click()")
        time.sleep(0.35)
        check("study answer revealed", b.js("!!document.querySelector('.grade-row')"))
        check("study formula shown on back", b.js("!!document.querySelector('.flash-formula')"))
        b.shot("06-study-back.png")
        known_before = b.js("knownCount()")
        b.js("document.querySelector('[data-grade=\"known\"]').click()")
        time.sleep(0.3)
        check("grading increments known", b.js("knownCount()") == known_before + 1)
        check("session advances", b.js("study.idx") == 1)
        # keyboard: space flips, 1 grades
        b.js("document.dispatchEvent(new KeyboardEvent('keydown', {key:' ', bubbles:true}))")
        time.sleep(0.25)
        check("space flips card", b.js("study.flipped") is True)
        b.js("document.dispatchEvent(new KeyboardEvent('keydown', {key:'1', bubbles:true}))")
        time.sleep(0.25)
        check("key 1 grades learning", b.js("study.learning") == 1)
        # finish the rest
        for _ in range(6):
            if b.js("study.screen") != "card":
                break
            b.js("studyFlip()")
            time.sleep(0.05)
            b.js("studyGrade('known')")
            time.sleep(0.05)
        b.drain(0.2)
        check("study done screen", b.js("study.screen") == "done" and b.js("!!document.querySelector('.done-score')"),
              str(b.js("study.screen")))
        b.shot("07-study-done.png")

        print("== 9. quiz: multiple choice ==")
        b.goto(BASE + "/#/quiz", 0.9)
        b.js("document.querySelector('#quizCount [data-count=\"5\"]').click()")
        time.sleep(0.2)
        b.js("document.querySelector('[data-type=\"calc\"]').click()")
        time.sleep(0.2)
        b.js("document.querySelector('#quizStart').click()")
        time.sleep(0.4)
        check("quiz question shows", b.js("quiz.screen") == "question" and b.js("!!document.querySelector('.quiz-prompt')"))
        check("quiz options are readable (not squeezed)", b.js("""(() => { const o = document.querySelector('.option'), h = o && o.querySelector('.opt-html');
              if (!o || !h) return false; const r = o.getBoundingClientRect(), q = h.getBoundingClientRect();
              return q.width > r.width * 0.5 && r.height < 140; })()"""),
              b.js("Math.round((document.querySelector('.option')||{getBoundingClientRect:()=>({height:0})}).getBoundingClientRect().height)"))
        check("quiz options are lettered A-D", b.js("[...document.querySelectorAll('.option .opt-key')].map(e => e.textContent).join('')") == "ABCD")
        b.shot("08-quiz-question.png")
        for i in range(5):
            if b.js("quiz.screen") != "question":
                break
            if b.js("quiz.qs[quiz.idx].numeric"):
                ans = b.js("quiz.qs[quiz.idx].answer")
                b.js(f"""(() => {{ const el = document.querySelector('#numInput'); el.value = '{ans}';
                         el.dispatchEvent(new Event('input', {{bubbles:true}})); return true; }})()""")
                b.js("document.querySelector('#numSubmit').click()")
            else:
                b.js("document.querySelector('.option').click()")
            time.sleep(0.25)
            check(f"feedback shown q{i+1}", b.js("!document.querySelector('.quiz-feedback').hidden"))
            b.js("document.querySelector('#quizNext').click()")
            time.sleep(0.25)
        check("quiz results screen", b.js("quiz.screen") == "done" and b.js("!!document.querySelector('.done-score')"),
              str(b.js("quiz.screen")))
        b.shot("09-quiz-done.png")

        print("== 10. quiz: calculations ==")
        b.goto(BASE + "/#/quiz", 0.5)
        b.send("Page.reload", {})
        time.sleep(1.0)
        b.drain(0.2)
        # types: turn all off except calc
        for t in b.js("Object.keys(quiz.types)"):
            if t != "calc" and b.js(f"quiz.types['{t}']"):
                b.js(f"document.querySelector('[data-type=\"{t}\"]').click()")
                time.sleep(0.12)
        if not b.js("quiz.types['calc']"):
            b.js("document.querySelector('[data-type=\"calc\"]').click()")
            time.sleep(0.12)
        b.js("document.querySelector('#quizStart').click()")
        time.sleep(0.4)
        ok_all = True
        for i in range(5):
            if b.js("quiz.screen") != "question":
                break
            q = b.js("({numeric: quiz.qs[quiz.idx].numeric, answer: quiz.qs[quiz.idx].answer, kind: quiz.qs[quiz.idx].kind})")
            if not q["numeric"]:
                ok_all = False
                break
            b.js(f"""(() => {{ const i = document.querySelector('#numInput'); i.value = '{q['answer']}';
                     i.dispatchEvent(new Event('input', {{bubbles:true}})); return true; }})()""")
            b.js("document.querySelector('#numSubmit').click()")
            time.sleep(0.25)
            cls = b.js("document.querySelector('.quiz-feedback').className")
            if "good" not in cls:
                ok_all = False
                print("   numeric mismatch:", q, b.js("document.querySelector('.quiz-feedback').textContent")[:200])
            b.js("document.querySelector('#quizNext').click()")
            time.sleep(0.2)
        check("numeric quiz accepts exact answers", ok_all and b.js("quiz.score") == 5, f"score={b.js('quiz.score')}")
        b.shot("10-quiz-calc-done.png")

        print("== 11. toolkit / converter ==")
        b.goto(BASE + "/#/tools", 0.9)
        check("constants rendered", b.js("document.querySelectorAll('.const-card').length") == b.js("CONSTANTS.length"))
        check("prefix cards", b.js("document.querySelectorAll('.prefix-card').length") == b.js("PREFIXES.length"))
        check("demo pyramid present", b.js("!!document.querySelector('#explainerDemo .tri')"))
        b.js("""(() => { const s = document.querySelector('#convSel'); s.value = 'speed';
                 s.dispatchEvent(new Event('change', {bubbles:true}));
                 const i = document.querySelector('#convIn'); i.value = '10';
                 i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()""")
        time.sleep(0.25)
        check("10 m/s → 36 km/h", b.js("document.querySelector('#convOut').textContent") == "36",
              b.js("document.querySelector('#convOut').textContent"))
        b.js("document.querySelector('#convSwap').click()")
        time.sleep(0.2)
        check("swap direction", b.js("document.querySelector('#convFromUnit').textContent") == "km/h")
        b.js("document.querySelector('#convSwap').click()")
        b.js("""(() => { const s = document.querySelector('#convSel'); s.value = 'temp';
                 s.dispatchEvent(new Event('change', {bubbles:true}));
                 const i = document.querySelector('#convIn'); i.value = '25';
                 i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()""")
        time.sleep(0.2)
        check("25 °C → 298 K", b.js("document.querySelector('#convOut').textContent") == "298",
              b.js("document.querySelector('#convOut').textContent"))
        b.shot("11-tools.png", full=True)

        print("== 12. keyboard + misc ==")
        b.goto(BASE + "/#/formulas", 0.9)
        b.js("document.dispatchEvent(new KeyboardEvent('keydown', {key:'/', bubbles:true}))")
        time.sleep(0.2)
        check("'/' focuses search", b.js("document.activeElement.id") == "search")
        b.js("document.querySelector('#search').blur()")
        b.js("document.dispatchEvent(new KeyboardEvent('keydown', {key:'r', bubbles:true}))")
        time.sleep(0.5)
        check("'r' focuses a random card", b.js("document.querySelectorAll('.card.flash').length") == 1)
        # every card has a worked example and exam tip
        missing = b.js("E.filter(e => !e.example || !e.tip || !e.desc || !e.use || !(e.symbols && e.symbols.length)).map(e => e.id)")
        check("every entry has desc/use/symbols/example/tip", missing == [], str(missing))
        # triangles: every triangle entry has exactly 3 forms
        bad_forms = b.js("TRI_ENTRIES.filter(e => formsOf(e).length !== 3).map(e => e.id)")
        check("all pyramids have 3 forms", bad_forms == [], str(bad_forms))
        # ids unique
        dupes = b.js("(() => { const s = new Set(); const d = []; E.forEach(e => { if (s.has(e.id)) d.push(e.id); s.add(e.id); }); return d; })()")
        check("formula ids unique", dupes == [], str(dupes))

        print("== 13. layout sanity ==")
        b.viewport(1500, 1000)
        b.goto(BASE + "/#/formulas", 1.0)
        if b.js("document.querySelector('#expandAll') && document.querySelector('#expandAll').textContent") == "Expand all":
            b.js("document.querySelector('#expandAll').click()")
            time.sleep(0.3)
        cols = b.js("(() => { const cs = [...document.querySelectorAll('#cards .card')].slice(0, 8).map(c => Math.round(c.getBoundingClientRect().left)); return [...new Set(cs)].length; })()")
        check("desktop grid has 2+ columns", cols >= 2, f"{cols} columns")
        b.viewport(390, 844, True)
        b.goto(BASE + "/#/formulas", 1.0)
        if b.js("document.querySelector('#expandAll') && document.querySelector('#expandAll').textContent") == "Expand all":
            b.js("document.querySelector('#expandAll').click()")
            time.sleep(0.3)
        cols_m = b.js("(() => { const cs = [...document.querySelectorAll('#cards .card')].slice(0, 4).map(c => Math.round(c.getBoundingClientRect().left)); return [...new Set(cs)].length; })()")
        check("mobile grid is single column", cols_m == 1, f"{cols_m} columns")
        b.viewport(1500, 1000)

        # clipped / overflowing text inside cards (allowing the formula box to scroll)
        res = b.js("""(() => {
          const out = [];
          const els = [...document.querySelectorAll('#cards .card *')];
          for (const el of els) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            if (el.closest('.formula-box')) continue;
            if (el.children.length > 0) continue;
            if (!['block', 'inline-block', 'flex', 'inline-flex', 'list-item'].includes(cs.display)) continue;
            if (el.clientWidth === 0) continue;
            if (el.scrollWidth > el.clientWidth + 3 && cs.overflowX === 'visible') {
              out.push(el.tagName + '.' + (el.getAttribute('class') || '') + ' :: ' + (el.textContent || '').trim().slice(0, 34) + ' :: ' + el.scrollWidth + '>' + el.clientWidth);
            }
          }
          return out.slice(0, 10);
        })()""")
        check("no clipped text inside cards", res == [], json.dumps(res)[:700])

        # every card's formula box must not overflow its card box
        over = b.js("""(() => {
          const out = [];
          document.querySelectorAll('#cards .card').forEach(card => {
            const fb = card.querySelector('.formula-box');
            if (fb && fb.scrollWidth > fb.clientWidth + 3) out.push(card.dataset.id + ':' + fb.scrollWidth + '>' + fb.clientWidth);
            const sym = card.querySelector('.symbols');
            if (sym && sym.getBoundingClientRect().right > card.getBoundingClientRect().right + 1) out.push(card.dataset.id + ':symbols');
          });
          return out.slice(0, 12);
        })()""")
        check("formula boxes fit inside cards", over == [], json.dumps(over)[:500])

        # triangle text must sit inside its region for every pyramid
        b.goto(BASE + "/#/pyramids", 1.0)
        tri_bad = b.js("""(() => {
          const bad = [];
          document.querySelectorAll('.pyramid-card').forEach(card => {
            const svg = card.querySelector('svg.tri');
            const sb = svg.getBoundingClientRect();
            const sc = sb.width / 300;
            const parts = { top: [], left: [], right: [] };
            svg.querySelectorAll('.tri-part').forEach(g => {
              const part = g.dataset.part;
              g.querySelectorAll('text').forEach(t => {
                const r = t.getBoundingClientRect();
                const x1 = (r.left - sb.left) / sc, x2 = (r.right - sb.left) / sc;
                const ym = ((r.top + r.bottom) / 2 - sb.top) / sc;
                let lo, hi;
                if (part === 'top') { const hw = 73 * Math.max(0, ym - 8) / 114; lo = 150 - hw; hi = 150 + hw; }
                else if (part === 'left') { const xl = 77 - (ym - 122) * (69 / 116); lo = xl; hi = 150; }
                else { const xr = 223 + (ym - 122) * (69 / 116); lo = 150; hi = xr; }
                if (x1 < lo - 2 || x2 > hi + 2) bad.push(card.dataset.id + '/' + part + ':' + t.textContent.trim() + ' [' + x1.toFixed(0) + ',' + x2.toFixed(0) + '] vs [' + lo.toFixed(0) + ',' + hi.toFixed(0) + ']');
              });
            });
          });
          return bad.slice(0, 14);
        })()""")
        check("triangle labels fit their regions", tri_bad == [], json.dumps(tri_bad)[:900])

        print("== 14. accessibility spot checks ==")
        unnamed = b.js("""(() => [...document.querySelectorAll('button, a[href]')].filter(el => {
              const n = (el.getAttribute('aria-label') || el.textContent || '').trim();
              return n === '' && el.offsetParent !== null; }).length)()""")
        check("all visible buttons/links have a name", unnamed == 0, f"{unnamed} unnamed")
        check("html lang set", b.js("document.documentElement.lang") == "en")

        print("== 14b. about page ==")
        b.goto(BASE + "/#/about", 1.0)
        check("about heading", "What this is" in b.js("document.querySelector('#view-about h1').textContent"))
        check("about credit: Hisham", "Hisham" in b.js("document.querySelector('.about-credit').textContent"))
        check("about credit: DeepSeek latest", "DeepSeek latest" in b.js("document.querySelector('.about-credit').textContent"))
        check("about nav tab active", b.js("document.querySelector('.nav a.active') && document.querySelector('.nav a.active').dataset.nav") == "about")
        check("about metrics filled", b.js("document.querySelector('#aboutQuestionCount').textContent") not in ("", "—"))
        check("about no overflow", b.js("document.documentElement.scrollWidth") <= b.js("window.innerWidth") + 1)
        b.shot("16-about.png")

        errs = b.errors()
        # filter out favicon / network noise that isn't a JS error
        errs = [e for e in errs if "favicon" not in e.lower()]
        check("no console / runtime errors", len(errs) == 0, json.dumps(errs)[:800])

        print("\n== screenshots ==")
        b.viewport(1500, 1000)
        b.goto(BASE + "/#/formulas", 1.0)
        b.shot("12-home-final.png")
        b.viewport(390, 844, True)
        b.goto(BASE + "/#/formulas", 1.0)
        b.shot("13-mobile-home.png")
        b.goto(BASE + "/#/pyramids", 1.0)
        b.shot("14-mobile-pyramids.png")
        b.viewport(1500, 1000)
        b.goto(BASE + "/#/study", 1.0)
        b.shot("15-study-setup.png")

    finally:
        b.close()

    print(f"\n{len(PASS)} passed, {len(FAIL)} failed")
    if FAIL:
        for name, detail in FAIL:
            print("  FAILED:", name, "|", detail)
        sys.exit(1)


if __name__ == "__main__":
    main()
