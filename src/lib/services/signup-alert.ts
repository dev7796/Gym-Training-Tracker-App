/**
 * Emails a trainer when a new trainee asks to join their roster.
 * (The in-app notification is created by a database trigger; this is the
 * email half.)
 *
 * Uses the service-role client for one reason: a trainer's email address
 * lives in auth.users, which no browser role can read. The trainee id
 * comes from Supabase's own sign-up response, never from the request body.
 */
import "server-only";
import { sendEmail, trainerSignupEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export async function alertTrainerOfSignup(traineeUserId: string): Promise<void> {
  try {
    const admin = createAdminClient();

    const { data: link } = await admin
      .from("trainer_trainee_links")
      .select("trainer_id")
      .eq("trainee_id", traineeUserId)
      .eq("status", "pending")
      .maybeSingle();
    if (!link) return;

    const [{ data: trainee }, { data: trainer }] = await Promise.all([
      admin.from("profiles").select("full_name").eq("id", traineeUserId).maybeSingle(),
      admin.auth.admin.getUserById(link.trainer_id),
    ]);
    const email = trainer.user?.email;
    if (!email || !trainee) return;

    await sendEmail(trainerSignupEmail(email, trainee.full_name));
  } catch (error) {
    // Never let an email problem break a sign-up.
    console.error("[signup-alert] failed", error);
  }
}
