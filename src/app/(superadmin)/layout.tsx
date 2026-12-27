import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/server-session";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session) redirect("/login");

  // Do not use the broad legacy "ADMIN implies superadmin" fallback here.
  // Require an explicit SUPER_ADMIN / BREAK_GLASS_ADMIN role assignment
  // (or the legacy SUPERADMIN user role) for the operator console.
  const legacySuperAdmin = ["SUPERADMIN", "SUPER_ADMIN"].includes(session.role);
  const assignment = legacySuperAdmin
    ? true
    : await prisma.userRoleAssignment.findFirst({
        where: {
          userId: session.sub,
          status: "ACTIVE",
          role: { code: { in: ["SUPER_ADMIN", "BREAK_GLASS_ADMIN"] } },
          OR: [{ endAt: null }, { endAt: { gte: new Date() } }],
        },
        select: { id: true },
      });
  if (!assignment) redirect("/access-denied");

  return <>{children}</>;
}
