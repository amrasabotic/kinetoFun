// The client address used to key rate limits and recorded on new sign-ins.
//
// Each proxy appends the address it received the request from to the right of
// X-Forwarded-For, so every entry left of the rightmost outside address was
// written by the client and cannot be trusted. Internal hops (loopback,
// private, link-local) are skipped, which covers a load balancer in front of
// nginx.
//
// The result is the real client address when nginx appends the header
// (`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for`), or when it
// sets `X-Real-IP $remote_addr` and does not pass the client's own
// X-Forwarded-For through. Next.js fills X-Forwarded-For with the peer address
// only when the header is missing, so with neither setting every request
// carries the proxy's own address and limits count per proxy. A proxy with
// public addresses in front of nginx (a CDN) needs nginx's real_ip module to
// restore the visitor's address; otherwise visitors share their edge's limits.

const UNKNOWN = "unknown";

function parseIPv4(text: string): number[] | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  const bytes: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    bytes.push(value);
  }
  return bytes;
}

function parseHexGroups(text: string): number[] | null {
  if (text === "") return [];
  const groups: number[] = [];
  for (const part of text.split(":")) {
    if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
    groups.push(parseInt(part, 16));
  }
  return groups;
}

/** The eight 16-bit groups of an IPv6 address, or null. */
function parseIPv6(value: string): number[] | null {
  // A zone id names an interface on one host and never identifies a client.
  let text = value.split("%")[0]!;
  if (!text.includes(":")) return null;

  // A dotted IPv4 tail (::ffff:203.0.113.7) fills the last two groups.
  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    const high = ((v4[0]! << 8) | v4[1]!).toString(16);
    const low = ((v4[2]! << 8) | v4[3]!).toString(16);
    text = `${text.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;
  const left = parseHexGroups(halves[0]!);
  const right = halves.length === 2 ? parseHexGroups(halves[1]!) : [];
  if (!left || !right) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

type Address = { version: 4; bytes: number[] } | { version: 6; groups: number[] };

function parseAddress(raw: string): Address | null {
  let text = raw.trim();
  // [2001:db8::1]:443 and 203.0.113.7:51234: some proxies record the port.
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(text);
  if (bracketed) text = bracketed[1]!;
  else if (/^[\d.]+:\d+$/.test(text)) text = text.slice(0, text.indexOf(":"));

  const v4 = parseIPv4(text);
  if (v4) return { version: 4, bytes: v4 };
  const v6 = parseIPv6(text);
  if (!v6) return null;

  // An IPv4-mapped IPv6 address is the IPv4 client itself.
  if (v6.slice(0, 5).every((g) => g === 0) && v6[5] === 0xffff) {
    return {
      version: 4,
      bytes: [v6[6]! >> 8, v6[6]! & 0xff, v6[7]! >> 8, v6[7]! & 0xff],
    };
  }
  return { version: 6, groups: v6 };
}

/** Loopback, private or link-local: an address of our own infrastructure. */
function isInternal(address: Address): boolean {
  if (address.version === 4) {
    const [a, b] = address.bytes as [number, number];
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }
  const g = address.groups;
  const loopback = g.slice(0, 7).every((x) => x === 0) && g[7] === 1;
  return loopback || (g[0]! & 0xfe00) === 0xfc00 || (g[0]! & 0xffc0) === 0xfe80;
}

/**
 * The key for an address. An IPv6 client is keyed by its /64 network, because
 * one home or server network can switch between addresses inside it at will.
 */
function format(address: Address): string {
  if (address.version === 4) return address.bytes.join(".");
  const prefix = address.groups.slice(0, 4).map((g) => g.toString(16)).join(":");
  return `${prefix}::/64`;
}

/**
 * Walk X-Forwarded-For from the right, skipping internal hops. The walk stops
 * at the first entry that is not an internal address: everything left of it
 * was written by the client. An entry that is not an address at all also
 * stops the walk rather than letting it reach the client's own entries.
 */
function rightmostOutside(entries: string[]): Address | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const address = parseAddress(entries[i]!);
    if (!address) return null;
    if (!isInternal(address)) return address;
  }
  return null;
}

export function clientIpFromHeaders(headers: Headers): string {
  const entries = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const realIp = parseAddress(headers.get("x-real-ip") ?? "");

  const outside = rightmostOutside(entries);
  if (outside) return format(outside);
  if (realIp && !isInternal(realIp)) return format(realIp);

  // Only internal hops (local development, or a proxy that sets neither
  // header). Unparsable values are never used as a key: a client could vary
  // them freely.
  const last = entries.length > 0 ? parseAddress(entries[entries.length - 1]!) : null;
  if (last) return format(last);
  if (realIp) return format(realIp);
  return UNKNOWN;
}

export function clientIp(request: Request): string {
  return clientIpFromHeaders(request.headers);
}
