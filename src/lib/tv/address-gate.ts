// Chooses the per-address rate-limit bucket for a pairing request.
//
// A request is counted in the credentialed bucket only after its credential has
// been proven. Anything else (no credential, a wrong secret, an unknown code)
// goes to a separate failure bucket that real units never use, so junk traffic
// from an address, or from an address forged in a proxy header, cannot use up
// the budget of the units behind it.

import { TV_LIMITS, type TvLimit } from "./limits";

export type TvRoute = "poll" | "claim" | "leave";

export interface AddressGate {
  key: string;
  limit: TvLimit;
}

export function addressGate(route: TvRoute, ip: string, authenticated: boolean): AddressGate {
  switch (route) {
    case "poll":
      return authenticated
        ? { key: `tv-poll:ip:${ip}`, limit: TV_LIMITS.pollIp }
        : { key: `tv-poll-anon:ip:${ip}`, limit: TV_LIMITS.pollAnonymousIp };
    case "claim":
      return authenticated
        ? { key: `tv-claim:ip:${ip}`, limit: TV_LIMITS.claimIp }
        : { key: `tv-claim-fail:ip:${ip}`, limit: TV_LIMITS.claimFailureIp };
    case "leave":
      return authenticated
        ? { key: `tv-leave:ip:${ip}`, limit: TV_LIMITS.leaveIp }
        : { key: `tv-leave-fail:ip:${ip}`, limit: TV_LIMITS.leaveFailureIp };
  }
}
