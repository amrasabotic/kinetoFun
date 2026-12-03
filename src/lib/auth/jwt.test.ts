import { describe, expect, it, vi } from "vitest";
import { signToken, verifyToken } from "./jwt";

// The secret is read on first use, so this applies to every test below.
vi.stubEnv("JWT_SECRET", "test-secret-test-secret-test-secret-32");

const claims = { sub: "u1", email: "a@example.com", name: "A", role: "user", sid: "s1" };

describe("session token scope", () => {
  it("keeps a TV scope through signing and verifying", async () => {
    const payload = await verifyToken(await signToken({ ...claims, scope: "tv" }));
    expect(payload).toMatchObject({ sub: "u1", sid: "s1", scope: "tv" });
  });

  it("has no scope on a full sign-in", async () => {
    const payload = await verifyToken(await signToken(claims));
    expect(payload).not.toBeNull();
    expect(payload).not.toHaveProperty("scope");
  });

  it("sets the expiry from the lifetime asked for", async () => {
    const payload = await verifyToken(await signToken(claims, 120));
    expect(payload!.exp! - payload!.iat!).toBe(120);
  });
});
