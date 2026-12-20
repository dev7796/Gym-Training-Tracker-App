"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import { useTheme } from "next-themes";
import { publicEnv } from "@/lib/env";

/**
 * Cloudflare Turnstile widget. Gives the form a one-time token that the
 * server verifies. A token works once: after a failed submit, change the
 * `key` prop on this component to get a fresh one.
 *
 *   const [token, setToken] = useState<string>();
 *   const [attempt, setAttempt] = useState(0);
 *   <Captcha key={attempt} onToken={setToken} />
 */
export function Captcha({ onToken }: { onToken: (token: string | undefined) => void }) {
  const { resolvedTheme } = useTheme();

  if (!publicEnv.turnstileSiteKey) {
    return (
      <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
        The security check is not set up. Add NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY (see
        .env.example).
      </p>
    );
  }

  return (
    <Turnstile
      siteKey={publicEnv.turnstileSiteKey}
      onSuccess={(token) => onToken(token)}
      onExpire={() => onToken(undefined)}
      onError={() => onToken(undefined)}
      options={{ theme: resolvedTheme === "dark" ? "dark" : "light", size: "flexible" }}
    />
  );
}
