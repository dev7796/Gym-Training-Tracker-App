"use client";

import { Copy, Users } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/** Shown when a trainer has no trainees yet: how someone joins their roster. */
export function RosterEmpty({ inviteCode, username }: { inviteCode: string | null; username: string }) {
  return (
    <EmptyState
      icon={Users}
      title="No trainees yet"
      description={`A trainee joins your roster by entering your invite code${inviteCode ? "" : ""} or your username (@${username}) when they sign up.`}
    >
      {inviteCode ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <code className="rounded-lg bg-muted px-4 py-2 font-mono text-lg tracking-widest">{inviteCode}</code>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(inviteCode);
              toast.success("Invite code copied");
            }}
          >
            <Copy /> Copy code
          </Button>
        </div>
      ) : null}
      <Button variant="secondary" size="sm" asChild>
        <Link href="/trainer/account">Account settings</Link>
      </Button>
    </EmptyState>
  );
}
