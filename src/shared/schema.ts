import { z } from "zod";
export const label = z.string().trim().min(1).max(120);
export const slug = z
  .string()
  .regex(/^[a-z][a-z0-9-]{2,39}$/)
  .refine(
    (s) =>
      ![
        "login",
        "signup",
        "invite",
        "api",
        "new",
        "privacy",
        "terms",
        "demo",
        "app",
      ].includes(s),
  );
const id = z.uuid(),
  date = z.iso.date(),
  time = z.iso.datetime({ offset: true }),
  money = z.number().int().nonnegative().max(2147483647);
const body = z.string().trim().max(5000);
const field = z
  .object({
    key: label,
    type: z.enum(["text", "textarea", "number", "date", "select", "file"]),
    required: z.boolean(),
    options: z.array(label).default([]),
  })
  .refine((f) => f.type !== "select" || f.options.length > 0);
export const fields = z
  .array(field)
  .max(20)
  .refine(
    (fs) =>
      new Set(fs.map((f) => f.key)).size === fs.length &&
      fs.every(
        (f) => !["__proto__", "constructor", "prototype"].includes(f.key),
      ),
  );
export type Field = z.infer<typeof field>;
export function dynamicSchema(defs: Field[]) {
  return z.strictObject(
    Object.fromEntries(
      defs.map((f) => {
        const rule =
          f.type === "number"
            ? z.coerce.number().finite()
            : f.type === "date"
              ? date
              : f.type === "select"
                ? z.enum(f.options)
                : f.type === "file"
                  ? id
                  : body.min(1);
        const required = z.preprocess(
          (v) => (typeof v === "string" && !v.trim() ? undefined : v),
          rule,
        );
        return [
          f.key,
          f.required ? required : z.union([z.literal(""), required]).optional(),
        ];
      }),
    ),
  );
}
const role = z.enum(["Admin", "Member", "Viewer"]);
export const createOrg = z.object({
  orgId: slug,
  name: label,
  kind: z.enum(["lab", "circle"]),
});
export const join = z.object({ orgId: slug, token: z.string().length(64) });
export const operations = {
  invites: z.object({ role, position: label.optional() }),
  members: z.object({
    memberId: id,
    role: role.optional(),
    position: label.optional(),
    until: date.optional(),
    remove: z.boolean().optional(),
  }),
  handover: z.object({
    outgoing: id,
    incoming: id,
    year: z.number().int().min(2020).max(2200),
  }),
  settings: z.object({
    threshold: money,
    startMonth: z.number().int().min(1).max(12),
    closed: z.array(date).max(366),
    early: z.number().int().min(0).max(120),
    grace: z.number().int().min(1).max(120),
    block: z.boolean(),
    resume: z.boolean(),
    reportTemplate: label,
    positions: z.array(label).min(3).max(30),
    aiLimit: z.number().int().min(0).max(200),
  }),
  forms: z.object({
    id: id.optional(),
    name: label,
    route: z.array(label).min(1).max(10),
    extra: label.nullable(),
    fields,
  }),
  budgets: z.object({ name: label, total: money }),
  requests: z.object({
    id: id.optional(),
    formId: id,
    title: label,
    amount: money,
    body,
    values: z.record(label, z.string().max(5000)).default({}),
    file: id.optional(),
    budgetId: id.optional(),
    bookingId: id.optional(),
    draft: z.boolean().default(false),
  }),
  decisions: z.object({
    id,
    action: z.enum([
      "approve",
      "reject",
      "return",
      "withdraw",
      "order",
      "deliver",
      "inspect",
      "close",
      "external",
      "cancel",
    ]),
    note: body.default(""),
    step: z.number().int().optional(),
  }),
  resources: z.object({
    id: id.optional(),
    name: label,
    place: label,
    minutes: z.number().int().min(15).max(1440),
    training: z.boolean(),
    approval: z.boolean(),
  }),
  qualifications: z.object({ resourceId: id, memberId: id, until: date }),
  reservations: z.object({ resourceId: id, start: time, end: time }),
  attendance: z.object({
    id,
    action: z.enum(["confirm", "cancel", "check_in", "check_out"]),
    clientTime: time.optional(),
  }),
  reports: z.object({
    week: date,
    body: body.min(1),
    draft: z.boolean(),
    version: z.number().int().min(0),
  }),
  meetings: z.object({
    name: label,
    start: time,
    count: z.number().int().min(1).max(20),
    slots: z.number().int().min(1).max(30),
    absent: z.array(id),
  }),
  swap: z.object({ id, first: id, second: id }),
  deadlines: z.object({
    name: label,
    base: date,
    offset: z.number().int().min(-365).max(365),
    unit: z.enum(["days", "months"]),
  }),
  complete: z.object({ id, done: z.boolean() }),
  notices: z.object({ id }),
  ai: z.object({
    feature: z.enum(["request", "reservation"]),
    input: body.min(1),
    formId: id.optional(),
  }),
  files: z.object({
    remaining: z.int().min(1).max(21).optional(),
    remainingBytes: z.int().min(1).max(21 * 3145728).optional(),
    pdf: z
      .string()
      .max(4200000)
      .regex(/^[a-zA-Z0-9+/]+=*$/),
  }),
};
export type Operation = keyof typeof operations;
export type Input<K extends Operation> = z.output<(typeof operations)[K]>;
export const steps = z.array(
  z.object({ position: label, people: z.array(id), escalated: z.boolean() }),
);
export type Steps = z.infer<typeof steps>;
