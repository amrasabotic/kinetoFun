import { describe, expect, it } from "vitest";
import { pickTvCredential } from "./credential";
import { generateTvSecret, hashTvSecret } from "./pairing";

describe("pickTvCredential", () => {
  const secret = generateTvSecret();
  const secretHash = hashTvSecret(secret);
  const other = generateTvSecret();

  it("accepts the cookie", () => {
    expect(pickTvCredential({ cookie: secret, secretHash })).toEqual({ via: "cookie", secret });
  });

  it("accepts the legacy header", () => {
    expect(pickTvCredential({ header: secret, secretHash })).toEqual({ via: "header", secret });
  });

  it("prefers the cookie when both are valid", () => {
    expect(pickTvCredential({ cookie: secret, header: secret, secretHash })?.via).toBe("cookie");
  });

  it("falls back to the header when the cookie belongs to another session", () => {
    expect(pickTvCredential({ cookie: other, header: secret, secretHash })).toEqual({
      via: "header",
      secret,
    });
  });

  it("refuses a wrong, empty or missing secret", () => {
    expect(pickTvCredential({ cookie: other, header: other, secretHash })).toBeNull();
    expect(pickTvCredential({ cookie: "", header: "", secretHash })).toBeNull();
    expect(pickTvCredential({ secretHash })).toBeNull();
    expect(pickTvCredential({ cookie: secret, secretHash: null })).toBeNull();
  });
});
