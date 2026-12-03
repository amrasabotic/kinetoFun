import { describe, expect, it } from "vitest";
import { clientIp, clientIpFromHeaders } from "./client-ip";

function ip(forwardedFor?: string, realIp?: string): string {
  const headers = new Headers();
  if (forwardedFor !== undefined) headers.set("x-forwarded-for", forwardedFor);
  if (realIp !== undefined) headers.set("x-real-ip", realIp);
  return clientIpFromHeaders(headers);
}

describe("clientIpFromHeaders", () => {
  it("ignores entries the client wrote left of the proxy's entry", () => {
    expect(ip("6.6.6.6, 203.0.113.7")).toBe("203.0.113.7");
    expect(ip("198.51.100.1, 198.51.100.2, 203.0.113.7")).toBe("203.0.113.7");
  });

  it("skips internal hops on the right", () => {
    expect(ip("6.6.6.6, 203.0.113.7, 10.0.0.5")).toBe("203.0.113.7");
    expect(ip("203.0.113.7, 172.31.4.9, 192.168.0.2, 127.0.0.1")).toBe("203.0.113.7");
    expect(ip("203.0.113.7, 169.254.169.254")).toBe("203.0.113.7");
    expect(ip("203.0.113.7, ::1")).toBe("203.0.113.7");
    expect(ip("203.0.113.7, fd12:3456::1")).toBe("203.0.113.7");
    expect(ip("203.0.113.7, fe80::1%eth0")).toBe("203.0.113.7");
  });

  it("treats the edges of the internal ranges as internal", () => {
    for (const hop of [
      "172.16.0.1",
      "172.31.255.255",
      "10.255.255.255",
      "127.255.255.254",
      "169.254.0.1",
      "fc00::",
      "fdff:ffff::1",
      "fe80::",
      "febf:ffff::1",
    ]) {
      expect(ip(`203.0.113.7, ${hop}`)).toBe("203.0.113.7");
    }
  });

  it("keeps addresses next to the private ranges as outside", () => {
    expect(ip("6.6.6.6, 172.15.0.1")).toBe("172.15.0.1");
    expect(ip("6.6.6.6, 172.32.0.1")).toBe("172.32.0.1");
    expect(ip("6.6.6.6, 192.169.0.1")).toBe("192.169.0.1");
    expect(ip("6.6.6.6, fec0::1")).toBe("fec0:0:0:0::/64");
    expect(ip("6.6.6.6, fe00::1")).toBe("fe00:0:0:0::/64");
    expect(ip("6.6.6.6, 2001:db8::1")).toBe("2001:db8:0:0::/64");
  });

  it("uses X-Real-IP when the forwarded header holds only internal hops", () => {
    expect(ip("127.0.0.1", "198.51.100.4")).toBe("198.51.100.4");
    expect(ip(undefined, "198.51.100.4")).toBe("198.51.100.4");
  });

  it("prefers a public last forwarded entry over X-Real-IP", () => {
    expect(ip("203.0.113.7", "198.51.100.4")).toBe("203.0.113.7");
  });

  it("ignores an internal X-Real-IP while an outside forwarded entry exists", () => {
    expect(ip("203.0.113.7", "10.0.0.2")).toBe("203.0.113.7");
  });

  it("tolerates spaces and empty parts", () => {
    expect(ip(" , 6.6.6.6 ,, 203.0.113.7 , ")).toBe("203.0.113.7");
  });

  it("reads an IPv4-mapped IPv6 address as IPv4", () => {
    expect(ip("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ip("::FFFF:cb00:7107")).toBe("203.0.113.7");
    expect(ip("::ffff:127.0.0.1")).toBe("127.0.0.1");
  });

  it("keys IPv6 clients by their /64 network", () => {
    expect(ip("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(ip("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(ip("2001:0DB8:0001:0002:0000:0000:0000:0009")).toBe("2001:db8:1:2::/64");
    expect(ip("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ip("2001:db8:1:3::1")).not.toBe(ip("2001:db8:1:2::1"));
  });

  it("strips a port the proxy recorded", () => {
    expect(ip("6.6.6.6, 203.0.113.7:51234")).toBe("203.0.113.7");
    expect(ip("[2001:db8:1:2::1]:443")).toBe("2001:db8:1:2::/64");
    expect(ip("[2001:db8:1:2::1]")).toBe("2001:db8:1:2::/64");
    expect(ip("[::ffff:203.0.113.7]:443")).toBe("203.0.113.7");
  });

  it("stops at a value that is not an address instead of trusting what is left of it", () => {
    expect(ip("203.0.113.7, unknown")).toBe("unknown");
    expect(ip("203.0.113.7, unknown", "198.51.100.4")).toBe("198.51.100.4");
    expect(ip("6.6.6.6, 2001:db8::1::2")).toBe("unknown");
  });

  it("falls back to the last entry when everything is internal", () => {
    expect(ip("127.0.0.1")).toBe("127.0.0.1");
    expect(ip("::1")).toBe("0:0:0:0::/64");
    expect(ip("10.0.0.1, 10.0.0.2", "10.0.0.3")).toBe("10.0.0.2");
  });

  it("answers unknown with no usable header", () => {
    expect(ip()).toBe("unknown");
    expect(ip("", "")).toBe("unknown");
    expect(ip("not-an-address")).toBe("unknown");
    expect(ip(undefined, "not-an-address")).toBe("unknown");
  });

  it("rejects malformed IPv4", () => {
    expect(ip("6.6.6.6, 203.0.113.256")).toBe("unknown");
    expect(ip("6.6.6.6, 203.0.113")).toBe("unknown");
  });
});

describe("clientIp", () => {
  it("reads the request's headers", () => {
    const request = new Request("http://localhost/api", {
      headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.7" },
    });
    expect(clientIp(request)).toBe("203.0.113.7");
  });
});
