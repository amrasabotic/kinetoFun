import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { signToken } from "@/lib/auth/jwt";
import { sessionResetTarget } from "@/lib/auth/session-reset";
import { proxy } from "./proxy";

// Tests sign with the development fallback secret, which warns once.
beforeAll(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

async function cookieFor(role: "user" | "admin" | "superadmin") {
  const token = await signToken({ sub: "u1", email: "a@example.com", name: "A", role, sid: "s1" });
  return `kf_auth=${token}`;
}

async function visit(path: string, cookie?: string) {
  const res = await proxy(
    new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }),
  );
  return { status: res.status, location: res.headers.get("location") };
}

describe("proxy", () => {
  it("sends a signed cookie on the auth pages through the reset route, query kept", async () => {
    const { status, location } = await visit("/login?next=%2Ftv%2Fjoin%2FABC234", await cookieFor("user"));
    expect(status).toBe(307);
    const url = new URL(location!);
    expect(url.pathname).toBe("/api/auth/session-reset");
    const target = sessionResetTarget(url.searchParams.get("next"));
    expect(new URL(target, "http://localhost").searchParams.get("next")).toBe("/tv/join/ABC234");
  });

  it("sends a signed superadmin cookie on /signup through the reset route too", async () => {
    const { location } = await visit("/signup", await cookieFor("superadmin"));
    expect(new URL(location!).pathname).toBe("/api/auth/session-reset");
    expect(new URL(location!).searchParams.get("next")).toBe("/signup");
  });

  it("still sends a superadmin from / to the console", async () => {
    const { location } = await visit("/", await cookieFor("superadmin"));
    expect(new URL(location!).pathname).toBe("/superadmin/dashboard");
  });

  it("lets the auth pages open without a valid signature", async () => {
    expect((await visit("/login")).location).toBeNull();
    expect((await visit("/signup", "kf_auth=not-a-token")).location).toBeNull();
  });

  it("keeps the protected-page rules", async () => {
    const out = await visit("/profile");
    expect(new URL(out.location!).pathname).toBe("/login");
    expect(new URL(out.location!).searchParams.get("next")).toBe("/profile");
    expect((await visit("/profile", await cookieFor("user"))).location).toBeNull();
    expect(new URL((await visit("/superadmin/users", await cookieFor("admin"))).location!).pathname).toBe("/");
  });
});
