import "dotenv/config";
import { test, expect, afterAll } from "vitest";
import { db, tenant } from "../src/server/repositories/db";
import { workspace, mutate } from "../src/server/services/api";
import { randomUUID } from "node:crypto";
import { setup } from "../src/server/services/groups";
import { release } from "../src/server/services/bookings";
import { checkFile } from "../src/server/storage";
import { context } from "../src/server/repositories/db";
import { operations } from "../src/shared/schema";
afterAll(() => db.$disconnect());
test("RLS, scopes, replay and simultaneous overlapping reservations", async () => {
  const user = await db.user.findUniqueOrThrow({
    where: { email: "owner@demo.invalid" },
  });
  const other = await db.user.findUniqueOrThrow({
    where: { email: "member@demo.invalid" },
  });
  const viewer = await db.user.findUniqueOrThrow({
    where: { email: "viewer@demo.invalid" },
  });
  const orgId = "test-" + randomUUID().slice(0, 12);
  const resourceId = await tenant(orgId, async (tx) => {
    const { owner } = await setup(
      tx,
      { orgId, kind: "lab", name: "test" },
      user,
      true,
    );
    for (const u of [other, viewer])
      await tx.member.create({
        data: {
          orgId,
          userId: u.id,
          name: u.name,
          role: u === viewer ? "Viewer" : "Member",
        },
      });
    const r = await tx.resource.create({
      data: {
        orgId,
        memberId: owner.id,
        minutes: 120,
        place: "A",
        name: "room",
        training: false,
        approval: false,
      },
    });
    return r.id;
  });
  const otherOrg = await workspace("photo-club", other.id);
  await tenant(orgId, async (tx) => {
    expect(await tx.resource.findMany()).toHaveLength(1);
    expect(
      await tx.resource.findUnique({
        where: { id: otherOrg.resources[0]!.id },
      }),
    ).toBeNull();
    expect(await tx.member.count()).toBe(3);
  });
  expect(await db.resource.count()).toBe(0);
  await expect(workspace(orgId, randomUUID())).rejects.toMatchObject({
    status: 404,
  });
  for (const key of Object.keys(operations))
    await expect(
      mutate(
        orgId,
        viewer.id,
        key as keyof typeof operations,
        {},
        randomUUID(),
      ),
    ).rejects.toMatchObject({ status: 403 });
  const start = Math.ceil(Date.now() / 900000) * 900000;
  const v = {
    resourceId,
    start: new Date(start).toISOString(),
    end: new Date(start + 3600000).toISOString(),
  };
  await expect(
    mutate(
      orgId,
      user.id,
      "reservations",
      { ...v, resourceId: otherOrg.resources[0]!.id },
      randomUUID(),
    ),
  ).rejects.toMatchObject({ status: 404 });
  const pair = await Promise.allSettled(
    [user.id, other.id].map((id) =>
      mutate(orgId, id, "reservations", v, randomUUID()),
    ),
  );
  expect(pair.filter((p) => p.status === "fulfilled")).toHaveLength(1);
  const rejected = pair.find((p) => p.status === "rejected");
  expect(String(rejected?.reason)).toContain("no_overlap");
  const key = randomUUID();
  const adjacent = {
    ...v,
    start: v.end,
    end: new Date(start + 7200000).toISOString(),
  };
  const [a, b] = await Promise.all(
    [0, 1].map(() => mutate(orgId, user.id, "reservations", adjacent, key)),
  );
  expect(a).toEqual(b);
  const suggestion = await mutate(
    orgId,
    user.id,
    "ai",
    { feature: "reservation", input: "明日 15:00 room" },
    randomUUID(),
  );
  expect(suggestion).toMatchObject({
    resourceId,
    model: "Mock",
    slots: [expect.anything(), expect.anything(), expect.anything()],
  });
  await expect(
    mutate(orgId, user.id, "reservations", v, key),
  ).rejects.toMatchObject({ code: "conflict" });
  await tenant(orgId, async (tx) => {
    expect(await release(tx, orgId, 15, new Date(start + 900001))).toBe(1);
    expect(await tx.booking.count({ where: { status: "released" } })).toBe(1);
  });
  const released = await tenant(orgId, (tx) =>
    tx.booking.findFirstOrThrow({ where: { orgId, status: "released" } }),
  );
  const member = await tenant(orgId, (tx) =>
    tx.member.findUniqueOrThrow({ where: { id: released.memberId } }),
  );
  await expect(
    mutate(
      orgId,
      member.userId,
      "attendance",
      { id: released.id, action: "check_in" },
      randomUUID(),
    ),
  ).rejects.toMatchObject({ code: "released", status: 409 });
  const file = (await mutate(
    orgId,
    user.id,
    "files",
    { pdf: Buffer.from("%PDF-1.4\n%%EOF").toString("base64") },
    randomUUID(),
  )) as { id: string };
  await tenant(orgId, async (tx) => {
    await checkFile(await context(tx, orgId, user.id), file.id);
    await expect(
      checkFile(await context(tx, orgId, other.id), file.id),
    ).rejects.toMatchObject({ status: 404 });
  });
});
