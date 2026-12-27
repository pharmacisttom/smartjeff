import { AdminTopBar } from "@/components/layout/AdminTopBar";
import { Sidebar } from "@/components/layout/Sidebar";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/server-session";
import { getDefaultRouteForRole } from "@/lib/role-routing";

export default async function BackofficeAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (session.role === "EMPLOYEE" || session.type === "EMPLOYEE") {
    redirect(getDefaultRouteForRole(session.role));
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 font-sans">
      {/* Collapsible Desktop Sidebar */}
      <Sidebar />

      {/* Admin Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Sticky Admin TopBar with Home Button */}
        <AdminTopBar />

        {/* Page Content */}
        <main className="flex-1 p-4 md:p-6 w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
