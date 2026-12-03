// The shape of the letters a TV shows for the phone to type. Free of server
// imports, so the server that makes them and the screens that show and take
// them share one definition.

export const CONFIRM_CODE_LENGTH = 4;

/**
 * Letters only, so a phone keyboard can stay on letters; no I, L or O, which
 * are easy to misread across a room.
 */
export const CONFIRM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";
