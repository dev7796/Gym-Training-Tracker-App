// @vitest-environment jsdom
import { Children, isValidElement, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

let nonceHeader: string | null = "test-nonce";
vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "font-sans-var" }),
  Geist_Mono: () => ({ variable: "font-mono-var" }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(nonceHeader ? { "x-nonce": nonceHeader } : {}) }));
// The layout imports global CSS; short-circuit it so PostCSS/Tailwind never runs in the test.
vi.mock("@/app/globals.css", () => ({}));

// These stand-ins are only ever compared by identity (the layout is inspected, not rendered),
// so they need no body. Names are mock-prefixed so vitest allows them inside the factories.
const mockThemeProvider = () => null;
const mockServiceWorkerRegister = () => null;
const mockToaster = () => null;
const mockTooltipProvider = () => null;
vi.mock("next-themes", () => ({ ThemeProvider: mockThemeProvider }));
vi.mock("@/components/service-worker-register", () => ({ ServiceWorkerRegister: mockServiceWorkerRegister }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: mockToaster }));
vi.mock("@/components/ui/tooltip", () => ({ TooltipProvider: mockTooltipProvider }));

const RootLayout = (await import("@/app/layout")).default;

afterEach(() => {
  nonceHeader = "test-nonce";
});

// Depth-first search for the first element whose type matches.
function findByType(node: unknown, type: unknown): ReactElement | null {
  if (!isValidElement(node)) return null;
  const element = node as ReactElement<{ children?: React.ReactNode }>;
  if (element.type === type) return element;
  for (const child of Children.toArray(element.props.children)) {
    const found = findByType(child, type);
    if (found) return found;
  }
  return null;
}

describe("RootLayout", () => {
  it("puts the font classes on <html>, threads the nonce, and mounts the chrome", async () => {
    const tree = (await RootLayout({ children: <div>page</div> })) as ReactElement<{
      className: string;
      children: ReactElement;
    }>;

    expect(tree.type).toBe("html");
    expect(tree.props.className).toContain("font-sans-var");
    expect(tree.props.className).toContain("font-mono-var");
    expect(tree.props.children.type).toBe("body");

    const themeProvider = findByType(tree, mockThemeProvider) as ReactElement<{ nonce?: string }> | null;
    expect(themeProvider).not.toBeNull();
    expect(themeProvider?.props.nonce).toBe("test-nonce");

    expect(findByType(tree, mockTooltipProvider)).not.toBeNull();
    expect(findByType(tree, mockToaster)).not.toBeNull();
    expect(findByType(tree, mockServiceWorkerRegister)).not.toBeNull();
  });

  it("passes an undefined nonce when the header is absent", async () => {
    nonceHeader = null;
    const tree = await RootLayout({ children: <div>page</div> });
    const themeProvider = findByType(tree, mockThemeProvider) as ReactElement<{ nonce?: string }> | null;
    expect(themeProvider?.props.nonce).toBeUndefined();
  });
});
