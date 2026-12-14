import { randomBytes } from "node:crypto";
import { z } from "zod";
import { steps, type Input, type createOrg, type join } from "@/shared/schema";
import { digest } from "../auth";
import {
  assignments,
  audit,
  context,
  lock,
  lookup,
  tenant,
  type Context,
  type Identity,
  type Tx,
} from "../repositories/db";
import { day, deadline, ensure, found, midnight } from "../domain/rules";
export const lab = ["指導教員", "会計担当", "検収担当", "設備管理者", "助教"];
export const circle = [
  "代表",
  "会計",
  "検収担当",
  "設備管理者",
  "顧問",
  "幹事",
];
export async function setup(
  tx: Tx,
  o: z.infer<typeof createOrg>,
  user: Identity,
  demo = false,
) {
  const { orgId } = o,
    isLab = o.kind === "lab";
  const positions = isLab ? lab : circle;
  const today = day(),
    year = +today.slice(0, 4) - Number(+today.slice(5, 7) < 4);
  const org = await tx.organization.create({
    data: { ...o, positions, year, demo, closed: [] },
  });
  const owner = await tx.member.create({
    data: { orgId, userId: user.id, name: user.name, role: "Owner" },
  });
  await tx.assignment.createMany({
    data: positions.map((position) => ({
      orgId,
      position,
      memberId: owner.id,
      from: new Date(),
    })),
  });
  const names = isLab
    ? ["購入申請", "出張・学会参加", "設備利用許可", "利用実績修正"]
    : [
        "部費支出申請",
        "合宿・遠征届",
        "活動報告書",
        "施設利用申請",
        "三役変更届",
        "利用実績修正",
      ];
  for (const name of names) {
    const kind =
      name === names[0]
        ? "purchase"
        : name === "利用実績修正"
          ? "correction"
          : "general";
    const fields =
      kind === "correction"
        ? ["開始", "終了"]
        : name === names[1]
          ? ["場所", "開始日", "終了日"]
          : [];
    await tx.form.create({
      data: {
        orgId,
        kind,
        name,
        route: [kind === "correction" ? "設備管理者" : positions[0]!],
        extra: kind === "purchase" ? positions[1] : null,
        fields: fields.map((key) => ({
          key,
          type: key.endsWith("日") ? "date" : "text",
          required: true,
          options: [],
        })),
      },
    });
  }
  await annualDue(tx, org);
  return { owner, org };
}
export function annualRule(org: Context["org"]) {
  const { orgId, year, kind, startMonth, closed } = org;
  const base = day(new Date(Date.UTC(year + 1, startMonth - 1, 0)));
  return {
    orgId,
    year,
    name: kind === "lab" ? "年度末の備品確認" : "三点書類の提出",
    base,
    date: deadline(base, 0, "days", closed),
    unit: "days",
    offset: 0,
  };
}
async function annualDue(tx: Tx, org: Context["org"]) {
  await tx.due.create({ data: annualRule(org) });
}
export function create(o: z.infer<typeof createOrg>, user: Identity) {
  ensure(!user.email.endsWith("@demo.invalid"));
  return tenant(o.orgId, async (tx) => {
    await setup(tx, o, user);
    return o;
  });
}
export function accept({ orgId, token }: z.infer<typeof join>, user: Identity) {
  ensure(!user.email.endsWith("@demo.invalid"));
  return tenant(orgId, async (tx) => {
    const digestToken = digest(token);
    const inv = found(
      await tx.invite.findFirst({ where: { orgId, digest: digestToken } }),
    );
    const result = await tx.invite.updateMany({
      where: { id: inv.id, orgId, used: false, expires: { gt: new Date() } },
      data: { used: true },
    });
    ensure(result.count, "expired", 410);
    const me = await tx.member.create({
      data: { orgId, name: user.name, userId: user.id, role: inv.role },
    });
    if (inv.position)
      await tx.assignment.create({
        data: {
          orgId,
          memberId: me.id,
          position: inv.position,
          from: new Date(),
        },
      });
    await audit(await context(tx, orgId, user.id), "join", me.id, "", inv.role);
    return { orgId };
  });
}
export async function invite(c: Context, input: Input<"invites">) {
  ensure(c.admin && !c.org.demo);
  ensure(
    !input.position || c.org.positions.includes(input.position),
    "invalid",
    400,
  );
  const token = randomBytes(32).toString("hex");
  const row = await c.tx.invite.create({
    data: {
      orgId: c.orgId,
      ...input,
      digest: digest(token),
      expires: new Date(Date.now() + 72 * 3600000),
    },
  });
  await audit(c, "invite", row.id, "", input.role);
  return { link: "/invite/" + c.orgId + "." + token };
}
export async function changeMember(c: Context, v: Input<"members">) {
  ensure(c.admin);
  const member = await lookup(c, v.memberId);
  ensure(!((v.remove || v.role) && member.role === "Owner"));
  if (v.remove || v.role === "Viewer") {
    const otherApprovers = await c.tx.member.findMany({
      where: {
        orgId: c.orgId,
        active: true,
        role: { not: "Viewer" },
        id: { not: member.id },
      },
      select: { id: true },
    });
    const eligible = new Set(otherApprovers.map((m) => m.id));
    const pending = await c.tx.application.findMany({
      where: { orgId: c.orgId, status: "in_review" },
      select: { steps: true, step: true },
    });
    for (const request of pending) {
      for (const step of steps.parse(request.steps).slice(request.step)) {
        ensure(
          !step.people.includes(member.id) ||
            step.people.some((id) => eligible.has(id)),
          "pendingApproval",
          409,
        );
      }
    }
  }
  if (v.position) {
    ensure(
      c.org.positions.includes(v.position) && (!v.until || v.until >= day()),
      "invalid",
      400,
    );
    await c.tx.assignment.create({
      data: {
        orgId: c.orgId,
        memberId: member.id,
        position: v.position,
        from: new Date(),
        until: v.until ? new Date(+midnight(v.until) + 86400000) : null,
      },
    });
  }
  if (v.role || v.remove)
    await c.tx.member.update({
      where: { id: member.id },
      data: { role: v.role, active: !v.remove },
    });
  await audit(c, "member", member.id, member.role, JSON.stringify(v));
  return { id: member.id };
}
export async function handover(c: Context, v: Input<"handover">) {
  const { tx, orgId } = c;
  ensure(c.admin);
  await lock(tx, orgId + "year");
  const out = await lookup(c, v.outgoing),
    incoming = await lookup(c, v.incoming);
  const org = await tx.organization.findUniqueOrThrow({ where: { orgId } });
  ensure(
    out.id !== incoming.id &&
      ["Member", "Admin"].includes(out.role) &&
      !["Viewer", "OB"].includes(incoming.role) &&
      v.year >= org.year,
    "invalid",
    400,
  );
  const now = new Date();
  const active = await tx.assignment.findMany({
    where: { ...assignments(orgId, now), memberId: out.id },
  });
  await tx.assignment.updateMany({
    where: { orgId, id: { in: active.map((x) => x.id) } },
    data: { until: now },
  });
  await tx.assignment.createMany({
    data: active.map((x) => ({
      orgId,
      memberId: incoming.id,
      position: x.position,
      from: now,
    })),
  });
  if (active.some((a) => a.position === "設備管理者")) {
    await tx.resource.updateMany({
      where: { orgId, memberId: out.id },
      data: { memberId: incoming.id },
    });
  }
  await tx.member.update({ where: { id: out.id }, data: { role: "OB" } });
  if (v.year > org.year)
    await annualDue(
      tx,
      await tx.organization.update({
        where: { orgId },
        data: { year: v.year },
      }),
    );
  await audit(c, "handover", out.id, out.role, incoming.id + " / " + v.year);
  return { id: incoming.id };
}
