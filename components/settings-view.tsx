"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Download,
  Moon,
  Sun,
  Trash2,
  Upload,
  CalendarPlus,
  Shield,
  Settings,
  Cloud,
  User,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Mail,
  Lock,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { db, exportBackup, importBackup, setMeta, getMeta, type Backup } from "@/lib/db";
import { listMonths } from "@/lib/repo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { subscribeToSync, triggerSync, wipeAllData, queueSync, type SyncState } from "@/lib/sync";
import { CURRENCY_CODES, CURRENCIES } from "@/hooks/use-currency";
import { type Session } from "@supabase/supabase-js";

export function SettingsView() {
  const router = useRouter();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  
  // Auth state
  const [session, setSession] = React.useState<Session | null>(null);
  const [authMode, setAuthMode] = React.useState<"login" | "signup" | "reset">("login");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [deleteEmailConfirm, setDeleteEmailConfirm] = React.useState("");
  const [showPasswordChange, setShowPasswordChange] = React.useState(false);
  const [showAccountDelete, setShowAccountDelete] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  // Sync state
  const [syncState, setSyncState] = React.useState<SyncState>({
    status: "idle",
    lastSyncedAt: null,
    error: null,
  });

  React.useEffect(() => {
    setMounted(true);

    if (isSupabaseConfigured && supabase) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        setSession(session);
      });

      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
        setSession(session);
        if (session) {
          // Login triggers a full pull to recover all remote data
          triggerSync(false).catch(() => {});
        }
      });

      const unsubSync = subscribeToSync((state) => {
        setSyncState(state);
      });

      return () => {
        subscription.unsubscribe();
        unsubSync();
      };
    }
  }, []);

  const months = useLiveQuery(() => listMonths(), [], undefined);
  const userName = useLiveQuery(() => getMeta<string>("userName", ""), [], "");
  const mainCurrency = useLiveQuery(() => getMeta<string>("mainCurrency", "BDT"), [], "BDT");
  const goalCurrency = useLiveQuery(() => getMeta<string>("goalCurrency", "USD"), [], "USD");
  const restoreRef = React.useRef<HTMLInputElement>(null);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    
    try {
      const finalEmail = email.includes("@") ? email : `${email}@clover.local`;
      if (authMode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: finalEmail, password });
        if (error) throw error;
        toast.success("Logged in successfully!");
      } else if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: finalEmail, password });
        if (error) throw error;
        if (data?.user?.identities?.length === 0) {
          throw new Error("This username or email is already registered. Please log in instead.");
        }
        if (!data.session) {
          toast.success("Sign up successful! Please check your inbox to confirm your email, then log in.");
          setAuthMode("login");
        } else {
          toast.success("Sign up successful!");
        }
      } else if (authMode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(finalEmail, {
          redirectTo: window.location.origin + "/settings",
        });
        if (error) throw error;
        toast.success("Password reset email sent! Check your inbox.");
        setAuthMode("login");
      }
    } catch (err: any) {
      toast.error(err.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    if (!supabase) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await setMeta("lastSyncedAt", 0);
      toast.success("Logged out successfully");
    } catch (err: any) {
      toast.error(err.message || "Logout failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!newPassword || newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success("Password updated successfully");
      setNewPassword("");
    } catch (err: any) {
      toast.error("Failed to update password", { description: err.message || String(err) });
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteAccount() {
    if (!supabase || !session) return;
    if (deleteEmailConfirm !== session.user.email) {
      toast.error("Email confirmation does not match.");
      return;
    }
    if (!confirm("Are you sure you want to permanently delete your account and ALL your data? This action CANNOT be undone!")) return;
    
    setLoading(true);
    try {
      // Set pending toast before starting destructive operations so it is preserved if the page reloads
      sessionStorage.setItem("clover-pending-toast", "Account deleted successfully.");

      const { error } = await supabase.rpc("delete_user");
      if (error) {
        sessionStorage.removeItem("clover-pending-toast");
        if (error.code === "PGRST202" || error.message.includes("Could not find the function")) {
          throw new Error("You must create the 'delete_user' RPC function in your Supabase SQL editor first.");
        }
        throw error;
      }
      await wipeAllData();
      await supabase.auth.signOut();
      setSession(null);
      router.push("/");
    } catch (err: any) {
      sessionStorage.removeItem("clover-pending-toast");
      toast.error("Failed to delete account", { description: err.message || String(err) });
    } finally {
      setLoading(false);
    }
  }

  async function doExport() {
    try {
      const backup = await exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = backup.exportedAt.slice(0, 10);
      a.href = url;
      a.download = `clover-backup-${stamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Backup downloaded");
    } catch (e) {
      toast.error("Export failed", { description: String(e) });
    }
  }

  async function doRestore(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backup = JSON.parse(text) as Backup;
      await importBackup(backup, "replace");
      toast.success("Backup restored");
    } catch (err) {
      toast.error("Restore failed", { description: String(err instanceof Error ? err.message : err) });
    } finally {
      if (restoreRef.current) restoreRef.current.value = "";
    }
  }



  async function wipe() {
    const isCloudConnected = !!(isSupabaseConfigured && supabase && session);
    const confirmMsg = isCloudConnected
      ? "Delete ALL local and cloud data? This cannot be undone. You will need to go through onboarding again."
      : "Delete ALL local data? Export a backup first if unsure. This cannot be undone.";

    if (!confirm(confirmMsg)) return;
    try {
      const msg = isCloudConnected ? "All local and cloud data cleared. Logged out." : "All local data cleared";
      sessionStorage.setItem("clover-pending-toast", msg);
      await wipeAllData();
      if (isCloudConnected) {
        await supabase?.auth.signOut();
        setSession(null);
      }
      router.push("/");
    } catch (err: any) {
      sessionStorage.removeItem("clover-pending-toast");
      toast.error("Wipe failed", { description: err.message || JSON.stringify(err) || String(err) });
    }
  }

  function formatLastSynced(timestamp: number | null) {
    if (!timestamp) return "Never synced";
    const date = new Date(timestamp);
    return date.toLocaleString();
  }

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
          <Settings className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Appearance</CardTitle>
          <CardDescription>Customize the application theme.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {isDark ? <Moon className="h-4 w-4 text-primary" /> : <Sun className="h-4 w-4 text-primary" />}
            <span className="text-sm font-medium">Theme mode</span>
          </div>
          <select
            value={mounted ? theme : "system"}
            onChange={(e) => setTheme(e.target.value)}
            className="w-40 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring h-10"
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Preferences</CardTitle>
          <CardDescription>Configure your personal profile and default currencies.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Preset Name */}
            <div className="space-y-1">
              <Label htmlFor="preset-name" className="text-xs font-semibold">Preset Name (User Name)</Label>
              <Input
                id="preset-name"
                type="text"
                placeholder="e.g. Raihan"
                value={userName}
                onChange={async (e) => {
                  await setMeta("userName", e.target.value);
                  queueSync();
                }}
                className="bg-background"
              />
            </div>
            
            <div className="grid grid-cols-2 gap-2">
              {/* Default Currency */}
              <div className="space-y-1">
                <Label htmlFor="main-currency" className="text-xs font-semibold">Default Currency</Label>
                <select
                  id="main-currency"
                  value={mainCurrency}
                  onChange={async (e) => {
                    const newMain = e.target.value;
                    await setMeta("mainCurrency", newMain);
                    if (newMain === goalCurrency) {
                      await setMeta("exchangeRate", 1);
                    } else {
                      try {
                        const { refreshRate } = await import("@/lib/fx");
                        await refreshRate(newMain, goalCurrency);
                      } catch (err) {
                        console.warn("Failed to update rate", err);
                      }
                    }
                    queueSync();
                  }}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring h-10"
                >
                  {CURRENCY_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code} ({CURRENCIES[code] || ""})
                    </option>
                  ))}
                </select>
              </div>

              {/* Goal Currency */}
              <div className="space-y-1">
                <Label htmlFor="goal-currency" className="text-xs font-semibold">Goal Currency</Label>
                <select
                  id="goal-currency"
                  value={goalCurrency}
                  onChange={async (e) => {
                    const newGoal = e.target.value;
                    await setMeta("goalCurrency", newGoal);
                    if (mainCurrency === newGoal) {
                      await setMeta("exchangeRate", 1);
                    } else {
                      try {
                        const { refreshRate } = await import("@/lib/fx");
                        await refreshRate(mainCurrency, newGoal);
                      } catch (err) {
                        console.warn("Failed to update rate", err);
                      }
                    }
                    queueSync();
                  }}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring h-10"
                >
                  {CURRENCY_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code} ({CURRENCIES[code] || ""})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Cloud Sync Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-primary shrink-0" />
            <CardTitle className="text-base">Cloud Sync</CardTitle>
          </div>
          <CardDescription>
            Synchronize your data securely across all devices using Supabase. All data is kept locally first for full offline capability.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!isSupabaseConfigured ? (
            <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-4 text-sm text-yellow-600 dark:text-yellow-400 flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Cloud sync not configured</p>
                <p className="text-xs mt-1 text-muted-foreground leading-relaxed">
                  To enable cross-device synchronization, please set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> env variables in your environment.
                </p>
              </div>
            </div>
          ) : session ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border bg-muted/30">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">{session.user.email}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    {syncState.status === "syncing" ? (
                      <span className="flex items-center gap-1 text-primary font-medium">
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        Syncing...
                      </span>
                    ) : syncState.status === "error" ? (
                      <span className="flex items-center gap-1 text-destructive font-medium">
                        <AlertCircle className="h-3 w-3" />
                        Sync error
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-emerald-500 font-medium">
                        <CheckCircle2 className="h-3 w-3" />
                        Synced
                      </span>
                    )}
                    <span className="text-muted-foreground">•</span>
                    <span className="text-muted-foreground">
                      Last synced: {formatLastSynced(syncState.lastSyncedAt)}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await triggerSync(false);
                        toast.success("Database synced successfully");
                      } catch (err: any) {
                        toast.error("Sync failed", { description: err.message || String(err) });
                      }
                    }}
                    disabled={syncState.status === "syncing"}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 mr-1 ${syncState.status === "syncing" ? "animate-spin" : ""}`} />
                    Sync Now
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={handleLogout} disabled={loading}>
                    Log Out
                  </Button>
                </div>
              </div>


              {syncState.error && (
                <p className="text-xs text-destructive bg-destructive/10 p-2.5 rounded-lg flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {syncState.error}
                </p>
              )}
            </div>
          ) : (
            <div className="max-w-md mx-auto space-y-4">
              <div className="flex p-0.5 rounded-lg bg-muted border">
                <button
                  type="button"
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-all ${
                    authMode === "login"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  onClick={() => setAuthMode("login")}
                >
                  Log In
                </button>
                <button
                  type="button"
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-all ${
                    authMode === "signup"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  onClick={() => setAuthMode("signup")}
                >
                  Sign Up
                </button>
              </div>

              {authMode === "reset" && (
                <div className="text-center space-y-1 py-2">
                  <h3 className="text-sm font-semibold">Reset Password</h3>
                  <p className="text-xs text-muted-foreground">Enter your email and we'll send you a reset link.</p>
                </div>
              )}

              <form onSubmit={handleAuth} className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="email" className="text-xs font-medium text-muted-foreground">Username or Email</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <input
                      id="email"
                      type="text"
                      required
                      placeholder="username or you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border bg-background focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    />
                  </div>
                </div>

                {authMode !== "reset" && (
                  <div className="space-y-1">
                    <div className="flex justify-between items-center">
                      <label htmlFor="password" className="text-xs font-medium text-muted-foreground">Password</label>
                      {authMode === "login" && (
                        <button type="button" onClick={() => setAuthMode("reset")} className="text-xs text-primary hover:underline">
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <input
                        id="password"
                        type="password"
                        required
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border bg-background focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                      />
                    </div>
                  </div>
                )}
                <Button type="submit" className="w-full text-xs" disabled={loading}>
                  {loading && <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" />}
                  {authMode === "login" ? "Log In" : authMode === "signup" ? "Sign Up" : "Send Reset Link"}
                </Button>
              </form>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Backup & Import (Manual)</CardTitle>
          <CardDescription>
            {months === undefined ? "…" : `${months.length} month(s) stored locally. `}
            Export your database to a JSON file or restore from a backup.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button onClick={doExport}><Download /> Export backup</Button>
          <input ref={restoreRef} type="file" accept="application/json,.json" className="hidden" onChange={doRestore} />
          <Button variant="outline" onClick={() => restoreRef.current?.click()}><Upload /> Restore backup</Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader><CardTitle className="text-base text-destructive">Danger zone</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          
          {session && (
            <>
              {/* Change Password */}
              <div className="space-y-2 border-b border-destructive/10 pb-4">
                {!showPasswordChange ? (
                  <Button variant="outline" className="text-destructive hover:bg-destructive/10 border-destructive/20 w-full sm:w-auto justify-start" onClick={() => setShowPasswordChange(true)}>
                    <Lock className="h-4 w-4 mr-2" /> Change Password
                  </Button>
                ) : (
                  <form onSubmit={handleChangePassword} className="flex flex-col sm:flex-row gap-2 items-start">
                    <Input 
                      type="password" 
                      placeholder="New password (min 6 chars)" 
                      value={newPassword} 
                      onChange={e => setNewPassword(e.target.value)} 
                      className="max-w-xs h-9 text-sm border-destructive/20 focus-visible:ring-destructive/20 bg-background"
                    />
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" variant="outline" disabled={loading || !newPassword} className="border-destructive/20 text-destructive hover:bg-destructive/10">
                        Update Password
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setShowPasswordChange(false)}>Cancel</Button>
                    </div>
                  </form>
                )}
              </div>

              {/* Delete Account */}
              <div className="space-y-2 border-b border-destructive/10 pb-4">
                {!showAccountDelete ? (
                  <Button variant="outline" className="text-destructive hover:bg-destructive/10 border-destructive/20 w-full sm:w-auto justify-start" onClick={() => setShowAccountDelete(true)}>
                    <Trash2 className="h-4 w-4 mr-2" /> Delete Cloud Account
                  </Button>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label className="text-xs text-destructive">To delete, type your email: <span className="font-bold">{session.user.email}</span></Label>
                      <Input 
                        type="email" 
                        placeholder={session.user.email} 
                        value={deleteEmailConfirm} 
                        onChange={e => setDeleteEmailConfirm(e.target.value)} 
                        className="max-w-xs h-9 text-sm border-destructive/20 focus-visible:ring-destructive/20 bg-background"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Button 
                        type="button" 
                        size="sm" 
                        variant="destructive" 
                        onClick={handleDeleteAccount} 
                        disabled={loading || deleteEmailConfirm !== session.user.email}
                      >
                        <Trash2 className="h-3.5 w-3.5 mr-2" /> Confirm Delete
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setShowAccountDelete(false)}>Cancel</Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Clear Data (Always visible) */}
          <div>
            <Button variant="destructive" onClick={wipe} className="w-full sm:w-auto justify-start"><Trash2 className="h-4 w-4 mr-2" /> Clear All Data</Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
        <Shield className="h-3.5 w-3.5" />
        <span>Offline-first · Your data is stored locally first</span>
      </div>
      <p className="text-center text-xs text-muted-foreground/75 mt-1.5 font-medium">Made with ❤️ by Raihan</p>
    </div>
  );
}
