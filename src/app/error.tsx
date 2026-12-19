"use client";
import { useLang } from "@/shared/ui";
export default function ErrorPage({ reset }: { reset: () => void }) {
  const { t } = useLang();
  return (
    <main className="auth">
      <div>
        <h1>CampusDesk</h1>
        <button className="btn" onClick={() => reset()}>
          {t("再読み込み", "Reload", "刷新")}
        </button>
      </div>
    </main>
  );
}
