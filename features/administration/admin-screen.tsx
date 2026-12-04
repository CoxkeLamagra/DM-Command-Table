"use client";

import { PageHeader } from "@/features/shared/page-header";
import Image from "next/image";
import { UpdatePanel } from "./update-panel";
import { CatalogueUpdatePanel } from "./catalogue-update-panel";
import { ErrorLogPanel } from "./error-log-panel";
import { BackupPanel } from "./backup-panel";
import { Plus, Save, Shield, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  createManagedAccount,
  deleteManagedAccount,
  deleteScreenshot,
  getAdministration,
  listScreenshots,
  setRegistration as updateRegistration,
  setServerSettings,
  updateManagedAccount,
  uploadScreenshot,
} from "../shared/api";
import type {
  Administration,
  ManagedUser,
  Screenshot,
  ServerSettings,
  User,
} from "@/domain/types";

export function AdminScreen({ current }: { current: User }) {
  const [storage, setStorage] = useState<Administration["storage"]>();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [screenshots, setScreenshots] = useState<Screenshot[]>([]);
  const [registration, setRegistration] = useState(false);
  const [settings, setSettings] = useState<ServerSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    void Promise.all([getAdministration(), listScreenshots()])
      .then(([state, shots]) => {
        setStorage(state.storage);
        setUsers(state.users);
        setRegistration(state.registrationEnabled);
        setSettings(state.serverSettings);
        setScreenshots(shots);
      })
      .catch(report);
  }, []);

  function report(error: unknown) {
    toast.error(
      error instanceof Error ? error.message : "Administration update failed.",
    );
  }
  async function create() {
    try {
      const state = await createManagedAccount({
        username,
        displayName,
        password,
      });
      setUsers(state.users);
      setUsername("");
      setDisplayName("");
      setPassword("");
      toast.success("Account created");
    } catch (error) {
      report(error);
    }
  }
  async function patch(
    id: string,
    values: Parameters<typeof updateManagedAccount>[0],
  ) {
    try {
      setUsers(
        (await updateManagedAccount({ ...values, action: "update", id })).users,
      );
    } catch (error) {
      report(error);
    }
  }
  async function remove(id: string) {
    if (!confirm("Delete this account and all campaigns it owns?")) return;
    try {
      setUsers((await deleteManagedAccount(id)).users);
    } catch (error) {
      report(error);
    }
  }
  async function saveSettings() {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const state = await setServerSettings(settings);
      setSettings(state.serverSettings);
      toast.success("Server settings saved");
    } catch (error) {
      report(error);
    } finally {
      setSavingSettings(false);
    }
  }
  function numberSetting(key: keyof ServerSettings, value: string) {
    setSettings((currentSettings) =>
      currentSettings ? { ...currentSettings, [key]: Number(value) } : null,
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5">
      <PageHeader
        eyebrow="Server"
        title="Administration"
        description="Application and 5etools updates, server settings, accounts, the screenshot library, recent server errors and backups."
      />
      <Tabs defaultValue="updates" className="gap-5">
        <TabsList
          aria-label="Administration sections"
          className="flex h-auto! w-full justify-start gap-1 overflow-x-auto border border-white/10 bg-[#0d1016] scrollbar-none md:grid md:grid-cols-6"
        >
          <TabsTrigger className={administrationTabClass} value="updates">
            Update application
          </TabsTrigger>
          <TabsTrigger className={administrationTabClass} value="settings">
            Server settings
          </TabsTrigger>
          <TabsTrigger className={administrationTabClass} value="accounts">
            Account administration
          </TabsTrigger>
          <TabsTrigger className={administrationTabClass} value="screenshots">
            Screenshot library
          </TabsTrigger>
          <TabsTrigger className={administrationTabClass} value="errors">
            Recent errors
          </TabsTrigger>
          <TabsTrigger className={administrationTabClass} value="backups">
            Backups
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="updates"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <UpdatePanel />
          <CatalogueUpdatePanel />
        </TabsContent>
        <TabsContent
          value="backups"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <BackupPanel />
        </TabsContent>
        <TabsContent
          value="settings"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <section className="rounded-xl border border-white/10 bg-[#13161d] p-5">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl text-stone-100">
                  Server settings
                </h2>
                <p className="text-sm text-stone-500">
                  Stored locally in SQLite and applied server-wide.
                </p>
              </div>
              <Button
                onClick={saveSettings}
                disabled={!settings || savingSettings}
              >
                <Save /> {savingSettings ? "Saving…" : "Save settings"}
              </Button>
            </div>
            {storage && (
              <div className="mb-4 rounded border border-white/10 p-4 text-sm text-stone-300">
                <h3 className="mb-2 font-semibold">Local database storage</h3>
                <p>
                  Used pages: {(storage.usedBytes / 1048576).toFixed(1)} MiB /{" "}
                  {storage.limits.databaseLimitMb} MiB · Database file:{" "}
                  {(storage.databaseBytes / 1048576).toFixed(1)} MiB · WAL:{" "}
                  {(storage.walBytes / 1048576).toFixed(1)} MiB
                </p>
                <p>
                  Free disk:{" "}
                  {storage.freeBytes === null
                    ? "In-memory database"
                    : `${Math.floor(storage.freeBytes / 1048576)} MiB`}{" "}
                  · Minimum free: {storage.limits.minimumFreeMb} MiB
                </p>
                <p>
                  Per account: {storage.limits.campaignsPerAccount} campaigns
                  and {storage.limits.recordsPerAccount} content records. Host
                  administrators configure these limits.
                </p>
              </div>
            )}
            {settings ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <Setting
                  label="Secure session cookies"
                  help="Auto detects HTTPS. Always requires HTTPS; Never is for trusted private HTTP only."
                >
                  <select
                    className={selectClass}
                    value={settings.secureCookieMode}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        secureCookieMode: event.target
                          .value as ServerSettings["secureCookieMode"],
                      })
                    }
                  >
                    <option value="auto">Auto-detect HTTPS</option>
                    <option value="always">Always secure</option>
                    <option value="never">Never secure</option>
                  </select>
                </Setting>
                <NumberSetting
                  label="Session lifetime"
                  help="Days before a new login expires. Existing sessions keep their current expiry."
                  value={settings.sessionLifetimeDays}
                  min={1}
                  max={365}
                  suffix="days"
                  onChange={(value) =>
                    numberSetting("sessionLifetimeDays", value)
                  }
                />
                <NumberSetting
                  label="Upload limit"
                  help="Maximum original image size for each screenshot."
                  value={settings.uploadLimitMb}
                  min={1}
                  max={50}
                  suffix="MB"
                  onChange={(value) => numberSetting("uploadLimitMb", value)}
                />
                <NumberSetting
                  label="User screenshot quota"
                  help="Maximum screenshot storage per account."
                  value={settings.screenshotQuotaMb}
                  min={1}
                  max={10000}
                  suffix="MB"
                  onChange={(value) =>
                    numberSetting("screenshotQuotaMb", value)
                  }
                />
                <NumberSetting
                  label="Server screenshot quota"
                  help="Maximum screenshot storage across all accounts."
                  value={settings.screenshotGlobalQuotaMb}
                  min={1}
                  max={100000}
                  suffix="MB"
                  onChange={(value) =>
                    numberSetting("screenshotGlobalQuotaMb", value)
                  }
                />
                <NumberSetting
                  label="Combat undo history"
                  help="Number of prior Combat states retained per campaign."
                  value={settings.combatHistoryLimit}
                  min={1}
                  max={1000}
                  suffix="states"
                  onChange={(value) =>
                    numberSetting("combatHistoryLimit", value)
                  }
                />
                <NumberSetting
                  label="Audit history"
                  help="Maximum audit events retained per campaign or account."
                  value={settings.auditEventLimit}
                  min={100}
                  max={100000}
                  suffix="events"
                  onChange={(value) => numberSetting("auditEventLimit", value)}
                />
              </div>
            ) : (
              <p className="text-sm text-stone-500">Loading server settings…</p>
            )}
            <p className="mt-5 border-t border-white/10 pt-4 text-xs text-stone-500">
              Database paths, upload paths, and bootstrap secrets remain
              deployment settings and require a server restart.
            </p>
          </section>
        </TabsContent>
        <TabsContent
          value="accounts"
          forceMount
          className="space-y-5 data-[state=inactive]:hidden"
        >
          <h2 className="font-serif text-xl text-stone-100">
            Account administration
          </h2>
          <section className="rounded-xl border border-white/10 bg-[#13161d] p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Account registration</p>
                <p className="text-sm text-stone-500">
                  Allow new users to register from the sign-in screen.
                </p>
              </div>
              <Switch
                checked={registration}
                onCheckedChange={async (enabled) => {
                  try {
                    const state = await updateRegistration(enabled);
                    setRegistration(state.registrationEnabled);
                  } catch (error) {
                    report(error);
                  }
                }}
              />
            </div>
            <div className="mt-5 grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto]">
              <Input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Username"
              />
              <Input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Display name"
              />
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Initial password"
              />
              <Button onClick={create}>
                <Plus /> Create
              </Button>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-white/10 bg-[#13161d]">
            {users.map((user) => (
              <div
                key={user.id}
                className="grid gap-3 border-b border-white/10 p-4 last:border-0 md:grid-cols-[1fr_1fr_8rem_12rem] md:items-center"
              >
                <Input
                  defaultValue={user.username}
                  onBlur={(event) => {
                    if (event.target.value !== user.username)
                      void patch(user.id, {
                        action: "update",
                        id: user.id,
                        username: event.target.value,
                        displayName: user.displayName,
                      });
                  }}
                />
                <Input
                  defaultValue={user.displayName}
                  onBlur={(event) => {
                    if (event.target.value !== user.displayName)
                      void patch(user.id, {
                        action: "update",
                        id: user.id,
                        username: user.username,
                        displayName: event.target.value,
                      });
                  }}
                />
                <span className="text-sm">
                  {user.isAdmin ? "Administrator" : "User"}
                </span>
                <div className="flex justify-end gap-1">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={user.id === current.userId}
                    title="Toggle administrator"
                    onClick={() =>
                      patch(user.id, {
                        action: "update",
                        id: user.id,
                        isAdmin: !user.isAdmin,
                      })
                    }
                  >
                    <Shield />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={user.id === current.userId}
                    onClick={() => {
                      const value = prompt(
                        "Enter the new password (minimum 8 characters):",
                      );
                      if (value)
                        void patch(user.id, {
                          action: "update",
                          id: user.id,
                          password: value,
                        });
                    }}
                  >
                    Reset password
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={user.id === current.userId}
                    onClick={() => remove(user.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
          </section>
        </TabsContent>
        <TabsContent
          value="screenshots"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <section className="rounded-xl border border-white/10 bg-[#13161d] p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif text-xl text-stone-100">
                  Screenshot library
                </h2>
                <p className="text-sm text-stone-500">
                  Local images available to rich-text notes.
                </p>
              </div>
              <label className="cursor-pointer rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">
                <Plus className="mr-1 inline size-4" /> Upload
                <input
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    try {
                      await uploadScreenshot(file);
                      setScreenshots(await listScreenshots());
                    } catch (error) {
                      report(error);
                    }
                  }}
                />
              </label>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {screenshots.map((shot) => (
                <div
                  key={shot.id}
                  className="overflow-hidden rounded-lg border border-white/10"
                >
                  <Image
                    unoptimized
                    width={320}
                    height={112}
                    src={shot.url}
                    alt={shot.name}
                    className="h-28 w-full bg-black/30 object-contain"
                  />
                  <div className="flex items-center gap-2 p-2">
                    <span className="min-w-0 flex-1 truncate text-xs">
                      {shot.name}
                    </span>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={async () => {
                        if (!confirm("Delete this screenshot?")) return;
                        try {
                          await deleteScreenshot(shot.id);
                          setScreenshots((all) =>
                            all.filter(({ id }) => id !== shot.id),
                          );
                        } catch (error) {
                          report(error);
                        }
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </TabsContent>
        <TabsContent value="errors">
          <ErrorLogPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Setting({
  label,
  help,
  children,
}: {
  label: string;
  help: string;
  children: ReactNode;
}) {
  return (
    <label className="rounded-lg border border-white/10 bg-black/10 p-4">
      <span className="block text-sm font-medium">{label}</span>
      <span className="mb-3 mt-1 block min-h-10 text-xs leading-5 text-stone-500">
        {help}
      </span>
      {children}
    </label>
  );
}
function NumberSetting({
  label,
  help,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  help: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: string) => void;
}) {
  return (
    <Setting label={label} help={help}>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          value={value}
          min={min}
          max={max}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="w-14 text-xs text-stone-500">{suffix}</span>
      </div>
    </Setting>
  );
}
const selectClass =
  "h-9 w-full rounded-md border border-white/10 bg-[#0d1016] px-3 text-sm text-stone-100 outline-none focus:border-amber-300/50";

const administrationTabClass =
  "h-auto shrink-0 whitespace-nowrap py-2 text-stone-400 md:min-w-0 md:whitespace-normal hover:bg-white/5 hover:text-stone-100 focus-visible:ring-amber-300/50 data-[state=active]:bg-primary! data-[state=active]:text-primary-foreground!";
