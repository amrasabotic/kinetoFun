import { describe, expect, it } from "vitest";
import { chooseTls } from "./tls";

describe("chooseTls", () => {
  it("verifies an RDS endpoint without sslmode", () => {
    expect(
      chooseTls("postgresql://u:p@db1.abc123.eu-west-1.rds.amazonaws.com:5432/app"),
    ).toBe("verify-rds");
  });

  it("matches the host case-insensitively", () => {
    expect(chooseTls("postgresql://u:p@DB1.ABC.EU-WEST-1.RDS.AMAZONAWS.COM/app")).toBe(
      "verify-rds",
    );
  });

  it("leaves a URL that carries its own TLS settings to the driver", () => {
    expect(
      chooseTls("postgresql://u:p@db1.abc.eu-west-1.rds.amazonaws.com/app?sslmode=require"),
    ).toBe("from-url");
    expect(chooseTls("postgresql://u:p@db1.abc.eu-west-1.rds.amazonaws.com/app?ssl=true")).toBe(
      "from-url",
    );
    expect(chooseTls("postgresql://u:p@localhost/app?sslrootcert=/etc/ca.pem")).toBe("from-url");
  });

  it("keeps unverified TLS for other hosts", () => {
    expect(chooseTls("postgresql://u:p@localhost:5432/app")).toBe("unverified");
    expect(chooseTls("postgresql://u:p@aws-0.pooler.supabase.com:6543/postgres")).toBe(
      "unverified",
    );
  });

  it("does not trust a host that only contains the RDS name", () => {
    expect(chooseTls("postgresql://u:p@db.rds.amazonaws.com.evil.example/app")).toBe(
      "unverified",
    );
    expect(chooseTls("postgresql://u:p@evilrds.amazonaws.com/app")).toBe("unverified");
  });

  it("falls back for an unparseable URL", () => {
    expect(chooseTls("not a url")).toBe("unverified");
  });
});
