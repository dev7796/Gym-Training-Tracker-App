/**
 * Builds a redirect URL on the SAME host the visitor used.
 *
 * Why not request.nextUrl? When the server is started on a fixed address
 * (for example `next start -H 127.0.0.1`), nextUrl reports "localhost"
 * instead of the host in the address bar. A redirect to a different host
 * drops the session cookie that was just set, and the visitor lands on
 * the log-in page. Reading the Host header keeps the visitor where they are.
 *
 * Works in the Edge runtime (middleware) and in route handlers.
 */
export function sameHostUrl(request: Request, pathname: string, search = ""): URL {
  const current = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? current.host;
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? current.protocol.replace(":", "");
  try {
    return new URL(`${protocol}://${host}${pathname}${search}`);
  } catch {
    // A malformed Host header: fall back to what the server itself reports.
    return new URL(`${pathname}${search}`, current);
  }
}
