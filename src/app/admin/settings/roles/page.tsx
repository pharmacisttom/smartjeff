import { redirect } from "next/navigation";

export default function RoleSettingsPage() {
  redirect("/admin/security/roles");
}
