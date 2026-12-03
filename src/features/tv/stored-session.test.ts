import { describe, expect, it } from "vitest";
import {
  applyAuthOutcome,
  authMode,
  COOKIE_SETTLE_MS,
  cookieSettled,
  MAX_PROBE_FAILURES,
  parseStoredTvSession,
  parseTvSessionValue,
  type StoredTvSession,
} from "./stored-session";

const T0 = 1_800_000_000_000;
const SETTLED = T0 + COOKIE_SETTLE_MS;

const base: StoredTvSession = {
  sessionId: "s1",
  pairingCode: "ABC234",
  expiresAt: "2026-12-01T10:00:00.000Z",
  joinUrl: "https://kineto.fun/tv/join/ABC234",
};

describe("parseStoredTvSession", () => {
  it("reads a record from a unit paired before the cookie, secret included", () => {
    const parsed = parseStoredTvSession(JSON.stringify({ ...base, tvSecret: "old-secret" }));
    expect(parsed).toEqual({ ...base, tvSecret: "old-secret" });
  });

  it("reads a record with no secret", () => {
    expect(parseStoredTvSession(JSON.stringify(base))).toEqual(base);
  });

  it("keeps the migration progress", () => {
    const stored = { ...base, tvSecret: "x", cookieIssuedAt: T0, probeFailures: 1 };
    expect(parseStoredTvSession(JSON.stringify(stored))).toEqual(stored);
  });

  it("drops migration fields and junk that have no secret to apply to", () => {
    const parsed = parseStoredTvSession(
      JSON.stringify({ ...base, cookieIssuedAt: T0, probeFailures: 2, extra: 1 }),
    );
    expect(parsed).toEqual(base);
  });

  it("never keeps the letters a create answer carries", () => {
    expect(parseTvSessionValue({ ...base, confirmCode: "ABCD" })).toEqual(base);
  });

  it("ignores malformed migration fields", () => {
    for (const cookieIssuedAt of ["yes", true, -5, 0, null]) {
      const parsed = parseStoredTvSession(
        JSON.stringify({ ...base, tvSecret: "x", cookieIssuedAt, probeFailures: -1 }),
      );
      expect(parsed).toEqual({ ...base, tvSecret: "x" });
    }
  });

  it("returns null for anything unusable", () => {
    expect(parseStoredTvSession(null)).toBeNull();
    expect(parseStoredTvSession(undefined)).toBeNull();
    expect(parseStoredTvSession("")).toBeNull();
    expect(parseStoredTvSession("{not json")).toBeNull();
    expect(parseStoredTvSession("null")).toBeNull();
    expect(parseStoredTvSession("42")).toBeNull();
    expect(parseStoredTvSession(JSON.stringify({ ...base, sessionId: "" }))).toBeNull();
    expect(parseStoredTvSession(JSON.stringify({ ...base, pairingCode: 7 }))).toBeNull();
    expect(parseStoredTvSession(JSON.stringify({ sessionId: "s", pairingCode: "ABC234" }))).toBeNull();
  });
});

describe("cookieSettled", () => {
  it("is false until the cookie was issued and the settling period has passed", () => {
    expect(cookieSettled({ ...base, tvSecret: "x" }, SETTLED)).toBe(false);
    const issued = { ...base, tvSecret: "x", cookieIssuedAt: T0 };
    expect(cookieSettled(issued, T0)).toBe(false);
    expect(cookieSettled(issued, SETTLED - 1)).toBe(false);
    expect(cookieSettled(issued, SETTLED)).toBe(true);
  });

  it("reads a clock that moved backwards as not settled", () => {
    expect(cookieSettled({ ...base, tvSecret: "x", cookieIssuedAt: T0 }, T0 - 60 * 60 * 1000)).toBe(
      false,
    );
  });
});

describe("authMode", () => {
  const issued: StoredTvSession = { ...base, tvSecret: "x", cookieIssuedAt: T0 };

  it("uses the cookie when no secret is stored", () => {
    expect(authMode(null, T0)).toBe("cookie");
    expect(authMode(base, T0)).toBe("cookie");
  });

  it("sends the stored secret until the server has issued the cookie", () => {
    expect(authMode({ ...base, tvSecret: "x" }, SETTLED)).toBe("header");
  });

  it("keeps sending the secret while the cookie settles", () => {
    expect(authMode(issued, T0 + 1000)).toBe("header");
    expect(authMode(issued, SETTLED - 1)).toBe("header");
  });

  it("probes the cookie once it has settled", () => {
    expect(authMode(issued, SETTLED)).toBe("probe");
    expect(authMode({ ...issued, probeFailures: 1 }, SETTLED)).toBe("probe");
  });

  it("stays on the header after repeated unrecognised probes", () => {
    expect(authMode({ ...issued, probeFailures: MAX_PROBE_FAILURES }, SETTLED)).toBe("header");
  });
});

describe("applyAuthOutcome", () => {
  const legacy: StoredTvSession = { ...base, tvSecret: "old-secret" };
  const issued: StoredTvSession = { ...legacy, cookieIssuedAt: T0 };

  it("records when the cookie was issued after the header was accepted, keeping the secret", () => {
    const outcome = applyAuthOutcome(legacy, "header", "header", T0);
    expect(outcome.session).toEqual(issued);
    expect(outcome.retryWithHeader).toBe(false);
    expect(authMode(outcome.session, T0 + 1000)).toBe("header");
    expect(authMode(outcome.session, SETTLED)).toBe("probe");
  });

  it("also records it when the server already knew the cookie", () => {
    expect(applyAuthOutcome(legacy, "header", "cookie", T0).session.cookieIssuedAt).toBe(T0);
  });

  it("does not move the issue time while the cookie is settling", () => {
    const outcome = applyAuthOutcome(issued, "header", "cookie", T0 + 5000);
    expect(outcome.session).toBe(issued);
    expect(applyAuthOutcome(issued, "header", "header", T0 + 5000).session).toBe(issued);
  });

  it("restarts the settling period when the header replaced a cookie that had settled", () => {
    const outcome = applyAuthOutcome(issued, "header", "header", SETTLED + 7);
    expect(outcome.session.cookieIssuedAt).toBe(SETTLED + 7);
    expect(authMode(outcome.session, SETTLED + 8)).toBe("header");
  });

  it("changes nothing when the server did not recognise the header", () => {
    const outcome = applyAuthOutcome(legacy, "header", null, T0);
    expect(outcome.session).toBe(legacy);
    expect(outcome.retryWithHeader).toBe(false);
  });

  it("drops the secret only after a cookie-only request was recognised, once settled", () => {
    const outcome = applyAuthOutcome(issued, "probe", "cookie", SETTLED);
    expect(outcome.session).toEqual(base);
    expect(outcome.session.tvSecret).toBeUndefined();
    expect(outcome.retryWithHeader).toBe(false);
    expect(authMode(outcome.session, SETTLED)).toBe("cookie");
  });

  it("keeps the secret when a cookie-only request succeeds before the cookie has settled", () => {
    const outcome = applyAuthOutcome(issued, "probe", "cookie", T0 + 1000);
    expect(outcome.session).toBe(issued);
    expect(outcome.retryWithHeader).toBe(false);
  });

  it("keeps the secret and asks for a retry when the probe was not recognised", () => {
    const outcome = applyAuthOutcome(issued, "probe", null, SETTLED);
    expect(outcome.session.tvSecret).toBe("old-secret");
    expect(outcome.session.probeFailures).toBe(1);
    expect(outcome.retryWithHeader).toBe(true);
  });

  it("never drops the secret on a header-recognised answer to a probe", () => {
    const outcome = applyAuthOutcome(issued, "probe", "header", SETTLED);
    expect(outcome.session.tvSecret).toBe("old-secret");
    expect(outcome.retryWithHeader).toBe(true);
  });

  it("gives up probing after the failure limit, never losing the secret", () => {
    let session: StoredTvSession = issued;
    for (let i = 0; i < MAX_PROBE_FAILURES; i += 1) {
      expect(authMode(session, SETTLED)).toBe("probe");
      session = applyAuthOutcome(session, "probe", null, SETTLED).session;
    }
    expect(authMode(session, SETTLED)).toBe("header");
    expect(session.tvSecret).toBe("old-secret");
  });

  it("leaves a cookie-only session alone", () => {
    const outcome = applyAuthOutcome(base, "cookie", null, T0);
    expect(outcome.session).toBe(base);
    expect(outcome.retryWithHeader).toBe(false);
  });
});
