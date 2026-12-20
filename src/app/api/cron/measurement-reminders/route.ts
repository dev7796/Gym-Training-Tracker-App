/**
 * GET /api/cron/measurement-reminders
 * Called once a day by Vercel Cron (see vercel.json).
 *
 * Finds active trainees whose last measurement is 14+ days old, creates
 * the in-app notifications (in the database function), then emails each
 * trainer. Safe to call twice: the function skips anyone already reminded.
 *
 * Auth: Vercel sends "Authorization: Bearer $CRON_SECRET". Without a
 * configured secret this route refuses everything (fails closed).
 */
import { timingSafeEqual } from "node:crypto";
import { measurementDueEmail, sendEmail } from "@/lib/email";
import { serverEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isAuthorized(request: Request): boolean {
  const secret = serverEnv.cronSecret;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

interface ReminderRow {
  trainer_id: string;
  trainee_id: string;
  trainee_name: string;
  days_since: number;
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: { message: "Unauthorized" } }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("create_measurement_reminders");
  if (error) {
    console.error("[cron] create_measurement_reminders failed", error.code, error.message);
    return Response.json({ error: { message: "Reminder job failed" } }, { status: 500 });
  }

  const rows = (data ?? []) as ReminderRow[];
  let emailed = 0;

  // One auth lookup per trainer, not per trainee.
  const emails = new Map<string, string | null>();
  for (const row of rows) {
    if (!emails.has(row.trainer_id)) {
      const { data: trainer } = await admin.auth.admin.getUserById(row.trainer_id);
      emails.set(row.trainer_id, trainer.user?.email ?? null);
    }
    const to = emails.get(row.trainer_id);
    if (to && (await sendEmail(measurementDueEmail(to, row.trainee_name, row.days_since)))) emailed += 1;
  }

  return Response.json(
    { data: { reminders: rows.length, emailed } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
