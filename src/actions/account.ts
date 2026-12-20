"use server";

/** Things any signed-in user does to their own account: notifications and profile. */
import { z } from "zod";
import { runAction } from "@/lib/action";
import { fromDbError } from "@/lib/errors";
import * as notifications from "@/lib/services/notifications";
import type { ActionResult, AppNotification, Profile } from "@/lib/types";
import { idSchema, profileUpdateSchema } from "@/lib/validation";

const PATHS = ["/trainer", "/trainee"];

export async function listNotificationsAction(): Promise<ActionResult<AppNotification[]>> {
  return runAction(z.undefined(), undefined, (actor) => notifications.listNotifications(actor, { limit: 30 }));
}

/** Marks one notification read, or all of them when notificationId is left out. */
export async function markNotificationsReadAction(input: unknown): Promise<ActionResult<void>> {
  return runAction(
    z.object({ notificationId: idSchema.optional() }),
    input ?? {},
    (actor, data) => notifications.markRead(actor, data.notificationId),
    { revalidate: PATHS },
  );
}

export async function deleteNotificationAction(input: unknown): Promise<ActionResult<void>> {
  return runAction(
    z.object({ notificationId: idSchema }),
    input,
    (actor, data) => notifications.deleteNotification(actor, data.notificationId),
    { revalidate: PATHS },
  );
}

/** Name, bio, directory listing and units. Role and username cannot be changed. */
export async function updateProfileAction(input: unknown): Promise<ActionResult<Profile>> {
  return runAction(
    profileUpdateSchema,
    input,
    async (actor, data) => {
      const { data: profile, error } = await actor.supabase
        .from("profiles")
        .update({
          full_name: data.fullName,
          bio: data.bio ?? null,
          specialties: data.specialties ?? null,
          ...(data.isPublic === undefined ? {} : { is_public: data.isPublic }),
          ...(data.unitSystem === undefined ? {} : { unit_system: data.unitSystem }),
        })
        .eq("id", actor.userId) // own row only; RLS enforces the same
        .select("*")
        .single();
      if (error) throw fromDbError(error);
      return profile as Profile;
    },
    { revalidate: PATHS },
  );
}
