import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { BadgesExplorer } from "@/components/trainee/badges-explorer";
import { requirePageRole } from "@/lib/auth";
import { listBadges } from "@/lib/services/badges";

export const metadata: Metadata = { title: "Badges" };

/** The trainee's full badge wall, with a per-type summary and filter. Read-only. */
export default async function TraineeBadgesPage() {
  const actor = await requirePageRole("trainee");
  const badges = await listBadges(actor, actor.userId);

  return (
    <>
      <PageHeader
        title="Badges"
        description={badges.length ? `${badges.length} earned so far` : "Earn your first badge"}
      />
      <BadgesExplorer badges={badges} />
    </>
  );
}
