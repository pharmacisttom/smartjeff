import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateProductionEnvironment } from "@/lib/production-env";

export const dynamic = "force-dynamic";

/**
 * Readiness, not liveness: report a 503 when the application cannot verify its
 * production contract or reach the database. Details stay server-side; callers
 * receive only component status.
 */
export async function GET() {
  const configIssues =
    process.env.NODE_ENV === "production"
      ? validateProductionEnvironment(process.env)
      : [];
  let databaseUp = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseUp = true;
  } catch {
    databaseUp = false;
  }

  const ready = databaseUp && configIssues.length === 0;
  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      database: databaseUp ? "up" : "down",
      configuration: configIssues.length ? "invalid" : "ok",
      issues: configIssues,
      checkedAt: new Date().toISOString(),
    },
    {
      status: ready ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}

export async function HEAD() {
  const response = await GET();
  return new NextResponse(null, {
    status: response.status,
    headers: response.headers,
  });
}
