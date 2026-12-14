import type { Input } from "@/shared/schema";
import { ensure, found, deadline, monday } from "../domain/rules";
import { audit, lock, lookup, type Context } from "../repositories/db";
import { annualRule } from "./groups";
export async function report(c: Context, v: Input<"reports">) {
  const { tx, orgId, me } = c;
  ensure(monday(new Date(v.week)) === v.week, "invalid", 400);
  await lock(tx, me.id + v.week);
  const key = { orgId, memberId: me.id, week: v.week };
  const old = await tx.report.findFirst({ where: key });
  ensure(
    (old?.version ?? 0) === v.version && (!old || old.draft || !v.draft),
    "conflict",
    409,
  );
  const data = { ...key, body: v.body, draft: v.draft, version: v.version + 1 };
  const row = await tx.report.upsert({
    where: { orgId_memberId_week: key },
    create: data,
    update: data,
  });
  await audit(c, "report", row.id, String(v.version), String(row.version));
  return { id: row.id };
}
export async function meetings(c: Context, v: Input<"meetings">) {
  ensure(c.admin || c.positions.includes("幹事"));
  const { tx, orgId } = c;
  const members = await tx.member.findMany({
    where: { orgId, active: true, role: { in: ["Owner", "Admin", "Member"] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  for (const id of v.absent) found(members.find((x) => x.id === id));
  const pool = members.filter((m) => !v.absent.includes(m.id));
  ensure(pool.length >= v.slots, "invalid", 400);
  const data = Array.from({ length: v.count }, (_, i) => ({
    orgId,
    name: v.name,
    start: new Date(Date.parse(v.start) + i * 604800000),
    absent: v.absent,
    presenters: Array.from(
      { length: v.slots },
      (_, n) => pool[(i * v.slots + n) % pool.length]!.id,
    ),
  }));
  await tx.meeting.createMany({ data });
  await audit(c, "meetings", v.name, "", String(v.count));
  return { count: v.count };
}
export async function swap(c: Context, v: Input<"swap">) {
  ensure(c.admin || c.positions.includes("幹事"));
  const { orgId, tx } = c;
  await lock(tx, v.id);
  const row = found(await tx.meeting.findFirst({ where: { orgId, id: v.id } }));
  const second = await lookup(c, v.second);
  ensure(
    !["Viewer", "OB"].includes(second.role) &&
      v.first !== v.second &&
      row.presenters.includes(v.first) &&
      !row.absent.includes(v.second),
    "invalid",
    400,
  );
  const presenters = row.presenters.map((id) =>
    id === v.first ? v.second : id === v.second ? v.first : id,
  );
  await tx.meeting.update({ where: { id: v.id }, data: { presenters } });
  await audit(c, "swap", row.id, row.presenters.join(), presenters.join());
  return { id: row.id };
}
export async function due(c: Context, v: Input<"deadlines">) {
  ensure(c.admin);
  const date = deadline(v.base, v.offset, v.unit, c.org.closed);
  const row = await c.tx.due.create({
    data: { orgId: c.orgId, year: c.org.year, ...v, date },
  });
  await audit(c, "deadline", row.id, "", date);
  return { id: row.id };
}
export async function configure(c: Context, v: Input<"settings">) {
  ensure(c.admin && c.org.positions.every((p) => v.positions.includes(p)));
  await lock(c.tx, c.orgId + "year");
  await lock(c.tx, c.orgId + "jobs");
  const org = await c.tx.organization.update({
    where: { orgId: c.orgId },
    data: v,
  });
  const rule = annualRule(org);
  const annual = await c.tx.due.findFirst({
    where: {
      orgId: org.orgId,
      year: org.year,
      name: rule.name,
      unit: rule.unit,
      offset: rule.offset,
    },
    orderBy: { createdAt: "asc" },
  });
  if (annual && (annual.base !== rule.base || annual.date !== rule.date)) {
    await c.tx.due.update({
      where: { id: annual.id },
      data: { base: rule.base, date: rule.date },
    });
    if (annual.date !== rule.date) {
      // Preserve reminder history but free the per-member keys for the new date.
      await c.tx.notice.updateMany({
        where: {
          orgId: c.orgId,
          link: "deadlines",
          key: { startsWith: annual.id },
        },
        data: { key: null },
      });
    }
  }
  await audit(c, "settings", c.orgId, JSON.stringify(c.org), JSON.stringify(v));
  return { id: c.orgId };
}
export async function form(c: Context, v: Input<"forms">) {
  ensure(c.admin);
  ensure(
    [...v.route, ...(v.extra ? [v.extra] : [])].every((p) =>
      c.org.positions.includes(p),
    ),
    "invalid",
    400,
  );
  const { id, ...data } = v;
  const old = id
    ? found(await c.tx.form.findFirst({ where: { orgId: c.orgId, id } }))
    : null;
  ensure(old?.kind !== "correction");
  const row = old
    ? await c.tx.form.update({
        where: { id },
        data: { ...data, version: { increment: 1 } },
      })
    : await c.tx.form.create({
        data: { orgId: c.orgId, kind: "general", ...data },
      });
  await audit(c, "form", row.id, JSON.stringify(old), JSON.stringify(row));
  return { id: row.id };
}
