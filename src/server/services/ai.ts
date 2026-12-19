import { type Input, fields, dynamicSchema } from "@/shared/schema";
import { client, draft, MockClient } from "../llm/ai-1.v1";
import { digest } from "../auth";
import { day, ensure, found, midnight } from "../domain/rules";
import type { Context } from "../repositories/db";
import { validateSlot } from "../domain/booking";

async function availableSlots(
  c: Context,
  input: string,
  value: zDraft,
  now: Date,
) {
  const { tx, orgId, me } = c;
  const resources = await tx.resource.findMany({ where: { orgId } });
  const resource = resources
    .filter((r) => input.includes(r.name))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (!resource) return { resourceId: null, slots: [] };
  const resourceId = resource.id;
  const start = new Date(value.start!),
    end = new Date(value.end!);
  validateSlot(start, end, resource.minutes, now);
  ensure(start >= now, "time", 400);
  const qualification = resource.training
    ? await tx.qualification.findFirst({
        where: { orgId, resourceId, memberId: me.id },
      })
    : null;
  const horizon = 6 * 3600000;
  const busy = await tx.booking.findMany({
    where: {
      orgId,
      resourceId,
      status: { in: ["confirmed", "pending", "checked_in"] },
      end: { gt: start },
      start: { lt: new Date(+end + horizon) },
    },
  });
  const slots = [];
  for (
    let offset = 0;
    offset <= horizon && slots.length < 3;
    offset += 900000
  ) {
    const from = +start + offset,
      until = +end + offset;
    if (resource.training && (!qualification || +qualification.until < until))
      break;
    if (busy.some((b) => +b.start < until && +b.end > from)) continue;
    slots.push({
      start: new Date(from).toISOString(),
      end: new Date(until).toISOString(),
    });
  }
  return { resourceId, slots };
}
export async function suggest(c: Context, v: Input<"ai">) {
  const { tx, orgId } = c,
    now = new Date();
  const usage = await tx.aiRun.count({
    where: { orgId, createdAt: { gte: midnight(day(now)) } },
  });
  ensure(usage < c.org.aiLimit, "limited", 429);
  const form = v.formId
    ? found(await tx.form.findFirst({ where: { orgId, id: v.formId } }))
    : null;
  const defs = fields.parse(form?.fields ?? []);
  const llm = c.org.demo ? new MockClient() : client();
  let tokens = 0;
  let result: zDraft | undefined;
  let options: Awaited<ReturnType<typeof availableSlots>> | undefined;
  for (let n = 0; n < 2; n++) {
    try {
      const output = await llm.generate(
        v.input,
        v.feature,
        now,
        JSON.stringify(defs.map((f) => f.key)),
      );
      tokens += output.tokens;
      const parsed = draft.parse(output.value);
      if (v.feature === "reservation") {
        ensure(parsed.start && parsed.end);
        options = await availableSlots(c, v.input, parsed, now);
      }
      if (form) {
        const known = Object.fromEntries(
          Object.entries(parsed.values ?? {}).filter(([k]) =>
            defs.some((f) => f.key === k),
          ),
        );
        dynamicSchema(defs).parse(known);
        parsed.values = known;
      }
      result = parsed;
      break;
    } catch {
      continue;
    }
  }
  const model = llm instanceof MockClient ? "Mock" : process.env.AI_MODEL!;
  await tx.aiRun.create({
    data: {
      orgId,
      memberId: c.me.id,
      model,
      feature: v.feature,
      hash: digest(v.input),
      tokens,
      ms: Date.now() - now.getTime(),
      ok: !!result,
    },
  });
  return { model, draft: result ?? null, ...options };
}
type zDraft = ReturnType<typeof draft.parse>;
