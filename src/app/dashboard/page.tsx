import { redirect } from "next/navigation";
import { homeFor, requirePageRole } from "@/lib/auth";

/** /dashboard sends each person to the right home: /trainer or /trainee. */
export default async function DashboardRedirect() {
  const actor = await requirePageRole();
  redirect(homeFor(actor.profile.role));
}
