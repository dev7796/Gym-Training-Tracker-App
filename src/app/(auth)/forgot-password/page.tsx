import type { Metadata } from "next";
import { PasswordForms } from "../password-forms";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return <PasswordForms mode="request" />;
}
