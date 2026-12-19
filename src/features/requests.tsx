import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useSearchParams } from "next/navigation";
import { Plus, Sparkles, Printer, FileText } from "lucide-react";
import { steps, fields, dynamicSchema, type Input } from "@/shared/schema";
import { type Application } from "@prisma/client";
import {
  Panel,
  Badge,
  budgetLabels,
  useDesk,
  Search,
  yen,
  Field,
  Save,
  values,
  type Result,
  type Run,
} from "./context";
import { Modal } from "@/shared/ui";
export function Requests({ id }: { id?: string }) {
  const { data, base, t, names, date, label, write, empty } = useDesk();
  const [q, set] = useState(""),
    [status, filter] = useState(""),
    [edit, editing] = useState(false);
  const selected = data.requests.find((r) => r.id === id);
  if (id === "new" || edit)
    return write ? <Create old={selected} /> : <p>403</p>;
  if (id)
    return selected ? (
      <Details row={selected} edit={() => editing(true)} />
    ) : (
      <p>404</p>
    );
  const rows = data.requests.filter(
    (r) =>
      (!status || r.status === status) &&
      (r.title + names(r.memberId)).toLowerCase().includes(q),
  );
  return (
    <Panel>
      <div className="actions filters">
        <Search onChange={set} />
        <select aria-label="Status" onChange={(e) => filter(e.target.value)}>
          <option value="">
            {t("すべての状態", "All statuses", "全部状态")}
          </option>
          {[...new Set(data.requests.map((r) => r.status))].map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </select>
        {write && (
          <a className="btn primary" href={base + "requests/new"}>
            <Plus size={17} />
            {t("新規申請", "New request", "新建申请")}
          </a>
        )}
      </div>
      {rows.map((r) => (
        <a className="row" key={r.id} href={base + "requests/" + r.id}>
          <div className="grow">
            <b>{r.title}</b>
            <small>
              {data.forms.find((f) => f.id === r.formId)?.name} ·{" "}
              {names(r.memberId)} · {date(r.createdAt)}
            </small>
          </div>
          <strong>{r.amount ? yen(r.amount) : ""}</strong>
          <Badge s={r.status} />
        </a>
      ))}
      {!rows.length && empty}
    </Panel>
  );
}
export function Assistant({
  formId,
  apply,
}: {
  formId?: string;
  apply: (r: Result) => void;
}) {
  const { t, msg, flash, run } = useDesk();
  const [input, set] = useState(""),
    [model, show] = useState("");
  return (
    <details className="assist">
      <summary className="inlineRow">
        <Sparkles size={17} />
        {t("AIで下書き", "Draft with AI", "AI 起草")}
      </summary>
      <div className="stack mt-3">
        <label className="field">
          {t(
            "貼り付けた文章を解析します。機密情報は除いてください。",
            "Only paste non-confidential text for processing.",
            "仅粘贴可供分析的非机密文本。",
          )}
          <textarea
            placeholder={
              formId
                ? "品名：USBメモリ　税込 3,000円"
                : "明日 14:00 ゼミ室 A を2時間"
            }
            value={input}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={!input}
          className="btn"
          onClick={async () => {
            const r = await run("ai", {
              feature: formId ? "request" : "reservation",
              input,
              formId,
            });
            if (!r) return;
            show(r.model ?? "");
            if (r.draft) apply(r);
            else flash(msg("ai"));
          }}
        >
          {t("下書きを作成", "Generate draft", "生成草稿")}
        </button>
        {model && (
          <small>
            {model} ·{" "}
            {t(
              "各項目を確認してから送信してください。",
              "Review each field before submitting.",
              "提交前请逐项确认。",
            )}
          </small>
        )}
      </div>
    </details>
  );
}
async function fileId(run: Run, file: File, remaining: number, remainingBytes: number) {
  const pdf = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]!);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const result = await run("files", { pdf, remaining, remainingBytes });
  return result?.id;
}
function Create({ old }: { old?: Application }) {
  const { data, org, t, run, flash, msg, base, label } = useDesk();
  const labels = budgetLabels(data.budgets);
  const correction = useSearchParams().get("booking");
  const [fid, select] = useState(
    old?.formId ??
      data.forms.find(
        (f) => f.kind === (correction ? "correction" : "purchase"),
      )?.id ??
      data.forms[0]!.id,
  );
  const form = data.forms.find((f) => f.id === fid)!;
  const defs = fields.parse(form.fields);
  const [draft, setDraft] = useState<Result["draft"]>(),
    [sending, setSending] = useState(false);
  const { register, setValue, control } = useForm({
    defaultValues: {
      amount: old?.amount ?? 0,
      title: old?.title ?? "",
      body: old?.body ?? "",
    },
  });
  const amount = useWatch({ control, name: "amount" });
  const previous = old?.values as Record<string, string> | undefined;
  return (
    <Panel
      title={
        old
          ? t("編集", "Edit", "编辑")
          : t("新規申請", "New request", "新建申请")
      }
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (sending) return;
          setSending(true);
          const fd = new FormData(e.currentTarget),
            save =
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "value",
              ) === "draft";
          try {
            const uploads = Array.from(fd.values()).filter(
              (value): value is File => value instanceof File && value.size > 0,
            );
            if (uploads.some((f) => f.size > 3145728 || f.type !== "application/pdf")) {
              flash("PDF · 3 MB");
              return;
            }
            // Check capacity for all pending PDFs before storing the first one.
            let remaining = uploads.length;
            let remainingBytes = uploads.reduce((sum, file) => sum + file.size, 0);
            const dynamic: Record<string, string> = {};
            for (const [i, f] of defs.entries()) {
              const val = fd.get("v" + i);
              if (val instanceof File && val.size) {
                const id = await fileId(run, val, remaining, remainingBytes);
                if (!id) return;
                remaining--;
                remainingBytes -= val.size;
                dynamic[f.key] = id;
              } else {
                dynamic[f.key] = val instanceof File
                  ? (previous?.[f.key] ?? "")
                  : String(val ?? "");
              }
              if (
                form.kind === "correction" &&
                (f.key === "開始" || f.key === "終了")
              )
                dynamic[f.key] = dynamic[f.key]?.slice(0, 16) ?? "";
            }
            if (!save && !dynamicSchema(defs).safeParse(dynamic).success) {
              flash(msg("invalid"));
              return;
            }
            const attachment = fd.get("file") as File | null;
            let file = old?.file ?? undefined;
            if (attachment?.size) {
              file = await fileId(run, attachment, remaining, remainingBytes);
              if (!file) return;
            }
            const r = await run("requests", {
              id: old?.id,
              formId: fid,
              title: String(fd.get("title")),
              amount: Number(fd.get("amount")),
              body: String(fd.get("body")),
              values: dynamic,
              budgetId: String(fd.get("budgetId") || "") || undefined,
              bookingId: String(fd.get("bookingId") || "") || undefined,
              file,
              draft: save,
            });
            if (r) location.assign(base + "requests/" + r.id);
          } catch {
            flash("PDF · 3 MB");
          } finally {
            setSending(false);
          }
        }}
      >
        <label className="field">
          {t("申請の種類", "Request type", "申请类型")}
          <select
            value={fid}
            disabled={!!old}
            onChange={(e) => {
              select(e.target.value);
              setDraft(null);
            }}
          >
            {data.forms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <Assistant
          formId={fid}
          apply={(r) => {
            const d = r.draft!;
            setDraft(d);
            setValue("title", d.title);
            setValue("amount", d.amount);
            setValue("body", d.body);
          }}
        />
        <label className="field">
          {t("件名", "Title", "标题")}
          <input {...register("title")} maxLength={120} required />
        </label>
        <div className="cols">
          <label className="field">
            {t(
              "金額（税込・円）",
              "Amount (JPY incl. tax)",
              "含税金额（日元）",
            )}
            <input
              type="number"
              min={form.kind === "purchase" ? 1 : 0}
              {...register("amount", { valueAsNumber: true })}
              required
            />
          </label>
          {form.kind === "purchase" && (
            <Field
              title={t("予算費目", "Budget", "预算科目")}
              name="budgetId"
              value={old?.budgetId ?? ""}
              optional
            >
              <option value="">—</option>
              {data.budgets
                .filter((b) => b.year === org.year)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {labels.get(b.id)}
                  </option>
                ))}
            </Field>
          )}
        </div>
        {form.kind === "correction" && (
          <Field
            name="bookingId"
            title={t("利用実績", "Usage record", "使用记录")}
            value={old?.bookingId ?? correction ?? ""}
          >
            <option value="">—</option>
            {data.bookings
              .filter(
                (b) =>
                  b.memberId === data.me.id &&
                  ["completed", "released", "cancelled"].includes(b.status),
              )
              .map((b) => (
                <option value={b.id} key={b.id}>
                  {data.resources.find((r) => r.id === b.resourceId)?.name} ·{" "}
                  {new Date(b.start).toLocaleString("ja", {
                    timeZone: "Asia/Tokyo",
                  })}
                </option>
              ))}
          </Field>
        )}
        {defs.map((f, i) => {
          const key = fid + i + (draft?.values?.[f.key] ?? ""),
            value = draft?.values?.[f.key] ?? previous?.[f.key];
          return f.type === "file" ? (
            <label key={key} className="field">
              {f.key} · PDF
              <input
                type="file"
                name={"v" + i}
                accept="application/pdf"
                required={f.required && !value}
              />
            </label>
          ) : (
            <Field
              key={key}
              name={"v" + i}
              title={f.key}
              type={form.kind === "correction" ? "datetime-local" : f.type}
              optional={!f.required}
              value={value}
            >
              {f.type === "select"
                ? f.options.map((x) => <option key={x}>{x}</option>)
                : undefined}
            </Field>
          );
        })}
        <label className="field">
          {t("内容・目的", "Details", "内容与用途")}
          <textarea {...register("body")} />
        </label>
        <label className="field">
          {t("見積書", "Quote", "报价单")} · PDF ≤ 3 MB
          <input name="file" type="file" accept="application/pdf" />
        </label>
        <p className="muted">
          {t("承認ルート", "Approval route", "审批路线")}　
          {[
            ...form.route,
            ...(form.extra && amount >= org.threshold ? [form.extra] : []),
          ].join(" → ")}
        </p>
        {draft && (
          <label>
            <input type="checkbox" required />{" "}
            {t(
              "下書きの全項目を確認しました",
              "I verified all draft fields",
              "我已逐项确认草稿",
            )}
          </label>
        )}
        <div className="actions">
          <button className="btn primary" disabled={sending}>
            {label(old?.status === "returned" ? "resubmit" : "submit")}
          </button>
          <button
            value="draft"
            formNoValidate
            className="btn"
            disabled={sending}
          >
            {label("draft")}
          </button>
          <a href={base + "requests"} className="link">
            {label("cancel")}
          </a>
        </div>
      </form>
    </Panel>
  );
}
function Details({ row: r, edit }: { row: Application; edit: () => void }) {
  const { t, names, data, admin, me, write, run, label, date } = useDesk();
  const [action, choose] = useState<Input<"decisions">["action"]>();
  const own = me.id === r.memberId,
    route = steps.parse(r.steps);
  const form = data.forms.find((f) => f.id === r.formId)!;
  const actions: Input<"decisions">["action"][] = [];
  const editable = own && ["draft", "returned"].includes(r.status);
  if (write && own && (editable || r.status === "in_review"))
    actions.push("withdraw");
  if (
    me.role !== "Viewer" &&
    !own &&
    r.status === "in_review" &&
    route[r.step]?.people.includes(me.id)
  )
    actions.push("approve", "return", "reject");
  if (write && (own || admin)) {
    if (form.kind === "purchase") {
      if (r.status === "approved") actions.push("order", "cancel");
      if (r.status === "ordered") actions.push("deliver");
      if (r.status === "inspected") actions.push("close");
    }
    if (
      !r.external &&
      ["approved", "ordered", "delivered", "inspected", "closed"].includes(
        r.status,
      )
    )
      actions.push("external");
  }
  if (write && r.status === "delivered" && data.positions.includes("検収担当"))
    actions.push("inspect");
  const link = (id: string) => (
    <a
      className="link inlineRow"
      href={"/api/v1/" + data.org.orgId + "/files?id=" + r.id + "&file=" + id}
    >
      <FileText size={16} />
      PDF
    </a>
  );
  return (
    <div className="split">
      <Panel title={r.title} extra={<Badge s={r.status} />}>
        <div className="stack">
          <small>
            {form.name} · v{r.version} · {names(r.memberId)} ·{" "}
            {date(r.createdAt, true)}
          </small>
          <h2>{yen(r.amount)}</h2>
          <p className="whitespace-pre-wrap">{r.body}</p>
          {Object.entries(r.values as Record<string, string>).map(([k, v]) => (
            <div className="line" key={k}>
              <b>{k}</b>
              {v &&
              fields
                .parse(r.fields)
                .some((f) => f.key === k && f.type === "file")
                ? link(v)
                : v}
            </div>
          ))}
          {r.file && link(r.file)}
          <div className="actions noprint">
            {write && editable && (
              <button className="btn primary" onClick={edit}>
                {t("編集", "Edit", "编辑")}
              </button>
            )}
            {actions.map((a, i) => (
              <button
                key={a}
                className={"btn " + (!i ? "primary" : "")}
                onClick={() => choose(a)}
              >
                {label(a)}
              </button>
            ))}
            <button className="btn" onClick={() => window.print()}>
              <Printer size={17} />
              PDF
            </button>
          </div>
        </div>
      </Panel>
      <Panel
        title={t("承認ルート・履歴", "Approval history", "审批流程与历史")}
      >
        {route.map((s, i) => (
          <div key={i} className="row">
            <div>
              <b>
                {i + 1}. {s.position} {s.escalated ? "→ Owner" : ""}
              </b>
              <small>{s.people.map(names).join(" / ")}</small>
            </div>
            {r.status === "in_review" && i === r.step && <Badge s={r.status} />}
          </div>
        ))}
        {data.events
          .filter((e) => e.requestId === r.id)
          .map((e) => (
            <div key={e.id} className="row">
              <div>
                <b>
                  {label(e.action)} · {names(e.memberId)}
                </b>
                <small>{date(e.createdAt, true)}</small>
                {!["submit", "resubmit"].includes(e.action) && e.note}
              </div>
            </div>
          ))}
      </Panel>
      {action && (
        <Modal close={() => choose(undefined)} title={label(action)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const note = values(e.currentTarget).note!;
              if (
                await run("decisions", { id: r.id, action, step: r.step, note })
              )
                choose(undefined);
            }}
          >
            <p>
              {r.title} · {yen(r.amount)}
            </p>
            <Field
              name="note"
              type="textarea"
              title={t("理由・コメント", "Reason or comment", "理由或备注")}
              optional={!["return", "reject"].includes(action)}
            />
            <Save>{label(action)}</Save>
          </form>
        </Modal>
      )}
    </div>
  );
}
