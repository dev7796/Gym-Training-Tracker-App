"use server";

/** Measurement actions. Trainer only. */
import { z } from "zod";
import { runAction } from "@/lib/action";
import * as measurements from "@/lib/services/measurements";
import type { ActionResult } from "@/lib/types";
import { idSchema, measurementSchema } from "@/lib/validation";

const PATHS = ["/trainer", "/trainee"];

/** Returns the saved row plus any badges it unlocked, so the UI can celebrate. */
export async function addMeasurementAction(input: unknown): Promise<ActionResult<measurements.MeasurementResult>> {
  return runAction(measurementSchema, input, measurements.addMeasurement, { trainerOnly: true, revalidate: PATHS });
}

export async function deleteMeasurementAction(input: unknown): Promise<ActionResult<void>> {
  return runAction(
    z.object({ measurementId: idSchema }),
    input,
    (actor, data) => measurements.deleteMeasurement(actor, data.measurementId),
    { trainerOnly: true, revalidate: PATHS },
  );
}
