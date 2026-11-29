/** Account input rules — shared by the forms, the API and `npm run user`. Keep it simple. */
export const MIN_USERNAME = 3;
export const MAX_USERNAME = 32;
export const MIN_PASSWORD = 3;

/** Usernames are trimmed and case-insensitive ("Yos" and "yos" are the same account). */
export const normalizeUsername = (name: string) => name.trim().toLowerCase();

export function usernameError(name: string): string | null {
  const n = normalizeUsername(name);
  if (n.length < MIN_USERNAME) return `Username must be at least ${MIN_USERNAME} characters.`;
  if (n.length > MAX_USERNAME) return `Username can be at most ${MAX_USERNAME} characters.`;
  return null;
}

export function passwordError(value: string): string | null {
  return value.length < MIN_PASSWORD ? `Password must be at least ${MIN_PASSWORD} characters.` : null;
}
