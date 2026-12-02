import { afterEach, describe, expect, it, vi } from "vitest";
import { cookieOptions } from "@/lib/auth/config";
import { tvSecretCookieOptions, TV_SECRET_MAX_AGE_SECONDS } from "./secret-cookie";

afterEach(() => vi.unstubAllEnvs());

describe("tvSecretCookieOptions", () => {
  it("is httpOnly, strict and scoped to the pairing API", () => {
    const options = tvSecretCookieOptions();
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("strict");
    expect(options.path).toBe("/api/tv");
    expect(options.maxAge).toBe(TV_SECRET_MAX_AGE_SECONDS);
    expect(TV_SECRET_MAX_AGE_SECONDS).toBe(34_560_000);
  });

  it("is Secure exactly when the sign-in cookie is", () => {
    for (const env of ["production", "development", "test"]) {
      vi.stubEnv("NODE_ENV", env);
      expect(tvSecretCookieOptions().secure).toBe(cookieOptions().secure);
    }
    vi.stubEnv("NODE_ENV", "production");
    expect(tvSecretCookieOptions().secure).toBe(true);
    vi.stubEnv("NODE_ENV", "development");
    expect(tvSecretCookieOptions().secure).toBe(false);
  });

  it("clears with the same path", () => {
    const cleared = tvSecretCookieOptions(0);
    expect(cleared.maxAge).toBe(0);
    expect(cleared.path).toBe(tvSecretCookieOptions().path);
  });
});
