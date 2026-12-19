"use client";
import { useState } from "react";
import { Lang, Logo, useLang, post } from "@/shared/ui";
import { ArrowRight } from "lucide-react";
import { clearOffline } from "./offline";
export function Access({
  mode,
  invite,
  google,
}: {
  mode: "signup" | "login" | "new" | "invite";
  invite?: string;
  google?: boolean;
}) {
  const { t, msg } = useLang(),
    [error, set] = useState(""),
    [busy, wait] = useState(false);
  const login = mode === "login",
    auth = login || mode === "signup";
  const heading = login
    ? t("ログイン", "Log in", "登录")
    : auth
      ? t("アカウント作成", "Create an account", "注册帐号")
      : invite
        ? t("団体に参加", "Join group", "加入团体")
        : t("団体を作成", "Create group", "创建团体");
  const params = () => new URLSearchParams(location.search);
  function next() {
    const path = params().get("next");
    return path && /^\/(invite|r)\/[a-zA-Z0-9.?=-]+$/.test(path)
      ? path
      : login
        ? "/app"
        : "/new?kind=" + (params().get("kind") === "circle" ? "circle" : "lab");
  }
  return (
    <main className="auth">
      <div className="stack">
        <div className="line">
          <Logo />
          <Lang />
        </div>
        <h1>{heading}</h1>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            set("");
            const data = Object.fromEntries(new FormData(e.currentTarget));
            try {
              if (auth) {
                await post(
                  "/api/auth/" + (login ? "sign-in" : "sign-up") + "/email",
                  data,
                );
                location.href = next();
              } else {
                const [orgId, token] = invite?.split(".") ?? [];
                const group = await post(
                  "/api/v1/groups",
                  invite ? { orgId, token } : data,
                );
                location.href = "/" + group.orgId + "/dashboard";
              }
            } catch (e) {
              wait(false);
              set(
                auth && (e as Error).message !== "limited"
                  ? t(
                      "入力内容を確認してください。メールアドレスと8文字以上のパスワードが必要です。",
                      "Check your email and password (8 characters minimum).",
                      "请检查邮箱和密码，密码至少 8 位。",
                    )
                  : msg((e as Error).message),
              );
            }
          }}
        >
          {auth ? (
            <>
              {!login && (
                <label className="field">
                  {t("名前", "Name", "姓名")}
                  <input
                    name="name"
                    required
                    maxLength={80}
                    autoComplete="name"
                  />
                </label>
              )}
              <label className="field">
                {t("メールアドレス", "Email", "电子邮箱")}
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                />
              </label>
              <label className="field">
                {t(
                  "パスワード（8文字以上）",
                  "Password (8+ characters)",
                  "密码（至少 8 位）",
                )}
                <input
                  type="password"
                  name="password"
                  minLength={8}
                  maxLength={128}
                  required
                  autoComplete={login ? "current-password" : "new-password"}
                />
              </label>
            </>
          ) : invite ? (
            <p>
              {invite.split(".")[0]} ·{" "}
              {t(
                "招待を受け取りますか？",
                "Accept this invitation?",
                "接受此邀请？",
              )}
            </p>
          ) : (
            <>
              <label className="field">
                {t("団体名", "Group name", "团体名")}
                <input name="name" required />
              </label>
              <label className="field">
                {t(
                  "団体ID（英小文字から始まる3〜40文字）",
                  "Group ID (3–40, start with a letter)",
                  "团体 ID（小写字母开头，3～40 位）",
                )}
                <input
                  name="orgId"
                  required
                  placeholder="sakura-lab"
                  pattern="[a-z][a-z0-9\-]{2,39}"
                />
              </label>
              <label className="field">
                {t("テンプレート", "Template", "模板")}
                <select
                  name="kind"
                  defaultValue={
                    typeof window === "undefined"
                      ? "lab"
                      : (params().get("kind") ?? "lab")
                  }
                >
                  <option value="lab">{t("研究室", "Lab", "实验室")}</option>
                  <option value="circle">
                    {t("サークル", "Club", "社团")}
                  </option>
                </select>
              </label>
            </>
          )}
          {error && <span role="alert">{error}</span>}
          <button className="btn primary" disabled={busy}>
            {heading}
            <ArrowRight size={16} />
          </button>
        </form>
        {auth && google && (
          <button
            className="btn"
            onClick={async () => {
              const result = await post("/api/auth/sign-in/social", {
                provider: "google",
                callbackURL: next(),
              });
              location.href = result.url;
            }}
          >
            Google
          </button>
        )}
        {auth ? (
          <a
            className="link"
            href={login ? "/signup" : "/login"}
            onClick={(e) => {
              e.preventDefault();
              location.href = e.currentTarget.href + location.search;
            }}
          >
            {login
              ? t("新規登録はこちら", "Create account", "注册帐号")
              : t("ログインはこちら", "Log in", "登录")}
          </a>
        ) : (
          <button onClick={logout} className="link">
            {t("ログアウト", "Log out", "退出")}
          </button>
        )}
      </div>
    </main>
  );
}
export async function logout() {
  await post("/api/auth/sign-out", {});
  await clearOffline();
  location.href = "/";
}
