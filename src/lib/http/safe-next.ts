// A `next` value from the address bar, made safe to navigate to. Only a path on
// this site is kept; anything a browser could read as another site (`//host`,
// `/\host`, a scheme, or whitespace and control characters that browsers strip
// before parsing) becomes `/`.

const BASE = "https://app.invalid";
const UNSAFE_CHARACTER = /[\s\u0000-\u001f\u007f-\u009f\\]/;

export function safeNextPath(raw: string | null | undefined): string {
  if (typeof raw !== "string" || !raw.startsWith("/")) return "/";
  if (raw[1] === "/" || UNSAFE_CHARACTER.test(raw)) return "/";
  try {
    if (new URL(raw, BASE).origin !== BASE) return "/";
  } catch {
    return "/";
  }
  return raw;
}
