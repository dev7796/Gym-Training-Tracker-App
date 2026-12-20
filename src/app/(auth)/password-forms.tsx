"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { requestPasswordResetAction, updatePasswordAction } from "@/actions/auth";
import { Captcha } from "@/components/captcha";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/hooks/use-action";

/**
 * Two small forms that share a look:
 *   mode="request"  ask for a reset email   (/forgot-password)
 *   mode="update"   choose the new password (/update-password)
 */
export function PasswordForms({ mode }: { mode: "request" | "update" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [sent, setSent] = useState(false);

  const request = useAction(requestPasswordResetAction);
  const update = useAction(updatePasswordAction, { success: "Password updated" });

  if (mode === "update") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Choose a new password</CardTitle>
          <CardDescription>Use at least 8 characters.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            noValidate
            onSubmit={async (event) => {
              event.preventDefault();
              const result = await update.run({ password });
              if (result.ok) {
                router.push(result.data.redirectTo);
                router.refresh();
              }
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                value={password}
                minLength={8}
                maxLength={72}
                required
                autoComplete="new-password"
                onChange={(event) => setPassword(event.target.value)}
              />
              {update.fieldErrors.password ? (
                <p className="text-xs text-destructive">{update.fieldErrors.password[0]}</p>
              ) : null}
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={update.pending}>
              {update.pending ? "Saving..." : "Save password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Reset your password</CardTitle>
        <CardDescription>Enter your email and we will send you a reset link.</CardDescription>
      </CardHeader>
      <CardContent>
        {sent ? (
          <Alert>
            <AlertDescription>
              If an account exists for that email, a reset link is on its way. Check your inbox.
            </AlertDescription>
          </Alert>
        ) : (
          <form
            className="space-y-4"
            noValidate
            onSubmit={async (event) => {
              event.preventDefault();
              const result = await request.run({ email, captchaToken });
              if (result.ok) {
                setSent(true);
              } else {
                setCaptchaToken(undefined);
                setAttempt((value) => value + 1);
              }
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="reset-email">Email</Label>
              <Input
                id="reset-email"
                type="email"
                value={email}
                required
                autoComplete="email"
                inputMode="email"
                onChange={(event) => setEmail(event.target.value)}
              />
              {request.fieldErrors.email ? (
                <p className="text-xs text-destructive">{request.fieldErrors.email[0]}</p>
              ) : null}
            </div>
            <Captcha key={attempt} onToken={setCaptchaToken} />
            <Button type="submit" className="w-full" size="lg" disabled={request.pending}>
              {request.pending ? "Sending..." : "Send reset link"}
            </Button>
          </form>
        )}
      </CardContent>
      <CardFooter className="justify-center text-sm">
        <Link href="/login" className="font-medium text-primary hover:underline">
          Back to log in
        </Link>
      </CardFooter>
    </Card>
  );
}
