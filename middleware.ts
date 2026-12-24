import { CSRF_COOKIE, CSRF_HEADER } from "@/lib/auth/csrf";
import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "deriv_platform_session";

/** Reachable without a Deriv session. Admin still requires Bearer ADMIN_SECRET in the route. */
const PUBLIC_PREFIXES = [
  "/api/health",
  "/api/auth/login",
  "/api/auth/callback",
  "/api/auth/verify",
  "/api/auth/status",
  "/api/auth/pat",
  "/api/auth/env-bootstrap",
  "/api/admin",
  "/api/copy/providers",
  "/api/fx/rates",
  "/api/payments/agents",
  "/api/monitoring/report",
];

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

/** Served for every request while MAINTENANCE_MODE === "on". */
const MAINTENANCE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TradeCity — temporarily unavailable</title>
<style>
  :root { color-scheme: dark; }
  * { margin:0; padding:0; box-sizing:border-box; }
  body { min-height:100vh; display:flex; align-items:center; justify-content:center; background:#0b0e14; color:#e6e8eb; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; text-align:center; padding:24px; }
  .wrap { max-width:460px; }
  h1 { font-size:1.5rem; font-weight:600; letter-spacing:-0.01em; margin-bottom:12px; }
  p { font-size:1rem; line-height:1.6; color:#9aa4b2; }
  .dot { display:inline-block; width:8px; height:8px; border-radius:50%; background:#f5a623; margin-right:8px; vertical-align:middle; }
</style>
</head>
<body>
  <div class="wrap">
    <h1><span class="dot"></span>TradeCity is temporarily unavailable</h1>
    <p>We're carrying out some maintenance and will be back shortly. Thanks for your patience.</p>
  </div>
</body>
</html>
`;

function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function middleware(request: NextRequest) {
  if (process.env.MAINTENANCE_MODE === "on") {
    return new NextResponse(MAINTENANCE_HTML, {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Retry-After": "3600",
        "Cache-Control": "no-store",
      },
    });
  }

  const { pathname } = request.nextUrl;

  // The matcher covers all paths for maintenance mode; the session/CSRF
  // logic below was written for /api only and stays scoped to it.
  if (pathname !== "/api" && !pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  if (isPublic(pathname)) {
    return NextResponse.next();
  }

  const hasSession = request.cookies.has(SESSION_COOKIE);

  if (!hasSession) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/admin") &&
    MUTATING_METHODS.has(request.method)
  ) {
    const csrfCookie = request.cookies.get(CSRF_COOKIE)?.value;
    const csrfHeader = request.headers.get(CSRF_HEADER);
    if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
      return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/:path*"],
};
