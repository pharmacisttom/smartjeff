import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { EDGE_COOKIE_NAME, verifyTokenAtEdge } from "@/lib/auth-edge";
import { getDefaultRouteForRole } from "@/lib/role-routing";

const PUBLIC_PATHS = [
  "/login",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/session",
  "/api/auth/debug-session",
  "/api/ping",
  "/api/ready",
  "/api/v1/employees",
  "/_next",
  "/favicon",
  "/manifest",
  "/offline",
  "/about-developer",
  "/sw.js",
  "/workbox",
];

// Top-level routes rendered by the (admin) route group plus /admin and the
// operator-only console. EMPLOYEE sessions must not reach these pages.
const EMPLOYEE_FORBIDDEN_PREFIXES = [
  "/admin",
  "/api/admin",
  "/api/security",
  "/superadmin",
  "/settings",
  "/support",
  "/roi",
  "/documents",
  "/operations",
  "/expenses",
  "/compliance",
  "/alerts",
  "/engagement",
  "/training",
  "/reports",
  "/vendor",
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow public paths
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/")) || pathname === "/favicon.ico" || pathname === "/manifest.json") {
    return NextResponse.next();
  }

  // Verify JWT token
  const token = req.cookies.get(EDGE_COOKIE_NAME)?.value;

  if (process.env.NODE_ENV !== "production") {
    console.log("[AUTH DEBUG]", {
      pathname,
      hasCookie: Boolean(token),
    });
  }

  if (!token) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const session = await verifyTokenAtEdge(token);

  if (process.env.NODE_ENV !== "production") {
    console.log("[AUTH DEBUG VERIFIED]", {
      pathname,
      verified: Boolean(session),
      sub: session?.sub,
      role: session?.role,
    });
  }

  if (!session) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("from", pathname);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete(EDGE_COOKIE_NAME);
    return response;
  }

  // Route protection: admin paths require management / non-employee roles
  const isEmployeeOnly = session.role === "EMPLOYEE" || session.type === "EMPLOYEE";
  if (isEmployeeOnly && EMPLOYEE_FORBIDDEN_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    return NextResponse.redirect(new URL(getDefaultRouteForRole(session.role), req.url));
  }

  // Inject session info into request headers for server components
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-session-sub", session.sub);
  requestHeaders.set("x-session-role", session.role);
  requestHeaders.set("x-session-type", session.type);

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|workbox).*)"],
};
