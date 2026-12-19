import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { balance } from "@/server/domain/workflow";
import { post } from "@/shared/ui";
import { Field, Panel, useDesk, values, yen } from "./context";

export function BudgetTransfers({
  labels,
}: {
  labels: ReadonlyMap<string, string>;
}) {
  const { data, org, t, online, flash, msg, names, date } = useDesk();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState("");
  const retry = useRef<{
    payload: string;
    key: ReturnType<typeof crypto.randomUUID>;
  } | null>(null);
  const budgets = data.budgets;
  const from = budgets.find((b) => b.id === source);
  const destinations = budgets.filter(
    (b) => b.year === from?.year && b.id !== source,
  );
  const available = from
    ? balance(
        from.total,
        data.entries.filter((e) => e.budgetId === source),
      ).left
    : 0;
  const category = (id: string) => budgets.find((b) => b.id === id);

  async function submit(form: HTMLFormElement) {
    if (busy) return;
    const fields = values(form);
    const input = {
      fromId: source,
      toId: fields.toId,
      amount: Number(fields.amount),
      reason: fields.reason?.trim(),
    };
    const payload = JSON.stringify(input);
    if (retry.current?.payload !== payload)
      retry.current = { payload, key: crypto.randomUUID() };
    setBusy(true);
    try {
      await post(
        "/api/v1/" + org.orgId + "/transfers",
        input,
        retry.current.key,
      );
      retry.current = null;
      form.reset();
      setSource("");
      flash(t("振替を記録しました。", "Transfer recorded.", "调拨已入账。"));
    } catch (error) {
      const code = (error as Error).message;
      if (code === "allocation_limit")
        flash(
          t(
            "振替先の配分上限を超えます。",
            "Destination allocation limit exceeded.",
            "调入科目金额将超出上限。",
          ),
        );
      else if (["budget", "invalid", "forbidden"].includes(code))
        flash(msg(code));
      else
        flash(
          t(
            "振替履歴を確認し、未反映なら同じ内容で再試行してください。",
            "Check recent transfers before retrying with the same details.",
            "请先核对调拨记录，未入账时在本页用相同内容重试。",
          ),
        );
    } finally {
      await client.invalidateQueries({ queryKey: ["workspace", org.orgId] });
      setBusy(false);
    }
  }

  return (
    <Panel title={t("予算の振替", "Budget transfer", "预算调拨")}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
      >
        <label className="field">
          {t("振替元", "From category", "调出科目")}
          <select
            value={source}
            required
            disabled={busy}
            onChange={(event) => setSource(event.target.value)}
          >
            <option value="">—</option>
            {budgets.map((b) => (
              <option key={b.id} value={b.id}>
                {labels.get(b.id)} · {b.year}
              </option>
            ))}
          </select>
        </label>
        {from && (
          <small>
            {t("振替可能額", "Available", "可调拨金额")}{" "}
            {yen(Math.max(0, available))}
          </small>
        )}
        {from && !destinations.length && (
          <p>
            {t(
              "同じ年度に別の費目を追加してください。",
              "Add another category in this fiscal year.",
              "请先在同一年度添加另一个科目。",
            )}
          </p>
        )}
        {destinations.length > 0 && (
          <fieldset className="stack" disabled={busy}>
            <Field
              key={source}
              name="toId"
              title={t("振替先", "To category", "调入科目")}
            >
              <option value="">—</option>
              {destinations.map((b) => (
                <option key={b.id} value={b.id}>
                  {labels.get(b.id)}
                </option>
              ))}
            </Field>
            <label className="field">
              {t("振替額（円）", "Transfer amount (JPY)", "调拨金额（日元）")}
              <input
                name="amount"
                type="number"
                required
                min={1}
                max={available}
              />
            </label>
            <label className="field">
              {t("振替理由", "Reason for transfer", "调拨原因")}
              <input required name="reason" pattern="(?=.*\S).{1,120}" />
            </label>
            <button className="btn" disabled={!online || available < 1}>
              {t("振替を実行", "Transfer funds", "确认调拨")}
            </button>
          </fieldset>
        )}
      </form>
      {data.transfers.length > 0 && (
        <h3>{t("最近の振替", "Recent transfers", "最近调拨")}</h3>
      )}
      {data.transfers.map((item) => (
        <div className="row" key={item.id}>
          <div className="grow">
            {category(item.fromId)?.year} · {labels.get(item.fromId)} →{" "}
            {labels.get(item.toId)}
            <small>
              {item.reason} · {names(item.memberId)} ·{" "}
              {date(item.createdAt, true)}
            </small>
          </div>
          <b>{yen(item.amount)}</b>
        </div>
      ))}
    </Panel>
  );
}
