"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Moon, Sun, Trash2, Upload, CalendarPlus, Shield, Settings } from "lucide-react";
import { toast } from "sonner";
import { db, exportBackup, importBackup, type Backup } from "@/lib/db";
import { createMonth, listMonths } from "@/lib/repo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ImportControl } from "@/components/import-control";

export function SettingsView() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const months = useLiveQuery(() => listMonths(), [], undefined);
  const restoreRef = React.useRef<HTMLInputElement>(null);

  async function doExport() {
    try {
      const backup = await exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = backup.exportedAt.slice(0, 10);
      a.href = url;
      a.download = `journey-backup-${stamp}.json`;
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

  async function addThisMonth() {
    const now = new Date();
    try {
      const period = await createMonth(now.getFullYear(), now.getMonth() + 1);
      toast.success(`Created ${period}`);
    } catch (e) {
      toast.error(String(e instanceof Error ? e.message : e));
    }
  }

  async function wipe() {
    if (!confirm("Delete ALL local data? Export a backup first if unsure. This cannot be undone.")) return;
    await Promise.all(db.tables.map((t) => t.clear()));
    toast.success("All data cleared");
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
        <CardHeader><CardTitle className="text-base">Appearance</CardTitle></CardHeader>
        <CardContent className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {isDark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            <span className="text-sm">Dark mode</span>
          </div>
          <Switch checked={isDark} onCheckedChange={(v) => setTheme(v ? "dark" : "light")} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Data</CardTitle>
          <CardDescription>
            {months === undefined ? "…" : `${months.length} month(s) stored locally on this device.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <ImportControl label="Import Obsidian files" variant="outline" />
          <Button variant="outline" onClick={addThisMonth}><CalendarPlus /> New month</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Backup & Sync</CardTitle>
          <CardDescription>
            No cloud — move data between devices by exporting here and importing on the other device.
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
        <CardContent>
          <Button variant="destructive" onClick={wipe}><Trash2 /> Clear all data</Button>
        </CardContent>
      </Card>

      <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
        <Shield className="h-3.5 w-3.5" />
        <span>Offline-first · Your data never leaves this device</span>
      </div>
      <p className="text-center text-xs text-muted-foreground/75 mt-1.5 font-medium">Made with ❤️ by Raihan</p>
    </div>
  );
}
