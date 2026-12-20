import type { Metadata } from "next";
import { AccountForm } from "@/components/account-form";
import { PageHeader } from "@/components/page-header";
import { requirePageRole } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };

export default async function TrainerAccountPage() {
  const actor = await requirePageRole("trainer");
  return (
    <>
      <PageHeader title="Account" description="Your profile, invite code and directory listing." />
      <AccountForm profile={actor.profile} email={actor.email} />
    </>
  );
}
