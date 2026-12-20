/**
 * One wrapper for every REST route under /api.
 *
 * It does, in order:
 *   1. Origin check (strict CORS, and CSRF protection for cookie sessions)
 *   2. Authentication (cookie session, or "Authorization: Bearer" for a native app)
 *   3. Role check (trainer-only routes)
 *   4. Rate limiting
 *   5. Runs the handler and turns the result or the error into JSON
 *
 * Success: { "data": ... }      Failure: { "error": { "message": "...", "fieldErrors": {...} } }
 */
import "server-only";
import { assertTrainer, getActorFromRequest, type Actor } from "./auth";
import { publicEnv } from "./env";
import { serverEnv } from "./env.server";
import { AppError, forbidden, toAppError, unauthorized } from "./errors";
import { clientIp, enforceRateLimit, type LimitName } from "./rate-limit";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const MAX_BODY_BYTES = 100_000;

interface RouteOptions {
  /** "user" = any signed-in user (default). "trainer" = trainers only. "public" = no session needed. */
  auth?: "user" | "trainer" | "public";
  /** Extra limit on top of the default per-user write limit. Keyed by user id, or IP when public. */
  limit?: LimitName;
}

interface RouteContext<P> {
  request: Request;
  params: P;
  ip: string;
}

type Handler<P, T> = (context: RouteContext<P> & { actor: Actor }) => Promise<T>;
type PublicHandler<P, T> = (context: RouteContext<P> & { actor: Actor | null }) => Promise<T>;

function allowedOrigins(request: Request): Set<string> {
  return new Set([new URL(request.url).origin, publicEnv.appUrl, ...serverEnv.allowedOrigins]);
}

/**
 * CORS headers for a cross-origin caller on the allow-list. Uses the SAME
 * list as checkOrigin(), so an origin that is let in can also read the answer.
 * A same-origin request needs no CORS headers.
 */
function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!origin || origin === new URL(request.url).origin || !allowedOrigins(request).has(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "authorization,content-type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

function json(request: Request, status: number, body: unknown): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...corsHeaders(request) },
  });
}

function checkOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (origin) {
    if (!allowedOrigins(request).has(origin)) throw forbidden("This origin is not allowed.");
    return;
  }
  // No Origin header. Browsers always send one on cross-site writes, so a
  // cookie-authenticated write without it is refused. A bearer token is not
  // sent automatically by a browser, so it is not open to CSRF.
  const hasBearer = request.headers.get("authorization")?.toLowerCase().startsWith("bearer ");
  if (MUTATING.has(request.method) && !hasBearer) throw forbidden("Missing Origin header.");
}

/** Reads and size-checks a JSON body. Returns {} when there is none. */
export async function readJson(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) throw new AppError(400, "The request is too large.");
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new AppError(400, "The request is too large.");
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(400, "The request body is not valid JSON.");
  }
}

type Route<P> = (request: Request, context: { params: Promise<P> }) => Promise<Response>;

/** A route that needs a signed-in user (or a trainer, with { auth: "trainer" }). */
export function apiRoute<P = Record<string, string>, T = unknown>(
  handler: Handler<P, T>,
  options: Omit<RouteOptions, "auth"> & { auth?: "user" | "trainer" } = {},
): Route<P> {
  return makeRoute<P, T>((context) => handler(context as RouteContext<P> & { actor: Actor }), options);
}

/** A route that works without a session. `actor` is null for visitors. */
export function publicApiRoute<P = Record<string, string>, T = unknown>(
  handler: PublicHandler<P, T>,
  options: Omit<RouteOptions, "auth"> = {},
): Route<P> {
  return makeRoute<P, T>(handler, { ...options, auth: "public" });
}

function makeRoute<P, T>(handler: PublicHandler<P, T>, options: RouteOptions): Route<P> {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      checkOrigin(request);
      const ip = clientIp(request.headers);
      const auth = options.auth ?? "user";

      const actor = await getActorFromRequest(request);
      if (auth !== "public" && !actor) throw unauthorized();
      if (auth === "trainer") assertTrainer(actor!);

      const limitKey = actor?.userId ?? ip;
      if (options.limit) await enforceRateLimit(options.limit, limitKey);
      if (MUTATING.has(request.method) && actor) await enforceRateLimit("mutation", actor.userId);

      const data = await handler({ request, params: await context.params, ip, actor });
      return json(request, 200, { data: data ?? null });
    } catch (error) {
      const appError = toAppError(error);
      return json(request, appError.status, {
        error: { message: appError.message, fieldErrors: appError.fieldErrors },
      });
    }
  };
}

/** CORS preflight. Export as OPTIONS from any route a native shell calls. */
export function preflight(request: Request): Response {
  const headers = corsHeaders(request);
  return new Response(null, { status: Object.keys(headers).length ? 204 : 403, headers });
}
