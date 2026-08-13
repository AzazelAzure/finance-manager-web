import { toNumber } from "./money";

const EPS = 0.01;

export type SourceBalanceInvariantRow = {
  amount: string | number;
  opening_amount?: string | number | null;
  transaction_sum?: string | number | null;
};

/** True when tracker amount diverges from opening + all-time ledger after overlay. */
export function sourceBalanceInvariantBroken(row: SourceBalanceInvariantRow): boolean {
  if (row.opening_amount == null || row.opening_amount === "") {
    return false;
  }
  if (row.transaction_sum == null || row.transaction_sum === "") {
    return false;
  }
  const amount = toNumber(row.amount);
  const opening = toNumber(row.opening_amount);
  const sum = toNumber(row.transaction_sum);
  if (amount == null || opening == null || sum == null) {
    return false;
  }
  return Math.abs(amount - (opening + sum)) > EPS;
}

export function sourceRebuildRowFlagged(row: {
  unexplained: string | number;
  current_amount: string | number;
  transaction_sum: string | number;
}): boolean {
  const unexplained = Math.abs(toNumber(row.unexplained) ?? 0);
  const current = toNumber(row.current_amount) ?? 0;
  const sum = toNumber(row.transaction_sum) ?? 0;
  return unexplained > EPS || Math.abs(current - sum) > EPS;
}
