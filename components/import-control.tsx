"use client";

import * as React from "react";
import { Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { importFromFiles } from "@/lib/import-files";

/**
 * File picker that imports Obsidian .md files into the local store using the verified parser.
 * Everything happens on-device — nothing is uploaded.
 */
export function ImportControl({
  label = "Import Obsidian files",
  variant = "default",
}: {
  label?: string;
  variant?: "default" | "outline" | "secondary";
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const result = await importFromFiles(files);
      const parts: string[] = [];
      if (result.monthsImported.length) parts.push(`${result.monthsImported.length} month(s)`);
      if (result.smileyImported) parts.push("Smiley tracker");
      if (parts.length === 0) {
        toast.error("No recognizable files", {
          description: "Pick your 'YYMM Month.md' files (and Smiley.md).",
        });
      } else {
        toast.success(`Imported ${parts.join(" + ")}`, {
          description: result.skipped.length ? `Skipped: ${result.skipped.join(", ")}` : undefined,
        });
      }
    } catch (err) {
      toast.error("Import failed", { description: String(err instanceof Error ? err.message : err) });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".md,text/markdown"
        multiple
        className="hidden"
        onChange={onFiles}
      />
      <Button variant={variant} disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <Upload />}
        {label}
      </Button>
    </>
  );
}
