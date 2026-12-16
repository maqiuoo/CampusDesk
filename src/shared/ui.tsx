"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as D from "@radix-ui/react-dialog";
import { X, Globe, ChevronDown, GraduationCap } from "lucide-react";
import { NextIntlClientProvider, useLocale } from "next-intl";
const langs = ["ja", "en", "zh-CN"];
const Language = createContext<(value: string) => void>(() => {});
export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient());
  const [locale, set] = useState("ja");
  useEffect(() => {
    const value = localStorage.getItem("lang");
    if (value && langs.includes(value)) set(value);
    if (
      process.env.NODE_ENV === "production" &&
      process.env.NEXT_PUBLIC_PWA !== "0" &&
      "serviceWorker" in navigator
    )
      void navigator.serviceWorker.register("/sw.js");
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <Language.Provider
      value={(value) => {
        set(value);
        localStorage.setItem("lang", value);
      }}
    >
      <NextIntlClientProvider
        locale={locale}
        messages={{}}
        timeZone="Asia/Tokyo"
      >
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </NextIntlClientProvider>
    </Language.Provider>
  );
}
export function useLang() {
  const locale = useLocale();
  const t = (ja: string, en: string, zh: string) =>
    locale === "ja" ? ja : locale === "en" ? en : zh;
  const date = (d: string | Date, withTime = false) =>
    new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      weekday: "short",
      ...(withTime
        ? ({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const)
        : {}),
      timeZone: "Asia/Tokyo",
    }).format(new Date(d));
  const msg = (code: string) =>
    ({
      released: t(
        "未チェックインのため予約が自動解放されました。",
        "The check-in deadline passed and the booking was released.",
        "已超过签到期限，预约已自动释放。",
      ),
      offline: t(
        "オフラインです。接続後に再試行してください。",
        "Offline. Try again after reconnecting.",
        "当前离线，请联网后重试。",
      ),
      invalid: t(
        "入力内容を確認してください。",
        "Check your entries.",
        "请检查输入。",
      ),
      origin: t(
        "接続元を確認してください。",
        "Check the site address.",
        "请检查访问地址。",
      ),
      missing: t("データがありません。", "Record not found.", "记录不存在。"),
      login: t("ログインしてください。", "Please sign in.", "请登录。"),
      exists: t(
        "すでに登録されています。",
        "Already registered.",
        "已经存在。",
      ),
      limited: t("利用上限に達しました。", "Limit reached.", "已达使用上限。"),
      unavailable: t(
        "出力サービスに接続できません。",
        "Export service unavailable.",
        "报表服务暂时不可用。",
      ),
      groupStorageQuota: t(
        "この団体の添付ファイルは合計32 MiBまでです。",
        "This group's attachments are limited to 32 MiB in total.",
        "每个团体的附件总量上限为 32 MiB。",
      ),
      storageQuota: t(
        "添付ファイルは団体ごとに一人100件までです。",
        "Limit of 100 uploads per member in each group.",
        "每人在每个团体最多上传 100 份附件。",
      ),
      pendingApproval: t(
        "担当者が一人の承認が残っています。先に決裁してください。",
        "Complete pending approvals that only this member can decide first.",
        "请先处理仅该成员可审批的申请。",
      ),
      noApprover: t(
        "他のメンバーに承認の役職を割り当ててください。",
        "Assign another member to approve this step.",
        "请指派其他成员审批。",
      ),
      amount: t(
        "金額は1円以上です。",
        "Enter at least ¥1.",
        "金额至少为 1 日元。",
      ),
      reason: t(
        "理由を記入してください。",
        "A reason is required.",
        "请填写理由。",
      ),
      forbidden: t(
        "この操作をする権限がありません。",
        "Permission denied.",
        "无操作权限。",
      ),
      expired: t(
        "招待の有効期限が切れました。",
        "Invitation expired or used.",
        "邀请已过期或已使用。",
      ),
      budget: t("予算が不足しています。", "Insufficient funds.", "预算不足。"),
      training: t(
        "有効な講習資格が必要です。",
        "Valid training required.",
        "需有效培训资格。",
      ),
      time: t(
        "日時を確認してください。予約は15分単位です。",
        "Check the time. Book in 15-minute increments.",
        "请检查时间，预约以 15 分钟为单位。",
      ),
      window: t(
        "チェックイン可能な時間外です。",
        "Outside check-in window.",
        "不在签到时间内。",
      ),
      duration: t(
        "利用時間の上限を超えます。",
        "Exceeds the time limit.",
        "超过最长使用时间。",
      ),
      overlap: t(
        "この時間は予約済みです。",
        "This slot is taken.",
        "该时段已被预约。",
      ),
      state: t(
        "状態が変わりました。最新情報を確認してください。",
        "Status changed. Please refresh.",
        "状态已更改，请刷新。",
      ),
      conflict: t(
        "更新が競合しました。最新情報を確認してください。",
        "Conflicting update. Reload before editing.",
        "更新冲突，请刷新确认。",
      ),
      ai: t(
        "読み取れませんでした。手入力してください。",
        "Could not extract a draft. Enter it manually.",
        "未能识别，请手动填写。",
      ),
    })[code] ??
    t(
      "処理できませんでした。もう一度お試しください。",
      "Could not complete the action. Try again.",
      "操作失败，请重试。",
    );
  return { t, locale, date, msg };
}
export function Lang() {
  const set = useContext(Language),
    value = useLocale();
  return (
    <label className="language">
      <Globe size={17} />
      <span>{["日本語", "English", "中文"][langs.indexOf(value)]}</span>
      <ChevronDown size={14} />
      <select
        aria-label="Language"
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {langs.map((l, i) => (
          <option key={l} value={l}>
            {["日本語", "English", "中文"][i]}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Logo() {
  return (
    <a className="logo" href="/">
      <GraduationCap size={36} fill="#2061d4" strokeWidth={2.1} />
      CampusDesk
    </a>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const { t } = useLang();
  return (
    <D.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <D.Portal>
        <D.Overlay className="overlay" />
        <D.Content aria-describedby={undefined} className="modal">
          <header className="line">
            <D.Title>{title}</D.Title>
            <D.Close aria-label={t("閉じる", "Close", "关闭")} className="icon">
              <X size={20} />
            </D.Close>
          </header>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
export async function post(
  url: string,
  data: unknown,
  key = crypto.randomUUID(),
) {
  const r = await fetch(url, {
    method: "POST",
    body: JSON.stringify(data),
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
  });
  const result = await r.json();
  if (r.status === 429) throw Error("limited");
  if (!r.ok) throw Error(result.code || "invalid");
  return result;
}
export async function demo(account = "owner") {
  await post("/api/demo", { account });
  location.href = "/sakura-lab/dashboard";
}
