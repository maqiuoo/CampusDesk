import { createTransport } from "nodemailer";
import { db, tenant, lock } from "../repositories/db";
import { day, monday } from "../domain/rules";
import { release } from "./bookings";
export async function jobs(now = new Date()) {
  const all = await db.$queryRaw<
    { slug: string }[]
  >`SELECT * FROM job_tenants()`;
  await db.rate.deleteMany({ where: { expires: { lt: now } } });
  const smtp = process.env.SMTP_URL
    ? createTransport(process.env.SMTP_URL)
    : null;
  for (const { slug: orgId } of all) {
    await tenant(orgId, async (tx) => {
      await lock(tx, orgId + "jobs");
      await tx.budgetExport.deleteMany({
        where: { orgId, createdAt: { lte: new Date(+now - 86400000) } },
      });
      const org = await tx.organization.findUniqueOrThrow({ where: { orgId } });
      await release(tx, orgId, org.grace, now);
      const members = await tx.member.findMany({
        where: {
          orgId,
          active: true,
          role: { in: ["Owner", "Admin", "Member"] },
        },
      });
      const week = monday(now);
      const sent = await tx.report.findMany({
        where: { orgId, week, draft: false },
      });
      const due = await tx.due.findMany({
        where: {
          orgId,
          done: false,
          date: { gte: day(now), lte: day(new Date(+now + 3 * 86400000)) },
        },
      });
      for (const m of members) {
        const todos = due.map((d) => ({
          message: d.name,
          link: "deadlines",
          key: d.id + m.id,
        }));
        if (
          day(now) >= day(new Date(+new Date(week) + 3 * 86400000)) &&
          !sent.some((r) => r.memberId === m.id)
        )
          todos.push({ message: "weekly", link: "reports", key: week + m.id });
        if (todos.length)
          await tx.notice.createMany({
            data: todos.map((t) => ({ ...t, memberId: m.id, orgId })),
            skipDuplicates: true,
          });
      }
    });
    if (!smtp) continue;
    const pending = await tenant(orgId, (tx) =>
      tx.notice.findMany({
        where: { orgId, mailed: false },
        select: { id: true },
        orderBy: { createdAt: "asc" },
        take: 20,
      }),
    );
    for (const { id } of pending) {
      try {
        await tenant(orgId, async (tx) => {
          await lock(tx, orgId + "mail" + id);
          const n = await tx.notice.findFirst({
            where: { orgId, id, mailed: false },
          });
          if (!n) return;
          const m = await tx.member.findFirst({
            where: { orgId, id: n.memberId, active: true },
          });
          const u =
            m && (await tx.user.findUnique({ where: { id: m.userId } }));
          if (u && !u.email.endsWith("@demo.invalid"))
            await smtp.sendMail({
              from: process.env.MAIL_FROM,
              to: u.email,
              subject: "CampusDesk",
              text: process.env.BETTER_AUTH_URL + "/" + orgId + "/" + n.link,
            });
          await tx.notice.update({
            where: { id: n.id },
            data: { mailed: true },
          });
        });
      } catch {
        // Keep this notice pending without rolling back earlier deliveries.
        console.error({ event: "notice_delivery_failed", orgId, id });
      }
    }
  }
  return { count: all.length };
}
