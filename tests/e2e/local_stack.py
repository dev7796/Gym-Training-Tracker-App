#!/usr/bin/env python3
"""A throw-away local stand-in for Supabase, for end-to-end tests WITHOUT Docker.

    uv run --python 3.12 --with pgserver --with "psycopg[binary]" python tests/e2e/local_stack.py

What it starts (everything on 127.0.0.1 only):
  * a real PostgreSQL server (from the `pgserver` pip package) loaded with
    supabase/schema.sql and supabase/seed.sql, exactly as shipped
  * the real PostgREST binary (the same REST layer Supabase runs), so every
    query and every Row-Level Security policy is exercised for real
  * small FAKES for the hosted services, each speaking just enough of the
    real API for the app to talk to it:
      - Supabase Auth: sign-up, email verification link, log-in, token
        refresh, password reset, log-out
      - Supabase Realtime: pushes new notification rows over a websocket
      - Gemini: answers with a plan built from the JSON schema it receives
      - Resend: records each email instead of sending it
    Test controls: POST /__test/config, GET /__test/outbox, POST /__test/reset

TEST ONLY. The fakes use a fixed signing secret and hand out verification
links to whoever asks. Never deploy this and never point a real app at it.

When it prints READY, the env values the app needs are in <work dir>/env.json.
"""
import base64
import hashlib
import hmac
import http.client
import json
import os
import select
import shutil
import signal
import subprocess
import sys
import time
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pgserver
import psycopg

ROOT = Path(__file__).resolve().parents[2]
WORK = Path(os.environ.get("FITCOACH_STACK_DIR") or (ROOT / ".local-stack"))
PORT = int(os.environ.get("FITCOACH_STACK_PORT", "54399"))
POSTGREST_PORT = PORT + 1
POSTGREST_VERSION = "v16.8"
JWT_SECRET = "fitcoach-local-test-secret-never-use-in-production"

SUPABASE_STUB = """
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  encrypted_password text not null,
  raw_user_meta_data jsonb,
  email_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
-- Same definition Supabase uses: PostgREST puts the JWT claims in a setting.
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create publication supabase_realtime;
"""


# ---- JWT (HS256) ----------------------------------------------------------
def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def sign_jwt(payload: dict) -> str:
    head = b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64url(json.dumps(payload).encode())
    signature = hmac.new(JWT_SECRET.encode(), f"{head}.{body}".encode(), hashlib.sha256).digest()
    return f"{head}.{body}.{b64url(signature)}"


def verify_jwt(token: str) -> dict | None:
    try:
        head, body, signature = token.split(".")
        expected = b64url(hmac.new(JWT_SECRET.encode(), f"{head}.{body}".encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(expected, signature):
            return None
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        return payload if payload.get("exp", 0) > time.time() else None
    except Exception:
        return None


FAR_FUTURE = int(time.time()) + 10 * 365 * 86400
ANON_KEY = sign_jwt({"role": "anon", "iss": "fitcoach-local", "exp": FAR_FUTURE})
SERVICE_KEY = sign_jwt({"role": "service_role", "iss": "fitcoach-local", "exp": FAR_FUTURE})


# ---- fake auth ------------------------------------------------------------
def hash_password(password: str) -> str:
    return hashlib.sha256(("local-test:" + password).encode()).hexdigest()


REFRESH_TOKENS: dict[str, str] = {}  # refresh token -> user id

# ---- test controls (POST /__test/config, GET /__test/outbox) -----------------
CONFIG = {
    "confirm_email": False,  # True: sign-up sends a "verify your email" link instead of signing in
    "gemini_mode": "ok",     # ok | quota | garbage | unknown_exercise
}
EMAIL_TOKENS: dict[str, tuple[str, str]] = {}  # token_hash -> (user id, type)
AUTH_EMAILS: list[dict] = []     # what Supabase Auth would have emailed (verify / reset links)
SENT_EMAILS: list[dict] = []     # what the app sent through the fake Resend API
GEMINI_REQUESTS: list[dict] = []  # what the app sent to the fake Gemini API
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def find_enum(node) -> list[str]:
    """Finds the list of allowed exercise names inside the JSON schema the app sent."""
    if isinstance(node, dict):
        if isinstance(node.get("enum"), list):
            return node["enum"]
        for value in node.values():
            found = find_enum(value)
            if found:
                return found
    elif isinstance(node, list):
        for value in node:
            found = find_enum(value)
            if found:
                return found
    return []


def find_key(node, key: str):
    if isinstance(node, dict):
        if key in node:
            return node[key]
        for value in node.values():
            found = find_key(value, key)
            if found is not None:
                return found
    elif isinstance(node, list):
        for value in node:
            found = find_key(value, key)
            if found is not None:
                return found
    return None


def user_json(row) -> dict:
    user_id, email, meta, created = row
    stamp = created.isoformat()
    return {
        "id": str(user_id), "aud": "authenticated", "role": "authenticated", "email": email,
        "email_confirmed_at": stamp, "confirmed_at": stamp, "created_at": stamp, "updated_at": stamp,
        "app_metadata": {"provider": "email", "providers": ["email"]},
        "user_metadata": meta or {},
        "identities": [{"id": str(user_id), "user_id": str(user_id), "provider": "email",
                        "identity_data": {"email": email}, "created_at": stamp, "updated_at": stamp}],
    }


def session_json(user: dict) -> dict:
    now = int(time.time())
    refresh = uuid.uuid4().hex
    REFRESH_TOKENS[refresh] = user["id"]
    access = sign_jwt({"sub": user["id"], "role": "authenticated", "aud": "authenticated",
                       "email": user["email"], "iat": now, "exp": now + 3600, "session_id": uuid.uuid4().hex})
    return {"access_token": access, "token_type": "bearer", "expires_in": 3600, "expires_at": now + 3600,
            "refresh_token": refresh, "user": user}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    db_uri = ""

    def log_message(self, *_):  # keep the console quiet
        pass

    # -- helpers --
    def send_json(self, status: int, body) -> None:
        data = b"" if body is None else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def read_body(self) -> bytes:
        return self.rfile.read(int(self.headers.get("Content-Length") or 0))

    def bearer(self) -> dict | None:
        header = self.headers.get("Authorization", "")
        return verify_jwt(header[7:]) if header.lower().startswith("bearer ") else None

    def query(self, sql: str, params=()):
        with psycopg.connect(self.db_uri, autocommit=True) as conn:
            return conn.execute(sql, params).fetchone()

    def find_user(self, where: str, value):
        return self.query(f"select id, email, raw_user_meta_data, created_at from auth.users where {where}", (value,))

    # -- routing --
    def handle_any(self) -> None:
        url = urlparse(self.path)
        if url.path.startswith("/rest/v1"):
            return self.proxy_rest(url)
        if url.path.startswith("/auth/v1"):
            return self.auth(url)
        if url.path == "/realtime/v1/websocket":
            return self.realtime()
        if url.path.startswith("/__test"):
            return self.test_controls(url)
        if url.path == "/resend/emails" and self.command == "POST":
            return self.fake_resend()
        if url.path.startswith("/gemini/") and url.path.endswith(":generateContent"):
            return self.fake_gemini()
        self.read_body()
        self.send_json(404, {"message": "not emulated by the local test stack"})

    # -- test controls ----------------------------------------------------------
    def test_controls(self, url) -> None:
        raw = self.read_body()
        if url.path == "/__test/config" and self.command == "POST":
            CONFIG.update(json.loads(raw or b"{}"))
            return self.send_json(200, CONFIG)
        if url.path == "/__test/outbox":
            return self.send_json(200, {"auth_emails": AUTH_EMAILS, "emails": SENT_EMAILS,
                                        "gemini_requests": GEMINI_REQUESTS})
        if url.path == "/__test/reset" and self.command == "POST":
            AUTH_EMAILS.clear(), SENT_EMAILS.clear(), GEMINI_REQUESTS.clear()
            CONFIG.update({"confirm_email": False, "gemini_mode": "ok"})
            return self.send_json(200, CONFIG)
        self.send_json(404, {"message": "unknown test control"})

    # -- fake Resend: records the email instead of sending it --------------------
    def fake_resend(self) -> None:
        body = json.loads(self.read_body() or b"{}")
        if not self.headers.get("Authorization", "").startswith("Bearer "):
            return self.send_json(401, {"name": "missing_api_key", "message": "Missing API key"})
        SENT_EMAILS.append({key: body.get(key) for key in ("from", "to", "subject", "text", "html")})
        self.send_json(200, {"id": str(uuid.uuid4())})

    # -- fake Gemini: answers with a plan built from the schema it was given ------
    def fake_gemini(self) -> None:
        body = json.loads(self.read_body() or b"{}")
        names = find_enum(body)
        days_schema = find_key(body, "days") or {}
        GEMINI_REQUESTS.append({
            "has_api_key": bool(self.headers.get("x-goog-api-key")),
            "path": self.path,
            "allowed_names": len(names),
            "days": days_schema.get("minItems"),
            "has_system_instruction": find_key(body, "systemInstruction") is not None,
            "response_mime_type": find_key(body, "responseMimeType"),
            "prompt": json.dumps(find_key(body, "contents"))[:4000],
        })
        mode = CONFIG["gemini_mode"]
        if mode == "quota":
            return self.send_json(429, {"error": {"code": 429, "message": "Quota exceeded", "status": "RESOURCE_EXHAUSTED"}})
        if mode == "garbage":
            text = "Sure! Here is a great plan for your client."
        else:
            count = int(days_schema.get("minItems") or 3)
            plan = {"title": "Local test plan", "summary": "Built by the fake model from the allowed exercise list.", "days": []}
            for index in range(count):
                picks = names[index * 3:index * 3 + 3] or names[:3]
                exercises = [{"exercise_name": name, "sets": 3, "reps": "8-12", "rest_seconds": 75,
                              "notes": "Controlled tempo."} for name in picks]
                if mode == "unknown_exercise" and index == 0:
                    exercises.append({"exercise_name": "Invented Curl", "sets": 3, "reps": "10", "rest_seconds": 60, "notes": ""})
                plan["days"].append({"day_number": index + 1, "title": f"Day {index + 1}", "focus": "Full body",
                                     "exercises": exercises})
            text = json.dumps(plan)
        self.send_json(200, {
            "candidates": [{"content": {"role": "model", "parts": [{"text": text}]}, "finishReason": "STOP", "index": 0}],
            "usageMetadata": {"promptTokenCount": 1, "candidatesTokenCount": 1, "totalTokenCount": 2},
            "modelVersion": "fake-local",
        })

    # -- fake Realtime: Phoenix channels over a websocket -------------------------
    # Delivers INSERTs on public.notifications to the signed-in user only, which
    # is what Supabase Realtime does once it has applied the table's RLS policy.
    def ws_send(self, text: str) -> None:
        data = text.encode()
        head = bytes([0x81])
        if len(data) < 126:
            head += bytes([len(data)])
        elif len(data) < 65536:
            head += bytes([126]) + len(data).to_bytes(2, "big")
        else:
            head += bytes([127]) + len(data).to_bytes(8, "big")
        self.connection.sendall(head + data)

    def ws_read_exact(self, size: int) -> bytes:
        chunks = b""
        while len(chunks) < size:
            chunk = self.connection.recv(size - len(chunks))
            if not chunk:
                raise ConnectionError("socket closed")
            chunks += chunk
        return chunks

    def ws_read_frame(self):
        first, second = self.ws_read_exact(2)
        opcode, length = first & 0x0F, second & 0x7F
        if length == 126:
            length = int.from_bytes(self.ws_read_exact(2), "big")
        elif length == 127:
            length = int.from_bytes(self.ws_read_exact(8), "big")
        mask = self.ws_read_exact(4) if second & 0x80 else b""
        payload = self.ws_read_exact(length)
        if mask:
            payload = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
        return opcode, payload

    def realtime(self) -> None:
        key = self.headers.get("Sec-WebSocket-Key")
        if not key:
            return self.send_json(400, {"message": "websocket upgrade required"})
        accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
        self.connection.sendall(
            ("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
             f"Sec-WebSocket-Accept: {accept}\r\n\r\n").encode()
        )
        self.close_connection = True
        subscriptions: dict[str, dict] = {}  # topic -> {user_id, join_ref, array, since}

        def reply(message_is_array, join_ref, ref, topic, event, payload):
            if message_is_array:
                self.ws_send(json.dumps([join_ref, ref, topic, event, payload]))
            else:
                self.ws_send(json.dumps({"topic": topic, "event": event, "payload": payload, "ref": ref, "join_ref": join_ref}))

        try:
            while True:
                readable, _, _ = select.select([self.connection], [], [], 0.4)
                if readable:
                    opcode, payload = self.ws_read_frame()
                    if opcode == 0x8:
                        break
                    if opcode == 0x9:
                        self.connection.sendall(bytes([0x8A, len(payload)]) + payload)
                        continue
                    if opcode != 0x1:
                        continue
                    message = json.loads(payload)
                    is_array = isinstance(message, list)
                    if is_array:
                        join_ref, ref, topic, event, body = message
                    else:
                        join_ref, ref, topic, event, body = (message.get("join_ref"), message.get("ref"),
                                                             message["topic"], message["event"], message.get("payload") or {})
                    if event == "heartbeat":
                        reply(is_array, None, ref, "phoenix", "phx_reply", {"status": "ok", "response": {}})
                    elif event == "phx_join":
                        claims = verify_jwt(str(body.get("access_token") or "")) or {}
                        changes = (body.get("config") or {}).get("postgres_changes") or []
                        bound = [dict(change, id=1000 + index) for index, change in enumerate(changes)]
                        since = self.query("select now()")[0]
                        subscriptions[topic] = {"user_id": claims.get("sub"), "join_ref": join_ref,
                                                "array": is_array, "since": since, "bound": bound}
                        reply(is_array, join_ref, ref, topic, "phx_reply",
                              {"status": "ok", "response": {"postgres_changes": bound}})
                        reply(is_array, join_ref, None, topic, "system",
                              {"status": "ok", "message": "Subscribed to PostgreSQL", "channel": topic.split(":", 1)[-1],
                               "extension": "postgres_changes"})
                    elif event == "phx_leave":
                        subscriptions.pop(topic, None)
                        reply(is_array, join_ref, ref, topic, "phx_reply", {"status": "ok", "response": {}})
                    elif event == "access_token":
                        claims = verify_jwt(str(body.get("access_token") or "")) or {}
                        if topic in subscriptions and claims.get("sub"):
                            subscriptions[topic]["user_id"] = claims["sub"]

                # Push new notification rows. Only the subscriber's own rows (the RLS rule).
                for topic, sub in subscriptions.items():
                    if not sub["user_id"] or not sub["bound"]:
                        continue
                    with psycopg.connect(self.db_uri, autocommit=True) as conn:
                        rows = conn.execute(
                            "select row_to_json(n), n.created_at from public.notifications n "
                            "where n.user_id = %s and n.created_at > %s order by n.created_at",
                            (sub["user_id"], sub["since"]),
                        ).fetchall()
                    for record, created in rows:
                        sub["since"] = created
                        columns = [{"name": name, "type": "jsonb" if name == "data" else "text"} for name in record]
                        reply(sub["array"], sub["join_ref"], None, topic, "postgres_changes", {
                            "ids": [item["id"] for item in sub["bound"]],
                            "data": {"schema": "public", "table": "notifications", "type": "INSERT",
                                     "commit_timestamp": created.isoformat(), "columns": columns,
                                     "record": record, "errors": None},
                        })
        except (ConnectionError, OSError, ValueError):
            pass

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_HEAD = handle_any

    def proxy_rest(self, url) -> None:
        body = self.read_body()
        path = url.path[len("/rest/v1"):] or "/"
        if url.query:
            path += "?" + url.query
        headers = {k: v for k, v in self.headers.items() if k.lower() not in ("host", "content-length", "connection")}
        upstream = http.client.HTTPConnection("127.0.0.1", POSTGREST_PORT, timeout=30)
        upstream.request(self.command, path, body=body or None, headers=headers)
        response = upstream.getresponse()
        data = response.read()
        self.send_response(response.status)
        for key, value in response.getheaders():
            if key.lower() not in ("transfer-encoding", "connection", "content-length"):
                self.send_header(key, value)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)
        upstream.close()

    def auth(self, url) -> None:
        route = url.path[len("/auth/v1"):]
        raw = self.read_body()
        body = json.loads(raw) if raw else {}

        if route == "/signup" and self.command == "POST":
            email = str(body.get("email", "")).lower()
            existing = self.find_user("email = %s", email)
            if existing:  # like Supabase: a decoy user with no identities, no session
                decoy = user_json(existing) | {"id": str(uuid.uuid4()), "identities": []}
                return self.send_json(200, decoy)
            confirm = bool(CONFIG["confirm_email"])
            try:
                row = self.query(
                    "insert into auth.users (email, encrypted_password, raw_user_meta_data, email_confirmed_at) "
                    "values (%s, %s, %s, case when %s then null else now() end) "
                    "returning id, email, raw_user_meta_data, created_at",
                    (email, hash_password(str(body.get("password", ""))), json.dumps(body.get("data") or {}), confirm),
                )
            except Exception as error:  # e.g. the profile trigger failed
                print("[auth] signup failed:", error, flush=True)
                return self.send_json(500, {"code": 500, "error_code": "unexpected_failure",
                                            "msg": "Database error saving new user"})
            if confirm:  # like Supabase with "Confirm email" on: no session until the link is opened
                token = uuid.uuid4().hex
                EMAIL_TOKENS[token] = (str(row[0]), "email")
                AUTH_EMAILS.append({"type": "signup", "to": email, "token_hash": token,
                                    "redirect_to": parse_qs(url.query).get("redirect_to", [""])[0]})
                pending = user_json(row) | {"email_confirmed_at": None, "confirmed_at": None,
                                            "confirmation_sent_at": row[3].isoformat()}
                return self.send_json(200, pending)
            return self.send_json(200, session_json(user_json(row)))

        if route == "/verify" and self.command == "POST":
            user_id, kind = EMAIL_TOKENS.pop(str(body.get("token_hash", "")), (None, None))  # one use only
            if not user_id or body.get("type") not in (kind, "signup" if kind == "email" else kind):
                return self.send_json(403, {"code": 403, "error_code": "otp_expired",
                                            "msg": "Email link is invalid or has expired"})
            self.query("update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) "
                       "where id = %s returning id", (user_id,))
            return self.send_json(200, session_json(user_json(self.find_user("id = %s", user_id))))

        if route == "/recover" and self.command == "POST":
            row = self.find_user("email = %s", str(body.get("email", "")).lower())
            if row:
                token = uuid.uuid4().hex
                EMAIL_TOKENS[token] = (str(row[0]), "recovery")
                AUTH_EMAILS.append({"type": "recovery", "to": row[1], "token_hash": token,
                                    "redirect_to": parse_qs(url.query).get("redirect_to", [""])[0]})
            return self.send_json(200, {})  # same answer whether or not the email exists

        if route == "/token" and self.command == "POST":
            grant = parse_qs(url.query).get("grant_type", [""])[0]
            if grant == "password":
                row = self.query(
                    "select id, email, raw_user_meta_data, created_at from auth.users "
                    "where email = %s and encrypted_password = %s",
                    (str(body.get("email", "")).lower(), hash_password(str(body.get("password", "")))),
                )
                if not row:
                    return self.send_json(400, {"code": 400, "error_code": "invalid_credentials",
                                                "msg": "Invalid login credentials"})
                confirmed = self.query("select email_confirmed_at is not null from auth.users where id = %s", (row[0],))[0]
                if not confirmed:
                    return self.send_json(400, {"code": 400, "error_code": "email_not_confirmed",
                                                "msg": "Email not confirmed"})
                return self.send_json(200, session_json(user_json(row)))
            if grant == "refresh_token":
                user_id = REFRESH_TOKENS.pop(str(body.get("refresh_token", "")), None)
                row = self.find_user("id = %s", user_id) if user_id else None
                if not row:
                    return self.send_json(400, {"code": 400, "error_code": "refresh_token_not_found",
                                                "msg": "Invalid Refresh Token"})
                return self.send_json(200, session_json(user_json(row)))

        if route == "/user":
            claims = self.bearer()
            row = self.find_user("id = %s", claims["sub"]) if claims and claims.get("sub") else None
            if not row:
                return self.send_json(401, {"code": 401, "error_code": "bad_jwt", "msg": "invalid JWT"})
            if self.command == "PUT" and body.get("password"):
                self.query("update auth.users set encrypted_password = %s where id = %s returning id",
                           (hash_password(str(body["password"])), claims["sub"]))
            return self.send_json(200, user_json(row))

        if route == "/logout":
            return self.send_json(204, None)

        if route.startswith("/admin/users/") and self.command == "GET":
            claims = self.bearer()
            if not claims or claims.get("role") != "service_role":
                return self.send_json(401, {"code": 401, "msg": "service role required"})
            row = self.find_user("id = %s", route.rsplit("/", 1)[1])
            return self.send_json(200, user_json(row)) if row else self.send_json(404, {"code": 404, "msg": "User not found"})

        self.send_json(404, {"message": f"auth route not emulated: {self.command} {route}"})


def ensure_postgrest() -> Path:
    binary = WORK / "bin" / "postgrest"
    if binary.exists():
        return binary
    machine = "aarch64" if os.uname().machine in ("arm64", "aarch64") else "x86-64"
    system = "macos" if sys.platform == "darwin" else "linux-static"
    name = f"postgrest-{POSTGREST_VERSION}-{system}-{machine}.tar.xz"
    url = f"https://github.com/PostgREST/postgrest/releases/download/{POSTGREST_VERSION}/{name}"
    print("downloading", url, flush=True)
    binary.parent.mkdir(parents=True, exist_ok=True)
    archive = binary.parent / name
    urllib.request.urlretrieve(url, archive)
    subprocess.run(["tar", "-xJf", str(archive), "-C", str(binary.parent)], check=True)
    archive.unlink()
    binary.chmod(0o755)
    return binary


def main() -> None:
    # Make `kill <pid>` shut down cleanly (stops PostgREST and Postgres too).
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    WORK.mkdir(parents=True, exist_ok=True)
    data_dir = WORK / "pgdata"
    if data_dir.exists():
        shutil.rmtree(data_dir)  # always start from an empty database

    server = pgserver.get_server(data_dir, cleanup_mode="stop")
    uri = server.get_uri()
    with psycopg.connect(uri, autocommit=True) as conn:
        conn.execute(SUPABASE_STUB)
        conn.execute((ROOT / "supabase" / "schema.sql").read_text())
        conn.execute((ROOT / "supabase" / "seed.sql").read_text())
        if os.environ.get("FITCOACH_STACK_IMAGES") == "1":
            conn.execute((ROOT / "supabase" / "seed_exercise_images.sql").read_text())
        count = conn.execute("select count(*) from public.exercises").fetchone()[0]
    print(f"database ready: {count} exercises", flush=True)

    # The PostgREST release binary needs libpq. pgserver ships one, so point at it
    # (saves installing Postgres client libraries on the machine).
    pg_lib = str(Path(pgserver.__file__).parent / "pginstall" / "lib")
    postgrest = subprocess.Popen(
        [str(ensure_postgrest())],
        env={**os.environ, "DYLD_LIBRARY_PATH": pg_lib, "LD_LIBRARY_PATH": pg_lib, "PGRST_DB_URI": uri, "PGRST_DB_SCHEMAS": "public", "PGRST_DB_ANON_ROLE": "anon",
             "PGRST_JWT_SECRET": JWT_SECRET, "PGRST_SERVER_HOST": "127.0.0.1",
             "PGRST_SERVER_PORT": str(POSTGREST_PORT), "PGRST_DB_CHANNEL_ENABLED": "false"},
        stdout=open(WORK / "postgrest.log", "w"), stderr=subprocess.STDOUT,
    )
    for _ in range(60):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{POSTGREST_PORT}/", timeout=1)
            break
        except Exception:
            if postgrest.poll() is not None:
                sys.exit("PostgREST exited. See " + str(WORK / "postgrest.log"))
            time.sleep(0.5)
    else:
        sys.exit("PostgREST did not become ready")

    (WORK / "env.json").write_text(json.dumps({
        "NEXT_PUBLIC_SUPABASE_URL": f"http://127.0.0.1:{PORT}",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY": ANON_KEY,
        "SUPABASE_SERVICE_ROLE_KEY": SERVICE_KEY,
        "DATABASE_URI": uri,
    }, indent=2))

    Handler.db_uri = uri
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)  # loopback only
    print(f"READY http://127.0.0.1:{PORT}  (env: {WORK / 'env.json'})", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        postgrest.terminate()


if __name__ == "__main__":
    main()
