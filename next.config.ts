import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Next.js, the theme script and toasts need inline scripts and styles; the
// hand tracker on TV pages compiles WebAssembly. The dev server also needs
// eval and its websocket for hot reload.
const PAGE_CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://d7wjuxz4ghmly.cloudfront.net",
  "media-src 'self' blob:",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// Game files are built by their own authors and still load a few outside
// files, so only framing, plugins and the base URL are enforced for them.
const GAME_FILE_CSP = ["frame-ancestors 'self'", "object-src 'none'", "base-uri 'self'"].join("; ");

// Reports what an enforced game policy would block, without blocking it.
// frame-ancestors is not allowed in a report-only policy; GAME_FILE_CSP enforces it.
const GAME_FILE_CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.tailwindcss.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://flagcdn.com",
  "media-src 'self' blob: data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

// Games are framed by our own play pages, so SAMEORIGIN rather than DENY.
// HSTS has no includeSubDomains: other subdomains of the site are not ours to
// promise HTTPS for. Browsers ignore it over plain http.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "d7wjuxz4ghmly.cloudfront.net",
        pathname: "/game-covers/**",
      },
    ],
  },
  // For the same header key, a later rule wins over an earlier one. Header
  // values must not contain a parameter name such as :path, because Next.js
  // substitutes matched parameters into them.
  async headers() {
    return [
      {
        // Hand-tracking runtime and model. Both live under versioned paths
        // (tasks-vision-<version>/, *-v1.task), so a TV can keep them for good
        // and only downloads ~40 MB again when a version actually changes.
        source: "/mediapipe/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
      {
        // Pages: everything except build assets and API answers.
        source: "/((?!_next/|api/).*)",
        headers: [{ key: "Content-Security-Policy", value: PAGE_CSP }],
      },
      {
        // Files inside a game's folder. The play page (/games/<id>/play) and
        // the game page (/games/<id>) are site pages and keep PAGE_CSP.
        source: "/games/:slug/:rest((?!play$).+)",
        headers: [
          { key: "Content-Security-Policy", value: GAME_FILE_CSP },
          { key: "Content-Security-Policy-Report-Only", value: GAME_FILE_CSP_REPORT_ONLY },
        ],
      },
    ];
  },
};

export default nextConfig;
