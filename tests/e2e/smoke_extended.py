#!/usr/bin/env python3
"""Second end-to-end pass: everything smoke.py does not cover.

    uv run --python 3.12 --with playwright --with "psycopg[binary]" python tests/e2e/smoke_extended.py

Covers, in a real browser against the local stack:
  A. email verification link (sign-up needs a confirmed email)
  B. password reset
  C. live notifications (Realtime): toast, unread count, badge celebration
  D. trainee picks a trainer from the directory; cancel, decline, re-request
  E. plan builder driven through the UI (add day, pick exercise, edit, unshare)
  F. AI plan: generate -> review -> edit -> save, plus the failure messages
  G. custom exercise through the UI
  H. units switch (kg -> lb)
  I. mark notifications read
  J. archive a trainee
  K. native-app API access (Bearer token) and CORS rules
  L. PWA: manifest, service worker, offline page
  M. emails the app sends (sign-up alert, 14-day reminder)
  N. rate limits

Gemini, Resend, Supabase Auth and Realtime are the stack's FAKES here. This
proves the app's side of each conversation, not the real services.
"""
import json
import re
import sys
import time
import urllib.error
import urllib.request

import psycopg
from playwright.sync_api import Page, sync_playwright

from smoke import (BASE, ENV, PASSWORD, RUN, SHOTS, api, check, console_errors, iso_days_ago, results, seen, shot,
                   sign_up, wait_captcha, watch)

STACK_URL = ENV["NEXT_PUBLIC_SUPABASE_URL"]
ANON = ENV["NEXT_PUBLIC_SUPABASE_ANON_KEY"]
NEW_PASSWORD = "new-horse-battery-9"


def lower_keys(headers) -> dict:
    """HTTP header names are case-insensitive; compare them in lower case."""
    return {key.lower(): value for key, value in headers.items()}


def http(method: str, url: str, body=None, headers=None) -> tuple[int, dict | list | None, dict]:
    """Plain HTTP call from outside the browser (no cookies)."""
    request = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None)
    request.add_header("Content-Type", "application/json")
    for key, value in (headers or {}).items():
        request.add_header(key, value)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read()
            return response.status, (json.loads(raw) if raw else None), lower_keys(response.headers)
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            parsed = json.loads(raw) if raw else None
        except ValueError:
            parsed = None
        return error.code, parsed, lower_keys(error.headers)


def stack(method: str, path: str, body=None):
    return http(method, STACK_URL + path, body)[1]


def outbox() -> dict:
    return stack("GET", "/__test/outbox")


def wait_for(predicate, timeout: float = 10.0):
    """Polls until predicate() returns something truthy, or gives up."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        value = predicate()
        if value:
            return value
        time.sleep(0.3)
    return None


def log_in(page: Page, email: str, password: str) -> None:
    page.goto(f"{BASE}/login", wait_until="load")
    page.fill("#login-email", email)
    page.fill("#login-password", password)
    wait_captcha(page)
    page.get_by_role("button", name="Log in").click()


def main() -> int:
    SHOTS.mkdir(parents=True, exist_ok=True)
    stack("POST", "/__test/reset")
    vera_email = f"vera_{RUN}@example.test"

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        phone = {"viewport": {"width": 390, "height": 844}}

        # ================= A. email verification ==================================
        stack("POST", "/__test/config", {"confirm_email": True})
        vera_ctx = browser.new_context(**phone, color_scheme="dark")
        vera = vera_ctx.new_page()
        watch(vera, "vera")
        sign_up(vera, "trainer", "Vera Coach", f"vera_{RUN}", wait_for="**/verify-email**")
        check("A1 sign-up with confirmation shows 'Check your email'", seen(vera.get_by_text("Check your email")))
        shot(vera, "20-verify-email", full=False)
        mail = outbox()["auth_emails"][-1]
        check("A2 the verify link points back at this app",
              mail["type"] == "signup" and mail["to"] == vera_email and mail["redirect_to"] == f"{BASE}/auth/confirm", str(mail))
        check("A3 no session exists before the email is confirmed", api(vera, "GET", "/api/v1/me")["status"] == 401)

        log_in(vera, vera_email, PASSWORD)
        check("A4 log-in is refused until the email is verified", seen(vera.get_by_text("Please verify your email first")))

        vera.goto(f"{BASE}/auth/confirm?token_hash={mail['token_hash']}&type=email", wait_until="load")
        vera.wait_for_url("**/trainer", timeout=20_000)
        me = api(vera, "GET", "/api/v1/me")
        vera_id = me["data"]["profile"]["id"]
        invite = me["data"]["profile"]["invite_code"]
        check("A5 opening the verify link signs the trainer in", me["status"] == 200 and bool(invite), str(me))

        stale_ctx = browser.new_context(**phone)
        stale = stale_ctx.new_page()
        stale.goto(f"{BASE}/auth/confirm?token_hash={mail['token_hash']}&type=email", wait_until="load")
        check("A6 a verify link works only once", "/login" in stale.url and seen(stale.get_by_text("invalid or has expired")), stale.url)
        stale.goto(f"{BASE}/auth/confirm?token_hash=not-a-real-token&type=email", wait_until="load")
        check("A7 a made-up verify link is refused", "/login?error=link" in stale.url, stale.url)

        # trainee signs up (still unverified) and names Vera: she is told at once, in-app and by email
        tia_ctx = browser.new_context(**phone, color_scheme="light")
        tia = tia_ctx.new_page()
        watch(tia, "tia")
        sign_up(tia, "trainee", "Tia Trainee", f"tia_{RUN}", code=invite, wait_for="**/verify-email**")
        alerts = wait_for(lambda: [n for n in (api(vera, "GET", "/api/v1/notifications")["data"] or {}).get("items", [])
                                   if n["type"] == "trainee_signup"])
        check("A8 trainer gets the in-app alert as soon as the trainee signs up",
              bool(alerts) and alerts[0]["body"] == "New trainee Tia Trainee has signed up and requested to join your roster.", str(alerts))
        sent = wait_for(lambda: [m for m in outbox()["emails"] if m["subject"] == "New trainee request: Tia Trainee"])
        check("A9 trainer gets the sign-up alert by email",
              bool(sent) and sent[0]["to"] == vera_email and "New trainee Tia Trainee has signed up and requested to join your roster." in sent[0]["text"], str(sent))
        check("A10 the alert email links to the notification center", bool(sent) and f"{BASE}/trainer/notifications" in sent[0]["text"])

        tia_mail = [m for m in outbox()["auth_emails"] if m["to"] == f"tia_{RUN}@example.test"][-1]
        tia.goto(f"{BASE}/auth/confirm?token_hash={tia_mail['token_hash']}&type=email&next=//evil.example/steal", wait_until="load")
        check("A11 a hostile ?next= in the link cannot send the user off-site",
              tia.url.startswith(BASE) and tia.url.rstrip("/").endswith("/trainee"), tia.url)
        tia_me = api(tia, "GET", "/api/v1/me")["data"]
        tia_id, tia_link = tia_me["profile"]["id"], tia_me["trainer"]["link"]["id"]
        stack("POST", "/__test/config", {"confirm_email": False})

        # ================= B. password reset =======================================
        reset_ctx = browser.new_context(**phone)
        reset = reset_ctx.new_page()
        watch(reset, "reset")
        before = len(outbox()["auth_emails"])
        reset.goto(f"{BASE}/forgot-password", wait_until="load")
        reset.fill("#reset-email", f"nobody_{RUN}@example.test")
        wait_captcha(reset)
        reset.get_by_role("button", name="Send reset link").click()
        check("B1 an unknown email gets the same neutral answer", seen(reset.get_by_text("reset link is on its way")))
        check("B2 no reset email goes out for an unknown address", len(outbox()["auth_emails"]) == before)

        reset.goto(f"{BASE}/forgot-password", wait_until="load")
        reset.fill("#reset-email", vera_email)
        wait_captcha(reset)
        reset.get_by_role("button", name="Send reset link").click()
        seen(reset.get_by_text("reset link is on its way"))
        recovery = wait_for(lambda: [m for m in outbox()["auth_emails"] if m["type"] == "recovery"])
        check("B3 a reset link is issued for a real account",
              bool(recovery) and recovery[-1]["redirect_to"] == f"{BASE}/auth/confirm?next=/update-password", str(recovery))
        reset.goto(f"{BASE}/auth/confirm?token_hash={recovery[-1]['token_hash']}&type=recovery&next=/update-password", wait_until="load")
        reset.wait_for_url("**/update-password", timeout=20_000)
        reset.fill("#new-password", NEW_PASSWORD)
        reset.get_by_role("button", name="Save password").click()
        reset.wait_for_url("**/trainer", timeout=20_000)
        check("B4 the reset link leads to 'choose a new password' and signs in", True)

        probe_ctx = browser.new_context(**phone)
        probe = probe_ctx.new_page()
        log_in(probe, vera_email, PASSWORD)
        check("B5 the old password no longer works", seen(probe.get_by_text("Email or password is incorrect.")))
        log_in(probe, vera_email, NEW_PASSWORD)
        probe.wait_for_url("**/trainer", timeout=20_000)
        check("B6 the new password works", True)
        anonymous_ctx = browser.new_context(**phone)
        anonymous = anonymous_ctx.new_page()
        anonymous.goto(f"{BASE}/update-password", wait_until="load")
        anonymous.fill("#new-password", "hijack-attempt-1")
        anonymous.get_by_role("button", name="Save password").click()
        check("B7 the password page does nothing without a valid reset link", seen(anonymous.get_by_text("reset link has expired")))

        # ================= C. live notifications (Realtime) ============================
        vera.goto(f"{BASE}/trainer", wait_until="load")
        vera.wait_for_timeout(2500)  # let the page open its Realtime channel
        check("C0 roster already lists Tia's pending request", seen(vera.get_by_text("Pending requests")))
        vera.get_by_role("button", name="Approve / Onboard").first.click()
        vera.get_by_role("link", name="Tia Trainee").first.wait_for(timeout=15_000)

        rui_ctx = browser.new_context(**phone)
        rui = rui_ctx.new_page()
        watch(rui, "rui")
        sign_up(rui, "trainee", "Rui Trainee", f"rui_{RUN}", code=invite)
        check("C1 trainer sees a live toast when a trainee signs up (no reload)", seen(vera.get_by_text("New trainee request").first))
        check("C2 the roster updates itself to show the new pending request", seen(vera.get_by_text("Pending requests")))
        shot(vera, "21-realtime-toast", full=False)
        unread = wait_for(lambda: vera.locator("nav").get_by_text("unread").count() > 0)
        check("C3 the unread counter appears on the Alerts tab", bool(unread))

        tia.goto(f"{BASE}/trainee", wait_until="load")
        tia.wait_for_timeout(2500)
        api(vera, "POST", f"/api/v1/trainees/{tia_id}/measurements", {"unitSystem": "metric", "weight": 90, "measuredAt": iso_days_ago(28)})
        badge = api(vera, "POST", f"/api/v1/trainees/{tia_id}/measurements", {"unitSystem": "metric", "weight": 87})
        check("C4 measurement by the trainer unlocks a badge", [b["title"] for b in badge["data"]["newBadges"]] == ["2 kg down"], str(badge))
        check("C5 the trainee sees the badge celebration live, without reloading",
              seen(tia.get_by_role("dialog").get_by_text("2 kg down")))
        shot(tia, "22-realtime-badge-celebration", full=False)
        tia.keyboard.press("Escape")

        # ================= D. pick a trainer from the directory ==========================
        dan_ctx = browser.new_context(**phone)
        dan = dan_ctx.new_page()
        watch(dan, "dan")
        sign_up(dan, "trainee", "Dan Trainee", f"dan_{RUN}")
        check("D1 a trainee with no trainer is asked to pick one", seen(dan.get_by_text("Pick your trainer")))
        dan.get_by_label("Search trainers by name or username").fill(f"vera_{RUN}")
        dan.get_by_role("button", name="Vera Coach").first.click()
        shot(dan, "23-trainee-pick-trainer", full=False)
        dan.get_by_role("button", name="Send request").click()
        check("D2 picking from the directory sends a request", seen(dan.get_by_text("Waiting for")))
        dan.get_by_role("button", name="Cancel request").first.click()
        dan.get_by_role("alertdialog").get_by_role("button").last.click()
        check("D3 the trainee can cancel a pending request", seen(dan.get_by_text("Pick your trainer")))

        asked = api(dan, "POST", "/api/v1/trainers", {"code": f"vera_{RUN}"})
        dan_link = asked["data"]["id"]
        declined = api(vera, "PATCH", f"/api/v1/roster/{dan_link}", {"decision": "declined"})
        check("D4 the trainer can decline a request", declined["status"] == 200 and declined["data"]["status"] == "declined", str(declined))
        dan.goto(f"{BASE}/trainee", wait_until="load")
        check("D5 a declined trainee is told, and can choose again", seen(dan.get_by_text("could not take you on right now")))
        again = api(dan, "POST", "/api/v1/trainers", {"code": invite})
        check("D6 a new request replaces the declined one", again["status"] == 200 and again["data"]["status"] == "pending", str(again))
        dan_link = again["data"]["id"]
        dan_id = api(dan, "GET", "/api/v1/me")["data"]["profile"]["id"]
        api(vera, "PATCH", f"/api/v1/roster/{dan_link}", {"decision": "active"})
        second = api(dan, "POST", "/api/v1/trainers", {"code": invite})
        check("D7 a trainee with an active trainer cannot request another", second["status"] == 409, str(second))

        # ================= E. plan builder through the UI =================================
        vera.goto(f"{BASE}/trainer/trainees/{tia_id}", wait_until="load")
        vera.fill("#baseline-goals", "Stronger back and visible abs")
        vera.fill("#baseline-injury", "Left knee pain")
        vera.get_by_role("button", name="Save baseline").click()
        vera.wait_for_timeout(1200)
        vera.get_by_role("button", name="New plan").first.click()
        vera.fill("#plan-title", "UI built plan")
        vera.get_by_role("button", name="Create & open").click()
        vera.wait_for_url("**/plans/*", timeout=20_000)
        plan_id = vera.url.rstrip("/").split("/")[-1]

        vera.get_by_role("button", name="Add day").first.click()
        vera.fill("#day-focus", "Pull")
        vera.get_by_role("dialog").get_by_role("button", name="Add day").click()
        check("E1 'Add day' creates Day 1", seen(vera.get_by_text("Delete day")))
        vera.get_by_role("button", name="Add exercises").first.click()
        vera.get_by_role("button", name="Back 22 exercises").click()
        vera.get_by_label("Search exercises").fill("Pull-Up")
        vera.get_by_role("button", name="Add", exact=True).first.click()
        check("E2 the picker marks the exercise as added", seen(vera.get_by_text("Added").first))
        shot(vera, "24-picker-exercise-list", full=False)
        vera.keyboard.press("Escape")
        plan = wait_for(lambda: (lambda p: p if p and p["days"] and p["days"][0]["exercises"] else None)(api(vera, "GET", f"/api/v1/plans/{plan_id}")["data"]))
        check("E3 the picked exercise is saved in the day", bool(plan) and plan["days"][0]["exercises"][0]["exercise"]["name"] == "Pull-Up", str(plan)[:300])

        row_id = plan["days"][0]["exercises"][0]["id"]
        vera.reload(wait_until="load")
        vera.fill(f"#sets-{row_id}", "5")
        vera.fill(f"#reps-{row_id}", "5")
        vera.get_by_role("button", name="Save", exact=True).first.click()
        edited = wait_for(lambda: (lambda e: e if e["target_sets"] == 5 else None)(api(vera, "GET", f"/api/v1/plans/{plan_id}")["data"]["days"][0]["exercises"][0]))
        check("E4 editing sets and reps in the builder is saved", bool(edited) and edited["target_reps"] == "5", str(edited))

        vera.get_by_role("button", name="Share to Trainee").first.click()
        vera.get_by_role("alertdialog").get_by_role("button").last.click()
        check("E5 the plan is shared", seen(vera.get_by_text("They can see this plan and were notified.")))
        check("E6 the trainee can now read it", api(tia, "GET", f"/api/v1/plans/{plan_id}")["status"] == 200)
        vera.get_by_role("button", name="Unshare").first.click()
        check("E7 'Unshare' moves it back to draft", seen(vera.get_by_text("Not shared yet")))
        check("E8 the trainee can no longer read it", api(tia, "GET", f"/api/v1/plans/{plan_id}")["status"] == 404)

        # ================= F. AI plan through the UI (fake model) ==========================
        ai_url = f"{BASE}/trainer/trainees/{tia_id}/plans/ai"

        def generate(focus: str | None = None) -> None:
            vera.goto(ai_url, wait_until="load")
            if focus:
                vera.fill("#ai-focus", focus)
            wait_captcha(vera)
            vera.get_by_role("button", name="Generate AI Plan").click()

        generate("Posterior chain focus")
        check("F1 the generated plan opens for review", seen(vera.locator("#ai-title"), timeout=40_000))
        check("F2 the review shows the model's plan title", vera.input_value("#ai-title") == "Local test plan")
        shot(vera, "25-ai-review")
        sent_request = outbox()["gemini_requests"][-1]
        check("F3 the request carries the API key, a system instruction and asks for JSON",
              sent_request["has_api_key"] and sent_request["has_system_instruction"] and sent_request["response_mime_type"] == "application/json", str(sent_request)[:300])
        check("F4 exercise names are pinned to the library (163+ allowed names)", sent_request["allowed_names"] >= 163)
        check("F5 the prompt includes the trainer's focus, the goals and the injury note",
              all(text in sent_request["prompt"] for text in ("Posterior chain focus", "Stronger back", "Left knee pain")))
        check("F6 the prompt holds no name, username or email of the trainee",
              not any(text in sent_request["prompt"] for text in ("Tia Trainee", f"tia_{RUN}", "example.test", tia_id)))
        check("F7 the model path is gemini-2.5-flash", "gemini-2.5-flash:generateContent" in sent_request["path"], sent_request["path"])

        vera.fill("#ai-title", "Edited AI plan")
        vera.get_by_role("button", name="Save to draft plan").click()
        vera.wait_for_url(re.compile(r"/plans/[0-9a-f-]{36}$"), timeout=20_000)  # not ".../plans/ai"
        ai_plan_id = vera.url.rstrip("/").split("/")[-1]
        ai_plan = api(vera, "GET", f"/api/v1/plans/{ai_plan_id}")["data"]
        check("F8 the edited AI plan is saved as a draft with its days and exercises",
              ai_plan["title"] == "Edited AI plan" and ai_plan["status"] == "draft" and ai_plan["source"] == "ai"
              and len(ai_plan["days"]) >= 1 and all(len(day["exercises"]) == 3 for day in ai_plan["days"]), str(ai_plan)[:300])
        check("F9 the trainee cannot see the AI draft", api(tia, "GET", f"/api/v1/plans/{ai_plan_id}")["status"] == 404)

        stack("POST", "/__test/config", {"gemini_mode": "unknown_exercise"})
        generate()
        seen(vera.locator("#ai-title"), timeout=40_000)
        check("F10 an exercise the library does not have is dropped and reported", seen(vera.get_by_text("Invented Curl")))
        stack("POST", "/__test/config", {"gemini_mode": "quota"})
        generate()
        check("F11 a quota error from the model is explained", seen(vera.get_by_text("AI quota is used up").first))
        stack("POST", "/__test/config", {"gemini_mode": "garbage"})
        generate()
        check("F12 an unreadable answer from the model is refused", seen(vera.get_by_text("could not read").first))
        stack("POST", "/__test/config", {"gemini_mode": "ok"})

        # ================= G. custom exercise through the UI ================================
        vera.goto(f"{BASE}/trainer/exercises", wait_until="load")
        vera.get_by_role("button", name="Add custom exercise").click()
        custom_name = f"Sled Drag {RUN}"
        vera.fill("#exercise-name", custom_name)
        vera.fill("#exercise-cues", "Stay low\nShort steps")
        vera.get_by_role("dialog").get_by_role("button", name="Add exercise").click()
        check("G1 a custom exercise is added from the library page", seen(vera.get_by_text(custom_name).first))
        tia_library = [e["name"] for e in api(tia, "GET", "/api/v1/exercises?q=Sled%20Drag")["data"]]
        check("G2 the trainer's own trainee can see it", custom_name in tia_library, str(tia_library))
        check("G3 a trainee still waiting for approval cannot", custom_name not in [e["name"] for e in api(rui, "GET", "/api/v1/exercises?q=Sled%20Drag")["data"]])

        # ================= H. units ================================================================
        vera.goto(f"{BASE}/trainer/account", wait_until="load")
        vera.click("#account-units")
        vera.get_by_role("option", name="Imperial (lb, in)").click()
        vera.get_by_role("button", name="Save changes").click()
        seen(vera.get_by_text("Account saved").first)
        vera.goto(f"{BASE}/trainer/trainees/{tia_id}", wait_until="load")
        check("H1 after switching to imperial, weights show in pounds (87 kg = 191.8 lb)", seen(vera.get_by_text("191.8 lb").first))
        shot(vera, "26-imperial-units")
        pounds = api(vera, "POST", f"/api/v1/trainees/{tia_id}/measurements", {"unitSystem": "imperial", "weight": 187.4, "waist": 34})
        stored = pounds["data"]["measurement"]
        check("H2 pounds and inches are converted to kg and cm when saved",
              abs(float(stored["weight_kg"]) - 85.0) < 0.05 and abs(float(stored["waist_cm"]) - 86.4) < 0.05, str(stored))

        # ================= I. notifications ============================================================
        vera.goto(f"{BASE}/trainer/notifications", wait_until="load")
        vera.get_by_role("button", name="Mark all read").click()
        cleared = wait_for(lambda: api(vera, "GET", "/api/v1/notifications")["data"]["unread"] == 0)
        check("I1 'Mark all read' clears the unread count", bool(cleared))

        # ================= J. archive ==================================================================
        vera.goto(f"{BASE}/trainer/trainees/{dan_id}", wait_until="load")
        vera.get_by_role("button", name="Archive trainee").first.click()
        vera.get_by_role("alertdialog").get_by_role("button", name="Archive", exact=True).click()
        vera.wait_for_url("**/trainer", timeout=20_000)
        check("J1 an archived trainee is off limits to the trainer", api(vera, "GET", f"/api/v1/trainees/{dan_id}/measurements")["status"] == 403)
        dan.goto(f"{BASE}/trainee", wait_until="load")
        check("J2 the archived trainee is told the coaching ended", seen(dan.get_by_text("Coaching ended")))

        # ================= K. native-app API access and CORS =============================================
        status, session, _ = http("POST", f"{STACK_URL}/auth/v1/token?grant_type=password",
                                  {"email": vera_email, "password": NEW_PASSWORD}, {"apikey": ANON})
        token = session["access_token"]
        status, body, _ = http("GET", f"{BASE}/api/v1/me", headers={"Authorization": f"Bearer {token}"})
        check("K1 the API accepts a Bearer token with no cookies (native app)", status == 200 and body["data"]["profile"]["id"] == vera_id, str(body)[:200])
        status, body, _ = http("PATCH", f"{BASE}/api/v1/notifications", headers={"Authorization": f"Bearer {token}"})
        check("K2 a Bearer write needs no Origin header", status == 200, str(body))
        status, _, _ = http("GET", f"{BASE}/api/v1/me", headers={"Authorization": f"Bearer {token[:-6]}AAAAAA"})
        check("K3 a tampered token is refused", status == 401)
        status, _, headers = http("OPTIONS", f"{BASE}/api/v1/me", headers={"Origin": "capacitor://localhost", "Access-Control-Request-Method": "GET"})
        check("K4 CORS preflight passes for an allow-listed app origin",
              status == 204 and headers.get("access-control-allow-origin") == "capacitor://localhost", f"{status} {headers}")
        status, _, headers = http("OPTIONS", f"{BASE}/api/v1/me", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
        check("K5 CORS preflight fails for any other origin", status == 403 and "access-control-allow-origin" not in headers, f"{status}")
        status, _, headers = http("GET", f"{BASE}/api/v1/me", headers={"Authorization": f"Bearer {token}", "Origin": "https://evil.example"})
        check("K6 a request from another website is refused even with a valid token", status == 403 and "access-control-allow-origin" not in headers, f"{status}")

        # ================= L. PWA ==========================================================================
        status, manifest, _ = http("GET", f"{BASE}/manifest.webmanifest")
        check("L1 the web app manifest is served", status == 200 and manifest["display"] == "standalone" and len(manifest["icons"]) == 3, str(manifest)[:200])
        vera.goto(f"{BASE}/trainer", wait_until="load")
        registered = vera.evaluate("""async () => {
            const ready = navigator.serviceWorker.ready.then((r) => r.active?.scriptURL ?? null);
            const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 15000));
            return Promise.race([ready, timeout]);
        }""")
        check("L2 the service worker is registered", bool(registered) and registered.endswith("/sw.js"), str(registered))
        vera.reload(wait_until="load")  # the worker now controls the page
        vera.wait_for_timeout(1000)
        vera_ctx.set_offline(True)
        try:
            vera.goto(f"{BASE}/trainer/exercises", wait_until="load", timeout=20_000)
        except Exception:
            pass
        check("L3 with no connection the app shows its offline page", seen(vera.get_by_text("You are offline")))
        shot(vera, "27-offline", full=False)
        cached = vera.evaluate("""async () => {
            const names = await caches.keys();
            const urls = [];
            for (const name of names) for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
            return urls;
        }""")
        check("L4 the offline cache holds no page or API data, only static files",
              bool(cached) and all(path == "/offline.html" or path.startswith("/_next/static/") or path.startswith("/icons/") for path in cached), str(cached)[:300])
        vera_ctx.set_offline(False)

        # ================= M. reminder email ==================================================================
        with psycopg.connect(ENV["DATABASE_URI"], autocommit=True) as conn:
            conn.execute("update public.measurements set measured_at = measured_at - interval '16 days' where trainee_id = %s", (tia_id,))
        status, body, _ = http("GET", f"{BASE}/api/cron/measurement-reminders", headers={"Authorization": "Bearer local-test-cron-secret"})
        check("M1 the cron job reports the reminder and the email", status == 200 and body["data"]["reminders"] >= 1 and body["data"]["emailed"] >= 1, str(body))
        due = [m for m in outbox()["emails"] if m["subject"] == "Measurements due: Tia Trainee"]
        check("M2 the trainer is emailed the 14-day reminder", bool(due) and due[0]["to"] == vera_email and "16 days" in due[0]["text"], str(due)[:300])
        check("M3 emails escape HTML in names", all("<script" not in (m["html"] or "") for m in outbox()["emails"]))

        # ================= N. rate limits ========================================================================
        codes = [http("GET", f"{BASE}/api/v1/trainers?q=a")[0] for _ in range(75)]
        check("N1 the public directory is rate limited (429 after the limit)", codes[0] == 200 and 429 in codes, str(sorted(set(codes))))
        vera.goto(f"{BASE}/trainer/account", wait_until="load")  # any page on our origin, for same-origin fetch
        ai_codes = [api(vera, "POST", "/api/ai/generate-plan", {"traineeId": tia_id, "daysPerWeek": 3})["status"] for _ in range(7)]
        check("N2 the AI endpoint is rate limited per trainer", 429 in ai_codes, str(ai_codes))

        attempts = 0
        limited = False
        brute_ctx = browser.new_context(**phone)
        brute = brute_ctx.new_page()
        while attempts < 14 and not limited:
            attempts += 1
            log_in(brute, vera_email, f"wrong-password-{attempts}")
            limited = seen(brute.get_by_text("Too many requests").first, timeout=6_000)
        check("N3 repeated failed log-ins are cut off (brute-force guard)", limited, f"attempts={attempts}")

        check("no JavaScript or CSP errors in the browser console", not console_errors, " | ".join(console_errors[:5]))
        browser.close()

    failed = [name for ok, name in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    for name in failed:
        print("  FAILED:", name)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
