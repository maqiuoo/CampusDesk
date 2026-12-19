import type { Input } from "@/shared/schema";
import { ensure, found, midnight } from "../domain/rules";
import { validateSlot, expired, checkWindow } from "../domain/booking";
import {
  audit,
  lock,
  lookup,
  notify,
  type Context,
  type Tx,
} from "../repositories/db";
export async function resource(c: Context, v: Input<"resources">) {
  const { tx, orgId } = c;
  ensure(c.admin || c.positions.includes("設備管理者"));
  const { id, ...data } = v;
  const old = id
    ? found(await tx.resource.findFirst({ where: { orgId, id } }))
    : null;
  ensure(!old || c.admin || old.memberId === c.me.id);
  const row = old
    ? await tx.resource.update({ where: { id }, data })
    : await tx.resource.create({ data: { orgId, ...data, memberId: c.me.id } });
  await audit(c, "resource", row.id, old?.name, row.name);
  return { id: row.id };
}
export async function qualify(c: Context, v: Input<"qualifications">) {
  const { tx, orgId } = c;
  const r = found(
    await tx.resource.findFirst({ where: { orgId, id: v.resourceId } }),
  );
  ensure(
    c.admin || (c.positions.includes("設備管理者") && r.memberId === c.me.id),
  );
  await lookup(c, v.memberId);
  const key = { orgId, memberId: v.memberId, resourceId: v.resourceId };
  const until = new Date(+midnight(v.until) + 86400000);
  const q = await tx.qualification.upsert({
    where: { orgId_resourceId_memberId: key },
    create: { ...key, until },
    update: { until },
  });
  await audit(c, "qualify", q.id, r.id, v.memberId + " " + v.until);
  return { id: q.id };
}
export async function release(
  tx: Tx,
  orgId: string,
  grace: number,
  now = new Date(),
) {
  const rows = await tx.booking.findMany({
    where: {
      orgId,
      status: { in: ["confirmed", "pending"] },
      OR: [
        { start: { lt: new Date(+now - grace * 60000) } },
        { end: { lte: now } },
      ],
    },
  });
  for (const b of rows) {
    const update = await tx.booking.updateMany({
      where: { orgId, id: b.id, status: b.status },
      data: { status: "released" },
    });
    if (update.count) {
      await notify({ tx, orgId }, [b.memberId], "released", "reservations");
      await tx.audit.create({
        data: {
          orgId,
          memberId: b.memberId,
          action: "auto_release",
          target: b.id,
          before: b.status,
          after: "released",
        },
      });
    }
  }
  return rows.length;
}
export async function reserve(c: Context, v: Input<"reservations">) {
  const { tx, orgId, me } = c;
  const r = found(
    await tx.resource.findFirst({ where: { id: v.resourceId, orgId } }),
  );
  // Concurrent GiST exclusion checks can wait on each other's new tuples.
  // Serialize inserts per resource and let no_overlap decide the conflict.
  await lock(tx, "reserve:" + orgId + ":" + r.id);
  const start = new Date(v.start),
    end = new Date(v.end),
    now = new Date();
  validateSlot(start, end, r.minutes, now);
  ensure(!expired({ start, end }, c.org.grace, now), "window", 409);
  if (r.training)
    ensure(
      await tx.qualification.findFirst({
        where: {
          orgId,
          memberId: me.id,
          resourceId: r.id,
          until: { gte: end },
        },
      }),
      "training",
    );
  const status = r.approval ? "pending" : "confirmed";
  const b = await tx.booking.create({
    data: { orgId, memberId: me.id, start, end, status, resourceId: r.id },
  });
  if (r.approval) await notify(c, [r.memberId], r.name, "reservations");
  await audit(c, "reserve", b.id, "", status);
  return { id: b.id, status };
}
export async function attend(c: Context, v: Input<"attendance">) {
  const { tx, orgId, me } = c;
  await lock(tx, v.id);
  const b = found(await tx.booking.findFirst({ where: { orgId, id: v.id } }));
  const r = found(
    await tx.resource.findFirst({ where: { orgId, id: b.resourceId } }),
  );
  const own = b.memberId === me.id,
    manages = c.admin || r.memberId === me.id;
  const now = new Date();
  ensure(b.status !== "released", "released", 409);
  ensure(!["cancelled", "completed"].includes(b.status), "state", 409);
  let status: string;
  switch (v.action) {
    case "confirm":
      ensure(manages && !own && b.status === "pending");
      status = "confirmed";
      break;
    case "cancel":
      ensure((own || manages) && b.status !== "checked_in");
      status = "cancelled";
      break;
    case "check_in":
      ensure(own);
      ensure(b.status === "confirmed", "state", 409);
      checkWindow(b, c.org.early, c.org.grace, now);
      status = "checked_in";
      break;
    case "check_out":
      ensure(own);
      ensure(
        b.status === "checked_in" && b.actualStart && b.actualStart <= now,
        "state",
        409,
      );
      status = "completed";
      break;
  }
  const changed = await tx.booking.updateMany({
    where: { orgId, id: b.id, status: b.status },
    data: {
      status,
      actualStart: status === "checked_in" ? now : undefined,
      actualEnd: status === "completed" ? now : undefined,
    },
  });
  ensure(changed.count, "state", 409);
  await audit(c, v.action, b.id, b.status, status + " " + (v.clientTime ?? ""));
  await notify(c, [b.memberId], r.name + " · " + status, "reservations");
  return { id: b.id, status };
}
