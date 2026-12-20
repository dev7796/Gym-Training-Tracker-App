/**
 * Helpers for exercising API route handlers directly.
 *
 * A route handler has the shape (request, { params: Promise<P> }) => Promise<Response>.
 * `call` builds a Request (same-origin by default, so the wrapper's Origin check
 * passes) and invokes the handler with the given params.
 */
const BASE = "http://app.test";

type Route<P> = (request: Request, context: { params: Promise<P> }) => Promise<Response>;

interface CallOptions<P> {
  method?: string;
  /** JSON body; serialized and sent with a content-type header. */
  body?: unknown;
  /** Raw body string (overrides `body`); use for malformed-JSON tests. */
  rawBody?: string;
  params?: P;
  /** Bearer token. When set, no Origin header is sent (bearer is CSRF-safe). */
  token?: string;
  /** Override the Origin header. `null` omits it entirely. */
  origin?: string | null;
  /** Extra query string, e.g. "?code=AB12". */
  query?: string;
  headers?: Record<string, string>;
}

export async function call<P = Record<string, string>>(
  handler: Route<P>,
  path: string,
  options: CallOptions<P> = {},
): Promise<Response> {
  const method = options.method ?? "GET";
  const url = `${BASE}${path}${options.query ?? ""}`;
  const headers = new Headers(options.headers ?? {});

  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  else if (options.origin !== null) headers.set("origin", options.origin ?? BASE);

  const init: RequestInit = { method, headers };
  if (options.rawBody !== undefined) {
    init.body = options.rawBody;
    headers.set("content-type", "application/json");
  } else if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
    headers.set("content-type", "application/json");
  }

  const request = new Request(url, init);
  return handler(request, { params: Promise.resolve((options.params ?? {}) as P) });
}

/** Reads the parsed JSON body of a Response. Return type is inferred as the
 * platform's `Promise<any>`, so callers can read `.data` / `.error` directly. */
export async function body(response: Response) {
  return response.json();
}
