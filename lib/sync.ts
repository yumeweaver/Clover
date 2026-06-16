import { db, getMeta, setMeta, type CloverDB } from "./db";
import { supabase, isSupabaseConfigured } from "./supabase";

/* ───────────────────── Sync State (reactive) ───────────────────── */

export interface SyncState {
  status: "idle" | "syncing" | "error";
  lastSyncedAt: number | null;
  error: string | null;
}

let currentSyncState: SyncState = {
  status: "idle",
  lastSyncedAt: null,
  error: null,
};

if (typeof window !== "undefined") {
  getMeta<number>("lastSyncedAt", 0).then((val) => {
    currentSyncState.lastSyncedAt = val || null;
    notifyListeners();
  });
}

type SyncListener = (state: SyncState) => void;
const listeners = new Set<SyncListener>();

export function subscribeToSync(listener: SyncListener) {
  listeners.add(listener);
  listener(currentSyncState);
  return () => { listeners.delete(listener); };
}

function updateSyncState(patch: Partial<SyncState>) {
  currentSyncState = { ...currentSyncState, ...patch };
  notifyListeners();
}

function notifyListeners() {
  for (const fn of listeners) {
    try { fn(currentSyncState); } catch (e) { console.error("Sync listener error:", e); }
  }
}

/* ───────────────────── Table Mappings ───────────────────── */

interface TableMapping {
  local: keyof CloverDB;
  remote: string;
  pk: string; // primary key column name
}

const TABLE_MAPPINGS: TableMapping[] = [
  { local: "months",      remote: "months",        pk: "id" },
  { local: "accounts",    remote: "accounts",      pk: "id" },
  { local: "incomes",     remote: "incomes",       pk: "id" },
  { local: "expenses",    remote: "expenses",      pk: "id" },
  { local: "debts",       remote: "debts",         pk: "id" },
  { local: "savingsGoals",remote: "savings_goals", pk: "id" },
  { local: "smileyLog",   remote: "smiley_log",    pk: "id" },
  { local: "meta",        remote: "meta",          pk: "key" },
];

/** Keys in the meta table that should never be synced (device-local only). */
const META_SYNC_BLACKLIST = new Set([
  "lastSyncedAt", "lastSyncedAt_push", "lastSyncedAt_pull",
]);

/* ───────────────────── Helpers ───────────────────── */

function isTableMissing(err: any): boolean {
  if (!err) return false;
  if (err.code === "42P01") return true;
  const msg = err.message || err.details || "";
  return msg.includes("Could not find the") && msg.includes("in the schema cache");
}

function formatError(err: any): string {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  return err.message || err.error_description || err.details || JSON.stringify(err) || "Unknown error";
}

/* ───────────────────── Core Sync ───────────────────── */

export async function syncData(fullPull = false) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error("Supabase is not configured.");
  }

  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session) throw new Error("User is not logged in.");

  const userId = session.user.id;
  const lastPush = await getMeta<number>("lastSyncedAt_push", 0);
  // fullPull=true forces pulling ALL remote rows (ignores lastPull cursor)
  const lastPull = fullPull ? 0 : await getMeta<number>("lastSyncedAt_pull", 0);
  const syncTime = Date.now();

  // ───── Step 1: Push local changes ─────
  for (const map of TABLE_MAPPINGS) {
    const allRows = await (db[map.local] as any).toArray();
    const unsynced = allRows.filter((row: any) => {
      // Never push sync-internal meta keys
      if (map.local === "meta" && META_SYNC_BLACKLIST.has(row.key)) return false;
      return (row.updatedAt || 0) > lastPush;
    });

    if (unsynced.length === 0) continue;

    const payload = unsynced.map((row: any) => {
      const clean = { ...row, userId };
      // Ensure optional fields have defaults for Supabase columns
      if (map.local === "expenses") {
        clean.color = clean.color || "";
        clean.icon = clean.icon || "";
      }
      if (map.local === "accounts") {
        const syncMeta: Record<string, string | null> = {};
        if (clean.tenure) syncMeta.tenure = clean.tenure;
        if (clean.color) syncMeta.color = clean.color;
        if (Object.keys(syncMeta).length > 0) {
          clean.notes = `__syncMeta__[${JSON.stringify(syncMeta)}]__ ${clean.notes || ""}`;
        }
        delete clean.tenure;
        delete clean.color;
      }
      if (map.local === "debts") {
        const syncMeta: Record<string, string | null> = {};
        if (clean.settledAccountId) syncMeta.settledAccountId = clean.settledAccountId;
        if (clean.settledTransactionId) syncMeta.settledTransactionId = clean.settledTransactionId;
        if (clean.settledTransactionType) syncMeta.settledTransactionType = clean.settledTransactionType;
        if (Object.keys(syncMeta).length > 0) {
          clean.description = `__syncMeta__[${JSON.stringify(syncMeta)}]__ ${clean.description || ""}`;
        }
        delete clean.settledAccountId;
        delete clean.settledTransactionId;
        delete clean.settledTransactionType;
      }
      return clean;
    });

    // meta table has a composite PK (userId, key) — must specify both columns for upsert conflict resolution
    const onConflictKey = map.local === "meta" ? "userId,key" : map.pk;
    const { error } = await supabase
      .from(map.remote)
      .upsert(payload, { onConflict: onConflictKey });

    if (error) {
      console.error(`[sync] PUSH ${map.local} FAILED:`, error);
      throw error;
    }
  }

  // ───── Step 2: Push local deletions ─────
  const localDeletions = await db.deletions.toArray();

  if (localDeletions.length > 0) {
    // 2a. Upsert tombstones to remote deletions table
    const tombPayload = localDeletions.map((d) => ({
      id: d.id, userId, tableName: d.tableName, deletedId: d.deletedId, updatedAt: d.updatedAt,
    }));

    const { error: tombErr } = await supabase
      .from("deletions")
      .upsert(tombPayload, { onConflict: "id" });
    if (tombErr) throw tombErr;

    // 2b. Delete the actual rows from remote tables
    for (const map of TABLE_MAPPINGS) {
      const ids = localDeletions
        .filter((d) => d.tableName === map.local)
        .map((d) => d.deletedId);

      if (ids.length === 0) continue;

      const { error } = await supabase
        .from(map.remote)
        .delete()
        .in(map.pk, ids);

      if (error) {
        throw error;
      }
    }

    // 2c. Clear the local deletions log — they've been pushed
    await db.deletions.bulkDelete(localDeletions.map((d) => d.id));
  }

  // ───── Step 3: Pull remote changes ─────
  for (const map of TABLE_MAPPINGS) {
    const { data: remoteRows, error } = await supabase
      .from(map.remote)
      .select("*")
      .gt("updatedAt", lastPull);

    if (error) {
      console.error(`[sync] PULL ${map.local} FAILED:`, error);
      throw error;
    }

    if (!remoteRows || remoteRows.length === 0) continue;

    const toPut: any[] = [];

    for (const r of remoteRows) {
      // Strip the userId — not stored locally
      const { userId: _, ...localPayload } = r;

      // Skip sync-internal meta keys coming from another device
      if (map.local === "meta" && META_SYNC_BLACKLIST.has(r.key)) continue;

      if (map.local === "accounts") {
        const match = (localPayload.notes || "").match(/^__syncMeta__\[(.*?)\]__ (.*)$/);
        if (match) {
          try {
            const meta = JSON.parse(match[1]);
            localPayload.tenure = meta.tenure || null;
            localPayload.color = meta.color || null;
          } catch (_) {
            localPayload.tenure = null;
            localPayload.color = null;
          }
          localPayload.notes = match[2];
        } else {
          // Backward compatibility for old tenure format
          const oldMatch = (localPayload.notes || "").match(/^__tenure__\[(.*?)\]__ (.*)$/);
          if (oldMatch) {
            localPayload.tenure = oldMatch[1] || null;
            localPayload.notes = oldMatch[2];
            localPayload.color = null;
          } else {
            localPayload.tenure = null;
            localPayload.color = null;
          }
        }
      }
      if (map.local === "debts") {
        const match = (localPayload.description || "").match(/^__syncMeta__\[(.*?)\]__ (.*)$/);
        if (match) {
          try {
            const meta = JSON.parse(match[1]);
            localPayload.settledAccountId = meta.settledAccountId || null;
            localPayload.settledTransactionId = meta.settledTransactionId || null;
            localPayload.settledTransactionType = meta.settledTransactionType || null;
          } catch (_) {
            localPayload.settledAccountId = null;
            localPayload.settledTransactionId = null;
            localPayload.settledTransactionType = null;
          }
          localPayload.description = match[2];
        } else {
          localPayload.settledAccountId = null;
          localPayload.settledTransactionId = null;
          localPayload.settledTransactionType = null;
        }
      }

      // Handle uniqueness constraint on "period" for months
      if (map.local === "months") {
        const existing = await db.months.where("period").equals(r.period).first();
        if (existing && existing.id !== r.id) {
          // Same period, different ID → merge into the remote ID
          const oldId = existing.id;
          const merged = { ...localPayload };
          if (existing.updatedAt > r.updatedAt) {
            merged.reflections = existing.reflections;
            merged.balanceAdjustmentNote = existing.balanceAdjustmentNote;
            merged.label = existing.label;
            merged.updatedAt = existing.updatedAt;
          }

          await db.transaction("rw", db.tables, async () => {
            await db.months.delete(oldId);
            await db.months.put(merged);
            // Re-parent child rows
            for (const childTable of [db.accounts, db.incomes, db.expenses, db.debts, db.savingsGoals] as any[]) {
              await childTable.where("monthId").equals(oldId).modify({ monthId: r.id });
            }
          });
          continue;
        }
      }

      // Last-write-wins merge: use the correct PK for lookup
      const pkValue = (r as any)[map.pk];
      const localRow = await (db[map.local] as any).get(pkValue);
      if (!localRow || r.updatedAt > (localRow.updatedAt || 0)) {
        if (map.local === "months") {
          await db.months.put(localPayload);
        } else {
          toPut.push(localPayload);
        }
      }
    }

    if (toPut.length > 0) {
      await (db[map.local] as any).bulkPut(toPut);
    }
  }

  // ───── Step 4: Pull remote deletions ─────
  const { data: remoteDeletions, error: delErr } = await supabase
    .from("deletions")
    .select("*")
    .gt("updatedAt", lastPull);
  if (delErr) throw delErr;

  if (remoteDeletions && remoteDeletions.length > 0) {
    // Process ALL deletions in a single transaction to avoid race conditions
    // (e.g., meta getting deleted while data tables still exist → auto-onboarding triggers)
    await db.transaction("rw", db.tables, async () => {
      for (const del of remoteDeletions) {
        const map = TABLE_MAPPINGS.find((m) => m.local === del.tableName);
        if (!map) continue;

        const localTable = db[map.local] as any;
        const localRow = await localTable.get(del.deletedId);
        if (localRow && (localRow.updatedAt || 0) < del.updatedAt) {
          await localTable.delete(del.deletedId);
        }
      }
    });
  }

  // ───── Step 5: Update sync timestamps ─────
  await setMeta("lastSyncedAt_push", syncTime);
  // Store actual syncTime as lastPull cursor so next incremental pull only fetches newer rows.
  // We subtract a 10s safety margin to avoid missing rows written concurrently.
  await setMeta("lastSyncedAt_pull", syncTime - 10_000);
  await setMeta("lastSyncedAt", syncTime);
}

/* ───────────────────── Wipe All Data ───────────────────── */

/**
 * Nuke all user data locally and remotely.
 * Does NOT use tombstones — directly deletes everything from Supabase,
 * then wipes local IndexedDB. Other tabs/devices will get a clean state
 * on their next full sync (lastSyncedAt is reset to 0).
 */
export async function wipeAllData(): Promise<void> {
  // 1. Delete ALL remote data for this user if cloud-connected (RLS ensures we only touch our own rows)
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const deleteRemote = async (table: string, pk: string) => {
          try {
            const { error } = await supabase!.from(table).delete().neq(pk, "_none_");
            if (error && !isTableMissing(error)) {
              console.warn(`[wipe] Failed to clear remote "${table}":`, error.message);
            }
          } catch (_) {}
        };

        await Promise.all([
          ...TABLE_MAPPINGS.map((m) => deleteRemote(m.remote, m.pk)),
          deleteRemote("deletions", "id"), // also clear old tombstones
        ]);
      }
    } catch (err) {
      console.warn("[wipe] Failed to clear remote data:", err);
    }
  }

  // 2. Wipe ALL local tables (including meta and deletions)
  await Promise.all(db.tables.map((t) => t.clear()));

  // 3. Reset sync timestamps so other tabs do a full re-pull
  await setMeta("lastSyncedAt", 0);
  await setMeta("lastSyncedAt_push", 0);
  await setMeta("lastSyncedAt_pull", 0);

  // 4. Notify all other open tabs via localStorage (fires the 'storage' event in other tabs)
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("clover-wipe", String(Date.now()));
    } catch (_) {}
  }
}

/* ───────────────────── Public API ───────────────────── */

let isSyncing = false;

import { toast } from "sonner";

export async function triggerSync(silent = true) {
  if (isSyncing) return;
  if (!isSupabaseConfigured || !supabase) {
    if (silent) return;
    throw new Error("Supabase is not configured.");
  }

  let session;
  try {
    const res = await supabase.auth.getSession();
    session = res.data.session;
  } catch (err) {
    if (silent) return;
    throw err;
  }

  if (!session) {
    if (silent) return;
    throw new Error("You must be logged in to sync.");
  }

  isSyncing = true;
  updateSyncState({ status: "syncing", error: null });

  try {
    // Manual triggers (silent=false) always do a full pull to recover any remote data the cursor missed
    await syncData(!silent);
    const lastSync = await getMeta<number>("lastSyncedAt", 0);
    updateSyncState({ status: "idle", lastSyncedAt: lastSync, error: null });
  } catch (err: any) {
    const msg = formatError(err);
    console.error("[sync] Failed:", msg, err);
    updateSyncState({ status: "error", error: msg });
    toast.error("Sync Failed", { description: msg });
    throw err;
  } finally {
    isSyncing = false;
  }
}

let syncDebounceTimer: NodeJS.Timeout | null = null;

export async function queueSync() {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
  } catch (_) {
    return;
  }

  if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => {
    triggerSync().catch(() => {});
  }, 2000);
}
