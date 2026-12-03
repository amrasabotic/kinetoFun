import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The server reads this file at start to verify the database certificate.
describe("certs/rds-global-bundle.pem", () => {
  it("holds only Amazon RDS CA certificates and no key", () => {
    const text = readFileSync(path.join(process.cwd(), "certs", "rds-global-bundle.pem"), "utf8");
    expect(text).not.toMatch(/PRIVATE KEY/);
    const pems = text.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
    expect(pems.length).toBeGreaterThan(10);
    expect(text.match(/-----BEGIN /g)?.length).toBe(pems.length);
    for (const pem of pems) {
      const cert = new X509Certificate(pem);
      expect(cert.ca).toBe(true);
      expect(cert.subject).toMatch(/Amazon RDS/);
    }
  });
});
