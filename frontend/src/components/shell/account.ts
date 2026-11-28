/** Who is using the app, as the shell needs it. Built from `useSession()` in StudentApp. */
export interface ShellAccount {
  isAuthenticated: boolean;
  name?: string;
  email?: string;
  /** 'student', 'ta', 'admin' or 'test_full', from /auth/me. Missing for guests. */
  role?: string;
  onSignIn: () => void;
  onSignOut: () => void;
}

/** "Jordan Reyes" -> "JR"; "jr@uni.edu" -> "J"; nothing -> "?" */
export const initialsFor = (name?: string, email?: string): string => {
  const source = (name || email || '').trim();
  if (!source) {
    return '?';
  }
  if (!name) {
    return source[0].toUpperCase();
  }
  const words = source.split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0][0];
  return letters.toUpperCase();
};

/** Plain-word names for the roles the server sends. */
const ROLE_LABELS: Record<string, string> = {
  student: 'Student',
  ta: 'Teaching assistant',
  admin: 'Admin',
  test_full: 'Test account',
};

/** "ta" -> "Teaching assistant". Unknown or missing roles read as Student, the least-privileged one. */
export const roleLabel = (role?: string): string => ROLE_LABELS[role ?? ''] ?? 'Student';

/**
 * Whether to show a link to the admin area. This only hides a link: the
 * server checks the role on every admin request regardless.
 */
export const canOpenAdmin = (role?: string): boolean => role === 'admin' || role === 'ta';
