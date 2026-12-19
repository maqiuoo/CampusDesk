import "dotenv/config";
import { randomUUID } from "node:crypto";
import { test, expect, afterAll } from "vitest";
import { db, directory, tenant } from "../src/server/repositories/db";
import { mutate, workspace } from "../src/server/services/api";
import { create, accept } from "../src/server/services/groups";
import { read } from "../src/server/services/read";
import { day, monday } from "../src/server/domain/rules";
import { balance } from "../src/server/domain/workflow";
import type { Operation } from "../src/shared/schema";

afterAll(() => db.$disconnect());

test("resume a returned request at the same step through draft saves", async () => {
  const { admin, member } = await fixture();
  const { org, forms } = await admin.state();
  await admin.run("settings", { ...org, resume: true });
  const input = {
    formId: forms.find((f) => f.kind === "purchase")!.id,
    title: "Printer",
    body: "Estimate",
    amount: org.threshold,
  };
  const { id } = await member.run("requests", input);
  await admin.run("decisions", { id, action: "approve", step: 0 });
  await admin.run("decisions", {
    id,
    action: "return",
    step: 1,
    note: "Revise",
  });
  await member.run("requests", { ...input, id, draft: true });
  await member.run("requests", { ...input, id, body: "Updated" });
  expect((await member.state()).requests[0]).toMatchObject({
    step: 1,
    status: "in_review",
  });
});
async function fixture() {
  const orgId = "lab-" + randomUUID().slice(0, 10);
  const makeUser = (name: string) =>
    db.user.create({
      data: {
        name,
        id: randomUUID(),
        email: randomUUID() + "@example.invalid",
      },
    });
  const owner = await makeUser("Owner");
  const student = await makeUser("Student");
  const inspector = await makeUser("Inspector");
  await create({ orgId, name: "Test", kind: "lab" }, owner);
  function actor(userId: string) {
    return {
      run: async (op: Operation, data: object) =>
        (await mutate(orgId, userId, op, data, randomUUID())) as {
          id: string;
          link: string;
        },
      state: () => workspace(orgId, userId),
      list: (op: string, params: Record<string, string> = {}) =>
        read(orgId, userId, op, new URLSearchParams(params)),
    };
  }
  const admin = actor(owner.id);
  for (const user of [student, inspector]) {
    const { link } = await admin.run("invites", {
      role: "Member",
      position: user === inspector ? "検収担当" : undefined,
    });
    const invite = { orgId, token: link.split(".")[1]! };
    await accept(invite, user);
    await expect(accept(invite, user)).rejects.toMatchObject({ status: 410 });
  }
  expect(await directory(student.id)).toContainEqual({ orgId, role: "Member" });
  return { admin, member: actor(student.id), staff: actor(inspector.id) };
}

test("parallel approval locks the balance, cancellation releases it and inspection posts the actual cost once", async () => {
  const { admin, member, staff } = await fixture();
  const formId = (await member.state()).forms.find(
    (f) => f.kind === "purchase",
  )!.id;
  const budgetId = (
    await admin.run("budgets", { name: "Supplies", total: 1000 })
  ).id;
  const input = {
    title: "Paper",
    body: "Equipment",
    amount: 800,
    budgetId,
    formId,
  };
  const first = await member.run("requests", { ...input, draft: true });
  expect((await staff.state()).requests).toHaveLength(0);
  await member.run("requests", { ...input, id: first.id });
  const second = await member.run("requests", input);
  const approve = (id: string) =>
    admin.run("decisions", { id, step: 0, action: "approve" });
  const results = await Promise.allSettled([
    approve(first.id),
    approve(second.id),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find((r) => r.status === "rejected")?.reason).toMatchObject({
    code: "budget",
  });
  const snapshot = await member.state();
  const approved = snapshot.requests.find((r) => r.status === "approved")!;
  const { id } = snapshot.requests.find((r) => r.status === "in_review")!;
  expect(balance(1000, snapshot.entries)).toEqual({
    left: 200,
    planned: 800,
    actual: 0,
  });
  await member.run("decisions", { id: approved.id, action: "cancel" });
  await approve(id);
  for (const action of ["order", "deliver"])
    await member.run("decisions", { id, action });
  await expect(
    member.run("decisions", { id, action: "inspect" }),
  ).rejects.toMatchObject({ status: 403 });
  await staff.run("decisions", { id, action: "inspect" });
  await expect(
    staff.run("decisions", { id, action: "inspect" }),
  ).rejects.toMatchObject({ status: 403 });
  await member.run("decisions", { id, action: "close" });
  expect(balance(1000, (await member.state()).entries)).toEqual({
    left: 200,
    planned: 0,
    actual: 800,
  });
  await expect(
    admin.list("requests", { q: "Paper", status: "closed" }),
  ).resolves.toMatchObject({ items: [{ id }], cursor: null });
});

test("training must cover the entire slot, then usage correction requires manager approval", async () => {
  const { admin, member } = await fixture();
  const memberId = (await member.state()).me.id;
  const resourceId = (
    await admin.run("resources", {
      name: "room",
      place: "lab",
      training: true,
      approval: true,
      minutes: 90,
    })
  ).id;
  const start = Math.floor(Date.now() / 900000) * 900000;
  const input = {
    resourceId,
    start: new Date(start).toISOString(),
    end: new Date(start + 3600000).toISOString(),
  };
  await admin.run("qualifications", {
    resourceId,
    memberId,
    until: day(new Date(start - 86400000)),
  });
  await expect(member.run("reservations", input)).rejects.toMatchObject({
    code: "training",
  });
  await admin.run("qualifications", {
    resourceId,
    memberId,
    until: day(new Date(start + 86400000)),
  });
  const { id } = await member.run("reservations", input);
  await expect(
    member.run("attendance", { id, action: "confirm" }),
  ).rejects.toMatchObject({ status: 403 });
  await admin.run("attendance", { id, action: "confirm" });
  for (const action of ["check_in", "check_out"])
    await member.run("attendance", { id, action });
  const snapshot = await member.state();
  const formId = snapshot.forms.find((f) => f.kind === "correction")!.id;
  const fix = await member.run("requests", {
    bookingId: id,
    title: "Time",
    body: "Usage",
    formId,
    amount: 0,
    values: { 開始: "2025-01-01T09:00", 終了: "2025-01-01T10:00" },
  });
  expect((await member.state()).bookings[0]!.actualStart).toEqual(
    snapshot.bookings[0]!.actualStart,
  );
  await admin.run("decisions", { id: fix.id, step: 0, action: "approve" });
  expect((await member.state()).bookings[0]).toMatchObject({
    start: new Date(start),
    actualStart: new Date("2025-01-01T00:00Z"),
  });
  await expect(member.list("reservations")).resolves.toMatchObject({
    items: [{ id, status: "completed" }],
  });
});

test("weekly drafts are private, stale versions conflict, and former officers can finish pending decisions", async () => {
  const { admin, member, staff } = await fixture();
  const snapshot = await admin.state();
  const memberId = (await member.state()).me.id;
  const officer = (await staff.state()).me.id;
  await admin.run("members", { memberId: officer, position: "助教" });
  const formId = (
    await admin.run("forms", {
      route: ["助教"],
      fields: [],
      extra: null,
      name: "Report",
    })
  ).id;
  // Owner also holds 助教, so make them the applicant to leave one eligible approver.
  const pending = await admin.run("requests", {
    formId,
    title: "Report",
    body: "Notes",
    amount: 0,
  });
  for (const change of [{ role: "Viewer" }, { remove: true }]) {
    await expect(
      admin.run("members", { memberId: officer, ...change }),
    ).rejects.toMatchObject({ code: "pendingApproval" });
  }
  const week = monday();
  const report = { body: "Weekly", week, version: 0, draft: true };
  await member.run("reports", report);
  expect((await admin.state()).reports).toEqual([]);
  await expect(member.run("reports", report)).rejects.toMatchObject({
    code: "conflict",
  });
  await member.run("reports", { ...report, draft: false, version: 1 });
  expect((await admin.state()).reports).toHaveLength(1);
  expect((await staff.state()).reports).toHaveLength(0);
  await admin.run("meetings", {
    name: "Meeting",
    slots: 2,
    count: 2,
    start: new Date().toISOString(),
    absent: [memberId],
  });
  const meeting = (await admin.state()).meetings[0]!;
  expect(meeting.presenters).not.toContain(memberId);
  await admin.run("swap", {
    id: meeting.id,
    first: meeting.presenters[0],
    second: meeting.presenters[1],
  });
  expect((await admin.state()).meetings[0]!.presenters).toEqual(
    meeting.presenters.toReversed(),
  );
  const calendar = (await member.list("calendar")) as Response;
  expect(await calendar.text()).toContain("SUMMARY:Meeting");
  const orgId = snapshot.org.orgId;
  const reminder = {
    orgId,
    memberId: snapshot.me.id,
    message: snapshot.dues[0]!.name,
    link: "deadlines",
    key: snapshot.dues[0]!.id + snapshot.me.id,
  };
  const remind = () =>
    tenant(orgId, (tx) =>
      tx.notice.createMany({ data: [reminder], skipDuplicates: true }),
    );
  expect((await remind()).count).toBe(1);
  await admin.run("settings", {
    ...snapshot.org,
    closed: ["2026-12-11"],
    startMonth: 9,
  });
  expect((await remind()).count).toBe(1);
  expect((await remind()).count).toBe(0);
  expect((await admin.state()).dues).toContainEqual(
    expect.objectContaining({
      id: snapshot.dues[0]!.id,
      base: snapshot.org.year + 1 + "-08-31",
    }),
  );
  const due = await admin.run("deadlines", {
    name: "Deadline",
    base: "2026-12-14",
    offset: -1,
    unit: "days",
  });
  await admin.run("complete", { id: due.id, done: true });
  expect((await admin.state()).dues).toContainEqual(
    expect.objectContaining({ id: due.id, date: "2026-12-10", done: true }),
  );
  await admin.run("members", { memberId: officer, position: "設備管理者" });
  const resource = await staff.run("resources", {
    name: "Camera",
    place: "Lab",
    minutes: 60,
    training: true,
    approval: false,
  });
  await admin.run("handover", {
    outgoing: officer,
    incoming: memberId,
    year: snapshot.org.year + 1,
  });
  const after = await staff.state();
  expect(after.me.role).toBe("OB");
  expect(after.resources.find((r) => r.id === resource.id)?.memberId).toBe(
    memberId,
  );
  await member.run("qualifications", {
    resourceId: resource.id,
    memberId: snapshot.me.id,
    until: day(),
  });
  expect(after.dues.some((d) => d.base === after.org.year + 1 + "-08-31")).toBe(
    true,
  );
  await expect(staff.run("reports", report)).rejects.toMatchObject({
    status: 403,
  });
  await staff.run("decisions", { id: pending.id, step: 0, action: "approve" });
  expect((await member.state()).requests[0]!.status).toBe("approved");
});
