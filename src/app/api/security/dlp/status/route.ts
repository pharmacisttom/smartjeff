import { requireRole } from "@/lib/auth-jwt";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuditService } from "@/server/services/audit.service";
import { DlpService } from "@/server/services/dlp.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["ADMIN", "SUPERADMIN"]);
  if ("error" in auth) return auth.error;
  try {
    // 1. Count logs and recent activity
    const totalLogs = await prisma.auditLog.count().catch(() => 0);
    
    // 2. Count DLP-protected logs
    const recentLogs = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
    }).catch(() => []);

    const dlpProtectedCount = recentLogs.filter((l) => {
      try {
        const meta = l.metadata ? JSON.parse(l.metadata) : {};
        return Boolean(meta._dlpProtected);
      } catch {
        return false;
      }
    }).length;

    // 3. Verify cryptographic integrity
    const integrityReport = await AuditService.verifyIntegrity().catch(() => ({
      isValid: false,
      totalLogsChecked: 0,
      reason: "VERIFICATION_UNAVAILABLE",
      checkedAt: new Date().toISOString(),
    }));

    // 4. Return DLP status
    return NextResponse.json({
      status: "ACTIVE",
      engine: "SmartJeff DLP & Tamper-Proof Audit Chain v2.0",
      stats: {
        totalAuditLogs: totalLogs,
        recentInspected: recentLogs.length,
        dlpProtectedRecent: dlpProtectedCount,
        integrityStatus: integrityReport.reason === "VERIFICATION_UNAVAILABLE"
          ? "VERIFICATION_UNAVAILABLE"
          : integrityReport.isValid
            ? "VERIFIED_SECURE"
            : "INTEGRITY_BREACH",
        integrityReport,
      },
      policies: [
        { id: "POL-001", name: "Thai Citizen ID Redaction", target: "13-digit National ID", action: "MASK", pattern: "1-1002-*****-89-1", status: "ENFORCED" },
        { id: "POL-002", name: "Bank Account Masking", target: "10-12 digit Bank Accounts", action: "MASK", pattern: "123-x-xxxxx-0", status: "ENFORCED" },
        { id: "POL-003", name: "Credential & Secret Redaction", target: "Passwords, Tokens, MFA Keys", action: "REDACT", pattern: "[REDACTED_BY_DLP]", status: "ENFORCED" },
        { id: "POL-004", name: "Audit Log Anti-Tampering Chain", target: "HMAC-SHA256 Hash Chaining", action: "SIGN", pattern: "64-char Hex Digest", status: "ENFORCED" },
        { id: "POL-005", name: "Forensic Watermarking", target: "Bulk Exports (>50 records)", action: "WATERMARK", pattern: "CONFIDENTIAL | TRACE-ID", status: "ENFORCED" },
      ],
      // No incident id is returned until incidents are backed by persisted audit events.
      recentIncidents: [],
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: "Failed to retrieve DLP status", details: error.message },
      { status: 500 }
    );
  }
}
