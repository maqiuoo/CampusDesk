import { useState } from "react";
import { day, monday } from "@/server/domain/rules";
import {
  Panel,
  Field,
  Save,
  values,
  MemberSelect,
  tokyo,
  useDesk,
} from "./context";
export function Activities({ page }: { page: string }) {
  return page === "reports" ? (
    <Reports />
  ) : page === "meetings" ? (
    <Meetings />
  ) : (
    <Deadlines />
  );
}
function Reports() {
  const { me, data, write, run, people, names, t, org, empty } = useDesk();
  const [week, set] = useState(monday());
  const reports = data.reports.filter((r) => r.week === week);
  const mine = reports.find((r) => r.memberId === me.id);
  return (
    <>
      <label className="field max-w-xs">
        {t("対象週（月曜日）", "Week starting Monday", "周一日期")}
        <input
          type="date"
          value={week}
          onChange={(e) => {
            if (e.target.value) set(monday(new Date(e.target.value)));
          }}
        />
      </label>
      <div className="split">
        <div className="stack">
          {write && (
            <Panel title={org.reportTemplate}>
              <form
                key={week + mine?.version}
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const body = values(e.currentTarget).body!;
                  const draft =
                    (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                      "value",
                    ) === "draft";
                  await run("reports", {
                    body,
                    week,
                    draft,
                    version: mine?.version ?? 0,
                  });
                }}
              >
                <Field
                  title={t("今週の報告", "Weekly update", "本周报告")}
                  name="body"
                  value={mine?.body}
                  type="textarea"
                />
                <div className="actions">
                  <Save>{t("週報を提出", "Submit report", "提交周报")}</Save>
                  {(!mine || mine.draft) && (
                    <button value="draft" className="btn">
                      {t("下書き保存", "Save draft", "保存草稿")}
                    </button>
                  )}
                </div>
              </form>
            </Panel>
          )}
          {reports
            .filter((r) => !r.draft)
            .map((r) => (
              <Panel key={r.id} title={names(r.memberId)}>
                <p className="whitespace-pre-wrap">{r.body}</p>
              </Panel>
            ))}
          {!write && !reports.length && empty}
        </div>
        {data.supervisor && (
          <Panel title={t("提出状況", "Submission status", "提交状态")}>
            {people.map((m) => (
              <div className="row" key={m.id}>
                {m.name}
                <small>
                  {reports.some((r) => r.memberId === m.id && !r.draft)
                    ? t("提出済み", "Submitted", "已提交")
                    : t("未提出", "Missing", "未提交")}
                </small>
              </div>
            ))}
          </Panel>
        )}
      </div>
    </>
  );
}
function Meetings() {
  const { t, data, admin, write, run, names, date, people, org, empty } =
    useDesk();
  const manage = write && (admin || data.positions.includes("幹事"));
  return (
    <div className="split">
      <Panel
        title={t("定例予定", "Schedule", "例会日程")}
        extra={
          <a href={"/api/v1/" + org.orgId + "/calendar"} className="link">
            ICS ↓
          </a>
        }
      >
        {data.meetings.map((m) => (
          <div key={m.id} className="row">
            <div className="grow">
              <b>{m.name}</b>
              <small>{date(m.start, true)} JST</small>
              <p>{m.presenters.map(names).join(" → ")}</p>
              {manage && (
                <details>
                  <summary className="link">
                    {t("発表者を交代", "Swap presenters", "交换发言人")}
                  </summary>
                  <form
                    className="stack"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const v = values(e.currentTarget);
                      await run("swap", {
                        id: m.id,
                        first: v.first!,
                        second: v.second!,
                      });
                    }}
                  >
                    <Field
                      name="first"
                      title={t("発表者", "Presenter", "发言人")}
                    >
                      {m.presenters.map((id) => (
                        <option key={id} value={id}>
                          {names(id)}
                        </option>
                      ))}
                    </Field>
                    <MemberSelect name="second" />
                    <Save />
                  </form>
                </details>
              )}
            </div>
          </div>
        ))}
        {!data.meetings.length && empty}
      </Panel>
      {manage && (
        <Panel
          title={t(
            "毎週の定例を作成",
            "Schedule weekly meetings",
            "安排每周例会",
          )}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = values(e.currentTarget);
              await run("meetings", {
                name: v.name!,
                start: tokyo(v.start!),
                count: +v.count!,
                slots: +v.slots!,
                absent: new FormData(e.currentTarget)
                  .getAll("absent")
                  .map(String),
              });
            }}
          >
            <Field name="name" title={t("会議名", "Name", "会议名")} />
            <Field
              name="start"
              title={t("初回", "First meeting", "首次时间") + " JST"}
              type="datetime-local"
            />
            <Field
              type="number"
              name="count"
              title={t("回数", "Weeks", "次数")}
              value={4}
            />
            <Field
              type="number"
              name="slots"
              title={t("各回の発表者数", "Presenters per meeting", "每场人数")}
              value={1}
            />
            <details>
              <summary>
                {t("欠席者を選ぶ", "Select absentees", "选择缺席成员")}
              </summary>
              {people.map((m) => (
                <label className="block" key={m.id}>
                  <input name="absent" type="checkbox" value={m.id} /> {m.name}
                </label>
              ))}
            </details>
            <Save />
          </form>
        </Panel>
      )}
    </div>
  );
}
function Deadlines() {
  const { data, t, org, admin, run } = useDesk();
  const rows = data.dues.filter((d) => d.year === org.year);
  return (
    <div className="split">
      <Panel
        title={
          org.year +
          " · " +
          rows.filter((d) => d.done).length +
          " / " +
          rows.length
        }
      >
        {rows.map((d) => (
          <label className="row" key={d.id}>
            <input
              disabled={!admin}
              type="checkbox"
              checked={d.done}
              onChange={(e) =>
                run("complete", { id: d.id, done: e.target.checked })
              }
            />
            <b className="grow">{d.name}</b>
            <span className={d.date < day() && !d.done ? "late" : ""}>
              {d.date}
            </span>
          </label>
        ))}
      </Panel>
      {admin && (
        <Panel title={t("期限ルール", "Deadline rule", "期限规则")}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = values(e.currentTarget);
              await run("deadlines", {
                name: v.name!,
                base: v.base!,
                offset: +v.offset!,
                unit: v.unit === "days" ? "days" : "months",
              });
            }}
          >
            <Field name="name" title={t("提出物", "Requirement", "提交事项")} />
            <Field
              name="base"
              type="date"
              title={t("基準日", "Reference date", "基准日期")}
            />
            <Field
              name="offset"
              title={t(
                "前後（−で前倒し）",
                "Offset (negative for before)",
                "偏移量（负数提前）",
              )}
              value={-7}
              type="number"
            />
            <Field name="unit" title={t("単位", "Unit", "单位")}>
              <option value="days">{t("日", "Days", "日")}</option>
              <option value="months">{t("か月", "Months", "月")}</option>
            </Field>
            <Save />
          </form>
        </Panel>
      )}
    </div>
  );
}
