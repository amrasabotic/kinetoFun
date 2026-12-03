import { afterEach, describe, expect, it, vi } from "vitest";

type Rule = { source: string; headers: { key: string; value: string }[] };

async function loadRules(): Promise<Rule[]> {
  vi.resetModules();
  const config = (await import("../../../next.config")).default;
  return (await config.headers!()) as Rule[];
}

const header = (rule: Rule | undefined, key: string) => rule?.headers.find((h) => h.key === key)?.value;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("security headers", () => {
  it("orders the rules so the page policy is replaced for game files", async () => {
    const rules = await loadRules();
    expect(rules.map((r) => r.source)).toEqual([
      "/mediapipe/:path*",
      "/:path*",
      "/((?!_next/|api/).*)",
      "/games/:slug/:rest((?!play$).+)",
    ]);
  });

  it("sends the general headers on every response", async () => {
    const all = (await loadRules()).find((r) => r.source === "/:path*");
    expect(header(all, "X-Content-Type-Options")).toBe("nosniff");
    expect(header(all, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header(all, "X-Frame-Options")).toBe("SAMEORIGIN");
    expect(header(all, "Permissions-Policy")).toBe("camera=(self), microphone=(), geolocation=(), payment=(), usb=()");
    expect(header(all, "Strict-Transport-Security")).toBe("max-age=31536000");
  });

  it("enforces a page policy without eval outside development", async () => {
    const pages = (await loadRules()).find((r) => r.source === "/((?!_next/|api/).*)");
    const csp = header(pages, "Content-Security-Policy") ?? "";
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toContain("ws:");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'");
  });

  it("enforces framing rules on game files and only reports the rest", async () => {
    const games = (await loadRules()).find((r) => r.source.startsWith("/games/"));
    expect(header(games, "Content-Security-Policy")).toBe("frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    const reportOnly = header(games, "Content-Security-Policy-Report-Only") ?? "";
    expect(reportOnly).toContain("default-src 'self'");
    expect(reportOnly).not.toContain("frame-ancestors");
  });

  it("never puts a matched parameter name into a header value", async () => {
    for (const rule of await loadRules()) {
      for (const { value } of rule.headers) {
        expect(value).not.toMatch(/:(path|slug|rest|0)\b/);
      }
    }
  });

  it("adds eval and the reload websocket only for the development server", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const pages = (await loadRules()).find((r) => r.source === "/((?!_next/|api/).*)");
    const csp = header(pages, "Content-Security-Policy") ?? "";
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("connect-src 'self' ws:");
  });
});
