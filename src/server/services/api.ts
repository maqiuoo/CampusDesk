import { Prisma } from "@prisma/client";
import { operations, type Operation, type Input } from "@/shared/schema";
import { ensure, found, day, midnight } from "../domain/rules";
import { digest } from "../auth";
import {
  tenant,
  context,
  lock,
  audit,
  assignments,
  type Context,
} from "../repositories/db";
import { submit, decide } from "./requests";
import { invite, changeMember, handover } from "./groups";
import { release, resource, qualify, reserve, attend } from "./bookings";
import { report, meetings, swap, due, configure, form } from "./coordination";
import { suggest } from "./ai";
import { upload } from "../storage";
const handlers: {
  [K in Operation]: (c: Context, v: Input<K>) => Promise<object>;
} = {
  invites: invite,
  members: changeMember,
  handover,
  settings: configure,
  forms: form,
  budgets: async (c, v) => {
    ensure(c.admin || c.positions.some((p) => p.startsWith("会計")));
    const b = await c.tx.budget.create({
      data: { orgId: c.orgId, ...v, year: c.org.year },
    });
    await audit(c, "budget", b.id, "", String(b.total));
    return { id: b.id };
  },
  requests: submit,
  decisions: decide,
  resources: resource,
  qualifications: qualify,
  reservations: reserve,
  attendance: attend,
  reports: report,
  meetings,
  swap,
  deadlines: due,
  complete: async (c, v) => {
    ensure(c.admin);
    const row = found(
      await c.tx.due.findFirst({ where: { id: v.id, orgId: c.orgId } }),
    );
    await c.tx.due.update({ where: { id: v.id }, data: { done: v.done } });
    await audit(c, "complete", v.id, String(row.done), String(v.done));
    return { id: v.id };
  },
  notices: async (c, v) => {
    const result = await c.tx.notice.updateMany({
      where: { id: v.id, orgId: c.orgId, memberId: c.me.id },
      data: { seen: true },
    });
    ensure(result.count, "missing", 404);
    return { id: v.id };
  },
  ai: suggest,
  files: (c, v) => upload(c, v.pdf, v.remaining, v.remainingBytes),
};
export async function mutate<K extends Operation>(
  orgId: string,
  userId: string,
  op: K,
  raw: unknown,
  key: string,
  expected?: string | null,
) {
  ensure(Object.hasOwn(operations, op), "missing", 404);
  if (op === "attendance" || op === "reservations")
    await tenant(orgId, async (tx) => {
      const c = await context(tx, orgId, userId, true);
      await release(tx, orgId, c.org.grace);
    });
  return tenant(orgId, async (tx) => {
    await lock(tx, orgId + userId + key);
    if (op === "ai") await lock(tx, "ai" + orgId);
    // Serialize changes to eligibility with creation of approval snapshots.
    if (["requests", "members", "handover"].includes(op))
      await lock(tx, "approval:" + orgId);
    const c = await context(tx, orgId, userId, op !== "decisions");
    ensure(!expected || c.me.id === expected);
    if (op === "decisions")
      ensure(
        c.me.role !== "Viewer" &&
          (c.me.role !== "OB" ||
            ["approve", "reject", "return"].includes(
              (raw as { action: string })?.action,
            )),
      );
    const ident = { orgId, memberId: c.me.id, key };
    const hash = digest(op + JSON.stringify(raw));
    const old = await tx.replay.findFirst({ where: ident });
    if (old) {
      ensure(old.hash === hash, "conflict", 409);
      return old.response;
    }
    const data = operations[op].parse(raw) as Input<K>;
    const result = await handlers[op](c, data);
    if (op !== "invites" && op !== "ai")
      await tx.replay.create({
        data: { ...ident, hash, response: result as Prisma.InputJsonValue },
      });
    return result;
  });
}
export async function snapshot(c: Context) {
  const { tx, orgId, me, admin, org, positions } = c;
  const where = { orgId },
    orderBy = { createdAt: "desc" } as const;
  const supervisor =
    me.role === "Owner" ||
    positions.includes("指導教員") ||
    positions.includes("顧問");
  const requests = await tx.application.findMany({
    where: { orgId, OR: [{ memberId: me.id }, { status: { not: "draft" } }] },
    orderBy,
  });
  return {
    org,
    me,
    admin,
    positions,
    supervisor,
    members: await tx.member.findMany({
      where,
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, role: true, active: true },
    }),
    assignments: await tx.assignment.findMany({ where: assignments(orgId) }),
    forms: await tx.form.findMany({ where, orderBy: { createdAt: "asc" } }),
    requests,
    events: await tx.event.findMany({
      where: { orgId, requestId: { in: requests.map((r) => r.id) } },
      orderBy: { createdAt: "asc" },
    }),
    budgets: await tx.budget.findMany({ where, orderBy }),
    transfers: admin
      ? await tx.budgetTransfer.findMany({
          where,
          orderBy,
          take: 10,
          select: {
            id: true,
            memberId: true,
            createdAt: true,
            fromId: true,
            toId: true,
            amount: true,
            reason: true,
          },
        })
      : [],
    entries: await tx.entry.findMany({ where }),
    resources: await tx.resource.findMany({ where, orderBy }),
    qualifications: await tx.qualification.findMany({ where }),
    bookings: await tx.booking.findMany({
      where: {
        orgId,
        OR: [
          { end: { gte: new Date(Date.now() - 7 * 86400000) } },
          { status: "checked_in" },
        ],
      },
      orderBy: { start: "asc" },
      take: 500,
    }),
    meetings: await tx.meeting.findMany({ where, orderBy: { start: "asc" } }),
    reports: await tx.report.findMany({
      where: {
        orgId,
        OR: [{ memberId: me.id }, ...(supervisor ? [{ draft: false }] : [])],
      },
      orderBy,
    }),
    dues: await tx.due.findMany({ where, orderBy: { date: "asc" } }),
    notices: await tx.notice.findMany({
      where: { orgId, memberId: me.id },
      orderBy,
      take: 100,
      select: {
        id: true,
        message: true,
        seen: true,
        link: true,
        createdAt: true,
      },
    }),
    logs: admin ? await tx.audit.findMany({ where, orderBy, take: 200 }) : [],
    aiCount: await tx.aiRun.count({
      where: { orgId, createdAt: { gte: midnight(day()) } },
    }),
  };
}
export type Workspace = Awaited<ReturnType<typeof snapshot>>;
export async function workspace(orgId: string, userId: string) {
  return tenant(orgId, async (tx) => {
    const c = await context(tx, orgId, userId);
    await release(tx, orgId, c.org.grace);
    return snapshot(c);
  });
}
