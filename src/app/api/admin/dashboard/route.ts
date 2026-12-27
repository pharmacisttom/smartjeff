import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth-jwt";
import { AuthorizationService } from "@/server/services/authorization.service";
import { generateDailyExecutiveReport } from "@/lib/automation/daily-report";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });

  // Central Authorization Check
  const auth = await AuthorizationService.authorize({
    userId: session.sub,
    permission: "dashboard.read",
  });
  if (!auth.allowed) {
    return NextResponse.json({ error: auth.reason }, { status: 403 });
  }

  let executiveData;
  try {
    executiveData = await generateDailyExecutiveReport();
  } catch (err) {
    console.error("[DASHBOARD] Daily executive report unavailable:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json({ error: "DASHBOARD_DATA_UNAVAILABLE" }, { status: 503 });
  }

  // Security metrics are real counts; never substitute illustrative values.
  try {
    const [uCount, mfaCount, rCount, sCount, pCount] = await Promise.all([
      prisma.user.count({ where: { isActive: true } }),
      prisma.user.count({ where: { isActive: true, mfaEnabled: true } }),
      prisma.role.count({ where: { isActive: true } }),
      prisma.userSession.count({ where: { status: "ACTIVE" } }),
      prisma.accessRequest.count({ where: { status: "PENDING" } }),
    ]);
    const mfaCoveragePercent = uCount > 0 ? Math.round((mfaCount / uCount) * 100) : 0;
    return NextResponse.json({
      ...executiveData,
      security: {
        totalUsers: uCount,
        totalRoles: rCount,
        activeSessions: sCount,
        mfaCoveragePercent,
        pendingReviews: pCount,
      },
    });
  } catch (err) {
    console.error("[DASHBOARD] Security metrics unavailable:", err instanceof Error ? err.name : "Unknown");
    return NextResponse.json({ error: "DASHBOARD_SECURITY_METRICS_UNAVAILABLE" }, { status: 503 });
  }
}
