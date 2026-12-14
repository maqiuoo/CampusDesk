import { z } from "zod";
import { fields, dynamicSchema, steps, type Input } from "@/shared/schema";
import { ensure, found } from "../domain/rules";
import { resolve, transition, balance } from "../domain/workflow";
import {
  assignments,
  audit,
  lock,
  notify,
  type Context,
} from "../repositories/db";
import { checkFile } from "../storage";
export async function submit(c: Context, v: Input<"requests">) {
  const { tx, orgId, me, org } = c;
  if (v.id) await lock(tx, v.id);
  const old = v.id
    ? found(await tx.application.findFirst({ where: { orgId, id: v.id } }))
    : null;
  ensure(
    !old ||
      (old.memberId === me.id &&
        ["draft", "returned"].includes(old.status) &&
        old.formId === v.formId),
  );
  const form = found(
    await tx.form.findFirst({ where: { orgId, id: v.formId } }),
  );
  const defs = fields.parse(form.fields);
  if (!v.draft) {
    dynamicSchema(defs).parse(v.values);
    if (form.kind === "purchase") ensure(v.amount > 0, "amount", 400);
    if (v.values["開始日"] && v.values["終了日"])
      ensure(v.values["開始日"] <= v.values["終了日"], "invalid", 400);
  }
  for (const f of defs)
    if (f.type === "file" && v.values[f.key])
      await checkFile(c, v.values[f.key]!);
  if (v.file) await checkFile(c, v.file);
  if (v.budgetId) {
    ensure(form.kind === "purchase", "invalid", 400);
    found(
      await tx.budget.findFirst({
        where: { orgId, id: v.budgetId, year: org.year },
      }),
    );
  }
  if (form.kind === "correction") {
    ensure(v.bookingId, "invalid", 400);
    const b = found(
      await tx.booking.findFirst({
        where: { orgId, id: v.bookingId, memberId: me.id },
      }),
    );
    ensure(
      ["completed", "released", "cancelled"].includes(b.status),
      "state",
      409,
    );
    if (!v.draft) correction(v.values);
  }
  const members = await tx.member.findMany({
    where: { orgId, active: true, role: { in: ["Owner", "Admin", "Member"] } },
  });
  const holders = await tx.assignment.findMany({
    where: {
      ...assignments(orgId),
      memberId: { in: members.map((m) => m.id) },
    },
  });
  const route = v.draft
    ? []
    : resolve(
        form.route,
        form.extra,
        v.amount,
        org.threshold,
        me.id,
        holders,
        members.filter((m) => m.role === "Owner").map((m) => m.id),
      );
  const step =
    old &&
    org.resume &&
    old.amount === v.amount &&
    old.version === form.version &&
    (v.draft || old.step < route.length)
      ? old.step
      : 0;
  const data = {
    orgId,
    formId: v.formId,
    title: v.title,
    body: v.body,
    amount: v.amount,
    values: v.values,
    fields: defs,
    file: v.file ?? null,
    bookingId: v.bookingId ?? null,
    budgetId: v.budgetId ?? null,
    memberId: me.id,
    steps: route,
    step,
    version: form.version,
    status: v.draft ? "draft" : "in_review",
  };
  const row = old
    ? await tx.application.update({ where: { id: old.id }, data })
    : await tx.application.create({ data });
  const event = v.draft ? "draft" : old ? "resubmit" : "submit";
  await tx.event.create({
    data: {
      orgId,
      requestId: row.id,
      memberId: me.id,
      action: event,
      note: route
        .map(
          (s) =>
            s.position +
            (s.escalated ? " → Owner" : "") +
            " [" +
            s.people.join(",") +
            "]",
        )
        .join(" / "),
    },
  });
  await audit(c, event, row.id, old?.status, data.status);
  if (route[step])
    await notify(c, route[step].people, v.title, "requests/" + row.id);
  return { id: row.id };
}
function correction(values: unknown) {
  const v = z
    .object({
      開始: z.iso.datetime({ local: true }),
      終了: z.iso.datetime({ local: true }),
    })
    .parse(values);
  const actualStart = new Date(v["開始"] + "+09:00"),
    actualEnd = new Date(v["終了"] + "+09:00");
  ensure(actualStart < actualEnd && actualEnd <= new Date(), "time", 400);
  return { actualStart, actualEnd };
}
export async function decide(c: Context, v: Input<"decisions">) {
  const { tx, orgId, me } = c;
  await lock(tx, v.id);
  const r = found(
    await tx.application.findFirst({ where: { orgId, id: v.id } }),
  );
  const form = found(
    await tx.form.findFirst({ where: { orgId, id: r.formId } }),
  );
  const route = steps.parse(r.steps);
  const action = v.action;
  if (["approve", "reject", "return"].includes(action))
    ensure(v.step === r.step, "state", 409);
  if (["order", "deliver", "inspect", "close", "cancel"].includes(action))
    ensure(form.kind === "purchase");
  if (action === "external")
    ensure(
      !r.external &&
        (c.admin || me.id === r.memberId) &&
        ["approved", "ordered", "delivered", "inspected", "closed"].includes(
          r.status,
        ),
    );
  const status =
    action === "external"
      ? r.status
      : transition(
          r,
          route,
          action,
          me.id,
          c.positions.includes("検収担当"),
          c.admin,
          v.note,
        );
  const step = r.step + Number(action === "approve" && status === "in_review");
  let warning = false;
  if (r.budgetId && action !== "external") {
    const budgetId = r.budgetId;
    // Go transfers take the same advisory lock before reading the ledger.
    await lock(tx, budgetId);
    const entry = { orgId, budgetId, requestId: r.id, amount: r.amount };
    if (status === "approved") {
      const budget = found(
        await tx.budget.findFirst({ where: { orgId, id: budgetId } }),
      );
      const left = balance(
        budget.total,
        await tx.entry.findMany({ where: { orgId, budgetId } }),
      ).left;
      warning = left < r.amount;
      ensure(!warning || !c.org.block, "budget", 409);
      await tx.entry.create({ data: { ...entry, kind: "commit" } });
    } else if (action === "cancel" || action === "inspect") {
      await tx.entry.create({ data: { ...entry, kind: "release" } });
      if (action === "inspect")
        await tx.entry.create({ data: { ...entry, kind: "actual" } });
    }
  }
  if (
    form.kind === "correction" &&
    status === "approved" &&
    action === "approve" &&
    r.bookingId
  ) {
    const b = found(
      await tx.booking.findFirst({
        where: { id: r.bookingId, memberId: r.memberId, orgId },
      }),
    );
    const actual = correction(r.values);
    await tx.booking.update({
      where: { id: b.id },
      data: { ...actual, status: "completed" },
    });
    await audit(
      c,
      "correction",
      b.id,
      JSON.stringify([b.actualStart, b.actualEnd]),
      JSON.stringify(actual),
    );
  }
  await tx.application.update({
    where: { id: r.id },
    data: { status, step, external: r.external || action === "external" },
  });
  await tx.event.create({
    data: { orgId, memberId: me.id, requestId: r.id, action, note: v.note },
  });
  await audit(c, action, r.id, r.status + ":" + r.step, status + ":" + step);
  const people = [
    r.memberId,
    ...(status === "in_review" ? route[step]!.people : []),
  ];
  if (action === "deliver")
    people.push(
      ...(
        await tx.assignment.findMany({
          where: { ...assignments(orgId), position: "検収担当" },
        })
      ).map((a) => a.memberId),
    );
  await notify(c, people, r.title + " · " + status, "requests/" + r.id);
  return { id: r.id, warning };
}
