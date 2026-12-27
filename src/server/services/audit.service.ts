import { prisma } from "@/lib/prisma";
import { DlpService, type LogIntegrityReport } from "./dlp.service";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

const GENESIS_AUDIT_HASH = "GENESIS_SMARTJEFF_AUDIT_LOG_2026";

function isRetryableTransactionError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "P2034" || code === "P2028";
}

export class AuditService {
  /**
   * Extract client IP address from request headers
   */
  static getClientIp(req: Request): string {
    const forwarded = req.headers.get("x-forwarded-for");
    if (forwarded) {
      return forwarded.split(",")[0].trim();
    }
    const realIp = req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip");
    if (realIp) {
      return realIp.trim();
    }
    return "127.0.0.1";
  }

  /**
   * Log user action with DLP sanitization, client IP, and cryptographic anti-tamper signature
   */
  static async log(options: {
    userId?: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    metadata?: any;
    req?: Request;
  }) {
    const ipAddress = options.req ? this.getClientIp(options.req) : "127.0.0.1";

    // 1. DLP Sanitization: Strip passwords, tokens, and mask Thai IDs / Bank accounts
    const sanitizedMetadata = options.metadata ? DlpService.sanitize(options.metadata) : {};

    // 2. Append inside a serializable transaction. The signature is computed
    // over the ID and timestamp that are actually persisted, so verification
    // reconstructs the same payload. Deadlocks are retried by re-reading head.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await prisma.$transaction(
          async (tx) => {
            const lastLog = await tx.auditLog.findFirst({
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              select: { metadata: true },
            });

            let previousHash = GENESIS_AUDIT_HASH;
            if (lastLog?.metadata) {
              try {
                const parsed = JSON.parse(lastLog.metadata);
                if (typeof parsed._dlpSignature === "string" && parsed._dlpSignature) {
                  previousHash = parsed._dlpSignature;
                }
              } catch {
                // An unsigned/corrupt legacy row will fail verification rather than be hidden.
              }
            }

            const logId = `aud_${randomUUID()}`;
            const now = new Date();
            const unsignedMetadata = JSON.stringify(sanitizedMetadata);
            const signature = DlpService.computeLogHash(
              {
                id: logId,
                userId: options.userId || null,
                action: options.action,
                entity: options.entity,
                entityId: options.entityId || null,
                metadata: unsignedMetadata,
                ipAddress,
                createdAt: now,
              },
              previousHash
            );
            const payloadWithIntegrity = {
              ...sanitizedMetadata,
              _dlpSignature: signature,
              _prevHash: previousHash,
              _dlpProtected: true,
              _signedAt: now.toISOString(),
            };

            return tx.auditLog.create({
              data: {
                id: logId,
                createdAt: now,
                userId: options.userId || null,
                action: options.action,
                entity: options.entity,
                entityId: options.entityId || null,
                metadata: JSON.stringify(payloadWithIntegrity),
                ipAddress,
              },
            });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            timeout: 10_000,
            maxWait: 5_000,
          }
        );
      } catch (error) {
        if (isRetryableTransactionError(error) && attempt < 2) continue;
        throw error;
      }
    }
    throw new Error("AUDIT_APPEND_FAILED");
  }

  /**
   * Get audit log history for admin review
   */
  static async getLogs(limit = 50) {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return logs.map((l) => {
      let parsed = null;
      if (l.metadata) {
        try {
          parsed = JSON.parse(l.metadata);
        } catch {
          parsed = l.metadata;
        }
      }

      return {
        ...l,
        metadataObj: parsed,
        isDlpProtected: parsed?._dlpProtected ?? false,
        signature: parsed?._dlpSignature ?? null,
      };
    });
  }

  /**
   * Verify cryptographic integrity of all or recent audit logs (Anti-Tampering Verification)
   */
  static async verifyIntegrity(_legacyLimit?: number): Promise<LogIntegrityReport> {
    const rawLogs = await prisma.auditLog.findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });

    const chainLogs = rawLogs.map((log) => ({
      id: log.id,
      userId: log.userId,
      action: log.action,
      entity: log.entity,
      entityId: log.entityId,
      metadata: log.metadata,
      ipAddress: log.ipAddress,
      createdAt: log.createdAt,
    }));

    return DlpService.verifyLogChain(chainLogs);
  }
}
