/**
 * PATCH /api/v1/roster/:linkId  { decision: "active" | "declined" | "archived" }
 * Trainer: approve / onboard, decline or archive a trainee.
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { respondToLink } from "@/lib/services/roster";
import { linkDecisionSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const PATCH = apiRoute<{ linkId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return respondToLink(actor, linkDecisionSchema.parse({ ...body, linkId: params.linkId }));
  },
  { auth: "trainer" },
);
