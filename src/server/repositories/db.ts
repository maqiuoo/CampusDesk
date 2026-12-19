import {
  PrismaClient,
  type Prisma,
  type Member,
  type Organization,
} from "@prisma/client";
import { manager, found, authorize } from "@/server/domain/rules";
const globalDb = globalThis as typeof globalThis & { campus?: PrismaClient };
export const db = (globalDb.campus ??= new PrismaClient());
export type Tx = Prisma.TransactionClient;
declare const verified: unique symbol;
export type Context = {
  tx: Tx;
  orgId: string;
  org: Organization;
  me: Member;
  admin: boolean;
  positions: string[];
  [verified]: true;
};
export type Identity = { id: string; name: string; email: string };
export function tenant<T>(orgId: string, work: (tx: Tx) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.org_id',${orgId},true)`;
      return work(tx);
    },
    { timeout: 25000 },
  );
}
export function directory(userId: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.user_id',${userId},true)`;
    return tx.member.findMany({
      where: { userId, active: true },
      select: { orgId: true, role: true },
      orderBy: { createdAt: "asc" },
    });
  });
}
export function assignments(orgId: string, now = new Date()) {
  return {
    orgId,
    from: { lte: now },
    OR: [{ until: null }, { until: { gt: now } }],
  };
}
export async function context(
  tx: Tx,
  orgId: string,
  userId: string,
  write = false,
) {
  const me = found(
    await tx.member.findFirst({ where: { orgId, userId, active: true } }),
  );
  if (write) authorize(me.role);
  const org = found(await tx.organization.findUnique({ where: { orgId } }));
  const positions = (
    await tx.assignment.findMany({
      where: { ...assignments(orgId), memberId: me.id },
    })
  ).map((x) => x.position);
  return { tx, orgId, org, me, positions, admin: manager(me.role) } as Context;
}
export async function lock(tx: Tx, key: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key},0))`;
}
export async function lookup(c: Context, id: string) {
  return found(
    await c.tx.member.findFirst({
      where: { id, orgId: c.orgId, active: true },
    }),
  );
}
export async function audit(
  c: Context,
  action: string,
  target: string,
  before = "",
  after = "",
) {
  await c.tx.audit.create({
    data: { orgId: c.orgId, memberId: c.me.id, action, target, before, after },
  });
}
export async function notify(
  c: Pick<Context, "tx" | "orgId">,
  people: string[],
  message: string,
  link: string,
) {
  await c.tx.notice.createMany({
    data: [...new Set(people)].map((memberId) => ({
      orgId: c.orgId,
      memberId,
      message,
      link,
    })),
  });
}
