#!/usr/bin/env python3
"""Two-browser end-to-end test of the live multiplayer match.

Starts two headless Chromium instances (separate profiles), challenges from A to B,
plays a full 5-question match, then verifies the result, points and leaderboard.
"""
import json
import sys
import time
import urllib.request

from cdp import Browser, BASE

PASS, FAIL = [], []


def check(name, cond, detail=""):
    if cond:
        PASS.append(name)
        print(f"  ok   {name}")
    else:
        FAIL.append((name, detail))
        print(f"  FAIL {name}  {detail}")


def wait(fn, timeout=20, step=0.15):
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
    a = Browser(width=1400, height=950, port=9341)
    b = Browser(width=1400, height=950, port=9342)
    try:
        print("== connect both browsers ==")
        a.goto(BASE + "/#/live", 1.2)
        a.js("localStorage.setItem('pf.v1.onboarded','true'); localStorage.setItem('pf.v1.name','Tester'); 1")
        a.send("Page.reload", {})
        time.sleep(0.9)
        b.goto(BASE + "/#/live", 1.2)
        check("A connected", wait(lambda: a.js("LIVE.status === 'online'"), 10))
        check("B connected", wait(lambda: b.js("LIVE.status === 'online'"), 10))
        check("A sees both players online", wait(lambda: a.js("LIVE.online.length") >= 2, 10), str(a.js("LIVE.online.length")))
        online_n = a.js("LIVE.online.length")
        check("presence pill matches online count", f"{online_n} online" in a.js("document.querySelector('#presenceText').textContent"),
              a.js("document.querySelector('#presenceText').textContent"))
        check("lobby lists the other players", a.js("document.querySelectorAll('.player-row').length") >= 1,
              str(a.js("document.querySelectorAll('.player-row').length")))
        a.shot("live-01-lobby.png")

        # names
        a.js("document.querySelector('#nameForm input').value = 'Ada'")
        a.js("liveRename('Ada')")
        b.js("liveRename('Timeout')")
        time.sleep(0.5)

        # A challenges B, B declines → A sees it
        print("== challenge + decline ==")
        bid = b.js("LIVE.pid")
        a.js(f"document.querySelector('[data-challenge=\"{bid}\"]').click()")
        check("B gets the challenge banner", wait(lambda: b.js("!!LIVE.challenge"), 8))
        check("B is on the live view", b.js("state.view") == "live")
        b.js("document.querySelector('[data-decline]').click()")
        time.sleep(0.6)
        check("A's challenge cleared after decline", wait(lambda: a.js("LIVE.outgoing === null && LIVE.challenge === null"), 6))
        check("decline toast shown to A", "declined" in a.js("document.querySelector('#toast').textContent"),
              a.js("document.querySelector('#toast').textContent"))

        # A challenges B, B accepts
        print("== challenge + accept ==")
        a.js(f"document.querySelector('[data-challenge=\"{bid}\"]').click()")
        check("B gets the second challenge", wait(lambda: b.js("!!LIVE.challenge"), 8))
        check("A sees waiting state", wait(lambda: a.js("!!LIVE.outgoing"), 5))
        b.js("document.querySelector('[data-accept]').click()")
        check("A enters match", wait(lambda: a.js("!!LIVE.match"), 8))
        check("B enters match", wait(lambda: b.js("!!LIVE.match"), 8))
        check("A sees opponent name", a.js("LIVE.match.opponent.name") == "Timeout", str(a.js("LIVE.match.opponent.name")))
        check("match is 5 questions", a.js("LIVE.match.total") == 5)
        a.shot("live-02-getready.png")

        print("== play 5 questions ==")
        for i in range(5):
            ok = wait(lambda: a.js("LIVE.match && LIVE.match.phase === 'question'"), 12)
            if not ok:
                check(f"question {i+1} arrives", False, str(a.js("LIVE.match && LIVE.match.phase")))
                break
            qa = a.js("LIVE.match.question.prompt")
            qb = b.js("LIVE.match.question.prompt")
            check(f"q{i+1} identical on both screens", qa == qb and bool(qa), f"{str(qa)[:40]} vs {str(qb)[:40]}")
            n_opts = a.js("document.querySelectorAll('.option').length")
            check(f"q{i+1} has 4 options", n_opts == 4, str(n_opts))
            # A picks the first option, B picks the last
            a.js("document.querySelectorAll('.option')[0].click()")
            b.js("document.querySelectorAll('.option')[3].click()")
            check(f"q{i+1} A's answer registered",
                  wait(lambda: a.js("LIVE.match.choice !== null || LIVE.match.phase === 'result'"), 5))
            check(f"q{i+1} result arrives", wait(lambda: a.js("LIVE.match && LIVE.match.phase === 'result'"), 12))
            if i == 0:
                check("result shows both answers", bool(a.js("LIVE.match.result.you && LIVE.match.result.opp")))
                check("explanation present", bool(a.js("LIVE.match.result.explain")))
                a.shot("live-03-question-result.png")
            # wait until the next question (or the end of the match) before continuing
            wait(lambda: a.js("!LIVE.match || LIVE.match.phase === 'question'"), 8)

        print("== match end ==")
        res_a = wait(lambda: a.js("LIVE.result"), 12)
        res_b = wait(lambda: b.js("LIVE.result"), 12)
        check("both see the result screen", bool(res_a) and bool(res_b))
        ra = a.js("LIVE.result.result")
        rb = b.js("LIVE.result.result")
        check("results are complementary", (ra, rb) in [("win", "loss"), ("loss", "win"), ("draw", "draw")], f"{ra}/{rb}")
        check("result title rendered", a.js("!!document.querySelector('.result-title')"))
        a.shot("live-04-result.png")
        if ra == "win":
            check("winner got +1 point", a.js("LIVE.result.you.delta") == 1, str(a.js("LIVE.result.you.delta")))
        if ra == "loss":
            check("loser sees opponent +1", a.js("LIVE.result.opp.delta") == 1)
        check("review list has 5 rows", a.js("document.querySelectorAll('.review-list li').length") == 5,
              str(a.js("document.querySelectorAll('.review-list li').length")))

        print("== leaderboard ==")
        time.sleep(0.8)
        with urllib.request.urlopen(BASE + "/api/leaderboard") as r:
            lb = json.load(r)
        names = [p["name"] for p in lb["players"]]
        check("both players on the leaderboard", "Ada" in names and "Timeout" in names, str(names))
        top = lb["players"][0]
        check("leader has 1 point", top["points"] == 1, json.dumps(top))
        check("recent match recorded", len(lb["recent"]) >= 1 and lb["recent"][0]["winnerScore"] + lb["recent"][0]["loserScore"] <= 10,
              json.dumps(lb["recent"][:1]))
        a.js("document.querySelector('[data-live-lobby]').click()")
        time.sleep(0.6)
        check("lobby shows the board", a.js("document.querySelectorAll('.board-row').length") >= 3,
              str(a.js("document.querySelectorAll('.board-row').length")))
        check("lobby shows recent match", a.js("document.querySelectorAll('.recent-list li').length") >= 1)
        a.shot("live-05-leaderboard.png")

        print("== presence returns to idle ==")
        check("status back to idle", wait(lambda: a.js("LIVE.online.every(p => p.status === 'idle')"), 6))
        check("no console errors (A)", len([e for e in a.errors() if "favicon" not in e.lower()]) == 0, json.dumps(a.errors())[:400])
        check("no console errors (B)", len([e for e in b.errors() if "favicon" not in e.lower()]) == 0, json.dumps(b.errors())[:400])
    finally:
        a.close()
        b.close()

    print(f"\n{len(PASS)} passed, {len(FAIL)} failed")
    if FAIL:
        for n, d in FAIL:
            print("  FAILED:", n, "|", d)
        sys.exit(1)


if __name__ == "__main__":
    main()
