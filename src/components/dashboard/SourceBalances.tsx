import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card } from "../ui/Card";
import { formatMoney, toNumber } from "../../lib/money";
import { sourceBalanceInvariantBroken } from "../../lib/sourceBalanceInvariant";
import { tr, useLocale } from "../../lib/i18n";

type Row = {
  source: string;
  acc_type: string;
  amount: string;
  currency: string;
  opening_amount?: string;
  transaction_sum?: string;
};

type Props = { rows: Row[] };

export function SourceBalances({ rows }: Props): ReactNode {
  const locale = useLocale();
  const visibleRows = rows.filter((row) => String(row.source ?? "").trim().toLowerCase() !== "unknown");
  const showMismatchBanner = visibleRows.some((row) => sourceBalanceInvariantBroken(row));
  return (
    <Card>
      <h3 className="muted" style={{ margin: "0 0 0.75rem" }}>
        {tr("dashboard.balances.title", locale)}
      </h3>
      {showMismatchBanner ? (
        <p className="muted-text" role="status" style={{ margin: "0 0 0.75rem" }}>
          {tr("dashboard.balances.mismatch", locale)}{" "}
          <Link to="/app/data?tab=sources&recalculate=1">{tr("dashboard.balances.recalculateLink", locale)}</Link>
        </p>
      ) : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{tr("dashboard.balances.col.source", locale)}</th>
              <th>{tr("dashboard.balances.col.type", locale)}</th>
              <th className="num">{tr("dashboard.balances.col.balance", locale)}</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((src) => {
              const n = toNumber(src.amount);
              const neg = n != null && n < 0;
              return (
                <tr key={src.source}>
                  <td>{src.source}</td>
                  <td>
                    <span className="tx-badge tx-badge--muted">{src.acc_type || tr("dashboard.na", locale)}</span>
                  </td>
                  <td className={`num ${neg ? "balance-neg" : ""}`}>
                    {neg ? (
                      <>
                        <AlertTriangle className="balance-neg-icon" size={16} aria-hidden />
                        <span className="sr-only">Negative balance: </span>
                      </>
                    ) : null}
                    {formatMoney(src.amount, src.currency)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
