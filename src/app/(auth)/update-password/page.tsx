import type { Metadata } from "next";
import { PasswordForms } from "../password-forms";

export const metadata: Metadata = { title: "Choose a new password" };

/** Reached from the reset email, after /auth/confirm has signed the person in. */
export default function UpdatePasswordPage() {
  return <PasswordForms mode="update" />;
}
