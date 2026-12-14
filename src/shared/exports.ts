import { z } from "zod";

export const exportInput = z.strictObject({
  year: z.int().min(1900).max(9999),
});
export const exportJob = exportInput.extend({
  id: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
  status: z.enum(["queued", "running", "ready", "failed"]),
  rows: z.int().nonnegative(),
});
