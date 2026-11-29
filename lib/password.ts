import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Password hashing (scrypt). Plain module — no Next.js imports — so the
 * `npm run user` script can use it too.
 * Format: scrypt:<N>:<r>:<p>:<saltB64>:<hashB64>
 */
const N = 16384, R = 8, P = 1, KEYLEN = 64;
const UNICODE_FORM = "NFKC"; // so the same password typed on different devices hashes the same
export const MIN_PASSWORD_LENGTH = 12;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize(UNICODE_FORM), salt, KEYLEN, { N, r: R, p: P });
  return `scrypt:${N}:${R}:${P}:${salt.toString("base64")}:${hash.toString("base64")}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  const [scheme, n, r, p, saltB64, hashB64] = stored.split(":");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = scryptSync(password.normalize(UNICODE_FORM), Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: 256 * 1024 * 1024,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Used for unknown usernames so a login takes the same time whether or not the user exists.
export const DUMMY_HASH = hashPassword(randomBytes(16).toString("hex"));
