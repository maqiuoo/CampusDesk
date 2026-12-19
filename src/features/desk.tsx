"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  ClipboardList,
  CalendarDays,
  DoorOpen,
  Presentation,
  NotebookPen,
  Users,
  Settings,
  ScrollText,
  Wallet,
  Bell,
  Clock3,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
  ArrowRight,
  ChevronRight,
  WifiOff,
  Plus,
} from "lucide-react";
import { Logo, Lang, post, useLang, demo } from "@/shared/ui";
import { logout } from "./auth";
import { type Workspace } from "@/server/services/api";
import { Group, useDesk, type Run, Panel, Badge, yen } from "./context";
import { queue, discard, replay, enqueue, type Item } from "./offline";
import { steps, operations } from "@/shared/schema";
import { day, monday } from "@/server/domain/rules";
import { Requests } from "./requests";
import { Bookings } from "./bookings";
import { Activities } from "./activities";
import { Admin } from "./admin";
export function Desk({
  org,
  page,
  id,
  groups,
}: {
  org: string;
  page: string;
  id?: string;
  groups: string[];
}) {
  const { t, msg } = useLang();
  const [menu, setMenu] = useState(false),
    [dark, setDark] = useState(false),
    [message, flash] = useState(""),
    [busy, setBusy] = useState(false),
    [online, setOnline] = useState(true),
    [pending, setPending] = useState<Item[]>([]);
  const base = "/" + org + "/",
    api = "/api/v1/" + org + "/";
  const { data, refetch } = useQuery<Workspace>({
    queryKey: ["workspace", org],
    queryFn: async () => {
      const r = await fetch(api + "workspace");
      if (!r.ok) {
        if ([401, 404].includes(r.status)) location.href = "/login";
        throw Error("load");
      }
      return r.json();
    },
    refetchInterval: 30000,
    staleTime: 10000,
  });
  const scope = org + "/" + data?.me.id;
  useEffect(() => {
    setDark(localStorage.getItem("dark") === "yes");
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => flash(""), 4800);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (!data?.me.id) return;
    let timer: ReturnType<typeof setTimeout>,
      stopped = false,
      running = false;
    async function sync() {
      setOnline(navigator.onLine);
      if (running || !navigator.onLine) return;
      running = true;
      try {
        const items = await queue(scope);
        if (!items.length) {
          setPending([]);
          return;
        }
        const delay = await replay(scope);
        if (stopped) return;
        setPending(await queue(scope));
        if (delay) timer = setTimeout(sync, delay);
        await refetch();
      } finally {
        running = false;
      }
    }
    void sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [scope, data?.me.id, refetch]);
  if (!data) return <p>CampusDesk …</p>;
  const { me, admin } = data,
    write = !["Viewer", "OB"].includes(me.role);
  const run: Run = async (op, payload) => {
    if (busy) return;
    const key = crypto.randomUUID();
    setBusy(true);
    try {
      const value = operations[op].parse(payload);
      if (!navigator.onLine) {
        const common = { scope, org, key, created: Date.now(), attempts: 0 };
        if (op === "reports" && operations.reports.parse(value).draft)
          await enqueue({
            ...common,
            op,
            payload: operations.reports.parse(value),
          });
        else if (
          op === "attendance" &&
          ["check_in", "check_out"].includes(
            operations.attendance.parse(value).action,
          )
        )
          await enqueue({
            ...common,
            op,
            payload: operations.attendance.parse(value),
          });
        else throw Error("offline");
        setPending(await queue(scope));
        return {};
      }
      const result = await post(api + op, value, key);
      if (result.warning) flash(msg("budget"));
      else if (op !== "files" && op !== "ai")
        flash(t("保存しました", "Saved", "已保存"));
      await refetch();
      return result;
    } catch (e) {
      flash(msg((e as Error).message));
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  const navigation = [
    ["dashboard", LayoutDashboard, t("ダッシュボード", "Dashboard", "工作台")],
    ["requests", ClipboardList, t("申請・承認", "Requests", "申请与审批")],
    ["resources", DoorOpen, t("設備・施設", "Resources", "设备与场地")],
    [
      "reservations",
      CalendarDays,
      t("予約・利用実績", "Reservations", "预约与使用记录"),
    ],
    ["meetings", Presentation, t("定例・発表順", "Meetings", "例会与轮值")],
    ["reports", NotebookPen, t("週報", "Reports", "周报")],
    ["deadlines", Clock3, t("提出期限", "Deadlines", "截止日期")],
    ["budget", Wallet, t("予算", "Budgets", "预算")],
    ["members", Users, t("メンバー", "Members", "成员")],
    ["settings", Settings, t("団体設定", "Settings", "团体设置")],
    ["audit", ScrollText, t("監査ログ", "Audit log", "审计日志")],
    ["notices", Bell, t("お知らせ", "Notifications", "通知")],
  ] as const;
  const title = navigation.find((x) => x[0] === page)?.[2];
  const home = page === "dashboard";
  const off = pending
    .filter((i) => i.op === "attendance")
    .filter(
      (i) =>
        !pending.some(
          (other) =>
            other.error &&
            other.op === "attendance" &&
            other.payload.id === i.payload.id,
        ),
    );
  const state = {
    ...data,
    bookings: data.bookings.map((b) => {
      const action = off.filter((i) => i.payload.id === b.id).at(-1)
        ?.payload.action;
      return action
        ? { ...b, status: action === "check_in" ? "checked_in" : "completed" }
        : b;
    }),
  };
  return (
    <Group.Provider value={{ data: state, write, run, base, flash, online }}>
      <div className={"desk " + (dark ? "dark" : "")} aria-busy={busy}>
        {menu && (
          <button
            className="overlay phone"
            onClick={() => setMenu(false)}
            aria-label="Close"
          />
        )}
        <aside className={menu ? "show" : ""}>
          <div className="line">
            <Logo />
            <button
              className="icon phone"
              onClick={() => setMenu(false)}
              aria-label="Close"
            >
              <X />
            </button>
          </div>
          <select
            aria-label={t("団体", "Group", "团体")}
            value={org}
            onChange={(e) =>
              (location.href =
                e.target.value === "+"
                  ? "/new"
                  : "/" + e.target.value + "/dashboard")
            }
          >
            {groups.map((g) => (
              <option key={g} value={g}>
                {org === g ? data.org.name : g}
              </option>
            ))}
            {!data.org.demo && (
              <option value="+">
                + {t("団体作成", "Create group", "创建团体")}
              </option>
            )}
          </select>
          <nav>
            {navigation
              .filter(
                ([k]) =>
                  k !== "notices" &&
                  (admin || !["settings", "audit"].includes(k)),
              )
              .map(([k, Icon, name]) => (
                <a
                  key={k}
                  href={base + k}
                  aria-current={page === k ? "page" : undefined}
                >
                  <Icon size={19} />
                  {name}
                </a>
              ))}
          </nav>
          <div className="profile">
            {data.org.demo && (
              <select
                aria-label="Demo"
                value={
                  me.role === "Owner"
                    ? "owner"
                    : me.role === "Viewer"
                      ? "viewer"
                      : me.name === "田中 蓮"
                        ? "inspector"
                        : "member"
                }
                onChange={(e) => demo(e.target.value)}
              >
                {["owner", "member", "inspector", "viewer"].map((k) => (
                  <option key={k} value={k}>
                    Demo · {k}
                  </option>
                ))}
              </select>
            )}
            <div className="line">
              <div>
                <b>{me.name}</b>
                <small className="block">{me.role}</small>
              </div>
              <button
                className="icon"
                aria-label={t("ログアウト", "Log out", "退出")}
                onClick={logout}
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </aside>
        <div className="work">
          <header className="line toolbar">
            <div className="inlineRow">
              <button
                className="icon phone"
                aria-label="Menu"
                onClick={() => setMenu(true)}
              >
                <Menu />
              </button>
              <b>{title}</b>
            </div>
            <div className="tools">
              {!online && <WifiOff size={18} />}
              <Lang />
              <button
                className="icon"
                aria-label="Theme"
                onClick={() => {
                  setDark(!dark);
                  localStorage.setItem("dark", !dark ? "yes" : "no");
                }}
              >
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              <a
                href={base + "notices"}
                aria-label={navigation[11][2]}
                className="icon relative"
              >
                <Bell size={19} />
                {data.notices.some((n) => !n.seen) && <i className="dot" />}
              </a>
            </div>
          </header>
          <main className="content stack">
            {pending.map((i) => (
              <div key={i.key} className="line panel">
                {i.error
                  ? msg(i.error)
                  : t("同期待ち", "Waiting to sync", "等待同步")}{" "}
                · {new Date(i.created).toLocaleString()}
                <button
                  className="link"
                  onClick={async () => {
                    await discard(i.key);
                    setPending(await queue(scope));
                    if (online) location.reload();
                  }}
                >
                  {t("破棄", "Discard", "丢弃")}
                </button>
              </div>
            ))}
            {!home && <h1>{title}</h1>}
            {home ? (
              <Dashboard />
            ) : page === "requests" ? (
              <Requests id={id} />
            ) : ["resources", "reservations"].includes(page) ? (
              <Bookings resources={page === "resources"} id={id} />
            ) : ["reports", "deadlines", "meetings"].includes(page) ? (
              <Activities page={page} />
            ) : (
              <Admin page={page} />
            )}
          </main>
        </div>
        {message && (
          <button role="status" className="toast" onClick={() => flash("")}>
            {message}
          </button>
        )}
      </div>
    </Group.Provider>
  );
}
function Dashboard() {
  const { data, me, t, date, base, write, names, label, empty } = useDesk();
  const todo = data.requests.filter(
    (r) =>
      (r.status === "in_review" &&
        steps.parse(r.steps)[r.step]?.people.includes(me.id)) ||
      (r.status === "delivered" && data.positions.includes("検収担当")) ||
      (r.memberId === me.id &&
        ["returned", "draft", "ordered", "approved", "inspected"].includes(
          r.status,
        )),
  );
  const [now] = useState(() => Date.now());
  const today = data.bookings.filter(
    (b) =>
      day(new Date(b.start)) === day() &&
      ["confirmed", "checked_in", "pending"].includes(b.status),
  );
  const report = data.reports.some(
    (r) => r.memberId === me.id && r.week === monday() && !r.draft,
  );
  const more = (page: string) => (
    <a className="link inlineRow" href={base + page}>
      {t("一覧", "View all", "查看全部")}
      <ArrowRight size={15} />
    </a>
  );
  return (
    <>
      <div className="greeting stack">
        <b>
          {date(new Date())} · {data.org.name}
        </b>
        <h1>
          {t("こんにちは、", "Hello, ", "你好，")}
          {me.name.split(" ")[0]}
          {t("さん", "", "")}
        </h1>
        {write && (
          <div className="actions">
            <a className="btn primary" href={base + "requests/new"}>
              <Plus size={17} />
              {t("新規申請", "New request", "新建申请")}
            </a>
            <a className="btn" href={base + "resources"}>
              <CalendarDays size={17} />
              {t("設備を予約", "Book a resource", "预约设备")}
            </a>
          </div>
        )}
      </div>
      <div className="split">
        <div className="stack">
          <Panel
            title={
              t("あなたの対応待ち", "Your tasks", "我的待办") +
              " · " +
              (todo.length + Number(write && !report))
            }
            extra={more("requests")}
          >
            {write && !report && (
              <a className="row" href={base + "reports"}>
                <NotebookPen size={19} />
                <b className="grow">{label("weekly")}</b>
                <ChevronRight size={17} />
              </a>
            )}
            {todo.slice(0, 6).map((r) => (
              <a href={base + "requests/" + r.id} key={r.id} className="row">
                <div className="grow">
                  <b>{r.title}</b>
                  <small>
                    {names(r.memberId)} · {yen(r.amount)}
                  </small>
                </div>
                <Badge s={r.status} />
              </a>
            ))}
            {!todo.length && (!write || report) && empty}
          </Panel>
          <Panel
            title={t("本日の予約", "Today’s bookings", "今日预约")}
            extra={more("reservations")}
          >
            {today.map((b) => (
              <a className="row" key={b.id} href={base + "reservations"}>
                <b>{date(b.start, true).slice(-5)}</b>
                <div className="grow">
                  {data.resources.find((r) => r.id === b.resourceId)?.name}
                  <small>{names(b.memberId)}</small>
                </div>
                <Badge s={b.status} />
              </a>
            ))}
            {!today.length && empty}
          </Panel>
        </div>
        <div className="stack">
          <Panel
            title={t("直近の期限", "Due soon", "近期截止")}
            extra={more("deadlines")}
          >
            {data.dues
              .filter((d) => !d.done)
              .slice(0, 4)
              .map((d) => (
                <div key={d.id} className="row">
                  <Clock3 size={17} />
                  <div className="grow">{d.name}</div>
                  <small>{date(d.date)}</small>
                </div>
              ))}
          </Panel>
          <Panel
            title={t("次の定例", "Upcoming meetings", "即将举行的例会")}
            extra={more("meetings")}
          >
            {data.meetings
              .filter((m) => +new Date(m.start) >= now)
              .slice(0, 3)
              .map((m) => (
                <div className="row" key={m.id}>
                  <div>
                    <b>{m.name}</b>
                    <small>
                      {date(m.start, true)} ·{" "}
                      {m.presenters.map(names).join("、")}
                    </small>
                  </div>
                </div>
              ))}
          </Panel>
        </div>
      </div>
    </>
  );
}
