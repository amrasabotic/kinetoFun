// Which presented TV secret, if any, proves ownership of a pairing session.
//
// The secret travels in an httpOnly cookie. Units paired before the cookie
// existed still hold it in browser storage and send it as a header, so both
// are accepted; the cookie is tried first.

import { verifyTvSecret } from "./pairing";

export type TvAuthVia = "cookie" | "header";

export interface TvCredential {
  via: TvAuthVia;
  secret: string;
}

export function pickTvCredential(input: {
  cookie?: string | null;
  header?: string | null;
  secretHash: string | null | undefined;
}): TvCredential | null {
  if (verifyTvSecret(input.cookie, input.secretHash)) {
    return { via: "cookie", secret: input.cookie as string };
  }
  if (verifyTvSecret(input.header, input.secretHash)) {
    return { via: "header", secret: input.header as string };
  }
  return null;
}
