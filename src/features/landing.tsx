"use client";
import Image from "next/image";
import { useState } from "react";
import {
  ArrowRight,
  Play,
  Menu,
  Check,
  Plus,
  FlaskConical,
  UsersRound,
  ChevronRight,
} from "lucide-react";
import { Logo, Lang, useLang, Modal, demo } from "@/shared/ui";
export function Landing({ enabled }: { enabled: boolean }) {
  const { t, msg } = useLang();
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState(-1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const features = [
    [
      "requests",
      t("申請・承認", "Requests & approvals", "申请与审批"),
      t(
        "購入や出張の申請から承認まで、進み具合がひと目でわかります。",
        "Track purchases and travel requests from submission through approval.",
        "从采购、出差申请到审批，进展一目了然。",
      ),
      t(
        "金額に応じた承認ルート、差戻し、発注・納品・検収と予算を管理できます。",
        "Configure approval steps by amount. Handle revisions, ordering, receiving, inspections and budgets.",
        "按金额设置审批流程，跟踪退回、下单、到货、验收和预算。",
      ),
    ],
    [
      "resources",
      t("設備・施設予約", "Resource booking", "设备与场地预约"),
      t(
        "設備や部屋の空き時間を確認し、重複せずに予約できます。",
        "Find available equipment and rooms and avoid double bookings.",
        "查看设备和房间的空闲时段，避免重复预约。",
      ),
      t(
        "講習の受講資格を確認し、チェックインとチェックアウトから利用実績を残せます。",
        "Check training eligibility and record actual usage with check-in and check-out.",
        "验证培训资格，通过签到和签退保存使用记录。",
      ),
    ],
    [
      "meetings",
      t("定例・週報", "Meetings & reports", "例会与周报"),
      t(
        "ゼミの日程や発表順、週報の提出状況をまとめて管理できます。",
        "Coordinate seminars, rotate presenters and follow weekly reports.",
        "统一安排研讨会日程、发言顺序和周报提交。",
      ),
      t(
        "欠席者を除いて発表順を作成。週報は本人と担当教員などに公開範囲を限定します。",
        "Skip absentees in rotations and restrict reports to authors and supervisors.",
        "自动跳过请假成员，周报仅向本人和指导者等指定人员开放。",
      ),
    ],
  ];
  const faq = [
    [
      t("料金はかかりますか？", "Does it cost anything?", "需要付费吗？"),
      t(
        "このデモとアカウント登録は無料です。デモには架空のデータを使っています。",
        "The demo and signup are free. Demo records are fictional.",
        "演示和注册均免费，演示数据为虚构数据。",
      ),
    ],
    [
      t(
        "複数の団体に参加できますか？",
        "Can I join several groups?",
        "可以加入多个团体吗？",
      ),
      t(
        "はい。団体ごとに役職や権限が分かれ、メニューから切り替えられます。",
        "Yes. Switch groups from the menu. Roles and permissions are specific to each group.",
        "可以。每个团体单独分配权限与职务，可通过菜单切换。",
      ),
    ],
    [
      t(
        "大学への申請もできますか？",
        "Can I submit to the university?",
        "能直接向大学提交吗？",
      ),
      t(
        "大学への提出は別途行い、提出したことを申請画面で記録できます。",
        "Submit through your university and record the submission here.",
        "请通过学校系统提交，并在这里记录提交结果。",
      ),
    ],
  ];
  const nav = (
    <>
      <a href="#features">{t("主な機能", "Features", "主要功能")}</a>
      <a href="#templates">{t("テンプレート", "Templates", "模板")}</a>
      <a href="#faq">{t("よくある質問", "FAQ", "常见问题")}</a>
    </>
  );
  const start = (
    <a className="btn primary large" href="/signup">
      {t("無料ではじめる", "Get started free", "免费开始")}
      <ArrowRight size={19} />
    </a>
  );
  return (
    <div className="landing">
      <header className="top">
        <div className="wrap line">
          <Logo />
          <nav>{nav}</nav>
          <div className="tools">
            <Lang />
            <a className="signin" href="/login">
              {t("ログイン", "Log in", "登录")}
            </a>
            <a className="btn primary" href="/signup">
              {t("新規登録", "Sign up", "注册")}
            </a>
            <button
              className="mobile icon"
              onClick={() => setOpen(!open)}
              aria-label="Menu"
            >
              <Menu />
            </button>
          </div>
        </div>
        {open && (
          <div className="mobileNav" onClick={() => setOpen(false)}>
            {nav}
            <a href="/signup">{t("新規登録", "Sign up", "注册")}</a>
          </div>
        )}
      </header>
      <main>
        <section className="hero">
          <picture>
            <source media="(max-width: 700px)" srcSet="/campus-mobile.webp" />
            <Image
              alt=""
              fetchPriority="high"
              loading="eager"
              unoptimized
              src="/campus.webp"
              width={1536}
              height={1024}
            />
          </picture>
          <div className="wrap">
            <div className="pitch">
              <div className="kicker">
                <i />
                {t(
                  "研究室・サークル向け運営ツール",
                  "For university labs and clubs",
                  "面向高校实验室与社团的管理工具",
                )}
              </div>
              <h1>
                {t("研究室・サークルの", "Campus life,", "实验室与社团，")}
                <br />
                {t("運営を、", "made ", "管理")}
                <em>{t("もっと楽に", "simpler", "更轻松")}</em>
                {t("。", ".", "。")}
              </h1>
              <p>
                {t(
                  "申請・予約・定例管理を、ひとつの場所に。",
                  "One space for requests, bookings and meetings.",
                  "申请、预约、例会管理，一个平台搞定。",
                )}
                <br />
                {t(
                  "日々の手間を減らして、本来の活動に集中しよう。",
                  "Spend less time on admin and more on your work.",
                  "减少日常琐事，专注于真正重要的活动。",
                )}
              </p>
              <div className="actions">
                {start}
                {enabled && (
                  <button
                    disabled={busy}
                    className="btn large outline"
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await demo();
                      } catch {
                        setError(msg("internal"));
                        setBusy(false);
                      }
                    }}
                  >
                    <Play size={16} fill="currentColor" />
                    {busy ? "…" : t("デモを試す", "Try demo", "体验演示")}
                  </button>
                )}
              </div>
              {error && <p role="alert">{error}</p>}
            </div>
          </div>
        </section>
        <section className="wrap features" id="features">
          <div className="sectionTitle">
            <small>FEATURES</small>
            <h2>
              {t(
                "団体運営を支える3つの機能",
                "Three tools for your team",
                "团队管理的三项核心功能",
              )}
            </h2>
          </div>
          <div className="cards">
            {features.map(([key, title, body], i) => (
              <button
                key={key}
                className={"feature f" + i}
                onClick={() => setSelected(i)}
              >
                <div className="line">
                  <h3>{title}</h3>
                  <ChevronRight size={20} />
                </div>
                <div className="illustrated">
                  <p>{body}</p>
                  <Image
                    src={"/" + key + ".webp"}
                    width={130}
                    height={108}
                    unoptimized
                    alt=""
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
        <section className="templates" id="templates">
          <div className="wrap">
            <div className="sectionTitle">
              <small>TEMPLATES</small>
              <h2>
                {t(
                  "団体に合わせて、すぐにスタート",
                  "Start with a group template",
                  "选择适合你的模板",
                )}
              </h2>
            </div>
            <div className="pair">
              {["lab", "circle"].map((k, i) => (
                <a href={"/signup?kind=" + k} key={k}>
                  {i ? <UsersRound /> : <FlaskConical />}
                  <h3>
                    {i
                      ? t("サークル", "Club", "社团")
                      : t("研究室", "Laboratory", "实验室")}
                  </h3>
                  {(i
                    ? [
                        t("合宿・遠征届", "Trip requests", "集训申请"),
                        t(
                          "活動報告・役職交代",
                          "Reports & handovers",
                          "活动报告与交接",
                        ),
                      ]
                    : [
                        t(
                          "備品購入・設備利用",
                          "Purchases & equipment",
                          "采购与设备使用",
                        ),
                        t(
                          "研究進捗の報告",
                          "Research progress",
                          "研究进度报告",
                        ),
                      ]
                  ).map((x) => (
                    <p key={x}>
                      <Check size={16} />
                      {x}
                    </p>
                  ))}
                  <ArrowRight />
                </a>
              ))}
            </div>
          </div>
        </section>
        <section className="wrap faq" id="faq">
          <div className="sectionTitle">
            <small>FAQ</small>
            <h2>
              {t("よくある質問", "Frequently asked questions", "常见问题")}
            </h2>
          </div>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={18} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>
      <footer className="wrap line">
        <Logo />
        <small>© CampusDesk</small>
      </footer>
      {selected >= 0 && (
        <Modal title={features[selected]![1]!} close={() => setSelected(-1)}>
          <div className="stack">
            <p>{features[selected]![3]}</p>
            {start}
          </div>
        </Modal>
      )}
    </div>
  );
}
