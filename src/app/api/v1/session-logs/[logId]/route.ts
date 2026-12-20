/** DELETE /api/v1/session-logs/:logId — trainer: remove a wrongly logged set. */
import { apiRoute, preflight } from "@/lib/http";
import { deleteLog } from "@/lib/services/sessions";
import { idSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const DELETE = apiRoute<{ logId: string }>(
  async ({ actor, params }) => {
    await deleteLog(actor, idSchema.parse(params.logId));
  },
  { auth: "trainer" },
);
