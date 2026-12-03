// Chooses how the database connection checks the server certificate.
//
// An Amazon RDS endpoint is verified against the committed RDS CA bundle. TLS
// parameters in the URL replace the ssl option given in code (the driver merges
// the parsed URL last), so a URL that carries them is left to the driver. Any
// other host keeps unverified TLS.

export type TlsChoice = "verify-rds" | "from-url" | "unverified";

const RDS_HOST_SUFFIX = ".rds.amazonaws.com";
const URL_TLS_PARAMS = ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert"];

export function chooseTls(databaseUrl: string): TlsChoice {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return "unverified";
  }
  if (URL_TLS_PARAMS.some((param) => url.searchParams.has(param))) return "from-url";
  return url.hostname.toLowerCase().endsWith(RDS_HOST_SUFFIX)
    ? "verify-rds"
    : "unverified";
}
