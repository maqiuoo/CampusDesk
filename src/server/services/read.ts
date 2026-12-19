import { z } from "zod";
import QRCode from "qrcode";
import { context, tenant } from "../repositories/db";
import { ensure, found } from "../domain/rules";
import { download } from "../storage";
import { fields } from "@/shared/schema";
export function read(
  orgId: string,
  userId: string,
  op: string,
  params: URLSearchParams,
) {
  return tenant(orgId, async (tx) => {
    const c = await context(tx, orgId, userId);
    if (op === "reservations" || op === "requests") {
      const limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .parse(params.get("limit") ?? 25);
      const cursor = params.get("cursor");
      const where = {
        orgId,
        ...(cursor ? { id: { gt: z.uuid().parse(cursor) } } : {}),
        status: params.get("status") || undefined,
      };
      const options = { take: limit + 1, orderBy: { id: "asc" } as const };
      const items =
        op === "reservations"
          ? await tx.booking.findMany({ ...options, where })
          : await tx.application.findMany({
              ...options,
              where: {
                ...where,
                OR: [{ memberId: c.me.id }, { status: { not: "draft" } }],
                title: { contains: params.get("q") ?? "", mode: "insensitive" },
              },
            });
      return {
        items: items.slice(0, limit),
        cursor: items.length > limit ? items[limit - 1]?.id : null,
      };
    }
    if (op === "files") {
      const r = found(
        await tx.application.findFirst({
          where: {
            orgId,
            id: z.uuid().parse(params.get("id")),
            OR: [{ memberId: c.me.id }, { status: { not: "draft" } }],
          },
        }),
      );
      const id = z.uuid().parse(params.get("file"));
      const values = z.record(z.string(), z.string()).parse(r.values);
      ensure(
        r.file === id ||
          fields
            .parse(r.fields)
            .some((f) => f.type === "file" && values[f.key] === id),
        "missing",
        404,
      );
      return download(c, r.memberId, id);
    }
    if (op === "qr") {
      const r = found(
        await tx.resource.findFirst({
          where: { orgId, id: z.uuid().parse(params.get("id")) },
        }),
      );
      const url = new URL(
        "/r/" + r.id + "?org=" + orgId,
        z.url().parse(params.get("base")),
      );
      ensure(url.protocol === "https:" || url.hostname === "localhost");
      return new Response(
        new Uint8Array(await QRCode.toBuffer(url.href, { width: 300 })),
        { headers: { "Content-Type": "image/png" } },
      );
    }
    if (op === "calendar") {
      const times = await tx.meeting.findMany({ where: { orgId } });
      const books = await tx.booking.findMany({
        where: {
          orgId,
          memberId: c.me.id,
          status: { in: ["confirmed", "checked_in"] },
        },
      });
      const resources = await tx.resource.findMany({ where: { orgId } });
      const fmt = (d: Date) =>
        d
          .toISOString()
          .replace(/[-:]/g, "")
          .replace(".000Z", "Z")
          .replace(/\.\d+Z/, "Z");
      const rows = [
        ...times.map((t) => ({ ...t, end: new Date(+t.start + 3600000) })),
        ...books.map((b) => ({
          ...b,
          name:
            resources.find((r) => r.id === b.resourceId)?.name ?? "CampusDesk",
        })),
      ];
      const content = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//CampusDesk//JP",
        ...rows.flatMap((r) => [
          "BEGIN:VEVENT",
          "UID:" + r.id + "@campusdesk",
          "DTSTAMP:" + fmt(new Date()),
          "DTSTART:" + fmt(r.start),
          "DTEND:" + fmt(r.end),
          "SUMMARY:" + r.name.replace(/[\r\n,;\\]/g, " "),
          "END:VEVENT",
        ]),
        "END:VCALENDAR",
        "",
      ].join("\r\n");
      return new Response(content, {
        headers: {
          "Content-Type": "text/calendar; charset=utf-8",
          "Content-Disposition": 'attachment; filename="campus.ics"',
        },
      });
    }
    ensure(false, "missing", 404);
  });
}
