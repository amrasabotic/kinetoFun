import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("assertDatabaseConfiguredForProduction", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("throws in production without DATABASE_URL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "");
    const { assertDatabaseConfiguredForProduction } = await import("./server");
    expect(() => assertDatabaseConfiguredForProduction()).toThrow(/DATABASE_URL/);
  });

  it("passes in production with DATABASE_URL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/app");
    const { assertDatabaseConfiguredForProduction } = await import("./server");
    expect(() => assertDatabaseConfiguredForProduction()).not.toThrow();
  });

  it("passes outside production without DATABASE_URL", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DATABASE_URL", "");
    const { assertDatabaseConfiguredForProduction } = await import("./server");
    expect(() => assertDatabaseConfiguredForProduction()).not.toThrow();
  });

  it("reads the environment when called, not when imported", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DATABASE_URL", "");
    const { assertDatabaseConfiguredForProduction } = await import("./server");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => assertDatabaseConfiguredForProduction()).toThrow();
  });

  it("makes each repository selector refuse the local store in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "");
    const { getUserRepository } = await import("@/lib/auth/repository");
    const { getSessionRepository } = await import("@/lib/auth/session-repository");
    const { getPasswordResetRepository } = await import(
      "@/lib/auth/password-reset-repository"
    );
    expect(() => getUserRepository()).toThrow(/DATABASE_URL/);
    expect(() => getSessionRepository()).toThrow(/DATABASE_URL/);
    expect(() => getPasswordResetRepository()).toThrow(/DATABASE_URL/);
  });
});
