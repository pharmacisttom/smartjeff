import { requireRole } from "@/lib/auth-jwt";
import { NextRequest, NextResponse } from "next/server";
import { AuditService } from "@/server/services/audit.service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["ADMIN", "SUPERADMIN"]);
  if ("error" in auth) return auth.error;
  try {
    const report = await AuditService.verifyIntegrity();

    return NextResponse.json({
      success: true,
      report,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "VERIFICATION_FAILED" },
      { status: 500 }
    );
  }
}
