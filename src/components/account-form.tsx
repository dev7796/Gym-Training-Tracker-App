"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { updateProfileAction } from "@/actions/account";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import type { Profile, UnitSystem } from "@/lib/types";

function FieldError({ messages }: { messages?: string[] }) {
  return messages?.length ? <p className="text-xs text-destructive">{messages[0]}</p> : null;
}

/** Account page for both roles. Trainers also get their invite code and directory settings. */
export function AccountForm({ profile, email }: { profile: Profile; email: string | null }) {
  const isTrainer = profile.role === "trainer";
  const inviteCode = profile.invite_code;
  const [fullName, setFullName] = useState(profile.full_name);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [specialties, setSpecialties] = useState(profile.specialties ?? "");
  const [isPublic, setIsPublic] = useState(profile.is_public);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(profile.unit_system);
  const save = useAction(updateProfileAction, { success: "Account saved" });

  return (
    <div className="space-y-6">
      {isTrainer && inviteCode ? (
        <Card>
          <CardHeader>
            <CardTitle>Your invite code</CardTitle>
            <CardDescription>
              Give this code (or your username) to a new trainee. They enter it when they sign up.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <code className="rounded-lg bg-muted px-4 py-2 font-mono text-lg tracking-widest">{inviteCode}</code>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(inviteCode);
                toast.success("Invite code copied");
              }}
            >
              <Copy /> Copy
            </Button>
            <span className="text-sm text-muted-foreground">or @{profile.username}</span>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            Signed in as {email ?? "unknown"} · @{profile.username} · {profile.role}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save.run({
                fullName,
                unitSystem,
                ...(isTrainer ? { bio, specialties, isPublic } : {}),
              });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="account-name">Name</Label>
              <Input
                id="account-name"
                value={fullName}
                maxLength={80}
                required
                autoComplete="name"
                onChange={(event) => setFullName(event.target.value)}
              />
              <FieldError messages={save.fieldErrors.fullName} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="account-units">Units</Label>
              <Select value={unitSystem} onValueChange={(value) => setUnitSystem(value as UnitSystem)}>
                <SelectTrigger id="account-units" className="w-full sm:w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="metric">Metric (kg, cm)</SelectItem>
                  <SelectItem value="imperial">Imperial (lb, in)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {isTrainer ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="account-specialties">Specialties</Label>
                  <Input
                    id="account-specialties"
                    value={specialties}
                    maxLength={200}
                    placeholder="Strength, fat loss, post-injury"
                    onChange={(event) => setSpecialties(event.target.value)}
                  />
                  <FieldError messages={save.fieldErrors.specialties} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="account-bio">Bio</Label>
                  <Textarea
                    id="account-bio"
                    value={bio}
                    maxLength={500}
                    rows={3}
                    placeholder="A few lines new trainees see in the directory."
                    onChange={(event) => setBio(event.target.value)}
                  />
                  <FieldError messages={save.fieldErrors.bio} />
                </div>
                <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                  <div>
                    <Label htmlFor="account-public">List me in the trainer directory</Label>
                    <p className="text-xs text-muted-foreground">
                      Off: only people with your invite code or username can request you.
                    </p>
                  </div>
                  <Switch id="account-public" checked={isPublic} onCheckedChange={setIsPublic} />
                </div>
              </>
            ) : null}

            <Button type="submit" disabled={save.pending}>
              {save.pending ? "Saving..." : "Save changes"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
