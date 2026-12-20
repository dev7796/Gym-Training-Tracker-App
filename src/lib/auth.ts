/**
 * Who is calling?
 *
 * The identity ALWAYS comes from the verified Supabase session (cookie or
 * bearer token), never from a field in the request. Every service function
 * takes an Actor, so a caller cannot pretend to be someone else.
 *
 *   getActor()            -> Actor | null         (no redirect)
 *   requireActor()        -> Actor, or throws 401 (server actions, API)
 *   requireTrainerActor() -> Actor, or throws 403
 *   requirePageRole(role) -> Actor, or redirects  (pages and layouts)
 */
import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { forbidden, unauthorized } from "./errors";
import { createBearerClient, createClient } from "./supabase/server";
import type { Profile, UserRole } from "./types";

export interface Actor {
  /** Runs every query as this user, under RLS. */
  supabase: SupabaseClient;
  userId: string;
  email: string | null;
  profile: Profile;
}

async function loadActor(supabase: SupabaseClient, accessToken?: string): Promise<Actor | null> {
  // getUser() asks Supabase Auth to verify the token. Do not swap this for
  // getSession(), which only decodes the cookie without checking it.
  const { data, error } = accessToken ? await supabase.auth.getUser(accessToken) : await supabase.auth.getUser();
  if (error || !data.user) return null;

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  if (!profile) return null;

  return { supabase, userId: data.user.id, email: data.user.email ?? null, profile: profile as Profile };
}

/** Cookie session. Cached for the length of one request. */
export const getActor = cache(async (): Promise<Actor | null> => {
  return loadActor(await createClient());
});

/** Bearer token (native app). Falls back to the cookie session. */
export async function getActorFromRequest(request: Request): Promise<Actor | null> {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) {
    const token = header.slice(7).trim();
    if (!token) return null;
    return loadActor(createBearerClient(token), token);
  }
  return getActor();
}

export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) throw unauthorized();
  return actor;
}

/** Throws unless the actor is a trainer. Call at the top of EVERY mutation. */
export function assertTrainer(actor: Actor): void {
  if (actor.profile.role !== "trainer") throw forbidden("Only trainers can do that.");
}

export async function requireTrainerActor(): Promise<Actor> {
  const actor = await requireActor();
  assertTrainer(actor);
  return actor;
}

export function homeFor(role: UserRole): string {
  return role === "trainer" ? "/trainer" : "/trainee";
}

/** For pages: sends visitors to /login and the wrong role to their own home. */
export async function requirePageRole(role?: UserRole): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  if (role && actor.profile.role !== role) redirect(homeFor(actor.profile.role));
  return actor;
}
