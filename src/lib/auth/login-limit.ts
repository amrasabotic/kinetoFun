// Shared by the login route, which counts sign-in attempts per email, and the
// password reset, which clears that count once a new password is set.

export function loginEmailLimitKey(email: string): string {
  return `login:email:${email.toLowerCase()}`;
}
