#!/usr/bin/env python3
"""A throw-away local stand-in for Supabase, for end-to-end tests WITHOUT Docker.

    uv run --python 3.12 --with pgserver --with "psycopg[binary]" python tests/e2e/local_stack.py

What it starts (everything on 127.0.0.1 only):
  * a real PostgreSQL server (from the `pgserver` pip package) loaded with
    supabase/schema.sql and supabase/seed.sql, exactly as shipped
  * the real PostgREST binary (the same REST layer Supabase runs), so every
    query and every Row-Level Security policy is exercised for real
  * a tiny FAKE auth server that speaks just enough of the Supabase Auth
    API for sign-up, log-in, token refresh and log-out

TEST ONLY. The fake auth server confirms every email instantly and uses a
fixed signing secret printed below. Never deploy it and never point a real
app at it. Realtime (websockets) is not emulated.

When it prints READY, the env values the app needs are in <work dir>/env.json.
"""
import base64
import hashlib
import hmac
import http.client
import json
import os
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
        self.read_body()
        self.send_json(404, {"message": "not emulated by the local test stack"})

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
            try:
                row = self.query(
                    "insert into auth.users (email, encrypted_password, raw_user_meta_data) values (%s, %s, %s) "
                    "returning id, email, raw_user_meta_data, created_at",
                    (email, hash_password(str(body.get("password", ""))), json.dumps(body.get("data") or {})),
                )
            except Exception as error:  # e.g. the profile trigger failed
                print("[auth] signup failed:", error, flush=True)
                return self.send_json(500, {"code": 500, "error_code": "unexpected_failure",
                                            "msg": "Database error saving new user"})
            return self.send_json(200, session_json(user_json(row)))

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
