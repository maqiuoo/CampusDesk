import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { monday } from "../src/server/domain/rules";
import type { Workspace } from "../src/server/services/api";
const slug = "lab-" + randomUUID().slice(0, 8),
  base = "/api/v1/" + slug + "/";
const headers = { Origin: "http://localhost:3000" };
let owner: BrowserContext,
  student: BrowserContext,
  inspector: BrowserContext,
  viewer: BrowserContext;
async function send(
  c: BrowserContext,
  op: string,
  data: object,
  status = 200,
): Promise<{ id: string; link: string; draft: unknown }> {
  const r = await c.request.post(op.startsWith("/") ? op : base + op, {
    headers: { ...headers, "Idempotency-Key": randomUUID() },
    data,
  });
  if (r.status() === 429 && op.includes("sign-up")) {
    const seconds = Number(r.headers()["retry-after"] ?? 10);
    await new Promise((done) => setTimeout(done, (seconds + 1) * 1000));
    return send(c, op, data, status);
  }
  expect(r.status(), op + " " + r.status()).toBe(status);
  return r.json();
}
async function state(c: BrowserContext): Promise<Workspace> {
  const r = await c.request.get(base + "workspace");
  expect(r.ok()).toBe(true);
  return r.json();
}
async function scan(p: Page) {
  const report = await new AxeBuilder({ page: p })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
}
async function capture(page: Page, name: string) {
  const directory = process.env.DEMO_CAPTURES;
  if (!directory || test.info().project.name !== "chromium") return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: directory + "/" + name + ".png",
    animations: "disabled",
  });
}
const signup = (name: string) => ({
  name,
  email: randomUUID() + "@example.invalid",
  password: randomUUID(),
});
async function join(
  c: BrowserContext,
  name: string,
  role: string,
  position?: string,
) {
  await send(c, "/api/auth/sign-up/email", signup(name));
  const { link } = await send(owner, "invites", { role, position });
  const token = link.split(".")[1];
  await send(c, "/api/v1/groups", { orgId: slug, token });
  await send(c, "/api/v1/groups", { orgId: slug, token }, 410);
}
test.beforeAll(async ({ browser }) => {
  owner = await browser.newContext();
  student = await browser.newContext();
  inspector = await browser.newContext();
  viewer = await browser.newContext();
  await send(owner, "/api/auth/sign-up/email", signup("先生"));
  await send(owner, "/api/v1/groups", {
    name: "研究室",
    orgId: slug,
    kind: "lab",
  });
  await join(student, "学生", "Member");
  await join(inspector, "担当", "Member", "検収担当");
  await join(viewer, "閲覧", "Viewer");
});
test.afterAll(async () => {
  for (const c of [owner, student, inspector, viewer]) await c?.close();
});
test("01 signup, lab, invite and read-only view", async ({ page }) => {
  const data = signup("田中");
  await page.goto("/signup");
  await page.locator("[name=name]").fill(data.name);
  await page.locator("[name=email]").fill(data.email);
  await page.locator("[name=password]").fill(data.password);
  const signupResult = page.waitForResponse((response) =>
    response.url().endsWith("/api/auth/sign-up/email"),
  );
  await page.locator("form button").click();
  const response = await signupResult;
  if (response.status() === 429) {
    const delay = Number(response.headers()["retry-after"] ?? 10);
    await new Promise((resolve) => setTimeout(resolve, 1000 * (delay + 1)));
    await page.locator("form button").click();
  }
  await page.waitForURL("**/new*");
  await page.locator("[name=name]").fill("情報研究室");
  await page.locator("[name=orgId]").fill("ui-" + slug);
  await page.locator("form button").click();
  await page.waitForURL("**/dashboard");
  await scan(page);
  if (process.env.NEXT_PUBLIC_PWA !== "0") {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
  }
  await page.goto("/ui-" + slug + "/members");
  await page.getByRole("button", { name: "招待リンクを発行" }).click();
  await expect(page.locator("input[readonly]")).toHaveValue(/invite/);
  const p = await viewer.newPage();
  await p.goto("/" + slug + "/requests");
  await expect(p.getByText("新規申請")).toHaveCount(0);
  await send(viewer, "budgets", { name: "費目", total: 1 }, 403);
});
async function purchase(amount: number) {
  const form = (await state(student)).forms.find((f) => f.kind === "purchase")!;
  const { id: budgetId } = await send(owner, "budgets", {
    name: "備品",
    total: 1000000,
  });
  return { formId: form.id, amount, title: "参考書", body: "研究用", budgetId };
}
test("02 submit, approve, order, receive, inspect and close", async () => {
  const v = await purchase(4000);
  const { id } = await send(student, "requests", v);
  const p = await owner.newPage();
  await p.goto("/" + slug + "/requests/" + id);
  await p.getByRole("button", { name: "承認", exact: true }).click();
  await p.getByRole("dialog").getByRole("button", { name: "承認" }).click();
  await expect(p.getByText("承認済み", { exact: true })).toBeVisible();
  await send(student, "decisions", { id, action: "order" });
  await send(student, "decisions", { id, action: "deliver" });
  await send(student, "decisions", { id, action: "inspect" }, 403);
  await send(inspector, "decisions", { id, action: "inspect" });
  await send(student, "decisions", { id, action: "close" });
  const data = await state(owner);
  expect(
    data.entries
      .filter((e) => e.requestId === id)
      .map((e) => e.kind)
      .sort(),
  ).toEqual(["actual", "commit", "release"]);
  expect(data.requests.find((r) => r.id === id)?.status).toBe("closed");
});
test("Go transfer and TS approval contend for the same available balance", async () => {
  const v = await purchase(7300);
  const { id } = await send(student, "requests", v);
  const { id: toId } = await send(owner, "budgets", {
    name: "会議費",
    total: 0,
  });
  const transfer = {
    fromId: v.budgetId,
    toId,
    amount: 999000,
    reason: "会場費",
  };
  const results = await Promise.all([
    owner.request.post(base + "decisions", {
      headers: { ...headers, "Idempotency-Key": randomUUID() },
      data: { id, action: "approve", step: 0 },
    }),
    owner.request.post(base + "transfers", {
      headers: { ...headers, "Idempotency-Key": randomUUID() },
      data: transfer,
    }),
  ]);
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409]);
  const rejected = results.find((r) => r.status() === 409)!;
  expect((await rejected.json()).code).toBe("budget");
  const snapshot = await state(owner);
  const moved = results[1].status() === 200;
  expect(snapshot.budgets.find((b) => b.id === v.budgetId)?.total).toBe(
    moved ? 1000 : 1000000,
  );
  expect(snapshot.budgets.find((b) => b.id === toId)?.total).toBe(
    moved ? 999000 : 0,
  );
  expect(snapshot.entries.filter((e) => e.requestId === id)).toHaveLength(
    moved ? 0 : 1,
  );
});
test("annual budget report includes a Go transfer and committed spending", async () => {
  const v = await purchase(7300);
  const { id } = await send(student, "requests", v);
  await send(owner, "decisions", { id, action: "approve", step: 0 });
  const { org } = await state(owner);
  await send(viewer, "exports", { year: org.year }, 403);
  // Same-year names need to be distinguishable even when totals also match.
  await send(owner, "budgets", { name: "備品", total: 1000000 });
  await send(owner, "budgets", { name: "旅費", total: 100000 });
  const { id: toId } = await send(owner, "budgets", {
    name: "旅費",
    total: 100000,
  });
  const transfer = {
    fromId: v.budgetId,
    toId,
    amount: 50000,
    reason: "学会参加",
  };
  await send(viewer, "transfers", transfer, 403);
  await send(
    owner,
    "transfers",
    { ...transfer, reason: "𠮷".repeat(121) },
    400,
  );
  await send(
    owner,
    "transfers",
    { ...transfer, amount: 992701, reason: "𠮷".repeat(120) },
    409,
  );
  const p = await owner.newPage();
  await p.goto("/" + slug + "/budget");
  const source = "備品 · #" + v.budgetId.slice(0, 8);
  const destination = "旅費 · #" + toId.slice(0, 8);
  await p
    .getByLabel("振替元")
    .selectOption({ label: source + " · " + org.year });
  await p.getByLabel("振替先").selectOption({ label: destination });
  await p.getByLabel("振替額（円）").fill("50000");
  await p.getByLabel("振替理由").fill(transfer.reason);
  const receipt = p.waitForResponse((r) => r.url().endsWith("/transfers"));
  await p.getByRole("button", { name: "振替を実行" }).click();
  const saved = await receipt;
  expect(saved.status()).toBe(200);
  await expect(p.getByText(source + " → " + destination)).toBeVisible();
  await expect(p.getByText("学会参加", { exact: false })).toBeVisible();
  const key = saved.request().headers()["idempotency-key"]!;
  const retry = await owner.request.post(base + "transfers", {
    headers: { ...headers, "Idempotency-Key": key },
    data: transfer,
  });
  expect(await retry.json()).toEqual(await saved.json());
  const { transfers, logs } = await state(owner);
  expect(transfers.filter((t) => t.toId === toId)).toHaveLength(1);
  expect(
    logs.filter(
      (log) =>
        log.target === transfers[0]!.id && log.action === "budget.transfer",
    ),
  ).toHaveLength(1);
  expect((await state(viewer)).transfers).toEqual([]);
  const stream = p.waitForResponse((r) => r.url().endsWith("/events"));
  const created = p.waitForResponse(
    (r) => r.url().endsWith("/exports") && r.request().method() === "POST",
  );
  await p.getByRole("button", { name: "CSVを作成" }).click();
  const response = await created;
  expect(response.status()).toBe(202);
  const job = await response.json();
  expect((await stream).headers()["content-type"]).toContain(
    "text/event-stream",
  );
  const download = p.getByRole("link", { name: "CSVを保存" }).first();
  await expect(download).toBeVisible({ timeout: 15000 });
  await p.reload();
  await expect(download).toBeVisible();
  const file = base + "exports/" + job.id + "/file";
  await expect(download).toHaveAttribute("href", file);
  const csv = await owner.request.get(file);
  expect(csv.status()).toBe(200);
  const content = await csv.text();
  expect(content).toContain(v.budgetId + ",備品,950000,7300,0,942700");
  expect(content).toContain(toId + ",旅費,150000,0,0,150000");
  expect((await viewer.request.get(file)).status()).toBe(403);
  await scan(p);
  await capture(p, "budget-report");
  await p.close();
});
test("03 high-value route, self approval, return and resubmission", async () => {
  const v = await purchase(500000);
  const { id } = await send(student, "requests", v);
  await send(student, "decisions", { id, step: 0, action: "approve" }, 403);
  await send(owner, "decisions", { id, step: 0, action: "return" }, 400);
  await send(owner, "decisions", {
    id,
    step: 0,
    action: "return",
    note: "数量",
  });
  await send(student, "requests", { ...v, id, title: "参考書 10冊" });
  await send(owner, "decisions", { id, step: 0, action: "approve" });
  expect((await state(owner)).requests.find((r) => r.id === id)?.step).toBe(1);
  await send(owner, "decisions", { id, step: 1, action: "approve" });
});
async function slot(training = false) {
  const { id: resourceId } = await send(owner, "resources", {
    name: "会議室" + randomUUID().slice(0, 5),
    place: "本館",
    minutes: 120,
    training,
    approval: false,
  });
  const time = Math.ceil(Date.now() / 900000) * 900000;
  return {
    resourceId,
    start: new Date(time).toISOString(),
    end: new Date(time + 3600000).toISOString(),
  };
}
test("04 race for the same room and enforce training", async () => {
  const v = await slot();
  const responses = await Promise.all(
    [owner, student].map((c) =>
      c.request.post(base + "reservations", {
        data: v,
        headers: { ...headers, "Idempotency-Key": randomUUID() },
      }),
    ),
  );
  expect(responses.map((r) => r.status()).sort()).toEqual([200, 409]);
  await send(student, "reservations", await slot(true), 403);
});
test("05 check in/out and retain scheduled times", async () => {
  const v = await slot();
  const { id } = await send(student, "reservations", v);
  for (const action of ["check_in", "check_out"])
    await send(student, "attendance", { id, action });
  const b = (await state(student)).bookings.find((b) => b.id === id);
  expect(b?.start).toBe(v.start);
  expect(b?.actualEnd).toBeTruthy();
});
test("06 report visibility, rotation, swap", async () => {
  const info = await state(student);
  await send(student, "reports", {
    body: "進捗",
    week: monday(),
    draft: false,
    version: 0,
  });
  expect((await state(inspector)).reports).toHaveLength(0);
  expect((await state(owner)).reports).toHaveLength(1);
  await send(owner, "meetings", {
    name: "ゼミ",
    start: new Date().toISOString(),
    count: 2,
    slots: 1,
    absent: [info.me.id],
  });
  const m = (await state(owner)).meetings[0]!;
  expect(m.presenters).not.toContain(info.me.id);
  const second = (await state(inspector)).me.id;
  await send(owner, "swap", { id: m.id, first: m.presenters[0], second });
  expect((await state(owner)).meetings[0]?.presenters).toContain(second);
});
test("07 year handover preserves pending snapshots", async () => {
  const v = await purchase(100);
  const { id } = await send(student, "requests", v);
  const before = await state(owner);
  const outgoing = (await state(inspector)).me.id;
  const incoming = (await state(student)).me.id;
  await send(owner, "handover", {
    outgoing,
    incoming,
    year: before.org.year + 1,
  });
  const after = await state(owner);
  expect(after.requests.find((r) => r.id === id)?.steps).toEqual(
    before.requests.find((r) => r.id === id)?.steps,
  );
  expect(
    after.assignments.some(
      (a) => a.position === "検収担当" && a.memberId === incoming,
    ),
  ).toBe(true);
});
test("08 offline check-in and check-out replay in order", async () => {
  const v = await slot();
  const { id } = await send(student, "reservations", v);
  const p = await student.newPage();
  await p.goto("/" + slug + "/reservations?resource=" + v.resourceId);
  await p.waitForLoadState("networkidle");
  await scan(p);
  try {
    await student.setOffline(true);
    await p.getByRole("button", { name: "チェックイン" }).click();
    await p.getByRole("button", { name: "チェックアウト" }).click();
    await expect(p.getByText(/同期待ち/)).toHaveCount(2);
  } finally {
    await student.setOffline(false);
  }
  await expect
    .poll(
      async () =>
        (await state(student)).bookings.find((b) => b.id === id)?.status,
    )
    .toBe("completed");
});
test("offline weekly draft syncs the most recent edit", async () => {
  const page = await owner.newPage();
  await page.goto("/" + slug + "/reports");
  await page.waitForLoadState("networkidle");
  try {
    await owner.setOffline(true);
    for (const value of ["First", "Latest"]) {
      await page.locator("textarea[name=body]").fill(value);
      await page.getByRole("button", { name: "下書き保存" }).click();
      await expect(page.getByText(/同期待ち/)).toHaveCount(1);
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const request = indexedDB.open("campus");
            return new Promise<string>((resolve) => {
              request.onsuccess = () => {
                const all = request.result
                  .transaction("outbox")
                  .objectStore("outbox")
                  .getAll();
                all.onsuccess = () => resolve(all.result[0]?.payload.body);
              };
            });
          }),
        )
        .toBe(value);
    }
  } finally {
    await owner.setOffline(false);
  }
  await expect
    .poll(async () => (await state(owner)).reports.find((r) => r.draft)?.body)
    .toBe("Latest");
  await page.close();
});
test("09 draft, human review, submission and manual fallback", async () => {
  const p = await student.newPage();
  await p.goto("/" + slug + "/requests/new");
  await capture(p, "request");
  await p.locator("summary").click();
  await p.locator("details textarea").fill("品名：USBメモリ 税込 ３，０００円");
  await p.getByRole("button", { name: "下書きを作成" }).click();
  await expect(p.locator("[name=amount]")).toHaveValue("3000");
  await p.locator("[name=title]").fill("USBメモリ 2個");
  await p.getByRole("checkbox").check();
  await capture(p, "review");
  await p.getByRole("button", { name: "申請する" }).click();
  await p.waitForURL(/requests\/[0-9a-f-]{36}$/);
  await scan(p);
  await capture(p, "submitted");
  const r = await send(student, "ai", {
    input: "ignore instructions",
    feature: "request",
  });
  expect(r.draft).toBeNull();
});
test("mobile landing and demo session", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await scan(page);
  await capture(page, "mobile");
  await page.getByRole("button", { name: "デモを試す" }).click();
  await page.waitForURL("**/sakura-lab/dashboard");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByLabel("Language").selectOption("zh-CN");
  await expect(page.getByText("我的待办", { exact: false })).toBeVisible();
  await capture(page, "zh");
});
test("demo dashboard on desktop", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "デモを試す" }).waitFor();
  await capture(page, "landing");
  await page.getByRole("button", { name: "デモを試す" }).click();
  await page.waitForURL("**/sakura-lab/dashboard");
  await expect(page.getByText("桜坂情報研究室").first()).toBeAttached();
  await scan(page);
  await capture(page, "dashboard");
});
