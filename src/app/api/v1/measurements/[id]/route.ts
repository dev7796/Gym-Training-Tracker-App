/** DELETE /api/v1/measurements/:id — trainer only. */
import { apiRoute, preflight } from "@/lib/http";
import { deleteMeasurement } from "@/lib/services/measurements";
import { idSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const DELETE = apiRoute<{ id: string }>(
  async ({ actor, params }) => {
    await deleteMeasurement(actor, idSchema.parse(params.id));
  },
  { auth: "trainer" },
);
