// The public origin used to build absolute links that leave the app (password
// reset mail, the TV pairing QR). Request headers are attacker-controlled, so
// in production the origin comes only from configuration or the fixed default.

export const DEFAULT_SITE_ORIGIN = "https://kineto.fun";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname);
}

/** 10/8, 172.16/12 and 192.168/16. The URL parser has already normalised the host. */
function isPrivateLanIPv4(hostname: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const [a, b, c, d] = match.slice(1).map(Number);
  if ([a, b, c, d].some((part) => part > 255)) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** The origin of a configured address, or null when it is not usable. */
function configuredOrigin(value: string): string | null {
  const url = parseUrl(value);
  if (!url) return null;
  if (url.protocol === "https:") return url.origin;
  if (url.protocol === "http:" && isLoopbackHost(url.hostname)) return url.origin;
  return null;
}

export interface SiteOriginInput {
  /** Value of the configured public address, if any. */
  configured?: string | null;
  /** URL the server was reached on (`request.url`). */
  requestUrl: string;
  production: boolean;
  /** Called when a configured value is present but unusable. */
  onInvalidConfigured?: (value: string) => void;
}

export function resolveSiteOrigin(input: SiteOriginInput): string {
  const configured = input.configured?.trim();
  if (configured) {
    const origin = configuredOrigin(configured);
    if (origin) return origin;
    input.onInvalidConfigured?.(configured);
  }

  if (input.production) return DEFAULT_SITE_ORIGIN;

  // Development only: the address the dev server was reached on, so a phone on
  // the local network can open the link. Any other host is not trusted.
  const request = parseUrl(input.requestUrl);
  if (request && (isLoopbackHost(request.hostname) || isPrivateLanIPv4(request.hostname))) {
    return request.origin;
  }
  return DEFAULT_SITE_ORIGIN;
}

/**
 * The address the development server was reached on. `request.url` is built
 * from the server's own bind address (localhost, or 0.0.0.0 with `-H 0.0.0.0`),
 * not from what the client typed, so a phone on the local network would get an
 * unreachable link. The Host header carries the address the phone used; it is
 * only ever judged by the loopback and private-network check above.
 */
export function developmentRequestUrl(requestUrl: string, hostHeader: string | null): string {
  const host = hostHeader?.trim();
  if (!host) return requestUrl;
  const url = parseUrl(requestUrl);
  if (!url) return requestUrl;
  return `${url.protocol}//${host}`;
}

const warnedValues = new Set<string>();

/** The site origin for the current request, read from the environment. */
export function siteOrigin(request: Request): string {
  const production = process.env.NODE_ENV === "production";
  return resolveSiteOrigin({
    // Referenced literally so the build can inline it; the rules above hold
    // whether the value is fixed at build time or read at run time.
    configured: process.env.NEXT_PUBLIC_APP_URL,
    // Request headers are read only outside production.
    requestUrl: production
      ? request.url
      : developmentRequestUrl(request.url, request.headers.get("host")),
    production,
    onInvalidConfigured: (value) => {
      if (warnedValues.has(value)) return;
      warnedValues.add(value);
      console.warn(
        "[config] NEXT_PUBLIC_APP_URL is not an absolute https address (or http on a loopback host); ignoring it.",
      );
    },
  });
}
