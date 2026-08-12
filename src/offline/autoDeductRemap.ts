/**
 * Remap synthetic `pending:*` auto-deduct identities to the server winner when
 * create responses carry `auto_deduct_resolution: "replace"`.
 */

import type { TransactionAcceptedItem, TransactionRecord } from "../api/types";
import { offlineDb } from "./db";
import { sortLedgerTransactionsByDate } from "./transactionOutboxOverlay";

const TXLIST_PREFIX = "txlist:";

export type AutoDeductRemapResult =
  | { ok: true; remapped: number; remaps: Array<{ pendingTxId: string; serverTx: TransactionRecord }> }
  | { ok: false; reason: string };

export function acceptedItemToTransactionRecord(
  item: TransactionAcceptedItem | Record<string, unknown>,
): TransactionRecord | null {
  const txId = item.tx_id;
  if (typeof txId !== "string" || !txId.trim()) {
    return null;
  }
  return {
    tx_id: txId,
    date: String(item.date ?? "").slice(0, 10),
    description: String(item.description ?? ""),
    amount: String(item.amount ?? ""),
    source: String(item.source ?? "").trim(),
    currency: String(item.currency ?? "").toUpperCase(),
    tags: Array.isArray(item.tags) ? item.tags.map((t) => String(t)) : [],
    tx_type: String(item.tx_type ?? "EXPENSE"),
    category: String(item.category ?? ""),
    ...(item.bill != null && String(item.bill).trim() !== ""
      ? { bill: String(item.bill) }
      : {}),
    auto_deducted: Boolean(item.auto_deducted),
  };
}

export function pendingTxIdForAcceptedSlot(
  idempotencyKey: string,
  slotIndex: number,
  acceptedCount: number,
): string {
  const keyBase = `pending:${idempotencyKey}`;
  return acceptedCount === 1 ? keyBase : `${keyBase}:${slotIndex}`;
}

/**
 * Collect durable remaps for every `accepted[]` item with `auto_deduct_resolution === "replace"`.
 * Returns failure when a replace item lacks a usable server `tx_id`.
 */
export function collectAutoDeductReplaceRemaps(
  idempotencyKey: string,
  responseData: unknown,
): AutoDeductRemapResult {
  if (responseData == null) {
    return { ok: true, remapped: 0, remaps: [] };
  }
  if (typeof responseData !== "object") {
    return { ok: false, reason: "Malformed transaction create response." };
  }
  const accepted = (responseData as { accepted?: unknown }).accepted;
  if (accepted === undefined) {
    return { ok: true, remapped: 0, remaps: [] };
  }
  if (!Array.isArray(accepted)) {
    return { ok: false, reason: "Malformed transaction create response (accepted)." };
  }
  const remaps: Array<{ pendingTxId: string; serverTx: TransactionRecord }> = [];
  for (let i = 0; i < accepted.length; i += 1) {
    const item = accepted[i];
    if (!item || typeof item !== "object") {
      continue;
    }
    const resolution = (item as TransactionAcceptedItem).auto_deduct_resolution;
    if (resolution !== "replace") {
      continue;
    }
    const serverTx = acceptedItemToTransactionRecord(item as TransactionAcceptedItem);
    if (!serverTx) {
      return {
        ok: false,
        reason: "Auto-deduct replace response missing server tx_id.",
      };
    }
    remaps.push({
      pendingTxId: pendingTxIdForAcceptedSlot(idempotencyKey, i, accepted.length),
      serverTx,
    });
  }
  return { ok: true, remapped: remaps.length, remaps };
}

/** Swap `pending:*` rows for server winner rows in every materialized `txlist:*` cache. */
export async function writeAutoDeductReplaceRemapsToCaches(
  remaps: Array<{ pendingTxId: string; serverTx: TransactionRecord }>,
): Promise<void> {
  if (remaps.length === 0) {
    return;
  }
  const rows = await offlineDb.caches.toArray();
  for (const row of rows) {
    if (!row.id.startsWith(TXLIST_PREFIX) || !Array.isArray(row.payload)) {
      continue;
    }
    const list = row.payload as TransactionRecord[];
    let changed = false;
    for (const { pendingTxId, serverTx } of remaps) {
      const pendingIdx = list.findIndex((t) => t.tx_id === pendingTxId);
      if (pendingIdx < 0) {
        continue;
      }
      const serverIdx = list.findIndex((t) => t.tx_id === serverTx.tx_id);
      if (serverIdx >= 0 && serverIdx !== pendingIdx) {
        list.splice(pendingIdx, 1);
        changed = true;
        continue;
      }
      list[pendingIdx] = { ...serverTx, tags: [...(serverTx.tags ?? [])] };
      changed = true;
    }
    if (changed) {
      list.sort(sortLedgerTransactionsByDate);
      await offlineDb.caches.put({ id: row.id, payload: list, fetchedAt: row.fetchedAt });
    }
  }
}

/**
 * Parse create response and durably remap replace identities.
 * No-op success when there are no `replace` items (including non-auto-deduct creates).
 */
export async function applyAutoDeductReplaceRemap(args: {
  idempotencyKey: string;
  responseData: unknown;
}): Promise<AutoDeductRemapResult> {
  const collected = collectAutoDeductReplaceRemaps(args.idempotencyKey, args.responseData);
  if (!collected.ok) {
    return collected;
  }
  const remaps = collected.remaps;
  if (remaps.length === 0) {
    return collected;
  }
  try {
    await writeAutoDeductReplaceRemapsToCaches(remaps);
  } catch {
    return { ok: false, reason: "Failed to persist auto-deduct replace remap." };
  }
  return collected;
}
