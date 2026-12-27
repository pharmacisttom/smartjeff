import { cookies } from "next/headers";
import { COOKIE_NAME, validateStoredSession, verifyToken, type SessionPayload } from "./auth-jwt";

/**
 * DB-backed session lookup for Server Components/Layouts. Complements the edge
 * middleware check so revoked sessions and permission changes take effect on
 * page navigation as well as API calls.
 */
export async function getServerSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  return validateStoredSession(verifyToken(token));
}
