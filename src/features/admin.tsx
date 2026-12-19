import { useState } from "react";
import { BudgetExports } from "./exports";
import { BudgetTransfers } from "./transfers";
import { balance } from "@/server/domain/workflow";
import {
  budgetLabels,
  Panel,
  Field,
  Save,
  values,
  MemberSelect,
  Search,
  yen,
  useDesk,
} from "./context";
import { fields } from "@/shared/schema";
import { Modal } from "@/shared/ui";
export function Admin({ page }: { page: string }) {
  const { data, names, date, run, base, empty, label } = useDesk();
  const [q, set] = useState("");
  if (page === "budget") return <Budget />;
  if (page === "members") return <Members />;
  if (page === "settings") return <Settings />;
  if (page === "notices")
    return (
      <Panel>
        {data.notices.map((n) => (
          <a
            className="row"
            href={base + n.link}
            key={n.id}
            onClick={async (e) => {
              e.preventDefault();
              if (!n.seen) await run("notices", { id: n.id });
              location.href = base + n.link;
            }}
          >
            <div>
              {!n.seen && "● "}
              {label(n.message)}
            </div>
            <small>{date(n.createdAt, true)}</small>
          </a>
        ))}
        {!data.notices.length && empty}
      </Panel>
    );
  return (
    <Panel>
      <Search onChange={set} />
      {data.logs
        .filter((l) =>
          (l.action + names(l.memberId) + l.target).toLowerCase().includes(q),
        )
        .map((l) => (
          <details className="py-3 border-b border-slate-200" key={l.id}>
            <summary>
              {l.action} · {names(l.memberId)} · {date(l.createdAt, true)}
            </summary>
            <small>{l.target}</small>
            <p>
              {l.before} → {l.after}
            </p>
          </details>
        ))}
    </Panel>
  );
}
function Budget() {
  const { data, admin, org, t, run, empty, write } = useDesk();
  const labels = budgetLabels(data.budgets);
  return (
    <div className="split">
      <div className="stack">
        {data.budgets.map((b) => {
          const a = balance(
            b.total,
            data.entries.filter((e) => e.budgetId === b.id),
          );
          return (
            <Panel title={labels.get(b.id) + " · " + b.year} key={b.id}>
              {[
                [t("配分", "Allocation", "分配"), b.total],
                [t("見込", "Planned", "预计"), a.planned],
                [t("実績", "Actual", "实际"), a.actual],
                [t("残高", "Balance", "余额"), a.left],
              ].map(([name, n]) => (
                <div key={name} className="row">
                  {name}
                  <b>{yen(Number(n))}</b>
                </div>
              ))}
            </Panel>
          );
        })}
        {!data.budgets.length && empty}
      </div>
      {write && (admin || data.positions.some((p) => p.startsWith("会計"))) && (
        <div className="stack">
          {admin && <BudgetExports key={org.orgId + data.me.id} />}
          {admin && (
            <BudgetTransfers
              key={"transfers-" + org.orgId + data.me.id}
              labels={labels}
            />
          )}
          <Panel
            title={
              t("予算費目を追加", "Add category", "添加预算科目") +
              " · " +
              org.year
            }
          >
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const v = values(e.currentTarget);
                await run("budgets", { name: v.name!, total: +v.total! });
              }}
            >
              <Field name="name" title={t("費目名", "Category", "科目名")} />
              <Field
                name="total"
                type="number"
                title={t("金額（円）", "Amount (JPY)", "金额（日元）")}
              />
              <Save />
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
}
function Members() {
  const { data, t, run, org, admin, people, empty } = useDesk();
  const [url, show] = useState(""),
    [id, choose] = useState(""),
    [q, set] = useState("");
  const selected = data.members.find((m) => m.id === id);
  const position = (
    <Field optional name="position" title={t("役職", "Position", "职务")}>
      <option value="">—</option>
      {org.positions.map((p) => (
        <option key={p}>{p}</option>
      ))}
    </Field>
  );
  const role = (
    <Field
      name="role"
      value={selected?.role ?? "Member"}
      title={t("権限", "Role", "权限")}
    >
      {["Member", "Admin", "Viewer"].map((r) => (
        <option key={r}>{r}</option>
      ))}
    </Field>
  );
  const candidates = people.filter((m) => m.role !== "Owner");
  return (
    <div className="split">
      <Panel>
        <Search onChange={set} />
        {data.members
          .filter((m) => m.active && m.name.toLowerCase().includes(q))
          .map((m) => (
            <div className="row" key={m.id}>
              <div className="grow">
                <b>{m.name}</b>
                <small>
                  {m.role} ·{" "}
                  {data.assignments
                    .filter((a) => a.memberId === m.id)
                    .map((a) => a.position)
                    .join("、")}
                </small>
              </div>
              {admin && (
                <button className="link" onClick={() => choose(m.id)}>
                  {t("編集", "Edit", "编辑")}
                </button>
              )}
            </div>
          ))}
      </Panel>
      {admin && (
        <div className="stack">
          {!org.demo && (
            <Panel title={t("メンバーを招待", "Invite member", "邀请成员")}>
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const v = values(e.currentTarget);
                  const r = await run("invites", {
                    role: v.role as "Member",
                    position: v.position || undefined,
                  });
                  if (r?.link) show(location.origin + r.link);
                }}
              >
                {role}
                {position}
                <Save>
                  {t("招待リンクを発行", "Create invite link", "生成邀请链接")}
                </Save>
                {url && (
                  <label className="field">
                    72 h
                    <input
                      readOnly
                      onFocus={(e) => e.target.select()}
                      value={url}
                    />
                  </label>
                )}
              </form>
            </Panel>
          )}
          <Panel title={t("年度切替・役職交代", "Year handover", "年度交接")}>
            {candidates.length ? (
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const v = values(e.currentTarget);
                  if (
                    confirm(
                      t(
                        "前任者をOBにして役職を移しますか？",
                        "Transfer positions and mark the outgoing member as alumni?",
                        "将原成员转为毕业生并交接职务？",
                      ),
                    )
                  )
                    await run("handover", {
                      outgoing: v.outgoing!,
                      incoming: v.incoming!,
                      year: +v.year!,
                    });
                }}
              >
                <Field
                  name="year"
                  type="number"
                  title={t("年度", "Year", "年度")}
                  value={org.year + 1}
                />
                <Field
                  name="outgoing"
                  title={t("前任者", "Outgoing", "离任成员")}
                >
                  {candidates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Field>
                <MemberSelect
                  name="incoming"
                  title={t("後任者", "Incoming", "接任成员")}
                />
                <Save />
              </form>
            ) : (
              empty
            )}
          </Panel>
        </div>
      )}
      {selected && (
        <Modal title={selected.name} close={() => choose("")}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = values(e.currentTarget);
              if (
                await run("members", {
                  memberId: id,
                  role: v.role as "Member" | undefined,
                  position: v.position || undefined,
                  until: v.until || undefined,
                  remove: !!v.remove,
                })
              )
                choose("");
            }}
          >
            {selected.role !== "Owner" && role}
            {position}
            <Field
              name="until"
              optional
              type="date"
              title={t("役職の終了日", "Position end date", "职务截止日期")}
            />
            {selected.role !== "Owner" && (
              <label>
                <input type="checkbox" name="remove" />{" "}
                {t("退会", "Remove member", "移除成员")}
              </label>
            )}
            <Save />
          </form>
        </Modal>
      )}
    </div>
  );
}
const split = (s: string) =>
  s
    .split(/[,、]/)
    .map((x) => x.trim())
    .filter(Boolean);
function Settings() {
  const { org, data, t, run, flash, msg } = useDesk();
  const [id, set] = useState("");
  const f = data.forms.find((x) => x.id === id);
  return (
    <div className="cols">
      <Panel title={t("運営ルール", "Group rules", "团体规则")}>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const v = values(e.currentTarget);
            await run("settings", {
              threshold: +v.threshold!,
              startMonth: +v.startMonth!,
              early: +v.early!,
              grace: +v.grace!,
              aiLimit: +v.aiLimit!,
              closed: split(v.closed!),
              reportTemplate: v.reportTemplate!,
              positions: split(v.positions!),
              block: !!v.block,
              resume: !!v.resume,
            });
          }}
        >
          <Field
            name="threshold"
            value={org.threshold}
            type="number"
            title={t(
              "追加承認の金額（円以上）",
              "Extra approval threshold (JPY)",
              "追加审批阈值（日元）",
            )}
          />
          <Field
            name="startMonth"
            value={org.startMonth}
            type="number"
            title={t("年度開始月", "Fiscal start month", "年度起始月")}
          />
          <Field
            name="early"
            value={org.early}
            type="number"
            title={t(
              "開始前の受付（分）",
              "Early check-in (min)",
              "提前签到（分）",
            )}
          />
          <Field
            name="grace"
            value={org.grace}
            type="number"
            title={t(
              "自動解放まで（分）",
              "Release after (min)",
              "超时释放（分）",
            )}
          />
          <Field
            name="closed"
            optional
            value={org.closed.join()}
            title={t("閉館日", "Closures", "闭馆日") + " · YYYY-MM-DD, …"}
          />
          <Field
            name="reportTemplate"
            value={org.reportTemplate}
            title={t("週報テンプレート", "Report template", "周报模板")}
          />
          <Field
            name="positions"
            value={org.positions.join()}
            title={t(
              "役職を追加（カンマ区切り）",
              "Append positions (comma separated)",
              "追加职务（逗号分隔）",
            )}
          />
          <Field
            name="aiLimit"
            value={org.aiLimit}
            type="number"
            title={
              t("AI利用回数 / 日", "AI calls per day", "每日 AI 次数") +
              " · " +
              data.aiCount +
              " / " +
              org.aiLimit
            }
          />
          <label>
            <input name="block" type="checkbox" defaultChecked={org.block} />{" "}
            {t(
              "予算超過時に承認を止める",
              "Block over-budget approvals",
              "阻止超预算审批",
            )}
          </label>
          <label>
            <input name="resume" type="checkbox" defaultChecked={org.resume} />{" "}
            {t(
              "差戻した段階から再開",
              "Resume from returned step",
              "从退回步骤恢复",
            )}
          </label>
          <Save />
        </form>
      </Panel>
      <Panel
        title={t(
          "申請の種類とルート",
          "Request forms and routes",
          "申请类型与流程",
        )}
      >
        <form
          className="stack"
          key={id}
          onSubmit={async (e) => {
            e.preventDefault();
            const v = values(e.currentTarget);
            try {
              const defs = fields.parse(JSON.parse(v.fields!));
              const r = await run("forms", {
                id: id || undefined,
                name: v.name!,
                route: split(v.route!),
                extra: v.extra || null,
                fields: defs,
              });
              if (r?.id) set(r.id);
            } catch {
              flash(msg("invalid"));
            }
          }}
        >
          <label className="field">
            {t("申請の種類", "Type", "类型")}
            <select value={id} onChange={(e) => set(e.target.value)}>
              <option value="">{t("新規作成", "New form", "新建")}</option>
              {data.forms
                .filter((x) => x.kind !== "correction")
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · v{x.version}
                  </option>
                ))}
            </select>
          </label>
          <Field
            name="name"
            value={f?.name}
            title={t("名称", "Name", "名称")}
          />
          <Field
            name="route"
            value={f?.route.join() ?? org.positions[0]}
            title={t(
              "役職順（カンマ区切り）",
              "Positions in order (comma separated)",
              "职务顺序（逗号分隔）",
            )}
          />
          <Field
            optional
            name="extra"
            value={f?.extra ?? ""}
            title={t("追加承認者", "Extra approver", "追加审批人")}
          >
            <option value="">—</option>
            {org.positions.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Field>
          <Field
            name="fields"
            type="textarea"
            title={t("追加項目", "Custom fields", "自定义字段") + " · JSON"}
            value={JSON.stringify(f?.fields ?? [], null, 2)}
          />
          <code className="muted">
            {'[{"key":"目的","type":"text","required":true}]'}
          </code>
          <small>
            text · textarea · number · date · select (options) · file
          </small>
          <Save />
        </form>
      </Panel>
    </div>
  );
}
