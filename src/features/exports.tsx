import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { post } from "@/shared/ui";
import { exportJob } from "@/shared/exports";
import { Panel, useDesk } from "./context";

export function BudgetExports() {
  const { org, data, me, date, t, flash, msg, online } = useDesk();
  const years = [...new Set(data.budgets.map((b) => b.year))].sort(
    (a, b) => b - a,
  );
  const [selected, setYear] = useState<number>();
  const year = selected && years.includes(selected) ? selected : years[0];
  const [busy, setBusy] = useState(false);
  const retry = useRef<{
    year: number;
    key: ReturnType<typeof crypto.randomUUID>;
  } | null>(null);
  const url = "/api/v1/" + org.orgId + "/exports";
  const client = useQueryClient();
  const queryKey = ["budgetExports", org.orgId, me.id, year];
  const {
    data: jobs = [],
    refetch,
    isError,
    isPending,
  } = useQuery({
    queryKey,
    enabled: !!year,
    queryFn: async ({ signal }) => {
      const response = await fetch(url + "?limit=20&year=" + year, { signal });
      if (!response.ok) throw Error("unavailable");
      return exportJob.array().parse(await response.json());
    },
    retry: 1,
    refetchInterval: (query) =>
      query.state.data?.some(
        (job) => job.status === "queued" || job.status === "running",
      )
        ? 10000
        : false,
  });
  const active = jobs.find(
    (job) => job.status === "queued" || job.status === "running",
  );
  const activeId = active?.id;
  useEffect(() => {
    if (!activeId || !online) return;
    const events = new EventSource(url + "/" + activeId + "/events");
    events.onmessage = (event) => {
      const job = exportJob.parse(JSON.parse(event.data));
      if (job.status === "ready" || job.status === "failed") events.close();
      void refetch();
    };
    return () => events.close();
  }, [activeId, online, refetch, url]);

  if (!year) return null;
  const status = {
    queued: t("受付済み", "Queued", "排队中"),
    running: t("集計中", "Processing", "汇总中"),
    failed: t("出力失敗", "Failed", "生成失败"),
    ready: t("完了", "Ready", "已完成"),
  };
  async function create(year: number) {
    setBusy(true);
    if (retry.current?.year !== year)
      retry.current = { year, key: crypto.randomUUID() };
    try {
      const job = exportJob.parse(await post(url, { year }, retry.current.key));
      retry.current = null;
      await client.cancelQueries({ queryKey });
      client.setQueryData<(typeof job)[]>(queryKey, (old = []) =>
        [job, ...old.filter((item) => item.id !== job.id)].slice(0, 20),
      );
      if (job.status === "ready" || job.status === "failed") await refetch();
    } catch (error) {
      flash(msg((error as Error).message));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      title={t("年度別予算レポート", "Annual budget report", "年度预算报表")}
    >
      <div className="stack">
        <div className="actions">
          <select
            aria-label={t("会計年度", "Fiscal year", "会计年度")}
            value={year}
            disabled={busy}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
                {t("年度", "", " 年度")}
              </option>
            ))}
          </select>
          <button
            className="btn"
            disabled={busy || !online || !!active}
            onClick={() => create(year)}
          >
            {t("CSVを作成", "Generate CSV", "生成 CSV")}
          </button>
        </div>
        <small>
          {t(
            "自分の出力履歴（過去24時間）",
            "Your exports in the last 24 hours",
            "你在过去 24 小时生成的报表",
          )}
        </small>
      </div>
      <div aria-live="polite">
        {isError ? (
          <button className="link" onClick={() => void refetch()}>
            {t("履歴の取得を再試行", "Retry loading history", "重新加载记录")}
          </button>
        ) : isPending ? (
          <p>…</p>
        ) : null}
        {jobs.map((job) => (
          <div className="row" key={job.id}>
            <div className="grow">
              {date(job.createdAt, true)}
              <small>
                {job.status === "ready"
                  ? job.rows + t(" 費目", " categories", " 个科目")
                  : status[job.status]}
              </small>
            </div>
            {job.status === "ready" && (
              <a
                className="link inlineRow"
                href={url + "/" + job.id + "/file"}
                download
              >
                <Download size={16} aria-hidden="true" />
                {t("CSVを保存", "Download CSV", "下载 CSV")}
              </a>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
