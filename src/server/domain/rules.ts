export class Problem extends Error {
  constructor(
    public code: string,
    public status = 409,
  ) {
    super(code);
  }
}
export function ensure(
  value: unknown,
  code = "forbidden",
  status = 403,
): asserts value {
  if (!value) throw new Problem(code, status);
}
export function found<T>(value: T | null | undefined): T {
  ensure(value, "missing", 404);
  return value;
}
export const day = (d = new Date()) =>
  new Date(+d + 9 * 3600000).toISOString().slice(0, 10);
export const midnight = (date: string) => new Date(date + "T00:00:00+09:00");
export function monday(d = new Date()) {
  const t = new Date(day(d));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
export function deadline(
  base: string,
  offset: number,
  unit: string,
  closed: string[],
) {
  const t = new Date(base);
  if (unit === "months") {
    const n = t.getUTCDate();
    t.setUTCMonth(t.getUTCMonth() + offset, 1);
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0));
    t.setUTCDate(Math.min(n, last.getUTCDate()));
  } else t.setUTCDate(t.getUTCDate() + offset);
  while ([0, 6].includes(t.getUTCDay()) || closed.includes(day(t)))
    t.setUTCDate(t.getUTCDate() - 1);
  return day(t);
}
export const manager = (role: string) => role === "Owner" || role === "Admin";
export function authorize(role: string, admin = false) {
  ensure(admin ? manager(role) : ["Owner", "Admin", "Member"].includes(role));
}
