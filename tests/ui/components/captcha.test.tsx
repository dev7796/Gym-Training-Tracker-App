// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let resolvedTheme = "light";
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme }) }));

// The mocked Turnstile exposes its chosen theme and a button per callback.
interface TurnstileProps {
  siteKey: string;
  onSuccess: (token: string) => void;
  onExpire: () => void;
  onError: () => void;
  options?: { theme?: string };
}
vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({ siteKey, onSuccess, onExpire, onError, options }: TurnstileProps) => (
    <div>
      <span>site:{siteKey}</span>
      <span>theme:{options?.theme}</span>
      <button type="button" onClick={() => onSuccess("test-token")}>
        success
      </button>
      <button type="button" onClick={() => onExpire()}>
        expire
      </button>
      <button type="button" onClick={() => onError()}>
        error
      </button>
    </div>
  ),
}));

beforeEach(() => {
  resolvedTheme = "light";
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadCaptcha() {
  const mod = await import("@/components/captcha");
  return mod.Captcha;
}

describe("Captcha", () => {
  it("renders the setup notice and no widget without a site key", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    vi.resetModules();
    const Captcha = await loadCaptcha();
    render(<Captcha onToken={vi.fn()} />);
    expect(screen.getByText(/The security check is not set up/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "success" })).not.toBeInTheDocument();
  });

  it("forwards the token on success and clears it on expire and on error", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
    vi.resetModules();
    const Captcha = await loadCaptcha();
    const onToken = vi.fn();
    render(<Captcha onToken={onToken} />);

    expect(screen.getByText("site:site-key")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "success" }));
    expect(onToken).toHaveBeenLastCalledWith("test-token");
    await userEvent.click(screen.getByRole("button", { name: "expire" }));
    expect(onToken).toHaveBeenLastCalledWith(undefined);
    await userEvent.click(screen.getByRole("button", { name: "error" }));
    expect(onToken).toHaveBeenLastCalledWith(undefined);
  });

  it("uses the light theme when the resolved theme is light", async () => {
    resolvedTheme = "light";
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
    vi.resetModules();
    const Captcha = await loadCaptcha();
    render(<Captcha onToken={vi.fn()} />);
    expect(screen.getByText("theme:light")).toBeInTheDocument();
  });

  it("uses the dark theme when the resolved theme is dark", async () => {
    resolvedTheme = "dark";
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
    vi.resetModules();
    const Captcha = await loadCaptcha();
    render(<Captcha onToken={vi.fn()} />);
    expect(screen.getByText("theme:dark")).toBeInTheDocument();
  });
});
