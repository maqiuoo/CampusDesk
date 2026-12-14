import { createContext, useContext, useState, type ReactNode } from "react";
import { useLang } from "@/shared/ui";
import type { Workspace } from "@/server/services/api";
import type { Operation, operations } from "@/shared/schema";
import { z } from "zod";
export type Result = {
  id?: string;
  link?: string;
  warning?: boolean;
  draft?: {
    title: string;
    body: string;
    amount: number;
    start?: string;
    end?: string;
    values?: Record<string, string>;
  } | null;
  model?: string;
  resourceId?: string | null;
  slots?: { start: string; end: string }[];
};
export type Run = <K extends Operation>(
  op: K,
  payload: z.input<(typeof operations)[K]>,
) => Promise<Result | undefined>;
export type DeskState = {
  data: Workspace;
  write: boolean;
  base: string;
  run: Run;
  flash: (message: string) => void;
  online: boolean;
};
export const Group = createContext<DeskState | null>(null);
export function budgetLabels(budgets: Workspace["budgets"]) {
  // Match the ID in the annual CSV when two categories share a name.
  const groups = new Map<string, string[]>();
  for (const b of budgets) {
    const key = b.year + ":" + b.name;
    const ids = groups.get(key) ?? [];
    ids.push(b.id);
    groups.set(key, ids);
  }
  const labels = new Map(budgets.map((b) => [b.id, b.name]));
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    const prefixes = new Set(ids.map((id) => id.slice(0, 8)));
    for (const id of ids) {
      const code = prefixes.size === ids.length ? id.slice(0, 8) : id;
      labels.set(id, labels.get(id) + " · #" + code);
    }
  }
  return labels;
}

export function useDesk() {
  const c = useContext(Group)!;
  const lang = useLang(),
    { t } = lang;
  const { data } = c;
  const names = (id: string) =>
    data.members.find((m) => m.id === id)?.name ?? "—";
  const label = (s: string) =>
    ({
      draft: t("下書き", "Draft", "草稿"),
      in_review: t("承認待ち", "In review", "审批中"),
      approved: t("承認済み", "Approved", "已批准"),
      returned: t("差戻し", "Returned", "已退回"),
      rejected: t("却下", "Rejected", "已驳回"),
      withdrawn: t("取下げ", "Withdrawn", "已撤回"),
      ordered: t("発注済み", "Ordered", "已下单"),
      delivered: t("納品済み", "Delivered", "已到货"),
      inspected: t("検収済み", "Inspected", "已验收"),
      closed: t("完了", "Closed", "完成"),
      approve: t("承認", "Approve", "批准"),
      reject: t("却下", "Reject", "驳回"),
      return: t("差戻し", "Return", "退回"),
      withdraw: t("取下げ", "Withdraw", "撤回"),
      order: t("発注", "Order", "下单"),
      deliver: t("納品", "Receive", "到货"),
      inspect: t(
        "品目・数量を確認して検収",
        "Confirm items and quantity",
        "确认品目数量并验收",
      ),
      close: t("完了にする", "Close", "完结"),
      external: t("学外提出を記録", "Mark submitted", "记录对外提交"),
      cancel: t("キャンセル", "Cancel", "取消"),
      submit: t("申請する", "Submit", "提交申请"),
      resubmit: t("再申請", "Resubmit", "重新申请"),
      pending: t("承認待ち", "Pending", "待确认"),
      confirmed: t("予約済み", "Booked", "已预约"),
      checked_in: t("利用中", "In use", "使用中"),
      cancelled: t("キャンセル済み", "Cancelled", "已取消"),
      completed: t("利用終了", "Completed", "已结束"),
      released: t("自動解放", "Released", "自动释放"),
      check_in: t("チェックイン", "Check in", "签到"),
      check_out: t("チェックアウト", "Check out", "签退"),
      confirm: t("予約を承認", "Confirm", "确认预约"),
      weekly: t("週報の提出", "Weekly report", "提交周报"),
    })[s] ?? s;
  return {
    ...c,
    ...lang,
    names,
    label,
    org: data.org,
    me: data.me,
    admin: data.admin,
    people: data.members.filter(
      (m) => m.active && !["Viewer", "OB"].includes(m.role),
    ),
    save: t("保存", "Save", "保存"),
    empty: t("まだありません", "No entries yet", "暂无记录"),
  };
}
export const yen = (n: number) =>
  new Intl.NumberFormat("ja-JP", { style: "currency", currency: "JPY" }).format(
    n,
  );
export function local(d: Date | string) {
  return new Date(+new Date(d) + 32400000).toISOString().slice(0, 16);
}
export function tokyo(d: string) {
  return d + ":00+09:00";
}
export const values = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;
export function Panel({
  title,
  extra,
  children,
}: {
  title?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      {(title || extra) && (
        <div className="line panelhead">
          <h2>{title}</h2>
          {extra}
        </div>
      )}
      {children}
    </section>
  );
}
export function Badge({ s }: { s: string }) {
  const { label } = useDesk();
  return <span className={"badge " + s}>{label(s)}</span>;
}
export function Field({
  name,
  title,
  value,
  type = "text",
  optional = false,
  children,
  placeholder,
}: {
  name: string;
  title: string;
  value?: string | number;
  type?: string;
  optional?: boolean;
  children?: ReactNode;
  placeholder?: string;
}) {
  return (
    <label className="field">
      {title}
      {children ? (
        <select name={name} required={!optional} defaultValue={value}>
          {children}
        </select>
      ) : type === "textarea" ? (
        <textarea
          name={name}
          required={!optional}
          defaultValue={value}
          placeholder={placeholder}
        />
      ) : (
        <input
          name={name}
          type={type}
          defaultValue={value}
          required={!optional}
          placeholder={placeholder}
        />
      )}
    </label>
  );
}
export function MemberSelect({
  name = "memberId",
  title,
}: {
  name?: string;
  title?: string;
}) {
  const { people, t } = useDesk();
  return (
    <Field name={name} title={title ?? t("メンバー", "Member", "成员")}>
      {people.map((m) => (
        <option value={m.id} key={m.id}>
          {m.name}
        </option>
      ))}
    </Field>
  );
}
export function Save({ children }: { children?: ReactNode }) {
  const { save } = useDesk();
  return (
    <button className="btn primary" type="submit">
      {children ?? save}
    </button>
  );
}
export function Search({ onChange }: { onChange: (v: string) => void }) {
  const { t } = useLang();
  const [q, set] = useState("");
  return (
    <input
      type="search"
      className="search"
      aria-label={t("検索", "Search", "搜索")}
      placeholder={t("検索…", "Search…", "搜索…")}
      value={q}
      onChange={(e) => {
        set(e.target.value);
        onChange(e.target.value.toLowerCase());
      }}
    />
  );
}
