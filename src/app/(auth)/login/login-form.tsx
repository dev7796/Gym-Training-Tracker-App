"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { logInAction } from "@/actions/auth";
import { Captcha } from "@/components/captcha";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/hooks/use-action";

export function LoginForm({ next, linkError }: { next?: string; linkError: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const logIn = useAction(logInAction);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const result = await logIn.run({ email, password, captchaToken });
    if (result.ok) {
      // Only follow ?next= when it stays inside the user's own area (no open redirect).
      const home = result.data.redirectTo;
      router.push(next && (next === home || next.startsWith(`${home}/`)) ? next : home);
      router.refresh();
    } else {
      setCaptchaToken(undefined);
      setAttempt((value) => value + 1);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Welcome back</CardTitle>
        <CardDescription>Log in to your trainer or trainee account.</CardDescription>
      </CardHeader>
      <CardContent>
        {linkError ? (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>That link is invalid or has expired. Log in, or request a new one.</AlertDescription>
          </Alert>
        ) : null}
        <form className="space-y-4" onSubmit={submit} noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email</Label>
            <Input
              id="login-email"
              type="email"
              value={email}
              required
              autoComplete="email"
              inputMode="email"
              onChange={(event) => setEmail(event.target.value)}
            />
            {logIn.fieldErrors.email ? <p className="text-xs text-destructive">{logIn.fieldErrors.email[0]}</p> : null}
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">Password</Label>
              <Link href="/forgot-password" className="text-xs text-primary hover:underline">
                Forgot password?
              </Link>
            </div>
            <Input
              id="login-password"
              type="password"
              value={password}
              required
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
            />
            {logIn.fieldErrors.password ? (
              <p className="text-xs text-destructive">{logIn.fieldErrors.password[0]}</p>
            ) : null}
          </div>

          <Captcha key={attempt} onToken={setCaptchaToken} />

          <Button type="submit" className="w-full" size="lg" disabled={logIn.pending}>
            {logIn.pending ? "Logging in..." : "Log in"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center text-sm text-muted-foreground">
        New here?&nbsp;
        <Link href="/signup" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </CardFooter>
    </Card>
  );
}
