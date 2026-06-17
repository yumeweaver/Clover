"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { evalCell } from "@/lib/expr";

/** Inline text field that commits on blur or Enter. Borderless until focused. */
export function EditableText({
  value,
  onCommit,
  placeholder,
  className,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [local, setLocal] = React.useState(value);
  React.useEffect(() => setLocal(value), [value]);

  const commit = () => {
    if (local !== value) onCommit(local);
  };

  return (
    <input
      value={local}
      placeholder={placeholder}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setLocal(value);
      }}
      className={cn(
        "w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm outline-none transition-colors hover:border-input focus:border-ring focus:bg-background",
        className,
      )}
    />
  );
}

/**
 * Inline amount field. Accepts arithmetic expressions ("30+40+50") and evaluates on commit —
 * the whole point of the app. Displays the evaluated number; on focus shows it for editing.
 */
export function EditableAmount({
  value,
  onCommit,
  placeholder = "0",
  className,
}: {
  value: number;
  onCommit: (n: number) => void;
  placeholder?: string;
  className?: string;
}) {
  const [local, setLocal] = React.useState(value === 0 ? "" : String(value));
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    if (!focused) setLocal(value === 0 ? "" : String(value));
  }, [value, focused]);

  const commit = () => {
    setFocused(false);
    const n = evalCell(local);
    if (n !== value) onCommit(n);
    setLocal(n === 0 ? "" : String(n));
  };

  return (
    <input
      inputMode="text"
      value={local}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      className={cn(
        "w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-right text-sm tabular-nums outline-none transition-colors hover:border-input focus:border-ring focus:bg-background",
        className,
      )}
      title="You can type math, e.g. 30+40+50"
    />
  );
}

/** Inline date field that commits on blur. Prevents rapid-typing year glitch in Chromium. */
export function EditableDate({
  value,
  onCommit,
  className,
}: {
  value: string | null;
  onCommit: (v: string | null) => void;
  className?: string;
}) {
  const [local, setLocal] = React.useState(value ?? "");
  const [editing, setEditing] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => setLocal(value ?? ""), [value]);

  React.useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      try {
        inputRef.current.showPicker();
      } catch (err) {
        // Ignored if showPicker is not supported
      }
    }
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const finalVal = local || null;
    if (finalVal !== value) onCommit(finalVal);
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "Set date";
    const dateObj = new Date(dateStr);
    if (isNaN(dateObj.getTime())) return dateStr;
    
    return dateObj.toLocaleDateString("en-US", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm outline-none transition-colors hover:border-input text-left text-foreground font-normal",
          className,
        )}
      >
        <span>{formatDate(value)}</span>
      </button>
    );
  }

  return (
    <input
      ref={inputRef}
      type="date"
      min="2000-01-01"
      max="2100-12-31"
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setLocal(value ?? "");
          setEditing(false);
        }
      }}
      className={cn(
        "rounded-md border border-input bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-ring text-foreground",
        className,
      )}
      title="Date"
    />
  );
}
