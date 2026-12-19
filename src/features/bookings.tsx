import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Clock, MapPin, QrCode, CalendarDays } from "lucide-react";
import { type Resource, type Booking } from "@prisma/client";
import { Modal } from "@/shared/ui";
import {
  Panel,
  Field,
  Badge,
  Save,
  values,
  MemberSelect,
  local,
  tokyo,
  Search,
  useDesk,
} from "./context";
import { Assistant } from "./requests";
import { day } from "@/server/domain/rules";
export function Bookings({
  resources,
  id,
}: {
  resources: boolean;
  id?: string;
}) {
  const { data, t, base, admin, me, write, empty, org } = useDesk();
  const [q, set] = useState(""),
    [filter, select] = useState(useSearchParams().get("resource") ?? id ?? ""),
    [date, pick] = useState("");
  const [dialog, open] = useState<{ mode: string; r?: Resource }>();
  const manager = admin || data.positions.includes("設備管理者");
  const list = data.resources.filter((r) =>
    (r.name + r.place).toLowerCase().includes(q),
  );
  const results = data.bookings.filter(
    (b) =>
      (!filter || b.resourceId === filter) &&
      (!date || day(new Date(b.start)) === date),
  );
  const book = t("予約する", "Book", "预约"),
    register = t("設備を登録", "Add resource", "登记资源"),
    grant = t("利用資格を付与", "Grant qualification", "授予资格");
  return (
    <>
      <div className="actions filters">
        {resources ? (
          <>
            <Search onChange={set} />
            {manager && write && (
              <button
                className="btn primary"
                onClick={() => open({ mode: register })}
              >
                <Plus size={16} />
                {register}
              </button>
            )}
          </>
        ) : (
          <>
            <select
              aria-label="Resource"
              value={filter}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">
                {t("すべての設備", "All resources", "全部资源")}
              </option>
              {list.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <input
              aria-label="Date"
              type="date"
              value={date}
              onChange={(e) => pick(e.target.value)}
            />
            {write && (
              <button
                className="btn primary"
                onClick={() =>
                  open({ mode: book, r: list.find((r) => r.id === filter) })
                }
              >
                {book}
              </button>
            )}
          </>
        )}
        <a className="btn" href={"/api/v1/" + org.orgId + "/calendar"}>
          <CalendarDays size={16} />
          ICS
        </a>
      </div>
      {resources ? (
        <div className="cols">
          {list.map((r) => (
            <Panel
              key={r.id}
              title={r.name}
              extra={
                <button
                  className="icon"
                  aria-label="QR"
                  onClick={() => open({ mode: "QR", r })}
                >
                  <QrCode size={19} />
                </button>
              }
            >
              <div className="stack">
                <div className="inlineRow muted">
                  <MapPin size={15} />
                  {r.place}
                  <Clock size={15} />
                  {r.minutes} min
                </div>
                <div className="inlineRow">
                  {r.training && (
                    <span className="badge">
                      {data.qualifications.some(
                        (a) =>
                          a.resourceId === r.id &&
                          a.memberId === me.id &&
                          +new Date(a.until) > Date.now(),
                      )
                        ? t("受講済み", "Qualified", "已培训")
                        : t("講習必須", "Training required", "需培训")}
                    </span>
                  )}
                  {r.approval && (
                    <span className="badge">
                      {t("要承認", "Approval required", "需审批")}
                    </span>
                  )}
                </div>
                <div className="actions">
                  {write && (
                    <button
                      className="btn primary"
                      onClick={() => open({ mode: book, r })}
                    >
                      {book}
                    </button>
                  )}
                  <a
                    className="link"
                    href={base + "reservations?resource=" + r.id}
                  >
                    {t("予約表", "Schedule", "预约表")}
                  </a>
                  {write && manager && (admin || r.memberId === me.id) && (
                    <>
                      <button
                        className="link"
                        onClick={() => open({ mode: register, r })}
                      >
                        {t("編集", "Edit", "编辑")}
                      </button>
                      {r.training && (
                        <button
                          className="link"
                          onClick={() => open({ mode: grant, r })}
                        >
                          {grant}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </Panel>
          ))}
          {!list.length && empty}
        </div>
      ) : (
        <Panel>
          {results.map((b) => (
            <BookingRow key={b.id} b={b} />
          ))}
          {!results.length && empty}
        </Panel>
      )}
      {dialog && (
        <Modal title={dialog.mode} close={() => open(undefined)}>
          {dialog.mode === "QR" ? (
            <a
              className="link"
              target="_blank"
              href={"/r/" + dialog.r!.id + "?org=" + org.orgId}
            >
              <picture>
                <img
                  alt="QR"
                  width={300}
                  height={300}
                  src={
                    "/api/v1/" +
                    org.orgId +
                    "/qr?id=" +
                    dialog.r!.id +
                    "&base=" +
                    encodeURIComponent(location.origin)
                  }
                />
              </picture>
              {dialog.r!.name}
            </a>
          ) : dialog.mode === book ? (
            <Book r={dialog.r} close={() => open(undefined)} />
          ) : (
            <Manage
              r={dialog.r}
              qualify={dialog.mode === grant}
              close={() => open(undefined)}
            />
          )}
        </Modal>
      )}
    </>
  );
}
function Manage({
  r,
  qualify,
  close,
}: {
  r?: Resource;
  qualify: boolean;
  close: () => void;
}) {
  const { run, t } = useDesk();
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = values(e.currentTarget);
        const result = qualify
          ? await run("qualifications", {
              memberId: v.memberId!,
              until: v.until!,
              resourceId: r!.id,
            })
          : await run("resources", {
              id: r?.id,
              name: v.name!,
              place: v.place!,
              minutes: +v.minutes!,
              training: !!v.training,
              approval: !!v.approval,
            });
        if (result) close();
      }}
    >
      {qualify ? (
        <>
          <MemberSelect />
          <Field
            title={t("有効期限", "Valid through", "有效期至")}
            name="until"
            type="date"
          />
        </>
      ) : (
        <>
          <Field
            name="name"
            title={t("設備名", "Resource name", "资源名称")}
            value={r?.name}
          />
          <Field
            name="place"
            title={t("場所", "Location", "位置")}
            value={r?.place}
          />
          <Field
            name="minutes"
            type="number"
            title={t(
              "最長利用時間（分）",
              "Maximum minutes",
              "最长使用时间（分钟）",
            )}
            value={r?.minutes ?? 120}
          />
          <label>
            <input
              type="checkbox"
              name="training"
              defaultChecked={r?.training}
            />{" "}
            {t("講習必須", "Training required", "需培训")}
          </label>
          <label>
            <input
              type="checkbox"
              name="approval"
              defaultChecked={r?.approval}
            />{" "}
            {t("要承認", "Approval required", "需审批")}
          </label>
        </>
      )}
      <Save />
    </form>
  );
}
function Book({ r, close }: { r?: Resource; close: () => void }) {
  const { data, run, t, base, date } = useDesk();
  const [suggestions, suggest] = useState<{ start: string; end: string }[]>([]);
  const [slot, set] = useState(() => Math.ceil(Date.now() / 900000) * 900000);
  const [end, until] = useState(slot + 3600000),
    [resourceId, select] = useState(r?.id ?? data.resources[0]?.id ?? ""),
    [ai, confirm] = useState(false);
  const localValue = (n: number) =>
    Number.isFinite(n) ? local(new Date(n)) : "";
  const overlaps = data.bookings.filter(
    (b) =>
      ["confirmed", "pending", "checked_in"].includes(b.status) &&
      b.resourceId === resourceId &&
      +new Date(b.start) < end &&
      +new Date(b.end) > slot,
  );
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const result = await run("reservations", {
          resourceId,
          start: new Date(slot).toISOString(),
          end: new Date(end).toISOString(),
        });
        if (result) {
          close();
          location.href = base + "reservations?resource=" + resourceId;
        }
      }}
    >
      <Assistant
        apply={(result) => {
          select(result.resourceId ?? "");
          set(Date.parse(result.draft!.start!));
          until(Date.parse(result.draft!.end!));
          suggest(result.slots ?? []);
          confirm(true);
        }}
      />
      <label className="field">
        {t("設備", "Resource", "设备")}
        <select
          required
          value={resourceId}
          onChange={(e) => {
            select(e.target.value);
            suggest([]);
          }}
        >
          <option value="">—</option>
          {data.resources.map((x) => (
            <option value={x.id} key={x.id}>
              {x.name} · {x.minutes} min
            </option>
          ))}
        </select>
      </label>
      {suggestions.length > 0 && (
        <div className="actions">
          {t("空き時間", "Available slots", "可用时段")}
          {suggestions.map((s) => (
            <button
              key={s.start}
              type="button"
              className="btn"
              onClick={() => {
                set(Date.parse(s.start));
                until(Date.parse(s.end));
              }}
            >
              {date(s.start, true)}
            </button>
          ))}
        </div>
      )}
      {data.resources.some((r) => r.id === resourceId && r.training) &&
        !data.qualifications.some(
          (q) =>
            q.memberId === data.me.id &&
            q.resourceId === resourceId &&
            Date.parse(String(q.until)) >= end,
        ) && (
          <span role="alert">
            {t(
              "有効な講習資格が必要です。",
              "Valid training required.",
              "需有效培训资格。",
            )}
          </span>
        )}
      <label className="field">
        {t("開始", "Start", "开始")} · JST
        <input
          required
          type="datetime-local"
          step={900}
          value={localValue(slot)}
          onChange={(e) => {
            const n = Date.parse(tokyo(e.target.value));
            set(n);
            until(n + 3600000);
          }}
        />
      </label>
      <label className="field">
        {t("終了", "End", "结束")} · JST
        <input
          required
          type="datetime-local"
          step={900}
          value={localValue(end)}
          onChange={(e) => until(Date.parse(tokyo(e.target.value)))}
        />
      </label>
      {!!overlaps.length && (
        <span role="alert">
          {t(
            "この時間帯には予約があります。",
            "This slot is occupied.",
            "该时段已被占用。",
          )}
        </span>
      )}
      {ai && (
        <label>
          <input required type="checkbox" />{" "}
          {t(
            "予約内容を確認しました",
            "I verified this booking",
            "已确认预约信息",
          )}
        </label>
      )}
      <Save>{t("予約する", "Book", "预约")}</Save>
    </form>
  );
}
function BookingRow({ b }: { b: Booking }) {
  const { data, me, admin, names, t, date, label, run, write, base } =
    useDesk();
  const r = data.resources.find((r) => r.id === b.resourceId)!;
  const own = me.id === b.memberId,
    manages = admin || r.memberId === me.id;
  const button = (action: "check_in" | "check_out" | "confirm" | "cancel") => (
    <button
      className={action === "cancel" ? "link" : "btn primary"}
      onClick={() =>
        run("attendance", {
          id: b.id,
          action,
          clientTime: new Date().toISOString(),
        })
      }
    >
      {label(action)}
    </button>
  );
  return (
    <div className="row">
      <div className="grow">
        <b>
          {r.name} · {names(b.memberId)}
        </b>
        <small>
          {date(b.start, true)} – {date(b.end, true)} JST
        </small>
        {b.actualStart && (
          <small>
            {t("実績", "Actual", "实绩")} {date(b.actualStart, true)} –{" "}
            {b.actualEnd && date(b.actualEnd, true)}
          </small>
        )}
      </div>
      <Badge s={b.status} />
      {write && (
        <div className="actions">
          {own && b.status === "confirmed" && button("check_in")}
          {own && b.status === "checked_in" && button("check_out")}
          {!own && manages && b.status === "pending" && button("confirm")}
          {(manages || own) &&
            ["pending", "confirmed"].includes(b.status) &&
            button("cancel")}
          {own &&
            ["completed", "released", "cancelled"].includes(b.status) &&
            data.forms.some((f) => f.kind === "correction") && (
              <a className="link" href={base + "requests/new?booking=" + b.id}>
                {t("実績修正", "Correct record", "修正实绩")}
              </a>
            )}
        </div>
      )}
    </div>
  );
}
