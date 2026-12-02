import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SITE_ORIGIN, resolveSiteOrigin, siteOrigin } from "./site-origin";

const PROD = { production: true };
const DEV = { production: false };

describe("configured address", () => {
  it("wins in production and drops a trailing slash", () => {
    expect(
      resolveSiteOrigin({
        ...PROD,
        configured: "https://app.example.com/",
        requestUrl: "https://evil.example/api",
      }),
    ).toBe("https://app.example.com");
  });

  it("keeps only the origin when the value has a path, query or credentials", () => {
    expect(
      resolveSiteOrigin({
        ...PROD,
        configured: "https://user:pw@app.example.com:8443/some/path?x=1#h",
        requestUrl: "https://kineto.fun/api",
      }),
    ).toBe("https://app.example.com:8443");
  });

  it("accepts http on a loopback host only", () => {
    const base = { ...PROD, requestUrl: "https://kineto.fun/api" };
    expect(resolveSiteOrigin({ ...base, configured: "http://localhost:3000" })).toBe(
      "http://localhost:3000",
    );
    expect(resolveSiteOrigin({ ...base, configured: "http://127.0.0.1:3000/" })).toBe(
      "http://127.0.0.1:3000",
    );
    expect(resolveSiteOrigin({ ...base, configured: "http://[::1]:3000" })).toBe(
      "http://[::1]:3000",
    );
    expect(resolveSiteOrigin({ ...base, configured: "http://app.example.com" })).toBe(
      DEFAULT_SITE_ORIGIN,
    );
  });

  it("is ignored with a callback when it is invalid, never thrown", () => {
    const onInvalidConfigured = vi.fn();
    for (const configured of ["not a url", "ftp://app.example.com", "javascript:alert(1)", "//app.example.com"]) {
      expect(
        resolveSiteOrigin({
          ...PROD,
          configured,
          requestUrl: "https://evil.example/api",
          onInvalidConfigured,
        }),
      ).toBe(DEFAULT_SITE_ORIGIN);
    }
    expect(onInvalidConfigured).toHaveBeenCalledTimes(4);
  });

  it("treats an empty value as not configured without a warning", () => {
    const onInvalidConfigured = vi.fn();
    expect(
      resolveSiteOrigin({ ...PROD, configured: "  ", requestUrl: "https://x/", onInvalidConfigured }),
    ).toBe(DEFAULT_SITE_ORIGIN);
    expect(onInvalidConfigured).not.toHaveBeenCalled();
  });

  it("falls back to the development rules when invalid outside production", () => {
    expect(
      resolveSiteOrigin({ ...DEV, configured: "nope", requestUrl: "http://localhost:3000/api" }),
    ).toBe("http://localhost:3000");
  });
});

describe("production without a configured address", () => {
  it("returns the fixed site address whatever the request says", () => {
    for (const requestUrl of [
      "https://evil.example/api/auth/forgot-password",
      "http://localhost:3000/api",
      "http://192.168.1.20:3000/api",
    ]) {
      expect(resolveSiteOrigin({ ...PROD, requestUrl })).toBe(DEFAULT_SITE_ORIGIN);
    }
  });
});

describe("development without a configured address", () => {
  it("uses the request origin on loopback hosts", () => {
    expect(resolveSiteOrigin({ ...DEV, requestUrl: "http://localhost:3000/api" })).toBe(
      "http://localhost:3000",
    );
    expect(resolveSiteOrigin({ ...DEV, requestUrl: "http://127.0.0.1:3000/api" })).toBe(
      "http://127.0.0.1:3000",
    );
    expect(resolveSiteOrigin({ ...DEV, requestUrl: "http://[::1]:3000/api" })).toBe(
      "http://[::1]:3000",
    );
  });

  it("uses the request origin on private LAN addresses", () => {
    for (const host of ["10.0.0.5", "10.255.255.255", "172.16.0.1", "172.31.255.1", "192.168.1.20"]) {
      expect(resolveSiteOrigin({ ...DEV, requestUrl: `http://${host}:3000/api` })).toBe(
        `http://${host}:3000`,
      );
    }
  });

  it("refuses public and look-alike hosts", () => {
    for (const host of [
      "evil.example",
      "8.8.8.8",
      "172.15.0.1",
      "172.32.0.1",
      "192.169.1.1",
      "11.0.0.1",
      "localhost.evil.example",
      "192.168.1.1.evil.example",
    ]) {
      expect(resolveSiteOrigin({ ...DEV, requestUrl: `http://${host}:3000/api` })).toBe(
        DEFAULT_SITE_ORIGIN,
      );
    }
  });

  it("normalises an unusual spelling of a LAN address before judging it", () => {
    expect(resolveSiteOrigin({ ...DEV, requestUrl: "http://0xC0.0xA8.1.20:3000/api" })).toBe(
      "http://192.168.1.20:3000",
    );
  });

  it("falls back to the site address for an unparsable request URL", () => {
    expect(resolveSiteOrigin({ ...DEV, requestUrl: "not a url" })).toBe(DEFAULT_SITE_ORIGIN);
  });
});

describe("siteOrigin", () => {
  it("ignores forged Origin and Host headers in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    const request = new Request("https://internal.local/api/auth/forgot-password", {
      headers: { origin: "https://evil.example", host: "evil.example", "x-forwarded-host": "evil.example" },
    });
    expect(siteOrigin(request)).toBe(DEFAULT_SITE_ORIGIN);
    vi.unstubAllEnvs();
  });

  it("uses the Host header on a private network address in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    const request = new Request("http://localhost:3000/api/tv/session", {
      headers: { host: "192.168.1.20:3000" },
    });
    expect(siteOrigin(request)).toBe("http://192.168.1.20:3000");
    vi.unstubAllEnvs();
  });

  it("falls back to the site address for a public or forged Host in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    for (const host of ["evil.example", "evil.example:3000", "192.168.1.20.evil.example", "a b"]) {
      const request = new Request("http://localhost:3000/api/tv/session", { headers: { host } });
      expect(siteOrigin(request)).toBe(DEFAULT_SITE_ORIGIN);
    }
    vi.unstubAllEnvs();
  });

  it("keeps the request URL when development has no Host header", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(siteOrigin(new Request("http://localhost:3000/api"))).toBe("http://localhost:3000");
    vi.unstubAllEnvs();
  });

  it("warns once for an invalid configured value", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "garbage value");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = new Request("https://internal.local/api");
    expect(siteOrigin(request)).toBe(DEFAULT_SITE_ORIGIN);
    expect(siteOrigin(request)).toBe(DEFAULT_SITE_ORIGIN);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    vi.unstubAllEnvs();
  });
});
