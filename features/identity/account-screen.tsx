"use client";

import { PageHeader } from "@/features/shared/page-header";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateAccount } from "../shared/api";
import type { User } from "@/domain/types";
export function AccountScreen({
  user,
  refresh,
}: {
  user: User;
  refresh: () => Promise<void>;
}) {
  const [username, setUsername] = useState(user.username);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  async function rename() {
    try {
      await updateAccount({ action: "rename", username, displayName });
      await refresh();
      toast.success("Account updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update failed");
    }
  }
  async function password() {
    try {
      await updateAccount({
        action: "change-password",
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password changed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update failed");
    }
  }
  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5">
      <PageHeader
        eyebrow="Your account"
        title="Account"
        description="Your display name, username and password."
      />
      <section className="space-y-3 rounded-xl border border-white/10 bg-[#13161d] p-5">
        <h2 className="font-serif text-xl text-stone-100">Profile</h2>
        <label className="block space-y-1.5 text-sm text-stone-300">
          <span>Display name</span>
          <Input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </label>
        <label className="block space-y-1.5 text-sm text-stone-300">
          <span>Username</span>
          <Input
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <Button onClick={rename}>Save profile</Button>
      </section>
      <section className="space-y-3 rounded-xl border border-white/10 bg-[#13161d] p-5">
        <h2 className="font-serif text-xl text-stone-100">Change password</h2>
        <label className="block space-y-1.5 text-sm text-stone-300">
          <span>Current password</span>
          <Input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </label>
        <label className="block space-y-1.5 text-sm text-stone-300">
          <span>New password</span>
          <Input
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </label>
        <Button onClick={password}>Change password</Button>
      </section>
    </div>
  );
}
