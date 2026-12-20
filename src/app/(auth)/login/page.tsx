import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  // Accept only a same-site path such as /trainer/..., never a full URL.
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : undefined;
  return <LoginForm next={safeNext} linkError={error === "link"} />;
}
