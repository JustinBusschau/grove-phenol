import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
  type User,
} from './auth';

export type Navigate = (path: string) => void;

/**
 * Returns the signed-in user, redirecting to login when there is no token or
 * when the stored token has no matching user record. Pages can use the single
 * falsy return value to stop their initialisation effect.
 */
export function requireSession(push: Navigate): User | null {
  if (!isAuthenticated()) {
    push('/login');
    return null;
  }

  const user = getUser();
  if (!user) {
    logout();
    push(SESSION_EXPIRED_PATH);
    return null;
  }

  return user;
}
