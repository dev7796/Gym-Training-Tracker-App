"use client";

import { Dumbbell, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signUpAction } from "@/actions/auth";
import { Captcha } from "@/components/captcha";
import { TrainerPicker, type PickedTrainer } from "@/components/trainer-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/hooks/use-action";
import type { UserRole } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROLES: { value: UserRole; title: string; text: string; icon: typeof Dumbbell }[] = [
  { value: "trainee", title: "I'm a trainee", text: "Follow plans from my trainer", icon: UserRound },
  { value: "trainer", title: "I'm a trainer", text: "Manage clients and plans", icon: Dumbbell },
];

function FieldError({ messages }: { messages?: string[] }) {
  return messages?.length ? <p className="text-xs text-destructive">{messages[0]}</p> : null;
}

/** Public sign-up: pick a role, fill in the basics, and (trainees) choose a trainer. */
export function SignupForm() {
  const router = useRouter();
  const [role, setRole] = useState<UserRole>("trainee");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [trainer, setTrainer] = useState<PickedTrainer | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string>();
  const [attempt, setAttempt] = useState(0); // bumping it gives a fresh CAPTCHA after a failed try

  const signUp = useAction(signUpAction);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const result = await signUp.run({
      role,
      fullName,
      username,
      email,
      password,
      trainerId: role === "trainee" ? trainer?.id : undefined,
      captchaToken,
    });
    if (result.ok) {
      router.push(result.data.redirectTo);
    } else {
      setCaptchaToken(undefined);
      setAttempt((value) => value + 1);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Create your account</CardTitle>
        <CardDescription>Free to start. We email you a link to verify your address.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">I am signing up as</legend>
            <div className="grid grid-cols-2 gap-2">
              {ROLES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={role === option.value}
                  onClick={() => setRole(option.value)}
                  className={cn(
                    "flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors",
                    role === option.value ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted",
                  )}
                >
                  <option.icon className="size-5 text-primary" aria-hidden />
                  <span className="text-sm font-medium">{option.title}</span>
                  <span className="text-xs text-muted-foreground">{option.text}</span>
                </button>
              ))}
            </div>
            <FieldError messages={signUp.fieldErrors.role} />
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor="signup-name">Full name</Label>
            <Input
              id="signup-name"
              value={fullName}
              maxLength={80}
              required
              autoComplete="name"
              onChange={(event) => setFullName(event.target.value)}
            />
            <FieldError messages={signUp.fieldErrors.fullName} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-username">Username</Label>
            <Input
              id="signup-username"
              value={username}
              maxLength={30}
              required
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              placeholder={role === "trainer" ? "coach_alex" : "ana_lifts"}
              onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
            />
            <p className="text-xs text-muted-foreground">
              3-30 letters, numbers or underscores.
              {role === "trainer" ? " Trainees can find you by this name." : ""}
            </p>
            <FieldError messages={signUp.fieldErrors.username} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-email">Email</Label>
            <Input
              id="signup-email"
              type="email"
              value={email}
              required
              autoComplete="email"
              inputMode="email"
              onChange={(event) => setEmail(event.target.value)}
            />
            <FieldError messages={signUp.fieldErrors.email} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-password">Password</Label>
            <Input
              id="signup-password"
              type="password"
              value={password}
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              onChange={(event) => setPassword(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            <FieldError messages={signUp.fieldErrors.password} />
          </div>

          {role === "trainee" ? (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Your trainer</p>
              <TrainerPicker value={trainer} onChange={setTrainer} />
              <p className="text-xs text-muted-foreground">
                Optional. Your trainer gets a request and approves it. You can also pick one later.
              </p>
              <FieldError messages={signUp.fieldErrors.trainerCode ?? signUp.fieldErrors.trainerId} />
            </div>
          ) : null}

          <Captcha key={attempt} onToken={setCaptchaToken} />

          <Button type="submit" className="w-full" size="lg" disabled={signUp.pending}>
            {signUp.pending ? "Creating account..." : "Create account"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center text-sm text-muted-foreground">
        Already have an account?&nbsp;
        <Link href="/login" className="font-medium text-primary hover:underline">
          Log in
        </Link>
      </CardFooter>
    </Card>
  );
}
