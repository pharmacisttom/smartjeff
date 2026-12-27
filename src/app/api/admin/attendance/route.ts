import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth-jwt";
import { AttendanceService } from "@/server/services/attendance.service";
import { prisma } from "@/lib/prisma";

const GLOBAL_ROLES = ["SUPERADMIN", "ADMIN", "HR", "OPERATIONS"];
const SITE_ROLES = ["SUPERVISOR", "SITE_SUPERVISOR", "SITE_MANAGER"];
const ROLES = [...GLOBAL_ROLES, ...SITE_ROLES];

async function siteScopeFor(userId: string, role: string): Promise<string | null | undefined> {
  if (GLOBAL_ROLES.includes(role)) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { employee: { select: { siteId: true } } },
  });
  return user?.employee?.siteId;
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ROLES); if ("error" in auth) return auth.error;
  try {
    const siteScope = await siteScopeFor(auth.session.sub, auth.session.role);
    if (siteScope === undefined) return NextResponse.json({ error: "SITE_SCOPE_REQUIRED" }, { status: 403 });
    const attendances = await AttendanceService.getAttendanceLogs({
      siteId: siteScope || req.nextUrl.searchParams.get("siteId"),
      status: req.nextUrl.searchParams.get("status"),
      dateStr: req.nextUrl.searchParams.get("date"),
    });
    return NextResponse.json({ attendances });
  } catch {
    return NextResponse.json({ error: "ATTENDANCE_QUERY_FAILED" }, { status: 500 });
  }
}
export async function PUT(req: NextRequest) {
  const auth = await requireRole(req, ROLES); if ("error" in auth) return auth.error;
  try {
    const body = await req.json();
    if (!Array.isArray(body.ids) || !body.ids.length || !body.ids.every((id: unknown) => typeof id === "string") ||
        !["APPROVE", "REJECT"].includes(body.action)) {
      return NextResponse.json({ error: "INVALID_APPROVAL_REQUEST" }, { status: 400 });
    }
    const siteScope = await siteScopeFor(auth.session.sub, auth.session.role);
    if (siteScope === undefined) return NextResponse.json({ error: "SITE_SCOPE_REQUIRED" }, { status: 403 });
    if (siteScope) {
      const allowedCount = await prisma.attendance.count({
        where: { id: { in: body.ids }, employee: { siteId: siteScope } },
      });
      if (allowedCount !== body.ids.length) {
        return NextResponse.json({ error: "OUT_OF_SITE_SCOPE" }, { status: 403 });
      }
    }
    const updated = await AttendanceService.approveOrReject(body.ids, body.action, auth.session.sub, siteScope);
    return NextResponse.json({ success: true, updated: updated.count });
  } catch {
    return NextResponse.json({ error: "ATTENDANCE_UPDATE_FAILED" }, { status: 500 });
  }
}
