import type { Metadata } from "next";
import { AccountForm } from "@/components/account-form";
import { PageHeader } from "@/components/page-header";
import { requirePageRole } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };

export default async function TraineeAccountPage() {
  const actor = await requirePageRole("trainee");
  return (
    <>
      <PageHeader title="Account" description="Your name and preferred units." />
      <AccountForm profile={actor.profile} email={actor.email} />
    </>
  );
}
