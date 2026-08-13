import { describe, expect, it } from "vitest";
import { sourceBalanceInvariantBroken } from "./sourceBalanceInvariant";

describe("sourceBalanceInvariantBroken", () => {
  it("does not banner when pending overlay keeps amount = opening + transaction_sum", () => {
    expect(
      sourceBalanceInvariantBroken({
        amount: "960.00",
        opening_amount: "1000.00",
        transaction_sum: "-40.00",
      }),
    ).toBe(false);
  });

  it("does not banner when ledger fields are missing (old snapshot cache)", () => {
    expect(sourceBalanceInvariantBroken({ amount: "4054.00" })).toBe(false);
  });

  it("banners when tracker amount diverges from opening + ledger", () => {
    expect(
      sourceBalanceInvariantBroken({
        amount: "4054.00",
        opening_amount: "1000.00",
        transaction_sum: "-30.00",
      }),
    ).toBe(true);
  });
});
