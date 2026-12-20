#!/usr/bin/env python3
"""End-to-end smoke test: drives the real app in a real browser.

Needs the local stack and the app running (see start_app.sh), then:

    uv run --python 3.12 --with playwright --with "psycopg[binary]" python tests/e2e/smoke.py

It walks the whole product once on a phone-sized screen:
  sign-up (trainer, trainee with invite code) -> approve -> baseline ->
  measurements + weight badge -> plan -> share -> live session + PR and
  streak badges -> trainee read-only portal -> who-can-see-what checks ->
  14-day reminder cron.
Screenshots land in <stack dir>/shots. Exit code 0 means every check passed.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg
from playwright.sync_api import Page, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
STACK = Path(os.environ.get("FITCOACH_STACK_DIR") or (ROOT / ".local-stack"))
BASE = f"http://127.0.0.1:{os.environ.get('FITCOACH_APP_PORT', '3111')}"
SHOTS = STACK / "shots"
ENV = json.loads((STACK / "env.json").read_text())
RUN = str(int(time.time()))[-6:]  # makes usernames unique per run
PASSWORD = "correct-horse-battery"

results: list[tuple[bool, str]] = []
console_errors: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> bool:
    results.append((bool(ok), name))
    print(("PASS  " if ok else "FAIL  ") + name + (f"   [{detail}]" if detail and not ok else ""), flush=True)
    return bool(ok)


def seen(locator, timeout: int = 12_000) -> bool:
    """True once the element is on screen. Waits, because pages stream in behind a loading skeleton."""
    try:
        locator.first.wait_for(state="visible", timeout=timeout)
        return True
    except Exception:
        return False


def watch(page: Page, who: str) -> None:
    def on_console(message):
        text = message.text
        # Expected noise: a test socket closing when a page is torn down, and
        # the browser logging every refused API call this test makes on purpose.
        expected = "realtime" in text.lower() or "websocket" in text.lower() or "Failed to load resource" in text
        if message.type == "error" and not expected:
            console_errors.append(f"{who}: {text[:200]}")

    page.on("console", on_console)
    page.on("pageerror", lambda error: console_errors.append(f"{who}: PAGEERROR {str(error)[:200]}"))


def shot(page: Page, name: str, full: bool = True) -> None:
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / f"{name}.png"), full_page=full)


def api(page: Page, method: str, path: str, body=None) -> dict:
    """Calls the app's REST API from inside the page (same cookies, same origin)."""
    return page.evaluate(
        """async ([method, path, body]) => {
            const response = await fetch(path, {
              method,
              headers: body ? { "Content-Type": "application/json" } : {},
              body: body ? JSON.stringify(body) : undefined,
            });
            let json = null;
            try { json = await response.json(); } catch {}
            return { status: response.status, data: json?.data ?? null, error: json?.error?.message ?? null };
        }""",
        [method, path, body],
    )


def wait_captcha(page: Page) -> None:
    page.wait_for_function(
        "() => document.querySelector('[name=\"cf-turnstile-response\"]')?.value", timeout=30_000
    )


def sign_up(page: Page, role: str, name: str, username: str, code: str | None = None, wait_for: str | None = None) -> None:
    page.goto(f"{BASE}/signup", wait_until="load")
    page.get_by_role("button", name="I'm a trainer" if role == "trainer" else "I'm a trainee").click()
    page.fill("#signup-name", name)
    page.fill("#signup-username", username)
    page.fill("#signup-email", f"{username}@example.test")
    page.fill("#signup-password", PASSWORD)
    if code:
        page.get_by_role("tab", name="I have a code").click()
        page.fill("#trainer-code", code)
        page.get_by_role("button", name="Check").click()
        page.get_by_text("will get your request").wait_for(timeout=15_000)
    wait_captcha(page)
    page.get_by_role("button", name="Create account").click()
    page.wait_for_url(wait_for or f"**/{role}", timeout=30_000)


def iso_days_ago(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()


def main() -> int:
    SHOTS.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        phone = {"viewport": {"width": 390, "height": 844}}

        # ---- 1. trainer signs up ------------------------------------------------
        trainer_ctx = browser.new_context(**phone, color_scheme="dark")
        trainer = trainer_ctx.new_page()
        watch(trainer, "trainer")
        sign_up(trainer, "trainer", "Alex Coach", f"alex_{RUN}")
        me = api(trainer, "GET", "/api/v1/me")
        invite = (me["data"] or {}).get("profile", {}).get("invite_code")
        check("trainer can sign up and lands on the roster", "/trainer" in trainer.url and bool(invite), str(me))
        check("empty roster shows the invite code", seen(trainer.get_by_text(invite or "?")))
        shot(trainer, "01-trainer-empty-roster")

        # ---- 2. trainee signs up with the invite code -----------------------------
        trainee_ctx = browser.new_context(**phone, color_scheme="light")
        trainee = trainee_ctx.new_page()
        watch(trainee, "trainee")
        sign_up(trainee, "trainee", "Ana Trainee", f"ana_{RUN}", code=invite)
        check("trainee signs up with an invite code and sees 'waiting'", seen(trainee.get_by_text("Waiting for")))
        shot(trainee, "02-trainee-pending")
        trainee_me = api(trainee, "GET", "/api/v1/me")["data"]
        trainee_id = trainee_me["profile"]["id"]
        link_id = trainee_me["trainer"]["link"]["id"]

        blocked = api(trainee, "PATCH", f"/api/v1/roster/{link_id}", {"decision": "active"})
        check("a trainee cannot approve their own request", blocked["status"] == 403, str(blocked))

        # ---- 3. trainer is notified and approves ----------------------------------
        trainer.goto(f"{BASE}/trainer/notifications", wait_until="load")
        wording = "New trainee Ana Trainee has signed up and requested to join your roster."
        check("trainer gets the sign-up notification", seen(trainer.get_by_text(wording)))
        shot(trainer, "03-trainer-notification-center")

        early = api(trainer, "GET", f"/api/v1/trainees/{trainee_id}/measurements")
        check("trainer cannot read a trainee who is still pending", early["status"] == 403, str(early))

        trainer.goto(f"{BASE}/trainer", wait_until="load")
        check("roster shows the pending request", seen(trainer.get_by_text("Pending requests")))
        trainer.get_by_role("button", name="Approve / Onboard").first.click()
        trainer.get_by_role("link", name="Ana Trainee").first.wait_for(timeout=15_000)
        check("approve moves the trainee to the active roster", True)
        shot(trainer, "04-trainer-roster")

        # ---- 4. baseline + measurements -------------------------------------------
        profile_url = f"{BASE}/trainer/trainees/{trainee_id}"
        trainer.goto(profile_url, wait_until="load")
        trainer.fill("#baseline-height", "170")
        trainer.fill("#baseline-goals", "Lose fat and get stronger")
        trainer.get_by_role("button", name="Save baseline").click()
        trainer.wait_for_timeout(1500)
        details = api(trainer, "GET", f"/api/v1/trainees/{trainee_id}")["data"]["details"]
        check("baseline details are saved", bool(details) and float(details["height_cm"]) == 170.0, str(details))
        shot(trainer, "05-trainee-profile-overview")

        first = api(trainer, "POST", f"/api/v1/trainees/{trainee_id}/measurements",
                    {"unitSystem": "metric", "weight": 80, "bodyFatPct": 25, "waist": 92, "measuredAt": iso_days_ago(28)})
        check("first measurement is recorded with no badge", first["status"] == 200 and first["data"]["newBadges"] == [], str(first))

        trainer.goto(profile_url, wait_until="load")
        trainer.get_by_role("tab", name="Measurements").click()
        trainer.fill("#m-weight", "77.5")
        trainer.get_by_role("button", name="Save measurement").click()
        celebrated = True
        try:
            trainer.get_by_role("dialog").get_by_text("2 kg down").wait_for(timeout=15_000)
        except Exception:
            celebrated = False
        check("a 2.5 kg drop unlocks the weight badge with a celebration", celebrated)
        shot(trainer, "06-badge-celebration", full=False)
        trainer.keyboard.press("Escape")
        trainer.wait_for_timeout(500)
        shot(trainer, "07-measurements-charts")

        # ---- 5. plan: build, then Share to Trainee ---------------------------------
        trainer.get_by_role("button", name="New plan").first.click()
        trainer.fill("#plan-title", "Strength block")
        trainer.get_by_role("button", name="Create & open").click()
        trainer.wait_for_url("**/plans/*", timeout=20_000)
        plan_id = trainer.url.rstrip("/").split("/")[-1]
        check("new plan opens in the builder", len(plan_id) == 36)

        hidden = api(trainee, "GET", f"/api/v1/plans/{plan_id}")
        check("a draft plan is invisible to the trainee", hidden["status"] == 404, str(hidden))
        empty_share = api(trainer, "POST", f"/api/v1/plans/{plan_id}/publish")
        check("an empty plan cannot be shared", empty_share["status"] == 400, str(empty_share))

        day = api(trainer, "POST", f"/api/v1/plans/{plan_id}/days", {"dayNumber": 1, "title": "Day 1 / Monday", "weekday": 1, "focus": "Push"})
        library = api(trainer, "GET", "/api/v1/exercises?category=chest")["data"]
        bench = next(item for item in library if item["name"] == "Barbell Bench Press")
        check("exercise library is seeded", len(library) >= 15)
        added = api(trainer, "POST", f"/api/v1/days/{day['data']['id']}/exercises",
                    {"exerciseId": bench["id"], "targetSets": 4, "targetReps": "8-10", "restSeconds": 90})
        check("trainer adds a day and an exercise", day["status"] == 200 and added["status"] == 200, f"{day} {added}")

        trainer.reload(wait_until="load")
        trainer.get_by_role("button", name="Add exercises").first.click()
        trainer.get_by_text("Pick a muscle group").first.wait_for(timeout=10_000)
        shot(trainer, "08-muscle-category-picker", full=False)
        trainer.keyboard.press("Escape")
        trainer.wait_for_timeout(400)
        shot(trainer, "09-plan-builder")

        trainer.get_by_role("button", name="Share to Trainee").first.click()
        trainer.get_by_role("alertdialog").get_by_role("button").last.click()
        shared = True
        try:
            trainer.get_by_text("They can see this plan and were notified.").wait_for(timeout=15_000)
        except Exception:
            shared = False
        check("'Share to Trainee' publishes the plan", shared)

        # ---- 6. live session, PR and streak ---------------------------------------
        day_id = day["data"]["id"]
        session = api(trainer, "POST", f"/api/v1/trainees/{trainee_id}/sessions", {"dayId": day_id})["data"]
        trainer.goto(f"{BASE}/trainer/sessions/{session['id']}", wait_until="load")
        check("live tracker shows 'no history yet' on the first session", seen(trainer.get_by_text("no history yet")))
        trainer.fill(f"#weight-{bench['id']}", "60")
        trainer.fill(f"#reps-{bench['id']}", "8")
        trainer.get_by_role("button", name="Log set").first.click()
        trainer.wait_for_timeout(1500)
        view = api(trainer, "GET", f"/api/v1/sessions/{session['id']}")["data"]
        check("a set logged in the UI is saved (60 kg x 8)",
              len(view["logs"]) == 1 and float(view["logs"][0]["weight_kg"]) == 60 and view["logs"][0]["reps"] == 8, str(view["logs"]))
        shot(trainer, "10-live-session")
        trainer.get_by_role("button", name="Finish session").first.click()
        trainer.get_by_role("alertdialog").get_by_role("button", name="Finish", exact=True).click()
        trainer.wait_for_url(f"**/trainer/trainees/{trainee_id}", timeout=20_000)
        check("finishing a session returns to the trainee profile", True)

        second = api(trainer, "POST", f"/api/v1/trainees/{trainee_id}/sessions", {"dayId": day_id})["data"]
        trainer.goto(f"{BASE}/trainer/sessions/{second['id']}", wait_until="load")
        check("next session shows the previous lift for progressive overload",
              seen(trainer.get_by_text("Last:")) and seen(trainer.get_by_text("60 kg")))
        shot(trainer, "11-live-session-with-history")
        pr = api(trainer, "POST", f"/api/v1/sessions/{second['id']}",
                 {"exerciseId": bench["id"], "setNumber": 1, "weight": 143.3, "unit": "lb", "reps": 6})
        titles = [badge["title"] for badge in (pr["data"] or {}).get("newBadges", [])]
        check("a heavier lift (143.3 lb = 65 kg) awards a PR badge", titles == ["New PR: Barbell Bench Press"], str(pr))
        api(trainer, "PATCH", f"/api/v1/sessions/{second['id']}", {})
        third = api(trainer, "POST", f"/api/v1/trainees/{trainee_id}/sessions", {})["data"]
        api(trainer, "POST", f"/api/v1/sessions/{third['id']}", {"exerciseId": bench["id"], "setNumber": 1, "weight": 62.5, "unit": "kg", "reps": 8})
        done = api(trainer, "PATCH", f"/api/v1/sessions/{third['id']}", {"notes": "Solid"})
        streak = [badge["title"] for badge in (done["data"] or {}).get("newBadges", [])]
        check("three sessions in a row award the streak badge", streak == ["3-session streak"], str(done))
        late = api(trainer, "POST", f"/api/v1/sessions/{third['id']}", {"exerciseId": bench["id"], "setNumber": 2, "weight": 50, "unit": "kg", "reps": 5})
        check("a completed session cannot be logged into", late["status"] == 409, str(late))

        trainer.goto(profile_url, wait_until="load")
        trainer.get_by_role("tab", name="Sessions").click()
        shot(trainer, "12-trainee-profile-sessions")
        trainer.get_by_role("tab", name="Badges").click()
        check("trainer sees the trainee's badges", seen(trainer.get_by_text("New PR: Barbell Bench Press")))

        # ---- 7. AI screen and exercise library --------------------------------------
        saved = api(trainer, "POST", f"/api/v1/trainees/{trainee_id}/plans", {
            "title": "AI draft", "source": "ai",
            "days": [{"dayNumber": 1, "title": "Day 1", "exercises": [
                {"exerciseId": bench["id"], "targetSets": 3, "targetReps": "10", "restSeconds": 60}]}]})
        check("a reviewed AI plan is saved as a draft, never shared",
              saved["status"] == 200 and saved["data"]["status"] == "draft" and saved["data"]["source"] == "ai", str(saved))
        trainer.goto(f"{BASE}/trainer/trainees/{trainee_id}/plans/ai", wait_until="load")
        check("AI generator screen loads", seen(trainer.get_by_role("button", name="Generate AI Plan")))
        shot(trainer, "13-ai-generator")
        no_captcha = api(trainer, "POST", "/api/ai/generate-plan", {"traineeId": trainee_id, "daysPerWeek": 3})
        check("AI endpoint refuses a request without a CAPTCHA token", no_captcha["status"] == 400, str(no_captcha))

        trainer.goto(f"{BASE}/trainer/exercises", wait_until="load")
        check("exercise library page lists the seed", seen(trainer.get_by_text("Barbell Bench Press")))
        shot(trainer, "14-exercise-library", full=False)
        custom = api(trainer, "POST", "/api/v1/exercises", {"name": f"Sled Push {RUN}", "category": "legs", "formCues": ["Stay low"]})
        check("trainer adds a custom exercise", custom["status"] == 200 and custom["data"]["is_global"] is False, str(custom))
        bad_image = api(trainer, "POST", "/api/v1/exercises", {"name": "Bad", "category": "legs", "imageUrl": "javascript:alert(1)"})
        check("a non-https picture link is rejected", bad_image["status"] == 400, str(bad_image))

        # ---- 8. trainee portal: sees everything, changes nothing ---------------------
        trainee.goto(f"{BASE}/trainee", wait_until="load")
        check("trainee sees the shared plan with its exercise",
              seen(trainee.get_by_text("Strength block")) and seen(trainee.get_by_text("Barbell Bench Press")))
        check("the unshared AI draft is not shown to the trainee", trainee.get_by_text("AI draft").count() == 0)
        shot(trainee, "15-trainee-plan")
        trainee.goto(f"{BASE}/trainee/progress", wait_until="load")
        check("trainee sees their progress", seen(trainee.get_by_text("77.5 kg")))
        shot(trainee, "16-trainee-progress")
        trainee.goto(f"{BASE}/trainee/badges", wait_until="load")
        check("trainee sees earned badges", seen(trainee.get_by_text("3-session streak")))
        shot(trainee, "17-trainee-badges")
        trainee.goto(f"{BASE}/trainee/notifications", wait_until="load")
        check("trainee was notified about the shared plan", seen(trainee.get_by_text("New workout plan")))
        trainee.goto(f"{BASE}/trainer", wait_until="load")
        check("a trainee is redirected away from trainer pages", trainee.url.rstrip("/").endswith("/trainee"), trainee.url)

        for label, method, path, body in [
            ("add a measurement", "POST", f"/api/v1/trainees/{trainee_id}/measurements", {"unitSystem": "metric", "weight": 60}),
            ("create a plan", "POST", f"/api/v1/trainees/{trainee_id}/plans", {"title": "Mine"}),
            ("edit a plan", "PATCH", f"/api/v1/plans/{plan_id}", {"title": "Hacked"}),
            ("unshare a plan", "DELETE", f"/api/v1/plans/{plan_id}/publish", None),
            ("start a session", "POST", f"/api/v1/trainees/{trainee_id}/sessions", {}),
            ("log a set", "POST", f"/api/v1/sessions/{third['id']}", {"exerciseId": bench["id"], "setNumber": 9, "weight": 500, "unit": "kg", "reps": 1}),
            ("add an exercise", "POST", "/api/v1/exercises", {"name": "Cheat", "category": "core"}),
            ("use the AI generator", "POST", "/api/ai/generate-plan", {"traineeId": trainee_id, "daysPerWeek": 3}),
            ("read the trainer roster", "GET", "/api/v1/roster", None),
        ]:
            response = api(trainee, method, path, body)
            check(f"trainee is refused: {label}", response["status"] == 403, str(response))
        still = api(trainee, "GET", f"/api/v1/plans/{plan_id}")
        check("trainee can still read the shared plan", still["status"] == 200 and still["data"]["title"] == "Strength block", str(still))

        # ---- 9. another trainer sees nothing ------------------------------------------
        other_ctx = browser.new_context(**phone)
        other = other_ctx.new_page()
        watch(other, "other-trainer")
        sign_up(other, "trainer", "Blair Coach", f"blair_{RUN}")
        for label, method, path, body, expected in [
            ("read measurements", "GET", f"/api/v1/trainees/{trainee_id}/measurements", None, 403),
            ("read badges", "GET", f"/api/v1/trainees/{trainee_id}/badges", None, 403),
            ("open the plan", "GET", f"/api/v1/plans/{plan_id}", None, 404),
            ("edit the plan", "PATCH", f"/api/v1/plans/{plan_id}", {"title": "Stolen"}, 404),
            ("open the session", "GET", f"/api/v1/sessions/{third['id']}", None, 404),
            ("take over the trainee", "PATCH", f"/api/v1/roster/{link_id}", {"decision": "archived"}, 404),
            ("add a measurement", "POST", f"/api/v1/trainees/{trainee_id}/measurements", {"unitSystem": "metric", "weight": 60}, 403),
        ]:
            response = api(other, method, path, body)
            check(f"another trainer is refused: {label}", response["status"] == expected, str(response))
        other.goto(f"{BASE}/trainer/trainees/{trainee_id}", wait_until="load")
        check("another trainer gets 'not found' for the profile page", seen(other.get_by_text("Page not found")))

        # ---- 10. 14-day reminder cron ---------------------------------------------------
        def cron(secret: str | None):
            request = urllib.request.Request(f"{BASE}/api/cron/measurement-reminders")
            if secret:
                request.add_header("Authorization", f"Bearer {secret}")
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    return response.status, json.loads(response.read())
            except urllib.error.HTTPError as error:
                return error.code, None

        check("cron refuses a wrong secret", cron("wrong")[0] == 401)
        status, body = cron("local-test-cron-secret")
        check("cron finds nobody overdue right after a check-in", status == 200 and body["data"]["reminders"] == 0, str(body))
        with psycopg.connect(ENV["DATABASE_URI"], autocommit=True) as conn:  # age the data by 15 days
            conn.execute("update public.measurements set measured_at = measured_at - interval '15 days' where trainee_id = %s", (trainee_id,))
        status, body = cron("local-test-cron-secret")
        check("cron reminds once the last check-in is 14+ days old", status == 200 and body["data"]["reminders"] == 1, str(body))
        status, body = cron("local-test-cron-secret")
        check("cron does not remind twice", status == 200 and body["data"]["reminders"] == 0, str(body))
        trainer.goto(f"{BASE}/trainer", wait_until="load")
        check("roster shows the measurements-due banner", seen(trainer.get_by_text("15 days")))
        shot(trainer, "18-roster-due-banner")
        trainee.goto(f"{BASE}/trainee", wait_until="load")
        check("trainee sees the check-in notice", seen(trainee.get_by_text("check-in is due")))

        # ---- 11. log out ------------------------------------------------------------------
        trainer.get_by_role("button", name="Open account menu").click()
        trainer.get_by_role("menuitem", name="Log out").click()
        trainer.wait_for_url("**/login", timeout=20_000)
        after = api(trainer, "GET", "/api/v1/me")
        check("log out ends the session", after["status"] == 401, str(after))

        check("no JavaScript or CSP errors in the browser console", not console_errors, " | ".join(console_errors[:5]))
        browser.close()

    failed = [name for ok, name in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    for name in failed:
        print("  FAILED:", name)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
