import { z } from "zod";

export const transferInput = z
  .strictObject({
    fromId: z.uuid(),
    toId: z.uuid(),
    amount: z.int().positive().max(2147483647),
    // PostgreSQL length() and Go count Unicode code points, not UTF-16 units.
    reason: z
      .string()
      .trim()
      .min(1)
      .refine((reason) => Array.from(reason).length <= 120)
      .meta({ maxLength: 120 }),
  })
  .refine((v) => v.fromId !== v.toId);

export const exportInput = z.strictObject({
  year: z.int().min(1900).max(9999),
});
export const exportJob = exportInput.extend({
  id: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
  status: z.enum(["queued", "running", "ready", "failed"]),
  rows: z.int().nonnegative(),
});
