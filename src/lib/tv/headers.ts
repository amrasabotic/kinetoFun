// Header names shared by the pairing API and the TV client. Kept free of server
// imports so the client bundle can use it.

/** Carried by units paired before the secret moved into a cookie. */
export const TV_SECRET_HEADER = "x-tv-secret";

/** Response header telling the TV which credential the server accepted. */
export const TV_AUTH_HEADER = "x-tv-auth";
